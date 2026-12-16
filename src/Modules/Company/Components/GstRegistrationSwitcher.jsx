/**
 * The GST registration (branch) dropdown, beside the company picker in the
 * header.
 *
 * Shown only when the active company has MORE THAN ONE valid registration -
 * counted from the registrations themselves (deleted ones left out), never
 * from the backend's multiple_gstin flag. With one, it is already the
 * selected one and there is nothing to choose; with none, there is nothing.
 *
 * The first option is All - the company as a whole, every request then going
 * with an empty gstin_registration_id (selectAllGstRegistrations). Each other
 * is the branch name, with the GSTIN under it in small grey text
 * (only the GSTIN when there is no branch name - gstRegistrationLabel).
 *
 * A SUB USER's is their own rule: shown when the active company has
 * multiple_gstin === true (isMultipleGstinCompany), listing only the
 * registrations given to them (their list is already limited to those -
 * companyService), and with no All - All is the whole company.
 *
 * A pick changes ONLY the registration (selectGstRegistration): the company,
 * its company_id, modules and permissions stay as they are, nothing is
 * fetched and nothing reloads. Screens that print or work out GST from the
 * branch read the new one at once (useActiveGstRegistration).
 */

import { useDispatch, useSelector } from 'react-redux'

import { Select, SelectContent, SelectItem, SelectTrigger } from '@/Components/ui/select'
import { useActiveGstRegistration } from '@/Hooks/useActiveGstRegistration'
import { toast } from '@/Library/toast'
import { cn } from '@/Library/utils'
import {
  ALL_GST_LABEL,
  ALL_REGISTRATIONS_KEY,
  GST_SELECTION,
  gstRegistrationLabel,
  isMultipleGstinCompany,
  registrationKey,
} from '@/Services/Company/gstRegistrationService'
import { selectAllGstRegistrations, selectGstRegistration } from '@/Store/Slices/companySlice'
import { selectIsSubUser } from '@/Store/Slices/profileSlice'

/** An option's two lines: the branch, and its GSTIN small and grey. */
function OptionLines({ label }) {
  return (
    <span className="flex min-w-0 flex-col items-start leading-tight">
      <span className="text-foreground">{label.primary}</span>
      {label.secondary ? <span className="text-xs text-muted-foreground">{label.secondary}</span> : null}
    </span>
  )
}

export default function GstRegistrationSwitcher({ className }) {
  const dispatch = useDispatch()
  const subUser = useSelector(selectIsSubUser)
  const { selectedCompany, gstRegistrations, hasMultipleGstRegistrations, selectedGstRegistration, gstSelection } =
    useActiveGstRegistration()

  const shown = subUser
    ? isMultipleGstinCompany(selectedCompany) && gstRegistrations.length > 0
    : hasMultipleGstRegistrations
  if (!selectedCompany || !shown) return null
  const withAll = !subUser

  const indexOf = (registration) => gstRegistrations.indexOf(registration)
  const allSelected = gstSelection === GST_SELECTION.ALL
  const current = allSelected
    ? ALL_GST_LABEL
    : selectedGstRegistration
      ? gstRegistrationLabel(selectedGstRegistration, indexOf(selectedGstRegistration))
      : null

  const handleSelect = (value) => {
    if (value === ALL_REGISTRATIONS_KEY) {
      if (allSelected) return
      dispatch(selectAllGstRegistrations(selectedCompany))
      toast.success('Switched to all GST registrations.')
      return
    }
    const registration = gstRegistrations.find((entry) => registrationKey(entry) === value)
    if (!registration || registration === selectedGstRegistration) return
    dispatch(selectGstRegistration(selectedCompany, registration))
    toast.success(`Switched to ${gstRegistrationLabel(registration, indexOf(registration)).primary}.`)
  }

  return (
    <Select value={allSelected ? ALL_REGISTRATIONS_KEY : registrationKey(selectedGstRegistration)} onValueChange={handleSelect}>
      <SelectTrigger
        size="sm"
        title={current ? [current.primary, current.secondary].filter(Boolean).join(' - ') : 'GST registration'}
        aria-label="GST registration"
        className={cn('max-w-28 border-brand/30 text-brand sm:max-w-60 xl:max-w-80', className)}
      >
        {/* One line in the bar: the branch, and its GSTIN small and grey from `sm` up. */}
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate">{current?.primary ?? 'Select GSTIN'}</span>
          {current?.secondary ? (
            <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">{current.secondary}</span>
          ) : null}
        </span>
      </SelectTrigger>

      <SelectContent>
        {withAll ? (
          <SelectItem value={ALL_REGISTRATIONS_KEY}>
            <OptionLines label={ALL_GST_LABEL} />
          </SelectItem>
        ) : null}
        {gstRegistrations.map((registration, index) => (
          <SelectItem key={registrationKey(registration)} value={registrationKey(registration)}>
            <OptionLines label={gstRegistrationLabel(registration, index)} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
