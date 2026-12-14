/**
 * The Voucher's keyword mappings for one side (invoice/keyword-mapping/ -
 * keywordMappingService), in the shape the mapping screen
 * (PurchaseLedgerMapping) reads, as useDocumentMappings has it:
 *
 *   const mappings = useKeywordMappings(companyId, 'Sales Invoice' | 'Purchase Invoice', { onChanged })
 *
 *   status          'idle' | 'loading' | 'ready' | 'failed'
 *   rows            [{ key, value, kind: 'product' | 'ledger' }] - products first, in the server's order
 *   byKind          { product: { keyword: name }, ledger: { keyword: name } } - null until in
 *   productMapping  byKind.product - what a voucher's product lines are matched by
 *   ledgerMapping   byKind.ledger  - what its ledgers are matched by
 *   error           the message when they could not be read
 *   save(key, value, kind)   adds one, then reads them again
 *   remove(row)              deletes that one (its own kind), then reads them again
 *   busy            a save or delete is on its way
 *   onChanged()     optional - called after each save or delete that succeeded
 *                   (the Voucher reads invoice/app-ledger-product/ again)
 *
 * One answer per company and side in the shared cache (Library/queryCache);
 * the list shown is only ever what the server answered - a save or delete is
 * followed by a fresh read, never patched in locally.
 */

import { useCallback, useMemo, useState } from 'react'
import { useSelector } from 'react-redux'

import { MASTER_DATA_STALE_MS, QUERY } from '@/Constants/queryKeys'
import { useQuery } from '@/Library/queryCache'
import { KEYWORD_KIND, deleteKeywordMapping, getKeywordMappings, saveKeywordMapping } from '@/Services/Invoice/keywordMappingService'
import { selectGstRegistrationIdForCompany } from '@/Store/Slices/companySlice'

const KIND_ORDER = [KEYWORD_KIND.PRODUCT, KEYWORD_KIND.LEDGER]

export default function useKeywordMappings(companyId, documentType, { onChanged } = {}) {
  const active = Boolean(documentType && companyId)
  // One keyword mapping per GST registration: the selected one is part of the key, and the one asked for.
  const registrationId = useSelector((state) => selectGstRegistrationIdForCompany(state, companyId))
  const query = useQuery({
    key: active ? [QUERY.KEYWORD_MAPPINGS, companyId, documentType, registrationId ?? ''] : null,
    fetch: () => getKeywordMappings(companyId, documentType, registrationId),
    staleTime: MASTER_DATA_STALE_MS,
  })
  const [busy, setBusy] = useState(false)
  const { reload } = query

  const byKind = active && query.data ? query.data : null
  const rows = useMemo(
    () => (byKind ? KIND_ORDER.flatMap((kind) => Object.entries(byKind[kind] ?? {}).map(([key, value]) => ({ key, value, kind }))) : []),
    [byKind],
  )

  /** Runs one change, then reads them again - the error, if any, is the caller's to show. */
  const change = useCallback(
    async (request) => {
      setBusy(true)
      try {
        await request()
        await Promise.all([reload(), onChanged?.()])
      } finally {
        setBusy(false)
      }
    },
    [reload, onChanged],
  )

  const save = useCallback(
    (key, value, kind) => change(() => saveKeywordMapping(companyId, documentType, kind, key, value)),
    [change, companyId, documentType],
  )

  const remove = useCallback(
    (row) => change(() => deleteKeywordMapping(companyId, documentType, row.kind, row.key, row.value)),
    [change, companyId, documentType],
  )

  return {
    status: active ? query.status : 'idle',
    rows,
    byKind,
    productMapping: byKind ? byKind[KEYWORD_KIND.PRODUCT] : null,
    ledgerMapping: byKind ? byKind[KEYWORD_KIND.LEDGER] : null,
    error: query.status === 'failed' ? query.error : null,
    busy,
    save,
    remove,
    reload,
  }
}
