from sqlalchemy import Row
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.cart.repository import CartRepository
from app.modules.cart.schemas import (
    Adjustment,
    AdjustmentReason,
    CartItemOut,
    CartOut,
    LineStatus,
    MergeLineIn,
    MergeOut,
)
from app.modules.chatbot.errors import ApiError

MAX_ITEM_QUANTITY = 99


def check_quantity(quantity: int, stock: int) -> None:
    """Rejects a line quantity above stock or above the per-line limit (stock error first)."""
    if quantity > stock:
        message = "Sản phẩm đã hết hàng." if stock == 0 else f"Chỉ còn {stock} sản phẩm trong kho."
        raise ApiError(409, "insufficient_stock", message)
    if quantity > MAX_ITEM_QUANTITY:
        raise ApiError(
            409,
            "quantity_limit_exceeded",
            f"Mỗi sản phẩm chỉ được mua tối đa {MAX_ITEM_QUANTITY}.",
        )


def merged_quantity(*, current: int, requested: int, available: int) -> int:
    """Quantity of a line after merging the guest cart.

    The larger of the two, not the sum: a retried merge then gives the same cart. Switching to
    "sum" would only change this function (plus an idempotency key so retries stay safe); the
    tables stay the same. An existing line is never lowered.
    """
    return max(current, min(requested, available))


def line_status(*, is_active: bool, stock: int, quantity: int) -> LineStatus:
    """First match wins: a hidden product beats any stock problem."""
    if not is_active:
        return LineStatus.unavailable
    if stock == 0:
        return LineStatus.out_of_stock
    if stock < quantity:
        return LineStatus.insufficient_stock
    return LineStatus.ok


def _item_out(row: Row) -> CartItemOut:
    return CartItemOut(
        id=row.id,
        variant_id=row.variant_id,
        sku=row.sku,
        attributes={k: str(v) for k, v in row.attributes.items()},
        product_id=row.product_id,
        product_slug=row.product_slug,
        product_name=row.product_name,
        image_url=row.image_url,
        unit_price=row.price,
        compare_at_price=row.compare_at_price,
        quantity=row.quantity,
        stock=row.stock,
        line_total=row.price * row.quantity,
        status=line_status(is_active=row.is_active, stock=row.stock, quantity=row.quantity),
    )


def cart_out(rows: list[Row]) -> CartOut:
    items = [_item_out(r) for r in rows]
    return CartOut(
        items=items,
        total_quantity=sum(i.quantity for i in items),
        # Only lines the customer can buy right now count towards the subtotal.
        subtotal=sum(i.line_total for i in items if i.status is LineStatus.ok),
    )


class CartService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = CartRepository(session)

    async def get_cart(self, user_id: str) -> CartOut:
        return cart_out(await self.repo.list_lines(user_id))

    async def add_item(self, user_id: str, variant_id: int, quantity: int) -> CartOut:
        """Adds `quantity` to the line of this variant (creating it if needed)."""
        cart_id = await self.repo.lock_cart(user_id)
        variant = await self.repo.get_variant(variant_id)
        if variant is None or not variant.is_active:
            raise ApiError(404, "variant_not_found", "Không tìm thấy sản phẩm.")
        new_quantity = await self.repo.get_quantity(cart_id, variant_id) + quantity
        check_quantity(new_quantity, variant.stock)
        await self.repo.upsert_item(cart_id, variant_id, new_quantity)
        return await self._commit_and_read(user_id)

    async def update_item(self, user_id: str, item_id: int, quantity: int) -> CartOut:
        """Sets the line to `quantity`. Stock is checked only when the quantity goes up, so a
        customer can always lower a line that is above stock or of a hidden product."""
        cart_id = await self.repo.lock_cart(user_id)
        item = await self._get_item(cart_id, item_id)
        if quantity > item.quantity:
            if not item.is_active:
                raise ApiError(409, "product_unavailable", "Sản phẩm đã ngừng bán.")
            check_quantity(quantity, item.stock)
        if quantity != item.quantity:
            await self.repo.set_quantity(item_id, quantity)
        return await self._commit_and_read(user_id)

    async def remove_item(self, user_id: str, item_id: int) -> CartOut:
        cart_id = await self.repo.lock_cart(user_id)
        await self._get_item(cart_id, item_id)
        await self.repo.delete_item(item_id)
        return await self._commit_and_read(user_id)

    async def merge(self, user_id: str, lines: list[MergeLineIn]) -> MergeOut:
        """Merges the guest cart: each line ends up with the larger of the two quantities."""
        requested: dict[int, int] = {}
        for line in lines:
            requested[line.variant_id] = requested.get(line.variant_id, 0) + line.quantity
        cart_id = await self.repo.lock_cart(user_id)
        variants = await self.repo.get_variants(sorted(requested))
        current = await self.repo.get_quantities(cart_id)
        changes: dict[int, int] = {}
        adjustments: list[Adjustment] = []
        for variant_id, quantity in sorted(requested.items()):
            variant = variants.get(variant_id)
            if variant is None or not variant.is_active:
                available, reason = 0, AdjustmentReason.unavailable
            elif variant.stock == 0:
                available, reason = 0, AdjustmentReason.out_of_stock
            else:
                available = min(variant.stock, MAX_ITEM_QUANTITY)
                reason = AdjustmentReason.quantity_reduced
            had = current.get(variant_id, 0)
            new_quantity = merged_quantity(current=had, requested=quantity, available=available)
            if new_quantity > had:
                changes[variant_id] = new_quantity
            if new_quantity < quantity:
                adjustments.append(
                    Adjustment(
                        variant_id=variant_id,
                        requested=quantity,
                        quantity=new_quantity,
                        reason=reason,
                    )
                )
        await self.repo.upsert_items(cart_id, changes)
        return MergeOut(cart=await self._commit_and_read(user_id), adjustments=adjustments)

    async def _get_item(self, cart_id: int, item_id: int):
        item = await self.repo.get_item(cart_id, item_id)
        if item is None:
            raise ApiError(404, "cart_item_not_found", "Không tìm thấy sản phẩm trong giỏ.")
        return item

    async def _commit_and_read(self, user_id: str) -> CartOut:
        out = cart_out(await self.repo.list_lines(user_id))
        await self.session.commit()
        return out
