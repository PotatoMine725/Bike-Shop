import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createKbDocument,
  deleteKbDocument,
  listKbDocuments,
  reindexKbDocument,
  updateKbDocument,
} from './api'
import type { KbDocumentCreate, KbDocumentPatch, KbQuery } from './types'

const kbKey = ['admin', 'kb-documents'] as const
const INDEXING_POLL_MS = 5_000

export function useKbDocuments(query: KbQuery) {
  return useQuery({
    queryKey: [...kbKey, query],
    queryFn: () => listKbDocuments(query),
    placeholderData: keepPreviousData,
    // The "indexing" badge clears on its own once the worker finishes.
    refetchInterval: (state) =>
      state.state.data?.items.some((doc) => !doc.indexed) ? INDEXING_POLL_MS : false,
  })
}

function useInvalidatingMutation<TVariables, TResult>(
  mutationFn: (variables: TVariables) => Promise<TResult>,
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: () => client.invalidateQueries({ queryKey: kbKey }),
  })
}

export const useCreateKbDocument = () =>
  useInvalidatingMutation((body: KbDocumentCreate) => createKbDocument(body))

export const useUpdateKbDocument = () =>
  useInvalidatingMutation(({ id, patch }: { id: number; patch: KbDocumentPatch }) =>
    updateKbDocument(id, patch),
  )

export const useDeleteKbDocument = () =>
  useInvalidatingMutation((id: number) => deleteKbDocument(id))

export const useReindexKbDocument = () =>
  useInvalidatingMutation((id: number) => reindexKbDocument(id))
