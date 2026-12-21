import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import ChatWidget from './ChatWidget'

const gate = vi.hoisted(() => {
  let release!: () => void
  const ready = new Promise<void>((r) => (release = r))
  return { ready, release }
})

// Hold the lazy ChatPanel import until the test releases it.
vi.mock('./ChatPanel', async () => {
  const actual = await vi.importActual<typeof import('./ChatPanel')>('./ChatPanel')
  await gate.ready
  return actual
})
vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api')
  return {
    ...actual,
    createSession: vi.fn().mockResolvedValue({ id: 'sid' }),
    getSession: vi.fn().mockResolvedValue(null),
  }
})

describe('ChatWidget while the panel chunk loads', () => {
  it('shows_a_loading_state_then_focuses_the_input', async () => {
    const user = userEvent.setup()
    render(<ChatWidget />)
    await user.click(screen.getByRole('button', { name: 'Mở trợ lý chat' }))

    const loading = screen.getByRole('button', { name: 'Đang tải trợ lý…' })
    expect(loading).toHaveAttribute('aria-disabled', 'true')
    expect(loading).toHaveFocus()

    gate.release()
    const box = await screen.findByRole('textbox', { name: 'Nhập tin nhắn' })
    expect(box).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Đang tải trợ lý…' })).not.toBeInTheDocument()
  })
})
