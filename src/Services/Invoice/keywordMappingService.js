/**
 * The Voucher's keyword mappings - a keyword on a voucher and the company's
 * product or ledger it stands for, kept per side (Sales Invoice / Purchase
 * Invoice). Read and save are POST, delete is DELETE with the save's body:
 *
 *   POST invoice/keyword-mapping/   { company_id, document_type }
 *        -> { product: [{ "notebook": "Book" }, ...], ledger: [{ "ac service": "service charges" }] }
 *   POST invoice/keyword-mapping/   { company_id, document_type, product | ledger: { keyword: name } }
 *        -> { msg: "Mapping data saved successfully" }      (saveKeywordMapping)
 *   DELETE invoice/keyword-mapping/ the same body                                   (deleteKeywordMapping)
 *        -> { msg: "Mapping data deleted successfully" }
 *
 * (Create Document's GST ledger mappings stay on invoice/document-mapping/ -
 * documentMappingService.)
 */

import { sharedRequest } from '@/Services/Global/apiHelpers'
import { api } from '@/Services/Global/apiService'
import { gstRegistrationIdFor, withGstRegistrationId } from '@/Services/Company/activeGstRegistrationId'

const KEYWORD_MAPPING_URL = 'invoice/keyword-mapping/'

/** The two kinds of mapping - each its own key in the answer and in a save or delete body. */
export const KEYWORD_KIND = Object.freeze({ PRODUCT: 'product', LEDGER: 'ledger' })
const KINDS = Object.values(KEYWORD_KIND)

const plainObject = (value) => value && typeof value === 'object' && !Array.isArray(value)
const named = (value) => (typeof value === 'string' || typeof value === 'number') && String(value).trim() !== ''

/**
 * One kind of the answer as { keyword: name } - a list of one-pair objects as
 * the endpoint sends it ([{ "notebook": "Book" }, { "pencil": "pen" }]), or one
 * object of pairs; anything missing or not a name is none.
 */
const pairsOf = (value) => {
  const entries = Array.isArray(value) ? value.filter(plainObject).flatMap((entry) => Object.entries(entry)) : plainObject(value) ? Object.entries(value) : []
  return Object.fromEntries(entries.filter(([key, name]) => String(key).trim() !== '' && named(name)).map(([key, name]) => [key, String(name)]))
}

/** The read's answer as { product: { keyword: name }, ledger: { keyword: name } } - {} each when there are none. */
export const readKeywordMappings = (reply) => Object.fromEntries(KINDS.map((kind) => [kind, pairsOf(plainObject(reply) ? reply[kind] : null)]))

/** POST { company_id, document_type } - the side's mappings (one request shared while it is on its way). */
export const getKeywordMappings = async (companyId, documentType, registrationId = gstRegistrationIdFor(companyId)) => {
  // Each GST registration has its own keyword mappings (none: the company-level row).
  const body = withGstRegistrationId({ company_id: companyId, gstin_registration_id: registrationId, document_type: documentType }, companyId)
  const reply = await sharedRequest(KEYWORD_MAPPING_URL, body, () => api.post(KEYWORD_MAPPING_URL, body))
  return readKeywordMappings(reply)
}

/** The body naming one mapping under its kind: { company_id, document_type, product: { notebook: "Book" } }. */
export const buildKeywordMappingPayload = (companyId, documentType, kind, key, value) => {
  if (!KINDS.includes(kind)) throw new Error('Choose Product or Ledger for the mapping.')
  return withGstRegistrationId({ company_id: companyId, document_type: documentType, [kind]: { [key]: value } }, companyId)
}

/** Saves one mapping. */
export const saveKeywordMapping = (companyId, documentType, kind, key, value) =>
  api.post(KEYWORD_MAPPING_URL, buildKeywordMappingPayload(companyId, documentType, kind, key, value))

/** Deletes one mapping - DELETE with the same body as the save. */
export const deleteKeywordMapping = (companyId, documentType, kind, key, value) =>
  api.delete(KEYWORD_MAPPING_URL, { data: buildKeywordMappingPayload(companyId, documentType, kind, key, value) })
