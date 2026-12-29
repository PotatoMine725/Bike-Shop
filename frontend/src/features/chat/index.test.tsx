import { render, screen } from '@testing-library/react'

import { ChatErrorBoundary, ChatWidget } from './index'

describe('chat entry', () => {
  it('shows_the_bubble_without_waiting_for_the_panel_chunk', () => {
    render(<ChatWidget />)
    expect(screen.getByRole('button', { name: 'Mở trợ lý chat' })).toBeInTheDocument()
  })

  it('error_boundary_hides_a_failing_widget_and_keeps_siblings', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    function Boom(): never {
      throw new Error('chunk failed')
    }
    render(
      <>
        <p>shop</p>
        <ChatErrorBoundary>
          <Boom />
        </ChatErrorBoundary>
      </>,
    )
    expect(screen.getByText('shop')).toBeInTheDocument()
    spy.mockRestore()
  })
})
