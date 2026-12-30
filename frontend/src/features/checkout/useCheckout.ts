import { QueryClient, QueryClientContext, useMutation, useQuery } from '@tanstack/react-query'
import { useCallback, useContext, useMemo, useState, useSyncExternalStore } from 'react'

import { ApiError } from '@/api/client'
import { isMockApiEnabled } from '@/api/dataMode'
import { getAccessToken, subscribeToAuthChanges } from '@/features/auth/session'
import {
  computeMockQuote,
  createMockCheckoutResult,
  fetchOrderQuote,
  fetchServerCartSummary,
  mapCheckoutError,
  mapCouponError,
  mergePendingGuestCart,
  submitOrderCheckout,
  validateCouponCode,
  validateMockCouponCode,
  type CheckoutCartItem,
  type CheckoutPayload,
  type CheckoutResult,
  type CouponQuote,
  type OrderQuote,
} from '@/features/checkout/checkoutData'
import { messages } from '@/lib/messages'
import { useCartStore } from '@/stores/cartStore'

export interface CheckoutHookState {
  phase: 'loading' | 'auth_required' | 'empty' | 'quote_error' | 'ready' | 'completed'
  items: CheckoutCartItem[]
  quote: OrderQuote | null
  quoteError: string | null
  submitError: string | null
  isSubmitting: boolean
  orderResult: CheckoutResult | null
  appliedCoupon: CouponQuote | null
  couponError: string | null
  isApplyingCoupon: boolean
  applyCoupon: (code: string) => Promise<boolean>
  removeCoupon: () => void
  submit: (payload: CheckoutPayload) => Promise<void>
  clearSubmitError: () => void
  retryQuote: () => void
}

const FALLBACK_QUERY_CLIENT = new QueryClient()

export function useCheckout(onRedirect?: (url: string) => void): CheckoutHookState {
  const contextClient = useContext(QueryClientContext)
  const activeClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const accessToken = useSyncExternalStore(subscribeToAuthChanges, getAccessToken, () => null)
  const guestItems = useCartStore((s) => s.items)

  const useMock = !contextClient || isMockApiEnabled()
  const [authExpired, setAuthExpired] = useState(false)
  const [redirecting, setRedirecting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [orderResult, setOrderResult] = useState<CheckoutResult | null>(null)
  const [appliedCoupon, setAppliedCoupon] = useState<CouponQuote | null>(null)
  const [couponOrderQuote, setCouponOrderQuote] = useState<OrderQuote | null>(null)
  const [couponError, setCouponError] = useState<string | null>(null)
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false)

  const queryKey = useMemo(() => ['checkout', 'quote', accessToken ?? 'guest'], [accessToken])

  const checkoutQuery = useQuery(
    {
      queryKey,
      enabled: !useMock && Boolean(accessToken),
      staleTime: 0,
      gcTime: 0,
      refetchOnMount: 'always',
      queryFn: async ({ signal }) => {
        try {
          const pending = useCartStore.getState().toMergePayload()
          if (pending.items.length > 0) {
            await mergePendingGuestCart(pending, signal)
            useCartStore.getState().clearCart()
          }
          const cart = await fetchServerCartSummary(signal)
          if (cart.items.length === 0) {
            return { items: [] as CheckoutCartItem[], quote: null as OrderQuote | null }
          }
          const quote = await fetchOrderQuote(signal)
          return { items: cart.items, quote }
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

  const submitMutation = useMutation(
    {
      mutationFn: async (payload: CheckoutPayload) => {
        if (useMock) {
          return createMockCheckoutResult(computeMockQuote(guestItems, appliedCoupon).total)
        }
        const checkoutPayload: CheckoutPayload = appliedCoupon
          ? { ...payload, coupon_code: appliedCoupon.code }
          : payload
        return submitOrderCheckout(checkoutPayload)
      },
    },
    activeClient,
  )

  const refetchQuote = checkoutQuery.refetch
  const retryQuote = useCallback(() => {
    setAuthExpired(false)
    void refetchQuote()
  }, [refetchQuote])

  const clearSubmitError = useCallback(() => {
    setSubmitError(null)
  }, [])

  const mutateAsync = submitMutation.mutateAsync

  const submit = useCallback(
    async (payload: CheckoutPayload) => {
      if (submitMutation.isPending || redirecting) return
      setSubmitError(null)
      try {
        const result = await mutateAsync(payload)
        void activeClient.invalidateQueries({ queryKey: ['cart'] })
        void activeClient.invalidateQueries({ queryKey: ['orders'] })
        if (result.payment.checkout_url) {
          setRedirecting(true)
          if (onRedirect) {
            onRedirect(result.payment.checkout_url)
          } else {
            window.location.assign(result.payment.checkout_url)
          }
          return
        }
        setOrderResult(result)
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 401) {
          setAuthExpired(true)
          return
        }
        setSubmitError(mapCheckoutError(reason))
      }
    },
    [submitMutation.isPending, redirecting, mutateAsync, onRedirect, activeClient],
  )

  const mockQuote = useMemo(
    () => computeMockQuote(guestItems, appliedCoupon),
    [guestItems, appliedCoupon],
  )
  const activeSubtotal = useMock ? mockQuote.subtotal : (checkoutQuery.data?.quote?.subtotal ?? 0)

  const applyCoupon = useCallback(
    async (rawCode: string): Promise<boolean> => {
      const trimmed = rawCode.trim()
      if (!trimmed) {
        setCouponError(messages.checkoutCouponEmpty)
        return false
      }
      if (activeSubtotal <= 0 || isApplyingCoupon) return false
      setIsApplyingCoupon(true)
      try {
        if (useMock) {
          const couponQuote = validateMockCouponCode(trimmed, activeSubtotal)
          setCouponError(null)
          setAppliedCoupon(couponQuote)
          return true
        }
        const couponQuote = await validateCouponCode(trimmed, activeSubtotal)
        const updatedQuote = await fetchOrderQuote(undefined, couponQuote.code)
        setCouponError(null)
        setAppliedCoupon(couponQuote)
        setCouponOrderQuote(updatedQuote)
        return true
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 401) {
          setAuthExpired(true)
          return false
        }
        setAppliedCoupon(null)
        setCouponOrderQuote(null)
        setCouponError(mapCouponError(reason))
        return false
      } finally {
        setIsApplyingCoupon(false)
      }
    },
    [activeSubtotal, isApplyingCoupon, useMock],
  )

  const removeCoupon = useCallback(() => {
    setAppliedCoupon(null)
    setCouponOrderQuote(null)
    setCouponError(null)
  }, [])

  const couponControls = {
    appliedCoupon,
    couponError,
    isApplyingCoupon,
    applyCoupon,
    removeCoupon,
  }

  if (orderResult) {
    return {
      phase: 'completed',
      items: useMock ? guestItems : (checkoutQuery.data?.items ?? []),
      quote: useMock ? mockQuote : (checkoutQuery.data?.quote ?? null),
      quoteError: null,
      submitError: null,
      isSubmitting: false,
      orderResult,
      ...couponControls,
      submit,
      clearSubmitError,
      retryQuote,
    }
  }

  if (authExpired || (!useMock && !accessToken)) {
    return {
      phase: 'auth_required',
      items: [],
      quote: null,
      quoteError: null,
      submitError: null,
      isSubmitting: false,
      orderResult: null,
      ...couponControls,
      submit,
      clearSubmitError,
      retryQuote,
    }
  }

  if (useMock) {
    return {
      phase: guestItems.length === 0 ? 'empty' : 'ready',
      items: guestItems,
      quote: mockQuote,
      quoteError: null,
      submitError,
      isSubmitting: submitMutation.isPending || redirecting,
      orderResult: null,
      ...couponControls,
      submit,
      clearSubmitError,
      retryQuote,
    }
  }

  if (checkoutQuery.isPending || checkoutQuery.isFetching) {
    return {
      phase: 'loading',
      items: [],
      quote: null,
      quoteError: null,
      submitError: null,
      isSubmitting: false,
      orderResult: null,
      ...couponControls,
      submit,
      clearSubmitError,
      retryQuote,
    }
  }

  if (checkoutQuery.isError) {
    if (checkoutQuery.error instanceof ApiError && checkoutQuery.error.code === 'cart_empty') {
      return {
        phase: 'empty',
        items: [],
        quote: null,
        quoteError: null,
        submitError: null,
        isSubmitting: false,
        orderResult: null,
        ...couponControls,
        submit,
        clearSubmitError,
        retryQuote,
      }
    }
    const quoteError =
      checkoutQuery.error instanceof Error && checkoutQuery.error.message
        ? checkoutQuery.error.message
        : messages.checkoutQuoteError
    return {
      phase: 'quote_error',
      items: [],
      quote: null,
      quoteError,
      submitError: null,
      isSubmitting: false,
      orderResult: null,
      ...couponControls,
      submit,
      clearSubmitError,
      retryQuote,
    }
  }

  if (checkoutQuery.data.items.length === 0 || !checkoutQuery.data.quote) {
    return {
      phase: 'empty',
      items: [],
      quote: null,
      quoteError: null,
      submitError: null,
      isSubmitting: false,
      orderResult: null,
      ...couponControls,
      submit,
      clearSubmitError,
      retryQuote,
    }
  }

  return {
    phase: 'ready',
    items: checkoutQuery.data.items,
    quote: couponOrderQuote ?? checkoutQuery.data.quote,
    quoteError: null,
    submitError,
    isSubmitting: submitMutation.isPending || redirecting,
    orderResult: null,
    ...couponControls,
    submit,
    clearSubmitError,
    retryQuote,
  }
}
