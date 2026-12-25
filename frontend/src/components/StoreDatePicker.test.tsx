import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { StoreDatePicker } from '@/components/StoreDatePicker'
import { messages } from '@/lib/messages'

function Harness({
  initial = '',
  required = true,
  maxDate = '2026-06-15',
  onChangeSpy,
}: {
  initial?: string
  required?: boolean
  maxDate?: string
  onChangeSpy?: (v: string) => void
}) {
  const [dob, setDob] = useState(initial)
  return (
    <form>
      <label htmlFor="dob-input">{messages.dateOfBirth}</label>
      <StoreDatePicker
        id="dob-input"
        value={dob}
        required={required}
        maxDate={maxDate}
        onChange={(next) => {
          setDob(next)
          onChangeSpy?.(next)
        }}
      />
    </form>
  )
}

describe('StoreDatePicker', () => {
  it('exposes accessible name and required state, and picks a date via month/year grids', async () => {
    const onChangeSpy = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChangeSpy={onChangeSpy} />)

    const trigger = screen.getByRole('button', {
      name: `${messages.dateOfBirth}: ${messages.datePickerPlaceholder}`,
    })
    expect(trigger).toHaveAttribute('aria-required', 'true')
    expect(screen.getByLabelText(messages.dateOfBirth)).toBeRequired()

    await user.click(trigger)
    const dialog = screen.getByRole('dialog', { name: messages.dateOfBirth })

    // Switch year to 2003
    await user.click(within(dialog).getByRole('button', { name: /2000/ }))
    await user.click(within(dialog).getByRole('button', { name: '2003' }))

    // Switch month to Tháng 5
    await user.click(within(dialog).getByRole('button', { name: /Tháng 1/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Tháng 5' }))

    // Pick day 12
    await user.click(within(dialog).getByRole('button', { name: '12' }))

    expect(onChangeSpy).toHaveBeenCalledWith('2003-05-12')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: `${messages.dateOfBirth}: 12/05/2003` }),
    ).toHaveFocus()
  })

  it('disables future dates after maxDate and closes on Escape', async () => {
    const user = userEvent.setup()
    render(<Harness initial="2026-06-10" maxDate="2026-06-15" />)

    const trigger = screen.getByRole('button', { name: `${messages.dateOfBirth}: 10/06/2026` })
    await user.click(trigger)

    const dialog = screen.getByRole('dialog', { name: messages.dateOfBirth })
    expect(within(dialog).getByRole('button', { name: '15' })).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: '16' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: '20' })).toBeDisabled()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})
