/**
 * The companies the Company Details table shows - POST tally/company-details/
 * (getCompanyDetails). For DISPLAY only: the form, Edit, Delete, Add GST and
 * the rest of the app work from the store's list (Store/Slices/companySlice,
 * tally/user-companies-list/).
 *
 *   const list = useCompanyDetailsList()
 *
 *   status              'loading' | 'ready' | 'failed'
 *   companies           the records - [] until the first answer is in; the last
 *                       good answer stays through a reload, or a failed one
 *   error               the message when the last request failed
 *   reload()            asks again now
 *   settled()           waits for the request on its way, if any
 *   removeCompany(id)   takes a deleted company out at once
 *
 * Kept in the shared cache (Library/queryCache) under [COMPANY_DETAILS, email].
 * Read again whenever the store's list is reloaded on purpose (fetchCompanies
 * with `force` - after an edit, a delete, a new company, a Tally Refresh), so
 * the two never drift apart; asked for only while the table is on screen.
 */

import { MASTER_DATA_STALE_MS, QUERY } from '@/Constants/queryKeys'
import { fetchQuery, updateQueryData, useQuery } from '@/Library/queryCache'
import { getEmail } from '@/Library/secureStorage'
import { getCompanyDetails } from '@/Services/Company/companyService'

const NO_COMPANIES = Object.freeze([])
const loadCompanies = () => getCompanyDetails()

export default function useCompanyDetailsList() {
  const key = [QUERY.COMPANY_DETAILS, getEmail() ?? '']
  const query = useQuery({ key, fetch: loadCompanies, staleTime: MASTER_DATA_STALE_MS })

  return {
    status: query.status,
    companies: query.data ?? NO_COMPANIES,
    error: query.status === 'failed' ? query.error : null,
    reload: query.reload,
    settled: () => fetchQuery(key, loadCompanies, { staleTime: MASTER_DATA_STALE_MS }).catch(() => undefined),
    removeCompany: (companyId) =>
      updateQueryData(key, (companies) => companies.filter((company) => company.company_id !== companyId)),
  }
}
