import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ApiError } from '@/api/client'

import * as api from './api'
import { KbPage } from './KbPage'
import type { KbDocument, KbQuery } from './types'

vi.mock('./api')

const faq: KbDocument = {
  id: 1,
  source_type: 'faq',
  source_id: 'giao-hang-mat-bao-lau',
  title: 'Giao hàng mất bao lâu?',
  content: 'Từ 2 đến 4 ngày làm việc.',
  is_active: true,
  updated_at: '2026-12-20T08:00:00+00:00',
  updated_by: null,
  indexed: true,
}
const contact: KbDocument = {
  ...faq,
  id: 2,
  source_type: 'policy',
  source_id: 'lien-he',
  title: 'Liên hệ',
  content: 'Hotline 1900 0000.',
}
const sizeChart: KbDocument = {
  ...faq,
  id: 3,
  source_type: 'guide',
  source_id: 'bang-size',
  title: 'Bảng size khung xe',
  content: '| Chiều cao | Size |',
}
const reindexing: KbDocument = {
  ...faq,
  id: 4,
  source_type: 'guide',
  source_id: 'chon-xe-di-lam',
  title: 'Chọn xe đi làm',
  content: 'Nên chọn xe touring.',
  indexed: false,
}
const all = [faq, contact, sizeChart, reindexing]

function mockList(items: KbDocument[] = all) {
  vi.mocked(api.listKbDocuments).mockImplementation(async (query: KbQuery) => {
    const rows = items.filter(
      (doc) =>
        (query.source_type === 'all' || doc.source_type === query.source_type) &&
        doc.title.toLowerCase().includes(query.q.toLowerCase()),
    )
    return { items: rows, total: rows.length, page: query.page, size: query.size }
  })
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <KbPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  mockList()
})

async function findTable() {
  return within(await screen.findByRole('table', { name: 'Danh sách kiến thức chatbot' }))
}

test('lists_and_filters_by_type', async () => {
  const user = userEvent.setup()
  renderPage()

  const table = await findTable()
  expect(table.getByText('Giao hàng mất bao lâu?')).toBeInTheDocument()
  expect(table.getByText('Liên hệ')).toBeInTheDocument()
  expect(table.getByText('Bảng size khung xe')).toBeInTheDocument()

  await user.selectOptions(screen.getByLabelText('Lọc theo loại'), 'policy')

  await waitFor(() =>
    expect(api.listKbDocuments).toHaveBeenLastCalledWith(
      expect.objectContaining({ source_type: 'policy' }),
    ),
  )
  await waitFor(() => expect(table.queryByText('Giao hàng mất bao lâu?')).not.toBeInTheDocument())
  expect(table.getByText('Liên hệ')).toBeInTheDocument()
})

test('searches_by_title', async () => {
  const user = userEvent.setup()
  renderPage()
  await findTable()

  await user.type(screen.getByRole('searchbox', { name: 'Tìm theo tiêu đề' }), 'giao hàng{Enter}')

  await waitFor(() =>
    expect(api.listKbDocuments).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: 'giao hàng', page: 1 }),
    ),
  )
})

test('shows_indexing_badge_when_indexed_false', async () => {
  renderPage()

  const table = await findTable()
  const rows = table.getAllByRole('row')
  const indexing = rows.filter((row) => within(row).queryByText('Đang cập nhật chỉ mục'))
  expect(indexing).toHaveLength(1)
  expect(within(indexing[0]).getByText('Chọn xe đi làm')).toBeInTheDocument()
})

test('bang_size_row_has_edit_and_delete_disabled', async () => {
  renderPage()

  const table = await findTable()
  expect(table.getByRole('button', { name: 'Sửa Bảng size khung xe' })).toBeDisabled()
  expect(table.getByRole('button', { name: 'Xoá Bảng size khung xe' })).toBeDisabled()
  expect(table.getByRole('switch', { name: 'Bật hoặc tắt Bảng size khung xe' })).toBeDisabled()
  expect(table.getByRole('button', { name: 'Sửa Giao hàng mất bao lâu?' })).toBeEnabled()
  expect(table.getByRole('button', { name: 'Xoá Giao hàng mất bao lâu?' })).toBeEnabled()
})

test('protected_document_error_shown', async () => {
  const user = userEvent.setup()
  vi.mocked(api.deleteKbDocument).mockRejectedValue(
    new ApiError('Tài liệu liên hệ không được xoá.', 409, 'protected_document'),
  )
  renderPage()

  const table = await findTable()
  await user.click(table.getByRole('button', { name: 'Xoá Liên hệ' }))
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xoá tài liệu' }),
  )

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Tài liệu liên hệ là nguồn thông tin liên hệ của chatbot nên không thể xoá hoặc tắt.',
  )
  expect(api.deleteKbDocument).toHaveBeenCalledWith(2)
})

test('delete_requires_confirmation', async () => {
  const user = userEvent.setup()
  vi.mocked(api.deleteKbDocument).mockResolvedValue(undefined)
  renderPage()

  const table = await findTable()
  await user.click(table.getByRole('button', { name: 'Xoá Giao hàng mất bao lâu?' }))

  const dialog = screen.getByRole('alertdialog')
  expect(dialog).toHaveTextContent('Giao hàng mất bao lâu?')
  expect(api.deleteKbDocument).not.toHaveBeenCalled()

  await user.click(within(dialog).getByRole('button', { name: 'Hủy' }))
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(api.deleteKbDocument).not.toHaveBeenCalled()

  await user.click(table.getByRole('button', { name: 'Xoá Giao hàng mất bao lâu?' }))
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xoá tài liệu' }),
  )

  await waitFor(() => expect(api.deleteKbDocument).toHaveBeenCalledWith(1))
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  expect(await screen.findByRole('status')).toHaveTextContent('Đã xoá tài liệu')
})

test('form_validates_title_and_content_limits', async () => {
  const user = userEvent.setup()
  vi.mocked(api.createKbDocument).mockResolvedValue({ ...faq, id: 9 })
  renderPage()
  await findTable()

  await user.click(screen.getByRole('button', { name: 'Thêm tài liệu' }))
  const form = within(screen.getByRole('form', { name: 'Thêm tài liệu' }))

  await user.click(form.getByRole('button', { name: 'Lưu' }))
  expect(form.getByText('Nhập tiêu đề.')).toBeInTheDocument()
  expect(form.getByText('Nhập nội dung.')).toBeInTheDocument()

  fireEvent.change(form.getByLabelText('Tiêu đề'), { target: { value: 'a'.repeat(201) } })
  fireEvent.change(form.getByLabelText('Nội dung (markdown)'), {
    target: { value: 'b'.repeat(20_001) },
  })
  await user.click(form.getByRole('button', { name: 'Lưu' }))
  expect(form.getByText('Tiêu đề tối đa 200 ký tự.')).toBeInTheDocument()
  expect(form.getByText('Nội dung tối đa 20.000 ký tự.')).toBeInTheDocument()
  expect(api.createKbDocument).not.toHaveBeenCalled()

  fireEvent.change(form.getByLabelText('Tiêu đề'), { target: { value: ' Bảo hành bao lâu? ' } })
  fireEvent.change(form.getByLabelText('Nội dung (markdown)'), { target: { value: '12 tháng.' } })
  await user.selectOptions(form.getByLabelText('Loại tài liệu'), 'policy')
  await user.click(form.getByRole('button', { name: 'Lưu' }))

  await waitFor(() =>
    expect(api.createKbDocument).toHaveBeenCalledWith({
      source_type: 'policy',
      title: 'Bảo hành bao lâu?',
      content: '12 tháng.',
      is_active: true,
    }),
  )
  await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument())
})

test('edits_a_document_without_changing_its_type', async () => {
  const user = userEvent.setup()
  vi.mocked(api.updateKbDocument).mockResolvedValue(faq)
  renderPage()

  const table = await findTable()
  await user.click(table.getByRole('button', { name: 'Sửa Giao hàng mất bao lâu?' }))
  const form = within(screen.getByRole('form', { name: 'Sửa tài liệu' }))

  expect(form.getByLabelText('Tiêu đề')).toHaveValue('Giao hàng mất bao lâu?')
  expect(form.queryByLabelText('Loại tài liệu')).not.toBeInTheDocument()
  fireEvent.change(form.getByLabelText('Nội dung (markdown)'), { target: { value: '1–3 ngày.' } })
  await user.click(form.getByRole('button', { name: 'Lưu' }))

  await waitFor(() =>
    expect(api.updateKbDocument).toHaveBeenCalledWith(1, {
      title: 'Giao hàng mất bao lâu?',
      content: '1–3 ngày.',
      is_active: true,
    }),
  )
})

test('toggles_is_active', async () => {
  const user = userEvent.setup()
  vi.mocked(api.updateKbDocument).mockResolvedValue({ ...faq, is_active: false })
  renderPage()

  const table = await findTable()
  await user.click(table.getByRole('switch', { name: 'Bật hoặc tắt Giao hàng mất bao lâu?' }))

  await waitFor(() => expect(api.updateKbDocument).toHaveBeenCalledWith(1, { is_active: false }))
})

test('shows_a_retry_when_the_list_fails_to_load', async () => {
  const user = userEvent.setup()
  vi.mocked(api.listKbDocuments).mockRejectedValueOnce(new ApiError('Boom', 500, 'http_500'))
  renderPage()

  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải danh sách kiến thức.')
  mockList()
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  await findTable()
})

test('shows_a_permission_message_when_the_api_answers_403', async () => {
  vi.mocked(api.listKbDocuments).mockRejectedValue(new ApiError('Forbidden', 403, 'forbidden'))
  renderPage()

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Bạn không có quyền quản lý kiến thức chatbot.',
  )
})
