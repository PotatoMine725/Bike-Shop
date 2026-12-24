import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { DateRangeFilter } from './DateRangeFilter'

const defaultRange = { from: '2026-12-14', to: '2026-12-20' }

test('applies a valid range only when the form is submitted', async () => {
  const user = userEvent.setup()
  const onApply = vi.fn()
  render(<DateRangeFilter range={defaultRange} onApply={onApply} />)

  const from = screen.getByLabelText('Từ ngày')
  const to = screen.getByLabelText('Đến ngày')
  expect(from).toHaveValue(defaultRange.from)
  expect(to).toHaveValue(defaultRange.to)

  fireEvent.change(from, { target: { value: '2026-12-01' } })
  fireEvent.change(to, { target: { value: '2026-12-18' } })
  expect(onApply).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(onApply).toHaveBeenCalledOnce()
  expect(onApply).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-18' })
})

test('accepts a single-day range', async () => {
  const user = userEvent.setup()
  const onApply = vi.fn()
  render(<DateRangeFilter range={defaultRange} onApply={onApply} />)

  fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: defaultRange.to } })
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(onApply).toHaveBeenCalledWith({ from: defaultRange.to, to: defaultRange.to })
})

test('rejects an inverted range and preserves the previously applied range', async () => {
  const user = userEvent.setup()
  const onApply = vi.fn()
  render(<DateRangeFilter range={defaultRange} onApply={onApply} />)

  const from = screen.getByLabelText('Từ ngày')
  const to = screen.getByLabelText('Đến ngày')
  fireEvent.change(from, { target: { value: '2026-12-21' } })
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))

  expect(onApply).not.toHaveBeenCalled()
  const error = screen.getByRole('alert')
  expect(error).toHaveTextContent('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.')
  expect(from).toHaveAttribute('aria-invalid', 'true')
  expect(to).toHaveAttribute('aria-invalid', 'true')
  expect(from).toHaveAttribute('aria-describedby', error.id)
  expect(from).toHaveFocus()

  fireEvent.change(to, { target: { value: '2026-12-22' } })
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(onApply).toHaveBeenCalledWith({ from: '2026-12-21', to: '2026-12-22' })
})

test('requires both dates and connects the error to the missing field', async () => {
  const user = userEvent.setup()
  const onApply = vi.fn()
  render(<DateRangeFilter range={defaultRange} onApply={onApply} />)

  const to = screen.getByLabelText('Đến ngày')
  fireEvent.change(to, { target: { value: '' } })
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))

  expect(onApply).not.toHaveBeenCalled()
  const error = screen.getByRole('alert')
  expect(error).toHaveTextContent('Vui lòng chọn đầy đủ khoảng thời gian.')
  expect(to).toHaveAttribute('aria-invalid', 'true')
  expect(to).toHaveAttribute('aria-describedby', error.id)
  expect(to).toHaveFocus()
})
