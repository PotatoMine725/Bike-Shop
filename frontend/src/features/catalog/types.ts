export interface ProductListItem {
  id: number
  slug: string
  name: string
  brand: string
  brand_slug: string
  category: string
  category_slug: string
  min_price: number
  in_stock: boolean
  image_url: string | null
}

export interface ProductPage {
  items: ProductListItem[]
  page: number
  page_size: number
  total: number
}

export interface CategoryNode {
  id: number
  name: string
  slug: string
  children: CategoryNode[]
}
