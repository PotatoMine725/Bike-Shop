import { apiClient } from '@/api/client'

import {
  createKbDocument,
  deleteKbDocument,
  listKbDocuments,
  reindexKbDocument,
  updateKbDocument,
} from './api'

afterEach(() => {
  vi.restoreAllMocks()
})

test('lists documents without empty filters', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { items: [] } })

  await listKbDocuments({ source_type: 'all', q: '', page: 2, size: 20 })

  expect(get).toHaveBeenCalledWith('/admin/kb-documents', {
    params: { source_type: undefined, q: undefined, page: 2, size: 20 },
  })
})

test('lists documents with type and title filters', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { items: [] } })

  await listKbDocuments({ source_type: 'faq', q: 'giao', page: 1, size: 20 })

  expect(get).toHaveBeenCalledWith('/admin/kb-documents', {
    params: { source_type: 'faq', q: 'giao', page: 1, size: 20 },
  })
})

test('sends writes to the admin kb endpoints', async () => {
  const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: {} })
  const patch = vi.spyOn(apiClient, 'patch').mockResolvedValue({ data: {} })
  const del = vi.spyOn(apiClient, 'delete').mockResolvedValue({ data: undefined })
  const body = { source_type: 'faq' as const, title: 'T', content: 'C', is_active: true }

  await createKbDocument(body)
  await updateKbDocument(7, { is_active: false })
  await deleteKbDocument(7)
  await reindexKbDocument(7)

  expect(post).toHaveBeenNthCalledWith(1, '/admin/kb-documents', body)
  expect(patch).toHaveBeenCalledWith('/admin/kb-documents/7', { is_active: false })
  expect(del).toHaveBeenCalledWith('/admin/kb-documents/7')
  expect(post).toHaveBeenNthCalledWith(2, '/admin/kb-documents/7/reindex')
})
