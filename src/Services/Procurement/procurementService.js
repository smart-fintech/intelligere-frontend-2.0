/**
 * A SALES ORDER'S PURCHASING - what its products still need, and the request
 * for quotation sent to vendors (Modules/SalesInvoice/procurement):
 *
 *   POST inventory/order_requirement/   { company_name, document_no, product: [{ "Product Name",
 *        sku_code, requirement_qty, warehouse_id }] }      (sku_code "" for a product without SKU)
 *        -> { "<key>": { product_id, "Product Name", sku_code, sku_details, Category,
 *              warehouse: [{ warehouse_id }], required_qty, order_qty, order_qty_wo_min_qty,
 *              rate, min_qty, available_qty, vendors: [{ id, name, email, contact, address }],
 *              "GST Rate", "HSN Code", "Per Unit",
 *              "Semi-Finished": { "<key>": { ..., "Raw Material": {...} } },
 *              "Raw Material": { "<key>": {...} } } }
 *   POST inventory/so_order_requirement/  { company_name, document_no }
 *        -> the saved Sales Order's requirement, in the same shape as order_requirement/'s answer
 *           ({} when none) - what History's Request for Quotation starts from
 *   POST inventory/request_quotation/   { company_name, document_no, buyer_company_id,
 *        vendors: [{ vendor_id_seller, products: [{ product_id, quantity, warehouse_id }] }] }
 *        -> { msg: "successfully saved" }
 *
 * and what came of those requests (Inventory Details > Compare Quotation):
 *
 *   POST inventory/AllRequestSO/        { company_name }
 *        -> [{ document_no, "<vendor email>": { vendor_id_seller, buyer_company_id, requested_at,
 *              document_no, document_date, products: [{ product_id, quantity, warehouse_id,
 *              "Product Name", sku_code, sku_details, "HSN Code", "Per Unit", "GST Rate" }],
 *              seller: { id, name, email, gst_no, address, contact }, buyer: {...},
 *              response?: { master_details, other_details, product: [...] } }, ... }]
 *        one entry per Sales Order, one key per vendor asked - its email, never a fixed name;
 *        `response` is the vendor's quotation, once there is one (quotationRequests)
 *   POST inventory/updated_quotation/   multipart: file (the vendor's filled-in .docx), company_name
 *        -> { msg: "file upload success" }; refused -> { msg: "reference_no missing in master_details" }
 *   PUT  inventory/updated_quotation/   { document_no, vendor_email, company_name, source: "form",
 *        response: { master_details, other_details, product } }   the Quote Form / Edit Quotation
 *   POST inventory/compare_quotation/   { document_no, company_name }
 *        -> { "<vendor email>": { product: [{ ...the quoted line, past_quotation: [...] }],
 *              master_details: { quotation_date, quotation_no, delivery_time, vendor_name },
 *              vendor_details: { id, name, ..., rating } } }
 *
 * Every one of them also sends gstin_registration_id at the root (in the
 * .docx upload, a form field): the Sales Order is that GST registration's, or
 * the company-level one of that number - never another GSTIN's; '' (All) the
 * company-wide flow; left out when the company has none. `registrationId`:
 * the id a workflow took once at its start, so every step of it names the same
 * one (useProcurement's order, Compare Quotation's rows); not given, the
 * company's selected one now. Vendors are not per GSTIN.
 */

import { QUERY } from '@/Constants/queryKeys'
import { invalidateQueries } from '@/Library/queryCache'
import { gstRegistrationIdForCompanyName, withGstRegistrationIdByNameOf } from '@/Services/Company/activeGstRegistrationId'
import { api } from '@/Services/Global/apiService'

const ORDER_REQUIREMENT_URL = 'inventory/order_requirement/'
const SO_ORDER_REQUIREMENT_URL = 'inventory/so_order_requirement/'
const REQUEST_QUOTATION_URL = 'inventory/request_quotation/'
const QUOTATION_REQUESTS_URL = 'inventory/AllRequestSO/'
const UPLOAD_QUOTATION_URL = 'inventory/updated_quotation/'

/** A reply that says it failed (success: false) is thrown, as a refusal is. */
const refused = (fallback) => (reply) => {
  if (reply && typeof reply === 'object' && reply.success === false) throw new Error(reply.msg || fallback)
  return reply
}

/** What each of the order's products needs - its BOM, level by level, with the quantities to buy. */
export const getOrderRequirement = (body, registrationId) =>
  api
    .post(ORDER_REQUIREMENT_URL, withGstRegistrationIdByNameOf(body, body?.company_name, registrationId))
    .then(refused('The requirements could not be calculated.'))

/** A saved Sales Order's requirement, as the server keeps it - asked when History's Request for Quotation is pressed. */
export const getSalesOrderRequirement = ({ companyName, documentNo, registrationId }) =>
  api
    .post(
      SO_ORDER_REQUIREMENT_URL,
      withGstRegistrationIdByNameOf(
        { company_name: String(companyName ?? '').trim(), document_no: String(documentNo ?? '').trim() },
        companyName,
        registrationId,
      ),
    )
    .then(refused('The requirements could not be loaded.'))

/** Sends a request for quotation - the vendors it names, each with its products. */
export const requestQuotation = (body, registrationId) =>
  api
    .post(REQUEST_QUOTATION_URL, withGstRegistrationIdByNameOf(body, body?.company_name, registrationId))
    .then(refused('The request for quotation could not be sent.'))

/**
 * The History read again: at once where it is on screen, on next use elsewhere.
 * Every list is marked - it is kept per company AND GST registration, and a
 * quotation of one registration's order also shows in the company's All list.
 */
const markQuotationsChanged = () => invalidateQueries(QUERY.QUOTATION_REQUESTS, { refetchActive: true })

/** The company's requests for quotation, by Sales Order - read through useQuotationRequests, which keeps the answer. */
export const getQuotationRequests = (companyName, registrationId = gstRegistrationIdForCompanyName(companyName)) =>
  api.post(QUOTATION_REQUESTS_URL, withGstRegistrationIdByNameOf({ company_name: companyName }, companyName, registrationId))

/**
 * Sends a vendor's filled-in quotation. Accepted, the company's requests are
 * read again - at once where they are on screen, on next use elsewhere - so
 * History shows it; refused, nothing is read again.
 */
export const uploadQuotation = async (companyName, file, registrationId = gstRegistrationIdForCompanyName(companyName)) => {
  const body = new FormData()
  body.append('file', file)
  body.append('company_name', companyName)
  // The Reference No. written in the file is looked up in this GST registration's Sales Orders.
  if (registrationId !== null) body.append('gstin_registration_id', String(registrationId))

  // Multipart named for this one call: the instance's JSON default would turn the FormData into JSON.
  const reply = await api.post(UPLOAD_QUOTATION_URL, body, { headers: { 'Content-Type': 'multipart/form-data' } })
  markQuotationsChanged()
  return reply
}

/** Saves a vendor's quotation typed in (Quote Form / Edit Quotation) - `body` is buildQuotationBody's. Saved, the History is read again. */
export const saveQuotationForm = async (body, registrationId) => {
  const reply = await api.put(UPLOAD_QUOTATION_URL, withGstRegistrationIdByNameOf(body, body?.company_name, registrationId))
  markQuotationsChanged()
  return reply
}

/** The order's quotations side by side, each line with its past quotations - asked each time Compare Quotations is pressed. */
export const compareQuotations = ({ companyName, documentNo, registrationId }) =>
  api.post('inventory/compare_quotation/', withGstRegistrationIdByNameOf({ document_no: documentNo, company_name: companyName }, companyName, registrationId))
