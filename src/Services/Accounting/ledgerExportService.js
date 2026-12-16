/**
 * LEDGER EXPORT - every URL of the module, and its message to Tally.
 *
 * For a Tally user:
 *
 *   POST    tally/ledger_export/       { company_name }  -> "27-10-2026 11:42:05"  when it last came from Tally
 *   POST    tally/party_wise_ledger/   { company_id, ledger_name: ["<one or more>"], from_date, to_date }
 *             -> { "<group>": { "<ledger>": { "1": { Date, "Invoice No.", Particulars, type, amount, balance } } } }
 *
 * Dates there are DD-MMM-YYYY (toLedgerDate).
 *
 * For a user on another ERP:
 *
 *   POST    tally/ERP_ledger_export/   { financial_year: "2026-2027", company_id, gstin_registration_id? }
 *             the id: that GST registration's rows plus the company-level ones (the
 *             backend filters and balances them); left out for a company without one
 *             -> { "<ledger>": [{ date, voucher_no, vouchertype, narration, particular, debit, credit, balance, ... }] }
 *   PUT     tally/ERP_ledger_export/   { id, position, from_ledger, to_ledger: { "<ledger>": [row] }, module_name }
 *   DELETE  tally/ERP_ledger_export/   { id, ledger_name, position, vouchertype, module_name, object_id }
 *             the OPENING BALANCE row as it came (vouchertype "", position "") clears the
 *             saved opening balance - for every ledger of the company, as the backend has it
 *   POST    tally/save_bank_entry/     { leader_name, date, amount, narration, particular, vouchertype, company_id }
 *
 * `leader_name` is spelt as the backend reads it. A failure is an Error carrying
 * the backend's own text (Services/Global/apiService), for the screen to show. An
 * opening balance goes through saveOpeningBalance (payableReceivableService).
 *
 * ------------------------------------------------------------------
 * THE MESSAGE TO TALLY
 * ------------------------------------------------------------------
 *   { "payload": { "module_name": "ledger_export",
 *                  "company_name": "<active company>",
 *                  "loging_user": "<signed-in user's email>",
 *                  "data": { start_month, start_year, end_month, end_year } } }
 *
 * and answered as `return_module_name` - see useTallySync.
 */

import { getEmail } from '@/Library/secureStorage'
import { api } from '@/Services/Global/apiService'
import { gstRegistrationIdFor, withGstRegistrationId } from '@/Services/Company/activeGstRegistrationId'

const LEDGER_EXPORT_URL = 'tally/ledger_export/'
const PARTY_WISE_LEDGER_URL = 'tally/party_wise_ledger/'
const ERP_LEDGER_URL = 'tally/ERP_ledger_export/'
const BANK_ENTRY_URL = 'tally/save_bank_entry/'

/** The name this Tally operation goes by, in both directions. */
export const TALLY_LEDGER_EXPORT_MODULE = 'ledger_export'

/** The sync, ready to send. `range` is four numbers. `loging_user` is spelt as the Tally agent reads it. */
export const buildLedgerExportSyncMessage = (companyName, range) => ({
  payload: {
    module_name: TALLY_LEDGER_EXPORT_MODULE,
    company_name: companyName,
    loging_user: getEmail() || '',
    data: range,
  },
})

/**
 * "Nothing has come from Tally for this company yet" is an answer, not a
 * failure, whichever HTTP status it comes with.
 */
const keepNoDataReply = (failure) => {
  if (/not exist|no ledger data/i.test(failure?.message ?? '')) return { msg: failure.message }
  throw failure
}

/** When this company's ledgers last came from Tally: the text, or { msg } - see readLastSync. */
export const getLedgerLastSync = (companyName) =>
  api.post(LEDGER_EXPORT_URL, { company_name: companyName }).catch(keepNoDataReply)

/**
 * The transactions of one or more ledgers - for the GST registration
 * `registrationId` (its vouchers + the company-level ones; the backend works
 * the balances out again), '' for All. Sent as "" too when the company has
 * none (null): the backend's company-wide flow, as before.
 */
export const getPartyWiseLedger = (payload, registrationId = gstRegistrationIdFor(payload?.company_id)) =>
  api.post(PARTY_WISE_LEDGER_URL, { ...payload, gstin_registration_id: registrationId ?? '' })

/** Every ledger for a financial year - see readErpLedgers. By default for the company's selected GST registration. */
export const getErpLedgers = (financialYear, companyId, registrationId = gstRegistrationIdFor(companyId)) =>
  api.post(
    ERP_LEDGER_URL,
    withGstRegistrationId({ financial_year: financialYear, company_id: companyId, gstin_registration_id: registrationId }),
  )

/** Moves one entry to another ledger. */
export const updateErpEntry = (payload) => api.put(ERP_LEDGER_URL, payload)

/** Removes one entry. */
export const deleteErpEntry = (payload) => api.delete(ERP_LEDGER_URL, { data: payload })

/** Adds a bank entry to a ledger. */
export const saveBankEntry = (payload) => api.post(BANK_ENTRY_URL, withGstRegistrationId(payload, payload?.company_id))
