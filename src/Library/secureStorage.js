/**
 * A single, safe wrapper around localStorage.
 *
 * This replaces the old `Centralised/cryptoUtils` file. Everything stored by
 * the app goes through here, so:
 *   - values are scrambled instead of sitting in plain sight,
 *   - a corrupt or missing value returns `null` instead of throwing,
 *   - every storage key is declared in one list (STORAGE_KEYS below).
 *
 * IMPORTANT, PLEASE READ:
 * The encryption key ships inside the JavaScript bundle, so anyone can find
 * it with browser dev tools. This hides values from a casual look at the
 * Application tab - it is NOT real security. Never store anything here that
 * would cause damage if it leaked.
 */

import AES from 'crypto-js/aes'
import Utf8 from 'crypto-js/enc-utf8'

import { ENV } from '@/Config/env'

/**
 * Names of everything the app keeps in localStorage.
 * Use these constants instead of typing the string in each file - a typo in a
 * raw string fails silently, a typo in a constant fails immediately.
 *
 * Every key here is READ somewhere; a value nothing reads is not stored. Keep
 * it that way: before adding a key, make sure the value cannot simply be
 * fetched or taken from the Redux store instead.
 *
 *   ACCESS_TOKEN / REFRESH_TOKEN  the session (authService, logout)
 *   EMAIL                         who to ask for companies; ledger created_by
 *   TALLY_CATEGORY                decides whether requests carry the
 *                                 activecompanyid header (authService)
 *   ERP                           "Tally" or "Intelligere", for the services
 *                                 (ledger payloads) - see getERP
 *   UUID                          profile, referrals, socket identity
 *   ROLE                          the signed-in user's role ("MainUser", ...),
 *                                 sent when asking for companies
 *   ACTIVE_COMPANY_ID            { company_id } of the company being worked
 *                                 in - see getActiveCompanyId below
 *   ACTIVE_GST_REGISTRATION      { <company_id>: <gstin_registration_id> } -
 *                                 the GST registration picked in each company,
 *                                 see getActiveGstRegistrationIds below
 *   IS_ADMIN                      which login page logout returns to
 *   INTELLIGERE_APP_STATUS        { email, checkedAt, exe, pcs } - a Tally
 *                                 owner's last "Check Application Status"
 *                                 (Services/Tally/intelligereAppService),
 *                                 shown after a reload; read only for the
 *                                 same email
 */
export const STORAGE_KEYS = {
  ACCESS_TOKEN: 'user', // short-lived token sent on every request
  REFRESH_TOKEN: 'refresh', // long-lived token used to get a new access token
  EMAIL: 'email',
  ACTIVE_COMPANY_ID: 'aci',
  ACTIVE_GST_REGISTRATION: 'agr',
  IS_ADMIN: 'is_a',
  TALLY_CATEGORY: 'tc',
  ERP: 'erp',
  UUID: 'uuid',
  ROLE: 'role',
  INTELLIGERE_APP_STATUS: 'ias',
}

/**
 * "true" lets Sequence Fields and Add Custom Field be used - one key for both
 * (see Hooks/useCustomFieldActions). It is changed by hand in DevTools, so it
 * is kept in plain text, never scrambled, and is not in STORAGE_KEYS.
 */
export const CUSTOM_FIELD_KEY = 'custom_field'

/**
 * Keys earlier builds wrote and nothing reads any more. They are deleted once
 * as the app starts (removeObsoleteKeys, called from main.jsx), so a browser
 * signed in under an older build does not keep carrying them around until its
 * next logout.
 *
 *   acn            the company name - it is in the company list, by company_id
 *   is_sm, tm_ut,  saved at sign-in but never read by any screen
 *   ftd
 *
 * `role` was on this list until the company list began to send it - it is a
 * current key again (STORAGE_KEYS.ROLE) and must stay off it.
 *   mac_ad,        declared but never written or read
 *   active_status,
 *   tally_status
 */
const OBSOLETE_KEYS = [
  'acn',
  // 'role',
  'is_sm',
  'tm_ut',
  'ftd',
  'mac_ad',
  'active_status',
  'tally_status',
]

// localStorage throws in private-browsing modes and inside some sandboxes,
// so every call below is wrapped and simply does nothing if it is unavailable.
const canUseStorage = () => {
  try {
    return typeof window !== 'undefined' && !!window.localStorage
  } catch {
    return false
  }
}

/** Scrambles a value before it is written. */
const encrypt = (value) => AES.encrypt(value, ENV.STORAGE_SECRET).toString()

/** Unscrambles a value that was read back. Returns null if it cannot be read. */
const decrypt = (value) => {
  try {
    const text = AES.decrypt(value, ENV.STORAGE_SECRET).toString(Utf8)
    return text || null
  } catch {
    return null
  }
}

/**
 * Saves a value. Objects and arrays are converted to JSON automatically.
 * Passing null or undefined removes the key instead.
 */
export const setItem = (key, value) => {
  if (!canUseStorage()) return

  if (value === null || value === undefined) {
    removeItem(key)
    return
  }

  try {
    const asText = typeof value === 'string' ? value : JSON.stringify(value)
    window.localStorage.setItem(key, encrypt(asText))
  } catch (error) {
    console.error(`[secureStorage] could not save "${key}"`, error)
  }
}

/** Reads a value back as text. Returns null when missing or unreadable. */
export const getItem = (key) => {
  if (!canUseStorage()) return null

  try {
    const stored = window.localStorage.getItem(key)
    return stored ? decrypt(stored) : null
  } catch (error) {
    console.error(`[secureStorage] could not read "${key}"`, error)
    return null
  }
}

/** Reads a value that was saved as an object or array. */
export const getJSON = (key) => {
  const text = getItem(key)
  if (!text) return null

  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Deletes one key. */
export const removeItem = (key) => {
  if (!canUseStorage()) return
  try {
    window.localStorage.removeItem(key)
  } catch (error) {
    console.error(`[secureStorage] could not remove "${key}"`, error)
  }
}

/**
 * Wipes everything in localStorage - used on logout. Nothing is kept: the
 * light / dark choice (see Library/theme.js) and the custom field flag go too.
 */
export const clearAll = () => {
  if (!canUseStorage()) return
  try {
    window.localStorage.clear()
  } catch (error) {
    console.error('[secureStorage] could not clear storage', error)
  }
}

/**
 * Sets the custom field flag to "false", whatever it was. Called at every
 * sign-in (saveSession) and nowhere else, so a reload never changes it.
 */
export const resetCustomFieldFlag = () => {
  if (!canUseStorage()) return
  try {
    window.localStorage.setItem(CUSTOM_FIELD_KEY, 'false')
  } catch (error) {
    console.error(`[secureStorage] could not save "${CUSTOM_FIELD_KEY}"`, error)
  }
}

/** Deletes the keys older builds left behind - see OBSOLETE_KEYS above. */
export const removeObsoleteKeys = () => OBSOLETE_KEYS.forEach(removeItem)

/* ------------------------------------------------------------------ */
/* Named helpers, so callers never repeat a key                       */
/* ------------------------------------------------------------------ */

/**
 * Whether there is a session to save something for. A reply still on its way
 * at logout (in this tab or another) arrives after clearAll(); without this,
 * setERP and setActiveCompanyId would put the previous user's values back.
 */
const hasSession = () => getItem(STORAGE_KEYS.ACCESS_TOKEN) !== null

export const getEmail = () => getItem(STORAGE_KEYS.EMAIL)
export const getTC = () => getItem(STORAGE_KEYS.TALLY_CATEGORY)

/** The only two ERPs there are, spelt the way registration saves them. */
export const ERP = Object.freeze({ TALLY: 'Tally', INTELLIGERE: 'Intelligere' })

/**
 * Any spelling of an ERP ("tally", " TALLY ", "Intelligere") as one of ERP
 * above, or null for anything else - missing, empty, or an ERP this app does
 * not have. Every ERP check in the app goes through this, so "tally" from one
 * API and "Tally" from another can never take different paths.
 */
export const normaliseErp = (value) => {
  const key = String(value ?? '').trim().toLowerCase()
  return Object.values(ERP).find((erp) => erp.toLowerCase() === key) ?? null
}

// Read by the services, which have no access to the store: ERP.TALLY,
// ERP.INTELLIGERE, or null while it is not known. The UI reads the profile in
// the store instead - see selectIsTallyErp in Store/Slices/profileSlice -
// and fetchProfile writes that same answer back here (setERP), so the two
// never disagree.
export const getERP = () => normaliseErp(getItem(STORAGE_KEYS.ERP))
/** Saves the ERP, normalised. A value that is not an ERP is left out, as is any once signed out. */
export const setERP = (value) => {
  const erp = normaliseErp(value)
  if (erp && hasSession()) setItem(STORAGE_KEYS.ERP, erp)
}
export const isAdmin = () => getItem(STORAGE_KEYS.IS_ADMIN) === 'true'
export const getUuid = () => getItem(STORAGE_KEYS.UUID)
// The role the user signed in with - "MainUser", or a sub user's. Null for a
// session that began before it was kept, until the next sign-in.
export const getRole = () => getItem(STORAGE_KEYS.ROLE)

/** The `role` a sub user signs in with (and is registered with). */
export const SUB_USER_ROLE = 'SubUser'

/** True when the signed-in user is a sub user, by the role saved at sign-in. */
export const isSubUserSession = () => getRole() === SUB_USER_ROLE

/* ------------------------------------------------------------------ */
/* The company being worked in                                        */
/* ------------------------------------------------------------------ */

/*
 * Only the company's `company_id` is stored - never the company record. The
 * name, GST number and the rest are in the company list the app fetches on
 * every start (Store/Slices/companySlice), so storing them again would only
 * be a second copy that can go stale.
 *
 * The id itself IS kept, for two readers:
 *   - authService, which sends it as the `activecompanyid` header on every
 *     request, from plain JavaScript with no access to the store
 *   - companySlice, for sub users and Tally Gold users: the company they
 *     picked is the active company, and this is where that pick survives a
 *     reload
 *
 * It is written as { company_id } rather than a bare number on purpose.
 * Earlier builds stored a bare value that was sometimes the company's row
 * `id` - a different number from its company_id - so a bare value cannot be
 * trusted to mean either. The object form is how a current value is told
 * apart from one of those.
 */

/** Saves the selected company's id. Pass null to forget it. Once signed out, nothing is saved. */
export const setActiveCompanyId = (companyId) =>
  setItem(
    STORAGE_KEYS.ACTIVE_COMPANY_ID,
    companyId === null || companyId === undefined || !hasSession() ? null : { company_id: companyId },
  )

/**
 * The selected company's `company_id`, or null.
 *
 * A value left by an older build (a bare id, see above) is deleted here and
 * treated as "nothing saved" rather than guessed at. Nothing is lost: the
 * company list is fetched on every start, the backend's `is_active` flag
 * picks the company again, and that choice is written back in the new form.
 */
export const getActiveCompanyId = () => {
  const saved = getJSON(STORAGE_KEYS.ACTIVE_COMPANY_ID)

  if (saved && typeof saved === 'object' && saved.company_id != null) {
    return saved.company_id
  }

  // Missing is fine. Present but not in the current shape is an old value.
  if (getItem(STORAGE_KEYS.ACTIVE_COMPANY_ID) !== null) {
    removeItem(STORAGE_KEYS.ACTIVE_COMPANY_ID)
  }
  return null
}

/* ------------------------------------------------------------------ */
/* The GST registration being worked in, per company                  */
/* ------------------------------------------------------------------ */

/*
 * A company with several GSTINs has one picked in the header. The pick is
 * kept apart from the company's own id - by company - so it can never be
 * applied to another company, and switching back to a company returns to the
 * branch last used there:
 *
 *   { "2": 7, "43": 12, "51": "" }       company_id -> gstin_registration_id
 *
 * "" is a pick too - All, the company as a whole. A company with no pick has
 * no entry at all, so the two are never mistaken for each other.
 *
 * Only ids are stored; the registration itself is in the company list. Each
 * id is checked against that company's registrations when it is read
 * (companySlice), so one deleted since is simply not used.
 */

/** Every company's picked registration id, as { [company_id]: id } - {} when none. */
export const getActiveGstRegistrationIds = () => {
  const saved = getJSON(STORAGE_KEYS.ACTIVE_GST_REGISTRATION)
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved
  if (getItem(STORAGE_KEYS.ACTIVE_GST_REGISTRATION) !== null) removeItem(STORAGE_KEYS.ACTIVE_GST_REGISTRATION)
  return {}
}

/**
 * Saves the registration picked in one company ('' - All); null forgets that company's
 * pick. Other companies' picks are kept. Once signed out, nothing is saved.
 */
export const setActiveGstRegistrationId = (companyId, registrationId) => {
  if (companyId === null || companyId === undefined || !hasSession()) return
  const next = { ...getActiveGstRegistrationIds() }
  if (registrationId === null || registrationId === undefined) delete next[String(companyId)]
  else next[String(companyId)] = registrationId
  setItem(STORAGE_KEYS.ACTIVE_GST_REGISTRATION, Object.keys(next).length > 0 ? next : null)
}
/** Replaces every company's pick at once ({ company_id: gstin_registration_id }); empty removes the key. */
export const setActiveGstRegistrationIds = (picks) => {
  if (!hasSession()) return
  const next = picks && typeof picks === 'object' && !Array.isArray(picks) ? picks : {}
  setItem(STORAGE_KEYS.ACTIVE_GST_REGISTRATION, Object.keys(next).length > 0 ? next : null)
}
