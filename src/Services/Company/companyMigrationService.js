/**
 * COMPANY MIGRATION - Migrate Data's Company row: companies from an Excel file.
 *
 *   GET   tally/company-excel-upload/   the upload format -> { file_url }
 *                                       (saved by CsvDownloadButton from the URL as sent)
 *   POST  tally/company-excel-upload/   multipart: file (.xlsx, at most 5 MB)
 *         201 { msg: "2 companies saved", created: ["ABC Industries", ...], companies: [...] }
 *         400 { msg: "14 errors found in the file. Nothing was saved." } - nothing saved
 *         403 { msg: "Only main users can create a company." }
 *
 * The companies are created for the signed-in main user, with their GST
 * registrations - one row per GSTIN (backend tallyapp/company_excel_upload.py).
 * Every row is checked first: one error and NOTHING is saved.
 *
 * VERIFYING an upload uses the existing company list (tally/user-companies-list/,
 * the store's fetchCompanies) - there is no separate status API: the companies
 * the reply names in `created` must be in that list.
 */

import { MULTIPART } from '@/Services/Global/apiHelpers'
import { api } from '@/Services/Global/apiService'

const COMPANY_EXCEL_UPLOAD_URL = 'tally/company-excel-upload/'

/** What the upload takes - the backend reads .xlsx / .xlsm only, at most 5 MB. */
export const COMPANY_UPLOAD_ACCEPT = '.xlsx,.xlsm'
export const COMPANY_UPLOAD_MAX_MB = 5

/** The backend's own reason, for a sub user (it answers them 403). */
export const COMPANY_UPLOAD_MAIN_USER_ONLY = 'Only main users can create a company.'

/** The upload format: { file_url } - the link the format is downloaded from. */
export const getCompanyExcelFormat = () => api.get(COMPANY_EXCEL_UPLOAD_URL)

/** A filled format, uploaded - the one field `file`. */
export const uploadCompanyExcel = (file) => {
  const body = new FormData()
  body.append('file', file, file.name)
  return api.post(COMPANY_EXCEL_UPLOAD_URL, body, MULTIPART)
}

/**
 * Whether an upload reply says nothing was saved, even with a success status:
 * its msg says so ("... Nothing was saved."), it lists errors, or its `created`
 * list is empty. -> the message to show, or null when the reply is a save.
 */
export const companyUploadRefusal = (reply) => {
  const msg = typeof reply?.msg === 'string' ? reply.msg : ''
  if (/nothing was saved/i.test(msg)) return msg
  if (Array.isArray(reply?.errors) && reply.errors.length > 0) return msg || 'The file has errors. Nothing was saved.'
  if (Array.isArray(reply?.created) && reply.created.length === 0) return msg || 'No company was saved from the file.'
  return null
}

const nameKey = (name) => String(name ?? '').trim().toLowerCase()

/**
 * The company list read after an upload, checked against the upload's reply:
 *   { count, confirmed, added } - confirmed when every name in `created` is in
 *   the list; null (only counts to go by) when the reply listed no names.
 */
export const checkCompaniesCreated = (companies, created) => {
  const list = Array.isArray(companies) ? companies : []
  if (!Array.isArray(created) || created.length === 0) return { count: list.length }
  const names = new Set(list.map((company) => nameKey(company?.comp_name)))
  const confirmed = created.every((name) => names.has(nameKey(name)))
  return { count: list.length, confirmed, added: confirmed ? created.length : null }
}
