/**
 * The company's Outbound Purchase Orders over a role's limit
 * (invoice/document-approvals/):
 *
 *   const approvals = useDocumentApprovals({ companyId, enabled, refresh, onChanged })
 *
 *   status      'idle' | 'loading' | 'ready' | 'failed'
 *   rows        readApprovalRow(...) of each approval, whatever its status
 *   toApprove   how many the signed-in user must accept or deny - the server's count
 *   error       the message when the list could not be loaded
 *   reload()    reads it again - after an accept or a deny
 *
 * Asked for only while `enabled`; a reply for another company, or one a newer
 * request has overtaken, is ignored. `refresh` - any value that changes - reads
 * it again, like a reload; the rows read last stay on screen meanwhile.
 *
 * It listens to the bell's socket: an approval notification of this company
 * (a new request, or one accepted or denied) reads the list again and calls
 * onChanged() - an accepted order is in the document history from then on.
 *
 * Who approves, and the limits, are the backend's: nothing is worked out here.
 */

import { useCallback, useEffect, useState } from 'react'

import { toPaise } from '@/Modules/Payment/pricing'
import { readHistoryRow } from '@/Modules/SalesInvoice/History/historyHelpers'
import { text } from '@/Services/Global/apiHelpers'
import { getDocumentApprovals } from '@/Services/Invoice/documentHistoryService'
import { NOTIFICATION_MODULE, isForCompany, notificationSocket, readSocketMessage } from '@/Services/Notification/notificationService'

const NONE = []

/** One approval: its document as a History row, and `approval` - see the note at the top. */
export const readApprovalRow = (row) => {
  const document = readHistoryRow(row.document ?? {})
  return {
    ...document,
    totalPaise: document.totalPaise ?? toPaise(row.amount),
    approval: {
      id: row.approval_id,
      status: text(row.status).toLowerCase(),
      canAct: row.can_act === true,
      isMine: row.is_mine === true,
      requestedBy: text(row.requested_by),
      requestedRole: text(row.requested_role),
      roleLimit: row.role_limit ?? null,
      waitsFor: text(row.approval_role),
      actedBy: text(row.acted_by),
      reason: text(row.reason),
    },
  }
}

export default function useDocumentApprovals({ companyId, enabled, refresh = 0, onChanged }) {
  const [state, setState] = useState({ status: 'ready', rows: NONE, toApprove: 0, error: null, companyId: null, forKey: null })
  const [attempt, setAttempt] = useState(0)
  const key = enabled && companyId ? `${companyId}#${attempt}.${refresh}` : null

  useEffect(() => {
    if (!key) return undefined
    let current = true
    getDocumentApprovals(companyId)
      .then(({ toApprove, approvals }) => {
        if (current) setState({ status: 'ready', rows: approvals.map(readApprovalRow), toApprove, error: null, companyId, forKey: key })
      })
      .catch((failure) => {
        if (!current) return
        // The same company's last list stays, with the error over it.
        setState((previous) => {
          const kept = previous.companyId === companyId
          return { status: 'failed', rows: kept ? previous.rows : NONE, toApprove: kept ? previous.toApprove : 0, error: failure.message, companyId, forKey: key }
        })
      })
    return () => {
      current = false
    }
  }, [key, companyId])

  const reload = useCallback(() => setAttempt((count) => count + 1), [])

  useEffect(() => {
    if (!enabled || !companyId) return undefined
    return notificationSocket.onMessage(
      (data) => {
        const message = readSocketMessage(data)
        if (!message?.notification?.approval || !isForCompany(message, { id: companyId })) return
        reload()
        onChanged?.()
      },
      { module: NOTIFICATION_MODULE },
    )
  }, [enabled, companyId, reload, onChanged])

  if (!key) return { status: 'idle', rows: NONE, toApprove: 0, error: null, reload }
  const sameCompany = state.companyId === companyId
  return {
    status: state.forKey === key ? state.status : 'loading',
    rows: sameCompany ? state.rows : NONE,
    toApprove: sameCompany ? state.toApprove : 0,
    error: state.forKey === key ? state.error : null,
    reload,
  }
}
