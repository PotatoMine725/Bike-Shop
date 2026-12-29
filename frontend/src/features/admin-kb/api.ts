import { apiClient } from '@/api/client'

import type {
  KbDocument,
  KbDocumentCreate,
  KbDocumentList,
  KbDocumentPatch,
  KbQuery,
} from './types'

const BASE = '/admin/kb-documents'

export async function listKbDocuments(query: KbQuery): Promise<KbDocumentList> {
  const { data } = await apiClient.get<KbDocumentList>(BASE, {
    params: {
      source_type: query.source_type === 'all' ? undefined : query.source_type,
      q: query.q || undefined,
      page: query.page,
      size: query.size,
    },
  })
  return data
}

export async function createKbDocument(body: KbDocumentCreate): Promise<KbDocument> {
  const { data } = await apiClient.post<KbDocument>(BASE, body)
  return data
}

export async function updateKbDocument(id: number, patch: KbDocumentPatch): Promise<KbDocument> {
  const { data } = await apiClient.patch<KbDocument>(`${BASE}/${id}`, patch)
  return data
}

export async function deleteKbDocument(id: number): Promise<void> {
  await apiClient.delete(`${BASE}/${id}`)
}

export async function reindexKbDocument(id: number): Promise<void> {
  await apiClient.post(`${BASE}/${id}/reindex`)
}
