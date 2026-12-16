/**
 * A SALES ORDER'S STOCK, BOOKED - once the order is saved:
 *
 *   POST inventory/inventory_booking/   { company_name, document_id, products: [{ "Product Name",
 *        sku_code, quantity, warehouse: [{ id, book_qty }] }] }   (Modules/SalesInvoice/inventoryBooking)
 *        -> { msg: "Sales order booked successfully" }
 *
 * + gstin_registration_id at the root - the registration the order was saved
 * under (`registrationId`; not given, the company's selected one now): the
 * order, products and warehouses must be its own or company level.
 */

import { gstRegistrationIdForCompanyName, withGstRegistrationIdByNameOf } from '@/Services/Company/activeGstRegistrationId'
import { api } from '@/Services/Global/apiService'

const INVENTORY_BOOKING_URL = 'inventory/inventory_booking/'

/** Books the stock - a reply saying it failed (success: false) is thrown. */
export const bookInventory = (body, registrationId) =>
  api.post(INVENTORY_BOOKING_URL, withGstRegistrationIdByNameOf(body, body?.company_name, registrationId)).then((reply) => {
    if (reply && typeof reply === 'object' && reply.success === false) throw new Error(reply.msg || 'The stock could not be booked.')
    return reply
  })

/*
 * A CHALLAN'S STOCK, TAKEN OUT - before a Challan with no Prefill From is saved
 * (Modules/SalesInvoice/challanStock):
 *
 *   POST inventory/SKUWarehouseSummaryAPI/   [{ company_name, product_name, hsn_code,
 *        quantity | order_qty, sku_code }]
 *        -> [[{ Products, order_qty, sku_code, sku_details, manage_qty, warehouse: [{ id,
 *              warehouse_name, Qty, total_booked_qty, so_booked_qty: [{ document_no, qty,
 *              buyer_name, document_date }] }] }]]   - or { msg } when there is nothing to take
 *
 * What is taken out - { company_name, product: [{ document_id, warehouse: [{ id, remove_qty,
 * so_booked_qty?: [{ so_no, qty, remove_qty }] }] }] } - is not PUT here: it goes with the
 * Challan itself, as invoice/business-documents/'s `skuWarehouseSummary`.
 *
 * The body is a LIST: gstin_registration_id goes in EVERY row, the same id in
 * all of them (the backend refuses rows that differ) - '' for All, none in any
 * row when the company has no registration. Never at the list's root.
 */
const STOCK_SUMMARY_URL = 'inventory/SKUWarehouseSummaryAPI/'

export const getStockSummary = (body, registrationId) => {
  if (!Array.isArray(body) || body.length === 0) return api.post(STOCK_SUMMARY_URL, body)
  const id = registrationId === undefined ? gstRegistrationIdForCompanyName(body[0]?.company_name) : registrationId
  return api.post(STOCK_SUMMARY_URL, body.map((row) => withGstRegistrationIdByNameOf(row, row?.company_name, id)))
}
