/**
 * CSV exports of the dashboard lists.
 *
 *   POST  tally/download-csv/   { source, ...which data }
 *                            -> { msg: "CSV generated successfully", download_url: "..." }
 *
 * The backend builds the file and answers with a link to it. This file only
 * makes that request; fetching the file from `download_url` is done by the
 * project's one download utility, downloadFileFromUrl in Utils/fileDownload
 * (the same one the Profile page's Activity Log uses) - see
 * Components/Common/CsvDownloadButton, which puts the two together.
 *
 * What each page sends:
 *
 *   Bank Details      { source: 'bank_details',   company_name }   the selected company
 *   Ledger Details    { source: 'ledger_details', company_name }   the selected company
 *   Company Details   { source: 'companydata',    email }          the signed-in user
 *   Product           { source: 'product_details', company_name }  the selected company
 *                     (the simple Product page - no Inventory Management)
 *
 * The three exports of a company's own rows also carry its selected GST
 * registration, added here (`gstin_registration_id`: that GSTIN's rows and the
 * company-level ones; '' for All: every row). `companydata` never does.
 */

import { withGstRegistrationIdByName } from '@/Services/Company/activeGstRegistrationId'
import { api } from '@/Services/Global/apiService'

const DOWNLOAD_CSV_URL = 'tally/download-csv/'

/** The `source` names the backend knows each export by. */
export const CSV_SOURCES = {
  BANK: 'bank_details',
  LEDGER: 'ledger_details',
  COMPANY: 'companydata',
  PRODUCT: 'product_details',
}

/** The exports filtered by GST registration. */
const GST_SOURCES = [CSV_SOURCES.BANK, CSV_SOURCES.LEDGER, CSV_SOURCES.PRODUCT]

/**
 * Asks the backend to generate a CSV. Resolves with its reply - read
 * `download_url` from it. A failure arrives as an Error carrying the
 * backend's own message (see authService).
 */
export const generateCsv = (payload) =>
  api.post(
    DOWNLOAD_CSV_URL,
    GST_SOURCES.includes(payload?.source) ? withGstRegistrationIdByName(payload, payload.company_name) : payload,
  )

/* ------------------------------------------------------------------ */
/* The blank import formats - Ledger and Product CSV Upload cards      */
/* ------------------------------------------------------------------ */

const IMPORT_FORMAT_URL = 'tally/ledger-product-format/'

/** What the Ledger and Product upload cards accept - the format comes down as .xlsx, a CSV still works. */
export const IMPORT_FILE_ACCEPT = '.csv,.xlsx'

/** The `source` names the format endpoint knows. */
export const FORMAT_SOURCES = {
  LEDGER: 'ledger',
  PRODUCT: 'product',
}

/**
 *   POST tally/ledger-product-format/   { company_id, source, user_erp_type }
 *                                    -> { file_url: ".../LedgerFormat.xlsx" }
 *
 * The backend builds the workbook for this company (its Group column is a
 * dropdown of the company's groups - which for ledgers depend on the ERP),
 * so it is asked each time rather than shipped with the app. `erpType` is
 * 'tally' or 'intelligere', from the profile in the store. Saving the file
 * from `file_url` is CsvDownloadButton's job, as for the list exports.
 */
export const getImportFormat = ({ companyId, source, erpType }) =>
  api.post(IMPORT_FORMAT_URL, { company_id: companyId, source, user_erp_type: erpType })
