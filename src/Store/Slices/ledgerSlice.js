/**
 * The ledgers of the company the user is working in, and the groups they
 * belong to.
 *
 * The same shape as bankSlice, for the same reason: the list used to be
 * fetched by the Ledger Details component, so it was fetched again on every
 * mount. Here it is fetched once and read with a selector:
 *
 *   const ledgers = useSelector(selectLedgers)
 *   const groups = useSelector(selectLedgerGroups)
 *
 * See the note at the top of bankSlice for why the `condition` on each thunk
 * is what makes "a re-render is not a request" true.
 *
 * The two lists are kept apart on purpose: ledgers belong to ONE company and
 * are reloaded when it changes, while the groups are the same for everybody
 * and are fetched once per session.
 *
 * Multi-GSTIN: the ledgers (and Tally's groups) are those of the company's
 * selected GST registration plus its company-level ones, so each list is
 * kept with the registration it was read for too - another registration is
 * another list, read again (useGstScopedReload, mounted by AppLayout, does
 * it when the header's branch changes). A late answer for an older company /
 * registration is dropped.
 */

import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'

import { LEDGER_GROUP_SOURCE, getLedgerGroups, getLedgers } from '@/Services/Ledger/ledgerService'
import { selectIsIntelligereErp, selectIsTallyErp } from '@/Store/Slices/profileSlice'
import { selectActiveCompanyId, selectGstRegistrationIdForCompany } from '@/Store/Slices/companySlice'

/** The registration id as kept here - null for none. */
const registrationOf = (state, companyId) => selectGstRegistrationIdForCompany(state, companyId) ?? null
const sameRegistration = (a, b) => String(a ?? '') === String(b ?? '')

/* ------------------------------------------------------------------ */
/* 1. The ledgers                                                     */
/* ------------------------------------------------------------------ */

/**
 *   dispatch(fetchLedgers({ companyId }))                load it if needed
 *   dispatch(fetchLedgers({ companyId, force: true }))   reload after a save
 */
export const fetchLedgers = createAsyncThunk(
  'ledger/fetch',
  async ({ companyId }, { getState, requestId, rejectWithValue }) => {
    // Read now, with the request (the same value its pending meta carries).
    const registrationId = registrationOf(getState(), companyId)
    try {
      const items = await getLedgers(companyId, registrationId)
      return { items, companyId, registrationId, requestId }
    } catch (error) {
      // `error.message` is already the backend's own text (see authService).
      return rejectWithValue(error.message)
    }
  },
  {
    condition: ({ companyId, force } = {}, { getState }) => {
      if (!companyId) return false

      const state = getState()
      const registrationId = registrationOf(state, companyId)
      const { status, companyId: loadedFor, registrationId: loadedRegistration, loadingCompanyId, loadingRegistrationId } = state.ledger

      // Already asking for exactly this list.
      if (status === 'loading' && loadingCompanyId === companyId && sameRegistration(loadingRegistrationId, registrationId)) return false
      if (force) return true

      // Already have this company's (and registration's) ledgers - asking again is wasted.
      return !(status === 'succeeded' && loadedFor === companyId && sameRegistration(loadedRegistration, registrationId))
    },
    getPendingMeta: ({ arg }, { getState }) => ({ registrationId: registrationOf(getState(), arg?.companyId) }),
  },
)

/* ------------------------------------------------------------------ */
/* 2. The ledger groups                                               */
/* ------------------------------------------------------------------ */

/**
 * The groups behind the form's dropdown - and behind the Group column,
 * because a ledger row carries only the group's ID.
 *
 * Reference data: the same for every company, so it is fetched once per
 * session and shared by the table and the form rather than being asked for
 * each time the form opens.
 *
 * The endpoint follows the ERP (selectLedgerGroupSource): Tally reads
 * tally/ledger_groups/, Intelligere tally/intelligere_group_list/. Until the
 * profile says which, nothing is requested; the groups are fetched again only
 * when the ERP - and so the source - changes.
 *
 * Tally's groups belong to a company (POST { company_id }), so for Tally they
 * also wait for the active company and are fetched again when it changes
 * (selectLedgerGroupCompanyId). Intelligere's do not depend on it.
 */
export const fetchLedgerGroups = createAsyncThunk(
  'ledger/fetchGroups',
  async (_, { getState, rejectWithValue }) => {
    try {
      const state = getState()
      return await getLedgerGroups(
        selectLedgerGroupSource(state),
        selectLedgerGroupCompanyId(state),
        selectLedgerGroupRegistrationId(state),
      )
    } catch (error) {
      return rejectWithValue(error.message)
    }
  },
  {
    condition: (arg, { getState }) => {
      const state = getState()
      const source = selectLedgerGroupSource(state)
      if (!source) return false
      const companyId = selectLedgerGroupCompanyId(state)
      if (source === LEDGER_GROUP_SOURCE.TALLY && !companyId) return false
      if (arg?.force) return true

      const { groupsStatus, groupsSource, groupsCompanyId, groupsRegistrationId } = state.ledger
      if (groupsSource !== source || groupsCompanyId !== companyId) return true
      if (!sameRegistration(groupsRegistrationId, selectLedgerGroupRegistrationId(state))) return true
      return groupsStatus !== 'loading' && groupsStatus !== 'succeeded'
    },
    // Which endpoint (and, for Tally, company) this request is for.
    getPendingMeta: (_, { getState }) => ({
      source: selectLedgerGroupSource(getState()),
      companyId: selectLedgerGroupCompanyId(getState()),
      registrationId: selectLedgerGroupRegistrationId(getState()),
    }),
  },
)

/* ------------------------------------------------------------------ */
/* 3. The slice                                                       */
/* ------------------------------------------------------------------ */

const initialState = {
  items: [],
  companyId: null,
  // The GST registration the items were read for (null: none / old shape).
  registrationId: null,
  status: 'idle', // 'idle' | 'loading' | 'succeeded' | 'failed'
  error: null,
  // The newest ledger request and what it is for - a late answer from an
  // older one is dropped.
  requestId: null,
  loadingCompanyId: null,
  loadingRegistrationId: null,

  groups: [],
  groupsStatus: 'idle',
  groupsError: null,
  // The source (ERP) of the newest groups request, and that request - a
  // late answer from an older one is ignored.
  groupsSource: null,
  groupsCompanyId: null,
  groupsRegistrationId: null,
  groupsRequestId: null,
}

const ledgerSlice = createSlice({
  name: 'ledger',
  initialState,

  reducers: {
    // Called on logout, so the next user never sees the last one's ledgers.
    clearLedgers: () => initialState,
  },

  extraReducers: (builder) => {
    builder
      // ---- the ledgers ----
      .addCase(fetchLedgers.pending, (state, action) => {
        const companyId = action.meta.arg?.companyId ?? null
        const registrationId = action.meta.registrationId ?? null
        // Another company or registration: the rows held are not its - none shown meanwhile.
        if (state.companyId !== companyId || !sameRegistration(state.registrationId, registrationId)) state.items = []
        state.status = 'loading'
        state.error = null
        state.requestId = action.meta.requestId
        state.loadingCompanyId = companyId
        state.loadingRegistrationId = registrationId
      })
      .addCase(fetchLedgers.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.requestId) return
        state.status = 'succeeded'
        state.items = action.payload.items
        state.companyId = action.payload.companyId
        state.registrationId = action.payload.registrationId ?? null
      })
      .addCase(fetchLedgers.rejected, (state, action) => {
        if (action.meta.requestId !== state.requestId) return
        state.status = 'failed'
        // The rows already in the store are left alone - see bankSlice.
        state.error = action.payload || 'Could not load ledgers.'
      })

      // ---- the groups ----
      .addCase(fetchLedgerGroups.pending, (state, action) => {
        // Another ERP or company: the old groups are not this one's.
        if (
          state.groupsSource !== action.meta.source ||
          state.groupsCompanyId !== action.meta.companyId ||
          !sameRegistration(state.groupsRegistrationId, action.meta.registrationId)
        ) {
          state.groups = []
        }
        state.groupsStatus = 'loading'
        state.groupsError = null
        state.groupsSource = action.meta.source
        state.groupsCompanyId = action.meta.companyId
        state.groupsRegistrationId = action.meta.registrationId ?? null
        state.groupsRequestId = action.meta.requestId
      })
      .addCase(fetchLedgerGroups.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.groupsRequestId) return
        state.groupsStatus = 'succeeded'
        state.groups = action.payload
      })
      .addCase(fetchLedgerGroups.rejected, (state, action) => {
        if (action.meta.requestId !== state.groupsRequestId) return
        state.groupsStatus = 'failed'
        state.groupsError = action.payload || 'Could not load ledger groups.'
      })
  },
})

export const { clearLedgers } = ledgerSlice.actions
export default ledgerSlice.reducer

/* ------------------------------------------------------------------ */
/* 4. Selectors                                                       */
/* ------------------------------------------------------------------ */

export const selectLedgers = (state) => state.ledger.items
export const selectLedgerStatus = (state) => state.ledger.status
export const selectLedgerError = (state) => state.ledger.error
/** Which company the ledgers in the store belong to - see BankDetails. */
export const selectLedgersCompanyId = (state) => state.ledger.companyId
/** Which GST registration they were read for (null: none / old shape). */
export const selectLedgersRegistrationId = (state) => state.ledger.registrationId

export const selectLedgerGroups = (state) => state.ledger.groups

/** Which endpoint the groups come from for this ERP, or null until it is known. */
export function selectLedgerGroupSource(state) {
  if (selectIsTallyErp(state)) return LEDGER_GROUP_SOURCE.TALLY
  if (selectIsIntelligereErp(state)) return LEDGER_GROUP_SOURCE.INTELLIGERE
  return null
}

/** The company the groups are for: Tally's active company, null otherwise. */
export function selectLedgerGroupCompanyId(state) {
  return selectLedgerGroupSource(state) === LEDGER_GROUP_SOURCE.TALLY
    ? selectActiveCompanyId(state)
    : null
}
/** Tally's groups' GST registration: the selected one of that company, null otherwise. */
export function selectLedgerGroupRegistrationId(state) {
  const companyId = selectLedgerGroupCompanyId(state)
  return companyId === null ? null : registrationOf(state, companyId)
}
export const selectLedgerGroupsStatus = (state) => state.ledger.groupsStatus
export const selectLedgerGroupsError = (state) => state.ledger.groupsError
