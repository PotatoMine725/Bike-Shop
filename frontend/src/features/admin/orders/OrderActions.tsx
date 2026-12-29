import { isOrderConflict, orderErrorMessage } from './orderErrors'
import { useId, useRef, useState } from 'react'
import { messages } from '@/lib/messages'
import { formatOrderMoney } from './format'
import { OrderConfirmationDialog } from './OrderConfirmationDialog'
import { allowedNextStatuses, canRefundOrder, canRetryRefund } from './orderWorkflow'
import type { AdminOrder, AdminOrderStatus } from './types'

interface OrderActionsProps {
  order: AdminOrder
  onChangeStatus: (status: AdminOrderStatus) => Promise<void>
  onRefund: () => Promise<AdminOrderStatus>
}
const button =
  'min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-4 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50'

export function OrderActions({ order, onChangeStatus, onRefund }: OrderActionsProps) {
  const m = messages.adminOrderManagement,
    titleId = useId(),
    inFlight = useRef(false)
  const [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    [feedback, setFeedback] = useState(''),
    [confirmation, setConfirmation] = useState<'cancel' | 'refund' | null>(null)
  const statuses = allowedNextStatuses(order.status)
  const refund = canRefundOrder(order)
  const retryRefund = canRetryRefund(order)
  const showRefund = refund || retryRefund
  const labels: Partial<Record<AdminOrderStatus, string>> = {
    processing: m.startProcessing,
    shipping: m.startShipping,
    delivered: m.confirmDelivery,
  }
  async function change(status: AdminOrderStatus) {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setError('')
    setFeedback('')
    try {
      await onChangeStatus(status)
      setFeedback(m.statusSuccess)
    } catch (cause) {
      setError(orderErrorMessage(cause))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }
  async function confirm() {
    try {
      await submitConfirmation()
    } catch (cause) {
      if (!isOrderConflict(cause)) throw cause
      setError(orderErrorMessage(cause))
    }
  }
  async function submitConfirmation() {
    if (confirmation === 'cancel') {
      await onChangeStatus('cancelled')
      setFeedback(m.statusSuccess)
    } else if (confirmation === 'refund') {
      const status = await onRefund()
      setFeedback(status === 'refunding' ? m.refundPending : m.refundSuccess)
    }
  }
  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] p-4 sm:p-5"
    >
      <h2 id={titleId} className="text-sm font-semibold">
        {m.process}
      </h2>
      {error && (
        <p role="alert" className="mt-2 text-sm text-[color:var(--admin-color-danger)]">
          {error}
        </p>
      )}
      {feedback && (
        <p role="status" className="mt-2 text-sm text-green-800">
          {feedback}
        </p>
      )}
      {statuses.length === 0 && !showRefund ? (
        <p className="mt-3 text-sm text-[color:var(--admin-color-muted)]">{m.noActions}</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {statuses
            .filter((status) => status !== 'cancelled')
            .map((status) => (
              <button
                key={status}
                type="button"
                disabled={pending || confirmation !== null}
                onClick={() => void change(status)}
                className={`${button} bg-[var(--admin-color-brand)] text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white`}
              >
                {pending ? m.processing : labels[status]}
              </button>
            ))}
          {statuses.includes('cancelled') && (
            <button
              type="button"
              disabled={pending || confirmation !== null}
              onClick={() => {
                setError('')
                setFeedback('')
                setConfirmation('cancel')
              }}
              className={`${button} text-red-700 hover:bg-red-50`}
            >
              {m.cancelOrder}
            </button>
          )}
          {showRefund && (
            <button
              type="button"
              disabled={pending || confirmation !== null}
              onClick={() => {
                setError('')
                setFeedback('')
                setConfirmation('refund')
              }}
              className={`${button} text-[color:var(--admin-color-accent)] hover:bg-[var(--admin-color-background)]`}
            >
              {retryRefund ? m.retryRefund : m.refund}
            </button>
          )}
        </div>
      )}
      {confirmation && (
        <OrderConfirmationDialog
          title={confirmation === 'cancel' ? m.cancelOrder : m.refundTitle}
          description={
            confirmation === 'cancel'
              ? m.cancelDescription(order.code)
              : m.refundDescription(order.code, formatOrderMoney(order.total))
          }
          confirmLabel={confirmation === 'cancel' ? m.confirmCancel : m.confirmRefund}
          onConfirm={confirm}
          onClose={() => setConfirmation(null)}
        />
      )}
    </section>
  )
}
