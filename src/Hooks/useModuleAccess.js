/**
 * WHAT MAY THIS USER DO IN A PRODUCT MODULE, OR WITH A FEATURE? - for the
 * company being worked in:
 *
 *   const access = useModuleAccess('Sales Invoice')   // or useModuleAccess()
 *   access.known       false until there is enough to answer - draw nothing
 *                      that depends on it while false
 *   access.available   the module is in the company's active / premium modules
 *   access.view / create / edit / delete / any
 *   access.subUser     whether the rules applied at all
 *
 *   const tally = useFeatureAccess(FEATURE_PERMISSIONS.SEND_TO_TALLY)
 *   tally.known, tally.allowed
 *
 * The rules are Services/Auth/accessService's (getModuleAccess, canUseFeature),
 * read from the ACTIVE company's record, so a move to another company answers
 * again from that company. Anyone who is not a sub user may do everything.
 *
 * Every product module's page is wrapped in ModuleAccessProvider (by
 * ModuleRouteGate), so inside it useModuleAccess() needs no key - shared
 * pieces such as RowActions use that. Outside any module, and with no key,
 * it returns null: no module rule applies there.
 *
 * THE SCREEN'S SIDE ONLY: the backend must refuse the same things itself.
 */

import { createContext, createElement, useContext, useEffect } from 'react'
import { useSelector } from 'react-redux'

import { useAccessScope } from '@/Hooks/useSectionAccess'
import { setSavesInApp } from '@/Services/Auth/tallyWriteTarget'
import { selectIsErpKnown, selectIsTallyErp } from '@/Store/Slices/profileSlice'
import {
  canUseFeature,
  FEATURE_PERMISSIONS,
  FULL_ACCESS,
  getModuleAccess,
  NO_ACCESS,
  NO_ACTION_MESSAGES,
} from '@/Services/Auth/accessService'

const ModuleKeyContext = createContext(null)

/** Tells everything inside which product module it belongs to. */
export function ModuleAccessProvider({ moduleKey, children }) {
  return createElement(ModuleKeyContext.Provider, { value: moduleKey }, children)
}

/** The module the caller is inside, by key, or null. */
export const useModuleKey = () => useContext(ModuleKeyContext)

/** The answer for one module - see the top of this file. */
export default function useModuleAccess(moduleKey) {
  const contextKey = useContext(ModuleKeyContext)
  const scope = useAccessScope()
  const key = moduleKey ?? contextKey

  if (!key) return null
  if (!scope.subUser) return { known: true, subUser: false, available: true, ...FULL_ACCESS }
  if (!scope.known) return { known: false, subUser: true, available: false, ...NO_ACCESS }
  return { known: true, subUser: true, ...getModuleAccess(scope, key) }
}

/**
 * One action ('create' | 'edit' | 'delete' | 'view') in the module the caller
 * is inside, for a button:
 *
 *   const create = useModuleAction('create')
 *   <Button disabled={busy || !create.allowed} title={create.title}>
 *
 * Allowed for anyone but a sub user, and outside any module; for a sub user
 * only once known, and `title` then says why it is not.
 */
export function useModuleAction(action) {
  const access = useModuleAccess()
  if (!access) return { allowed: true, title: undefined }
  const allowed = access.known && access[action] === true
  return { allowed, title: access.known && !allowed ? NO_ACTION_MESSAGES[action] : undefined }
}

/** Whether the user may use one feature (FEATURE_PERMISSIONS) - see the top of this file. */
export function useFeatureAccess(feature) {
  const scope = useAccessScope()

  if (!scope.subUser) return { known: true, allowed: true }
  if (!scope.known) return { known: false, allowed: false }
  return { known: true, allowed: canUseFeature(scope, feature) }
}

/**
 * WHICH WAY A WRITE GOES - to Tally, or to the Intelligere API:
 *
 *   const write = useTallyWrite()
 *   write.known    false until the ERP (and, for a sub user, the company) is in
 *   write.toTally  send it to Tally
 *   write.inApp    a Tally sub user without "Send to Tally": save it through the
 *                  Intelligere API instead, with platform "app" (tallyWriteTarget)
 *   write.intelligere   use the Intelligere path - an Intelligere user, or inApp
 *
 * For anyone but a sub user it is the ERP alone, exactly as before: toTally is
 * "on Tally", intelligere is "on Intelligere", inApp is never true. Reading
 * FROM Tally (fetches, syncs) is not a write and keeps asking the ERP.
 */
export function useTallyWrite() {
  const isTally = useSelector(selectIsTallyErp)
  const erpKnown = useSelector(selectIsErpKnown)
  const sendToTally = useFeatureAccess(FEATURE_PERMISSIONS.SEND_TO_TALLY)

  const known = erpKnown && sendToTally.known
  const toTally = isTally && sendToTally.allowed
  return { known, toTally, inApp: known && isTally && !sendToTally.allowed, intelligere: known && !toTally }
}

/** Mounted once, by AppLayout: keeps tallyWriteTarget in step for the services. */
export function useTallyWriteSync() {
  const { inApp } = useTallyWrite()
  useEffect(() => {
    setSavesInApp(inApp)
  }, [inApp])
}
