/**
 * The Product Details dialog - everything the backend holds about one
 * product, opened from the eye on one of its SKUs (in its opened row) and
 * handed the product with that SKU alone, so every tab is that SKU's.
 * Read-only.
 *
 * Five tabs, so nothing is one long page:
 *
 *   General                  the product itself
 *   SKU Variants             each SKU: its code, stock, selling rate, its
 *                            photo and barcode (View - when it has one),
 *                            its vendors, its sku_details and its own
 *                            fields (Width, Manufacturing Date ...) - then,
 *                            together at the end, its Quantity, Expiry Date
 *                            and Unit Rate (skuStockFields)
 *   Warehouse                each SKU's product_details entries - quantity,
 *                            rate, expiry, when added - and where the stock
 *                            of each is kept
 *   Vendor                   who each SKU is bought from - every vendor,
 *                            with all it is sent with (name, id, ...)
 *   Materials & References   what it is made from, and its past versions:
 *                              Raw References            (raw_reference)
 *                              Semi-Finished References  (semi_finished_reference)
 *                              Version History           (past_version)
 *
 * A COMPANY THAT DOES NOT MANAGE SKUs ("Enable SKU" off in Master Details -
 * useSkuManagement) sees no SKU wording: the second tab is Product Details,
 * its figures Total Quantity and Total Amount, no SKU Code, and a product
 * with several stock records heads each "Stock 2", not "SKU 2".
 *
 * A tab says how many things it holds, so an empty one is known to be empty
 * before it is opened - and says so plainly when it is.
 *
 * MATERIALS & REFERENCES GOES BY THE PRODUCT'S CATEGORY, by the same rule
 * as the Product form (referencesOfCategory, in productList): a Finished
 * product has both sections, a Semi-Finished one Raw References only, a Raw
 * Material (or any other category) neither - the tab says why instead.
 *
 * IT NAMES NO FIELD OF THE COMPANY'S. The reply is read in ONE place,
 * productList: each part here shows the properties it knows, then the
 * company's own fields (`others`) - so a field added tomorrow appears here
 * by itself. Ids, GUIDs and flags are kept off screen there too. A company
 * field with no value is left out; a known field with none is "--". A
 * YYYY-MM-DD date reads the project's way (DD-MM-YYYY).
 *
 * Opened only by a user with Inventory Management - the eye that opens it
 * is not drawn for anyone else (see ProductTable).
 *
 * Props:
 *   open, onOpenChange   controlled by the product table, the same as Modal
 *   product              the product, as readProducts gives it - or null
 *   description          optional - a line under the title (which SKU)
 */

import { useState } from 'react'
import { Download, Eye } from 'lucide-react'

import { DetailItem, DetailList } from '@/Components/Common/DetailList'
import { ImagePreviewModal } from '@/Components/Common/ImagePreview'
import { Modal } from '@/Components/Common/Modal'
import { Button } from '@/Components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table'
import { perSkuFieldRank } from '@/Constants/inventory'
import { useSkuManagement } from '@/Hooks/useMasterDetails'
import { toast } from '@/Library/toast'
import { cn } from '@/Library/utils'
import { formatDate } from '@/Utils/date'
import { saveFileFromUrl } from '@/Utils/fileDownload'
import { displayValue, fieldLabel, referencesOfCategory, skuStockFields, variantWarehouses } from '../productList'

/* ------------------------------------------------------------------ */
/* Small pieces                                                       */
/* ------------------------------------------------------------------ */

/** A value as shown: a YYYY-MM-DD date the project's way, anything else as displayValue reads it. */
const readable = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? formatDate(value.trim()) : displayValue(value)

/** Whether a value has anything to show - 0 and No do; '', null, [] and {} do not. */
const isFilled = (value) => displayValue(value) !== '--'

/** A tab with nothing in it. */
function Empty({ children }) {
  return (
    <p className="rounded-md border border-dashed border-border px-3 py-8 text-center text-sm text-muted-foreground">
      {children}
    </p>
  )
}

/** A heading over one SKU's part of a tab - only worth drawing when there are several, or it has a code. */
function VariantHeading({ variant, index, count }) {
  // A company that does not manage SKUs: no code in it - "SKU 2" only when there are several.
  const showSku = useSkuManagement()
  const code = showSku ? variant.skuCode : ''
  if (count <= 1 && !code) return null

  return <h4 className="text-xs font-semibold text-brand">{code || `${showSku ? 'SKU' : 'Stock'} ${index + 1}`}</h4>
}

/**
 * The name a downloaded barcode is saved under: the stored file's own name
 * ("CHA-WOV-HOT-2-15003_19803.png"), else "barcode_<SKU code>.png".
 */
const barcodeFileName = (url, skuCode) => {
  const name = (() => {
    try {
      return decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '')
    } catch {
      return ''
    }
  })()
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name)) return name
  return `barcode_${(skuCode || 'image').replace(/[\\/:*?"<>|\s]+/g, '_')}.png`
}

/** The barcode viewer's actions: the stored image itself, saved (never a new tab) or printed. */
function BarcodeActions({ url, skuCode, ready }) {
  const [saving, setSaving] = useState(false)

  const download = async () => {
    setSaving(true)
    try {
      await saveFileFromUrl(url, barcodeFileName(url, skuCode))
    } catch (failure) {
      toast.error(failure.message)
    } finally {
      setSaving(false)
    }
  }


  return (
    <>
      <Button type="button" variant="outline" icon={Download} loading={saving} disabled={!ready} onClick={download}>
        Download
      </Button>
    </>
  )
}

/**
 * A SKU's image - its photo, its barcode - as a View button that opens it
 * over the dialog (the shared image preview); "--" when it has none. The
 * barcode's viewer can also Download and Print it - once it has loaded.
 */
function ViewImage({ url, title, barcodeOf }) {
  const [open, setOpen] = useState(false)
  if (!url) return '--'

  return (
    <>
      <Button type="button" variant="outline" size="xs" icon={Eye} aria-label={`View ${title}`} onClick={() => setOpen(true)}>
        View
      </Button>
      <ImagePreviewModal
        open={open}
        onOpenChange={setOpen}
        src={url}
        title={title}
        footer={barcodeOf ? ({ ready }) => <BarcodeActions url={url} skuCode={barcodeOf.skuCode} ready={ready} /> : undefined}
      />
    </>
  )
}

/** A vendor's name - or, for one sent without a name, whatever it was sent as. */
const vendorName = (vendor) =>
  vendor !== null && typeof vendor === 'object' && !Array.isArray(vendor) ? displayValue(vendor.name) : displayValue(vendor)

/** Every vendor of a SKU, one per line, each in full; "--" when it has none. */
function VendorNames({ vendors }) {
  const names = vendors.map(vendorName).filter((name) => name !== '--')
  if (names.length === 0) return '--'

  return (
    <ul className="space-y-0.5">
      {names.map((name, index) => (
        <li key={index}>{name}</li>
      ))}
    </ul>
  )
}

/** The company's own fields as detail rows - those with a value, less any in `skip`. */
const otherItems = (others, skip = []) =>
  others
    .filter(({ key, value }) => isFilled(value) && !skip.includes(key))
    .map(({ key, label, value }) => (
      <DetailItem key={key} label={label}>
        {readable(value)}
      </DetailItem>
    ))

/**
 * A plain table for a tab: `columns` is [{ key, label }], `rows` a list of
 * objects read by those keys. A key a row does not have is a blank cell (a
 * line under another that already said it); one it has with no value, "--".
 * Cells wrap, so a long value is read in full.
 */
function SimpleTable({ columns, rows }) {
  return (
    <Table containerClassName="rounded-md border border-border">
      <TableHeader className="bg-muted">
        <TableRow className="hover:bg-transparent">
          {columns.map(({ key, label }) => (
            <TableHead key={key} className="h-8 text-xs font-semibold tracking-wide uppercase">
              {label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow key={index} className="hover:bg-transparent">
            {columns.map(({ key }) => (
              <TableCell key={key} wrap className="py-2 text-sm">
                {key in row ? readable(row[key]) : ''}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

/** Ids are the backend's, not the user's - never a column. */
const HIDDEN_COLUMNS = ['id', 'product_id']

/**
 * The columns of some objects nobody has described: every property any of
 * them has but an id, the ones in `first` leading in that order.
 */
const columnsOf = (entries, first = []) => {
  const keys = [...new Set(entries.flatMap((entry) => Object.keys(entry)))].filter((key) => !HIDDEN_COLUMNS.includes(key))
  const ordered = [...first.filter((key) => keys.includes(key)), ...keys.filter((key) => !first.includes(key))]

  return ordered.map((key) => ({ key, label: fieldLabel(key) }))
}

/** Only the objects of a list - an entry written as a bare value becomes { value }. */
const asObjects = (entries) =>
  entries.map((entry) => (entry !== null && typeof entry === 'object' && !Array.isArray(entry) ? entry : { value: entry }))

const countOf = (product, read) => product.variants.reduce((total, variant) => total + read(variant).length, 0)

/* ------------------------------------------------------------------ */
/* The tabs                                                           */
/* ------------------------------------------------------------------ */

function GeneralTab({ product }) {
  return (
    <DetailList>
      <DetailItem label="Product Name">{product.name}</DetailItem>
      <DetailItem label="Group">{product.group}</DetailItem>
      <DetailItem label="Category">{product.category}</DetailItem>
      <DetailItem label="HSN Code">{product.hsn}</DetailItem>
      <DetailItem label="Per Unit">{product.unit}</DetailItem>
      <DetailItem label="GST Rate">{product.gstRate}</DetailItem>
      <DetailItem label="Total Quantity">{displayValue(product.quantity)}</DetailItem>
      <DetailItem label="Total Amount">{displayValue(product.totalAmount)}</DetailItem>
      {otherItems(product.others)}
    </DetailList>
  )
}

function VariantsTab({ product }) {
  const showSku = useSkuManagement()
  if (product.variants.length === 0) return <Empty>{showSku ? 'This product has no SKU variants.' : 'This product has no product details.'}</Empty>

  return (
    <div className="space-y-4">
      {product.variants.map((variant, index) => {
        // Its sku_details first; a field of the same name on the SKU is not repeated.
        const detailNames = variant.skuDetails.map(([name]) => name)
        // Quantity, Expiry Date and Unit Rate are not among them: they close
        // the SKU, together (skuStockFields).
        const skuFields = variant.skuDetails.filter(([name]) => perSkuFieldRank(name) === -1)
        const otherFields = variant.others.filter(({ key }) => perSkuFieldRank(key) === -1)

        return (
          <section key={index} className="space-y-2">
            <VariantHeading variant={variant} index={index} count={product.variants.length} />

            <DetailList>
              {showSku ? <DetailItem label="SKU Code">{variant.skuCode}</DetailItem> : null}
              <DetailItem label={showSku ? 'SKU Quantity' : 'Total Quantity'}>{displayValue(variant.totalQty)}</DetailItem>
              <DetailItem label={showSku ? 'SKU Amount' : 'Total Amount'}>{displayValue(variant.totalAmount)}</DetailItem>
              <DetailItem label="Selling Rate">{displayValue(variant.source['Selling Rate'])}</DetailItem>
              <DetailItem label="Photo">
                <ViewImage url={variant.photo} title={`Photo${variant.skuCode ? ` - ${variant.skuCode}` : ''}`} />
              </DetailItem>
              <DetailItem label="Barcode">
                <ViewImage url={variant.barcode} title={`Barcode${variant.skuCode ? ` - ${variant.skuCode}` : ''}`} barcodeOf={variant} />
              </DetailItem>
              <DetailItem label={variant.vendors.length > 1 ? 'Vendors' : 'Vendor'}>
                <VendorNames vendors={variant.vendors} />
              </DetailItem>
              {skuFields
                .filter(([, value]) => isFilled(value))
                .map(([name, value]) => (
                  <DetailItem key={`sku-${name}`} label={name}>
                    {readable(value)}
                  </DetailItem>
                ))}
              {otherItems(otherFields, detailNames)}
            </DetailList>

            <DetailList>
              {skuStockFields(variant).map(({ name, value }) => (
                <DetailItem key={`stock-${name}`} label={name}>
                  {isFilled(value) ? readable(value) : '--'}
                </DetailItem>
              ))}
            </DetailList>
          </section>
        )
      })}
    </div>
  )
}

const STOCK_COLUMNS = [
  { key: 'srNo', label: 'Sr No.' },
  { key: 'warehouse', label: 'Warehouse' },
  { key: 'warehouseQty', label: 'Wh. Qty' },
  { key: 'unitRate', label: 'Unit Rate' },
  { key: 'level', label: 'Level' },
  { key: 'shelf', label: 'Shelf' },
  { key: 'rackNo', label: 'Rack No.' },
  { key: 'expiryDate', label: 'Expiry Date' },
  { key: 'createdAt', label: 'Created At' },
]

/** The company's own fields with a value, as cells keyed by their label. */
const otherCells = (others) =>
  Object.fromEntries(others.filter(({ value }) => isFilled(value)).map(({ label, value }) => [label, value]))

/**
 * A SKU's stock as table rows: one per warehouse of each entry (an entry
 * with none still gets one). The entry's own cells are on its first line
 * only, so two warehouses of one entry read as one entry in two places.
 */
const stockRows = (variant) =>
  variant.details.flatMap((detail) => {
    const entry = {
      srNo: detail.srNo,
      // quantity: detail.quantity,
      unitRate: detail.unitRate,
      expiryDate: detail.expiryDate,
      createdAt: detail.createdAt,
      ...otherCells(detail.others),
    }

    return (detail.warehouses.length > 0 ? detail.warehouses : [null]).map((warehouse, index) => ({
      ...(index === 0 ? entry : {}),
      ...(warehouse
        ? {
            warehouse: warehouse.label,
            warehouseQty: warehouse.quantity,
            level: warehouse.level,
            shelf: warehouse.shelf,
            rackNo: warehouse.rackNo,
            ...otherCells(warehouse.others),
          }
        : { warehouse: 'No warehouse allocation' }),
    }))
  })

function WarehouseTab({ product }) {
  if (countOf(product, (variant) => variant.details) === 0) return <Empty>No stock entries for this product.</Empty>

  return (
    <div className="space-y-4">
      {product.variants.map((variant, index) => {
        const rows = stockRows(variant)
        if (rows.length === 0) return null

        // The fixed columns, then any field of the company's own a row has.
        const known = STOCK_COLUMNS.map(({ key }) => key)
        const extra = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((key) => !known.includes(key))

        return (
          <section key={index} className="space-y-2">
            <VariantHeading variant={variant} index={index} count={product.variants.length} />
            <SimpleTable columns={[...STOCK_COLUMNS, ...extra.map((key) => ({ key, label: key }))]} rows={rows} />
          </section>
        )
      })}
    </div>
  )
}

/**
 * A list each SKU carries - vendors, raw materials, semi-finished goods -
 * as one table per SKU that has any. The columns are the entries' own
 * properties; `first` only says which ones lead.
 */
function ListTab({ product, read, first, empty }) {
  if (countOf(product, read) === 0) return <Empty>{empty}</Empty>

  return (
    <div className="space-y-4">
      {product.variants.map((variant, index) => {
        const entries = asObjects(read(variant))
        if (entries.length === 0) return null

        return (
          <section key={index} className="space-y-2">
            <VariantHeading variant={variant} index={index} count={product.variants.length} />
            <SimpleTable columns={columnsOf(entries, first)} rows={entries} />
          </section>
        )
      })}
    </div>
  )
}

/**
 * Each SKU's vendors - every one, with everything it is sent with: its name,
 * its id, and any other detail the reply carries. A SKU with none says "--"
 * (a product with none at all says so instead).
 */
const VENDOR_COLUMNS = [
  { key: 'name', label: 'Vendor Name' },
  { key: 'id', label: 'Vendor ID' },
]

function VendorTab({ product }) {
  if (countOf(product, (variant) => variant.vendors) === 0) return <Empty>No vendor for this product.</Empty>

  return (
    <div className="space-y-4">
      {product.variants.map((variant, index) => {
        const vendors = asObjects(variant.vendors)
        const known = VENDOR_COLUMNS.map(({ key }) => key)
        const extra = [...new Set(vendors.flatMap((vendor) => Object.keys(vendor)))]
          .filter((key) => !known.includes(key))
          .map((key) => ({ key, label: fieldLabel(key) }))

        return (
          <section key={index} className="space-y-2">
            <VariantHeading variant={variant} index={index} count={product.variants.length} />
            {vendors.length > 0 ? (
              <SimpleTable columns={[...VENDOR_COLUMNS, ...extra]} rows={vendors} />
            ) : (
              <p className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground">--</p>
            )}
          </section>
        )
      })}
    </div>
  )
}

/** The properties that lead a reference's columns, when it has them. */
const REFERENCE_FIRST = ['Product Name', 'product_name', 'sku_code', 'sku_details', 'qty', 'quantity', 'wastage']

/** The two kinds of reference - one section of the tab each, when the category has it. */
const REFERENCE_SECTIONS = [
  {
    key: 'raw',
    title: 'Raw References',
    read: (variant) => variant.rawReferences,
    empty: 'No raw references for this product.',
  },
  {
    key: 'semiFinished',
    title: 'Semi-Finished References',
    read: (variant) => variant.semiFinishedReferences,
    empty: 'No semi-finished references for this product.',
  },
]

/** The sections a product's category has (see the note at the top). */
const sectionsOf = (product) => {
  const allowed = referencesOfCategory(product.category)
  return REFERENCE_SECTIONS.filter(({ key }) => allowed[key])
}

function SectionTitle({ children, count }) {
  return (
    <h3 className="text-sm font-semibold text-foreground">
      {children} <span className="font-normal text-muted-foreground">({count})</span>
    </h3>
  )
}

/** Each SKU's past versions: the references as they were, one table per kind the category has. */
function VersionHistory({ product, sections }) {
  const showSku = useSkuManagement()
  if (countOf(product, (variant) => variant.pastVersions) === 0) return <Empty>No past versions for this product.</Empty>

  return (
    <div className="space-y-4">
      {product.variants.map((variant, index) =>
        variant.pastVersions.map((version) => (
          <section key={`${index}-${version.key}`} className="space-y-2 rounded-md border border-border p-3">
            <h4 className="text-xs font-semibold text-brand">
              {product.variants.length > 1 ? `${(showSku && variant.skuCode) || `${showSku ? 'SKU' : 'Stock'} ${index + 1}`} - ` : ''}
              {version.label}
            </h4>
            {sections.map(({ key, title }) => {
              const entries = asObjects(version[key])

              return (
                <div key={key} className="space-y-1">
                  <p className="text-xs text-muted-foreground">{title}</p>
                  {entries.length > 0 ? (
                    <SimpleTable columns={columnsOf(entries, REFERENCE_FIRST)} rows={entries} />
                  ) : (
                    <p className="text-xs text-muted-foreground">None</p>
                  )}
                </div>
              )
            })}
          </section>
        )),
      )}
    </div>
  )
}

/** Materials & References: the sections the category has, then the version history. */
function MaterialsTab({ product }) {
  const sections = sectionsOf(product)

  if (sections.length === 0) {
    return (
      <Empty>
        {product.category
          ? `Raw and semi-finished references apply to Finished and Semi-Finished products only. This product is ${product.category}.`
          : 'Raw and semi-finished references apply to Finished and Semi-Finished products only.'}
      </Empty>
    )
  }

  return (
    <div className="space-y-5">
      {sections.map(({ key, title, read, empty }) => (
        <section key={key} className="space-y-2">
          <SectionTitle count={countOf(product, read)}>{title}</SectionTitle>
          <ListTab product={product} read={read} first={REFERENCE_FIRST} empty={empty} />
        </section>
      ))}

      <section className="space-y-2">
        <SectionTitle count={countOf(product, (variant) => variant.pastVersions)}>Version History</SectionTitle>
        <VersionHistory product={product} sections={sections} />
      </section>
    </div>
  )
}

const TABS = [
  { key: 'general', label: 'General', render: (product) => <GeneralTab product={product} /> },
  {
    key: 'variants',
    // Product Details for a company that does not manage SKUs - see the note at the top.
    label: (showSku) => (showSku ? 'SKU Variants' : 'Product Details'),
    count: (product) => product.variants.length,
    render: (product) => <VariantsTab product={product} />,
  },
  {
    key: 'warehouse',
    label: 'Warehouse',
    count: (product) => countOf(product, variantWarehouses),
    render: (product) => <WarehouseTab product={product} />,
  },
  {
    key: 'vendor',
    label: 'Vendor',
    count: (product) => countOf(product, (variant) => variant.vendors),
    render: (product) => <VendorTab product={product} />,
  },
  {
    key: 'materials',
    label: 'Materials & References',
    // Counted only where the sections are shown - a product of another
    // category has nothing here to count.
    count: (product) => {
      const sections = sectionsOf(product)
      return sections.length > 0 ? sections.reduce((total, { read }) => total + countOf(product, read), 0) : undefined
    },
    render: (product) => <MaterialsTab product={product} />,
  },
]

/* ------------------------------------------------------------------ */
/* The dialog                                                         */
/* ------------------------------------------------------------------ */

export default function ProductDetailsModal({ open, onOpenChange, product, description }) {
  const [tabKey, setTabKey] = useState(TABS[0].key)
  const showSku = useSkuManagement()

  // Kept mounted through the closing animation, with nothing to draw.
  if (!product) return null

  const tab = TABS.find((entry) => entry.key === tabKey) ?? TABS[0]

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={product.name || 'Product Details'}
      description={description}
      size="xl"
      // Nothing to type in; focus the box itself rather than a tab.
      autoFocus={false}
    >
      <div className="space-y-3 p-1">
        {/* The same pill tabs as Inventory Master. They wrap onto a second
            line on a narrow screen - nothing here can push the dialog sideways. */}
        <div role="tablist" aria-label="Product details" className="flex flex-wrap gap-1 border-b border-border pb-2">
          {TABS.map(({ key, label, count }) => {
            const selected = key === tab.key
            const total = count?.(product)

            return (
              <button
                key={key}
                id={`product-details-tab-${key}`}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setTabKey(key)}
                className={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors outline-none',
                  'focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  selected
                    ? 'bg-brand-soft text-brand dark:bg-brand/15'
                    : 'text-muted-foreground hover:bg-brand-soft hover:text-brand dark:hover:bg-brand/15',
                )}
              >
                {typeof label === 'function' ? label(showSku) : label}
                {total !== undefined ? <span className="font-normal opacity-70">({total})</span> : null}
              </button>
            )
          })}
        </div>

        <div role="tabpanel" aria-labelledby={`product-details-tab-${tab.key}`}>
          {tab.render(product)}
        </div>
      </div>
    </Modal>
  )
}
