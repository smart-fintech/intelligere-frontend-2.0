import { useEffect } from 'react'

import { Field, SelectField, TextareaField } from '@/Components/Common/FormFields'
import { SkuSelector } from '@/Components/Common/SkuSelector'
import { GST_RATES } from '@/Constants/gst'
import { DESCRIPTION_MAX_LENGTH } from '@/Constants/salesInvoice'
import { useSkuManagement } from '@/Hooks/useMasterDetails'
import {
  isServiceLine,
  isSkuManaged,
  lineFromProduct,
  lineFromServiceLedger,
  lineFromSku,
  lineFromVariant,
  lineVariant,
  productSearchOptions,
  rateText,
  readProductOption,
  skuOptionValue,
  skuValueOf,
  toDecimalInput,
  withCurrentOption,
} from '@/Modules/SalesInvoice/salesInvoiceForm'

/** Paise as a plain "1234.50" - for a read-only amount box, where ₹ and commas would only crowd it. */
const plainAmount = (paise) => (Math.round(paise || 0) / 100).toFixed(2)

/**
 * How much of the row each field takes - `flex: grow shrink basis`. The row
 * wraps, so on a wide form the fields sit on one line and on a narrow one only
 * what does not fit moves down. Product Name and SKU Code get twice the room
 * of a number box; Description of Goods comes last and takes what is left.
 */
const WIDE = { flex: '2 1 11rem' }
const NARROW = { flex: '1 1 5.5rem' }
const DESCRIPTION = { flex: '3 1 11rem' }

/** The GST slabs - the project's one list (Constants/gst), as the ledger form offers them. */
const GST_SLAB_OPTIONS = GST_RATES.map((rate) => ({ value: rate, label: `${rate}%` }))

/**
 * THE ONE PRODUCT ENTRY FORM. A product is typed (or picked from the buyer's
 * earlier products) here, and Add Product makes it a line of the invoice; the
 * form then empties for the next one. Edit loads an added line back into it.
 *
 * It asks only for the line itself - product, SKU, HSN/SAC, quantity, rate,
 * unit, discount, GST slab, description. The slab (filled from the product,
 * changeable here) is the line's `gstRate`, which the invoice taxes it at:
 * CGST + SGST or IGST is worked out for the whole invoice (invoiceFigures,
 * by the seller and buyer states) and shown in the preview - never here.
 *
 * A SERVICE line (entry.kind 'service' - see LINE_KIND) is the same form
 * with the company's ledger in place of the product: Service Ledger instead
 * of Product Name, no SKU Code and no Per. Choosing the ledger fills HSN/SAC
 * from its `ledger_sac` and the GST slab from its `gst_rate`
 * (lineFromServiceLedger); the rest is typed, as for a product.
 *
 *   entry           the entry form's values
 *   product         its chosen product (readProducts), or null
 *   productOptions, productsByKey, productsLoading
 *   ledgerOptions, ledgersById, ledgersLoading   the company's ledgers - a
 *                   service line's choices (the same list as the buyer's)
 *   challan         a Challan's line: product, SKU, HSN/SAC, quantity, unit
 *                   and description only - no rate, discount, GST or amount
 *   figures         lineFigures(entry) - for the Amount box
 *   withDiscount    the Disc. % box is shown
 *   errors          the form's errors (this form's are 'entry.<field>')
 *   descriptionFields   the fields a chosen SKU's Description of Goods is
 *                   made of (invoiceDescriptionFields, lineFromSku) - [] for
 *                   the product's own Description
 *   lookup          Sales Invoice's documents: the product dropdown also finds
 *                   a product by its Product ID and SKU Code, choosing that
 *                   exact SKU (productSearchOptions), and Quantity shows what
 *                   the chosen SKU has in stock (its total_qty)
 *   onUpdate(change, fields)   change(entry) -> the new entry
 */
export default function ProductEntry({
  entry,
  product,
  productOptions,
  productsByKey,
  productsLoading,
  ledgerOptions = [],
  ledgersById,
  ledgersLoading,
  challan = false,
  // Reverse Charge Applicable: no GST is charged on the document - no GST Slab box.
  reverseCharge = false,
  // LUT (Sales Invoice): no GST is charged - the GST Slab box stays, disabled and not required.
  lut = false,
  figures,
  withDiscount,
  errors,
  lookup = false,
  descriptionFields = [],
  disabled,
  onUpdate,
}) {
  const id = (field) => `entry-${field}`
  const errorOf = (field) => errors[`entry.${field}`]
  const set = (field, transform = (value) => value) => (event) =>
    onUpdate((current) => ({ ...current, [field]: transform(event.target.value) }), [field])

  const service = isServiceLine(entry)
  const skuManaged = !service && isSkuManaged(product)
  // A company that does not manage SKUs has no SKU Code to pick: a product kept by SKU takes its
  // first, as one without SKUs takes its only one (null - not known yet - waits).
  const companySku = useSkuManagement()
  const skuShown = skuManaged && companySku !== false
  const needsFirstSku = skuManaged && companySku === false && !lineVariant(product, entry)
  // Found by name, Product ID or SKU Code - each SKU its own option while searching.
  const options = lookup ? productSearchOptions(productOptions, productsByKey, { withSkuCode: companySku !== false }) : productOptions
  const available = lookup && !service ? String(lineVariant(product, entry)?.totalQty ?? '').trim() : ''
  useEffect(() => {
    // A line with no SKU yet (one filled in elsewhere): only its SKU is set, never its rate or HSN.
    if (!needsFirstSku) return
    onUpdate((current) => ({ ...current, skuValue: skuValueOf(product.variants[0], 0) }), ['skuValue'])
  }, [needsFirstSku, product, onUpdate])

  return (
    <div className="flex flex-wrap items-start gap-x-2 gap-y-2 [&>*]:min-w-0">
      {service ? (
        <SelectField
          id={id('ledger')}
          label="Service Ledger"
          required
          searchable
          searchPlaceholder="Search ledger"
          className="[flex:2_1_11rem]"
          placeholder={ledgersLoading ? 'Loading...' : ledgerOptions.length === 0 ? 'No ledgers' : 'Select Ledger'}
          options={ledgerOptions}
          value={entry.ledgerId}
          error={errorOf('ledgerId')}
          disabled={disabled || ledgerOptions.length === 0}
          onValueChange={(ledgerId) => {
            if (!ledgerId || ledgerId === entry.ledgerId) return
            onUpdate((current) => lineFromServiceLedger(current, ledgersById?.get(ledgerId), ledgerId), ['ledgerId', 'hsn', 'gstRate'])
          }}
        />
      ) : (
        <SelectField
          id={id('product')}
          label="Product Name"
          required
          searchable
          searchPlaceholder="Search product"
          className="[flex:2_1_11rem]"
          placeholder={productsLoading ? 'Loading...' : productOptions.length === 0 ? 'No products' : 'Select Product'}
          options={options}
          value={entry.productKey}
          error={errorOf('productKey')}
          disabled={disabled || productOptions.length === 0}
          onValueChange={(value) => {
            const { productKey: key, skuValue } = readProductOption(value)
            // One SKU of a product, found by its code or ID: that SKU, never another of the product.
            if (skuValue) {
              const chosen = productsByKey.get(key)
              if (chosen) onUpdate((current) => lineFromVariant(current, chosen, skuValue, descriptionFields), ['productKey', 'skuValue', 'hsn', 'rate', 'gstRate'])
              return
            }
            // Radix can report '' on its own (see CodeSelector); re-choosing the
            // same product must not clear its SKU either.
            if (!key || key === entry.productKey) return
            const chosen = productsByKey.get(key)
            onUpdate((current) => {
              const next = lineFromProduct(current, chosen)
              // No SKU to pick here: its first SKU, with that SKU's values.
              return companySku === false && isSkuManaged(chosen) ? lineFromSku(next, chosen, skuValueOf(chosen.variants[0], 0)) : next
            }, ['productKey', 'skuValue', 'hsn', 'rate', 'gstRate'])
          }}
        />
      )}

      {/* Only a product kept by SKU has a SKU to choose - and only its own; none for a company that does not manage SKUs. */}
      {skuShown ? (
        <div style={WIDE}>
          <SkuSelector
            id={id('sku')}
            label="SKU Code"
            required
            skuVariants={product.variants.map((variant) => variant.source)}
            valueOf={skuOptionValue}
            value={entry.skuValue}
            error={errorOf('skuValue')}
            disabled={disabled}
            onChange={(value) => {
              if (!value || value === entry.skuValue) return
              onUpdate((current) => lineFromSku(current, product, value, descriptionFields), ['skuValue', 'hsn', 'rate', 'gstRate'])
            }}
          />
        </div>
      ) : null}

      <div style={NARROW}>
        <Field
          id={id('hsn')}
          label="HSN/SAC"
          required
          inputMode="numeric"
          maxLength={10}
          value={entry.hsn}
          error={errorOf('hsn')}
          disabled={disabled}
          onChange={set('hsn', (value) => value.replace(/[^\dA-Za-z]/g, ''))}
        />
      </div>

      <div style={NARROW}>
        <Field
          id={id('quantity')}
          label="Quantity"
          required
          inputMode="decimal"
          placeholder="0"
          value={entry.quantity}
          error={errorOf('quantity')}
          disabled={disabled}
          onChange={set('quantity', toDecimalInput)}
        />
        {available ? (
          <p className="mt-1 text-[11px] leading-tight break-words text-muted-foreground tabular-nums" title="Available quantity of this SKU" data-testid="entry-available">
            Stock: {available}
            {entry.per ? ` ${entry.per}` : ''}
          </p>
        ) : null}
      </div>

      {/* A challan carries no prices. */}
      {challan ? null : (
        <div style={NARROW}>
          <Field
            id={id('rate')}
            label="Rate"
            required
            inputMode="decimal"
            placeholder="0.00"
            value={entry.rate}
            error={errorOf('rate')}
            disabled={disabled}
            onChange={set('rate', toDecimalInput)}
          />
        </div>
      )}

      {/* A unit belongs to a product - a service has none. */}
      {service ? null : (
        <div style={NARROW}>
          <Field id={id('per')} label="Per" readOnly disabled value={entry.per} placeholder="--" />
        </div>
      )}

      {withDiscount ? (
        <div style={NARROW}>
          <Field
            id={id('discount')}
            label="Disc. %"
            inputMode="decimal"
            placeholder="0"
            value={entry.discount}
            error={errorOf('discount')}
            disabled={disabled}
            onChange={set('discount', toDecimalInput)}
          />
        </div>
      ) : null}

      {/* Nor GST - nor under Reverse Charge. */}
      {challan || reverseCharge ? null : (
        <div style={NARROW}>
          <SelectField
            id={id('gst-slab')}
            label="GST Slab"
            required={!lut}
            placeholder="Select"
            options={withCurrentOption(GST_SLAB_OPTIONS, entry.gstRate).map((option) =>
              option.value === entry.gstRate ? { ...option, label: `${rateText(option.value)}%` } : option,
            )}
            value={entry.gstRate}
            error={errorOf('gstRate')}
            disabled={disabled || lut}
            onValueChange={(value) => value && onUpdate((current) => ({ ...current, gstRate: value }), ['gstRate'])}
          />
        </div>
      )}

      {/* Nor an amount. */}
      {challan ? null : (
        <div style={NARROW}>
          <Field id={id('amount')} label="Amount" readOnly disabled value={plainAmount(figures.grossPaise)} />
        </div>
      )}

      <div style={DESCRIPTION}>
        <TextareaField
          id={id('description')}
          label={service ? 'Description of Services' : 'Description of Goods'}
          rows={1}
          maxLength={DESCRIPTION_MAX_LENGTH}
          showCount
          value={entry.description}
          error={errorOf('description')}
          disabled={disabled}
          onChange={set('description')}
        />
      </div>
    </div>
  )
}
