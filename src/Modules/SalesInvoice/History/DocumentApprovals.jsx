import { Fragment, useCallback, useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, ChevronRight, ClipboardCheck, Eye, X } from 'lucide-react'

import { ConfirmPopover } from '@/Components/Common/ConfirmPopover'
import { InlineAlert, ListSkeleton, RetryButton, StateMessage } from '@/Components/Common/DataList'
import { SelectField, TextareaField } from '@/Components/Common/FormFields'
import { Modal } from '@/Components/Common/Modal'
import { DataTable, PlainHead, TablePager } from '@/Components/Common/TableTools'
import { Button } from '@/Components/ui/button'
import { Card, CardContent } from '@/Components/ui/card'
import { TableCell, TableRow } from '@/Components/ui/table'
import { useListView } from '@/Hooks/useListView'
import { toast } from '@/Library/toast'
import { cn } from '@/Library/utils'
import HistoryPdfModal from '@/Modules/SalesInvoice/History/HistoryPdfModal'
import HistoryProductRows from '@/Modules/SalesInvoice/History/HistoryProductRows'
import { decideDocumentApproval } from '@/Services/Invoice/documentHistoryService'
import { formatIndianCurrency } from '@/Utils/currency'
import { formatDate } from '@/Utils/date'

/**
 * APPROVALS - the Outbound Purchase Orders over their maker's role limit, in
 * place of the documents table (DocumentHistory's "Approvals"):
 *
 *   Accept   asked first (the confirm popover); the order is then created and
 *            shows in Purchase Orders
 *   Deny     a modal with an optional reason; the order is deleted
 *
 * Both are offered only on a row the server says this user can act on
 * (canAct) - the limits and the approver are never worked out here. One
 * request at a time. After every try, refused ones too, the list is read
 * again: another approver may have been first.
 *
 *   approvals    useDocumentApprovals(...)
 *   onDecided()  after an accept or a deny - the documents are read again
 */

const ALL = 'all'
const STATUS_LABELS = { pending: 'Pending', accepted: 'Accepted', denied: 'Denied' }
const STATUS_OPTIONS = [...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })), { value: ALL, label: 'All' }]
const STATUS_CLASSES = {
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  accepted: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  denied: 'bg-destructive/10 text-destructive',
}
const MAX_REASON = 300

const COLUMNS = [
  { key: 'serial', label: 'S.No.', width: 70 },
  { key: 'orderNo', label: 'Order No.', width: 130 },
  { key: 'orderDate', label: 'Order Date', width: 120 },
  { key: 'seller', label: 'Seller Name', width: 210 },
  { key: 'requestedBy', label: 'Requested By', width: 210 },
  { key: 'roleLimit', label: 'Role Limit', width: 130, right: true },
  { key: 'total', label: 'Total', width: 140, right: true },
  { key: 'status', label: 'Status', width: 240 },
  { key: 'actions', label: 'Actions', width: 170, right: true },
]

/** The line under the status: who it waits for, or who decided it and why. */
const statusNote = ({ status, waitsFor, actedBy, reason }) => {
  if (status === 'pending') return waitsFor ? `Waiting for ${waitsFor}` : ''
  return [actedBy ? `by ${actedBy}` : '', reason].filter(Boolean).join(' - ')
}

export default function DocumentApprovals({ approvals, onDecided }) {
  const { status, rows, error, reload } = approvals
  const [statusFilter, setStatusFilter] = useState('pending')
  const filtered = useMemo(() => (statusFilter === ALL ? rows : rows.filter((row) => row.approval.status === statusFilter)), [rows, statusFilter])
  const view = useListView(filtered)

  const [pdfRow, setPdfRow] = useState(null)
  const [openRows, setOpenRows] = useState(() => new Set())
  // An opened row's products keep to the table's visible width, as in DocumentHistory.
  const [visibleWidth, setVisibleWidth] = useState(null)
  const measureTable = useCallback((box) => {
    if (!box) return undefined
    const observer = new ResizeObserver(([entry]) => setVisibleWidth(Math.floor(entry.contentRect.width)))
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  const toggleProducts = (id) =>
    setOpenRows((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })

  /* ---- Accept / Deny ---- */
  const [accepting, setAccepting] = useState(null)
  const [denyId, setDenyId] = useState(null)
  const [reason, setReason] = useState('')
  // Closes by itself once the order is no longer this user's to decide.
  const denyRow = rows.find((row) => row.approval.id === denyId && row.approval.canAct) ?? null
  // The approval on its way; the ref refuses a second press before the re-render.
  const [deciding, setDeciding] = useState(null)
  const busyRef = useRef(false)

  const decide = async (row, action, why = '') => {
    if (busyRef.current) return
    busyRef.current = true
    setDeciding(row.approval.id)
    try {
      const reply = await decideDocumentApproval({ approvalId: row.approval.id, action, reason: why })
      toast.success(reply?.msg || `${row.documentNo || 'The order'} ${action === 'accept' ? 'accepted' : 'denied'}`)
      setAccepting(null)
      setDenyId(null)
      onDecided?.()
    } catch (failure) {
      toast.error(failure.message)
    } finally {
      busyRef.current = false
      setDeciding(null)
      reload()
    }
  }

  const openDeny = (id) => {
    setReason('')
    setDenyId(id)
  }

  const actionsOf = (row) => {
    const { id, canAct } = row.approval
    const name = row.documentNo || 'this order'
    const open = openRows.has(id)
    return (
      <span className="inline-flex items-center justify-end gap-1">
        <Button
          type="button"
          variant="iconEdit"
          size="icon-sm"
          icon={ChevronRight}
          className={cn('[&_svg]:transition-transform [&_svg]:duration-200', open && '[&_svg]:rotate-90')}
          tooltip={open ? 'Hide products' : 'Show products'}
          aria-label={`${open ? 'Hide' : 'Show'} products of ${name}`}
          aria-expanded={open}
          onClick={() => toggleProducts(id)}
        />
        <Button type="button" variant="iconEdit" size="icon-sm" icon={Eye} tooltip="View PDF" aria-label={`View PDF of ${name}`} onClick={() => setPdfRow(row)} />
        {canAct ? (
          <>
            <ConfirmPopover
              open={accepting === id}
              onOpenChange={(next) => setAccepting(next ? id : null)}
              title={`Accept ${name}?`}
              description="The purchase order is created and shows in Purchase Orders."
              confirmLabel="Accept"
              variant="default"
              busy={deciding === id}
              onConfirm={() => decide(row, 'accept')}
            >
              <Button type="button" variant="iconEdit" size="icon-sm" icon={Check} disabled={deciding !== null} aria-label={`Accept ${name}`} title="Accept" />
            </ConfirmPopover>
            <Button
              type="button"
              variant="iconDelete"
              size="icon-sm"
              icon={X}
              disabled={deciding !== null}
              tooltip="Deny"
              aria-label={`Deny ${name}`}
              onClick={() => openDeny(id)}
            />
          </>
        ) : null}
      </span>
    )
  }

  const denying = denyRow !== null && deciding === denyRow.approval.id

  return (
    <Card className="border-border/70 py-3 shadow-sm">
      <CardContent className="space-y-3 px-3">
        <SelectField
          id="approval-status"
          label="Approval Status"
          className="w-full sm:w-44"
          options={STATUS_OPTIONS}
          value={statusFilter}
          onValueChange={(value) => {
            if (!value) return
            setStatusFilter(value)
            view.setPage(1)
          }}
        />

        {status === 'failed' && rows.length === 0 ? (
          <StateMessage icon={AlertCircle} tone="error" title="Could not load the approvals" action={<RetryButton onClick={reload} />}>
            {error}
          </StateMessage>
        ) : status === 'loading' && rows.length === 0 ? (
          <ListSkeleton rows={5} />
        ) : (
          <>
            {status === 'failed' ? <InlineAlert action={<RetryButton onClick={reload} />}>{error}</InlineAlert> : null}
            {filtered.length === 0 ? (
              <StateMessage icon={ClipboardCheck} title={statusFilter === ALL ? 'No approvals yet' : `No ${statusFilter} approvals`}>
                A purchase order over its maker&apos;s role limit is listed here.
              </StateMessage>
            ) : (
              <>
                <div className="text-brand" ref={measureTable}>
                  <DataTable
                    head={COLUMNS.map((column) => (
                      <PlainHead key={column.key} width={column.width} className={cn('text-brand', column.right && 'text-right')}>
                        {column.label}
                      </PlainHead>
                    ))}
                  >
                    {view.rows.map((row, index) => {
                      const { approval } = row
                      const note = statusNote(approval)
                      return (
                        <Fragment key={approval.id}>
                          <TableRow className={cn(status === 'loading' && 'opacity-60')}>
                            <TableCell className="text-brand-muted tabular-nums">{(view.page - 1) * view.pageSize + index + 1}</TableCell>
                            <TableCell className="truncate">{row.documentNo || '--'}</TableCell>
                            <TableCell className="whitespace-nowrap">{formatDate(row.documentDate)}</TableCell>
                            <TableCell className="truncate font-medium">{row.buyerName || '--'}</TableCell>
                            <TableCell wrap title={approval.requestedBy}>
                              <span className="block">{approval.isMine ? 'You' : approval.requestedBy || '--'}</span>
                              {approval.requestedRole ? <span className="block text-xs text-muted-foreground">{approval.requestedRole}</span> : null}
                            </TableCell>
                            <TableCell className="truncate text-right tabular-nums">{formatIndianCurrency(approval.roleLimit)}</TableCell>
                            <TableCell className="truncate text-right font-medium tabular-nums">{row.totalPaise === null ? '--' : formatIndianCurrency(row.totalPaise / 100)}</TableCell>
                            <TableCell wrap>
                              <span className={cn('inline-block rounded-full px-2 py-0.5 text-[11px] font-medium', STATUS_CLASSES[approval.status])}>
                                {STATUS_LABELS[approval.status] ?? (approval.status || '--')}
                              </span>
                              {note ? <span className="mt-0.5 block text-xs text-muted-foreground">{note}</span> : null}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">{actionsOf(row)}</TableCell>
                          </TableRow>
                          {openRows.has(approval.id) ? (
                            <TableRow className="hover:bg-transparent">
                              {/* `overflow-visible!` and the sticky box: see the same row in DocumentHistory. */}
                              <TableCell colSpan={COLUMNS.length} wrap className="overflow-visible! bg-muted/40 p-0 py-0!">
                                <div className="sticky left-0" style={visibleWidth ? { width: visibleWidth - 2 } : undefined}>
                                  <HistoryProductRows products={row.products} documentNo={row.documentNo} />
                                </div>
                              </TableCell>
                            </TableRow>
                          ) : null}
                        </Fragment>
                      )
                    })}
                  </DataTable>
                </div>
                <TablePager view={view} />
              </>
            )}
          </>
        )}
      </CardContent>

      <HistoryPdfModal row={pdfRow} onClose={() => setPdfRow(null)} />

      <Modal
        open={denyRow !== null}
        onOpenChange={(next) => !next && !denying && setDenyId(null)}
        title={`Deny ${denyRow?.documentNo || 'this order'}?`}
        description="The purchase order is deleted, and its number can be used again."
        closeOnBackdropClick={!denying}
        closeOnEsc={!denying}
        showCloseButton={!denying}
        footer={
          <>
            <Button type="button" variant="outline" disabled={denying} onClick={() => setDenyId(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" loading={denying} onClick={() => decide(denyRow, 'deny', reason.trim())}>
              Deny
            </Button>
          </>
        }
      >
        <TextareaField
          id="approval-deny-reason"
          label="Reason (optional)"
          maxLength={MAX_REASON}
          showCount
          disabled={denying}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Modal>
    </Card>
  )
}
