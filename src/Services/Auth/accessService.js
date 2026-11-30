/**
 * WHAT A SUB USER MAY DO - the rules, in one place.
 *
 * A sub user's companies come from tally/user-companies-list/ like anybody's,
 * but each company record also carries what that sub user was given in it:
 *
 *   { comp_name, active_modules, premium_modules, warehouse_id,
 *     Permissions: { "View": true, "Create": true, "Edit": false,
 *                    "Delete": false, "Product Details": true,
 *                    "Ledger Details": false, "Bank Details": false, ... } }
 *
 * Three SECTIONS are governed here - Product Details, Ledger Details and
 * Bank Details - and four ACTIONS on each - View, Create, Edit, Delete. An
 * action on a section is allowed only when ALL of these hold, for the
 * company the user is working in:
 *
 *   1. the section's own permission is true       Permissions["Bank Details"]
 *   2. the action's permission is true            Permissions["View"]
 *   3. the company is entitled to the section     SECTION_ENTITLEMENTS below
 *
 * Every check is `=== true`: a permission that is missing, false, or anything
 * else is a no. The permissions are always the ACTIVE company's own record,
 * so moving to another company changes the answer with it.
 *
 * Only a sub user is held to this. Anybody else - the main user, or a session
 * with no role saved (one that began before the role was kept, until its next
 * sign-in) - may do everything, exactly as before these rules.
 *
 * THIS IS THE SCREEN'S SIDE ONLY. Hiding a button stops nobody who calls the
 * API directly: the backend must refuse the same things on its own.
 */

import { B2B_CNDN_MODULE, B2B_MODULE_NAMES, CNDN_MODULE_NAMES } from '@/Constants/b2bCndn'
import { hasInventoryManagement } from '@/Services/Inventory/inventoryService'

/** The `role` a sub user signs in with (and is registered with). */
export const SUB_USER_ROLE = 'SubUser'

/** What a link to a section the user may not view says, on hover and focus. */
export const NO_VIEW_MESSAGE = "You don't have permission to view this module."

/** The sections, by their permission key - spelt exactly as the backend sends it. */
export const ACCESS_SECTIONS = {
  PRODUCT: 'Product Details',
  LEDGER: 'Ledger Details',
  BANK: 'Bank Details',
}

/** The actions, by their permission key, and the name each has in an answer. */
const ACTIONS = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
}

/**
 * What a company must have for a section to be offered at all, beyond the
 * permissions. Only the mapping the app already has is used: Product Details
 * is Inventory Management's (see hasInventoryManagement, and the sub user
 * form, which gives Product Details only with it). Ledger and Bank Details
 * have no module of their own in the app, so they are not held to one.
 */
const SECTION_ENTITLEMENTS = {
  [ACCESS_SECTIONS.PRODUCT]: hasInventoryManagement,
}

/* ------------------------------------------------------------------ */
/* Product modules a company has                                      */
/* ------------------------------------------------------------------ */

/**
 * Names compared as the backend may write them - case, spaces and
 * punctuation ignored - the same rule the premium recharge page uses, so
 * "Sales Invoice" and "sales-invoice" are one module.
 */
const compactName = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** Whether a module list (`active_modules`, `premium_modules`) holds any of `names`. */
export const listsModule = (list, names) => {
  const wanted = new Set(names.map(compactName))
  return (Array.isArray(list) ? list : []).some((entry) => wanted.has(compactName(entry)))
}

/** A module whose entry in `active_modules` is not the name it has in this app. */
const BACKEND_MODULE_NAMES = {
  DocuVault: ['Repository'],
  'Business Health Indicators': ['MIS Reports'],
  'Sales Entries': ['Sales Inventory'],
  // The plan's package is "Procurement" (Modules/Payment/pricing).
  'Procurement Automation': ['Procurement'],
}

/**
 * Whether the company - the active company's record from
 * tally/user-companies-list/, which for a sub user is what they were given -
 * has a product module: its `active_modules` lists the module's key
 * (Constants/dashboardModules, PRODUCT_MODULES), or the name the backend's
 * plans still call it by (BACKEND_MODULE_NAMES).
 */
export const hasActiveModule = (company, moduleKey) =>
  listsModule(company?.active_modules, [moduleKey, ...(BACKEND_MODULE_NAMES[moduleKey] ?? [])])

/* ------------------------------------------------------------------ */
/* Product modules a user type never gets                             */
/* ------------------------------------------------------------------ */

/**
 * The modules each USER TYPE (profile_details.user_type) is never shown,
 * whatever the company's `active_modules` says - a company record may list
 * them by mistake, so that list is deliberately not consulted here. Keyed by
 * the module's key in Constants/dashboardModules (PRODUCT_MODULES).
 *
 *   Accounting Professional   no Procurement Automation, no Cheque Printing
 *   MSME                      no B2B/CNDN, no Sales Entries
 *
 * A hidden module has no dashboard card, no sidebar row, and its URL sends
 * the user back to the dashboard (Hooks/useModuleVisibility and
 * Routes/ModuleRouteGate). It is not offered among the modules a sub user can
 * be given, nor among those a support ticket can be about.
 *
 * THE SCREEN'S SIDE ONLY, like everything in this file.
 */
const HIDDEN_MODULES_BY_USER_TYPE = {
  accountingprofessional: ['Procurement Automation', 'Cheque Printing'],
  msme: ['B2B/CNDN', 'Sales Entries'],
}

/** Every module some user type is denied - held back until the user type is known. */
export const USER_TYPE_RESTRICTED_MODULES = Object.freeze([...new Set(Object.values(HIDDEN_MODULES_BY_USER_TYPE).flat())])

/**
 * Other names the backend may give a restricted module in a company's or a
 * sub user's module list - beyond BACKEND_MODULE_NAMES: B2B/CNDN's two halves
 * may be listed on their own (Constants/b2bCndn).
 */
const MODULE_LIST_NAMES = {
  [B2B_CNDN_MODULE]: [...B2B_MODULE_NAMES, ...CNDN_MODULE_NAMES],
}

const namesOfModule = (moduleKey) => [
  moduleKey,
  ...(BACKEND_MODULE_NAMES[moduleKey] ?? []),
  ...(MODULE_LIST_NAMES[moduleKey] ?? []),
]

/** Whether a module name, as a backend list writes it ("Repository"), is the module `moduleKey` ("DocuVault"). */
export const isModuleNamed = (name, moduleKey) => listsModule([name], namesOfModule(moduleKey))

/** profile_details.user_type is "Accounting Professional" - case and spacing aside, as HIDDEN_MODULES_BY_USER_TYPE reads it. */
export const isAccountingProfessionalType = (userType) => compactName(userType) === 'accountingprofessional'

/** profile_details.user_type is "MSME". */
export const isMsmeType = (userType) => compactName(userType) === 'msme'

/** The module keys hidden from a user type ("MSME", "Accounting Professional"); none for any other. */
export const hiddenModulesForUserType = (userType) => HIDDEN_MODULES_BY_USER_TYPE[compactName(userType)] ?? []

/** Whether a user type is denied a module, by its key in PRODUCT_MODULES. */
export const isModuleHiddenForUserType = (userType, moduleKey) => hiddenModulesForUserType(userType).includes(moduleKey)

/**
 * Whether a user type is denied a module named as a backend list writes it
 * ("Sales Inventory", "Procurement", "CNDN", ...), not by its key.
 */
export const isModuleNameHiddenForUserType = (userType, name) =>
  hiddenModulesForUserType(userType).some((moduleKey) => listsModule([name], namesOfModule(moduleKey)))

/** Whether a backend-written module name is one that SOME user type is denied. */
export const isRestrictedModuleName = (name) =>
  USER_TYPE_RESTRICTED_MODULES.some((moduleKey) => listsModule([name], namesOfModule(moduleKey)))

/** True for the sub user role. */
export const isSubUserRole = (role) => role === SUB_USER_ROLE

/** Whether a company record grants one permission. Missing or not `true` is no. */
const hasPermission = (company, key) => {
  const permissions = company?.Permissions
  return Boolean(permissions) && typeof permissions === 'object' && permissions[key] === true
}

/** Whether the company is entitled to a section - see SECTION_ENTITLEMENTS. */
const isEntitled = (company, section) => {
  const entitled = SECTION_ENTITLEMENTS[section]
  return entitled ? entitled(company) === true : true
}

/** Everything allowed - the answer for anybody who is not a sub user. */
export const FULL_ACCESS = Object.freeze({ view: true, create: true, edit: true, delete: true, any: true })

/** Nothing allowed. */
export const NO_ACCESS = Object.freeze({ view: false, create: false, edit: false, delete: false, any: false })

/**
 * What the user may do with one section of one company:
 *
 *   { view, create, edit, delete, any }   - `any`: at least one of them
 *
 *   subUser   true when the signed-in user is a sub user (isSubUserRole)
 *   company   the company being worked in - its record from the company list
 *   section   one of ACCESS_SECTIONS
 */
export const getSectionAccess = ({ subUser, company }, section) => {
  if (!subUser) return FULL_ACCESS
  if (!hasPermission(company, section) || !isEntitled(company, section)) return NO_ACCESS

  const access = Object.fromEntries(
    Object.entries(ACTIONS).map(([action, key]) => [action, hasPermission(company, key)]),
  )
  return { ...access, any: Object.values(access).some(Boolean) }
}
