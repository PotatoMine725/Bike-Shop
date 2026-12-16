export interface ChatCard {
  product_id: number
  name: string
  price: number
  image_url: string | null
  url: string
  in_stock: boolean
}

export interface ChatMessage {
  id: number | string
  role: 'user' | 'assistant'
  content: string
  cards: ChatCard[]
  created_at: string
}

export type ChatEvent =
  | { event: 'token'; data: { text: string } }
  | { event: 'tool'; data: { name: string } }
  | { event: 'cards'; data: { items: ChatCard[] } }
  | { event: 'done'; data: { message_id: number } }
  | { event: 'error'; data: { code: string; message: string } }

/** Tool status labels (spec 10.3). */
export const TOOL_LABELS: Record<string, string> = {
  search_products: 'Đang tìm sản phẩm…',
  get_product_detail: 'Đang kiểm tra giá và tồn kho…',
  recommend_frame_size: 'Đang tính size…',
  get_order_status: 'Đang tra đơn hàng…',
}
