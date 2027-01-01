/**
 * Everything about the company the user is working in.
 *
 * ------------------------------------------------------------------
 * A COMPANY IS IDENTIFIED BY `company_id`
 * ------------------------------------------------------------------
 * tally/user-companies-list/ returns each company as
 *
 *   { "company_id": 2, "comp_name": "...", "is_active": true, ...,
 *     "gstin_registration": [{ "gstin_registration_id": 7, "comp_gstin": "...", ... }] }
 *
 * (older backends: the GSTIN, address and portal fields on the company itself
 * - see gstRegistrationService, which reads both shapes).
 *
 * `company_id` is the one identifier the app uses for a company - to select
 * it, to store it, and in every request that is about it. There is no `id` on
 * these records; code that reads `company.id` is reading nothing. A GST
 * registration's gstin_registration_id is a different number and never
 * stands in for it.
 *
 * Where the selected company lives:
 *   Redux (companySlice)     the list, and which company is active
 *                            (getActiveCompanyInfo): is_active === true, or
 *                            for a sub user or Tally Gold the company_id the
 *                            user picked
 *   secureStorage            that company_id alone - that pick itself, and
 *                            the request header - see
 *                            setActiveCompanyId
 * Nothing else about a company is written to the browser.
 */

import { getEmail, getRole, isSubUserSession, setActiveCompanyId } from '@/Library/secureStorage'
import {
  getGstRegistrations,
  limitToAssignedGstRegistrations,
  stripCredentials,
} from '@/Services/Company/gstRegistrationService'
import { MULTIPART } from '@/Services/Global/apiHelpers'
import { api } from '@/Services/Global/apiService'
import { compareToToday, formatLongDate } from '@/Utils/date'

/* ------------------------------------------------------------------ */
/* The user's companies - the list the whole app works from            */
/* ------------------------------------------------------------------ */

/**
 * Fields the company endpoint sends that the frontend must never hold.
 *
 * tally/user-companies-list/ returns the e-invoice and e-way bill PORTAL
 * PASSWORDS - on the company itself (old shape) or on each of its GST
 * registrations (`gstin_registration`, new shape). No screen uses them, and a
 * password kept in the Redux store can be read by anyone with the page open
 * (Redux DevTools, a console, an error-reporting tool that snapshots state).
 * They are dropped here, as the reply is read, so they never reach the store.
 *
 * Only WHETHER each one was filled is kept - `filled_credentials`
 * ({ e_invoice_portal_password: true, ... }), never a value - so a screen can
 * tell that a portal is already authenticated (hasPortalCredentials,
 * gstPortalService) without the password itself.
 *
 * The registrations themselves are read by gstRegistrationService
 * (getGstRegistrations), never by a screen straight off the company.
 */
const withoutCredentials = (company) => {
  const kept = stripCredentials(company)
  if (Array.isArray(company.gstin_registration)) {
    kept.gstin_registration = company.gstin_registration.map((row) =>
      row && typeof row === 'object' ? stripCredentials(row) : row,
    )
  }
  return kept
}

/**
 * Pulls the list out of whatever shape came back. Shared by the company
 * endpoints below, which answer with the same kind of array.
 *
 * The endpoint returns a bare array today. Wrapping it in `{ data: [...] }`
 * or `{ results: [...] }` later is the sort of change that happens without
 * warning, so all three are accepted and anything else becomes an empty
 * list rather than a crash in the header.
 */
const toCompanyList = (response) => {
  const list = Array.isArray(response)
    ? response
    : Array.isArray(response?.data)
      ? response.data
      : Array.isArray(response?.results)
        ? response.results
        : []
  // A row with no company_id cannot be selected later, so it is no use in
  // the list. (`!= null` covers both null and undefined.)
  // A sub user's records keep only the GST registrations given to them
  // (their gstin_registration_id) - so the header, the stored pick and every
  // request that carries a gstin_registration_id can name no other.
  const subUser = isSubUserSession()
  return list
    .filter((company) => company && company.company_id != null)
    .map(withoutCredentials)
    .map((company) => (subUser ? limitToAssignedGstRegistrations(company) : company))
}

/**
 * POST tally/user-companies-list/  with  { email, role }
 *
 * The full company records of the signed-in user: name, GST, address, which
 * modules they have paid for, and - the field that matters most here -
 * `is_active`, the company the BACKEND says they are currently working in.
 *
 * This is the one list the dashboard modules read from. It is fetched once
 * into the store (see Store/Slices/companySlice) rather than by each screen
 * that needs a company id.
 *
 * The email is not passed in by the caller: it is read from storage, where
 * it was saved at sign-in, so no screen ever has to know it. It is still
 * accepted as an argument for the admin case of looking at somebody else.
 *
 * `role` is the signed-in user's own ("MainUser", ...), also saved at
 * sign-in. A session that has none stored - one begun before it was kept -
 * sends the email alone, as before, rather than a made-up role.
 */
const USER_COMPANIES_URL = 'tally/user-companies-list/'

/** Asks one of the two company lists for the signed-in user's companies. */
const requestCompanies = async (url, email) => {
  // Without an email the backend has nothing to look up, so the request is
  // not worth sending - an empty list reads the same to every caller.
  if (!email) return []

  const role = getRole()

  return toCompanyList(await api.post(url, role ? { email, role } : { email }))
}

export const getUserCompanies = (email = getEmail()) => requestCompanies(USER_COMPANIES_URL, email)

/**
 * POST tally/company-details/  with  { email, role }
 *
 * The same records as getUserCompanies, for DISPLAY only: the table on
 * Company Details (useCompanyDetailsList). Everything else - the active
 * company, the form, Edit and Delete - stays on tally/user-companies-list/.
 */
const COMPANY_DETAILS_URL = 'tally/company-details/'

export const getCompanyDetails = (email = getEmail()) => requestCompanies(COMPANY_DETAILS_URL, email)

/**
 * The company that should be selected by default.
 *
 * `is_active` is the backend's own answer to "which company is this user in",
 * and it is set by the switch call below - so it already carries the choice
 * the user made last time. It is searched for, never assumed to be first in
 * the list.
 *
 * Returns null when the backend has not marked one, which is a real state:
 * a brand new account with companies but none opened yet.
 */
export const findActiveCompany = (companies = []) =>
  companies.find((company) => company.is_active === true) ?? null

/**
 * How the active company is chosen. Decided from the profile (companySlice's
 * selectActiveCompanyRule) - never mixed:
 *
 *   IS_ACTIVE   a main user who is not Gold (Silver, Intelligere): the
 *               company the API marks is_active === true
 *   STORED      every sub user, and Tally + Gold: the company_id the user
 *               picked, kept in secure storage. is_active is ignored - it may be false for
 *               every company.
 *   UNKNOWN     the profile has not arrived yet, so neither rule can be
 *               trusted: no active company until it does
 */
export const ACTIVE_COMPANY_RULE = Object.freeze({
  IS_ACTIVE: 'is_active',
  STORED: 'stored',
  UNKNOWN: 'unknown',
})

/**
 * The company whose company_id matches `companyId`, or null. Compared as
 * text, so a stored "5" matches the API's 5. Never guesses another company.
 */
export const findCompanyById = (companies = [], companyId) => {
  if (companyId === null || companyId === undefined || companyId === '') return null
  return companies.find((company) => String(company.company_id) === String(companyId)) ?? null
}

/**
 * The company a SUB USER is in once their list has arrived, or null when they
 * have to pick one:
 *
 *   exactly one company   that one - there is nothing to pick
 *   several               the one they picked before, if it is still theirs
 *
 * is_active is not read: it is the OWNER's current company, not theirs.
 */
export const findSubUserActiveCompany = (companies = [], storedCompanyId = null) =>
  companies.length === 1 ? companies[0] : findCompanyById(companies, storedCompanyId)

/**
 * The ONE place the active company is worked out from the company list:
 *
 *   {
 *     activeCompany,       the whole record chosen by `rule`, or null
 *     activeCompanyName,   its comp_name, or ''
 *     activeCompanyId,     its company_id, or null
 *     allCompanies,        the list itself, untouched
 *   }
 *
 * `rule` is one of ACTIVE_COMPANY_RULE; `storedCompanyId` is only read for
 * STORED. A stored id that is not in the list gives null - the user has to
 * pick a company again.
 *
 * The store's selectors (companySlice) are built on this, so screens read
 * these four values from there rather than calling it themselves.
 */
export const getActiveCompanyInfo = (
  companies = [],
  { rule = ACTIVE_COMPANY_RULE.IS_ACTIVE, storedCompanyId = null } = {},
) => {
  const allCompanies = Array.isArray(companies) ? companies : []
  const activeCompany =
    rule === ACTIVE_COMPANY_RULE.STORED
      ? findCompanyById(allCompanies, storedCompanyId)
      : rule === ACTIVE_COMPANY_RULE.IS_ACTIVE
        ? findActiveCompany(allCompanies)
        : null

  return {
    activeCompany,
    activeCompanyName: activeCompany?.comp_name ?? '',
    activeCompanyId: activeCompany?.company_id ?? null,
    allCompanies,
  }
}

/**
 * Writes the chosen company to storage - the ONE place that does.
 *
 * Only its `company_id` is saved. apiService sends it as the
 * `activecompanyid` header. For sub users and Tally Gold users it is also
 * THE active company (read back on start - see companySlice); for everyone
 * else it only mirrors the is_active company. Nothing else is stored.
 *
 * Passing null forgets the selection.
 */
export const rememberSelectedCompany = (company) => {
  setActiveCompanyId(company?.company_id ?? null)
}

/* ------------------------------------------------------------------ */
/* Changing and removing a company (Company Details)                  */
/* ------------------------------------------------------------------ */

/*
 * The same URL as the list, with the method saying what to do - the pattern
 * the bank and ledger endpoints already follow:
 *
 *   POST    tally/user-companies-list/   list them        { email }
 *   PUT     tally/user-companies-list/   change one       { company_id, ...changed }
 *   DELETE  tally/user-companies-list/   remove one       { company_id }
 */

/**
 * Changes a company. The form sends its `company_id` and only the fields the
 * user actually edited; the company's name is never among them. A FormData
 * (one carrying files - the Seller step's logo / signature) goes as multipart.
 */
export const updateCompany = (payload) =>
  api.put(USER_COMPANIES_URL, payload, typeof FormData !== 'undefined' && payload instanceof FormData ? MULTIPART : undefined)

/**
 * Removes a company. A DELETE with a body goes under `data` for axios - see
 * deleteBank in bankService.
 */
export const deleteCompany = (companyId) =>
  api.delete(USER_COMPANIES_URL, { data: { company_id: companyId } })

/* ------------------------------------------------------------------ */
/* A company's GST registrations (branches)                           */
/* ------------------------------------------------------------------ */

/*
 * One endpoint, the method saying what to do - always with the COMPANY's
 * company_id, and, for an existing registration, its own
 * gstin_registration_id (never one standing in for the other):
 *
 *   POST    tally/company-gst-registration/   add      { company_id, comp_gstin, comp_branch_name, ... }
 *                                                       -> 201 { msg: "GST registration added successfully" }
 *   PUT     tally/company-gst-registration/   change   { company_id, gstin_registration_id, ...changed }
 *                                                       -> { msg: "GST registration updated successfully" }
 *   DELETE  tally/company-gst-registration/   remove   { company_id, gstin_registration_id }  (body)
 *                                                       -> { msg: "GST registration deleted successfully" }
 *
 * What the backend checks (tallyapp CompanyGSTRegistrationAPIView): the
 * company owner only; the GSTIN's format, state code and check digit; one PAN
 * for every GSTIN of the company (and its pan_no); a GSTIN no other
 * registration has; comp_state matching the GSTIN (filled from it when
 * empty); a 6-digit pincode for India; a SECOND registration only when the
 * company has multiple_gstin (set as it is created); never the last
 * registration deleted (it is a soft delete - is_deleted). state_code is the
 * backend's to set. A refusal is { msg } with 400 / 403 / 404, thrown by
 * apiService with that msg.
 *
 * Only the fields given are sent. The E-Invoice / E-Way Bill portal
 * usernames and passwords are never sent from here - they are saved by the
 * documents' own portal authentication (gstPortalService), and a field left
 * out is a field the backend leaves as it is.
 */
const GST_REGISTRATION_URL = 'tally/company-gst-registration/'

/** Adds a registration to the company. `fields`: the registration's fields, without ids. */
export const addGstRegistration = (companyId, fields) =>
  api.post(GST_REGISTRATION_URL, { ...fields, company_id: companyId })

/** Changes one registration of the company - only the fields given. */
export const updateGstRegistration = (companyId, registrationId, fields) =>
  api.put(GST_REGISTRATION_URL, { ...fields, company_id: companyId, gstin_registration_id: registrationId })

/** Removes one registration of the company (soft delete). Never the company itself. */
export const deleteGstRegistration = (companyId, registrationId) =>
  api.delete(GST_REGISTRATION_URL, { data: { company_id: companyId, gstin_registration_id: registrationId } })

/* ------------------------------------------------------------------ */
/* A company's plan, in words                                         */
/* ------------------------------------------------------------------ */

/**
 * What to call a company's current state, worked out from its flags and
 * dates rather than shown as raw true / false:
 *
 *   is_active                          -> Active
 *   is_paid, renewal date not passed   -> Paid
 *   is_paid, renewal date passed       -> Expired     (renewal lapsed)
 *   unpaid, trial date today or later  -> Free Trial
 *   unpaid, trial date passed          -> Expired
 *   unpaid, no trial date at all       -> Inactive
 *
 * `is_active: false` is NOT read as "expired" on its own: it only means this
 * is not the company the account is working in right now. Whether it has
 * run out is a question for the dates. A paid company never shows as a free
 * trial, whatever its trial date says.
 *
 * Dates are compared as whole days ("trial until 10 Sep" includes all of
 * 10 Sep). Returns { tone, label, detail }: `tone` picks the badge colour,
 * `detail` is the one-line reason, for a tooltip.
 *
 * `isActive` says whether this is the app's active company. Pass it from the
 * store (company_id === activeCompanyId) so a Tally Gold user's pick shows as
 * Active; left out, the company's own is_active flag is used.
 */
export const getCompanyStatus = (company, { isActive = company?.is_active === true } = {}) => {
  if (isActive) {
    return { tone: 'active', label: 'Active', detail: 'The company this account is working in' }
  }

  switch (getCompanyPlan(company)) {
    case COMPANY_PLAN.LAPSED:
      return { tone: 'expired', label: 'Expired', detail: `Renewal was due ${formatLongDate(company.renew_date)}` }
    case COMPANY_PLAN.PAID:
      return {
        tone: 'paid',
        label: 'Paid',
        detail: compareToToday(company.renew_date) !== null ? `Paid until ${formatLongDate(company.renew_date)}` : 'Paid',
      }
    case COMPANY_PLAN.TRIAL:
      return { tone: 'trial', label: 'Free Trial', detail: `Free trial until ${formatLongDate(company.free_trial_date)}` }
    case COMPANY_PLAN.TRIAL_ENDED:
      return { tone: 'expired', label: 'Expired', detail: `Free trial ended ${formatLongDate(company.free_trial_date)}` }
    default:
      return { tone: 'inactive', label: 'Inactive', detail: 'Not paid, and no trial period on record' }
  }
}

/**
 * Where a company's main plan stands - the one reading of its plan flags and
 * dates, shared by the status above and by what the plan allows (premium
 * features: Services/Payment/subscriptionService).
 *
 *   PAID          is_paid, and the renewal date (if any) is today or later
 *   LAPSED        is_paid, but the renewal date has passed
 *   TRIAL         not paid, the free trial runs today or later
 *   TRIAL_ENDED   not paid, the free trial has ended
 *   NONE          not paid, and no trial on record
 */
export const COMPANY_PLAN = Object.freeze({
  PAID: 'paid',
  LAPSED: 'lapsed',
  TRIAL: 'trial',
  TRIAL_ENDED: 'trial-ended',
  NONE: 'none',
})

export const getCompanyPlan = (company) => {
  if (company?.is_paid === true) {
    const renewal = compareToToday(company.renew_date)
    return renewal !== null && renewal < 0 ? COMPANY_PLAN.LAPSED : COMPANY_PLAN.PAID
  }
  const trial = compareToToday(company?.free_trial_date)
  if (trial === null) return COMPANY_PLAN.NONE
  return trial >= 0 ? COMPANY_PLAN.TRIAL : COMPANY_PLAN.TRIAL_ENDED
}

/* ------------------------------------------------------------------ */
/* Intelligere companies                                              */
/* ------------------------------------------------------------------ */

/**
 * The companies of an Intelligere user - the list behind the picker in the
 * header, and the form behind the Add company button next to it.
 *
 * ONE endpoint does all three jobs:
 *
 *   GET   tally/intelligere-company-create/   list them
 *   POST  tally/intelligere-company-create/   add one
 *   PUT   tally/intelligere-company-create/   make one the active company
 *
 * Both the GET and the POST answer with the WHOLE list, so after adding a
 * company there is no second call to make - the reply is the new list.
 *
 * A company looks like this:
 *
 *   {
 *     "id": 113,                     <- this endpoint's own row number
 *     "company_id": 418,             <- what the rest of the app calls it
 *     "comp_name": "ABC Traders",
 *     "gst_no": "24AAAAA0000A1Z5",
 *     "mobile_no": "9876543210",
 *     "comp_address": null,          <- may be null OR "" - both mean empty
 *     "pincode": null,
 *     "comp_state": null
 *   }
 *
 * Only Intelligere users have any of this. The header decides whether to
 * show it at all, using selectIsIntelligereErp from the profile slice.
 */

const INTELLIGERE_COMPANY_URL = 'tally/intelligere-company-create/'

/**
 * Every company this user has, as this endpoint sees them.
 *
 * NOT what fills the header any more - the picker and the dashboard modules
 * both read the store, which is filled by getUserCompanies() above because
 * that reply carries `is_active` and the rest of the company record. This is
 * kept for the Add company flow's endpoint, which is the same URL.
 */
export const listIntelligereCompanies = async () =>
  toCompanyList(await api.get(INTELLIGERE_COMPANY_URL))

/**
 * Adds a company, and hands back the full list that comes with the reply.
 *
 * The caller passes exactly the six fields the backend asks for; validating
 * them is the form's job, not this file's.
 */
export const createIntelligereCompany = async (payload) =>
  toCompanyList(await api.post(INTELLIGERE_COMPANY_URL, payload))

/**
 * Switches the user into a company.
 *
 * Only three fields go up: the company, identified by its `company_id` (sent
 * under the field name `id`, which is what this endpoint's PUT reads), and
 * the name and GST number the backend uses to confirm it is the company the
 * screen thinks it is.
 *
 * The chosen company_id is also written to storage, because every API call
 * sends it as the `activecompanyid` header (see authService).
 */
export const selectIntelligereCompany = async (company) => {
  const response = await api.put(INTELLIGERE_COMPANY_URL, {
    id: company.company_id,
    comp_name: company.comp_name,
    // The two company endpoints name the GST field differently
    // (`gst_no` here, `comp_gstin` in tally/user-companies-list/), so either
    // shape can be handed to this function. A company with GST registrations
    // sends its first one's - the switch is about the company, not a branch.
    gst_no: company.gst_no ?? getGstRegistrations(company)[0]?.comp_gstin ?? '',
  })

  // Same helper the store uses, so the id is only ever written one way.
  rememberSelectedCompany(company)

  return response
}
