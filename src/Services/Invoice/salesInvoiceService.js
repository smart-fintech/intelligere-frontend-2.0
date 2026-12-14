/**
 * THE SALES INVOICE - who may make one, and saving it.
 *
 * Every Sales Invoice URL is written in this file or the ones beside it.
 * Nothing in this file shows a message: the shared axios setup
 * (Services/Global/apiService) has already turned a failure into a plain Error
 * carrying the backend's own text, so the screen writes one `catch` and shows
 * `error.message`.
 *
 * ------------------------------------------------------------------
 * WHO MAY MAKE ONE - tally/user-companies-list/, already in the store
 * ------------------------------------------------------------------
 *   active_modules    must list "Sales Invoice" (the module's key in
 *                     Constants/dashboardModules) for the module to open
 *   premium_modules   each document type but Invoice must be listed in it
 *                     (Constants/salesInvoice, DOCUMENT_TYPES)
 *
 * For a sub user the record is the one their account was given in that
 * company, so the same two checks hold them to what they were handed.
 *
 * ------------------------------------------------------------------
 * WHILE THE FORM IS FILLED IN
 * ------------------------------------------------------------------
 *   PUT    tally/user-companies-list/       Seller step -> the company     (updateCompany)
 *   PUT    tally/user-companies-list/       Auto Increment ticked or not -> { company_id, auto_increment }
 *   PUT    tally/create-ledger/             Buyer step -> the buyer ledger (updateLedger, with ledger_obj_id)
 *   POST   invoice/last-document-number/    numbering defaults, per document type
 *   POST   invoice/document-mapping/        the GST ledger mappings (documentMappingService)
 *   POST   invoice/unique-products/         the buyer's earlier products
 *
 * The document's other calls live beside this file:
 *
 *   documentMappingService   invoice/document-mapping/ - the GST ledger mappings
 *   documentHistoryService   History - saved documents, delete, regenerate, export
 *   tallyVoucherService      Voucher - the Tally vouchers, voucher types, Fetch from Tally
 *
 * ------------------------------------------------------------------
 * SAVING - TWO CALLS, in this order
 * ------------------------------------------------------------------
 *   1. POST invoice/business-documents/   multipart   the document
 *      PUT  invoice/business-documents/   multipart   the same body + document_id:
 *           an existing document, edited (History's Edit)
 *        -> { "document_id": 1, "msg": "Document saved" }
 *   2. POST invoice/save-document-pdf/    multipart   { id: document_id, file: <the PDF> }
 *
 * The PDF in between is made from the live preview's sheets by the module's
 * PDF engine (Modules/SalesInvoice/Document/invoicePdf) - the screen runs that
 * step, and the bytes it returns are exactly what is uploaded.
 *
 * Both bodies are FormData. As everywhere else in the app (ledger and product
 * CSV imports), `Content-Type: multipart/form-data` is named for the call:
 * the shared instance's JSON default would otherwise make axios turn the
 * FormData into JSON, and axios hands the browser the real boundary itself.
 */

import { DOCUMENT_TYPES, DOCUMENT_TYPES_WITH_INVOICE_REF, DOCUMENT_TYPE_CHALLAN } from '@/Constants/salesInvoice'
import { getEmail } from '@/Library/secureStorage'
import { hasActiveModule, listsModule } from '@/Services/Auth/accessService'
import { updateCompany } from '@/Services/Company/companyService'
import { SELECT_GST_FOR_INVOICE, splitCompanyUpdate } from '@/Services/Company/gstRegistrationService'
import { MULTIPART, fileUrlOf, sharedRequest, text } from '@/Services/Global/apiHelpers'
import { api } from '@/Services/Global/apiService'
import { refuseForAllGst, withGstRegistrationId } from '@/Services/Company/activeGstRegistrationId'
import { getLedgerId, getLedgerSac, updateLedger } from '@/Services/Ledger/ledgerService'
import { changesProducts } from '@/Services/Product/productCache'
import { isDateText, toInputDate } from '@/Utils/date'
import { gstChargesBySlab } from '@/Utils/gstLedgers'

const BUSINESS_DOCUMENT_URL = 'invoice/business-documents/'
const DOCUMENT_PDF_URL = 'invoice/save-document-pdf/'

/* ------------------------------------------------------------------ */
/* Access                                                             */
/* ------------------------------------------------------------------ */

/** The module's entry in `active_modules` - its key in Constants/dashboardModules. */
export const SALES_INVOICE_MODULE = 'Sales Invoice'

/** Whether the company's `active_modules` lists the Sales Invoice module (Services/Auth/accessService). */
export const hasSalesInvoiceModule = (company) => hasActiveModule(company, SALES_INVOICE_MODULE)

/**
 * Every document type, with whether this company may make it:
 *
 *   [{ ...the DOCUMENT_TYPES entry, enabled }]
 *
 * Invoice is the module itself and is enabled with it; every other type
 * only when `premium_modules` lists it.
 */
export const getDocumentTypeAccess = (company) =>
  DOCUMENT_TYPES.map((type) => ({
    ...type,
    enabled: hasSalesInvoiceModule(company) && (!type.premium || listsModule(company?.premium_modules, type.premiumNames)),
  }))

/* ------------------------------------------------------------------ */
/* Value shapes the payload uses                                      */
/* ------------------------------------------------------------------ */

/** A date input's YYYY-MM-DD as DD/MM/YYYY, the payload's date format - '' for none. */
export const toDocumentDate = (value) => {
  const iso = toInputDate(value)
  if (!iso) return ''
  const [year, month, day] = iso.split('-')
  return `${day}/${month}/${year}`
}

/**
 * The Reference Date, saved and printed alike: one date as toDocumentDate
 * writes it; several (isDateText - a Challan of several Sales Orders) exactly
 * as the form shows them, "13-11-2026, 25-12-2026".
 */
export const toReferenceDate = (value) => (isDateText(value) ? text(value) : toDocumentDate(value))

/** Paise as rupees, a number to two places. */
const rupees = (paise) => Math.round(paise || 0) / 100

/**
 * A code the payload carries as a number (pincode 605001, statecode 34,
 * document_no_s 34, distance 30) - as a number when it is one, null when
 * empty. A value with a leading zero (HSN "0101") stays text, since as a
 * number it would lose the zero.
 */
const numberOrNull = (value) => {
  const raw = text(value)
  if (!raw) return null
  if (/^0\d/.test(raw)) return raw
  const number = Number(raw)
  return Number.isFinite(number) ? number : raw
}

/** A tax rate as product_data writes it ("3.00"), or null when that tax does not apply. */
const rateString = (applies, rate) => (applies ? Number(rate || 0).toFixed(2) : null)

/* ------------------------------------------------------------------ */
/* The document payload                                               */
/* ------------------------------------------------------------------ */

/** product_data's `product_type` for a service line (a ledger) - a product line keeps "Product". */
export const SERVICE_PRODUCT_TYPE = 'Service'

/** Marks a row of other_details as one added in the Other Charges section. */
export const OTHER_CHARGES_SOURCE = 'Other Charges'

/** The tax a line or charge carries, as product_data / other_details write it. */
const taxFields = (figures, interState, rate) => ({
  cgst: interState ? null : rate(figures.cgst),
  sgst: interState ? null : rate(figures.sgst),
  igst: interState ? rate(figures.igst) : null,
  cgst_amount: interState ? null : rupees(figures.cgstPaise),
  sgst_amount: interState ? null : rupees(figures.sgstPaise),
  igst_amount: interState ? rupees(figures.igstPaise) : null,
})

/**
 * POST invoice/business-documents/ - every field as the backend names it:
 *
 *   seller_id, buyer_id, bank_id, created_by, document_type,
 *   total_amount, total_taxable_amount             plain values
 *   prefill_from, ship_to, dispatch_from, invoice_master_details,
 *   product_data, other_details, gst_charges       JSON text
 *
 *   gst_charges            by GST slab, then by the ledger each tax is posted to:
 *                          { "5": { "Output CGST 2.5%": 13.5, "Output SGST 2.5%": 13.5 },
 *                            "18": { "Output IGST 18%": 90 } }
 *
 * Returned as a plain object (the JSON already stringified) so it can be read
 * and checked; toFormData makes the body of it.
 *
 *   total_amount           the invoice total: taxable value + other charges +
 *                          GST - discount + TCS + round off (invoiceFigures)
 *   total_taxable_amount   the product lines' taxable value after the overall
 *                          discount - what GST is charged on
 *   prefill_from           where it was prefilled from - { document_from,
 *                          document_id: [...] } (documentPrefillService's
 *                          buildPrefillFrom), {} when it was not
 *   skuWarehouseSummary    JSON text - only a Challan, new or edited, whose stock
 *                          was taken out (ChallanStockModal): the whole body that was
 *                          PUT to inventory/SKUWarehouseSummaryAPI/, as built
 *                          (challanStock's buildStockUpdateBody) - { company_name,
 *                          product: [{ document_id, warehouse: [{ id, remove_qty,
 *                          so_booked_qty? }] }] }. Not there for anything else
 *   product_data[].product_id   only an edited Purchase Invoice / Inbound Challan's
 *                          line kept as saved, or an edited Challan / Sales Invoice
 *                          whose product lines are all as saved (`savedLineId` -
 *                          stockBooking's keptLineId): the update keeps that line
 *                          and its stock
 */
export const buildBusinessDocumentPayload = (request) => {
  const { document, figures, interState } = request

  const shipTo = {
    name: text(request.shipping.name),
    gstin: text(request.shipping.gstin).toUpperCase(),
    statename: text(request.shipping.state),
    pincode: numberOrNull(request.shipping.pincode),
    statecode: numberOrNull(request.shipping.stateCode),
    address: text(request.shipping.address),
  }

  const dispatchFrom = {
    name: text(request.dispatch.name),
    gstin: text(request.dispatch.gstin).toUpperCase(),
    state: text(request.dispatch.state),
    statecode: numberOrNull(request.dispatch.stateCode),
    pincode: numberOrNull(request.dispatch.pincode),
    address: text(request.dispatch.address),
  }

  const [first, second, third] = document.autoIncrement ? document.invoiceNoParts.map(text) : ['', '', '']

  // A CHALLAN carries goods, not money: its lines without rates, amounts or
  // taxes (but see pricedLine, below), no other_details and no gst_charges, totals of 0. Everything else
  // is the document as any other type sends it. Which types are challans,
  // name an invoice, or have a Challan Type is the screen's to say (`rules`,
  // from the type's profile) - Sales Invoice's own types when it does not.
  const rules = request.rules ?? {}
  const challan = rules.goodsOnly ?? request.documentType === DOCUMENT_TYPE_CHALLAN
  const namesInvoice = rules.invoiceRef ?? DOCUMENT_TYPES_WITH_INVOICE_REF.includes(request.documentType)
  const hasChallanType = rules.challanType ?? challan
  // A goods-only type whose lines are still saved priced (Inbound Challan - its profile's
  // pricedLines): each line as a Purchase Invoice's - Selling Rate, discount, product_amount and
  // its GST - from the values the line holds; its totals, other_details and gst_charges stay a challan's.
  // A Challan's (pricedOrderLines): only a line whose Sales Order gave it a rate, or one saved with its
  // prices (Edit's savedPrices) - any other is sent without prices, never at the product list's.
  const pricedLine = (line) => Boolean(rules.pricedLines || (rules.pricedOrderLines && (line.order?.priced || line.savedPrices)))

  const masterDetails = {
    document_no: request.invoiceNo,
    document_date: toDocumentDate(document.invoiceDate),
    document_no_f: first,
    document_no_s: numberOrNull(second) ?? '',
    document_no_t: third,
    supply: text(document.supply),
    supply_type: text(document.supplyType),
    terms_of_payment: text(document.termsOfPayment),
    reference_no: text(document.referenceNo),
    reference_date: toReferenceDate(document.referenceDate),
    po_no: text(document.poNo),
    po_date: toDocumentDate(document.poDate),
    delivery_note: text(document.deliveryNote),
    delivery_note_date: toDocumentDate(document.deliveryNoteDate),
    reason_for_transportation: text(document.transportReason),
    delivery_transporter: text(document.transporter),
    transporter_id: text(document.transporterId),
    freight_terms_of_payment: text(document.freightTerms),
    lr_rr_no: text(document.lrNo),
    lr_rr_date: toDocumentDate(document.lrDate),
    delivery_vehicle_no: text(document.vehicleNo).toUpperCase(),
    distance: numberOrNull(document.distance),
    delivery_mode: text(document.deliveryMode),
    rcm: challan ? false : request.reverseCharge,
    // The invoice a Challan goes with, or a Credit / Debit Note adjusts - only
    // on those types, beside document_no / reference_no (invoice_no,
    // invoice_date) - and a challan's Challan Type, under the name the earlier
    // challan screens gave it (challan_type).
    ...(namesInvoice ? { invoice_no: text(document.challanInvoiceNo), invoice_date: toDocumentDate(document.challanInvoiceDate) } : null),
    ...(hasChallanType ? { challan_type: text(document.challanType) } : null),
    // Outbound Purchase Order's Delivery Days, as typed.
    ...(rules.deliveryDays ? { delivery_days: text(document.deliveryDays) } : null),
    // A buyer / supplier from another country: its currency and what one unit of it is worth in the
    // company's (Procurement's names - Modules/SalesInvoice/documentCurrency). Never for a domestic one.
    ...(request.currency ? { currency: request.currency.currency, conversion_rate: request.currency.conversion_rate } : null),
    // The same document worked out in that currency - beside the company-currency figures, never in their place.
    ...(request.currency && request.foreign ? { salling_currency_rate: sellingCurrencyRate(request) } : null),
  }

  // A product line as it always was. A service line (a ledger) has the same
  // fields under the same names, `product_type: "service"`, its ledger's name
  // as the "Product Name", its SAC as hsn_sac_code - and none of the
  // product-only ones: no sku_code, sku_details or "Per Unit".
  // A line filled in from an order: its reference, and the order it came from (orderProducts).
  const orderFields = (line) =>
    line.order ? { reference_no: text(line.order.referenceNo), ref_doc_no: text(line.order.documentNo), document_id: line.order.documentId ?? null } : null
  // An edited purchase's line kept as saved: its own product_id, so the update keeps it - and its stock (stockBooking).
  const savedLine = (line) => (line.savedLineId ? { product_id: line.savedLineId } : null)
  // LUT (Sales Invoice): no GST charged - no slab is sent for a line or charge
  // (its rates null), its tax amounts are the 0 worked out (invoiceFigures).
  const noSlab = Boolean(figures.lut)
  const productData = request.lines.map((line) => {
    if (challan && !pricedLine(line)) {
      return {
        'Product Name': line.productName,
        Description: text(line.description),
        product_type: 'Product',
        Quantity: text(line.quantity),
        hsn_sac_code: numberOrNull(line.hsn),
        sku_code: line.skuCode,
        sku_details: line.skuDetails,
        'Per Unit': text(line.per),
        ...orderFields(line),
        ...savedLine(line),
      }
    }
    const common = {
      'Product Name': line.productName,
      Description: text(line.description),
      product_type: line.service ? SERVICE_PRODUCT_TYPE : 'Product',
      Quantity: text(line.quantity),
      discount: line.figures.discountPercent,
      hsn_sac_code: numberOrNull(line.hsn),
      // The amount tax is charged on - Quantity x Rate, less the line's discount.
      product_amount: rupees(line.figures.taxablePaise).toFixed(2),
    }
    // A priced challan line whose product has no GST slab sends none (rates null), never a made-up 0.
    const slabless = challan && !text(line.gstRate)
    const taxes = taxFields(line.figures, interState, (rate) => rateString(!noSlab && !slabless, rate))
    if (line.service) return { ...common, ...taxes, 'Selling Rate': text(line.rate), ...orderFields(line), ...savedLine(line) }
    return {
      ...common,
      sku_code: line.skuCode,
      sku_details: line.skuDetails,
      ...taxes,
      'Selling Rate': text(line.rate),
      'Per Unit': text(line.per),
      ...orderFields(line),
      ...savedLine(line),
    }
  })

  // Only what applies to this document, each under the names the contract
  // gives it: every Other Charges row under its own ledger's name, marked
  // `source: "Other Charges"` - on Sales Invoice with that ledger's SAC
  // (`ledger_sac`) too; the discount, TCS and round off each as
  // { <its ledger's name>: amount } - the discount only when the Discount
  // Ledger discounts something, round off only when there is one (signed, as
  // worked out), TCS only when charged; the note only when written. Nothing
  // applying is sent as {} - never as empty or zero placeholder entries.
  const otherDetails = {}
  const forChallan = (value, empty) => (challan ? empty : value)
  request.charges.forEach((charge) => {
    if (!charge.ledgerName) return
    otherDetails[charge.ledgerName] = {
      amount: rupees(charge.figures.amountPaise),
      ...taxFields(charge.figures, interState, (rate) => (noSlab ? null : rate)),
      ...(charge.ledgerSac === undefined ? null : { ledger_sac: charge.ledgerSac }),
      source: OTHER_CHARGES_SOURCE,
    }
  })
  if (figures.discountPaise > 0 && request.discount.ledgerName) {
    otherDetails.discount = { [request.discount.ledgerName]: rupees(figures.discountPaise) }
  }
  if (figures.tcsPaise && request.tcs.ledgerName) {
    otherDetails.tcs = { [request.tcs.ledgerName]: rupees(figures.tcsPaise) }
  }
  if (figures.roundOffPaise !== 0 && request.roundOff.ledgerName) {
    otherDetails['round off'] = { [request.roundOff.ledgerName]: rupees(figures.roundOffPaise) }
  }
  if (text(request.note)) otherDetails.note = text(request.note)
  // A challan has no Other Details at all - nothing stale from them is sent.
  if (challan) Object.keys(otherDetails).forEach((key) => delete otherDetails[key])

  // gst_charges is keyed by the GST SLAB (the whole rate - CGST / SGST 2.5%
  // are slab "5"), then by the LEDGER each tax is posted to - the real ledger
  // chosen for it (Utils/gstLedgers: GST mapping, else the ledger for that
  // rate, else the tax's basic ledger), never a name made up from the tax
  // and rate. Two slabs posted to one ledger stay apart (gstChargesBySlab). A
  // charge with no ledger is never sent: the save is refused here, before
  // invoice/business-documents/ is called (the screen refuses it earlier).
  const charges = gstChargesBySlab(challan ? [] : request.gstCharges)
  const unposted = charges.filter((charge) => !charge.ledger).flatMap((charge) => charge.entries)
  if (unposted.length > 0) {
    const taxes = [...new Set(unposted.map((entry) => entry.tax))]
    throw new Error(
      `${taxes.join(', ')} ledger is missing (needed for ${unposted.map((entry) => `${entry.tax} ${entry.rateText}%`).join(', ')}). ` +
      `Please create the required ${taxes.join(' / ')} ledger before creating this document.`,
    )
  }
  const gstCharges = {}
  charges.forEach((charge) => {
    gstCharges[charge.slab] = { ...gstCharges[charge.slab], [charge.ledger]: rupees(charge.paise) }
  })

  return {
    seller_id: request.sellerId ?? '',
    buyer_id: request.buyerId ?? '',
    bank_id: request.bankId ?? '',
    created_by: getEmail() || '',
    document_type: request.documentType,
    total_amount: forChallan(rupees(figures.totalPaise), 0),
    total_taxable_amount: forChallan(rupees(figures.netTaxablePaise ?? figures.taxablePaise), 0),
    prefill_from: JSON.stringify(request.prefillFrom ?? {}),
    ship_to: JSON.stringify(shipTo),
    dispatch_from: JSON.stringify(dispatchFrom),
    invoice_master_details: JSON.stringify(masterDetails),
    product_data: JSON.stringify(productData),
    other_details: JSON.stringify(otherDetails),
    gst_charges: JSON.stringify(gstCharges),
    // The stock taken out goes with the document - no PUT of its own.
    ...(request.skuWarehouseSummary ? { skuWarehouseSummary: JSON.stringify(request.skuWarehouseSummary) } : {}),
  }
}

/**
 * invoice_master_details.salling_currency_rate - the document in the party's
 * currency (Modules/SalesInvoice/documentCurrency's foreignCurrencyForm): the
 * pair, the company's own currency, and that calculation's fields under the
 * very names the company-currency ones are saved with - this payload built
 * from the party-currency request.
 *
 * `product_rates` - each line's rate in the party's currency (as typed with
 * Other Currency), beside the company-currency fields of the same line that
 * Edit finds it again by (documentCurrency's enteredRatesOf): the server keeps
 * no key of its own on a product line, and gives the lines back in no set order.
 */
const sellingCurrencyRate = (request) => {
  const { currency, foreign } = request
  const body = buildBusinessDocumentPayload(foreign)
  const productData = JSON.parse(body.product_data)
  const ownRows = JSON.parse(buildBusinessDocumentPayload({ ...request, foreign: null }).product_data)
  return {
    currency: currency.currency,
    conversion_rate: currency.conversion_rate,
    base_currency: foreign.baseCurrency,
    total_amount: body.total_amount,
    total_taxable_amount: body.total_taxable_amount,
    product_data: productData,
    other_details: JSON.parse(body.other_details),
    gst_charges: JSON.parse(body.gst_charges),
    product_rates: ownRows.map((row, index) => ({
      'Product Name': row['Product Name'],
      sku_code: row.sku_code ?? '',
      product_type: row.product_type,
      Quantity: row.Quantity,
      'Selling Rate': row['Selling Rate'],
      currency_rate: productData[index]?.['Selling Rate'] ?? '',
    })),
  }
}

/** A plain object as FormData - every value as text, files as they are. */
const toFormData = (fields) => {
  const body = new FormData()
  Object.entries(fields).forEach(([key, value]) => {
    if (value instanceof Blob) body.append(key, value, value.name || key)
    else body.append(key, value === null || value === undefined ? '' : String(value))
  })
  return body
}

/* ------------------------------------------------------------------ */
/* Calls                                                              */
/* ------------------------------------------------------------------ */

/** The seller company's (seller_id's) selected gstin_registration_id - left out when it has none. */
const withSellerRegistration = (payload) => withGstRegistrationId(payload, payload.seller_id)
/**
 * A document belongs to one GSTIN: with All picked in the header (an empty id)
 * none is created or changed - the screens say so first, this is the last word.
 */
const refuseWithoutGst = (body) => refuseForAllGst(body.get('gstin_registration_id'), SELECT_GST_FOR_INVOICE)

/** 1. Saves the document -> { document_id, msg }. */
// A saved or deleted document can move stock - the cached product list is marked stale.
// A payload that cannot be built (a GST charge with no ledger) is a rejected
// request - never a thrown one - so the save shows its message like any other
// failure, and nothing is sent.
export const createBusinessDocument = (request) => {
  let body
  try {
    // The seller's selected GST registration at the root - the document is saved under it.
    body = toFormData(withSellerRegistration(buildBusinessDocumentPayload(request)))
  } catch (failure) {
    return Promise.reject(failure)
  }
  return refuseWithoutGst(body) ?? changesProducts(api.post(BUSINESS_DOCUMENT_URL, body, MULTIPART))
}

/**
 * 1b. Updates an existing document (History's Edit) - PUT to the same URL,
 * with the same multipart body a save sends plus that document's
 * `document_id`, so it is the document saved before that changes, never a
 * new one. As with a save, a payload that cannot be built is a rejected
 * request and nothing is sent. Resolves with the reply, its document_id
 * always the one updated - its PDF goes up under that document, whatever id
 * the reply may name.
 */
export const updateBusinessDocument = (documentId, request) => {
  let body
  try {
    // The selected GST registration rides along; the document keeps its own (the backend never moves it).
    body = toFormData(withSellerRegistration({ ...buildBusinessDocumentPayload(request), document_id: documentId }))
  } catch (failure) {
    return Promise.reject(failure)
  }
  return (
    refuseWithoutGst(body) ??
    changesProducts(api.put(BUSINESS_DOCUMENT_URL, body, MULTIPART)).then((reply) => ({
      ...(reply && typeof reply === 'object' ? reply : null),
      document_id: documentId,
    }))
  )
}

/** The saved document's id from the reply - null when it sent none. */
export const documentIdOf = (response) => response?.document_id ?? response?.data?.document_id ?? null

/** The PDF upload body - exported so it can be checked without sending. */
export const buildDocumentPdfFormData = (documentId, pdfBytes, fileName, ewayBill = null) => {
  const body = new FormData()
  body.append('id', String(documentId))
  body.append('file', new Blob([pdfBytes], { type: 'application/pdf' }), fileName)
  // With E-Way Bill: its PDF in the SAME request, under `e_way_bill_pdf` - never a second call.
  if (ewayBill) body.append('e_way_bill_pdf', new Blob([ewayBill.bytes], { type: 'application/pdf' }), ewayBill.fileName)
  return body
}

/**
 * 2. Uploads the document's PDF, naming the document by the id step 1 returned -
 * and, when given (`ewayBill`: { bytes, fileName }), its E-Way Bill PDF with it:
 * { id, file, e_way_bill_pdf } in one request.
 */
export const saveDocumentPdf = (documentId, pdfBytes, fileName, ewayBill = null) =>
  api.post(DOCUMENT_PDF_URL, buildDocumentPdfFormData(documentId, pdfBytes, fileName, ewayBill), MULTIPART)

/**
 * The E-Way Bill PDF's upload body ON ITS OWN - the same endpoint and `id`, the
 * PDF under `e_way_bill_pdf` - for History's E-Way Bill actions, which change
 * only that PDF (a save of the document sends it with the invoice's PDF:
 * saveDocumentPdf's `ewayBill`).
 */
export const buildEwayBillPdfFormData = (documentId, pdfBytes, fileName) => {
  const body = new FormData()
  body.append('id', String(documentId))
  body.append('e_way_bill_pdf', new Blob([pdfBytes], { type: 'application/pdf' }), fileName)
  return body
}

/** Uploads a document's E-Way Bill PDF - POST invoice/save-document-pdf/ { id, e_way_bill_pdf }. */
export const saveEwayBillPdf = (documentId, pdfBytes, fileName) =>
  api.post(DOCUMENT_PDF_URL, buildEwayBillPdfFormData(documentId, pdfBytes, fileName), MULTIPART)

/**
 * The upload body for a file the user chose (Purchase Invoice, Inbound
 * Challan) - the same { id, file } as the PDF's, with the very file picked:
 * its own bytes, type and name, nothing made from the form.
 */
export const buildDocumentFileFormData = (documentId, file) => {
  const body = new FormData()
  body.append('id', String(documentId))
  body.append('file', file, file.name)
  return body
}

/** 2. Uploads the document's own file (one the user chose) - POST invoice/save-document-pdf/. */
export const saveDocumentFile = (documentId, file) => api.post(DOCUMENT_PDF_URL, buildDocumentFileFormData(documentId, file), MULTIPART)

/**
 * A document's PDF file name - its type and number, made safe for a file
 * name: "Invoice-INV-34-25-26.pdf". The download and the upload use the same.
 */
export const documentPdfFileName = (documentLabel, invoiceNo) => {
  const safe = (value) => text(value).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ')
  return `${[safe(documentLabel) || 'Document', safe(invoiceNo)].filter(Boolean).join('-')}.pdf`
}

/* ------------------------------------------------------------------ */
/* The bank's payment QR                                              */
/* ------------------------------------------------------------------ */

/**
 * The payment QR a bank account carries (bank_statement/bankDetails/'s
 * `payment_qr`), as the Payment QR field holds it - or null when it has none:
 *
 *   { url, name, fromBank: true }
 *
 * The backend sends the file as a link: a full URL is used as it is; a path
 * ("/media/bank_qr/x.png") is read against the API's own origin, where it
 * serves its files. Empty values ("", null, "null") are no QR. This is a
 * reference to the file the bank already has - it is shown, never uploaded
 * as if it were a new file.
 */
export const paymentQrOfBank = (bank) => {
  const url = fileUrlOf(bank?.payment_qr)
  if (!url) return null
  try {
    const fileName = /^data:/i.test(url) ? '' : decodeURIComponent(url.split('?')[0].split('/').pop() || '')
    return { url, name: fileName || 'Payment QR', fromBank: true }
  } catch {
    return null
  }
}

/* ------------------------------------------------------------------ */
/* Seller -> the company record, Buyer -> the ledger                  */
/* ------------------------------------------------------------------ */

/**
 * The Seller Details the company record keeps, as `form field -> company
 * field` (the names tally/user-companies-list/ and the Company Details form
 * use). The company's NAME is not among them: as on Company Details, a
 * company keeps its name - it is how Tally knows it.
 */
const SELLER_COMPANY_FIELDS = {
  phone: 'comp_phone',
  email: 'comp_email',
  address: 'comp_address',
  website: 'comp_website',
  state: 'comp_state',
  pincode: 'pincode',
  gstin: 'comp_gstin',
  pan: 'pan_no',
  udyam: 'udyam',
  category: 'category',
}

/** The Seller Details settings the company record keeps (the earlier invoice screen saved them there too). */
const SELLER_COMPANY_SETTINGS = {
  eWayBill: 'e_way_bill',
  eInvoice: 'e_invoice',
  voucherQr: 'is_voucher_qr',
  roundOff: 'round_off',
  rsp: 'rsp',
  lut: 'lut',
}

/**
 * PUT tally/user-companies-list/ - the company, with the Seller Details:
 *
 *   { company_id, comp_phone, comp_email, comp_address, comp_website,
 *     comp_state, pincode, comp_gstin, pan_no, udyam, category,
 *     e_way_bill, e_invoice, is_voucher_qr, round_off, rsp, lut }
 *
 * Every mapped field goes up, changed or not - an unchanged one carries the
 * value the company already has, so nothing is blanked. Returns null when
 * nothing differs from `baseline` (the values the company was last known to
 * hold), so an unchanged Seller step sends nothing.
 *
 *   baseline   { seller, settings } - as sellerFromCompany / settingsFromCompany read the record
 *   target     { company, registration } - the company and its selected GST
 *              registration. A company that came with a gstin_registration
 *              list takes the branch fields (comp_*, pincode, e_way_bill,
 *              e_invoice) inside it, for that registration
 *                { company_id, pan_no, ..., gstin_registration: [{ gstin_registration_id, comp_phone, ... }] }
 *              (splitCompanyUpdate); an old-shape company takes them flat, as above.
 */
export const buildCompanyUpdatePayload = (companyId, form, baseline, { company = null, registration = null } = {}) => {
  const changed =
    Object.keys(SELLER_COMPANY_FIELDS).some((field) => text(form.seller[field]) !== text(baseline.seller[field])) ||
    Object.keys(SELLER_COMPANY_SETTINGS).some((field) => Boolean(form.settings[field]) !== Boolean(baseline.settings[field]))
  if (!changed) return null

  const payload = { company_id: companyId }
  Object.entries(SELLER_COMPANY_FIELDS).forEach(([field, key]) => {
    const value = text(form.seller[field])
    payload[key] = ['gstin', 'pan', 'udyam'].includes(field) ? value.toUpperCase() : value
  })
  Object.entries(SELLER_COMPANY_SETTINGS).forEach(([field, key]) => {
    payload[key] = Boolean(form.settings[field])
  })
  return splitCompanyUpdate(payload, company, registration)
}

/** The company record's file fields the Seller step uploads - form field -> company field. */
const SELLER_COMPANY_FILES = { logo: 'logo', signature: 'signature' }

/**
 * The Seller Logo / Signature picked on this step - a File, never the one the
 * company already has ({ url }) nor one already saved (`baseline`) - as
 * { logo, signature } under the company's names; null when none is new.
 */
export const companyFilesOf = (seller, baseline) => {
  const files = {}
  Object.entries(SELLER_COMPANY_FILES).forEach(([field, key]) => {
    const value = seller?.[field]
    if (value instanceof Blob && value !== baseline?.[field]) files[key] = value
  })
  return Object.keys(files).length > 0 ? files : null
}

/**
 * PUT tally/user-companies-list/ as FORM DATA - { company_id, ...changed
 * Seller Details, logo?, signature? } - when a logo or signature goes up
 * (companyFilesOf); the same fields as buildCompanyUpdatePayload's otherwise.
 */
export const buildCompanyFilesUpdate = (companyId, payload, files) => {
  const fields = { ...(payload ?? { company_id: companyId }), ...files }
  // The backend reads gstin_registration from multipart as JSON text.
  if (Array.isArray(fields.gstin_registration)) fields.gstin_registration = JSON.stringify(fields.gstin_registration)
  return toFormData(fields)
}

/** Saves the Seller Details to the company (updateCompany - Services/Company/companyService). */
export const saveSellerCompany = (payload) => updateCompany(payload)

/** Saves the company's Auto Increment - PUT tally/user-companies-list/ { company_id, auto_increment }. */
export const saveAutoIncrement = (companyId, on) => updateCompany({ company_id: companyId, auto_increment: Boolean(on) })

/**
 * Every field a ledger record carries, as tally/create-ledger/ lists it (the
 * same set the Ledger Form edits). The buyer's update sends all of them, so
 * the fields the invoice does not show (group, bank, credit period, GST
 * rate...) go back exactly as the ledger has them.
 */
const LEDGER_RECORD_FIELDS = [
  'ledger_name',
  'ledger_gst_reg_type',
  'ledger_group_name',
  'ledger_sac',
  'ledger_address',
  'ledger_email',
  'ledger_phone',
  'ledger_website',
  'ledger_gstin',
  'ledger_state',
  'ledger_country',
  'ledger_city',
  'ledger_pincode',
  'gst_rate',
  'ledger_bank',
  'ledger_accno',
  'ledger_ifsc',
  'credit_period_days',
]

/** The Buyer Details a ledger keeps, as `form field -> ledger field`. The name is not one: the buyer IS that ledger. */
const BUYER_LEDGER_FIELDS = {
  address: 'ledger_address',
  phone: 'ledger_phone',
  email: 'ledger_email',
  website: 'ledger_website',
  gstin: 'ledger_gstin',
  country: 'ledger_country',
  state: 'ledger_state',
  pincode: 'ledger_pincode',
}

/**
 * PUT tally/create-ledger/ with the ledger's `ledger_obj_id` - the buyer's
 * ledger, updated with the Buyer Details:
 *
 *   { ledger_obj_id, company_id, ...every ledger field }   (+ created_by, erp,
 *   platform - added from the session by updateLedger)
 *
 * Starts from the ledger as listed, so nothing it holds is lost; the city is
 * kept unless the state changed (a city of the old state would be wrong).
 * Returns null when the buyer differs from `baseline` (buyerFromLedger of the
 * same ledger) in nothing, so an unchanged Buyer step sends nothing.
 */
export const buildBuyerLedgerPayload = (companyId, ledger, buyer, baseline) => {
  const changed = Object.keys(BUYER_LEDGER_FIELDS).some((field) => text(buyer[field]) !== text(baseline[field]))
  if (!changed || !ledger) return null

  const payload = { ledger_obj_id: getLedgerId(ledger), company_id: companyId }
  LEDGER_RECORD_FIELDS.forEach((key) => {
    payload[key] = key === 'credit_period_days' ? Number(ledger[key]) || 0 : text(ledger[key])
  })
  Object.entries(BUYER_LEDGER_FIELDS).forEach(([field, key]) => {
    payload[key] = field === 'gstin' ? text(buyer[field]).toUpperCase() : text(buyer[field])
  })
  if (text(buyer.state) !== text(baseline.state)) payload.ledger_city = ''
  return payload
}

/**
 * Saves the buyer's ledger - PUT tally/create-ledger/, the same update the
 * Ledger Details form makes (updateLedger, Services/Ledger/ledgerService): the
 * backend updates the ledger named by `ledger_obj_id` in place, never
 * creates one, and updateLedger adds the session's created_by, erp and
 * platform.
 */
export const saveBuyerLedger = (payload) => updateLedger(payload)

/* ------------------------------------------------------------------ */
/* Document numbering                                                 */
/* ------------------------------------------------------------------ */

const LAST_DOCUMENT_NUMBER_URL = 'invoice/last-document-number/'

/**
 * The document type as the numbering endpoint names it - an invoice is
 * "Sales Invoice" there; every other type by its own value.
 */
export const numberingDocumentType = (documentType) =>
  documentType === DOCUMENT_TYPES[0].value ? 'Sales Invoice' : documentType

/**
 * POST invoice/last-document-number/  { company_id, gstin_registration_id?, document_type }
 *   -> { document_no, document_no_f, document_no_s, document_no_t,
 *        auto_increment: "true", with_discount: "false", document_type }
 *   or { msg: "No document found", auto_increment: "true" }
 */
export const getLastDocumentNumber = (companyId, documentType) => {
  // With the selected GST registration: that GSTIN's own series (none: the company's, as before).
  const body = withGstRegistrationId({ company_id: companyId, document_type: numberingDocumentType(documentType) }, companyId)
  return sharedRequest(LAST_DOCUMENT_NUMBER_URL, body, () => api.post(LAST_DOCUMENT_NUMBER_URL, body))
}

/* ------------------------------------------------------------------ */
/* The buyer's earlier products                                       */
/* ------------------------------------------------------------------ */

const UNIQUE_PRODUCTS_URL = 'invoice/unique-products/'

/**
 * POST invoice/unique-products/  { ledger_id, document_type, company_id }
 *   -> [{ "Product Name", hsn_sac_code, sku_code, sku_details, product_type }]
 * The products this buyer has had on earlier documents of this type. A
 * `{ products_list: [...] }` wrapper (the earlier endpoint's shape) is read
 * too; rows without a name are dropped.
 */
export const getUniqueProducts = async ({ companyId, ledgerId, documentType }) => {
  const reply = await api.post(UNIQUE_PRODUCTS_URL, { ledger_id: ledgerId, document_type: documentType, company_id: companyId })
  const list = Array.isArray(reply) ? reply : Array.isArray(reply?.products_list) ? reply.products_list : Array.isArray(reply?.data) ? reply.data : []
  return list.filter((row) => row && text(row['Product Name'] ?? row.product_name ?? row.Products))
}

/* ------------------------------------------------------------------ */
/* The form, resolved for saving                                      */
/* ------------------------------------------------------------------ */

/**
 * Everything the payload needs, in one object, from the form and the lists
 * the screen already holds - so the builder above never looks anything up:
 *
 *   form, figures            the form and invoiceFigures(form)
 *   gstCharges               gstByRate(figures), each with its `rateText` and
 *                            the `ledger` it is posted to (resolveGstLedgers)
 *   company                  the active company's record
 *   dispatch, shipping       effectiveDispatch / effectiveShipping, each with
 *                            its `stateCode`
 *   invoiceNo                invoiceNumberOf(form.document)
 *   ledgersById, banks       the ledger and bank lists
 *   productsByKey            the products, for each line's name and SKU
 *   lineVariantOf(product, line)   the SKU a line chose
 *   partyLedgerId            the ledger saved as buyer_id - the buyer's on a
 *                            sale (the default), the supplier's on a purchase
 *   rules                    { goodsOnly, pricedLines, pricedOrderLines, invoiceRef,
 *                            challanType, deliveryDays } - from the
 *                            type's profile (buildBusinessDocumentPayload)
 *   chargeLedgerSac          each Other Charges row carries its own ledger's
 *                            SAC (`ledgerSac`, saved as ledger_sac) - Sales Invoice
 *   currency                 { currency, conversion_rate } of a party from another
 *                            country (documentCurrencyOf) - saved in
 *                            invoice_master_details; null for none
 *   foreign                  with `currency`: the same document in that currency -
 *                            { form, figures, gstCharges, baseCurrency } of the
 *                            party-currency copy (foreignCurrencyForm) - saved as
 *                            invoice_master_details.salling_currency_rate; null for none
 */
export const buildInvoiceSaveRequest = (args) => {
  const {
    form,
    figures,
    gstCharges,
    company,
    dispatch,
    shipping,
    invoiceNo,
    ledgersById,
    banks,
    productsByKey,
    lineVariantOf,
    partyLedgerId = form.buyer.ledgerId,
    rules,
    chargeLedgerSac = false,
    prefillFrom = {},
    currency = null,
    foreign = null,
  } = args
  const ledgerOf = (id) => (id ? ledgersById.get(String(id)) : null)
  const ledgerName = (id) => text(ledgerOf(id)?.ledger_name)
  const bank = banks.find((entry) => String(entry.id) === String(form.document.bankId)) ?? null

  return {
    documentType: form.documentType,
    invoiceNo,
    prefillFrom,
    currency,
    // Built the same way from the party-currency copy - its own figures, never these.
    foreign: currency && foreign ? { ...buildInvoiceSaveRequest({ ...args, ...foreign, currency: null, foreign: null }), baseCurrency: foreign.baseCurrency } : null,
    sellerId: company?.company_id ?? null,
    buyerId: getLedgerId(ledgerOf(partyLedgerId)) ?? (partyLedgerId || null),
    rules,
    bankId: bank?.id ?? null,
    dispatch,
    shipping,
    document: form.document,
    reverseCharge: form.settings.reverseCharge,
    interState: figures.tax.interState,
    figures,
    gstCharges,
    note: form.note,
    discount: { ledgerName: ledgerName(form.discount.ledgerId) },
    roundOff: { ledgerName: ledgerName(form.roundOff.ledgerId) },
    tcs: { ledgerName: ledgerName(form.tcs.ledgerId) },
    charges: form.charges.map((charge) => ({
      id: charge.id,
      ledgerName: ledgerName(charge.ledgerId),
      // The SAC of THIS charge's ledger - looked up by its own id, never another row's.
      ...(chargeLedgerSac ? { ledgerSac: getLedgerSac(ledgerOf(charge.ledgerId)) } : null),
      figures: figures.charges[charge.id],
    })),
    lines: form.lines.map((line) => {
      // A service line is the ledger chosen for it: its name, and no SKU.
      if (line.kind === 'service') {
        return { ...line, service: true, productName: ledgerName(line.ledgerId), figures: figures.lines[line.id] }
      }
      const product = productsByKey.get(line.productKey)
      const variant = lineVariantOf(product, line)
      return {
        ...line,
        productName: text(product?.name),
        skuCode: text(variant?.skuCode),
        skuDetails: variant ? Object.fromEntries(variant.skuDetails) : {},
        figures: figures.lines[line.id],
      }
    }),
  }
}
