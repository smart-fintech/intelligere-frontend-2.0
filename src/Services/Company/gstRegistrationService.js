/**
 * A company's GST registrations - the ONE place that reads them out of
 * tally/user-companies-list/, whatever shape the backend sent.
 *
 * ------------------------------------------------------------------
 * A COMPANY IS NOT ITS GST REGISTRATION
 * ------------------------------------------------------------------
 *   company        company_id, comp_name, comp_guid, modules, plan, logo,
 *                  signature, round_off, auto_increment ... - one per company,
 *                  what permissions, modules and Tally go by
 *   registration   gstin_registration_id, comp_branch_name, comp_gstin,
 *                  address, state, state_code, contact, E-Invoice / E-Way
 *                  Bill / GST portal settings - one per GSTIN (branch)
 *
 * company_id and gstin_registration_id are different numbers and are never
 * used for each other. A registration is never copied onto its company.
 *
 * ------------------------------------------------------------------
 * THE SHAPES THE LIST MAY COME IN
 * ------------------------------------------------------------------
 *   new        { company_id, ..., multiple_gstin, gstin_registration: [
 *                  { gstin_registration_id, company_id, comp_gstin, ..., is_deleted } ] }
 *   old        { company_id, ..., comp_gstin, comp_address, state_code, ... }
 *              (no gstin_registration) - the branch fields on the company
 *   neither    no registration and no GST fields - a company with no GSTIN
 *
 * getGstRegistrations() turns each into the same list of registrations
 * (oldest first, deleted ones left out). An old-shape company becomes ONE
 * registration read from its own fields, with gstin_registration_id null
 * (`is_legacy: true`) - so no screen ever has to ask which shape it got.
 *
 * `multiple_gstin` is the company's own setting, chosen when it is created
 * (Add Company). It decides one thing: whether more registrations may be added
 * (canAddGstRegistration). Whether a company HAS several is how many valid
 * ones there are (a company can send multiple_gstin: false with two).
 *
 * The API reply is never changed: every registration here is a new object.
 */

import { INDIAN_STATES, findStateByGstNumber, findStateByName } from '@/Constants/indianStates'

/* ------------------------------------------------------------------ */
/* Fields                                                             */
/* ------------------------------------------------------------------ */

/** A registration's text fields, as the backend names them. */
const TEXT_FIELDS = [
  'comp_branch_name',
  'comp_phone',
  'comp_email',
  'comp_address',
  'comp_state',
  'comp_country',
  'comp_website',
  'comp_gstin',
  'pincode',
  'e_invoice_portal_username',
  'e_way_bill_portal_username',
  'gst_username',
]

/** A registration's yes / no fields. */
const FLAG_FIELDS = ['e_invoice', 'e_way_bill']

/** Its portal passwords - never kept by the frontend (see stripCredentials). */
export const GST_PASSWORD_FIELDS = ['e_invoice_portal_password', 'e_way_bill_portal_password']

/**
 * Every field that belongs to a GST registration and not to the company -
 * what a company update sends inside `gstin_registration` (splitCompanyUpdate)
 * rather than on the company itself.
 */
export const GST_REGISTRATION_FIELDS = Object.freeze([
  ...TEXT_FIELDS,
  ...FLAG_FIELDS,
  ...GST_PASSWORD_FIELDS,
  'state_code',
])
const REGISTRATION_FIELD_SET = new Set(GST_REGISTRATION_FIELDS)

/* ------------------------------------------------------------------ */
/* Passwords                                                          */
/* ------------------------------------------------------------------ */

/**
 * tally/user-companies-list/ sends each registration's E-Invoice and E-Way
 * Bill PORTAL PASSWORDS. No screen shows them, and a password kept in the
 * Redux store can be read by anyone with the page open - so they are dropped
 * as the reply is read. Only WHETHER each was filled is kept, in
 * `filled_credentials` ({ e_invoice_portal_password: true, ... }), for the
 * "is this portal already set up?" checks (gstPortalService).
 */
const CREDENTIAL_FIELD = /password/i

export const isFilledValue = (value) => {
  const text = value === null || value === undefined ? '' : String(value).trim()
  return text !== '' && !['null', 'none', 'undefined'].includes(text.toLowerCase())
}

/** A record without its password fields, with `filled_credentials` in their place. A new object. */
export const stripCredentials = (record) => {
  const kept = {}
  const filled = {}
  Object.entries(record ?? {}).forEach(([field, value]) => {
    if (CREDENTIAL_FIELD.test(field)) filled[field] = isFilledValue(value)
    else kept[field] = value
  })
  return { ...kept, filled_credentials: filled }
}

/* ------------------------------------------------------------------ */
/* Reading                                                            */
/* ------------------------------------------------------------------ */

const textOf = (value) => (isFilledValue(value) ? String(value).trim() : '')
const flagOf = (value) => value === true || value === 1 || ['true', '1', 'yes'].includes(textOf(value).toLowerCase())

/** Whether a registration row is deleted - true, "true" or 1. */
const isDeletedRow = (row) => flagOf(row?.is_deleted)

/**
 * The 2-digit GST state code of a registration, as text ('24', '07'), or ''.
 * The backend's own state_code first (it sends a number, 0 meaning unknown),
 * else the GSTIN's first two digits, else the state's name.
 */
export const stateCodeOfRegistration = (row) => {
  const given = Number.parseInt(textOf(row?.state_code), 10)
  if (Number.isFinite(given) && given > 0) return String(given).padStart(2, '0')
  const fromGstin = findStateByGstNumber(textOf(row?.comp_gstin))
  if (fromGstin) return fromGstin.code
  return findStateByName(row?.comp_state)?.code ?? ''
}

/** The state's name for a registration: comp_state, else the name of its state code. */
const stateNameOf = (row, stateCode) =>
  textOf(row?.comp_state) || INDIAN_STATES.find((state) => state.code === stateCode)?.name || ''

/**
 * One registration in the one shape every screen reads. `row` is a
 * registration from the list (or, for the old shape, the company itself).
 */
const toRegistration = (row, companyId, legacy) => {
  const stateCode = stateCodeOfRegistration(row)
  const registration = {
    gstin_registration_id: legacy ? null : (row.gstin_registration_id ?? row.id ?? null),
    // Always the company it was listed under - never one the row claims.
    company_id: companyId,
    is_legacy: legacy,
  }
  TEXT_FIELDS.forEach((field) => {
    registration[field] = textOf(row[field])
  })
  FLAG_FIELDS.forEach((field) => {
    registration[field] = flagOf(row[field])
  })
  registration.comp_gstin = registration.comp_gstin.toUpperCase()
  registration.comp_state = stateNameOf(row, stateCode)
  registration.state_code = stateCode

  // Whether each portal password is held. A reply read by toCompanyList has
  // `filled_credentials` already; a raw row still has the passwords.
  const filled = {}
  GST_PASSWORD_FIELDS.forEach((field) => {
    filled[field] = Object.hasOwn(row.filled_credentials ?? {}, field)
      ? row.filled_credentials[field] === true
      : isFilledValue(row[field])
  })
  registration.filled_credentials = filled
  return Object.freeze(registration)
}

/** Whether an old-shape company carries any GST registration detail of its own. */
const hasLegacyGstDetails = (company) =>
  TEXT_FIELDS.some((field) => isFilledValue(company[field])) ||
  FLAG_FIELDS.some((field) => flagOf(company[field]))

const EMPTY = Object.freeze([])
// One list per company record, so every caller gets the same array (and
// memoised selectors and React see no change) until the record itself changes.
const cache = new WeakMap()

/**
 * The company's valid GST registrations, oldest first:
 *
 *   gstin_registration has rows not deleted   those
 *   otherwise, GST fields on the company       one, read from them (is_legacy)
 *   otherwise                                  none ([])
 *
 * The backend already sends them by id; they are sorted again so the order
 * (and so the default, the first) never depends on it.
 */
export const getGstRegistrations = (company) => {
  if (!company || typeof company !== 'object') return EMPTY
  if (cache.has(company)) return cache.get(company)

  const rows = Array.isArray(company.gstin_registration) ? company.gstin_registration : []
  const valid = rows
    .filter((row) => row && typeof row === 'object' && !isDeletedRow(row))
    .map((row) => toRegistration(row, company.company_id, false))
    .filter((registration) => registration.gstin_registration_id !== null)
    .sort((a, b) => Number(a.gstin_registration_id) - Number(b.gstin_registration_id))

  let list = valid
  if (list.length === 0) list = hasLegacyGstDetails(company) ? [toRegistration(company, company.company_id, true)] : EMPTY

  const frozen = list === EMPTY ? EMPTY : Object.freeze(list)
  cache.set(company, frozen)
  return frozen
}

/** How many valid registrations a company has - what decides the GST dropdown. */
export const countGstRegistrations = (company) => getGstRegistrations(company).length

/** Whether the company has more than one valid registration - the GST dropdown is shown only then. */
export const hasMultipleGstRegistrations = (company) => countGstRegistrations(company) > 1

/**
 * Whether the company is set up for several GST registrations - its own
 * `multiple_gstin` flag, `true` only. What a SUB USER's GST dropdown in the
 * header, and the GSTIN choice and the missing Send to Tally of the sub user
 * form, go by. A main user's header goes by the count (hasMultipleGstRegistrations).
 */
export const isMultipleGstinCompany = (company) => company?.multiple_gstin === true

/**
 * A SUB USER's company record with only the GST registrations given to them -
 * its own `gstin_registration_id` (one id or a list, as `warehouse_id` is),
 * matched as text. A record that names none, or has no registration list, is
 * returned as it came. Only ever applied to a sub user's list (companyService).
 */
export const limitToAssignedGstRegistrations = (company) => {
  const assigned = company?.gstin_registration_id
  if (assigned === null || assigned === undefined || assigned === '' || !Array.isArray(company.gstin_registration)) {
    return company
  }
  const ids = (Array.isArray(assigned) ? assigned : [assigned]).map(String)
  return {
    ...company,
    gstin_registration: company.gstin_registration.filter(
      (row) => row && typeof row === 'object' && ids.includes(String(row.gstin_registration_id ?? row.id)),
    ),
  }
}

/** A registration's id as text, for <Select> values and storage keys ('legacy' for the old shape). */
export const LEGACY_REGISTRATION_KEY = 'legacy'
export const registrationKey = (registration) =>
  registration ? String(registration.gstin_registration_id ?? LEGACY_REGISTRATION_KEY) : ''

/* ------------------------------------------------------------------ */
/* "All" - no one registration, the whole company                     */
/* ------------------------------------------------------------------ */

/**
 * What the header's "All" is stored and sent as: an empty
 * gstin_registration_id, which the backend reads as its company-wide flow.
 * NOT the same as nothing stored (null / undefined), which means the user has
 * picked nothing yet and the default registration is used.
 */
export const ALL_GST_REGISTRATIONS = ''

/** "All" as a <Select> value (which cannot be '') - never an id, stored or sent. */
export const ALL_REGISTRATIONS_KEY = 'all'

/**
 * Whether the stored pick means All. Only a company with more than one valid
 * registration has it: with one, that one is used, as it always was.
 */
export const isAllGstPick = (registrations = EMPTY, storedId = null) =>
  storedId === ALL_GST_REGISTRATIONS && registrations.length > 1

/** What the GST selection is - four different things, never mixed up. */
export const GST_SELECTION = Object.freeze({
  UNRESOLVED: 'unresolved', // no active company yet (still loading, or none picked)
  NONE: 'none', // the company has no GST registration
  ALL: 'all', // the user picked All - gstin_registration_id ''
  REGISTRATION: 'registration', // one registration is selected
})

/** Why no Sales / Purchase document is made while All is selected. */
export const SELECT_GST_FOR_INVOICE = 'Please select a specific GST number or branch before creating an invoice.'

/**
 * The registration to work in, out of the company's `registrations`:
 *
 *   0. none (null) while All is picked - see isAllGstPick
 *   1. the one stored for THIS company, if it is still among them
 *   2. (the backend sends no default / active-registration flag, so there is
 *      no step for one)
 *   3. the first - the oldest
 *
 * null when the company has none.
 */
export const pickGstRegistration = (registrations = EMPTY, storedId = null) => {
  if (registrations.length === 0 || isAllGstPick(registrations, storedId)) return null
  if (storedId !== null && storedId !== undefined && storedId !== '') {
    const stored = registrations.find((registration) => registrationKey(registration) === String(storedId))
    if (stored) return stored
  }
  return registrations[0]
}

/**
 * The stored picks ({ company_id: gstin_registration_id }) brought in line
 * with a freshly loaded company list:
 *
 *   - a pick of a company no longer in the list is dropped
 *   - a pick that is no longer one of its company's valid registrations
 *     (deleted, or never its own) is dropped
 *   - a pick of All ('') is kept while its company still has several; it is
 *     never replaced by the first registration
 *   - the active company's pick is set to the registration in use, so an
 *     automatic choice (its only one, or its first) is stored too; an
 *     old-shape company (no registration id) keeps no pick
 *
 * Returns the same object when nothing changes.
 */
export const reconcileGstRegistrationIds = (stored, companies, activeCompanyId = null, activeRegistration = null) => {
  const list = Array.isArray(companies) ? companies : []
  const next = {}
  Object.entries(stored ?? {}).forEach(([companyId, registrationId]) => {
    const registrations = getGstRegistrations(list.find((entry) => String(entry?.company_id) === companyId))
    const valid = registrations.some(
      (registration) =>
        registration.gstin_registration_id !== null && String(registration.gstin_registration_id) === String(registrationId),
    )
    if (valid || isAllGstPick(registrations, registrationId)) next[companyId] = registrationId
  })
  const allPicked = next[String(activeCompanyId)] === ALL_GST_REGISTRATIONS
  if (activeCompanyId !== null && activeCompanyId !== undefined && !allPicked) {
    const activeId = activeRegistration?.gstin_registration_id ?? null
    if (activeId === null) delete next[String(activeCompanyId)]
    else next[String(activeCompanyId)] = activeId
  }
  const before = Object.entries(stored ?? {})
  const unchanged =
    before.length === Object.keys(next).length &&
    before.every(([companyId, registrationId]) => companyId in next && String(next[companyId]) === String(registrationId))
  return unchanged ? stored : next
}

/** The registration of the company whose key matches, or null. */
export const findGstRegistration = (company, key) =>
  getGstRegistrations(company).find((registration) => registrationKey(registration) === String(key)) ?? null

/* ------------------------------------------------------------------ */
/* Showing one                                                        */
/* ------------------------------------------------------------------ */

/**
 * The two lines a registration is shown with - the branch name, then its
 * GSTIN in small grey text:
 *
 *   branch + GSTIN    { primary: branch, secondary: GSTIN }
 *   GSTIN only        { primary: GSTIN,  secondary: '' }
 *   branch only       { primary: branch, secondary: 'No GSTIN' }
 *   neither           { primary: 'Registration <n>', secondary: 'No GSTIN' }
 */
export const gstRegistrationLabel = (registration, index = 0) => {
  const branch = textOf(registration?.comp_branch_name)
  const gstin = textOf(registration?.comp_gstin)
  if (branch) return { primary: branch, secondary: gstin || 'No GSTIN' }
  if (gstin) return { primary: gstin, secondary: '' }
  return { primary: `Registration ${index + 1}`, secondary: 'No GSTIN' }
}

/** The same two lines for All. */
export const ALL_GST_LABEL = Object.freeze({ primary: 'All', secondary: 'All GST registrations' })

/* ------------------------------------------------------------------ */
/* The selection, in the names screens read                           */
/* ------------------------------------------------------------------ */

/** E-Invoice or E-Way Bill settings of a registration - never a password, only whether one is held. */
const portalConfig = (registration, flag, username, password) => ({
  enabled: Boolean(registration?.[flag]),
  username: registration?.[username] ?? '',
  hasPassword: registration?.filled_credentials?.[password] === true,
})

/**
 * Everything about the selected company AND the selected registration, kept
 * apart - the object useActiveGstRegistration() returns:
 *
 *   gstSelection                                          GST_SELECTION - with ALL,
 *                                                         selectedGstRegistration is null and its
 *                                                         id ''; every value read from it is ''
 *   selectedCompany, selectedCompanyId                    the company
 *   gstRegistrations, hasMultipleGstRegistrations         its registrations
 *   selectedGstRegistration, selectedGstRegistrationId    the one worked in
 *   selectedGstin, selectedBranchName, selectedStateCode,
 *   selectedStateName, selectedAddress                    read from it
 *   selectedEInvoiceConfig, selectedEWayBillConfig        { enabled, username, hasPassword }
 */
export const describeGstSelection = (company, registrations, registration, allSelected = false) => ({
  gstSelection: !company
    ? GST_SELECTION.UNRESOLVED
    : allSelected
      ? GST_SELECTION.ALL
      : registration
        ? GST_SELECTION.REGISTRATION
        : GST_SELECTION.NONE,
  selectedCompany: company ?? null,
  selectedCompanyId: company?.company_id ?? null,
  selectedCompanyName: company?.comp_name ?? '',
  gstRegistrations: registrations,
  hasMultipleGstRegistrations: registrations.length > 1,
  selectedGstRegistration: registration ?? null,
  selectedGstRegistrationId: allSelected ? ALL_GST_REGISTRATIONS : (registration?.gstin_registration_id ?? null),
  selectedGstin: registration?.comp_gstin ?? '',
  selectedBranchName: registration?.comp_branch_name ?? '',
  selectedStateCode: registration?.state_code ?? '',
  selectedStateName: registration?.comp_state ?? '',
  selectedAddress: registration?.comp_address ?? '',
  selectedEInvoiceConfig: portalConfig(registration, 'e_invoice', 'e_invoice_portal_username', 'e_invoice_portal_password'),
  selectedEWayBillConfig: portalConfig(registration, 'e_way_bill', 'e_way_bill_portal_username', 'e_way_bill_portal_password'),
})

/* ------------------------------------------------------------------ */
/* Writing                                                            */
/* ------------------------------------------------------------------ */

/**
 * Whether the company came in the new shape (it has a gstin_registration
 * list, even an empty one). Only then does the backend take registration
 * fields inside `gstin_registration`; the old one takes them on the company.
 */
export const usesGstRegistrationList = (company) => Array.isArray(company?.gstin_registration)

/**
 * Whether Add GST is offered for a company: only with multiple_gstin true.
 * Missing or null is not a yes, and how many it has does not matter.
 */
export const canAddGstRegistration = (company) => usesGstRegistrationList(company) && company.multiple_gstin === true

/**
 * A flat company update - { company_id, comp_gstin, pan_no, e_invoice, ... }
 * as Company Details and the Seller step have always built it - in the shape
 * PUT tally/user-companies-list/ takes for THIS company:
 *
 *   old shape   unchanged - the branch fields stay on the company
 *   new shape   the branch fields moved into
 *                 gstin_registration: [{ gstin_registration_id, ...those fields }]
 *               for `registration` (the selected one); with no registration
 *               yet, the item has no id and the backend adds one
 *
 * Company fields (pan_no, udyam, round_off, ...) always stay on the company.
 * Returns a new object; `payload` is not changed.
 */
export const splitCompanyUpdate = (payload, company, registration) => {
  if (!payload || !usesGstRegistrationList(company)) return payload

  const onCompany = {}
  const onRegistration = {}
  Object.entries(payload).forEach(([field, value]) => {
    if (REGISTRATION_FIELD_SET.has(field)) onRegistration[field] = value
    else onCompany[field] = value
  })
  if (Object.keys(onRegistration).length === 0) return onCompany

  const id = registration && !registration.is_legacy ? registration.gstin_registration_id : null
  return {
    ...onCompany,
    gstin_registration: [id === null ? onRegistration : { gstin_registration_id: id, ...onRegistration }],
  }
}

/**
 * The registration a saved document was made under: the company's one whose
 * GSTIN is the one the document saved, else `fallback` (normally the one
 * selected now). Documents do not save a gstin_registration_id, so the GSTIN
 * is the only link back.
 */
/**
 * The registration a SAVED document belongs to, for printing it again: its own
 * `gstin_registration_id`, else the one its `seller_details` name (the backend's
 * pick for a company-level document - the company's first). `fallback` when
 * neither is one of this company's registrations (an old-shape company).
 */
export const registrationOfDocument = (company, record, fallback = null) => {
  const ids = [record?.gstin_registration_id, record?.seller_details?.gstin_registration_id].filter(
    (id) => id !== null && id !== undefined && id !== '',
  )
  if (ids.length === 0) return fallback
  const registrations = getGstRegistrations(company)
  for (const id of ids) {
    const found = registrations.find((entry) => String(entry.gstin_registration_id) === String(id))
    if (found) return found
  }
  return fallback
}

export const registrationForGstin = (company, gstin, fallback = null) => {
  const wanted = textOf(gstin).toUpperCase()
  if (!wanted) return fallback
  return getGstRegistrations(company).find((registration) => registration.comp_gstin === wanted) ?? fallback
}
