/**
 * A DOCUMENT'S CURRENCY - the ledger party of ANY document of the Sales Invoice
 * and Purchase Invoice modules (every type the workspace makes: Sales Invoice,
 * Challan, Sales Order, Purchase Order, Credit / Debit Note, Proforma,
 * Quotation; Purchase Invoice, Inbound Challan, Outbound Purchase Order - and
 * so Prefill From and Raise a PO) from another country: the currency it deals
 * in and the rate it converts at - Procurement's own rules, checks and fields
 * (Modules/Procurement/vendorCurrency, useCompanyCurrency,
 * VendorCurrencyFields), with no screen attached.
 *
 * PRINTED (invoiceModel's `currency`): under the amount in words, "Total in USD:
 * 1,000.00 (1 USD = 83.5 INR)" - on the preview, the PDF saved, and History's
 * PDFs made again (from the pair as saved). A challan prints no money, so none.
 *
 *   the party      the form's LEDGER side (`parties.ledger`: 'buyer' on a sale,
 *                  'seller' on a purchase) - its country and state as the form
 *                  holds them, so a country changed in the form counts
 *   the company    its own country (useCompanyCurrency's companyCountry)
 *
 *   foreign   currency and rate required
 *   domestic  nothing shown, nothing saved - as before
 *   unknown   shown, optional (both or neither)
 *   pending   the country list is still needed - the document cannot be saved yet
 *
 * IN THE FORM
 *   form.currency        { [party key]: { currency, conversion_rate } } - what was
 *                        typed, by party (its ledger id), so another party starts
 *                        on its own country's currency, and a party chosen again
 *                        finds what was typed for it
 *   form.savedCurrency   { key, currency, conversion_rate } - what the document
 *                        was saved with (readSavedCurrency), for that party only
 *
 * SAVED - in invoice_master_details, under Procurement's names (the backend
 * keeps that object as sent, on a save and on an update):
 *
 *   { ..., currency: "USD", conversion_rate: 83.5 }
 *
 * `conversion_rate` is what ONE unit of `currency` is worth in the company's
 * own currency. The document's amounts stay in the company's currency, as
 * before - GST, totals and the ERP read them unchanged; the party's figure is
 * the total converted at that rate (fromBaseAmount).
 *
 * THE SAME DOCUMENT IN THE PARTY'S CURRENCY - a second calculation beside
 * the company-currency one, never in its place (foreignCurrencyForm):
 *
 *   every amount typed in the form (each line's Rate, each Other Charge, the
 *   Discount, TCS) divided by the rate, to the cent - "8500" at 85 is "100" -
 *   and the document worked out again from those by the very same
 *   calculation (invoiceFigures): quantities, Disc. %, GST rates, LUT / RSP
 *   and round off as they are. The company-currency form and its figures are
 *   never touched.
 *
 *   SAVED beside the pair as invoice_master_details.salling_currency_rate -
 *   the payload's own fields of that calculation (salesInvoiceService):
 *   { currency, conversion_rate, base_currency, total_amount,
 *     total_taxable_amount, product_data, other_details, gst_charges }
 *   SHOWN by the preview's currency toggle (its sheet and Download PDF) -
 *   the PDF uploaded with the document stays in the company's currency.
 *
 * A typed company-currency rate that is not a whole number of cents in the
 * party's currency is rounded to the cent, as any rate is - so the party's
 * total is worked out from those cents, and can differ by a little from the
 * company-currency total converted (the "Total in USD" line).
 *
 * OTHER CURRENCY (form.otherCurrency) - a box on the ledger party's step:
 *
 *   unticked   the document is in the company's currency, as it always was:
 *              no currency fields, nothing of the above saved - whatever the
 *              party's country (documentCurrencyParty: domestic)
 *   ticked     the currency (USD to start with - any can be chosen) and its
 *              rate, both required; the Products step's amounts are TYPED in
 *              that currency (foreignEntryInvoice)
 *
 *   Typed in the party's currency, each amount keeps BOTH values - the one
 *   typed under a key of its own, and the company-currency one, as always,
 *   under its usual key (typed x rate, to the cent - toBaseAmount), which
 *   every calculation, check and saved field reads as before:
 *
 *     line / entry     rate (company currency)    currencyRate (typed)
 *     Other Charge     amount                     currencyAmount
 *     Discount, TCS    amount                     currencyAmount
 *
 *   A rate filled in from the product list, an order or the party's earlier
 *   products is in the company's currency: its party-currency value is worked
 *   out from it. A changed conversion rate works the company-currency
 *   amounts out again from the typed ones (atConversionRate); an amount with
 *   nothing typed (one entered before the box was ticked, or a document
 *   saved before this) keeps its company-currency amount and is shown
 *   converted. Unticked, the typed values go (withoutEnteredCurrency).
 *
 *   SAVED: the party-currency copy (salling_currency_rate) is worked out from
 *   the typed values, so its Other Details hold the charges, Discount and TCS
 *   as typed; each line's typed rate goes in its `product_rates`, beside the
 *   line's company-currency fields it is found again by (the server keeps no
 *   key of its own on a product line). Edit reads them back (enteredRatesOf),
 *   with the box ticked.
 */

import {
  DEFAULT_OTHER_CURRENCY,
  VENDOR_COUNTRY,
  currencyErrorKey,
  currencyErrors,
  currencyParty,
  currencySymbol,
  currencyValue,
  findCurrency,
  rateNumber,
  readSavedCurrency,
  round2,
  toBaseAmount,
} from '@/Modules/Procurement/vendorCurrency'
import { textOf } from '@/Modules/SalesInvoice/salesInvoiceForm'

const objectOf = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})

// The currency Other Currency starts on when ticked - Procurement's, shared with its vendors.
export { DEFAULT_OTHER_CURRENCY }

/** An amount typed in the company's currency, in the party's at `rate` - to the cent, as typed text ('' stays ''). */
const inPartyCurrency = (value, rate) => {
  if (textOf(value) === '') return value
  const number = Number(value)
  return Number.isFinite(number) ? String(Math.round((number / rate) * 100) / 100) : value
}

/** An amount typed in the party's currency, in the company's at `rate` - toBaseAmount, as text ('' stays ''). */
const inCompanyCurrency = (value, rate) => {
  if (textOf(value) === '') return value
  const number = Number(value)
  return Number.isFinite(number) ? String(toBaseAmount(number, rate)) : value
}

/** An amount in the party's currency: as typed (Other Currency), else the company-currency one converted. */
const shownAmount = (typed, base, rate) => (typed === undefined ? inPartyCurrency(base, rate) : typed)

const withShownRate = (line, rate) => (line ? { ...line, rate: shownAmount(line.currencyRate, line.rate, rate) } : line)

/**
 * The form with every amount in the party's currency (see the top) - null
 * without a pair. `pair`: { currency, conversion_rate } (documentCurrencyOf).
 */
export const foreignCurrencyForm = (form, pair) => {
  const rate = rateNumber(pair?.conversion_rate)
  if (!form || !pair?.currency || !rate) return null
  return {
    ...form,
    lines: form.lines.map((line) => withShownRate(line, rate)),
    entry: withShownRate(form.entry, rate),
    charges: form.charges.map((charge) => ({ ...charge, amount: shownAmount(charge.currencyAmount, charge.amount, rate) })),
    discount: { ...form.discount, amount: shownAmount(form.discount.currencyAmount, form.discount.amount, rate) },
    tcs: { ...form.tcs, amount: shownAmount(form.tcs.currencyAmount, form.tcs.amount, rate) },
  }
}

/**
 * The form's actions as the Products step calls them, with every amount
 * TYPED in the party's currency (Other Currency - see the top): the step is
 * given the form in that currency (foreignCurrencyForm), and what it types is
 * kept twice - as typed, and in the company's currency. Every other action
 * is the form's own. `invoice`: useSalesInvoiceForm's; `pair` as above.
 */
export const foreignEntryActions = (invoice, pair) => {
  const rate = rateNumber(pair?.conversion_rate)
  const { setField, setFields, updateEntry, updateCharge } = invoice
  const both = (typed) => ({ amount: inCompanyCurrency(typed, rate), currencyAmount: typed })
  return {
    setField: (path, value) => {
      if (path === 'discount.amount' || path === 'tcs.amount') setFields(path.split('.')[0], both(value))
      else setField(path, value)
    },
    updateCharge: (id, changes) => updateCharge(id, 'amount' in changes ? { ...changes, ...both(changes.amount) } : changes),
    updateEntry: (change, fields = []) =>
      updateEntry((current) => {
        const shown = shownAmount(current.currencyRate, current.rate, rate)
        const next = change({ ...current, rate: shown })
        // The rate left as it was: both values kept as they were.
        if (next.rate === shown) return { ...next, rate: current.rate, currencyRate: current.currencyRate }
        // Typed in the Rate box (the only field changed): in the party's currency.
        if (fields.length === 1 && fields[0] === 'rate') return { ...next, rate: inCompanyCurrency(next.rate, rate), currencyRate: next.rate }
        // Filled in from a product, an order or an earlier product: in the company's currency.
        return { ...next, currencyRate: inPartyCurrency(next.rate, rate) }
      }, fields),
  }
}

/** The useSalesInvoiceForm the Products step is given while amounts are typed in the party's currency (foreignEntryActions). */
export const foreignEntryInvoice = (invoice, pair, actions = foreignEntryActions(invoice, pair)) => ({
  ...invoice,
  ...actions,
  form: foreignCurrencyForm(invoice.form, pair) ?? invoice.form,
})

const atRate = (typed, base, rate) => (typed === undefined ? base : inCompanyCurrency(typed, rate))

/**
 * A new conversion rate: every company-currency amount that has one typed in
 * the party's currency, worked out again at `rate` - { lines, entry, charges,
 * discount, tcs }, or null when the rate is not one.
 */
export const atConversionRate = (form, conversionRate) => {
  const rate = rateNumber(conversionRate)
  if (!rate) return null
  const line = (current) => ({ ...current, rate: atRate(current.currencyRate, current.rate, rate) })
  const amount = (current) => ({ ...current, amount: atRate(current.currencyAmount, current.amount, rate) })
  return {
    lines: form.lines.map(line),
    entry: line(form.entry),
    charges: form.charges.map(amount),
    discount: amount(form.discount),
    tcs: amount(form.tcs),
  }
}

const withoutKey = (object, key) => {
  if (!object || !(key in object)) return object
  const copy = { ...object }
  delete copy[key]
  return copy
}

/** Other Currency unticked: the typed values go - the company-currency amounts stay as they are. { lines, entry, charges, discount, tcs } */
export const withoutEnteredCurrency = (form) => ({
  lines: form.lines.map((line) => withoutKey(line, 'currencyRate')),
  entry: withoutKey(form.entry, 'currencyRate'),
  charges: form.charges.map((charge) => withoutKey(charge, 'currencyAmount')),
  discount: withoutKey(form.discount, 'currencyAmount'),
  tcs: withoutKey(form.tcs, 'currencyAmount'),
})

const MONEY = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Paise (cents) shown in `code` - "$ 1,234.50" - for the Products step's amounts typed in that currency. */
export const moneyFormatter = (code) => (paise) => `${currencySymbol(code)} ${MONEY.format(Math.round(paise || 0) / 100)}`

/* ---- saved, and read back on Edit ---- */

const sameNumber = (a, b) => textOf(a) !== '' && textOf(b) !== '' && round2(a) === round2(b)
const sameName = (a, b) => textOf(a).toLowerCase() === textOf(b).toLowerCase()

/**
 * What a saved document holds of the values typed in the party's currency
 * (salling_currency_rate) - Edit fills them back in:
 *   rateOf(row)      a saved product row's typed rate (each saved rate found once), or undefined
 *   amountOf(key)    an Other Details entry's typed amount ('discount', 'tcs', a charge's ledger name), or undefined
 */
export const enteredRatesOf = (master) => {
  const copy = objectOf(objectOf(master).salling_currency_rate)
  const rates = Array.isArray(copy.product_rates) ? [...copy.product_rates] : []
  const other = objectOf(copy.other_details)
  const typed = (value) => (textOf(value) === '' ? undefined : String(Number(value)))
  return {
    rateOf: (row) => {
      const at = rates.findIndex(
        (saved) =>
          saved &&
          sameName(saved['Product Name'], row['Product Name']) &&
          textOf(saved.sku_code) === textOf(row.sku_code) &&
          sameName(saved.product_type, row.product_type) &&
          sameNumber(saved.Quantity, row.Quantity) &&
          sameNumber(saved['Selling Rate'], row['Selling Rate']),
      )
      if (at === -1) return undefined
      const [found] = rates.splice(at, 1)
      return typed(found.currency_rate)
    },
    // A charge is { amount, ... } under its ledger's name; Discount and TCS are { [ledger name]: amount }.
    amountOf: (key) => {
      const entry = objectOf(other[key])
      return typed(key === 'discount' || key === 'tcs' ? Object.values(entry)[0] : entry.amount)
    },
  }
}

/** What a saved invoice_master_details holds for its ledger party - { key, currency, conversion_rate } or null. */
export const readDocumentCurrency = (master, ledgerId) => {
  const saved = readSavedCurrency(objectOf(master))
  return saved && textOf(ledgerId) ? { key: textOf(ledgerId), ...saved } : null
}

/**
 * The form's ledger party as Procurement lists a vendor (currencyParty) - null
 * while no ledger is chosen. `rules`: { countryList, companyCountry, loaded }.
 * Other Currency decides (see the top): unticked, domestic - nothing shown or
 * saved; ticked, foreign - both required, starting on USD unless saved.
 */
export const documentCurrencyParty = (form, partyKey, rules) => {
  const party = form?.[partyKey]
  const key = textOf(party?.ledgerId)
  if (!key) return null
  const saved = form.savedCurrency && form.savedCurrency.key === key ? readSavedCurrency(form.savedCurrency) : null
  const entry = currencyParty({ key, name: textOf(party.name), country: party.country, state: party.state, saved, ...rules })
  if (!form.otherCurrency) return { ...entry, status: VENDOR_COUNTRY.DOMESTIC, required: false }
  return {
    ...entry,
    status: VENDOR_COUNTRY.FOREIGN,
    required: true,
    country: entry.country || textOf(party.country) || textOf(party.state),
    defaultCurrency: DEFAULT_OTHER_CURRENCY,
  }
}

/** Whether the party's currency is shown at all - every status but domestic (listedVendors). */
export const showsDocumentCurrency = (entry) => Boolean(entry) && entry.status !== VENDOR_COUNTRY.DOMESTIC

/** The form's error keys for the two fields - on the party's own step (`buyer.currency`, `seller.conversion_rate`). */
export const documentCurrencyErrorKey = (partyKey, field) => `${partyKey}.${field}`

/**
 * Its problems, added to `found` under the party's keys - Procurement's checks
 * (currencyErrors); pending blocks the save until the country list tells.
 */
export const checkDocumentCurrency = (form, found, partyKey, { currencies, ...rules }) => {
  const entry = documentCurrencyParty(form, partyKey, rules)
  if (!showsDocumentCurrency(entry)) return
  if (entry.status === VENDOR_COUNTRY.PENDING) {
    found[documentCurrencyErrorKey(partyKey, 'currency')] = 'The country list is still loading - try again in a moment.'
    return
  }
  const errors = currencyErrors([entry], form.currency, currencies)
  ;['currency', 'conversion_rate'].forEach((field) => {
    const message = errors[currencyErrorKey(entry.key, field)]
    if (message) found[documentCurrencyErrorKey(partyKey, field)] = message
  })
}

/**
 * What is saved - { currency, conversion_rate } or null (domestic, or an
 * unknown one left blank): Procurement's withVendorCurrencies, for one party.
 */
export const documentCurrencyOf = (form, partyKey, { currencies, ...rules }) => {
  const entry = documentCurrencyParty(form, partyKey, rules)
  if (!showsDocumentCurrency(entry) || entry.status === VENDOR_COUNTRY.PENDING) return null
  const value = currencyValue(entry, form.currency, currencies)
  const code = findCurrency(currencies, value.currency)?.code
  const rate = rateNumber(value.conversion_rate)
  return code && rate ? { currency: code, conversion_rate: rate } : null
}
