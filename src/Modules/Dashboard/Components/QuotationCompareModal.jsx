/**
 * COMPARE QUOTATIONS - one Sales Order's quotations in one Vendor Comparison
 * table (inventory/compare_quotation/ { document_no, company_name }, asked
 * each time it opens - see readQuotationComparison):
 *
 *   each vendor   Rank, Vendor, Price, Delivery Days, Overall Rating, Raise a
 *                 PO, and Details
 *   Details       opens that vendor's quoted lines under its row - closed at
 *                 first, and any number can be open at once
 *   Past Quote    a line the vendor quoted before has an arrow that opens
 *                 those earlier quotations under it - each with its OWN GST %
 *
 * THE BACKEND DECIDES, THIS SHOWS. The order, rank, price, days, rating, its
 * scale and the badges are its `comparison`, shown as sent - nothing here
 * sorts, adds up or picks a best vendor. Anything missing is a "--". A badge
 * is shown in the column BADGE_COLUMN names for it, and one it does not name
 * beside the vendor, so a new badge needs no change here.
 *
 * RAISE A PO opens Purchase Invoice on a new Outbound Purchase Order filled
 * from that vendor's quotation (see PurchaseInvoicePage and
 * quotationPurchaseOrder) - the quotation goes along in the router state,
 * with the company it was raised in.
 *
 *   documentNo    the order
 *   companyName, companyId   the active company's
 */

import { Fragment, useEffect, useId, useState } from 'react'
import { AlertCircle, ChevronDown, ChevronRight, FileText, ShoppingCart, Star } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { ListSkeleton, RetryButton, StateMessage } from '@/Components/Common/DataList'
import { Modal } from '@/Components/Common/Modal'
import { Button } from '@/Components/ui/button'
import { PRODUCT_MODULES } from '@/Constants/dashboardModules'
import { PURCHASE_INVOICE_MODULE } from '@/Constants/purchaseInvoice'
import { useSkuManagement } from '@/Hooks/useMasterDetails'
import { cn } from '@/Library/utils'
import { SkuCode } from '@/Modules/SalesInvoice/Components/RequestQuotation'
import { readQuotationComparison } from '@/Modules/Dashboard/quotationRequests'
import { compareQuotations } from '@/Services/Procurement/procurementService'
import { formatIndianCurrency } from '@/Utils/currency'
import { orDash } from '@/Utils/display'

const PURCHASE_PATH = PRODUCT_MODULES.find((module) => module.key === PURCHASE_INVOICE_MODULE)?.path

const HEAD = 'px-2 py-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase'
const CELL = 'px-2 py-1.5 align-top'

/** The column each of the backend's badges is shown in - any other is shown beside the vendor's name. */
const BADGE_COLUMN = { Lowest: 'price', Fastest: 'deliveryDays', Top: 'rating' }

const percent = (value) => (orDash(value) === '--' ? '--' : `${Number(value) || 0}%`)
const daysText = (days) => (orDash(days) === '--' ? '--' : `${days} ${Number(days) === 1 ? 'day' : 'days'}`)
const alignOf = (column) => (column.right ? 'text-right' : column.center ? 'text-center' : 'text-left')

/** The keys that are open, and what opens or closes one - all closed at first. */
function useOpenKeys() {
  const [openKeys, setOpenKeys] = useState(() => new Set())
  const toggle = (key) =>
    setOpenKeys((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  return [openKeys, toggle]
}

/** A line's description, with its specification under it. */
function Description({ row }) {
  return (
    <>
      <span className="font-medium">{orDash(row.Description)}</span>
      {row.specification ? <span className="block text-xs text-muted-foreground">{row.specification}</span> : null}
    </>
  )
}

/** The earlier quotations of one line, opened under it. */
function PastQuotations({ rows }) {
  return (
    <div className="animate-in rounded-md border border-border bg-muted/40 p-2 duration-200 fade-in-0 slide-in-from-top-1">
      <p className="mb-1.5 text-xs font-semibold text-brand">Past Quotations</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] text-xs">
          <thead>
            <tr className="border-b border-border">
              {['Sr', 'Description / Specs', 'SO No.', 'HSN', 'Per', 'Qty', 'MOQ', 'Unit Rate', 'Disc %', 'GST %', 'Quotation No.', 'Quotation Date'].map((head) => (
                <th key={head} className={cn(HEAD, 'text-left')}>
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((past, index) => (
              <tr key={`${past.quotation_no ?? ''}#${index}`} className="border-t border-border/60">
                <td className={cn(CELL, 'tabular-nums')}>{index + 1}</td>
                <td className={CELL}>
                  <Description row={past} />
                </td>
                <td className={CELL}>{orDash(past.so_no)}</td>
                <td className={CELL}>{orDash(past.Hsn_code)}</td>
                <td className={CELL}>{orDash(past.Per)}</td>
                <td className={cn(CELL, 'text-right tabular-nums')}>{orDash(past.Qty)}</td>
                <td className={cn(CELL, 'text-right tabular-nums')}>{orDash(past.moq)}</td>
                <td className={cn(CELL, 'text-right tabular-nums')}>{formatIndianCurrency(past.unit_rate)}</td>
                <td className={cn(CELL, 'text-right tabular-nums')}>{percent(past.discount)}</td>
                {/* Its own GST - not the line's it sits under. */}
                <td className={cn(CELL, 'text-right tabular-nums')}>{percent(past.IGst_rate)}</td>
                <td className={CELL}>{orDash(past.quotation_no)}</td>
                <td className={CELL}>{orDash(past.quotation_date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/**
 * A quoted line's columns, each its heading and its cell. `when` (optional)
 * says whether the column is there at all.
 */
const LINE_COLUMNS = [
  { head: 'Sr', className: 'text-muted-foreground tabular-nums', cell: (row, { index }) => index + 1 },
  { head: 'Description / Specs', cell: (row) => <Description row={row} /> },
  // SKU Code only for a company that manages SKUs.
  { head: 'SKU Code', when: ({ showSku }) => showSku, cell: (row) => <SkuCode code={row.sku_code} details={row.sku_details} /> },
  { head: 'Delivery Time', cell: (row, { master }) => orDash(master.delivery_time) },
  { head: 'HSN', cell: (row) => orDash(row.Hsn_code) },
  { head: 'Per', cell: (row) => orDash(row.Per) },
  { head: 'Qty', right: true, cell: (row) => orDash(row.Qty) },
  { head: 'MOQ', right: true, cell: (row) => orDash(row.moq) },
  { head: 'Unit Rate', right: true, cell: (row) => formatIndianCurrency(row.unit_rate) },
  { head: 'Disc %', right: true, cell: (row) => percent(row.discount) },
  // The line's whole GST rate - CGST and SGST are its two halves.
  { head: 'GST %', right: true, cell: (row) => percent(row.IGst_rate) },
  { head: 'Total', right: true, className: 'font-semibold', cell: (row) => formatIndianCurrency(row.total) },
  { head: 'Quotation No.', className: 'text-muted-foreground', cell: (row, { master }) => orDash(master.quotation_no) },
  { head: 'Quotation Date', className: 'text-muted-foreground', cell: (row, { master }) => orDash(master.quotation_date) },
  {
    head: 'Past Quote',
    center: true,
    when: ({ showPast }) => showPast,
    cell: (row, { index, open, togglePast }) =>
      row.past.length > 0 ? (
        <Button
          type="button"
          variant="iconEdit"
          size="icon-sm"
          icon={ChevronRight}
          className={cn('[&_svg]:transition-transform [&_svg]:duration-200', open && '[&_svg]:rotate-90')}
          tooltip={open ? 'Hide past quotations' : 'Show past quotations'}
          aria-label={`${open ? 'Hide' : 'Show'} past quotations of ${row.Description || `line ${index + 1}`}`}
          aria-expanded={open}
          onClick={() => togglePast(row.key)}
        />
      ) : null,
  },
]

/** What a vendor's row opens out into: its quoted lines. */
function VendorLines({ vendor }) {
  const showSku = useSkuManagement() === true
  const showPast = vendor.products.some((row) => row.past.length > 0)
  const [openPast, togglePast] = useOpenKeys()
  const columns = LINE_COLUMNS.filter((column) => !column.when || column.when({ showSku, showPast }))

  if (vendor.products.length === 0) {
    return <p className="text-xs text-muted-foreground">No products came with this quotation.</p>
  }

  return (
    <div className="overflow-x-auto rounded-md border border-border bg-card">
      <table className="w-full min-w-[72rem] text-sm">
        <thead className="bg-muted/50">
          <tr>
            {columns.map((column) => (
              <th key={column.head} className={cn(HEAD, alignOf(column))}>
                {column.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {vendor.products.map((row, index) => {
            const open = openPast.has(row.key)
            const context = { index, master: vendor.master, open, togglePast }
            return (
              <Fragment key={row.key}>
                <tr className="border-t border-border transition-colors hover:bg-muted/30">
                  {columns.map((column) => (
                    <td key={column.head} className={cn(CELL, alignOf(column), column.right && 'tabular-nums', column.className)}>
                      {column.cell(row, context)}
                    </td>
                  ))}
                </tr>
                {open ? (
                  <tr>
                    <td colSpan={columns.length} className="px-2 pb-2">
                      <PastQuotations rows={row.past} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/**
 * The comparison's columns. `key` is what BADGE_COLUMN names, and `note`
 * (optional) is a muted line under the cell.
 */
const VENDOR_COLUMNS = [
  { key: 'rank', head: 'Rank', width: 'w-16', cell: (vendor) => <span className="font-semibold tabular-nums">{orDash(vendor.rank)}</span> },
  {
    key: 'vendor',
    head: 'Vendor',
    cell: (vendor) => <span className="font-semibold text-brand [overflow-wrap:anywhere]">{vendor.name}</span>,
    note: (vendor) => (vendor.isSuggested ? 'Suggested - no quotation no. yet' : null),
  },
  {
    key: 'price',
    head: 'Price',
    width: 'w-48',
    cell: (vendor) => <span className="font-semibold tabular-nums">{vendor.price === 0 ? '--' : formatIndianCurrency(vendor.price)}</span>,
  },
  { key: 'deliveryDays', head: 'Delivery Days', width: 'w-44', cell: (vendor) => <span className="tabular-nums">{daysText(vendor.deliveryDays)}</span> },
  {
    key: 'rating',
    head: 'Overall Rating',
    width: 'w-44',
    cell: (vendor) =>
      vendor.rating === 0 || vendor.ratingMax === null ? (
        '--'
      ) : (
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Star className="size-3.5 fill-amber-400 text-amber-400" />
          {vendor.rating} / {vendor.ratingMax}
        </span>
      ),
  },
  {
    key: 'action',
    head: 'Action',
    width: 'w-64',
    right: true,
    cell: (vendor, { open, linesId, onToggle, onRaisePo }) => (
      <>
        <Button type="button" size="sm" icon={ShoppingCart} onClick={() => onRaisePo(vendor)} disabled={!PURCHASE_PATH}>
          Raise a PO
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          aria-label={`Details of ${vendor.name}`}
          aria-expanded={open}
          aria-controls={open ? linesId : undefined}
          onClick={() => onToggle(vendor.key)}
        >
          Details
          <ChevronDown className={cn('transition-transform duration-200', open && 'rotate-180')} />
        </Button>
      </>
    ),
  },
]

/** A vendor's badges for one column - the Vendor column takes those BADGE_COLUMN does not name. */
const badgesIn = (column, vendor) =>
  vendor.badges.filter((badge) => (Object.hasOwn(BADGE_COLUMN, badge) ? BADGE_COLUMN[badge] : 'vendor') === column.key)

/** Every vendor, a row each, in the order the backend sent them. */
function VendorComparison({ vendors, onRaisePo }) {
  const id = useId()
  const [openVendors, toggleVendor] = useOpenKeys()

  return (
    <section className="animate-in space-y-2 duration-300 fade-in-0 slide-in-from-bottom-2">
      <h3 id={id} className="text-base font-semibold text-brand">
        Vendor Comparison
      </h3>
      {/* table-fixed: an open vendor's wide lines scroll in their own box and never widen this table. */}
      <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-xs">
        <table className="w-full min-w-[64rem] table-fixed text-sm" aria-labelledby={id}>
          <thead className="bg-muted/50">
            <tr>
              {VENDOR_COLUMNS.map((column) => (
                <th key={column.key} className={cn(HEAD, 'px-3', alignOf(column), column.width)}>
                  {column.head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {vendors.map((vendor, index) => {
              const open = openVendors.has(vendor.key)
              const linesId = `${id}-lines-${index}`
              const context = { open, linesId, onToggle: toggleVendor, onRaisePo }
              return (
                <Fragment key={vendor.key}>
                  <tr className="border-t border-border transition-colors hover:bg-muted/30" data-testid="compare-vendor">
                    {VENDOR_COLUMNS.map((column) => {
                      const note = column.note?.(vendor)
                      return (
                        <td key={column.key} className="px-3 py-2">
                          <div className={cn('flex flex-wrap items-center gap-x-2 gap-y-1', column.right && 'justify-end')}>
                            {column.cell(vendor, context)}
                            {badgesIn(column, vendor).map((badge, place) => (
                              <span
                                key={`${badge}#${place}`}
                                className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400"
                              >
                                {badge}
                              </span>
                            ))}
                          </div>
                          {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
                        </td>
                      )
                    })}
                  </tr>
                  {open ? (
                    <tr id={linesId} data-testid="compare-vendor-lines">
                      <td colSpan={VENDOR_COLUMNS.length} className="border-t border-border/60 bg-muted/30 p-3">
                        <div className="animate-in duration-200 fade-in-0 slide-in-from-top-1">
                          <VendorLines vendor={vendor} />
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default function QuotationCompareModal({ open, onOpenChange, documentNo, companyName, companyId, registrationId }) {
  const navigate = useNavigate()
  const [state, setState] = useState({ status: 'loading', vendors: [], error: null })
  const [attempt, setAttempt] = useState(0)

  // Asked as it opens (the dialog is mounted afresh each time), and on Retry.
  useEffect(() => {
    if (!open || !documentNo || !companyName) return undefined
    let current = true
    compareQuotations({ companyName, documentNo, registrationId })
      .then((reply) => current && setState({ status: 'ready', vendors: readQuotationComparison(reply), error: null }))
      .catch((failure) => current && setState({ status: 'failed', vendors: [], error: failure.message || 'The quotations could not be compared.' }))
    return () => {
      current = false
    }
  }, [open, documentNo, companyName, registrationId, attempt])

  const retry = () => {
    setState({ status: 'loading', vendors: [], error: null })
    setAttempt((count) => count + 1)
  }

  const raisePo = (vendor) => {
    onOpenChange(false)
    navigate(PURCHASE_PATH, { state: { raisePurchaseOrder: { companyId, documentNo, quotation: vendor.raw } } })
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange} size="full" title="Compare Quotations" description={`SO No: ${documentNo || '--'}`} autoFocus={false}>
      {state.status === 'loading' ? (
        <ListSkeleton rows={5} />
      ) : state.status === 'failed' ? (
        <StateMessage icon={AlertCircle} tone="error" title="Could not compare the quotations" action={<RetryButton onClick={retry} />}>
          {state.error}
        </StateMessage>
      ) : state.vendors.length === 0 ? (
        <StateMessage icon={FileText} title="No quotation data returned">
          No vendor has quoted for this Sales Order yet.
        </StateMessage>
      ) : (
        <VendorComparison vendors={state.vendors} onRaisePo={raisePo} />
      )}
    </Modal>
  )
}
