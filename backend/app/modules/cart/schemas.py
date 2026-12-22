from pydantic import BaseModel


class CartOut(BaseModel):
    items: list = []
    total_quantity: int = 0
    subtotal: int = 0
