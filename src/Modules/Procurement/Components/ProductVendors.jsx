import { Fragment, useState } from 'react'
import {  ChevronDown, IdCard, ShoppingCart } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { StarRating } from '@/Components/Common/StarRating'
import { Button } from '@/Components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table'
import { Tooltip } from '@/Components/ui/tooltip'
import BidAmount from '@/Modules/Procurement/Components/BidAmount'
import VendorDocumentsPanel from '@/Modules/Procurement/Components/VendorDocumentsPanel'
import { PRODUCT_MODULES } from '@/Constants/dashboardModules'
import { EVENT_KIND, EVENT_STAGE } from '@/Constants/procurementAutomation'
import { PURCHASE_INVOICE_MODULE } from '@/Constants/purchaseInvoice'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import { cn } from '@/Library/utils'
import { showSentAt } from '@/Modules/Procurement/preBidChat'
import { amountsHidden, canRaisePo, hasBid, overallRating, quotationFromBid, sortVendorsByBid, vendorKey } from '@/Modules/Procurement/procurement'
import useCompanyCurrency from '@/Modules/Procurement/useCompanyCurrency'
import { bidCurrencyOf, findCurrency, rateSentence, readSavedCurrency } from '@/Modules/Procurement/vendorCurrency'
import { orDash } from '@/Utils/display'

/** A foreign vendor's saved currency - "USD · 1 USD = 83.5 INR", the name on hover. */
function VendorCurrencyTag({ saved }) {
  const { currencies, base } = useCompanyCurrency()
  const currency = findCurrency(currencies, saved.currency)
  return (
    <Tooltip text={currency?.name}>
      <span tabIndex={0} className="mt-0.5 inline-block rounded bg-brand-soft px-1.5 py-0.5 text-[11px] text-brand tabular-nums">
        {rateSentence(saved.currency, saved.conversion_rate, base?.code)}
      </span>
    </Tooltip>
  )
}

/**
 * The vendors invited for one product.
 *
 * A Bid that has started also shows each vendor's latest bid, its delivery days
 * and its position, lowest bid first; a vendor row opens out into its bid
 * history - each bid with its delivery days and note (VendorHistory). A Pre Bid
 * has no bids - its vendors are listed as invited.
 *
 * Every vendor's arrow opens its documents and certifications under its row
 * (VendorDocumentsPanel) - any number of vendors at once, each on its own;
 * `onCertificateVerified(vendor, certificateName)` is told when one is verified there.
 *
 * Every amount is the company's (a foreign vendor's bids are converted as it
 * places them); for such a vendor its own figure is shown under it (BidAmount).
 * The order and positions are the backend's (bid_rank), never worked out here.
 */

const asList = (value) => (Array.isArray(value) ? value : [])

const PURCHASE_PATH = PRODUCT_MODULES.find((module) => module.key === PURCHASE_INVOICE_MODULE)?.path

/** An opened row's content: no wider than the table's visible box (100cqw), pinned to its left edge. */
const OPENED_ROW = 'sticky left-0 max-w-[100cqw]'

/** Bid History cells: tighter on a phone, so the four columns fit its width. */
const HISTORY_CELL = 'px-2 sm:px-3'

/** The three short columns: only as wide as their content, so the Note takes the rest. */
const SHORT_COLUMN = 'w-px'

/** Their headings: on one line from `sm` up; on a phone they may wrap. */
const SHORT_HEAD = 'h-8 whitespace-normal py-1.5 leading-tight sm:whitespace-nowrap'

/** The note's text: shown whole, wrapping anywhere (`anywhere`, not `break-word`, so a long unbroken word cannot widen the table). */
const NOTE_TEXT = 'whitespace-pre-line [overflow-wrap:anywhere]'

/**
 * bid_time as the backend writes it ("07-Dec-2026 04:04 PM"); bids saved
 * before that carry an ISO time ("2026-11-18T16:39:00"), shown as before.
 */
const bidTimeText = (value) => {
  const text = String(value ?? '').trim()
  return /^\d{4}-\d{2}-\d{2}T/.test(text) ? showSentAt(text) : text
}

/** bidTimeText as "07-Dec-2026" and "04:04 PM", each unbroken - a narrow column breaks between them only. */
function BidTime({ value }) {
  const text = bidTimeText(value)
  const cut = text.indexOf(' ')
  if (cut < 0) return <span className="whitespace-nowrap">{orDash(text)}</span>
  return (
    <>
      <span className="whitespace-nowrap">{text.slice(0, cut)}</span> <span className="whitespace-nowrap">{text.slice(cut + 1)}</span>
    </>
  )
}

/**
 * A vendor's bid history: one row per bid_history entry, in the order they
 * were saved - Date & Time, Bid Amount, Delivery Days and Note, each read
 * straight from the entry (the backend saves the note with its bid). The Note
 * column takes the width left over and wraps in full, its row growing to fit.
 * On a phone (below `sm`) four columns do not fit: the note goes on a line of
 * its own under its bid, the full width of the table.
 *
 * `currency` is the vendor's { code, rate } on this auction (bidCurrencyOf) -
 * each bid then shows its own figure too, `lead` saying which comes first
 * ('base' company side, 'own' in the vendor portal); `baseCode` the company's
 * currency where it is known.
 */
export function VendorHistory({ vendor, showAmounts, currency = null, baseCode = '', lead = 'base' }) {
  const bids = asList(vendor.bid_history)

  return (
    <div className="min-w-0 bg-muted/30 p-3 text-xs">
      <p className="mb-1 font-semibold text-brand">Bid History</p>
      {bids.length === 0 ? (
        <p className="rounded-md border border-dashed border-border bg-card px-3 py-2 text-muted-foreground">No bid yet.</p>
      ) : (
        <Table containerClassName="rounded-md border border-border bg-card" className="text-xs" aria-label="Bid History">
          <TableHeader className="bg-muted">
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(HISTORY_CELL, SHORT_COLUMN, SHORT_HEAD)}>Date &amp; Time</TableHead>
              <TableHead className={cn(HISTORY_CELL, SHORT_COLUMN, SHORT_HEAD, 'text-right')}>Bid Amount</TableHead>
              <TableHead className={cn(HISTORY_CELL, SHORT_COLUMN, SHORT_HEAD, 'text-right')}>Delivery Days</TableHead>
              <TableHead className={cn(HISTORY_CELL, 'hidden h-8 sm:table-cell')}>Note</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bids.map((bid, index) => {
              const note = String(bid?.notes ?? '').trim()
              return (
                <Fragment key={index}>
                  <TableRow className="max-sm:border-b-0">
                    {/* Date and time each kept whole: two lines on a phone, one from `sm` up. */}
                    <TableCell className={cn(HISTORY_CELL, SHORT_COLUMN, 'py-2 align-top text-muted-foreground tabular-nums sm:whitespace-nowrap')}>
                      <BidTime value={bid?.bid_time} />
                    </TableCell>
                    <TableCell className={cn(HISTORY_CELL, SHORT_COLUMN, 'py-2 align-top text-right tabular-nums whitespace-nowrap')}>
                      {showAmounts ? (
                        <BidAmount value={bid?.bid_amount} currency={currency} baseCode={baseCode} lead={lead} />
                      ) : (
                        'Hidden'
                      )}
                    </TableCell>
                    <TableCell className={cn(HISTORY_CELL, SHORT_COLUMN, 'py-2 align-top text-right tabular-nums')}>{orDash(bid?.delivery_days)}</TableCell>
                    {/* Not the cell's `wrap` (break-word); in a span, so no hover title repeats the note. */}
                    <TableCell className={cn(HISTORY_CELL, NOTE_TEXT, 'hidden min-w-48 py-2 align-top sm:table-cell', !note && 'text-muted-foreground')}>
                      <span>{orDash(note)}</span>
                    </TableCell>
                  </TableRow>
                  {/* A phone: the note under its bid. */}
                  <TableRow className="hover:bg-transparent sm:hidden">
                    <TableCell colSpan={3} className={cn(HISTORY_CELL, NOTE_TEXT, 'pt-0 pb-2', !note && 'text-muted-foreground')}>
                      <span className="font-medium text-muted-foreground">Note: </span>
                      {orDash(note)}
                    </TableCell>
                  </TableRow>
                </Fragment>
              )
            })}
          </TableBody>
        </Table>
      )}
    </div>
  )
}

export default function ProductVendors({ event, product, onProfile, onCertificateVerified }) {
  const [opened, setOpened] = useState(null)
  // Vendors whose documents are open, by vendorKey - each opens and closes on its own.
  const [documentsOpen, setDocumentsOpen] = useState(() => new Set())
  const toggleDocuments = (key) =>
    setDocumentsOpen((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const withBids = event.kind === EVENT_KIND.BID && event.stage !== EVENT_STAGE.UPCOMING
  const showAmounts = !amountsHidden(event)
  const vendors = withBids ? sortVendorsByBid(product.vendor) : asList(product.vendor)
  const columns = 4 + (withBids ? 3 : 0) + 1
  // A closed Bid: each vendor that bid gets Raise PO - Purchase Invoice on a new Outbound Purchase Order (quotationFromBid).
  const raisePo = canRaisePo(event)
  const navigate = useNavigate()
  const { activeCompanyId } = useActiveCompany()
  const openPurchaseOrder = (vendor) =>
    navigate(PURCHASE_PATH, {
      state: { raisePurchaseOrder: { companyId: activeCompanyId, documentNo: event.Auction_no, quotation: quotationFromBid(event, vendor) } },
    })
  // The company's currency is looked up only when a vendor here bids in another one.
  const hasForeign = vendors.some((vendor) => bidCurrencyOf(vendor))
  const { base } = useCompanyCurrency({ load: hasForeign })
  const baseCode = hasForeign ? (base?.code ?? '') : ''

  if (vendors.length === 0) {
    return <p className="px-3 py-4 text-sm text-muted-foreground">No vendor is invited for this product.</p>
  }

  return (
    // The scroll box is a size container: an opened row (documents, history) is
    // kept to its visible width and stays in view while the wide table scrolls sideways.
    <Table containerClassName="@container rounded-md border border-border">
      <TableHeader className="bg-muted">
        <TableRow className="hover:bg-transparent">
          <TableHead width={40}>#</TableHead>
          <TableHead>Vendor</TableHead>
          <TableHead>Contact</TableHead>
          <TableHead>Email</TableHead>
          {withBids ? (
            <>
              <TableHead width={130}>Last Bid</TableHead>
              <TableHead width={110}>Delivery Days</TableHead>
              <TableHead width={80}>Position</TableHead>
            </>
          ) : null}
          <TableHead width={withBids ? (raisePo ? 290 : 186) : 146} className="text-right">
            Actions
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {vendors.map((vendor, index) => {
          const key = vendorKey(vendor) || String(index)
          const isOpen = opened === key
          const documentsShown = documentsOpen.has(key)
          const rating = overallRating(vendor.rating)
          const saved = readSavedCurrency(vendor)
          return (
            <Fragment key={key}>
              <TableRow>
                <TableCell>{index + 1}</TableCell>
                <TableCell wrap>
                  <span className="font-medium">{orDash(vendor.name)}</span>
                  {vendor.company ? <span className="block text-xs text-muted-foreground">{vendor.company}</span> : null}
                  {rating ? <StarRating value={rating} readOnly half size="sm" label={`${vendor.name} rating`} /> : null}
                  {saved ? <VendorCurrencyTag saved={saved} /> : null}
                </TableCell>
                <TableCell wrap>
                  {orDash(vendor.contact)}
                  {vendor.whatsapp && vendor.whatsapp !== vendor.contact ? (
                    <span className="block text-xs text-muted-foreground">WhatsApp {vendor.whatsapp}</span>
                  ) : null}
                </TableCell>
                <TableCell title={vendor.email}>{orDash(vendor.email)}</TableCell>
                {withBids ? (
                  <>
                    <TableCell className="tabular-nums">
                      {showAmounts ? (
                        <BidAmount value={vendor.last_vender_bid} currency={bidCurrencyOf(vendor)} baseCode={baseCode} />
                      ) : (
                        'Hidden'
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">{orDash(vendor.delivery_days)}</TableCell>
                    <TableCell className="tabular-nums">{orDash(vendor.bid_rank)}</TableCell>
                  </>
                ) : null}
                <TableCell>
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      variant="iconEdit"
                      size="icon-sm"
                      icon={IdCard}
                      tooltip="Vendor profile"
                      aria-label={`Profile of ${vendor.name}`}
                      onClick={() => onProfile(vendor)}
                    />
                    <Button
                      type="button"
                      variant="iconEdit"
                      size="icon-sm"
                      icon={ChevronDown}
                      className={cn('[&_svg]:transition-transform', documentsShown && 'bg-brand-soft text-brand [&_svg]:rotate-180')}
                      tooltip={documentsShown ? 'Hide Documents & Certifications' : 'View Documents & Certifications'}
                      aria-label={`Documents and certifications of ${vendor.name}`}
                      aria-expanded={documentsShown}
                      onClick={() => toggleDocuments(key)}
                    />
                    {withBids ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-expanded={isOpen}
                        onClick={() => setOpened(isOpen ? null : key)}
                      >
                        History
                        <ChevronDown className={cn('size-3.5 transition-transform', isOpen && 'rotate-180')} />
                      </Button>
                    ) : null}
                    {raisePo && hasBid(vendor) ? (
                      <Button
                        type="button"
                        size="sm"
                        icon={ShoppingCart}
                        aria-label={`Raise a purchase order to ${vendor.name}`}
                        disabled={!PURCHASE_PATH}
                        onClick={() => openPurchaseOrder(vendor)}
                      >
                        Raise PO
                      </Button>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
              {documentsShown ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={columns} className="p-0 whitespace-normal">
                    <div className={OPENED_ROW}>
                      <VendorDocumentsPanel
                        vendor={vendor}
                        event={event}
                        onVerified={(certificateName) => onCertificateVerified?.(vendor, certificateName)}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ) : null}
              {isOpen ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={columns} className="p-0 whitespace-normal">
                    <div className={OPENED_ROW}>
                      <VendorHistory
                        vendor={vendor}
                        showAmounts={showAmounts}
                        currency={bidCurrencyOf(vendor)}
                        baseCode={baseCode}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ) : null}
            </Fragment>
          )
        })}
      </TableBody>
    </Table>
  )
}
