import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { apiClient } from '@/api/client'
import App from '@/App'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'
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
})
