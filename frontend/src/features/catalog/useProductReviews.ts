import { QueryClient, QueryClientContext, useMutation, useQuery } from '@tanstack/react-query'
import { useContext, useMemo, useState } from 'react'

import {
  createProductReview,
  fetchProductReviews,
  getReviewErrorStatus,
  type CreateReviewPayload,
  type ProductReview,
  type ProductReviewsResponse,
} from '@/features/catalog/reviewsApi'
import { messages } from '@/lib/messages'

const FALLBACK_QUERY_CLIENT = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})

export interface ReviewSubmitFeedback {
  kind: 'success' | 'error' | 'auth'
  message: string
}

export function useProductReviews(productId: number) {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const queryKey = useMemo(() => ['products', productId, 'reviews'] as const, [productId])

  const [submitFeedback, setSubmitFeedback] = useState<ReviewSubmitFeedback | null>(null)

  const query = useQuery<ProductReviewsResponse>(
    {
      queryKey,
      enabled: Boolean(contextClient) && productId > 0,
      retry: false,
      queryFn: ({ signal }) => fetchProductReviews(productId, signal),
    },
    queryClient,
  )

  const mutation = useMutation<ProductReview, unknown, CreateReviewPayload>(
    {
      mutationFn: async (payload) => {
        setSubmitFeedback(null)
        return createProductReview(productId, payload)
      },
      onSuccess: () => {
        setSubmitFeedback({ kind: 'success', message: messages.reviewsSubmitSuccess })
        void queryClient.invalidateQueries({ queryKey })
      },
      onError: (error) => {
        const status = getReviewErrorStatus(error)
        if (status === 401) {
          setSubmitFeedback({ kind: 'auth', message: messages.reviewsErrorAuth })
          return
        }
        if (status === 403) {
          setSubmitFeedback({ kind: 'error', message: messages.reviewsErrorNotPurchased })
          return
        }
        if (status === 409) {
          setSubmitFeedback({ kind: 'error', message: messages.reviewsErrorDuplicate })
          return
        }
        setSubmitFeedback({ kind: 'error', message: messages.reviewsErrorGeneric })
      },
    },
    queryClient,
  )

  return {
    items: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    avgRating: query.data?.avg_rating ?? null,
    isLoading: query.isPending,
    isError: query.isError,
    retry: () => void query.refetch(),
    submitReview: (payload: CreateReviewPayload, onSuccess?: () => void) => {
      if (mutation.isPending) return
      mutation.mutate(payload, { onSuccess })
    },
    isSubmitting: mutation.isPending,
    submitFeedback,
    setValidationError: (message: string) => setSubmitFeedback({ kind: 'error', message }),
    clearFeedback: () => setSubmitFeedback(null),
  }
}
