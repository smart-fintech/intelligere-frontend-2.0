/**
 * What a product row of the simple Product page opens out into: the vendors
 * THAT product is saved with (its `vendor` list - [{ id, name }]), one line
 * each, as ProductVariantRows lays out a product's stock.
 *
 * The product's list holds only each vendor's id and name; the rest
 * (contact, email, GST No.) is read from the company's vendor list
 * (`vendorRows`, as useVendorOptions gives it), found by the same id. A
 * vendor that list does not have - deleted since, or not loaded - still
 * shows by its saved name, the rest "--".
 *
 * See productVendors (../productList) for which vendors a product has.
 */

import { cn } from '@/Library/utils'
import { getVendorId, vendorCompanyDetails } from '@/Services/Inventory/vendorService'
import { orDash } from '@/Utils/display'
import { productVendors } from '../productList'

const HEADING_TEXT = 'text-[11px] font-semibold tracking-wide text-muted-foreground uppercase'
const GRID = 'grid min-w-[560px] grid-cols-[1.4fr_1fr_1.4fr_1fr] gap-x-4 px-3'
const HEADINGS = ['Vendor Name', 'Contact', 'Email', 'GST No.']

export default function ProductVendorRows({ product, vendorRows = [], companyId }) {
  const vendors = productVendors(product)

  return (
    <div className="px-3 py-3">
      <section aria-label={`Vendors of ${product.name || 'product'}`} className="overflow-hidden rounded-md border border-border/70 bg-card">
        <div className="overflow-x-auto">
          <div className={cn(GRID, HEADING_TEXT, 'border-b border-border/60 bg-muted/50 py-1.5')}>
            {HEADINGS.map((heading) => (
              <span key={heading}>{heading}</span>
            ))}
          </div>

          {vendors.map((vendor) => {
            const row = vendorRows.find((entry) => String(getVendorId(entry)) === String(vendor.id))
            const name = vendorCompanyDetails(row, companyId)?.ledger_name || vendor.name || `Vendor ${vendor.id}`

            return (
              <div
                key={vendor.id}
                className={cn(GRID, 'items-center border-b border-border/40 py-1.5 text-xs text-foreground last:border-b-0')}
              >
                <span className="font-medium break-words">{name}</span>
                <span>{orDash(row?.contact)}</span>
                <span className="break-all">{orDash(row?.email)}</span>
                <span>{orDash(row?.gst_no)}</span>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
