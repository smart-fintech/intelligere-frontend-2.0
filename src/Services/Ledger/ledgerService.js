/**
 * The ledgers of the company the user is working in.
 *
 * Every ledger URL in the project is written here and nowhere else, so a
 * screen calls a named function and never an endpoint:
 *
 *   import { getLedgers, createLedger } from '@/Services/Ledger/ledgerService'
 *
 *   const ledgers = await getLedgers(companyId)
 *   await createLedger({ ... })
 *
 * Nothing in this file catches an error or shows a message. The shared axios
 * setup (see Services/Global/apiService) has already turned a failure into a plain
 * Error carrying the backend's own text, so the screen that made the call
 * writes one `catch` and shows `error.message`.
 *
 * ------------------------------------------------------------------
 * ONE URL DOES FOUR JOBS - AND THE LIST IS A **POST**
 * ------------------------------------------------------------------
 *   POST    tally/create-ledger/   list them   { company_id, gstin_registration_id? (not Tally) }
 *   POST    tally/create-ledger/   add one     the whole ledger + gstin_registration_id? (not Tally)
 *   PUT     tally/create-ledger/   change one  { ledger_obj_id, company_id, gstin_registration_id?, ...changed }
 *   DELETE  tally/create-ledger/   remove one  { ledger_obj_id, company_id, gstin_registration_id?, delete: true }
 *
 * Listing and creating are the same method on the same URL; only the body
 * tells them apart - a body with just `company` is a query, a full one is a
 * new ledger. That is why they are two named functions here: no screen
 * should have to remember which shape means what.
 *
 * and the fifth fills the Ledger Group dropdown:
 *
 *   GET     tally/intelligere_group_list/
 *
 * ------------------------------------------------------------------
 * MULTI-GSTIN - gstin_registration_id
 * ------------------------------------------------------------------
 * The tally/create-ledger/ calls carry the selected GST registration of that
 * company (Services/Company/activeGstRegistrationId), next to - never instead
 * of - company_id. The backend then lists that registration's ledgers AND the
 * company-level ones, files a new ledger under it, and changes or deletes
 * only a ledger of it or of the company. A company with no registration (old
 * shape) sends no key - the company-wide flow, as before.
 *
 * Except (user's decision, 2026-12-15):
 *   tally/ledger_groups/          never sends it, for any user
 *   POST tally/create-ledger/     (list and add) not for a Tally user -
 *                                 tallyLedgerBody; PUT and DELETE unchanged
 */

import { ERP, getEmail, getERP } from '@/Library/secureStorage'
import { api } from '@/Services/Global/apiService'
import { toList } from '@/Services/Global/apiHelpers'

import { appPlatform, withAppPlatform } from '@/Services/Auth/tallyWriteTarget'
import { gstRegistrationIdFor, withGstRegistrationId, withoutGstRegistrationId } from '@/Services/Company/activeGstRegistrationId'
const LEDGER_URL = 'tally/create-ledger/'
const LEDGER_DELETEALL_URL = 'tally/delete_all_ledger/'
const GROUP_LIST_URL = 'tally/intelligere_group_list/'
const TALLY_GROUP_LIST_URL = 'tally/ledger_groups/'

/** A POST tally/create-ledger/ body as sent: a Tally user's goes without gstin_registration_id. */
const tallyLedgerBody = (body) => (getERP() === ERP.TALLY ? withoutGstRegistrationId(body) : body)

/* ------------------------------------------------------------------ */
/* Which ledger is which                                              */
/* ------------------------------------------------------------------ */

/**
 * A ledger's identifier.
 *
 * The list API sends each ledger with `ledger_obj_id` - there is no `id`
 * field on these rows:
 *
 *   { "ledger_obj_id": 1, "ledger_name": "Demo Ledger 1",
 *     "ledger_group": 1, "ledger_group_name": "Primary", ... }
 *
 * Every screen reads it through here - as a React key, to know which row is
 * being edited, as the value of a ledger dropdown, and for the update and
 * delete calls - so if the API ever renames it again, this is the one line
 * that changes.
 */
export const getLedgerId = (ledger) => ledger?.ledger_obj_id ?? null

/**
 * A ledger's SAC number (`ledger_sac`), trimmed - '' when it has none
 * (missing, null, or the "null" / "None" text an empty column can come as).
 */
export const getLedgerSac = (ledger) => {
  const sac = String(ledger?.ledger_sac ?? '').trim()
  return ['null', 'none', 'undefined'].includes(sac.toLowerCase()) ? '' : sac
}

/* ------------------------------------------------------------------ */
/* Reading                                                            */
/* ------------------------------------------------------------------ */

/**
 * The ledgers of one company.
 *
 * A POST, not a GET - the backend takes the company in the body. The id is
 * passed in by the caller, which reads it from the selected company in the
 * store, so it is never written down anywhere.
 *
 * Without a company there is nothing to ask for, and an empty list reads the
 * same to every caller as a request that found nothing.
 */
export const getLedgers = async (companyId, registrationId = gstRegistrationIdFor(companyId)) => {
  if (!companyId) return []

  // Only company_id (+ gstin_registration_id) - that is what makes this POST a list.
  return toList(
    await api.post(LEDGER_URL, tallyLedgerBody(withGstRegistrationId({ company_id: companyId, gstin_registration_id: registrationId }))),
  )
}

/** Where the ledger groups come from - one endpoint per ERP, never both. */
export const LEDGER_GROUP_SOURCE = Object.freeze({
  INTELLIGERE: 'intelligere',
  TALLY: 'tally',
})

/**
 * Every group a ledger can belong to:
 *
 *   { id: 5, user_show_group: "Bank" }
 *
 *   Intelligere   GET  tally/intelligere_group_list/   the same for every
 *                                                     company; used as it comes
 *   Tally         POST tally/ledger_groups/            { company_id } - never a
 *                 gstin_registration_id, whatever is passed in ->
 *                 [{ id, group_name }] - `group_name` is copied to
 *                 `user_show_group`, the field the form reads, so the UI
 *                 needs no change. No company, no request.
 *
 * They fill the Ledger Group dropdown on the form. (The table does not need
 * them: each ledger row arrives with its own `ledger_group_name`.)
 */
export const getLedgerGroups = async (source = LEDGER_GROUP_SOURCE.INTELLIGERE, companyId = null) => {
  if (source === LEDGER_GROUP_SOURCE.TALLY) {
    if (!companyId) return []

    return toList(await api.post(TALLY_GROUP_LIST_URL, { company_id: companyId }))
      .filter((group) => group && group.id != null)
      .map((group) => ({ ...group, user_show_group: group.user_show_group ?? group.group_name }))
  }

  return toList(await api.get(GROUP_LIST_URL))
}

/* ------------------------------------------------------------------ */
/* Writing                                                            */
/* ------------------------------------------------------------------ */

/**
 * The fields the backend fills in from the session rather than from the form.
 *
 * They are added here, in one place, so no form has to know about them and
 * no screen can hardcode an email or an ERP name. Both are read from storage,
 * where they were saved at sign-in.
 *
 * `erp` is lower-cased because registration saves it as "Intelligere" while
 * this endpoint expects "intelligere". It is Intelligere only when nothing -
 * neither the sign-in nor the profile - has said otherwise; fetchProfile
 * keeps it current, so a Tally user's ledger goes up as "tally".
 * `platform` is sent empty, as the API's own example does.
 */
const systemFields = () => ({
  created_by: getEmail() || '',
  erp: (getERP() ?? ERP.INTELLIGERE).toLowerCase(),
  // "app" for a Tally sub user saving without Send to Tally (tallyWriteTarget), "" as before otherwise.
  platform: appPlatform(),
})

/**
 * Adds a ledger.
 *
 * The caller passes the form's own fields plus the company id; the session
 * fields above are added here. Checking what the user typed is the form's
 * job, not this file's.
 */
export const createLedger = (payload) =>
  api.post(LEDGER_URL, tallyLedgerBody(withGstRegistrationId({ ...payload, ...systemFields() }, payload?.company_id)))

/**
 * Changes a ledger.
 *
 * The backend identifies the row by the `id` field of the body and updates
 * only the fields that come with it, so the form sends the ledger's id (its
 * `ledger_obj_id` - see getLedgerId) and company plus whatever the user
 * actually edited.
 */
export const updateLedger = (payload) =>
  api.put(LEDGER_URL, withGstRegistrationId({ ...payload, ...systemFields() }, payload?.company_id))

/**
 * Gives a ledger its SAC number - the same update as the Ledger Form's edit,
 * with the one field changed:
 *
 *   PUT tally/create-ledger/  { ledger_obj_id, company_id, ledger_sac }
 *
 * Intelligere only: a Tally ledger is changed in Tally, never from here.
 */
export const updateLedgerSac = ({ ledger, companyId, sac }) =>
  updateLedger({ ledger_obj_id: getLedgerId(ledger), company_id: companyId, ledger_sac: String(sac ?? '').trim() })

/**
 * Removes a ledger.
 *
 * This is a SOFT delete: `delete: true` tells the backend to mark the row
 * hidden, and the row is not erased. Nothing on the frontend deletes data.
 *
 * A DELETE with a body is unusual, and axios only sends one when it is put
 * under `data` - hence the wrapper here rather than at the call site.
 *
 * `id` is the ledger's `ledger_obj_id` (see getLedgerId).
 */
export const deleteLedger = (id, companyId) =>
  api.delete(LEDGER_URL, {
    data: withGstRegistrationId({ ledger_obj_id: id, company_id: companyId, delete: true }, companyId),
  })


export const deleteAllLedgers = (companyId) =>
  api.delete(LEDGER_DELETEALL_URL, {
    data: { company_id: companyId }
  })

/* ------------------------------------------------------------------ */
/* Sync Now - fetching the ledgers from Tally over the WebSocket       */
/* ------------------------------------------------------------------ */

/**
 * The module name the ledger sync uses in both directions: sent as
 * `module_name`, and answered as `return_module_name`. Ledger Details passes
 * it to useWebSocket({ module }) so it hears only these replies.
 */
export const LEDGER_SOCKET_MODULE = 'fetch_ledger'

/**
 * The Sync Now payload:
 *
 *   { "payload": { "module_name": "fetch_ledger", "company_name": "<active company>" } }
 *
 * `companyName` is the active company's name from the store - never typed in.
 */
export const buildFetchLedgerMessage = (companyName) => ({
  payload: {
    module_name: LEDGER_SOCKET_MODULE,
    company_name: companyName,
    source: "all ledger fetch",
  },
})

/* ------------------------------------------------------------------ */
/* Tally: creating and changing a ledger over the WebSocket            */
/* ------------------------------------------------------------------ */

/** Tally ERP only - Intelligere keeps createLedger / updateLedger above. */
export const TALLY_LEDGER_CREATE_MODULE = 'tally_ledger_create'
export const TALLY_LEDGER_ALTER_MODULE = 'tally_ledger_alter'

/** The ledger fields Tally takes, in the `data` of its payload. */
const TALLY_LEDGER_FIELDS = [
  'ledger_guid',
  'ledger_group_name',
  'ledger_name',
  'ledger_state',
  // The country and city either side of the state - see the Ledger Form's
  // location fields.
  'ledger_country',
  'ledger_city',
  'ledger_gst_reg_type',
  'ledger_address',
  'ledger_email',
  'ledger_phone',
  'ledger_gstin',
  'ledger_website',
  'ledger_sac',
  'ledger_bank',
  'ledger_ifsc',
  'ledger_accno',
  'ledger_pincode',
  'gst_rate',
  'credit_period_days'
]

/**
 * The Tally create / alter payload - the same shape for both, only
 * `module_name` differs:
 *
 *   { "payload": { "module_name": "tally_ledger_create" | "tally_ledger_alter",
 *                  "company_name": "<active company>",
 *                  "data": { ...the ledger fields, created_by, platform } } }
 *
 * `ledger` holds the form's values; `created_by` and `platform` are the
 * session fields every ledger save sends (systemFields).
 */
export const buildTallyLedgerMessage = (moduleName, companyName, ledger) => {
  const { created_by, platform } = systemFields()
  const data = TALLY_LEDGER_FIELDS.reduce((built, field) => {
    const value = ledger?.[field]
    built[field] = value === null || value === undefined ? '' : String(value).trim()
    return built
  }, {})

  return {
    payload: {
      module_name: moduleName,
      company_name: companyName,
      data: { ...data, created_by, platform },
    },
  }
}

/* ------------------------------------------------------------------ */
/* Tally: creating a ledger GROUP over the WebSocket                   */
/* ------------------------------------------------------------------ */

/** Tally only - Intelligere's groups are a fixed list from the API. */
export const LEDGER_GROUP_CREATE_MODULE = 'ledger_group_create'

/**
 * The new group's payload.
 *
 * NOT the { payload: { module_name, ... } } envelope the ledger messages
 * above use: this one is flat, says `module` rather than `module_name`, and
 * capitalises `Name` and `Under`. That is what the backend reads for this
 * job, so it is written here exactly as it goes out - and written HERE, so
 * no screen has to know the shape is different:
 *
 *   { company_id, Name, Under, erp, created_by,
 *     module: "ledger_group_create", company_name }
 *
 * `Name` is the group being created and `Under` the existing group it sits
 * beneath, both from the form. The company comes from the store and the
 * session fields from storage, as everywhere else - see systemFields, whose
 * `erp` is lower-cased for the REST API; this endpoint takes it as saved
 * ("Tally"), so it is read straight from storage instead.
 *
 * The reply comes back under `return_module_name: "ledger_group_create"`.
 */
export const buildLedgerGroupCreateMessage = ({ companyName, name, under }) => ({
  payload: {
    module_name: LEDGER_GROUP_CREATE_MODULE,
    company_name: companyName,
    data: {
      Name: String(name ?? '').trim(),
      Under: String(under ?? '').trim(),
      erp: getERP() ?? ERP.TALLY,
      created_by: getEmail() || '',
    }
  }
})

/* ------------------------------------------------------------------ */
/* Importing ledgers from a CSV                                        */
/* ------------------------------------------------------------------ */

const LEDGER_CSV_IMPORT_URL = 'tally/LedgerCSVImportTally/'

/* The blank format is built by the backend per company and ERP - see
   getImportFormat in Services/Global/csvService. */

/**
 * Sends the filled-in CSV up.
 *
 *   POST tally/LedgerCSVImportTally/   multipart: company_id, user_erp_type, file,
 *                                      gstin_registration_id? (see the top; '' for All)
 *
 * ONE ENDPOINT, TWO ANSWERS - the ERP the caller declares decides which:
 *
 *   intelligere   the ledgers are created there and then, and the reply is
 *                 { msg: "5 ledger created successfully" }
 *   tally         nothing is created yet: the reply is the parsed rows,
 *                 named as the backend names its ledger fields - each with the
 *                 gstin_registration_id sent here - which the screen sends on
 *                 to Tally over the WebSocket (see below).
 *
 * `erpType` is 'tally' or 'intelligere', read by the screen from the profile
 * in the store - never from here, so there is one ERP answer in the app.
 *
 * The Content-Type is set for this one call: the shared axios instance sends
 * JSON by default, and with that header axios would quietly turn the
 * FormData - file and all - into a JSON body. Naming multipart here stops
 * that; the browser then replaces it with the real boundary.
 */
export const importLedgerCsv = ({ companyId, erpType, file }) => {
  const body = new FormData()

  body.append('company_id', companyId)
  body.append('user_erp_type', erpType)
  body.append('file', file)
  const registrationId = gstRegistrationIdFor(companyId)
  if (registrationId !== null) body.append('gstin_registration_id', String(registrationId))

  return api.post(LEDGER_CSV_IMPORT_URL, withAppPlatform(body), {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

/* Tally only: the import's second half, the one that reaches Tally. */
export const BULK_LEDGER_CREATE_MODULE = 'bulk_ledger_create'

/**
 * The two fields the import reply carries that the WebSocket payload does
 * not: the company is named once at the top of the payload, so repeating it
 * inside every ledger would only be a second copy to disagree with it.
 */
const BULK_LEDGER_OMITTED_FIELDS = ['company', 'company_name']

/**
 * The bulk create payload:
 *
 *   { "payload": { "module_name": "bulk_ledger_create",
 *                  "company_name": "<active company>",
 *                  "data": [ { ...ledger }, { ...ledger } ] } }
 *
 * `ledgers` is the import endpoint's reply, or ledgers the app built with
 * the same field names (useAutoPartyLedgers); each goes out as it came.
 *
 * Only `company` and `company_name` are dropped from each row: the company
 * is named once, at the top of the payload, and Tally does not take it again
 * inside every ledger.
 */
export const buildBulkLedgerMessage = (companyName, ledgers) => ({
  payload: {
    module_name: BULK_LEDGER_CREATE_MODULE,
    company_name: companyName,
    data: (Array.isArray(ledgers) ? ledgers : []).map((ledger) =>
      Object.fromEntries(
        Object.entries(ledger ?? {}).filter(
          ([field]) => !BULK_LEDGER_OMITTED_FIELDS.includes(field),
        ),
      ),
    ),
  },
})
