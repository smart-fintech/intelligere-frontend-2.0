/**
 * WHERE A SUB USER'S WRITES GO when their company is on Tally but they do not
 * have the "Send to Tally" permission there.
 *
 * Such a sub user is not stopped from saving: what they create goes to the
 * SAME Intelligere API the Intelligere ERP saves through, with one extra key,
 *
 *   platform: "app"
 *
 * which the backend keeps on the record: saved in the app, not in Tally yet.
 *
 * Which way a screen goes is decided by useTallyWrite (Hooks/useModuleAccess),
 * from the active company's permissions. This file only holds that answer for
 * the services, which have no store to read - useTallyWriteSync (mounted once,
 * by AppLayout) keeps it current. Nothing here imports anything, so any
 * service can read it.
 *
 * For anyone else - a main user, or a sub user who may send to Tally - nothing
 * changes: withAppPlatform hands the body back untouched, and appPlatform()
 * is the empty value those payloads already carried.
 */

export const APP_PLATFORM = 'app'

let savesInApp = false

/** Set by useTallyWriteSync - nothing else writes it. */
export const setSavesInApp = (value) => {
  savesInApp = value === true
}

/** True while the signed-in sub user's writes go to Intelligere with platform "app". */
export const isSavingInApp = () => savesInApp

/** The `platform` a payload that always carries one should send: "app", or "" as before. */
export const appPlatform = () => (savesInApp ? APP_PLATFORM : '')

/**
 * A request body with `platform: "app"` added while saving in the app - an
 * object or FormData. Otherwise the very same body, untouched.
 */
export const withAppPlatform = (body) => {
  if (!savesInApp) return body
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    body.set('platform', APP_PLATFORM)
    return body
  }
  return { ...body, platform: APP_PLATFORM }
}
