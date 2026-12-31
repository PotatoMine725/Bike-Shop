import unicodedata
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import (
    Date,
    Row,
    cast,
    delete,
    func,
    insert,
    or_,
    select,
    text,
    tuple_,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import User
from app.modules.cart.models import Cart, CartItem
from app.modules.catalog.models import Product, ProductVariant
from app.modules.orders.models import Order, OrderItem, OrderStatusHistory
from app.modules.payments.models import Payment

# Payment deadline after creation. Stripe wants a Checkout Session to expire at least 30 minutes
# after Stripe creates it; 35 leaves room for slow networks, SDK retries and clock skew.
HOLD_STOCK_FOR = timedelta(minutes=35)
# How long past the deadline the expiry job waits, so the `expired` webhook normally wins.
EXPIRY_GRACE = timedelta(minutes=2)


@dataclass(frozen=True)
class AdminOrderFilters:
    q: str | None = None
    status: str | None = None
    date_from: date | None = None  # days in Vietnam time, both included
    date_to: date | None = None


def _fold(expr):
    """Case and accents ignored, like the catalog search."""
    return func.lower(func.immutable_unaccent(expr))


def _contains(q: str) -> list:
    """The columns the admin search looks in, matched against `q` as plain text."""
    escaped = unicodedata.normalize("NFC", q)
    for char in ("\\", "%", "_"):
        escaped = escaped.replace(char, "\\" + char)
    pattern = func.concat("%", _fold(escaped), "%")
    columns = (Order.code, Order.contact_email, Order.shipping_address["recipient"].astext)
    return [_fold(c).like(pattern, escape="\\") for c in columns]


class OrderRepository:
    """Lock order for any transaction that takes several locks: carts, then orders, then
    product_variants by ascending id (then coupons)."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def lock_status(self, order_id: int) -> str | None:
        """Locks the order row until the transaction ends; returns its status."""
        return await self.session.scalar(
            select(Order.status).where(Order.id == order_id).with_for_update()
        )

    async def set_status(self, order_id: int, status: str) -> None:
        await self.session.execute(
            update(Order).where(Order.id == order_id).values(status=status, updated_at=func.now())
        )

    async def add_history(
        self, order_id: int, from_status: str | None, to_status: str, changed_by: str | None
    ) -> None:
        await self.session.execute(
            insert(OrderStatusHistory).values(
                order_id=order_id,
                from_status=from_status,
                to_status=to_status,
                changed_by=changed_by,
            )
        )

    async def item_quantities(self, order_id: int) -> dict[int, int]:
        """Quantity per variant of the order; lines of deleted variants are left out."""
        rows = await self.session.execute(
            select(OrderItem.variant_id, func.sum(OrderItem.quantity))
            .where(OrderItem.order_id == order_id, OrderItem.variant_id.is_not(None))
            .group_by(OrderItem.variant_id)
        )
        return {variant_id: int(quantity) for variant_id, quantity in rows.all()}

    async def get_coupon_id(self, order_id: int) -> int | None:
        """A column query: it does not load the Order into the session, where it would stay with
        the values it had then."""
        return await self.session.scalar(select(Order.coupon_id).where(Order.id == order_id))

    async def add_stock(self, quantities: dict[int, int]) -> None:
        """Adds `quantities` (negative to take) to each variant, locking them by ascending id."""
        ids = sorted(quantities)
        if not ids:
            return
        await self.session.execute(
            select(ProductVariant.id)
            .where(ProductVariant.id.in_(ids))
            .order_by(ProductVariant.id)
            .with_for_update()
        )
        for variant_id in ids:
            await self.session.execute(
                update(ProductVariant)
                .where(ProductVariant.id == variant_id)
                .values(stock=ProductVariant.stock + quantities[variant_id])
            )

    async def set_payment_status(self, order_id: int, status: str) -> None:
        await self.session.execute(
            update(Payment)
            .where(Payment.order_id == order_id)
            .values(status=status, updated_at=func.now())
        )

    async def lock_existing_cart(self, user_id: str) -> int | None:
        """Locks the user's cart row, if there is one (does not create it)."""
        return await self.session.scalar(
            select(Cart.id).where(Cart.user_id == user_id).with_for_update()
        )

    async def remove_from_cart(self, cart_id: int, quantities: dict[int, int]) -> None:
        """Takes `quantities` off the cart lines: a line with no more than that is deleted,
        a bigger one is reduced. Lines of other variants are left as they are."""
        for variant_id, quantity in sorted(quantities.items()):
            line = (CartItem.cart_id == cart_id, CartItem.variant_id == variant_id)
            await self.session.execute(delete(CartItem).where(*line, CartItem.quantity <= quantity))
            await self.session.execute(
                update(CartItem).where(*line).values(quantity=CartItem.quantity - quantity)
            )

    async def set_payment_paid(self, order_id: int, payment_intent_id: str | None) -> None:
        await self.session.execute(
            update(Payment)
            .where(Payment.order_id == order_id)
            .values(
                status="paid",
                # An earlier mismatch is settled by this payment; the log keeps the trace.
                review_reason=None,
                stripe_payment_intent_id=payment_intent_id,
                paid_at=func.now(),
                updated_at=func.now(),
            )
        )

    async def set_payment_review(self, order_id: int, reason: str) -> None:
        await self.session.execute(
            update(Payment)
            .where(Payment.order_id == order_id)
            .values(status="review", review_reason=reason, updated_at=func.now())
        )

    async def get_refund_state(self, order_id: int) -> Row:
        """What a refund is decided from. Plain columns, so always read from the DB."""
        rows = await self.session.execute(
            select(
                Order.code,
                Payment.amount,
                Payment.stripe_payment_intent_id,
                Payment.stripe_refund_id,
                Payment.refund_idempotency_key,
            )
            .join(Payment, Payment.order_id == Order.id)
            .where(Order.id == order_id)
        )
        return rows.one()

    async def start_refund(self, order_id: int, key: uuid.UUID) -> None:
        """A new attempt: the id of an earlier, failed refund is dropped."""
        await self.session.execute(
            update(Payment)
            .where(Payment.order_id == order_id)
            .values(refund_idempotency_key=key, stripe_refund_id=None, updated_at=func.now())
        )

    async def set_refund_id(self, order_id: int, refund_id: str) -> None:
        await self.session.execute(
            update(Payment)
            .where(Payment.order_id == order_id)
            .values(stripe_refund_id=refund_id, updated_at=func.now())
        )

    async def clear_refund_key(self, order_id: int, refund_id: str | None) -> None:
        """Ends a failed attempt; the failed refund's id stays, to recognise late events."""
        await self.session.execute(
            update(Payment)
            .where(Payment.order_id == order_id)
            .values(refund_idempotency_key=None, stripe_refund_id=refund_id, updated_at=func.now())
        )

    async def status_before_refunding(self, order_id: int) -> str:
        return await self.session.scalar(
            select(OrderStatusHistory.from_status)
            .where(
                OrderStatusHistory.order_id == order_id,
                OrderStatusHistory.to_status == "refunding",
            )
            .order_by(OrderStatusHistory.id.desc())
            .limit(1)
        )

    async def set_payment_refunded(self, order_id: int, refund_id: str) -> None:
        await self.session.execute(
            update(Payment)
            .where(Payment.order_id == order_id)
            .values(
                status="refunded",
                review_reason=None,
                stripe_refund_id=refund_id,
                refunded_at=func.now(),
                updated_at=func.now(),
            )
        )

    async def find_cart(self, user_id: str) -> int | None:
        return await self.session.scalar(select(Cart.id).where(Cart.user_id == user_id))

    async def find_pending_code(self, user_id: str) -> str | None:
        return await self.session.scalar(
            select(Order.code).where(Order.user_id == user_id, Order.status == "pending_payment")
        )

    async def cart_quantities(self, cart_id: int) -> list[tuple[int, int]]:
        """(variant_id, quantity) of each cart line, in the order they were added."""
        rows = await self.session.execute(
            select(CartItem.variant_id, CartItem.quantity)
            .where(CartItem.cart_id == cart_id)
            .order_by(CartItem.id)
        )
        return [(v, q) for v, q in rows.all()]

    async def get_variants(self, variant_ids: list[int], *, lock: bool = False) -> dict[int, Row]:
        """Live variant + product data needed to price and snapshot each line, by id.

        With `lock`, the variant rows (not the products) stay locked until the transaction ends,
        taken by ascending id so two checkouts sharing variants cannot deadlock.
        """
        stmt = (
            select(
                ProductVariant.id,
                ProductVariant.sku,
                ProductVariant.attributes,
                ProductVariant.price,
                ProductVariant.stock,
                Product.name.label("product_name"),
                Product.type.label("product_type"),
                Product.is_active,
            )
            .join(Product, Product.id == ProductVariant.product_id)
            .where(ProductVariant.id.in_(variant_ids))
            .order_by(ProductVariant.id)
        )
        if lock:
            stmt = stmt.with_for_update(of=ProductVariant)
        return {r.id: r for r in (await self.session.execute(stmt)).all()}

    async def next_order_id(self) -> tuple[int, str]:
        """A new `orders.id` and the current year+month in Vietnam time (`yyMM`)."""
        row = (
            await self.session.execute(
                text(
                    "SELECT nextval(pg_get_serial_sequence('orders', 'id')), "
                    "to_char(now() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYMM')"
                )
            )
        ).one()
        return row[0], row[1]

    async def insert_order(self, values: dict[str, Any]) -> None:
        await self.session.execute(
            insert(Order).values(**values, expires_at=func.now() + HOLD_STOCK_FOR)
        )

    async def insert_items(self, rows: list[dict[str, Any]]) -> None:
        await self.session.execute(insert(OrderItem), rows)

    async def insert_payment(self, values: dict[str, Any]) -> None:
        await self.session.execute(insert(Payment).values(**values))

    async def get_order(self, order_id: int) -> Order | None:
        return await self.session.get(Order, order_id)

    async def list_items(self, order_id: int) -> list[OrderItem]:
        rows = await self.session.scalars(
            select(OrderItem).where(OrderItem.order_id == order_id).order_by(OrderItem.id)
        )
        return list(rows)

    async def list_history(self, order_id: int) -> list[OrderStatusHistory]:
        rows = await self.session.scalars(
            select(OrderStatusHistory)
            .where(OrderStatusHistory.order_id == order_id)
            .order_by(OrderStatusHistory.created_at, OrderStatusHistory.id)
        )
        return list(rows)

    async def get_payment(self, order_id: int) -> Payment | None:
        return await self.session.scalar(select(Payment).where(Payment.order_id == order_id))

    async def set_checkout_session(self, order_id: int, session_id: str, url: str | None) -> None:
        await self.session.execute(
            update(Payment)
            .where(Payment.order_id == order_id)
            .values(stripe_session_id=session_id, checkout_url=url, updated_at=func.now())
        )

    async def get_status(self, order_id: int) -> str | None:
        return await self.session.scalar(select(Order.status).where(Order.id == order_id))

    async def get_checkout_session_id(self, order_id: int) -> str | None:
        return await self.session.scalar(
            select(Payment.stripe_session_id).where(Payment.order_id == order_id)
        )

    async def list_overdue(
        self, limit: int, after: tuple[datetime, int] | None = None
    ) -> list[tuple[datetime, int]]:
        """(expires_at, id) of unpaid orders past their deadline (plus the grace period), oldest
        first, starting after the `after` pair. Payments in `review` wait for a person."""
        stmt = (
            select(Order.expires_at, Order.id)
            .join(Payment, Payment.order_id == Order.id)
            .where(
                Order.status == "pending_payment",
                Order.expires_at < func.now() - EXPIRY_GRACE,
                Payment.status == "pending",
            )
            .order_by(Order.expires_at, Order.id)
            .limit(limit)
        )
        if after is not None:
            stmt = stmt.where(tuple_(Order.expires_at, Order.id) > tuple_(*after))
        return [(expires_at, id_) for expires_at, id_ in await self.session.execute(stmt)]

    async def get_payment_status(self, order_id: int) -> str | None:
        return await self.session.scalar(select(Payment.status).where(Payment.order_id == order_id))

    async def find_own_order(self, user_id: str, code: str) -> int | None:
        """Id of the user's order with this code (codes are upper case); None otherwise."""
        if "\x00" in code:  # PostgreSQL text cannot hold it, so no order has it
            return None
        return await self.session.scalar(
            select(Order.id).where(Order.code == code.upper(), Order.user_id == user_id)
        )

    async def list_own_orders(
        self, user_id: str, status: str | None, offset: int, limit: int
    ) -> tuple[list[Row], int]:
        """One page of the user's orders, newest first, with their item count; and how many
        orders match in all."""
        where = [Order.user_id == user_id]
        if status is not None:
            where.append(Order.status == status)
        item_count = (
            select(func.coalesce(func.sum(OrderItem.quantity), 0))
            .where(OrderItem.order_id == Order.id)
            .scalar_subquery()
        )
        rows = await self.session.execute(
            select(
                Order.code,
                Order.status,
                Order.total,
                Order.created_at,
                item_count.label("item_count"),
            )
            .where(*where)
            .order_by(Order.created_at.desc(), Order.id.desc())
            .offset(offset)
            .limit(limit)
        )
        total = await self.session.scalar(select(func.count()).select_from(Order).where(*where))
        return list(rows.all()), total

    async def get_user(self, user_id: str) -> Row:
        rows = await self.session.execute(
            select(User.id, User.username, User.email).where(User.id == user_id)
        )
        return rows.one()

    async def list_history_with_names(self, order_id: int) -> list[Row]:
        """The history, oldest first, with the username of who made each change (None: the
        system)."""
        rows = await self.session.execute(
            select(
                OrderStatusHistory.from_status,
                OrderStatusHistory.to_status,
                OrderStatusHistory.created_at,
                User.username.label("changed_by"),
            )
            .outerjoin(User, User.id == OrderStatusHistory.changed_by)
            .where(OrderStatusHistory.order_id == order_id)
            .order_by(OrderStatusHistory.created_at, OrderStatusHistory.id)
        )
        return list(rows.all())

    async def list_all(
        self, filters: AdminOrderFilters, offset: int, limit: int
    ) -> tuple[list[Row], int]:
        """One page of everyone's orders, newest first, and how many match in all."""
        day = cast(func.timezone("Asia/Ho_Chi_Minh", Order.created_at), Date)
        where = []
        if filters.q:
            where.append(or_(*_contains(filters.q)))
        if filters.status is not None:
            where.append(Order.status == filters.status)
        if filters.date_from is not None:
            where.append(day >= filters.date_from)
        if filters.date_to is not None:
            where.append(day <= filters.date_to)
        rows = await self.session.execute(
            select(
                Order.id,
                Order.code,
                Order.created_at,
                Order.status,
                Payment.status.label("payment_status"),
                Order.total,
                Order.contact_email,
                Order.shipping_address["recipient"].astext.label("recipient"),
            )
            .join(Payment, Payment.order_id == Order.id)
            .where(*where)
            .order_by(Order.created_at.desc(), Order.id.desc())
            .offset(offset)
            .limit(limit)
        )
        total = await self.session.scalar(select(func.count()).select_from(Order).where(*where))
        return list(rows.all()), total

    async def cancelled_by(self, order_id: int) -> str | None:
        """Who cancelled the order (None: the system)."""
        return await self.session.scalar(
            select(OrderStatusHistory.changed_by).where(
                OrderStatusHistory.order_id == order_id,
                OrderStatusHistory.to_status == "cancelled",
            )
        )
