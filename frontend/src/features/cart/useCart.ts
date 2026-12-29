import { QueryClient, QueryClientContext, useMutation, useQuery } from '@tanstack/react-query'
import { useCallback, useContext, useMemo, useState, useSyncExternalStore } from 'react'

import { ApiError } from '@/api/client'
import { isMockApiEnabled } from '@/api/dataMode'
import { getAccessToken, subscribeToAuthChanges } from '@/features/auth/session'
import {
  buildGuestCartData,
  deleteServerCartItem,
  fetchServerCart,
  mergeGuestCartToServer,
  updateServerCartItem,
  type CartAdjustment,
  type CartData,
} from '@/features/cart/cartData'
import { messages } from '@/lib/messages'
import { useCartStore } from '@/stores/cartStore'

export interface CartState {
  status: 'loading' | 'success' | 'auth_required' | 'error'
  cart: CartData
  adjustments: CartAdjustment[]
  errorMessage: string | null
  isMutating: boolean
  updateQuantity: (itemId: number, quantity: number) => void
  removeItem: (itemId: number) => void
  retry: () => void
}

const EMPTY_CART: CartData = { items: [], total_quantity: 0, subtotal: 0 }
const FALLBACK_QUERY_CLIENT = new QueryClient()

export function useCart(): CartState {
  const contextClient = useContext(QueryClientContext)
  const activeClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const accessToken = useSyncExternalStore(subscribeToAuthChanges, getAccessToken, () => null)

  const guestItems = useCartStore((s) => s.items)
  const updateGuestQty = useCartStore((s) => s.updateQuantity)
  const removeGuestItem = useCartStore((s) => s.removeItem)

  const useServerCart = Boolean(contextClient && accessToken && !isMockApiEnabled())
  const [adjustments, setAdjustments] = useState<CartAdjustment[]>([])
  const [mutationError, setMutationError] = useState<string | null>(null)
  const [authExpired, setAuthExpired] = useState(false)

  const cartQueryKey = useMemo(() => ['cart', accessToken ?? 'guest'], [accessToken])

  const cartQuery = useQuery(
    {
      queryKey: cartQueryKey,
      enabled: useServerCart,
      staleTime: 0,
      refetchOnMount: 'always',
      queryFn: async ({ signal }) => {
        try {
          const pendingPayload = useCartStore.getState().toMergePayload()
          if (pendingPayload.items.length > 0) {
            const merged = await mergeGuestCartToServer(pendingPayload, signal)
            useCartStore.getState().clearCart()
            setAdjustments(merged.adjustments)
            return merged.cart
          }
          return await fetchServerCart(signal)
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            setAuthExpired(true)
          }
          throw error
        }
      },
    },
    activeClient,
  )

  const handleMutationError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        setAuthExpired(true)
        return
      }
      if (error instanceof ApiError && (error.status === 404 || error.status === 409)) {
        setMutationError(error.message)
        void activeClient.invalidateQueries({ queryKey: cartQueryKey })
        void activeClient.invalidateQueries({ queryKey: ['checkout'] })
        return
      }
      setMutationError(error instanceof Error ? error.message : messages.cartUpdateError)
    },
    [activeClient, cartQueryKey],
  )

  const updateMutation = useMutation(
    {
      mutationFn: ({ itemId, quantity }: { itemId: number; quantity: number }) =>
        updateServerCartItem(itemId, quantity),
      onSuccess: (cart) => {
        setMutationError(null)
        activeClient.setQueryData(cartQueryKey, cart)
        void activeClient.invalidateQueries({ queryKey: ['checkout'] })
      },
      onError: handleMutationError,
    },
    activeClient,
  )

  const deleteMutation = useMutation(
    {
      mutationFn: (itemId: number) => deleteServerCartItem(itemId),
      onSuccess: (cart) => {
        setMutationError(null)
        activeClient.setQueryData(cartQueryKey, cart)
        void activeClient.invalidateQueries({ queryKey: ['checkout'] })
      },
      onError: handleMutationError,
    },
    activeClient,
  )

  const refetch = cartQuery.refetch
  const retry = useCallback(() => {
    setMutationError(null)
    void refetch()
  }, [refetch])

  const updateMutate = updateMutation.mutate
  const deleteMutate = deleteMutation.mutate

  const updateQuantity = useCallback(
    (itemId: number, quantity: number) => {
      if (useServerCart) {
        updateMutate({ itemId, quantity })
        return
      }
      updateGuestQty(itemId, quantity)
    },
    [useServerCart, updateMutate, updateGuestQty],
  )

  const removeItem = useCallback(
    (itemId: number) => {
      if (useServerCart) {
        deleteMutate(itemId)
        return
      }
      removeGuestItem(itemId)
    },
    [useServerCart, deleteMutate, removeGuestItem],
  )

  const guestCartData = useMemo(() => buildGuestCartData(guestItems), [guestItems])

  if (authExpired) {
    return {
      status: 'auth_required',
      cart: EMPTY_CART,
      adjustments: [],
      errorMessage: messages.cartAuthRequired,
      isMutating: false,
      updateQuantity,
      removeItem,
      retry,
    }
  }

  if (!useServerCart) {
    return {
      status: 'success',
      cart: guestCartData,
      adjustments: [],
      errorMessage: null,
      isMutating: false,
      updateQuantity,
      removeItem,
      retry,
    }
  }

  if (cartQuery.isPending) {
    return {
      status: 'loading',
      cart: EMPTY_CART,
      adjustments: [],
      errorMessage: null,
      isMutating: false,
      updateQuantity,
      removeItem,
      retry,
    }
  }

  if (cartQuery.isError) {
    if (cartQuery.error instanceof ApiError && cartQuery.error.status === 401) {
      return {
        status: 'auth_required',
        cart: EMPTY_CART,
        adjustments: [],
        errorMessage: messages.cartAuthRequired,
        isMutating: false,
        updateQuantity,
        removeItem,
        retry,
      }
    }
    const errorMessage =
      cartQuery.error instanceof Error && cartQuery.error.message
        ? cartQuery.error.message
        : messages.cartLoadError
    return {
      status: 'error',
      cart: EMPTY_CART,
      adjustments: [],
      errorMessage,
      isMutating: false,
      updateQuantity,
      removeItem,
      retry,
    }
  }

  return {
    status: 'success',
    cart: cartQuery.data,
    adjustments,
    errorMessage: mutationError,
    isMutating: updateMutation.isPending || deleteMutation.isPending,
    updateQuantity,
    removeItem,
    retry,
  }
}
