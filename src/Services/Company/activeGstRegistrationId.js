/**
 * The selected GST registration's id, for the services that send it:
 *
 *   tally/ledger_groups/    tally/create-ledger/    tally/company_roles/
 *   inventory/ company_master_details/, warehouse_create/, vendor_create/,
 *     product_group_list/, product/, expired_products/, transfer_notes/,
 *     inventory_adjustments/, update_inventory/, intelligere_product_create/,
 *     product_csv_import/
 *   tally/LedgerCSVImportTally/    tally/download-csv/ (not its companydata)
 *
 * The services have no store to read, so Store/store.js connects a reader
 * here once (connectGstRegistrationReader) that asks the store at the moment
 * a request is built - so a request made right after a company or branch
 * switch never carries the previous one.
 *
 *   gstRegistrationIdFor(companyId)                 the id, or null (none / old shape)
 *   gstRegistrationIdForCompanyName(companyName)    the same, by the company's name
 *   activeGstRegistrationId()                       the active company's
 *   withGstRegistrationId(body, companyId)          body + gstin_registration_id, or
 *                                                   body without the key when there is none
 *   withGstRegistrationIdByName(body, companyName)  the same, by name
 *   withActiveGstRegistrationId(body)               the same, for a body that names no
 *                                                   company (warehouse change / delete)
 *   withGstRegistrationAndGstinByName(body, name)   body + gstin_registration_id + company_gstin,
 *                                                   both from the ONE registration (Send to Tally)
 *   withGstRegistrationIdOf(body, companyId, id)    body + the id a workflow took once (undefined:
 *   withGstRegistrationIdByNameOf(body, name, id)     the selected one now; null: no key)
 *   withoutGstRegistrationId(body)                  body without the key - for the calls that
 *                                                   must not send it (ledger and product groups;
 *                                                   a Tally user's ledgers and products)
 *
 * The id is always one of that company's own registrations - never the
 * company id, never another company's. With All picked in the header it is
 * '' - a value like any other, sent as it is (the backend's company-wide
 * flow); null alone means there is none to send. Nothing here imports anything.
 *
 *   refuseForAllGst(id, message)   a rejected promise when id is All's '', else
 *                                  null - for a call that needs ONE registration
 */

const NONE = () => null
let reader = { forCompany: NONE, forCompanyName: NONE, activeCompanyId: NONE, registrationForCompanyName: NONE }

/**
 * Store/store.js: { forCompany(companyId), forCompanyName(name), activeCompanyId(),
 * registrationForCompanyName(name) }.
 * A bare function is read as forCompany alone.
 */
export const connectGstRegistrationReader = (next) => {
  if (typeof next === 'function') reader = { forCompany: next, forCompanyName: NONE, activeCompanyId: NONE, registrationForCompanyName: NONE }
  else if (next && typeof next === 'object') {
    reader = {
      forCompany: typeof next.forCompany === 'function' ? next.forCompany : NONE,
      forCompanyName: typeof next.forCompanyName === 'function' ? next.forCompanyName : NONE,
      activeCompanyId: typeof next.activeCompanyId === 'function' ? next.activeCompanyId : NONE,
      registrationForCompanyName:
        typeof next.registrationForCompanyName === 'function' ? next.registrationForCompanyName : NONE,
    }
  } else reader = { forCompany: NONE, forCompanyName: NONE, activeCompanyId: NONE, registrationForCompanyName: NONE }
}

const isEmpty = (value) => value === null || value === undefined || value === ''
/** An id, or All's '' - only null and undefined mean there is none. */
const orNull = (id) => id ?? null

/** The gstin_registration_id to send for this company - '' for All, null when there is none to send. */
export const gstRegistrationIdFor = (companyId) => (isEmpty(companyId) ? null : orNull(reader.forCompany(companyId)))

/** The same, for a company named by its `company_name`. */
export const gstRegistrationIdForCompanyName = (companyName) =>
  isEmpty(companyName) ? null : orNull(reader.forCompanyName(companyName))

/** The active company's selected registration id - null when there is none. */
export const activeGstRegistrationId = () => gstRegistrationIdFor(reader.activeCompanyId())

/**
 * The body with `id` as its gstin_registration_id. A body that names one
 * itself keeps it - '' (All) too; null or undefined is dropped. With none, the
 * key is left out - the API's own company-wide (single GSTIN / legacy) flow.
 */
const withId = (body, resolve) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body
  if (Object.prototype.hasOwnProperty.call(body, 'gstin_registration_id')) {
    if (orNull(body.gstin_registration_id) !== null) return body
    return Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'gstin_registration_id'))
  }
  const id = resolve()
  return id === null ? body : { ...body, gstin_registration_id: id }
}

export const withGstRegistrationId = (body, companyId) => withId(body, () => gstRegistrationIdFor(companyId))
export const withGstRegistrationIdByName = (body, companyName) =>
  withId(body, () => gstRegistrationIdForCompanyName(companyName))
export const withActiveGstRegistrationId = (body) => withId(body, activeGstRegistrationId)

/**
 * The body with the company's selected registration - its id as
 * `gstin_registration_id` and its own GSTIN (`comp_gstin`) as `company_gstin` -
 * both taken from that one registration entry, so they can never come from two.
 * No registration with an id (none, or an old-shape company): neither key, as
 * for the id alone. A registration saved without a GSTIN: the id only. All:
 * both keys, both '' - no one branch's GSTIN stands for the company.
 */
export const withGstRegistrationAndGstinByName = (body, companyName) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body
  if (gstRegistrationIdForCompanyName(companyName) === '') return { ...body, gstin_registration_id: '', company_gstin: '' }
  const registration = isEmpty(companyName) ? null : reader.registrationForCompanyName(companyName)
  const id = orNull(registration?.gstin_registration_id)
  if (id === null) return body
  const gstin = String(registration.comp_gstin ?? '').trim()
  return gstin ? { ...body, gstin_registration_id: id, company_gstin: gstin } : { ...body, gstin_registration_id: id }
}

/**
 * The body with the id a workflow took once at its start (`registrationId`) -
 * the GST portal's OTP, fetch, filing and IMS steps all send that one, so a
 * later step never names another registration. undefined: none was taken,
 * the company's selected one now (withGstRegistrationId). null: there is none
 * - the key left out. '' (All) is sent as it is.
 */
export const withGstRegistrationIdOf = (body, companyId, registrationId) => {
  if (registrationId === undefined) return withGstRegistrationId(body, companyId)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body
  return withGstRegistrationId({ ...body, gstin_registration_id: registrationId }, companyId)
}

/** The same, for a body that names its company by `company_name` (the inventory APIs). */
export const withGstRegistrationIdByNameOf = (body, companyName, registrationId) => {
  if (registrationId === undefined) return withGstRegistrationIdByName(body, companyName)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body
  return withGstRegistrationIdByName({ ...body, gstin_registration_id: registrationId }, companyName)
}

/** The body without gstin_registration_id - the same object when it has none. */
export const withoutGstRegistrationId = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.hasOwn(body, 'gstin_registration_id')) return body
  return Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'gstin_registration_id'))
}

/** See the top. Used as `refuseForAllGst(id, message) ?? api.post(...)`. */
export const refuseForAllGst = (registrationId, message) => (registrationId === '' ? Promise.reject(new Error(message)) : null)
