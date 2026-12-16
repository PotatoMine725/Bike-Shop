import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import * as api from './api'
import ChatWidget from './ChatWidget'
import { fromEvents } from './testApi'
import type { ChatCard, ChatEvent } from './types'

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api')
  return { ...actual, createSession: vi.fn(), getSession: vi.fn(), sendMessage: vi.fn() }
})
const mocked = vi.mocked(api)

const done: ChatEvent = { event: 'done', data: { message_id: 5 } }
const OPEN = { name: 'Mở trợ lý chat' }

beforeEach(() => {
  localStorage.clear()
  vi.resetAllMocks()
  mocked.createSession.mockResolvedValue({ id: 'sid' })
  mocked.getSession.mockResolvedValue(null)
})

async function openPanel() {
  const user = userEvent.setup()
  render(<ChatWidget />)
  await user.click(screen.getByRole('button', OPEN))
  const box = await screen.findByRole('textbox', { name: 'Nhập tin nhắn' })
  return { user, box }
}

describe('ChatWidget', () => {
  it('empty_state_shows_three_suggestions_and_privacy_note', async () => {
    await openPanel()
    expect(
      screen.getByText(
        'Chào bạn, mình là trợ lý của shop. Bạn cần tư vấn xe, phụ kiện hay tra đơn hàng?',
      ),
    ).toBeInTheDocument()
    for (const s of [
      'Xe đạp đi làm tầm 8 triệu',
      'Mình cao 1m70 nên chọn size nào?',
      'Chính sách đổi trả thế nào?',
    ]) {
      expect(screen.getByRole('button', { name: s })).toBeInTheDocument()
    }
    expect(
      screen.getByText(
        /Hội thoại được xử lý bởi AI bên thứ ba\. Đừng gửi SĐT, địa chỉ hay số thẻ trong chat\./,
      ),
    ).toBeInTheDocument()
  })

  it('suggestion_click_sends_it', async () => {
    mocked.sendMessage.mockReturnValue(fromEvents([{ event: 'token', data: { text: 'ok' } }, done]))
    const { user } = await openPanel()
    await user.click(screen.getByRole('button', { name: 'Chính sách đổi trả thế nào?' }))
    await waitFor(() => expect(mocked.sendMessage).toHaveBeenCalled())
    expect(mocked.sendMessage.mock.calls[0][1]).toBe('Chính sách đổi trả thế nào?')
  })

  it('enter_sends_shift_enter_newline', async () => {
    mocked.sendMessage.mockReturnValue(fromEvents([{ event: 'token', data: { text: 'ok' } }, done]))
    const { user, box } = await openPanel()
    await user.type(box, 'dòng 1{Shift>}{Enter}{/Shift}dòng 2')
    expect(mocked.sendMessage).not.toHaveBeenCalled()
    expect(box).toHaveValue('dòng 1\ndòng 2')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(mocked.sendMessage).toHaveBeenCalledTimes(1))
    expect(mocked.sendMessage.mock.calls[0][1]).toBe('dòng 1\ndòng 2')
    await waitFor(() => expect(box).toHaveValue(''))
  })

  it('counter_appears_at_400_and_input_capped_at_500', async () => {
    const { box } = await openPanel()
    fireEvent.change(box, { target: { value: 'a'.repeat(399) } })
    expect(screen.queryByText('399/500')).not.toBeInTheDocument()
    fireEvent.change(box, { target: { value: 'a'.repeat(400) } })
    expect(screen.getByText('400/500')).toBeInTheDocument()
    fireEvent.change(box, { target: { value: 'a'.repeat(600) } })
    expect((box as HTMLTextAreaElement).value).toHaveLength(500)
    expect(box).toHaveAttribute('maxlength', '500')
  })

  it('escape_closes_and_returns_focus', async () => {
    const { user, box } = await openPanel()
    expect(box).toHaveFocus()
    await user.keyboard('{Escape}')
    const bubble = await screen.findByRole('button', OPEN)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(bubble).toHaveFocus()
  })

  it('markdown_does_not_render_raw_html', async () => {
    localStorage.setItem('bikeshop.chat.session', 'sid')
    mocked.getSession.mockResolvedValue({
      id: 'sid',
      messages: [
        {
          id: 1,
          role: 'assistant',
          content: '<img src=x onerror="alert(1)"> **đậm** [link](https://example.com)',
          cards: [],
          created_at: 't',
        },
      ],
    })
    await openPanel()
    expect(await screen.findByText('đậm')).toBeInTheDocument()
    expect(document.querySelector('img')).toBeNull()
    expect(screen.getByText('đậm').tagName).toBe('STRONG')
    const link = screen.getByRole('link', { name: 'link' })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('product_card_formats_price_and_out_of_stock', async () => {
    const cards: ChatCard[] = [
      {
        product_id: 1,
        name: 'Xe Aster',
        price: 12500000,
        image_url: '/a.jpg',
        url: '/products/1',
        in_stock: true,
      },
      {
        product_id: 2,
        name: 'Xe Borea',
        price: 9800000,
        image_url: null,
        url: '/products/2',
        in_stock: false,
      },
    ]
    localStorage.setItem('bikeshop.chat.session', 'sid')
    mocked.getSession.mockResolvedValue({
      id: 'sid',
      messages: [{ id: 1, role: 'assistant', content: 'Gợi ý:', cards, created_at: 't' }],
    })
    await openPanel()
    const first = await screen.findByRole('link', { name: /Xe Aster/ })
    expect(first).toHaveAttribute('href', '/products/1')
    expect(first).toHaveTextContent('12.500.000đ')
    expect(first).not.toHaveTextContent('Hết hàng')
    const second = screen.getByRole('link', { name: /Xe Borea/ })
    expect(second).toHaveTextContent('9.800.000đ')
    expect(second).toHaveTextContent('Hết hàng')
  })

  it('error_shows_message_and_retry_button', async () => {
    mocked.sendMessage
      .mockReturnValueOnce(
        fromEvents([{ event: 'error', data: { code: 'llm_unavailable', message: 'm' } }]),
      )
      .mockReturnValueOnce(fromEvents([{ event: 'token', data: { text: 'ổn rồi' } }, done]))
    const { user, box } = await openPanel()
    await user.type(box, 'hỏi{Enter}')
    expect(
      await screen.findByText('Trợ lý đang bận, bạn thử lại sau ít phút nhé.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('ổn rồi')).toBeInTheDocument()
    expect(mocked.sendMessage.mock.calls[1][2].idempotencyKey).toBe(
      mocked.sendMessage.mock.calls[0][2].idempotencyKey,
    )
  })

  it('input_is_disabled_while_streaming', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    mocked.sendMessage.mockImplementation(async function* () {
      yield { event: 'token', data: { text: 'a' } } as ChatEvent
      await gate
      yield done
    })
    const { user, box } = await openPanel()
    await user.type(box, 'hỏi{Enter}')
    await waitFor(() => expect(box).toBeDisabled())
    expect(screen.getByRole('button', { name: 'Gửi' })).toBeDisabled()
    release()
    await waitFor(() => expect(box).toBeEnabled())
  })
})
