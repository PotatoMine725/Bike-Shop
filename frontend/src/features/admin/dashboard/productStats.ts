export interface TopProductStat {
  product_id: string
  product_name: string
  quantity_sold: number
}

export interface LowStockVariant {
  sku: string
  product_name: string
  variant_label: string
  stock: number
}

export interface ProductSaleLine {
  product_id: string
  product_name: string
  quantity: number
}

const TOP_PRODUCT_LIMIT = 5
const DEMO_LOW_STOCK_THRESHOLD = 5

export function aggregateTopProducts(lines: readonly ProductSaleLine[]): TopProductStat[] {
  const totals = new Map<string, TopProductStat>()

  for (const line of lines) {
    const product = totals.get(line.product_id)
    if (product) {
      product.quantity_sold += line.quantity
    } else {
      totals.set(line.product_id, {
        product_id: line.product_id,
        product_name: line.product_name,
        quantity_sold: line.quantity,
      })
    }
  }

  return [...totals.values()]
    .sort(
      (a, b) =>
        b.quantity_sold - a.quantity_sold ||
        a.product_name.localeCompare(b.product_name, 'vi-VN') ||
        a.product_id.localeCompare(b.product_id, 'en'),
    )
    .slice(0, TOP_PRODUCT_LIMIT)
}

export function selectLowStockVariants(variants: readonly LowStockVariant[]): LowStockVariant[] {
  return variants
    .filter((variant) => variant.stock >= 0 && variant.stock <= DEMO_LOW_STOCK_THRESHOLD)
    .sort((a, b) => a.stock - b.stock || a.sku.localeCompare(b.sku, 'en'))
}
