/**
 * BALANCE SHEET & P&L (ERP Intelligere only).
 *
 *   POST  tally/balance-sheet/   { company_name, financial_year: "2025-2026", gstin_registration_id: 33 | "" }
 *           -> { file_url, data }
 *
 * `file_url` is the PDF, `data` the same report for the screen, with one shape
 * for every entity type - see tallyapp/report_data.py in the backend. The id ""
 * is the whole company. A failure is an Error with the backend's own text.
 */

import { api } from '@/Services/Global/apiService'

const BALANCE_SHEET_URL = 'tally/balance-sheet/'

export const getBalanceSheet = ({ companyName, financialYear, registrationId }) =>
  api.post(BALANCE_SHEET_URL, {
    company_name: companyName,
    financial_year: financialYear,
    gstin_registration_id: registrationId ?? '',
  })
