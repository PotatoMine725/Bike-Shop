from pydantic import BaseModel

from app.modules.orders.router import OrderStatus


class StatsOut(BaseModel):
    revenue: int
    total_orders: int
    orders_by_status: dict[OrderStatus, int]
