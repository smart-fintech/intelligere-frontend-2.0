/**
 * HISTORY - a company's saved documents (Sales Invoice and Purchase Invoice):
 *
 *   POST   invoice/business-document-history/   saved documents, by type and financial year
 *   POST   inventory/sales_order_history/       inventory-managed Sales Orders (the Inventory Sales Order view)
 *   POST   inventory/progress_report/           { company_name, document_no } -> a booked Sales Order's processes
 *   PUT    inventory/progress_report/           the processes saved (Book / Show Process)
 *   POST   invoice/regenerate_voucher/          a document's voucher, made again
 *   POST   invoice/export-documents-excel/      the documents, as Excel
 *   GET    invoice/document-excel-upload/       the Excel upload format -> { file_url }
 *   POST   invoice/document-excel-upload/       documents from a filled format (multipart:
 *                                                file, company_id, gstin_registration_id, document_type)
 *                                                -> { msg: "2 documents saved" }; 400 { msg, errors: [...] }
 *   DELETE invoice/document-delete/             remove one
 *   POST   invoice/document-approvals/          the Outbound Purchase Orders over a role's limit
 *   PUT    invoice/document-approvals/          accept or deny one -> { msg }
 */

import { MULTIPART, sharedRequest, text } from '@/Services/Global/apiHelpers'
import { api } from '@/Services/Global/apiService'
import { gstRegistrationIdFor, gstRegistrationIdForCompanyName, withActiveGstRegistrationId, withGstRegistrationId, withGstRegistrationIdByNameOf } from '@/Services/Company/activeGstRegistrationId'
import { numberingDocumentType } from '@/Services/Invoice/salesInvoiceService'
import { changesProducts } from '@/Services/Product/productCache'

const DOCUMENT_HISTORY_URL = 'invoice/business-document-history/'
const DOCUMENT_DELETE_URL = 'invoice/document-delete/'
const REGENERATE_VOUCHER_URL = 'invoice/regenerate_voucher/'
const EXPORT_DOCUMENTS_URL = 'invoice/export-documents-excel/'
const DOCUMENT_EXCEL_UPLOAD_URL = 'invoice/document-excel-upload/'
const DOCUMENT_APPROVALS_URL = 'invoice/document-approvals/'

/** A saved document's type as the backend names it now - one saved as "Invoice" (the earlier name) is a "Sales Invoice". */
export const documentTypeOfRecord = (documentType) => {
  const name = text(documentType)
  return name.toLowerCase() === 'invoice' ? 'Sales Invoice' : numberingDocumentType(name)
}

/** The document types History can regenerate a voucher for. */
export const REGENERATE_VOUCHER_TYPES = Object.freeze(['Sales Invoice', 'Credit Note', 'Debit Note', 'Purchase Invoice'])

/**
 * POST invoice/regenerate_voucher/  { company_id, document_id, document_type }
 *   -> { msg: "Voucher regenerated successfully." }
 * The document by its own document_id, its type as the history names it.
 */
export const buildRegenerateVoucherBody = ({ companyId, documentId, documentType }) => ({
  company_id: companyId,
  document_id: documentId,
  document_type: documentTypeOfRecord(documentType),
})

export const regenerateVoucher = (record) => api.post(REGENERATE_VOUCHER_URL, buildRegenerateVoucherBody(record))

/**
 * POST invoice/export-documents-excel/ - the history's documents, as the
 * filters applied choose them (buildDocumentExportBody, historyHelpers), plus
 * the company's selected gstin_registration_id ('' for All): that branch's
 * documents + the company-level ones. The file, its columns too, is the backend's.
 *   -> { msg: "Excel exported successfully", file_name: "https://.../Invoice_x.xlsx" }
 */
export const exportDocumentsExcel = (body) => api.post(EXPORT_DOCUMENTS_URL, withGstRegistrationId(body, body.company_id))

/**
 * The document types offered for invoice/document-excel-upload/ - the app's own type values
 * (Constants/salesInvoice, Constants/purchaseInvoice). Each History's modal shows those of ITS
 * types the company may make: Sales - Sales Invoice, Challan, Sales Order, Quotation;
 * Purchase - Purchase Invoice, Inbound Challan, Outbound Purchase Order. (The backend copy of
 * 2026-12-23 takes only Sales Invoice, Purchase Invoice, Sales Order and Quotation of these -
 * the others come back as its 400 msg, shown in the modal.)
 */
export const EXCEL_UPLOAD_DOCUMENT_TYPES = Object.freeze(
  new Set(['Sales Invoice', 'Challan', 'Sales Order', 'Quotation','Purchase Order', 'Credit Note','Debit Note','Proforma',  'Purchase Invoice', 'Inbound Challan', 'Outbound Purchase Order']),
)

/** The Excel upload format: { file_url } - the link the format is downloaded from. */
export const getDocumentExcelFormat = () => api.get(DOCUMENT_EXCEL_UPLOAD_URL)

/**
 * A filled format, uploaded: its documents saved as `documentType` for the company, under its
 * selected GST registration (gstin_registration_id - All's '' as it is; left out when it has none).
 */
export const uploadDocumentExcel = ({ companyId, documentType, file }) => {
  const body = new FormData()
  body.append('file', file, file.name)
  body.append('company_id', String(companyId))
  const registrationId = gstRegistrationIdFor(companyId)
  if (registrationId !== null) body.append('gstin_registration_id', String(registrationId))
  body.append('document_type', documentType)
  return api.post(DOCUMENT_EXCEL_UPLOAD_URL, body, MULTIPART)
}

/**
 * POST invoice/business-document-history/  { company_id, gstin_registration_id?, date: "2025-2026", document_type }
 * -> the company's saved documents of that type and financial year. The
 * document type is named as the numbering endpoint names it (an invoice is
 * "Sales Invoice"). A bare array is read, or one under `data` / `results`.
 */
export const getDocumentHistory = async ({ companyId, financialYear, documentType }) => {
  // The selected GST registration: its documents + the company-level ones.
  const body = withGstRegistrationId({ company_id: companyId, date: financialYear, document_type: numberingDocumentType(documentType) }, companyId)
  const reply = await sharedRequest(DOCUMENT_HISTORY_URL, body, () => api.post(DOCUMENT_HISTORY_URL, body))
  const list = Array.isArray(reply) ? reply : Array.isArray(reply?.data) ? reply.data : Array.isArray(reply?.results) ? reply.results : []
  return list.filter((row) => row && typeof row === 'object')
}

/**
 * POST invoice/document-approvals/  { company_id, gstin_registration_id?, status: "all" }
 *   -> { to_approve, approvals: [{ approval_id, status, can_act, document, ... }] }
 * Read as { toApprove, approvals } - each approval as sent (read by
 * History/useDocumentApprovals). Never a shared request: a read after an
 * accept must not be given the answer of one that set off before it.
 */
export const getDocumentApprovals = async (companyId) => {
  const reply = await api.post(DOCUMENT_APPROVALS_URL, withGstRegistrationId({ company_id: companyId, status: 'all' }, companyId))
  return {
    toApprove: Number(reply?.to_approve) || 0,
    approvals: Array.isArray(reply?.approvals) ? reply.approvals.filter((row) => row && typeof row === 'object') : [],
  }
}

/** PUT invoice/document-approvals/  { approval_id, action: "accept" | "deny", reason } -> { msg } */
export const decideDocumentApproval = ({ approvalId, action, reason = '' }) =>
  api.put(DOCUMENT_APPROVALS_URL, { approval_id: approvalId, action, reason })

const INVENTORY_SALES_ORDER_HISTORY_URL = 'inventory/sales_order_history/'

/**
 * POST inventory/sales_order_history/  { company_name, gstin_registration_id }
 * -> the company's inventory-managed Sales Orders: [{ booked_status, so_no,
 * so_date, so_pdf, buyer_name, process, total_process_done, booked_inventory,
 * OPO, IC }] (History/inventorySalesOrders reads them). A bare array is
 * read, or one record on its own.
 *
 * gstin_registration_id at the root: the selected registration's id - that
 * GSTIN's orders, their OPO / IC lists already cut to it + the company-level
 * documents by the backend - or '' for All and for a company with no
 * registration (the whole company, as before). `registrationId` is the one
 * the list is shown for (useInventorySalesOrders); not given, the selected one now.
 */
export const getInventorySalesOrderHistory = async (companyName, registrationId = gstRegistrationIdForCompanyName(companyName)) => {
  const body = { company_name: companyName, gstin_registration_id: registrationId ?? '' }
  const reply = await sharedRequest(INVENTORY_SALES_ORDER_HISTORY_URL, body, () => api.post(INVENTORY_SALES_ORDER_HISTORY_URL, body))
  const list = Array.isArray(reply) ? reply : reply && typeof reply === 'object' && 'so_no' in reply ? [reply] : []
  return list.filter((row) => row && typeof row === 'object')
}

const PROGRESS_REPORT_URL = 'inventory/progress_report/'

/**
 * POST inventory/progress_report/  { company_name, document_no }  - a booked Sales
 * Order's processes: [{ pid, name, sku_code, sku_details, product_details,
 * warehouse, colour_code, percentage, total, totalDone, ... }] (read by
 * History/soProcess - readProcessItems). The reply as it came.
 *
 * Both calls also send gstin_registration_id at the root - the SAME one for the
 * read and the save of an order (`registrationId`, taken once as its process
 * dialog opens - SalesOrderProcessModal); not given, the selected one now.
 */
export const getProgressReport = ({ companyName, soNo, registrationId }) => {
  const body = withGstRegistrationIdByNameOf({ company_name: companyName, document_no : soNo }, companyName, registrationId)
  return sharedRequest(PROGRESS_REPORT_URL, body, () => api.post(PROGRESS_REPORT_URL, body))
}

/**
 * PUT inventory/progress_report/  { company_name, document_no, total_process_done,
 * process: [...], inventory_add }  (buildProgressBody) -> { inventory_add: [...]? }
 * - the products whose stock is still to be added, when there are any:
 * [{ name, sku_code, warehouse_id, add_qty, category }].
 */
export const saveProgressReport = (body, registrationId) =>
  api.put(PROGRESS_REPORT_URL, withGstRegistrationIdByNameOf(body, body?.company_name, registrationId))

/**
 * DELETE invoice/document-delete/  { id, x_deleted: "true", y_deleted: "false" }
 * -> { msg }. `id` is the document's document_id; the flags go as the text
 * the backend takes them as. The body goes as the DELETE's `data`, as every
 * DELETE here sends one. A refusal (a document referenced elsewhere, say)
 * arrives as an error carrying the backend's own message (see authService).
 */
export const deleteBusinessDocument = (documentId, companyId) => {
  const data = { id: documentId, x_deleted: 'true', y_deleted: 'false' }
  // The company's selected GST registration (the active company's when none is named).
  const body = companyId ? withGstRegistrationId(data, companyId) : withActiveGstRegistrationId(data)
  return changesProducts(api.delete(DOCUMENT_DELETE_URL, { data: body }))
}
