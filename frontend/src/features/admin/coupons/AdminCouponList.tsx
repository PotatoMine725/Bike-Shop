import { type FormEvent, useState } from 'react'

import { ApiError } from '@/api/client'
import { messages } from '@/lib/messages'

import { CouponForm } from './CouponForm'
import { defaultCouponQuery, type AdminCoupon, type AdminCouponQuery } from './types'
import { useAdminCouponMutations, useAdminCoupons } from './useAdminCoupons'

const buttonClass =
  'min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-medium hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)] disabled:cursor-not-allowed disabled:opacity-50'
const countFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const dateTimeFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
})

function formatMoney(value: number): string {
  return `${countFormat.format(value)}đ`
}

function formatDiscount(coupon: AdminCoupon): string {
  return coupon.type === 'percent' ? `${coupon.value}%` : formatMoney(coupon.value)
}

function formatValidity(coupon: AdminCoupon): string {
  if (!coupon.starts_at && !coupon.expires_at) return messages.adminCoupon.noSchedule
  const parts: string[] = []
  if (coupon.starts_at) {
    parts.push(`${messages.adminCoupon.fromPrefix} ${dateTimeFormat.format(new Date(coupon.starts_at))}`)
  }
  if (coupon.expires_at) {
    parts.push(`${messages.adminCoupon.toPrefix} ${dateTimeFormat.format(new Date(coupon.expires_at))}`)
  }
  return parts.join(' – ')
}

type FormState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; coupon: AdminCoupon }

export function AdminCouponList() {
  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState<AdminCouponQuery>(defaultCouponQuery)
  const [formState, setFormState] = useState<FormState>({ mode: 'closed' })
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [feedback, setFeedback] = useState('')
  const [actionError, setActionError] = useState('')

  const coupons = useAdminCoupons(query)
  const mutations = useAdminCouponMutations()

  if (
    coupons.data &&
    !coupons.isPlaceholderData &&
    coupons.data.items.length === 0 &&
    query.page > 1
  ) {
    const validPage = Math.max(1, Math.ceil(coupons.data.total / coupons.data.page_size))
    if (query.page !== validPage) {
      setQuery((current) => ({ ...current, page: validPage }))
    }
  }

  function applySearch(event: FormEvent) {
    event.preventDefault()
    setQuery({ ...defaultCouponQuery, q: searchInput.trim() })
  }

  function resetSearch() {
    setSearchInput('')
    setQuery(defaultCouponQuery)
  }

  async function handleToggle(coupon: AdminCoupon) {
    setActionError('')
    setFeedback('')
    try {
      const nextActive = !coupon.is_active
      await mutations.update.mutateAsync({ id: coupon.id, payload: { is_active: nextActive } })
      setFeedback(
        nextActive
          ? messages.adminCoupon.feedback.enabled(coupon.code)
          : messages.adminCoupon.feedback.disabled(coupon.code),
      )
    } catch (error) {
      setActionError(
        error instanceof ApiError && error.message
          ? error.message
          : messages.adminCoupon.errors.toggleFailed,
      )
    }
  }

  async function handleDelete(coupon: AdminCoupon) {
    setActionError('')
    setFeedback('')
    try {
      await mutations.remove.mutateAsync(coupon.id)
      setConfirmDeleteId(null)
      setFeedback(messages.adminCoupon.feedback.deleted(coupon.code))
    } catch (error) {
      setConfirmDeleteId(null)
      if (error instanceof ApiError && error.status === 409 && error.code === 'coupon_in_use') {
        setActionError(messages.adminCoupon.errors.inUse)
        return
      }
      setActionError(
        error instanceof ApiError && error.message
          ? error.message
          : messages.adminCoupon.errors.deleteFailed,
      )
    }
  }

  const pageData = coupons.data
  const start = pageData ? (pageData.page - 1) * pageData.page_size + 1 : 0
  const end = pageData ? Math.min(pageData.page * pageData.page_size, pageData.total) : 0

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{messages.adminCoupon.title}</h1>
        <button
          type="button"
          onClick={() => {
            setActionError('')
            setFormState({ mode: 'create' })
          }}
          className="inline-flex min-h-10 items-center rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)]"
        >
          {messages.adminCoupon.create}
        </button>
      </div>

      {feedback && (
        <p
          role="status"
          className="mt-4 rounded-sm border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {feedback}
        </p>
      )}
      {actionError && (
        <p
          role="alert"
          className="mt-4 rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {actionError}
        </p>
      )}

      {formState.mode !== 'closed' && (
        <div className="mt-5">
          <CouponForm
            key={formState.mode === 'edit' ? formState.coupon.id : 'create'}
            coupon={formState.mode === 'edit' ? formState.coupon : undefined}
            onSubmitCreate={async (payload) => {
              const created = await mutations.create.mutateAsync(payload)
              setFormState({ mode: 'closed' })
              setActionError('')
              setFeedback(messages.adminCoupon.feedback.created(created.code))
            }}
            onSubmitUpdate={async (id, payload) => {
              const updated = await mutations.update.mutateAsync({ id, payload })
              setFormState({ mode: 'closed' })
              setActionError('')
              setFeedback(messages.adminCoupon.feedback.updated(updated.code))
            }}
            onCancel={() => setFormState({ mode: 'closed' })}
          />
        </div>
      )}

      <div className="mt-5 min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]">
        <form
          onSubmit={applySearch}
          className="flex flex-wrap items-end gap-3 border-b border-[color:var(--admin-color-border)] p-4"
        >
          <div className="min-w-56 flex-1">
            <label htmlFor="coupon-search" className="block text-sm font-medium">
              {messages.adminCoupon.searchLabel}
            </label>
            <input
              id="coupon-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={messages.adminCoupon.searchPlaceholder}
              className="mt-1 min-h-10 w-full rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)]"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="min-h-10 rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)]"
            >
              {messages.adminCoupon.apply}
            </button>
            <button type="button" onClick={resetSearch} className={buttonClass}>
              {messages.adminCoupon.reset}
            </button>
          </div>
        </form>

        {coupons.isPending && (
          <p role="status" className="px-4 py-8 text-sm text-[color:var(--admin-color-muted)]">
            {messages.adminCoupon.loading}
          </p>
        )}

        {coupons.isError && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-5">
            <p role="alert" className="text-sm text-red-700">
              {messages.adminCoupon.error}
            </p>
            <button
              type="button"
              onClick={() => void coupons.refetch()}
              disabled={coupons.isFetching}
              className={buttonClass}
            >
              {messages.adminCoupon.retry}
            </button>
          </div>
        )}

        {pageData && (
          <>
            {pageData.items.length > 0 ? (
              <div
                role="region"
                aria-label={messages.adminCoupon.tableLabel}
                tabIndex={0}
                className="overflow-x-auto"
              >
                <table className="w-full min-w-[48rem] text-sm">
                  <thead className="border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] text-[color:var(--admin-color-muted)]">
                    <tr>
                      <th scope="col" className="px-4 py-3 text-left font-medium">
                        {messages.adminCoupon.columns.code}
                      </th>
                      <th scope="col" className="px-4 py-3 text-left font-medium">
                        {messages.adminCoupon.columns.discount}
                      </th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">
                        {messages.adminCoupon.columns.minOrder}
                      </th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">
                        {messages.adminCoupon.columns.usage}
                      </th>
                      <th scope="col" className="px-4 py-3 text-left font-medium">
                        {messages.adminCoupon.columns.validity}
                      </th>
                      <th scope="col" className="px-4 py-3 text-left font-medium">
                        {messages.adminCoupon.columns.status}
                      </th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">
                        {messages.adminCoupon.columns.actions}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[color:var(--admin-color-border)]">
                    {pageData.items.map((coupon) => (
                      <tr key={coupon.id}>
                        <th scope="row" className="px-4 py-3 text-left font-mono font-semibold">
                          {coupon.code}
                        </th>
                        <td className="px-4 py-3 tabular-nums">{formatDiscount(coupon)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatMoney(coupon.min_order)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {countFormat.format(coupon.used_count)} /{' '}
                          {coupon.max_uses == null
                            ? messages.adminCoupon.unlimited
                            : countFormat.format(coupon.max_uses)}
                        </td>
                        <td className="px-4 py-3 text-xs text-[color:var(--admin-color-muted)]">
                          {formatValidity(coupon)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-sm px-2 py-0.5 text-xs font-medium ${
                              coupon.is_active
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-stone-100 text-stone-700'
                            }`}
                          >
                            {coupon.is_active
                              ? messages.adminCoupon.active
                              : messages.adminCoupon.inactive}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {confirmDeleteId === coupon.id ? (
                            <div
                              role="alertdialog"
                              aria-label={messages.adminCoupon.confirmDelete(coupon.code)}
                              className="inline-flex flex-wrap items-center justify-end gap-2"
                            >
                              <span className="text-xs text-red-700">
                                {messages.adminCoupon.confirmDelete(coupon.code)}
                              </span>
                              <button
                                type="button"
                                disabled={mutations.remove.isPending}
                                onClick={() => void handleDelete(coupon)}
                                className="min-h-8 rounded-sm bg-red-600 px-2.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                {messages.adminCoupon.delete}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-8 rounded-sm border border-[color:var(--admin-color-border)] px-2.5 text-xs font-medium"
                              >
                                {messages.adminCoupon.cancel}
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                aria-label={`${messages.adminCoupon.edit} ${coupon.code}`}
                                onClick={() => {
                                  setActionError('')
                                  setFormState({ mode: 'edit', coupon })
                                }}
                                className="min-h-8 rounded-sm border border-[color:var(--admin-color-border)] px-2.5 text-xs font-medium hover:bg-[var(--admin-color-background)]"
                              >
                                {messages.adminCoupon.edit}
                              </button>
                              <button
                                type="button"
                                disabled={mutations.update.isPending}
                                aria-label={`${coupon.is_active ? messages.adminCoupon.disable : messages.adminCoupon.enable} ${coupon.code}`}
                                onClick={() => void handleToggle(coupon)}
                                className="min-h-8 rounded-sm border border-[color:var(--admin-color-border)] px-2.5 text-xs font-medium hover:bg-[var(--admin-color-background)] disabled:opacity-50"
                              >
                                {coupon.is_active
                                  ? messages.adminCoupon.disable
                                  : messages.adminCoupon.enable}
                              </button>
                              <button
                                type="button"
                                aria-label={`${messages.adminCoupon.delete} ${coupon.code}`}
                                onClick={() => setConfirmDeleteId(coupon.id)}
                                className="min-h-8 rounded-sm border border-red-200 px-2.5 text-xs font-medium text-red-700 hover:bg-red-50"
                              >
                                {messages.adminCoupon.delete}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p
                role="status"
                className="px-4 py-10 text-center text-sm text-[color:var(--admin-color-muted)]"
              >
                {messages.adminCoupon.empty}
              </p>
            )}

            <nav
              aria-label={messages.adminCoupon.pagination}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--admin-color-border)] px-4 py-3"
            >
              <p
                aria-live="polite"
                className="text-sm text-[color:var(--admin-color-muted)] tabular-nums"
              >
                {pageData.total === 0
                  ? messages.adminCoupon.zeroResults
                  : messages.adminCoupon.resultRange(
                      countFormat.format(start),
                      countFormat.format(end),
                      countFormat.format(pageData.total),
                    )}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={coupons.isPlaceholderData || pageData.page <= 1}
                  onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))}
                  className={buttonClass}
                >
                  {messages.adminCoupon.previousPage}
                </button>
                <button
                  type="button"
                  disabled={coupons.isPlaceholderData || end >= pageData.total}
                  onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
                  className={buttonClass}
                >
                  {messages.adminCoupon.nextPage}
                </button>
              </div>
            </nav>
          </>
        )}
      </div>
    </>
  )
}

