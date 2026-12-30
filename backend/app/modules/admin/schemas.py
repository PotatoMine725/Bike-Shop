from pydantic import BaseModel

from app.modules.orders.router import OrderStatus


class TopProductOut(BaseModel):
    product_id: int
    product_name: str
    quantity_sold: int


class StatsOut(BaseModel):
    revenue: int
    total_orders: int
    orders_by_status: dict[OrderStatus, int]
    top_products: list[TopProductOut]
