import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { StoreSelect, type StoreSelectOption } from '@/components/StoreSelect'

const OPTIONS: StoreSelectOption[] = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'price_asc', label: 'Giá thấp đến cao' },
  { value: 'price_desc', label: 'Giá cao đến thấp' },
]

function Harness({ initial = 'newest', onChangeSpy }: { initial?: string; onChangeSpy?: (v: string) => void }) {
  const [value, setValue] = useState(initial)
  return (
    <div>
      <label htmlFor="sort-select">Sắp xếp</label>
      <StoreSelect
        id="sort-select"
        label="Sắp xếp"
        value={value}
        options={OPTIONS}
        onChange={(next) => {
          setValue(next)
          onChangeSpy?.(next)
        }}
      />
    </div>
  )
}

describe('StoreSelect', () => {
  it('exposes accessible label and selects an option via mouse click', async () => {
    const onChangeSpy = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChangeSpy={onChangeSpy} />)

    const trigger = screen.getByRole('button', { name: 'Sắp xếp: Mới nhất' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')

    const listbox = screen.getByRole('listbox', { name: 'Sắp xếp' })
    await user.click(within(listbox).getByRole('option', { name: 'Giá cao đến thấp' }))

    expect(onChangeSpy).toHaveBeenCalledWith('price_desc')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sắp xếp: Giá cao đến thấp' })).toHaveFocus()
  })

  it('supports keyboard navigation with ArrowDown, ArrowUp, Enter, and Escape', async () => {
    const onChangeSpy = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChangeSpy={onChangeSpy} />)

    const trigger = screen.getByRole('button', { name: 'Sắp xếp: Mới nhất' })
    trigger.focus()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('listbox', { name: 'Sắp xếp' })).toBeInTheDocument()

    await user.keyboard('{ArrowDown}{Enter}')
    expect(onChangeSpy).toHaveBeenCalledWith('price_asc')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('listbox', { name: 'Sắp xếp' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})
