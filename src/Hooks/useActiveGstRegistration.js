/**
 * The selected company AND its selected GST registration, side by side:
 *
 *   const {
 *     gstSelection,                                       // GST_SELECTION: one registration, All, none, or not known yet
 *     selectedCompany, selectedCompanyId,                 // the company - modules, Tally, ids
 *     gstRegistrations, hasMultipleGstRegistrations,      // its valid registrations
 *     selectedGstRegistration, selectedGstRegistrationId, // the branch worked in
 *     selectedGstin, selectedBranchName, selectedStateCode, selectedStateName,
 *     selectedAddress, selectedEInvoiceConfig, selectedEWayBillConfig,
 *   } = useActiveGstRegistration()
 *
 * Only READS the store (companySlice), like useActiveCompany. GSTIN, state,
 * address and portal settings come from the registration; company_id and
 * everything company-wide from the company - the two are never merged.
 * Switching registration changes only the registration values.
 */

import { useEffect } from 'react'
import { useDispatch, useSelector, useStore } from 'react-redux'

import { getActiveGstRegistrationIds, setActiveGstRegistrationIds } from '@/Library/secureStorage'
import {
  getGstRegistrations,
  isAllGstPick,
  pickGstRegistration,
  reconcileGstRegistrationIds,
} from '@/Services/Company/gstRegistrationService'
import {
  selectActiveCompanyId,
  selectActiveGstInfo,
  selectActiveGstRegistration,
  selectAllCompanies,
  selectCompanyStatus,
  selectActiveGstRegistrationId,
  selectStoredGstRegistrationIds,
  storedGstRegistrationIdsReplaced,
} from '@/Store/Slices/companySlice'
import { fetchBanks } from '@/Store/Slices/bankSlice'
import { fetchLedgerGroups, fetchLedgers } from '@/Store/Slices/ledgerSlice'

export const useActiveGstRegistration = () => useSelector(selectActiveGstInfo)

/**
 * The same selection for ANY listed company - the one open in Company Details,
 * which need not be the active one: { registrations, registration, allSelected }.
 * Read from the same per-company picks, by the same rules, so for the active
 * company it is exactly what the header shows.
 */
export const useCompanyGstSelection = (company) => {
  const storedId = useSelector((state) => selectStoredGstRegistrationIds(state)?.[String(company?.company_id)])
  const registrations = getGstRegistrations(company)
  return {
    registrations,
    registration: pickGstRegistration(registrations, storedId),
    allSelected: isAllGstPick(registrations, storedId),
  }
}

/**
 * Mounted ONCE, by AppLayout. Each time the company list has loaded, the
 * stored picks (secure storage `agr`, { company_id: gstin_registration_id },
 * kept apart from the active company's own key) are brought in line with it -
 * see reconcileGstRegistrationIds:
 *
 *   - the active company's pick becomes the registration in use, so its only
 *     one, or the first after a stale / deleted pick, is what a reload restores
 *   - All, picked by the user, stays All
 *   - picks of companies no longer listed, and of registrations deleted since,
 *     are dropped
 *
 * The store reads the same picks, so both are written together. Picking never
 * waits for this: the selectors already fall back to the first valid
 * registration in the same render the company list arrives in.
 */
export const useActiveGstRegistrationStorageSync = () => {
  const dispatch = useDispatch()
  const status = useSelector(selectCompanyStatus)
  const companies = useSelector(selectAllCompanies)
  const companyId = useSelector(selectActiveCompanyId)
  const registration = useSelector(selectActiveGstRegistration)

  useEffect(() => {
    if (status !== 'succeeded') return
    const stored = getActiveGstRegistrationIds()
    const next = reconcileGstRegistrationIds(stored, companies, companyId, registration)
    if (next === stored) return
    setActiveGstRegistrationIds(next)
    dispatch(storedGstRegistrationIdsReplaced(next))
  }, [dispatch, status, companies, companyId, registration])
}

/**
 * Mounted ONCE, by AppLayout. The ledger list (and Tally's ledger groups) and
 * the bank accounts in the store are those of one GST registration; the screens that show them
 * read them again when the COMPANY changes, not the branch. So when the
 * header's branch changes - same company - a list already held for this
 * company is read again for the new branch (its old rows are cleared at
 * once, so none of the previous branch's are shown or used). A list nobody
 * has loaded is left alone; the screen that needs it asks as before.
 */
export const useGstScopedReload = () => {
  const dispatch = useDispatch()
  const store = useStore()
  const companyId = useSelector(selectActiveCompanyId)
  const registrationId = useSelector(selectActiveGstRegistrationId)

  useEffect(() => {
    if (companyId === null) return
    const { ledger } = store.getState()
    // What the list is (or is being read) for: a request still in flight counts as held.
    const loading = ledger.status === 'loading'
    const heldCompany = loading ? ledger.loadingCompanyId : ledger.companyId
    const heldRegistration = loading ? ledger.loadingRegistrationId : ledger.registrationId
    if (ledger.status !== 'idle' && heldCompany === companyId && String(heldRegistration ?? '') !== String(registrationId ?? '')) {
      dispatch(fetchLedgers({ companyId, force: true }))
    }
    // The bank accounts, the same way (bank_statement/bankDetails/ - see bankSlice).
    const { bank } = store.getState()
    const bankLoading = bank.status === 'loading'
    const bankCompany = bankLoading ? bank.loadingCompanyId : bank.companyId
    const bankRegistration = bankLoading ? bank.loadingRegistrationId : bank.registrationId
    if (bank.status !== 'idle' && bankCompany === companyId && String(bankRegistration ?? '') !== String(registrationId ?? '')) {
      dispatch(fetchBanks({ companyId, force: true }))
    }
    // Its own condition decides: only Tally's groups follow the registration.
    if (ledger.groupsStatus !== 'idle') dispatch(fetchLedgerGroups())
  }, [dispatch, store, companyId, registrationId])
}

export default useActiveGstRegistration
