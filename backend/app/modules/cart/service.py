from sqlalchemy import Row
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.cart.repository import CartRepository
from app.modules.cart.schemas import CartItemOut, CartOut, LineStatus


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
