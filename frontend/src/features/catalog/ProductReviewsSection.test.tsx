import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { ApiError, apiClient } from '@/api/client'
import { ProductReviewsSection } from '@/features/catalog/ProductReviewsSection'
import {
  createProductReview,
  fetchProductReviews,
  type ProductReviewsResponse,
} from '@/features/catalog/reviewsApi'

function renderReviews(productId = 1) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/products/aerion-r7-carbon']}>
        <Routes>
          <Route
            path="/products/aerion-r7-carbon"
            element={<ProductReviewsSection productId={productId} fallbackAvgRating={4.9} />}
          />
          <Route path="/login" element={<h1>Đăng nhập</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const sampleReviews: ProductReviewsResponse = {
  items: [
    {
      id: 1,
      author_name: 'Nguyễn Minh Khôi',
      rating: 5,
      comment: 'Khung carbon rất nhẹ và cứng cáp khi chạy đường trường.',
      created_at: '2026-12-20T09:30:00Z',
      verified_purchase: true,
    },
    {
      id: 2,
      author_name: 'Trần Quốc Huy',
      rating: 4,
      comment: 'Xe đẹp đúng thông số, giao hàng nhanh và đóng thùng kỹ.',
      created_at: '2026-12-18T10:00:00Z',
      verified_purchase: true,
    },
  ],
  total: 2,
  avg_rating: 4.5,
}

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test('reviewsApi uses real apiClient, handles 404 gracefully, and supports mock mode', async () => {
  const getSpy = vi
    .spyOn(apiClient, 'get')
    .mockResolvedValueOnce({ data: sampleReviews })
    .mockRejectedValueOnce(new ApiError('Not found', 404, 'not_found'))
  const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
    data: {
      id: 3,
      author_name: 'An Nguyễn',
      rating: 5,
      comment: 'Trải nghiệm tuyệt vời sau 200km.',
      created_at: '2026-12-24T10:00:00Z',
    },
  })

  expect(await fetchProductReviews(1)).toEqual(sampleReviews)
  expect(getSpy).toHaveBeenCalledWith('/products/1/reviews', { signal: undefined })

  expect(await fetchProductReviews(99)).toEqual({ items: [], total: 0, avg_rating: null })

  await createProductReview(1, { rating: 5, comment: '  Trải nghiệm tuyệt vời sau 200km.  ' })
  expect(postSpy).toHaveBeenCalledWith('/products/1/reviews', {
    rating: 5,
    comment: 'Trải nghiệm tuyệt vời sau 200km.',
  })

  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const mockData = await fetchProductReviews(1)
  expect(mockData.items.length).toBeGreaterThan(0)
  expect(getSpy).toHaveBeenCalledTimes(2)
})

test('renders review summary, filters by star level, validates comment, and submits review', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValue({ data: sampleReviews })
  const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
    data: {
      id: 3,
      author_name: 'Lê Thảo Vy',
      rating: 4,
      comment: 'Chạy rất đầm tay, tư vấn chọn size rất chuẩn.',
      created_at: '2026-12-24T12:00:00Z',
    },
  })

  const user = userEvent.setup()
  renderReviews(1)

  expect(await screen.findByText('Nguyễn Minh Khôi')).toBeInTheDocument()
  expect(screen.getByText('Trần Quốc Huy')).toBeInTheDocument()
  expect(screen.getByText('4.5')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: '4 ★' }))
  expect(screen.queryByText('Nguyễn Minh Khôi')).not.toBeInTheDocument()
  expect(screen.getByText('Trần Quốc Huy')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: /Tất cả/ }))
  expect(screen.getByText('Nguyễn Minh Khôi')).toBeInTheDocument()

  // Short comment rejected client-side
  await user.type(screen.getByLabelText('Nhận xét chi tiết'), 'Tốt')
  await user.click(screen.getByRole('button', { name: 'Gửi đánh giá' }))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Vui lòng nhập nhận xét tối thiểu 10 ký tự.',
  )
  expect(postSpy).not.toHaveBeenCalled()

  // Valid submission
  await user.clear(screen.getByLabelText('Nhận xét chi tiết'))
  await user.type(
    screen.getByLabelText('Nhận xét chi tiết'),
    'Chạy rất đầm tay, tư vấn chọn size rất chuẩn.',
  )
  await user.click(screen.getByRole('button', { name: 'Gửi đánh giá' }))

  expect(postSpy).toHaveBeenCalledWith('/products/1/reviews', {
    rating: 5,
    comment: 'Chạy rất đầm tay, tư vấn chọn size rất chuẩn.',
  })
  expect(
    await screen.findByText('Cảm ơn bạn! Đánh giá của bạn đã được ghi nhận.'),
  ).toBeInTheDocument()
})

test('shows actionable errors for 401 unauthenticated, 403 not purchased, and 409 duplicate', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValue({ data: sampleReviews })
  vi.spyOn(apiClient, 'post')
    .mockRejectedValueOnce(new ApiError('Unauthorized', 401, 'unauthorized'))
    .mockRejectedValueOnce(new ApiError('Forbidden', 403, 'not_purchased'))
    .mockRejectedValueOnce(new ApiError('Conflict', 409, 'duplicate_review'))

  const user = userEvent.setup()
  renderReviews(1)

  await screen.findByText('Nguyễn Minh Khôi')
  const textarea = screen.getByLabelText('Nhận xét chi tiết')
  const submitBtn = screen.getByRole('button', { name: 'Gửi đánh giá' })

  await user.type(textarea, 'Xe đạp rất chắc chắn và êm ái khi đạp đường dài.')
  await user.click(submitBtn)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Vui lòng đăng nhập để gửi đánh giá sản phẩm.',
  )
  expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login')

  await user.click(submitBtn)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Bạn cần mua và nhận sản phẩm này trước khi viết đánh giá.',
  )

  await user.click(submitBtn)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Bạn đã gửi đánh giá cho sản phẩm này trước đó.',
  )
})
