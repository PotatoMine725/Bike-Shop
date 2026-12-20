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
