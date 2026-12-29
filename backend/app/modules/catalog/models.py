from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Computed,
    DateTime,
    FetchedValue,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Category(Base):
    """Category tree: `parent_id` is null for a root (e.g. "Xe đạp"), set for a leaf
    (e.g. "Xe đạp road")."""

    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"))
    name: Mapped[str] = mapped_column(String(100))
    slug: Mapped[str] = mapped_column(String(100), unique=True)


class Brand(Base):
    __tablename__ = "brands"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    logo_url: Mapped[str | None] = mapped_column(Text)


class Product(Base):
    """Price and stock live on `ProductVariant`; `min_price` is a denormalised copy that
    application code keeps in sync (the seed computes it)."""

    __tablename__ = "products"
    # updated_at is set by a trigger on UPDATE; fetch it with the UPDATE (RETURNING) so that
    # reading it after an async flush does not trigger implicit IO.
    __mapper_args__ = {"eager_defaults": True}
    __table_args__ = (
        CheckConstraint("type IN ('bike', 'part', 'accessory')", name="ck_products_type"),
        Index("ix_products_category_id_is_active", "category_id", "is_active"),
        Index("ix_products_brand_id", "brand_id"),
        Index("ix_products_specs", "specs", postgresql_using="gin"),
        Index("ix_products_search_vector", "search_vector", postgresql_using="gin"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id", ondelete="RESTRICT"))
    brand_id: Mapped[int] = mapped_column(ForeignKey("brands.id", ondelete="RESTRICT"))
    name: Mapped[str] = mapped_column(String(200))
    slug: Mapped[str] = mapped_column(String(200), unique=True)
    type: Mapped[str] = mapped_column(String(20))  # bike|part|accessory
    description: Mapped[str] = mapped_column(Text, server_default=text("''"))
    specs: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    min_price: Mapped[int] = mapped_column(BigInteger)  # VND, lowest variant price
    avg_rating: Mapped[Decimal | None] = mapped_column(Numeric(3, 2))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Bumped by the trg_products_updated_at trigger on every UPDATE; FetchedValue tells the ORM
    # to re-read it after a flush.
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), server_onupdate=FetchedValue()
    )
    # Unaccented full-text vector of name + description; `immutable_unaccent` comes from the
    # chatbot migration (a generated column needs an IMMUTABLE function).
    search_vector: Mapped[Any] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('simple', immutable_unaccent("
            "coalesce(name, '') || ' ' || coalesce(description, '')))",
            persisted=True,
        ),
    )


class ProductVariant(Base):
    __tablename__ = "product_variants"
    __table_args__ = (
        CheckConstraint("stock >= 0", name="ck_product_variants_stock_nonneg"),
        CheckConstraint("price >= 0", name="ck_product_variants_price_nonneg"),
        Index("ix_product_variants_product_id", "product_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"))
    sku: Mapped[str] = mapped_column(String(64), unique=True)
    attributes: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    price: Mapped[int] = mapped_column(BigInteger)  # VND
    compare_at_price: Mapped[int | None] = mapped_column(BigInteger)
    stock: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    weight_g: Mapped[int | None] = mapped_column(Integer)


class ProductImage(Base):
    __tablename__ = "product_images"
    __table_args__ = (Index("ix_product_images_product_id_sort_order", "product_id", "sort_order"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"))
    variant_id: Mapped[int | None] = mapped_column(
        ForeignKey("product_variants.id", ondelete="SET NULL")
    )
    url: Mapped[str] = mapped_column(Text)
    sort_order: Mapped[int] = mapped_column(Integer, server_default=text("0"))
