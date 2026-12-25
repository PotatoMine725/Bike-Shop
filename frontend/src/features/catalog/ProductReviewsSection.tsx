import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import { useProductReviews } from '@/features/catalog/useProductReviews'
import { messages } from '@/lib/messages'

const STAR_LEVELS = [5, 4, 3, 2, 1] as const

const RATING_LABELS: Record<number, string> = {
  1: messages.reviewsRating1,
  2: messages.reviewsRating2,
  3: messages.reviewsRating3,
  4: messages.reviewsRating4,
  5: messages.reviewsRating5,
}

function formatReviewDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(date)
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  }
  return (parts[0]?.slice(0, 2) ?? 'KH').toUpperCase()
}

function StarRow({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'md' }) {
  const dim = size === 'md' ? 'h-5 w-5' : 'h-4 w-4'
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} / 5 ${messages.reviewsStarUnit}`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg
          key={star}
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={`${dim} ${star <= Math.round(rating) ? 'text-orange-500' : 'text-neutral-200'}`}
          fill="currentColor"
        >
          <path d="M12 2.25 14.92 8.17l6.53.95-4.73 4.61 1.12 6.5L12 17.16l-5.84 3.07 1.12-6.5-4.73-4.61 6.53-.95L12 2.25Z" />
        </svg>
      ))}
    </span>
  )
}

export interface ProductReviewsSectionProps {
  productId: number
  fallbackAvgRating?: number | null
}

export function ProductReviewsSection({
  productId,
  fallbackAvgRating = null,
}: ProductReviewsSectionProps) {
  const reviews = useProductReviews(productId)
  const [starFilter, setStarFilter] = useState<number | null>(null)
  const [rating, setRating] = useState<number>(5)
  const [hoverRating, setHoverRating] = useState<number | null>(null)
  const [comment, setComment] = useState('')

  const displayedAvg = reviews.avgRating ?? fallbackAvgRating

  const distribution = useMemo(() => {
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
    for (const item of reviews.items) {
      const bucket = Math.min(5, Math.max(1, Math.round(item.rating)))
      counts[bucket] = (counts[bucket] ?? 0) + 1
    }
    return counts
  }, [reviews.items])

  const filteredItems = useMemo(() => {
    if (starFilter === null) return reviews.items
    return reviews.items.filter((item) => Math.round(item.rating) === starFilter)
  }, [reviews.items, starFilter])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (rating < 1 || rating > 5) {
      reviews.setValidationError(messages.reviewsValidationRating)
      return
    }
    if (comment.trim().length < 10) {
      reviews.setValidationError(messages.reviewsValidationComment)
      return
    }
    reviews.submitReview({ rating, comment: comment.trim() }, () => {
      setComment('')
      setRating(5)
    })
  }

  const activeStarPreview = hoverRating ?? rating

  return (
    <section
      aria-labelledby="product-reviews-heading"
      className="space-y-8 rounded-2xl border border-neutral-200/90 bg-white p-6 shadow-xs sm:p-8"
    >
      <div className="border-b border-neutral-100 pb-5">
        <h3
          id="product-reviews-heading"
          className="text-xl font-black tracking-tight text-neutral-950 uppercase"
        >
          {messages.reviewsHeading}
        </h3>
        <p className="mt-1 text-sm text-neutral-500">{messages.reviewsSubtitle}</p>
      </div>

      {/* Top Row: Rating Distribution Summary + Write a Review Form */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Rating Summary & Distribution */}
        <div className="space-y-5 rounded-2xl border border-neutral-100 bg-neutral-50/70 p-5 lg:col-span-5">
          <div className="flex items-center gap-5">
            <div className="text-center">
              <p className="text-4xl font-black tabular-nums text-neutral-950">
                {displayedAvg !== null ? displayedAvg.toFixed(1) : '—'}
              </p>
              <div className="mt-1">
                <StarRow rating={displayedAvg ?? 0} size="sm" />
              </div>
              <p className="mt-1 text-xs font-semibold tabular-nums text-neutral-500">
                {reviews.total} {messages.reviewsCountSuffix}
              </p>
            </div>

            <div className="flex-1 space-y-2 border-l border-neutral-200/80 pl-5">
              {STAR_LEVELS.map((star) => {
                const count = distribution[star] ?? 0
                const pct = reviews.total > 0 ? Math.round((count / reviews.total) * 100) : 0
                const isSelected = starFilter === star
                return (
                  <button
                    key={star}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setStarFilter((prev) => (prev === star ? null : star))}
                    className={`flex w-full items-center gap-2.5 rounded-md px-1.5 py-0.5 text-xs transition-colors ${
                      isSelected ? 'bg-orange-50 text-orange-700' : 'text-neutral-600 hover:bg-neutral-100'
                    }`}
                  >
                    <span className="w-10 shrink-0 text-left font-bold tabular-nums">
                      {star} {messages.reviewsStarUnit}
                    </span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-200/80">
                      <span
                        className="block h-full rounded-full bg-orange-500 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                    <span className="w-7 shrink-0 text-right font-semibold tabular-nums text-neutral-500">
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Quick star filter pills */}
          <div className="flex flex-wrap gap-1.5 border-t border-neutral-200/70 pt-4">
            <button
              type="button"
              aria-pressed={starFilter === null}
              onClick={() => setStarFilter(null)}
              className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                starFilter === null
                  ? 'bg-neutral-950 text-white'
                  : 'border border-neutral-200 bg-white text-neutral-700 hover:border-orange-500'
              }`}
            >
              {messages.reviewsFilterAll} ({reviews.total})
            </button>
            {STAR_LEVELS.map((star) => (
              <button
                key={star}
                type="button"
                aria-pressed={starFilter === star}
                onClick={() => setStarFilter((prev) => (prev === star ? null : star))}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  starFilter === star
                    ? 'bg-orange-500 text-white'
                    : 'border border-neutral-200 bg-white text-neutral-700 hover:border-orange-500'
                }`}
              >
                {star} ★
              </button>
            ))}
          </div>
        </div>

        {/* Write a Review Form */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="space-y-4 rounded-2xl border border-neutral-200/80 bg-white p-5 lg:col-span-7"
        >
          <div>
            <h4 className="text-base font-extrabold text-neutral-950">
              {messages.reviewsWriteTitle}
            </h4>
            <p className="mt-0.5 text-xs text-neutral-500">{messages.reviewsWriteSubtitle}</p>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-neutral-700">
              {messages.reviewsRatingLabel}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <div
                className="inline-flex items-center gap-1"
                role="group"
                aria-label={messages.reviewsRatingLabel}
                onMouseLeave={() => setHoverRating(null)}
              >
                {[1, 2, 3, 4, 5].map((star) => {
                  const filled = star <= activeStarPreview
                  return (
                    <button
                      key={star}
                      type="button"
                      aria-label={`${star} ${messages.reviewsStarUnit}`}
                      aria-pressed={rating === star}
                      onMouseEnter={() => setHoverRating(star)}
                      onClick={() => {
                        setRating(star)
                        reviews.clearFeedback()
                      }}
                      className="rounded-md p-1 transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className={`h-7 w-7 transition-colors ${
                          filled ? 'text-orange-500' : 'text-neutral-200'
                        }`}
                        fill="currentColor"
                      >
                        <path d="M12 2.25 14.92 8.17l6.53.95-4.73 4.61 1.12 6.5L12 17.16l-5.84 3.07 1.12-6.5-4.73-4.61 6.53-.95L12 2.25Z" />
                      </svg>
                    </button>
                  )
                })}
              </div>
              <span className="text-xs font-bold text-orange-600">
                {RATING_LABELS[activeStarPreview]}
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="product-review-comment"
                className="block text-xs font-semibold text-neutral-700"
              >
                {messages.reviewsCommentLabel}
              </label>
              <span className="text-[11px] tabular-nums text-neutral-400">
                {comment.length}/1000
              </span>
            </div>
            <textarea
              id="product-review-comment"
              rows={3}
              maxLength={1000}
              value={comment}
              onChange={(event) => {
                setComment(event.target.value)
                reviews.clearFeedback()
              }}
              placeholder={messages.reviewsCommentPlaceholder}
              className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-neutral-50 px-3.5 py-2.5 text-base text-neutral-900 transition-colors placeholder:text-neutral-400 focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none sm:text-sm"
            />
          </div>

          {reviews.submitFeedback && (
            <div
              role={reviews.submitFeedback.kind === 'success' ? 'status' : 'alert'}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${
                reviews.submitFeedback.kind === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              <span>{reviews.submitFeedback.message}</span>
              {reviews.submitFeedback.kind === 'auth' && (
                <Link
                  to="/login"
                  className="font-bold text-orange-600 underline underline-offset-4 hover:text-orange-700"
                >
                  {messages.login}
                </Link>
              )}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={reviews.isSubmitting}
              className="rounded-lg bg-neutral-950 px-6 py-2.5 text-xs font-bold tracking-wider text-white uppercase transition-colors hover:bg-orange-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {reviews.isSubmitting ? messages.reviewsSubmitting : messages.reviewsSubmitButton}
            </button>
          </div>
        </form>
      </div>

      {/* Review List */}
      <div className="space-y-4">
        {reviews.isLoading ? (
          <p className="py-6 text-center text-sm text-neutral-500">{messages.reviewsLoading}</p>
        ) : reviews.isError ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-neutral-50 p-5 text-sm text-neutral-700">
            <span>{messages.reviewsLoadError}</span>
            <button
              type="button"
              onClick={reviews.retry}
              className="rounded-lg border border-neutral-300 bg-white px-4 py-1.5 text-xs font-bold uppercase hover:border-orange-500 hover:text-orange-600"
            >
              {messages.retry}
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50/60 px-6 py-10 text-center text-sm text-neutral-500">
            {starFilter !== null ? messages.reviewsFilteredEmpty : messages.reviewsEmpty}
          </div>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {filteredItems.map((review) => (
              <li key={review.id} className="flex items-start gap-4 py-5 first:pt-2 last:pb-0">
                <div
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neutral-950 text-xs font-black text-white"
                >
                  {getInitials(review.author_name)}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="text-sm font-extrabold text-neutral-950">{review.author_name}</p>
                    {review.verified_purchase !== false && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {messages.reviewsVerifiedPurchase}
                      </span>
                    )}
                    <span className="text-xs text-neutral-400">
                      {formatReviewDate(review.created_at)}
                    </span>
                  </div>
                  <StarRow rating={review.rating} size="sm" />
                  <p className="text-sm leading-relaxed text-neutral-700">{review.comment}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
