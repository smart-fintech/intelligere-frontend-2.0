/**
 * WHICH PRODUCT MODULES DOES THIS USER SEE? - asked in one place:
 *
 *   const { known, isHidden, isNameHidden } = useModuleVisibility()
 *
 *   known          false until the profile (and so the user type) is in, or
 *                  has failed to arrive
 *   isHidden(key)  true for a module, by its key in PRODUCT_MODULES, that is
 *                  not to be shown - no card, no sidebar row, no page
 *   isNameHidden(name)  the same for a module named as a backend list writes
 *                  it (a company's or sub user's `active_modules`)
 *
 * THE RULE is the user type's, never the company's `active_modules` - see
 * HIDDEN_MODULES_BY_USER_TYPE in Services/Auth/accessService.
 *
 * A SUB USER has no user type (selectIsSubUser), and a rule of their own: of
 * the modules some user type is denied, they see those the ACTIVE COMPANY's
 * `active_modules` gives them - so switching company answers again. Every
 * other module is as for anyone: its card and page ask the company
 * themselves. `isNameHidden` hides nothing from them, as the names it is
 * asked about come from a company's own list, which is already what they
 * were given - and which need not be the active company's.
 *
 * For everyone else, while the user type is not known yet, every module that SOME user type is
 * denied is held back as well, so no one is shown a module for a moment and
 * then has it taken away (the same care as useInventoryAccess). A profile
 * that could not be loaded names no user type, so nothing is held back then.
 */

import { useCallback } from 'react'
import { useSelector } from 'react-redux'

import {
  USER_TYPE_RESTRICTED_MODULES,
  hasActiveModule,
  isModuleHiddenForUserType,
  isModuleNameHiddenForUserType,
  isRestrictedModuleName,
} from '@/Services/Auth/accessService'
import { selectActiveCompany, selectCompanyStatus } from '@/Store/Slices/companySlice'
import { selectIsSubUser, selectProfile, selectProfileStatus, selectUserType } from '@/Store/Slices/profileSlice'

export default function useModuleVisibility() {
  const profile = useSelector(selectProfile)
  const profileStatus = useSelector(selectProfileStatus)
  const userType = useSelector(selectUserType)

  const subUser = useSelector(selectIsSubUser)
  const company = useSelector(selectActiveCompany)
  const companyStatus = useSelector(selectCompanyStatus)

  // A sub user's answer is the active company's. One that is in is used even
  // while the list reloads, so an open page is never taken away by a refresh.
  const known = subUser
    ? Boolean(company) || companyStatus === 'succeeded' || companyStatus === 'failed'
    : Boolean(profile) || profileStatus === 'failed'
  // The list could not be loaded: hide nothing, so a page can offer its Retry.
  const companyFailed = !company && companyStatus === 'failed'

  const isHidden = useCallback(
    (moduleKey) => {
      if (subUser) {
        return (
          USER_TYPE_RESTRICTED_MODULES.includes(moduleKey) && !companyFailed && !hasActiveModule(company, moduleKey)
        )
      }
      return known ? isModuleHiddenForUserType(userType, moduleKey) : USER_TYPE_RESTRICTED_MODULES.includes(moduleKey)
    },
    [subUser, company, companyFailed, known, userType],
  )

  const isNameHidden = useCallback(
    (name) => {
      if (subUser) return false
      return known ? isModuleNameHiddenForUserType(userType, name) : isRestrictedModuleName(name)
    },
    [subUser, known, userType],
  )

  return { known, isHidden, isNameHidden }
}
