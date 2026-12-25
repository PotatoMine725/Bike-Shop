export type KbSourceType = 'faq' | 'policy' | 'guide'

export const kbSourceTypes: readonly KbSourceType[] = ['faq', 'policy', 'guide']

export const KB_TITLE_MAX = 200
export const KB_CONTENT_MAX = 20_000

export interface KbDocument {
  id: number
  source_type: KbSourceType
  source_id: string
  title: string
  content: string
  is_active: boolean
  updated_at: string
  updated_by: string | null
  indexed: boolean
}

export interface KbDocumentList {
  items: KbDocument[]
  page: number
  size: number
  total: number
}

export interface KbQuery {
  source_type: KbSourceType | 'all'
  q: string
  page: number
  size: number
}

export const defaultKbQuery: KbQuery = { source_type: 'all', q: '', page: 1, size: 20 }

export interface KbDocumentCreate {
  source_type: KbSourceType
  title: string
  content: string
  is_active: boolean
}

export type KbDocumentPatch = Partial<Pick<KbDocumentCreate, 'title' | 'content' | 'is_active'>>

/** The size chart guide is generated from system data; the API rejects every write to it. */
export function isManagedDocument(doc: Pick<KbDocument, 'source_type' | 'source_id'>): boolean {
  return doc.source_type === 'guide' && doc.source_id === 'bang-size'
}
