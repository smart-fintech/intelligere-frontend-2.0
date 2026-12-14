/**
 * A SUB USER's Active Company dropdown, in the header - the same control, in
 * the same place and look, as the main user's (CompanySwitcher), listing
 * every company tally/user-companies-list/ gave them (already in the store -
 * nothing is fetched here).
 *
 *   one company   fetchCompanies has already made it the active one; the
 *                 dropdown shows it, with nothing else to choose
 *   several       "Select company" until one is picked
 *   none          nothing
 *
 * A pick goes through selectStoredCompany, like a Tally Gold user's: secure
 * storage first (the request header), then the store, so everything that
 * reads the active company - its modules, permissions and warehouses
 * included - moves to the new one at once. The backend is not told: its
 * is_active is the owner's company, not the sub user's.
 *
 * Main users keep CompanySwitcher, untouched; the header picks between them.
 */

import { useDispatch, useSelector } from 'react-redux'

import { Spinner } from '@/Components/Common/Loader'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import { toast } from '@/Library/toast'
import { selectCompanyStatus, selectStoredCompany } from '@/Store/Slices/companySlice'
import GstRegistrationSwitcher from './GstRegistrationSwitcher'

const nameOf = (company) => company.comp_name || `Company ${company.company_id}`

export default function SubUserCompanySwitcher() {
  const dispatch = useDispatch()
  const { allCompanies: companies, activeCompany } = useActiveCompany()
  const status = useSelector(selectCompanyStatus)

  if (companies.length === 0) return null

  const handleSelect = (value) => {
    const company = companies.find((entry) => String(entry.company_id) === value)
    if (!company || company.company_id === activeCompany?.company_id) return

    dispatch(selectStoredCompany(company))
    toast.success(`Switched to ${nameOf(company)}.`)
  }

  // A reload of the list keeps the dropdown usable once it has a company.
  const loading = status === 'loading' && !activeCompany

  return (
    <>
      <Select
        value={activeCompany ? String(activeCompany.company_id) : ''}
        onValueChange={handleSelect}
        disabled={loading}
      >
        <SelectTrigger
          size="sm"
          title={activeCompany ? nameOf(activeCompany) : 'Active company'}
          aria-label="Active company"
          // className="w-32 border-brand/30 text-brand sm:w-48"
          className="border-brand/30 text-brand"
        >
          {loading ? (
            <span className="flex items-center gap-2 text-muted-foreground">
              <Spinner size="xs" />
              Loading...
            </span>
          ) : (
            <SelectValue placeholder="Select company" />
          )}
        </SelectTrigger>

        <SelectContent>
          {companies.map((company) => (
            <SelectItem key={company.company_id} value={String(company.company_id)}>
              {nameOf(company)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {/* Their company's GST registrations, beside it - only when it has more than one. */}
      {!loading && <GstRegistrationSwitcher />}
    </>
  )
}
