/**
 * The user's companies, and the one they are working in - the app's ONE
 * source of truth for both.
 *
 * WHY THIS IS IN THE STORE
 * The company decides what every other screen is about: bank details, ledgers
 * and products all belong to one company. It is loaded once here, by
 * AppLayout (and reloaded by anything that changes it - the header's Tally
 * Refresh, a company switch, an add or delete), and read wherever needed:
 *
 *   const { activeCompany, activeCompanyName, activeCompanyId, allCompanies } =
 *     useActiveCompany()                      // @/Hooks/useActiveCompany
 *
 *   const companyId = useSelector(selectActiveCompanyId)   // or one value
 *
 * TWO RULES FOR "ACTIVE", NEVER MIXED (selectActiveCompanyRule)
 *
 *   Tally + Gold      the company the user picked in the header. Its
 *                     company_id is kept in secure storage (and mirrored in
 *                     `storedCompanyId` below so screens re-render); the
 *                     API's is_active is ignored.
 *   every sub user    the same, whatever their ERP or plan. Their pick is
 *                     also settled as each list arrives: an only company is
 *                     picked for them, and one they no longer have is
 *                     forgotten (findSubUserActiveCompany)
 *   everyone else     the company the API marks is_active === true
 *   (Silver too)
 *
 * Every value above is derived from the list by getActiveCompanyInfo
 * (companyService). Nothing matched means no active company (null) - never
 * the first in the list.
 *
 * For the is_active rule, storage only mirrors the active company_id for
 * authService's `activecompanyid` request header (useActiveCompanyStorageSync).
 * For Gold, only the user's pick writes it; for a sub user, their pick and
 * the settling above.
 */

import { createAsyncThunk, createSelector, createSlice } from '@reduxjs/toolkit'

import { ENV } from '@/Config/env'
import { QUERY } from '@/Constants/queryKeys'
import { invalidateQueries } from '@/Library/queryCache'
import {
  getActiveCompanyId,
  getActiveGstRegistrationIds,
  isSubUserSession,
  setActiveGstRegistrationId,
} from '@/Library/secureStorage'
import {
  ACTIVE_COMPANY_RULE,
  findSubUserActiveCompany,
  getActiveCompanyInfo,
  getUserCompanies,
  rememberSelectedCompany,
} from '@/Services/Company/companyService'
import {
  ALL_GST_REGISTRATIONS,
  describeGstSelection,
  getGstRegistrations,
  isAllGstPick,
  pickGstRegistration,
  registrationKey,
} from '@/Services/Company/gstRegistrationService'
import {
  selectErp,
  selectIsGoldTally,
  selectIsSubUser,
  selectProfile,
  selectProfileStatus,
  selectTallyCategory,
} from '@/Store/Slices/profileSlice'

/** A browser-console line about the company list (ENV.DEBUG_LOGS). */
const debug = (...args) => {
  if (ENV.DEBUG_LOGS) console.log('[Company List]', ...args)
}

/** A browser-console line about the active company (ENV.DEBUG_LOGS). */
const companyDebug = (...args) => {
  if (ENV.DEBUG_LOGS) console.log('[Company]', ...args)
}

/* ------------------------------------------------------------------ */
/* 1. Loading the companies                                           */
/* ------------------------------------------------------------------ */

/**
 * POST tally/user-companies-list/  with the signed-in user's email.
 *
 *   dispatch(fetchCompanies())                  load them once
 *   dispatch(fetchCompanies({ force: true }))   reload on purpose
 *
 * Like fetchProfile, this can be dispatched as often as a screen likes: the
 * `condition` below stops a second request while one is already in flight,
 * or once the list is in the store. See the longer note in profileSlice for
 * why a check inside useEffect cannot do that job.
 *
 * A reload on purpose means the companies may have changed, so the Company
 * Details table's own list (tally/company-details/) is read again with it -
 * at once when it is on screen, otherwise when it is next opened.
 */
export const fetchCompanies = createAsyncThunk(
  'company/fetch',
  async (arg, { getState, requestId, rejectWithValue, fulfillWithValue }) => {
    if (arg?.force) invalidateQueries(QUERY.COMPANY_DETAILS, { refetchActive: true })
    try {
      const companies = await getUserCompanies()
      debug('Response:', companies)

      // The active company is NOT decided here: it depends on the profile
      // (Gold or not), which may still be loading. The selectors below work
      // it out, and useActiveCompanyStorageSync logs it whenever it changes.
      // Nothing is written to storage here for a main user either, so a
      // reload can never overwrite a Gold user's pick.
      //
      // A sub user's rule needs no profile, so theirs IS settled here. Storage
      // (the request header) is written before the list reaches the store, and
      // the store takes the list and the id in one step - so no screen can see
      // the new company and send a request for the old one.
      const superseded = getState().company.latestRequestId !== requestId
      if (!isSubUserSession() || superseded) return companies

      const company = findSubUserActiveCompany(companies, getState().company.storedCompanyId)
      rememberSelectedCompany(company)
      return fulfillWithValue(companies, { storedCompanyId: company?.company_id ?? null })
    } catch (error) {
      // `error.message` is already the backend's own text (see authService).
      console.error('[Company List] Failed:', error)
      return rejectWithValue(error.message)
    }
  },
  {
    // Who is signed in, read from storage as each load starts.
    getPendingMeta: () => ({ subUser: isSubUserSession() }),
    condition: (arg, { getState }) => {
      if (arg?.force) return true

      const { status, subUser } = getState().company
      // Somebody else signed in over this session, without a page reload, and
      // only one of the two is a sub user: the list and its rule are not theirs.
      if (subUser !== isSubUserSession()) return true
      return status !== 'loading' && status !== 'succeeded'
    },
  },
)

/* ------------------------------------------------------------------ */
/* 2. The slice                                                       */
/* ------------------------------------------------------------------ */

/** A fresh state. A function, so the stored id is read at the time, not at import. */
const createInitialState = () => ({
  // Every company the user has, as the API returned them. Empty until loaded.
  companies: [],
  // The company_id a sub user or Gold user picked - read from secure storage
  // on start (so a reload restores it), and updated with storage by
  // selectStoredCompany (and, for a sub user, fetchCompanies). Only the
  // STORED rule reads it.
  storedCompanyId: getActiveCompanyId(),
  // Whether the signed-in user is a sub user - the role saved at sign-in,
  // read again as each load starts (a sign-in does not reload the page).
  subUser: isSubUserSession(),
  // The GST registration picked in each company - { [company_id]:
  // gstin_registration_id, '' for All } - read from secure storage on start and
  // changed with it by selectGstRegistration / selectAllGstRegistrations. Never the company's own id: see
  // selectActiveGstRegistration for how it is checked before use.
  storedGstRegistrationIds: getActiveGstRegistrationIds(),
  // 'idle' | 'loading' | 'succeeded' | 'failed'
  status: 'idle',
  // The message to display when status is 'failed'.
  error: null,
  // The newest request. An older reload that answers late is ignored, so a
  // stale list can never replace a fresher one.
  latestRequestId: null,
})

const companySlice = createSlice({
  name: 'company',
  initialState: createInitialState,

  reducers: {
    /**
     * The user switched company in the header (Intelligere).
     *
     * Marks that company `is_active` - and every other one not - exactly as
     * the backend's switch call does, so the whole app moves at once. The
     * picker then reloads the list to confirm it from the backend, and puts
     * the previous company back with this same action if the switch fails.
     *
     * Takes a company_id (or null for "none").
     */
    markActiveCompany: (state, action) => {
      state.companies.forEach((company) => {
        company.is_active = company.company_id === action.payload
      })
    },

    /**
     * The id kept in secure storage changed. Dispatched by selectStoredCompany,
     * which writes storage first - use that, not this.
     */
    storedCompanyChanged: (state, action) => {
      state.storedCompanyId = action.payload ?? null
    },

    /**
     * The GST registration picked in one company changed - { companyId,
     * registrationId } ('' is All; null forgets it). Dispatched by selectGstRegistration,
     * which writes storage first - use that, not this. Other companies' picks,
     * and the company selection itself, are not touched.
     */
    storedGstRegistrationChanged: (state, action) => {
      const { companyId, registrationId } = action.payload ?? {}
      if (companyId === null || companyId === undefined) return
      const next = { ...state.storedGstRegistrationIds }
      if (registrationId === null || registrationId === undefined) delete next[String(companyId)]
      else next[String(companyId)] = registrationId
      state.storedGstRegistrationIds = next
    },

    /** Every company's pick replaced at once - by the storage sync, after it wrote storage. */
    storedGstRegistrationIdsReplaced: (state, action) => {
      const picks = action.payload
      state.storedGstRegistrationIds = picks && typeof picks === 'object' && !Array.isArray(picks) ? { ...picks } : {}
    },

    /**
     * A company was deleted: take it out of the list straight away, so it is
     * not left on screen while the reload that follows is on its way. If it
     * was the active company, there is none until that reload says otherwise.
     */
    removeCompany: (state, action) => {
      state.companies = state.companies.filter((company) => company.company_id !== action.payload)
    },

    // Called on logout, so the next user never sees the last one's companies.
    clearCompanies: () => ({ ...createInitialState(), storedCompanyId: null, storedGstRegistrationIds: {} }),
  },

  extraReducers: (builder) => {
    builder
      .addCase(fetchCompanies.pending, (state, action) => {
        state.status = 'loading'
        state.error = null
        state.latestRequestId = action.meta.requestId
        // Into or out of a sub user's session (see the condition above):
        // nothing of the last one is kept. A main user's stored id is left to
        // the main user's own rules.
        if (state.subUser !== action.meta.subUser) {
          state.subUser = action.meta.subUser
          state.companies = []
          if (action.meta.subUser) state.storedCompanyId = null
        }
      })
      .addCase(fetchCompanies.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestRequestId) return
        state.status = 'succeeded'
        state.companies = action.payload
        // A sub user's only - see fetchCompanies.
        if (action.meta.storedCompanyId !== undefined) state.storedCompanyId = action.meta.storedCompanyId
      })
      .addCase(fetchCompanies.rejected, (state, action) => {
        if (action.meta.requestId !== state.latestRequestId) return
        state.status = 'failed'
        state.error = action.payload || 'Could not load your companies.'
      })
  },
})

export const {
  markActiveCompany,
  storedCompanyChanged,
  storedGstRegistrationChanged,
  storedGstRegistrationIdsReplaced,
  removeCompany,
  clearCompanies,
} = companySlice.actions
export default companySlice.reducer

/**
 * A sub user or a Gold Tally user picked a company in the header.
 *
 * Replaces the id in secure storage (there is only ever one), then tells the
 * store - so every screen reading the active company moves to it at once, and
 * a reload comes back to it.
 */
export const selectStoredCompany = (company) => (dispatch) => {
  const companyId = company?.company_id ?? null

  companyDebug('Company changed:', company)
  companyDebug('Previous stored Active Company ID:', getActiveCompanyId())
  rememberSelectedCompany(company)
  companyDebug('New Active Company ID:', companyId)

  dispatch(storedCompanyChanged(companyId))
}

/**
 * The user picked a GST registration (a branch) of the company they are in.
 *
 * Only the registration changes: the company, its company_id and everything
 * read from it (modules, permissions, Tally) stay as they are, and nothing is
 * fetched. Storage first, then the store, as for a company pick.
 *
 * `registration` must be one of `company`'s (getGstRegistrations) - a key
 * that is not is refused, so a registration can never be carried over to a
 * company it does not belong to.
 */
export const selectGstRegistration = (company, registration) => (dispatch) => {
  const companyId = company?.company_id ?? null
  if (companyId === null || !registration) return
  const key = registrationKey(registration)
  if (!getGstRegistrations(company).some((entry) => registrationKey(entry) === key)) return

  const registrationId = registration.gstin_registration_id
  companyDebug('GST registration changed:', { companyId, registrationId })
  setActiveGstRegistrationId(companyId, registrationId)
  dispatch(storedGstRegistrationChanged({ companyId, registrationId }))
}

/**
 * The user picked All in the header: the whole company, no one registration.
 * Stored for that company like a registration's id, as '' - so it comes back
 * after a reload and on returning to the company. Only a company with several
 * registrations has All (isAllGstPick). Never a sub user: All is the whole
 * company, registrations not given to them included.
 */
export const selectAllGstRegistrations = (company) => (dispatch, getState) => {
  const companyId = company?.company_id ?? null
  if (getState().company?.subUser === true) return
  if (companyId === null || !isAllGstPick(getGstRegistrations(company), ALL_GST_REGISTRATIONS)) return
  companyDebug('GST registration changed:', { companyId, registrationId: 'All' })
  setActiveGstRegistrationId(companyId, ALL_GST_REGISTRATIONS)
  dispatch(storedGstRegistrationChanged({ companyId, registrationId: ALL_GST_REGISTRATIONS }))
}

/* ------------------------------------------------------------------ */
/* 3. Selectors                                                       */
/* ------------------------------------------------------------------ */

export const selectCompanyStatus = (state) => state.company.status
export const selectCompanyError = (state) => state.company.error

/** Every company, exactly as the API returned them. */
export const selectAllCompanies = (state) => state.company.companies

/** The company_id a sub user or Gold user picked (from secure storage), or null. */
export const selectStoredCompanyId = (state) => state.company.storedCompanyId

/**
 * Which rule decides the active company - see ACTIVE_COMPANY_RULE.
 *
 * A sub user's rule comes from their role alone, so it is known at once.
 *
 * Otherwise UNKNOWN only while the profile is still on its way: a Gold user must not be
 * shown the is_active company first. If the profile could not be loaded, the
 * is_active rule is used, as before.
 */
export const selectActiveCompanyRule = (state) => {
  if (selectIsSubUser(state)) return ACTIVE_COMPANY_RULE.STORED
  if (selectIsGoldTally(state)) return ACTIVE_COMPANY_RULE.STORED
  if (selectProfile(state)) return ACTIVE_COMPANY_RULE.IS_ACTIVE

  const status = selectProfileStatus(state)
  return status === 'failed' ? ACTIVE_COMPANY_RULE.IS_ACTIVE : ACTIVE_COMPANY_RULE.UNKNOWN
}

/**
 * { activeCompany, activeCompanyName, activeCompanyId, allCompanies }
 *
 * Memoised: the same object comes back until the list, the rule or the stored
 * id changes, so a component reading it does not re-render for nothing.
 */
export const selectActiveCompanyInfo = createSelector(
  [selectAllCompanies, selectActiveCompanyRule, selectStoredCompanyId],
  (companies, rule, storedCompanyId) => getActiveCompanyInfo(companies, { rule, storedCompanyId }),
)

/** What the console log of the active company needs, in one place. */
export const selectCompanyDebugInfo = createSelector(
  [selectErp, selectTallyCategory, selectIsGoldTally, selectActiveCompanyRule, selectStoredCompanyId],
  (erp, tallyCategory, isGoldTally, rule, storedCompanyId) => ({
    erp,
    tallyCategory,
    isGoldTally,
    rule,
    storedCompanyId,
  }),
)

/** The whole record of the company with `is_active: true`, or null. */
export const selectActiveCompany = (state) => selectActiveCompanyInfo(state).activeCompany

/** Its `comp_name`, or '' when there is no active company. */
export const selectActiveCompanyName = (state) => selectActiveCompanyInfo(state).activeCompanyName

/**
 * Its `company_id`, or null - what an API call about "this company" needs.
 * Null also while the list is still loading, which is the signal a screen
 * uses to wait before fetching its own data.
 */
export const selectActiveCompanyId = (state) => selectActiveCompanyInfo(state).activeCompanyId

/* ------------------------------------------------------------------ */
/* 4. The GST registration being worked in                            */
/* ------------------------------------------------------------------ */

/** { [company_id]: gstin_registration_id } - each company's stored pick. */
export const selectStoredGstRegistrationIds = (state) => state.company.storedGstRegistrationIds

/**
 * The active company's valid GST registrations (deleted ones left out, the
 * old company shape read as one) - see getGstRegistrations. [] with no
 * active company. Always for the ACTIVE company, so a switch of company
 * leaves nothing of the last one's.
 */
export const selectActiveGstRegistrations = createSelector([selectActiveCompany], (company) =>
  getGstRegistrations(company),
)

/** Whether the user picked All in the active company - see isAllGstPick. */
export const selectIsAllGstSelected = (state) =>
  isAllGstPick(selectActiveGstRegistrations(state), selectStoredGstRegistrationIds(state)?.[String(selectActiveCompanyId(state))])

/**
 * The registration being worked in, or null when the company has none - or
 * while All is picked (selectIsAllGstSelected tells the two apart):
 * the one stored for THIS company if it is still one of its registrations,
 * else its first (pickGstRegistration). A stored id is never looked up in
 * another company's list.
 */
export const selectActiveGstRegistration = createSelector(
  [selectActiveGstRegistrations, selectActiveCompanyId, selectStoredGstRegistrationIds],
  (registrations, companyId, storedIds) =>
    pickGstRegistration(registrations, companyId === null ? null : storedIds?.[String(companyId)]),
)

/** Its gstin_registration_id - '' for All, null for none and for an old-shape company. */
export const selectActiveGstRegistrationId = (state) =>
  selectIsAllGstSelected(state) ? ALL_GST_REGISTRATIONS : (selectActiveGstRegistration(state)?.gstin_registration_id ?? null)

/**
 * The company and the registration, side by side and never merged - see
 * describeGstSelection for the names. Memoised like selectActiveCompanyInfo.
 */
/**
 * The gstin_registration_id an API call for `companyId` is to carry - the
 * Ledger and Company Roles calls (Services/Company/activeGstRegistrationId):
 *
 *   the active company     its selected registration (selectActiveGstRegistrationId)
 *   another listed one     the registration it would open on: its stored pick if
 *                          still valid, else its first
 *   All picked in it       '' - sent as it is: the backend's company-wide flow
 *   unknown company, or an old-shape / no-registration one   null - the call
 *                          then goes without the key (the backend's company-wide flow)
 *
 * Never another company's id: it is looked up in that company's own list.
 */
export const selectGstRegistrationIdForCompany = (state, companyId) => {
  if (companyId === null || companyId === undefined || companyId === '') return null
  const company = selectAllCompanies(state).find((entry) => String(entry?.company_id) === String(companyId))
  if (isAllGstPick(getGstRegistrations(company), selectStoredGstRegistrationIds(state)?.[String(companyId)])) return ALL_GST_REGISTRATIONS
  return selectGstRegistrationForCompany(state, companyId)?.gstin_registration_id ?? null
}

/**
 * The registration itself that selectGstRegistrationIdForCompany takes its id
 * from - so a call that also sends that registration's GSTIN (Send to Tally)
 * reads both from the one entry. null for an unknown company, one with none,
 * or one with All picked.
 */
export const selectGstRegistrationForCompany = (state, companyId) => {
  if (companyId === null || companyId === undefined || companyId === '') return null
  if (String(selectActiveCompanyId(state)) === String(companyId)) return selectActiveGstRegistration(state)
  const company = selectAllCompanies(state).find((entry) => String(entry?.company_id) === String(companyId))
  if (!company) return null
  return pickGstRegistration(getGstRegistrations(company), selectStoredGstRegistrationIds(state)?.[String(companyId)])
}

/**
 * The same, for a call that names its company by `company_name` (the
 * inventory APIs): that company of the list - names are unique - and then
 * selectGstRegistrationIdForCompany. A name no listed company has: null.
 */
export const selectGstRegistrationIdForCompanyName = (state, companyName) => {
  const company = findCompanyByName(state, companyName)
  return company ? selectGstRegistrationIdForCompany(state, company.company_id) : null
}

const findCompanyByName = (state, companyName) => {
  const name = String(companyName ?? '').trim().toLowerCase()
  if (!name) return null
  return selectAllCompanies(state).find((entry) => String(entry?.comp_name ?? '').trim().toLowerCase() === name) ?? null
}

/** The registration itself, by the company's name (see selectGstRegistrationForCompany). */
export const selectGstRegistrationForCompanyName = (state, companyName) => {
  const company = findCompanyByName(state, companyName)
  return company ? selectGstRegistrationForCompany(state, company.company_id) : null
}

export const selectActiveGstInfo = createSelector(
  [selectActiveCompany, selectActiveGstRegistrations, selectActiveGstRegistration, selectIsAllGstSelected],
  (company, registrations, registration, allSelected) => describeGstSelection(company, registrations, registration, allSelected),
)
