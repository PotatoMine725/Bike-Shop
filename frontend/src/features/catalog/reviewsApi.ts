import { ApiError, apiClient } from '@/api/client'
import { isMockApiEnabled } from '@/api/dataMode'

export interface ProductReview {
  id: number
  author_name: string
  rating: number
  comment: string
  created_at: string
  verified_purchase?: boolean
}

export interface ProductReviewsResponse {
  items: ProductReview[]
  total: number
  avg_rating: number | null
}

export interface CreateReviewPayload {
  rating: number
  comment: string
}

const INITIAL_MOCK_REVIEWS: Record<number, ProductReview[]> = {
  1: [
    {
      id: 901,
      author_name: 'Nguyễn Minh Khôi',
      rating: 5,
      comment:
        'Khung carbon T800 rất nhẹ và cứng cáp khi bứt tốc. Bộ đề Shimano 105 sang số mượt, nhân viên căn chỉnh sẵn nên nhận xe là chạy được ngay.',
      created_at: '2026-12-20T09:30:00Z',
      verified_purchase: true,
    },
    {
      id: 902,
      author_name: 'Lê Hoàng Nam',
      rating: 5,
      comment:
        'Mình cao 174cm chọn size M theo bảng gợi ý ngồi rất vừa vặn. Đóng thùng cẩn thận, phanh đĩa thuỷ lực ăn chắc tay khi đổ dốc.',
      created_at: '2026-12-16T14:15:00Z',
      verified_purchase: true,
    },
    {
      id: 903,
      author_name: 'Trần Quốc Huy',
      rating: 4,
      comment:
        'Xe đẹp và nhẹ đúng thông số, chỉ tiếc màu Đen size L hơi nhanh hết hàng nên mình đổi sang Đỏ cam nhưng lên thực tế cũng rất nổi bật.',
      created_at: '2026-12-10T11:05:00Z',
      verified_purchase: true,
    },
  ],
  2: [
    {
      id: 904,
      author_name: 'Phạm Gia Bảo',
      rating: 5,
      comment:
        'Phuộc hơi 120mm hấp thụ xung lực tốt khi đi đường mòn đá sỏi. Groupset Deore XT leo dốc nhẹ nhàng và bền bỉ.',
      created_at: '2026-12-18T16:40:00Z',
      verified_purchase: true,
    },
  ],
}

const mockReviewStore = new Map<number, ProductReview[]>(
  Object.entries(INITIAL_MOCK_REVIEWS).map(([id, list]) => [Number(id), [...list]]),
)

function computeAverage(items: ProductReview[]): number | null {
  if (items.length === 0) return null
  const sum = items.reduce((acc, item) => acc + item.rating, 0)
  return Math.round((sum / items.length) * 10) / 10
}

function getMockReviewsForProduct(productId: number): ProductReviewsResponse {
  const list = mockReviewStore.get(productId) ?? []
  return {
    items: [...list],
    total: list.length,
    avg_rating: computeAverage(list),
  }
}

export function getReviewErrorStatus(error: unknown): number | null {
  if (error instanceof ApiError) return error.status
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const status = (error as { response?: { status?: unknown } }).response?.status
    return typeof status === 'number' ? status : null
  }
  return null
}

export async function fetchProductReviews(
  productId: number,
  signal?: AbortSignal,
): Promise<ProductReviewsResponse> {
  if (isMockApiEnabled()) {
    return getMockReviewsForProduct(productId)
  }

  try {
    const response = await apiClient.get<ProductReviewsResponse | ProductReview[]>(
      `/products/${productId}/reviews`,
      { signal },
    )
    const data = response.data
    if (Array.isArray(data)) {
      return { items: data, total: data.length, avg_rating: computeAverage(data) }
    }
    const items = Array.isArray(data.items) ? data.items : []
    return {
      items,
      total: typeof data.total === 'number' ? data.total : items.length,
      avg_rating: typeof data.avg_rating === 'number' ? data.avg_rating : computeAverage(items),
    }
  } catch (error) {
    if (getReviewErrorStatus(error) === 404) {
      return { items: [], total: 0, avg_rating: null }
    }
    throw error
  }
}

export async function createProductReview(
  productId: number,
  payload: CreateReviewPayload,
): Promise<ProductReview> {
  if (isMockApiEnabled()) {
    const created: ProductReview = {
      id: Date.now(),
      author_name: 'Khách hàng Bike Shop',
      rating: payload.rating,
      comment: payload.comment.trim(),
      created_at: new Date().toISOString(),
      verified_purchase: true,
    }
    const existing = mockReviewStore.get(productId) ?? []
    mockReviewStore.set(productId, [created, ...existing])
    return created
  }

  const response = await apiClient.post<ProductReview>(`/products/${productId}/reviews`, {
    rating: payload.rating,
    comment: payload.comment.trim(),
  })
  return response.data
}
