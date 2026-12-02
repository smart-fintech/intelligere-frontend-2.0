/**
 * WHAT MAY THIS USER DO WITH A SECTION? - for the company being worked in:
 *
 *   const access = useSectionAccess(ACCESS_SECTIONS.BANK)
 *
 *   access.known    false until there is enough to answer. Draw nothing that
 *                   depends on the answer while it is false, so nobody is
 *                   shown a button that is then taken away
 *   access.view / create / edit / delete / any
 *
 * The rules are Services/Auth/accessService's (getSectionAccess). Who the user is
 * is the role saved at sign-in (Secure Storage); what they were given is the
 * ACTIVE company's own record in the store - so a move to another company
 * answers again from that company, and nothing of the last one carries over.
 *
 * A user who is not a sub user is known at once, and may do everything.
 *
 * useAccessScope is the same question's inputs, for a screen that asks about
 * several sections at once (see useModuleNav).
 */

import { useSelector } from 'react-redux'

import { FULL_ACCESS, NO_ACCESS, getSectionAccess } from '@/Services/Auth/accessService'
import { selectActiveCompany, selectCompanyStatus } from '@/Store/Slices/companySlice'
import { selectIsSubUser } from '@/Store/Slices/profileSlice'

/** { known, subUser, company } - what getSectionAccess is asked with. */
export function useAccessScope() {
  // The role saved at sign-in, as the store keeps it (selectIsSubUser).
  const subUser = useSelector(selectIsSubUser)
  const company = useSelector(selectActiveCompany)
  const companyStatus = useSelector(selectCompanyStatus)

  // A sub user's answer is the company's record, so the companies must be in.
  // One already in is used while the list reloads, so nothing flickers.
  const known = !subUser || Boolean(company) || companyStatus === 'succeeded' || companyStatus === 'failed'

  return { known, subUser, company }
}

/** The answer for one section - see the top of this file. */
export default function useSectionAccess(section) {
  const scope = useAccessScope()

  if (!scope.subUser) return { known: true, ...FULL_ACCESS }
  if (!scope.known) return { known: false, ...NO_ACCESS }
  return { known: true, ...getSectionAccess(scope, section) }
}
