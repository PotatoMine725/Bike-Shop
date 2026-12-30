import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { apiClient } from '@/api/client'
import App from '@/App'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'
import { messages } from '@/lib/messages'
import { useAuthStore } from '@/stores/authStore'
import { useCartStore } from '@/stores/cartStore'

function createTestClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })
}

afterEach(() => {
  vi.restoreAllMocks()
  clearAccessToken()
  useAuthStore.getState().clearSession()
  useCartStore.getState().clearCart()
  useCartStore.getState().clearMergeAdjustments()
})

describe('Storefront real-API session and cart hydration', () => {
  it('hydrates header user initials from /auth/me and server cart count from /cart', async () => {
    setAccessToken('live-jwt-token')

    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/auth/me') {
        return {
          data: {
            id: 'user-42',
            username: 'minh.tran',
            first_name: 'Minh',
            last_name: 'Trần Quang',
            dob: '1999-03-10',
            roles: ['customer'],
          },
        }
      }
      if (url === '/cart') {
        return {
          data: {
            items: [],
            total_quantity: 4,
            subtotal: 12_000_000,
          },
        }
      }
      if (url === '/categories') {
        return { data: [] }
      }
      if (url === '/products') {
        return { data: { items: [], page: 1, page_size: 6, total: 0 } }
      }
      return { data: {} }
    })

    const client = createTestClient()
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(useAuthStore.getState().user?.username).toBe('minh.tran')
    })

    expect(screen.getByText('TM')).toBeInTheDocument()
    expect(await screen.findByText('4')).toBeInTheDocument()
  })

  it('merges pending guest cart items immediately after login when header queries server cart', async () => {
    useCartStore.getState().addItem(
      {
        variant_id: 101,
        sku: 'ROAD-101-M',
        product_slug: 'aerion-r7-carbon',
        product_name: 'Aerion R7 Carbon',
        image_url: null,
        attributes: { size: 'M' },
        unit_price: 38_500_000,
        stock: 5,
      },
      2,
    )
    setAccessToken('live-jwt-token')

    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: {
        cart: {
          items: [
            {
              id: 1,
              variant_id: 101,
              sku: 'ROAD-101-M',
              attributes: { size: 'M' },
              product_slug: 'aerion-r7-carbon',
              product_name: 'Aerion R7 Carbon',
              image_url: null,
              unit_price: 38_500_000,
              compare_at_price: null,
              quantity: 2,
              stock: 5,
              line_total: 77_000_000,
              status: 'ok',
            },
          ],
          total_quantity: 2,
          subtotal: 77_000_000,
        },
        adjustments: [],
      },
    })

    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/auth/me') {
        return {
          data: {
            id: 'user-42',
            username: 'minh.tran',
            first_name: 'Minh',
            last_name: 'Trần Quang',
            dob: '1999-03-10',
            roles: ['customer'],
          },
        }
      }
      if (url === '/categories') return { data: [] }
      if (url === '/products') return { data: { items: [], page: 1, page_size: 6, total: 0 } }
      return { data: {} }
    })

    const client = createTestClient()
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/cart/merge',
        { items: [{ variant_id: 101, quantity: 2 }] },
        expect.anything(),
      )
    })

    expect(useCartStore.getState().items).toHaveLength(0)
    expect(await screen.findByText('2')).toBeInTheDocument()
  })

  it('preserves merge adjustments notice on /cart when header merges guest cart', async () => {
    useCartStore.getState().addItem(
      {
        variant_id: 202,
        sku: 'MTB-202-L',
        product_slug: 'trail-x9',
        product_name: 'Trail X9',
        image_url: null,
        attributes: { size: 'L' },
        unit_price: 24_000_000,
        stock: 3,
      },
      2,
    )
    setAccessToken('live-jwt-token')

    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      data: {
        cart: { items: [], total_quantity: 0, subtotal: 0 },
        adjustments: [{ variant_id: 202, requested: 2, quantity: 0, reason: 'out_of_stock' }],
      },
    })

    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/auth/me') {
        return {
          data: {
            id: 'user-42',
            username: 'minh.tran',
            first_name: 'Minh',
            last_name: 'Trần Quang',
            dob: '1999-03-10',
            roles: ['customer'],
          },
        }
      }
      if (url === '/cart') {
        return { data: { items: [], total_quantity: 0, subtotal: 0 } }
      }
      return { data: {} }
    })

    const client = createTestClient()
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/cart']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/cart/merge',
        { items: [{ variant_id: 202, quantity: 2 }] },
        expect.anything(),
      )
    })

    expect(await screen.findByText(messages.cartAdjustmentsNotice)).toBeInTheDocument()
  })
})
