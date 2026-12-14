/**
 * SHARING A DOCUMENT WITH THE BUYER'S OWN COMPANY - and receiving one:
 *
 *   GET  tally/AllCompanyList/   every company on Intelligere -> [{ id, comp_name, is_paid,
 *        gstin_registration: [{ gstin_registration_id, comp_gstin, comp_branch_name, comp_phone, comp_email }] }]
 *        (`id` is the company's id - the one tally/user-companies-list/ calls company_id; each
 *        GSTIN is one of its GST registrations, [] when it has none. An older backend sent one
 *        top-level comp_gstin instead - read as one registration without an id.)
 *   POST invoice/xy-invoice/     { document_id, document_no, company_id, buyer_company_id,
 *                                  buyer_gstin, document_type }  -> { msg }   share one
 *   POST invoice/xy-invoice/     { company_id }  -> [{ id, document_id, seller_data_id,
 *                                  buyer_data_id, document_date, document_no, document_type,
 *                                  doc_pdf }]   the documents shared WITH this company
 *   PUT  invoice/xy-invoice/     { company_id, document_no, accepted, document_id }
 *                                  -> { msg, id, document_id, accepted }   accept / decline one
 *
 * Of the company list only id, comp_name and each GST registration (its id,
 * GSTIN, branch name, phone and email) are kept: nothing else of another
 * company is held here.
 */

import { api } from '@/Services/Global/apiService'
import { refuseForAllGst, withGstRegistrationId } from '@/Services/Company/activeGstRegistrationId'
import { SELECT_GST_FOR_INVOICE } from '@/Services/Company/gstRegistrationService'
import { text } from '@/Services/Global/apiHelpers'

const ALL_COMPANIES_URL = 'tally/AllCompanyList/'
const SHARED_INVOICE_URL = 'invoice/xy-invoice/'

/** How long one answer of the company list is reused - it changes rarely, and is asked after every save. */
const COMPANY_LIST_FRESH_MS = 5 * 60 * 1000

const nameKey = (value) => text(value).replace(/\s+/g, ' ').toLowerCase()
const listOf = (reply) => (Array.isArray(reply) ? reply : Array.isArray(reply?.data) ? reply.data : Array.isArray(reply?.results) ? reply.results : [])

let companies = null

/**
 * A company's GST registrations from the list: every entry of `gstin_registration`
 * (none for []), or - from an older backend without that array - its top-level
 * comp_gstin as one registration with no id. The GSTIN upper-cased, as matched.
 */
const registrationsOf = (row) => {
  const entries = Array.isArray(row.gstin_registration) ? row.gstin_registration : text(row.comp_gstin) ? [row] : []
  return entries
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => ({
      gstinRegistrationId: entry.gstin_registration_id ?? null,
      gstin: text(entry.comp_gstin).toUpperCase(),
      branchName: text(entry.comp_branch_name),
      phone: text(entry.comp_phone),
      email: text(entry.comp_email),
    }))
}

/** Every company on Intelligere - { id, name, registrations } only; one answer reused for a while, a failure asked again next time. */
export const getAllCompanies = () => {
  if (companies && Date.now() - companies.at < COMPANY_LIST_FRESH_MS) return companies.request
  const request = api.get(ALL_COMPANIES_URL).then((reply) =>
    listOf(reply)
      .filter((row) => row && row.id !== undefined && row.id !== null && text(row.comp_name))
      .map((row) => ({ id: row.id, name: text(row.comp_name), registrations: registrationsOf(row) })),
  )
  companies = { at: Date.now(), request }
  request.catch(() => {
    if (companies?.request === request) companies = null
  })
  return request
}

/** The company's registration with this GSTIN (already upper-cased) - every one of them looked at, never only the first. */
const registrationWithGstin = (company, gstin) =>
  (gstin && company.registrations.find((registration) => registration.gstin && registration.gstin === gstin)) || null

/**
 * The company a buyer is, by its name - case and spacing aside - never the
 * company sharing it. When two have that name, the one with the buyer's GSTIN
 * among ANY of its GST registrations; still two, none (it cannot be told which).
 *   -> { id, name, registrations, registration } | null
 * `id` stays the company's own id; `registration` is the one whose GSTIN is the
 * buyer's ({ gstinRegistrationId, gstin, branchName, phone, email }), null when
 * none is.
 */
export const findBuyerCompany = (list, { buyerName, buyerGstin, ownCompanyId }) => {
  const wanted = nameKey(buyerName)
  if (!wanted) return null
  const gstin = text(buyerGstin).toUpperCase()
  const withRegistration = (company) => (company ? { ...company, registration: registrationWithGstin(company, gstin) } : null)
  const matches = list.filter((company) => nameKey(company.name) === wanted && String(company.id) !== String(ownCompanyId))
  if (matches.length <= 1) return withRegistration(matches[0] ?? null)
  const byGstin = matches.filter((company) => registrationWithGstin(company, gstin))
  return byGstin.length === 1 ? withRegistration(byGstin[0]) : null
}

// Sending: gstin_registration_id is the SELLER's (companyId - the company sharing it). The buyer's
// GSTIN goes as buyer_gstin alone; the backend finds the buyer's registration from it.
export const buildShareInvoiceBody = ({ documentId, documentNo, companyId, buyerCompanyId, buyerGstin, documentType }) =>
  withGstRegistrationId(
    {
      document_id: documentId,
      document_no: text(documentNo),
      company_id: companyId,
      buyer_company_id: buyerCompanyId,
      buyer_gstin: text(buyerGstin).toUpperCase(),
      document_type: text(documentType),
    },
    companyId,
  )

/** Shares a saved document with the buyer's company. */
export const shareInvoice = (offer) => api.post(SHARED_INVOICE_URL, buildShareInvoiceBody(offer))

const sharedListRequests = new Map()

/**
 * The documents other companies have shared with this one. A request still on
 * its way for the company is shared, not sent again (React's Strict Mode runs
 * an effect twice).
 */
export const getSharedInvoices = (companyId) => {
  // Receiving: gstin_registration_id is the BUYER's - this company's own selected one.
  const body = withGstRegistrationId({ company_id: companyId }, companyId)
  const key = `${companyId}|${body.gstin_registration_id ?? ''}`
  if (!sharedListRequests.has(key)) {
    const request = api
      .post(SHARED_INVOICE_URL, body)
      .then(listOf)
      .finally(() => sharedListRequests.delete(key))
    sharedListRequests.set(key, request)
  }
  return sharedListRequests.get(key)
}

// Accept / decline: gstin_registration_id is the BUYER's - this company's own selected one.
export const buildSharedInvoiceResponse = ({ companyId, documentNo, documentId, accepted }) =>
  withGstRegistrationId(
    {
      company_id: companyId,
      document_no: text(documentNo),
      accepted: Boolean(accepted),
      document_id: documentId,
    },
    companyId,
  )

/** Accepts (a Purchase Invoice voucher is made of it) or declines a shared document. */
export const respondToSharedInvoice = (answer) => {
  const body = buildSharedInvoiceResponse(answer)
  // Accepting makes a Purchase Invoice: not with All picked in the header (see SELECT_GST_FOR_INVOICE).
  return (
    (body.accepted ? refuseForAllGst(body.gstin_registration_id, SELECT_GST_FOR_INVOICE) : null) ?? api.put(SHARED_INVOICE_URL, body)
  )
}
