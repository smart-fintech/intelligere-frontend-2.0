/**
 * The sub users of the signed-in (parent) user (Create Sub User -> User).
 *
 *   POST  useraccount/subuser_list/   list them    { email }  - the parent's
 *   POST  useraccount/register/       create one   see below
 *   PUT   useraccount/subuser_list/   change one   see CHANGING ONE
 *
 * ------------------------------------------------------------------
 * CREATING ONE
 * ------------------------------------------------------------------
 *
 * ONE account, and under `subuser_details` one block per company the sub user
 * is given - keyed by that company's `company_id`:
 *
 *   {
 *     "email": "rahul@company.com", "password": "...", "name": "...",
 *     "role": "SubUser", "designation": "Team Lead",
 *     "subuser_details": {
 *       "2": {
 *         "parent_user_id": 13, "warehouse_id": [44],
 *         "Role Name": "Department Head",
 *         "active_modules": ["Invoice Create", "Repository"],
 *         "Permissions": { "IMS": false, "Edit": true, ... },
 *         "premium_modules": ["Challan", "Quotation"]
 *       },
 *       "3": { ...the same fields, for the next company... }
 *     }
 *   }
 *
 * The modules a company can hand out are its own `active_modules` and
 * `premium_modules` (tally/user-companies-list/, already in the store). The
 * permission keys are NOT per company: they are the fixed list below.
 *
 * A company's `features` (on the same record) decide one more thing: only a
 * company with "Multi Department" has roles to give, so "Role Name" is sent
 * for those companies and left out of the block for the rest - see
 * canAssignRole.
 *
 * ------------------------------------------------------------------
 * READING THEM BACK
 * ------------------------------------------------------------------
 * Each listed sub user carries the same `subuser_details`, one block per
 * company - but the list is not held to the shape that was sent: a block may
 * be filed under the company's NAME with its `company_id` inside, and its
 * `Permissions` may use other keys (`is_edit`, `is_view`):
 *
 *   "subuser_details": {
 *     "DDSPL1": { "Role Name": "Junior Manager", "Role Group": ["Sales"],
 *                 "company_id": 2812, "warehouse_id": [12],
 *                 "Permissions": { "is_edit": false, "is_view": true },
 *                 "active_modules": [...], "premium_modules": [...] }
 *   }
 *
 * So nothing below assumes a key or a permission name: getSubUserCompanies
 * reads whatever blocks and permissions are there.
 *
 * ------------------------------------------------------------------
 * BY THE PARENT'S USER TYPE (profile_details.user_type)
 * ------------------------------------------------------------------
 *   Accounting Professional   Active Modules: only PROFESSIONAL_SUB_USER_MODULES,
 *                             and of those only what the company has. No
 *                             Premium Modules section in the form (the card
 *                             hides it), so a new sub user gets none; an
 *                             edited one keeps what it was saved with.
 *                             Product Details always - see below
 *   MSME                      the company's own active and premium modules, as
 *                             before; one more permission, "Send to Tally"; a
 *                             role only where the company has Multi
 *                             Department (canAssignRole)
 *   anyone else               as before
 *
 * A SUB USER creating sub users has no user type. Theirs is a rule of its own,
 * read from the company's record, which is already what they were given in it:
 *
 *   modules          the company's own active and premium modules
 *   Send to Tally,   each offered only where they hold it themselves. Where
 *   Product Details  they do not, another sub user's saved value is left as
 *                    it is
 *   role             where the company has Multi Department
 *
 * Every helper that depends on it takes the user type as `userType` - which
 * is SUB_USER_ROLE when the parent is a sub user.
 *
 * ------------------------------------------------------------------
 * CHANGING ONE
 * ------------------------------------------------------------------
 * Not the register body: no password, name or role, and the account's email
 * and designation go back as they were - they cannot be changed. Each block
 * names its parent by email, not id:
 *
 *   {
 *     "email": "...", "designation": "Junior Manager",
 *     "subuser_details": {
 *       "DDSPL1": { "Role Name": "...", "Role Group": [...],
 *                   "Permissions": { "is_edit": false, "is_view": true },
 *                   "warehouse_id": [12], "active_modules": [...],
 *                   "premium_modules": [...], "parent_email": "..." }
 *     }
 *   }
 *
 * A block the sub user already had is sent back as it was read, under the
 * same key, with only what the form changes put over it - so "Role Group",
 * `company_id` and anything else the form does not show go back untouched,
 * and each permission keeps the key it was stored under (`is_edit` stays
 * `is_edit`). A block for a company the user's own list does not have cannot
 * be shown, and goes back exactly as it came.
 */

import { PREMIUM_MODULE_INVENTORY_MANAGEMENT } from '@/Constants/inventory'
import { getEmail } from '@/Library/secureStorage'
import {
  SUB_USER_ROLE,
  isAccountingProfessionalType,
  isModuleNamed,
  isMsmeType,
} from '@/Services/Auth/accessService'
import { api } from '@/Services/Global/apiService'
import { findCompanyById } from '@/Services/Company/companyService'
import { getGstRegistrations, isMultipleGstinCompany } from '@/Services/Company/gstRegistrationService'
import { hasInventoryManagement } from '@/Services/Inventory/inventoryService'

const REGISTER_URL = 'useraccount/register/'
const SUB_USER_LIST_URL = 'useraccount/subuser_list/'

/*
 * "Send to Tally" - whether the sub user may send to Tally. An MSME's sub
 * users only (getCompanyPermissions). It is one more key of the company's
 * `Permissions`, true or false like the rest, as the backend keeps
 * `Permissions` as it is sent; a block without it reads as false, as every
 * missing permission does.
 */
const SEND_TO_TALLY_PERMISSION = 'Send to Tally'

/** The permission keys - the same for every company, in the order they are shown. */
export const SUB_USER_PERMISSIONS = [
  'IMS',
  'Edit',
  'View',
  'GSTR1',
  'Create',
  'Delete',
  'E-Invoice',
  'E-WayBill',
  'Bank Details',
  'Ledger Details',
  'Product Details',
  'Accept X to Y Invoice',
  SEND_TO_TALLY_PERMISSION,
]

/**
 * The only Active Modules an Accounting Professional can give a sub user, by
 * module key - matched against the company's `active_modules` as
 * accessService's isModuleNamed does, so "Docu Vault" and "Repository" are
 * DocuVault.
 */
export const PROFESSIONAL_SUB_USER_MODULES = [
  'DocuVault',
  'Purchase Invoice',
  'Payable Receivable',
  'Cheque Printing',
  'Remote Printing',
  'Sales Invoice',
]

/*
 * Inventory Management is not offered as a premium module to tick: in this
 * form it is the "Product Details" permission. Product Details is offered
 * only by a company with Inventory Management (hasInventoryManagement - its
 * `premium_modules` lists it), starts unticked like every other permission,
 * and when it is ticked the company's Inventory Management goes up with the
 * premium modules:
 *
 *   ticked        "Product Details": true,  "Inventory Management" in premium_modules
 *   not ticked    "Product Details": false, not in premium_modules
 *   company without Inventory Management     no "Product Details" key, and no
 *                                            Inventory Management
 *
 * An ACCOUNTING PROFESSIONAL is always offered Product Details, whatever the
 * company's plan - their companies normally have no Inventory Management.
 * Where the company has it, it goes up when ticked as above; where it does
 * not, Product Details is a plain permission and nothing more goes up.
 *
 * A SUB USER parent (usesProductDetailsAsModule is false for them):
 *
 *   Product Details     offered only where they hold it themselves - the
 *                       company record's Permissions["Product Details"] is
 *                       true - as a plain permission: nothing more goes up
 *                       with it. Where they do not, another sub user's saved
 *                       value is left as it is, as with Send to Tally
 *   Inventory Management  a premium module to tick like any other, where the
 *                       company's `premium_modules` (theirs) lists it
 *
 * The company record is left as it came; only what the form offers changes.
 */
const PRODUCT_DETAILS_PERMISSION = 'Product Details'

/*
 * Where the parent is neither an Accounting Professional nor a sub user (an
 * MSME) and the company has no Inventory Management, Product Details is still
 * offered, and saved under this key instead - nothing goes up to the premium
 * modules. With Inventory Management it is "Product Details" as above.
 */
const MANAGE_PRODUCT_DETAILS_PERMISSION = 'Product Details'

/** Whether one company's Product Details is saved as Manage Product Details - see above. */
const usesManageProductDetails = (company, userType) =>
  !isAccountingProfessionalType(userType) && !isSubUserParent(userType) && !hasInventoryManagement(company)

/** Whether `userType` stands for a parent who is a sub user - see the top of this file. */
const isSubUserParent = (userType) => userType === SUB_USER_ROLE

/**
 * Whether Product Details stands in for Inventory Management - see Product
 * Details above: for everyone but a sub user parent.
 */
const usesProductDetailsAsModule = (userType) => !isSubUserParent(userType)

/** A company's module list, always as an array of names. */
const toModuleList = (modules) =>
  Array.isArray(modules) ? modules.filter((name) => typeof name === 'string' && name) : []

/**
 * What one company can hand to a sub user: { active, premium }, each in the
 * company's own spelling. Inventory Management is not among the premium
 * modules, except for a sub user parent - see Product Details above. An
 * Accounting Professional hands out only the PROFESSIONAL_SUB_USER_MODULES
 * the company has as active modules; their premium modules are the
 * company's, as for anyone.
 */
export const getCompanyModules = (company, userType) => {
  const active = toModuleList(company?.active_modules)

  return {
    active: isAccountingProfessionalType(userType)
      ? active.filter((name) => PROFESSIONAL_SUB_USER_MODULES.some((moduleKey) => isModuleNamed(name, moduleKey)))
      : active,
    premium: toModuleList(company?.premium_modules).filter(
      (name) => !usesProductDetailsAsModule(userType) || name !== PREMIUM_MODULE_INVENTORY_MANAGEMENT,
    ),
  }
}

/**
 * Whether the signed-in sub user holds a permission in a company - its
 * record's own `Permissions` (tally/user-companies-list/). Only `true` is yes.
 */
const holdsPermission = (company, key) => company?.Permissions?.[key] === true

/**
 * The permissions a sub user parent hands out only where they hold them,
 * and whose saved value they leave alone where they do not.
 */
const HELD_ONLY_PERMISSIONS = [PRODUCT_DETAILS_PERMISSION, SEND_TO_TALLY_PERMISSION]

/**
 * The permissions offered for one company, in the usual order: Product
 * Details always for an Accounting Professional; for a sub user parent only
 * where they hold it; for anyone else (an MSME) only for a company with
 * Inventory Management (its `premium_modules`) - and Send to Tally only for
 * an MSME, or a sub user who holds it in this company.
 */
export const getCompanyPermissions = (company, userType) =>
  offeredPermissions(company, userType).filter(
    (name) => name !== SEND_TO_TALLY_PERMISSION || !isMultipleGstinCompany(company),
  )

/**
 * getCompanyPermissions before the multi-GSTIN rule: a company with
 * multiple_gstin === true offers no Send to Tally, and never sends it as true
 * (toPermissionsBlock).
 */
const offeredPermissions = (company, userType) => {
  const withProductDetails = isAccountingProfessionalType(userType)
    ? true
    : isSubUserParent(userType)
      ? holdsPermission(company, PRODUCT_DETAILS_PERMISSION)
      : hasInventoryManagement(company) || usesManageProductDetails(company, userType)
  const withSendToTally = isSubUserParent(userType)
    ? holdsPermission(company, SEND_TO_TALLY_PERMISSION)
    : isMsmeType(userType)
  return SUB_USER_PERMISSIONS.filter(
    (name) =>
      (name !== PRODUCT_DETAILS_PERMISSION || withProductDetails) &&
      (name !== SEND_TO_TALLY_PERMISSION || withSendToTally),
  )
}

/**
 * The premium modules sent for one company: those ticked, and Inventory
 * Management when Product Details is and the company has it - see Product
 * Details above. A sub user parent's Product Details is only a permission:
 * their Inventory Management is ticked like any premium module.
 */
const toPremiumModules = (company, config, userType) => [
  ...getCompanyModules(company, userType).premium.filter((name) => config.premiumModules.includes(name)),
  ...(usesProductDetailsAsModule(userType) &&
  hasInventoryManagement(company) &&
  getCompanyPermissions(company, userType).includes(PRODUCT_DETAILS_PERMISSION) &&
  config.permissions.includes(PRODUCT_DETAILS_PERMISSION)
    ? [PREMIUM_MODULE_INVENTORY_MANAGEMENT]
    : []),
]

/** The active modules sent for one company: those ticked that it can hand out. */
const toActiveModules = (company, config, userType) =>
  getCompanyModules(company, userType).active.filter((name) => config.activeModules.includes(name))

/* ------------------------------------------------------------------ */
/* What a company's plan allows                                       */
/* ------------------------------------------------------------------ */

/*
 * Entries of a company's `features`, spelt exactly as the backend sends them
 * (as with "Single Warehouse" - see hasSingleWarehouseLimit).
 */
const COMPANY_FEATURE_MULTI_DEPARTMENT = 'Multi Department'
const COMPANY_FEATURE_SINGLE_USER = 'Single User'
const COMPANY_FEATURE_MULTI_USER = 'Multi User'

/** Whether a company's `features` lists one. No list, or not in it, is no. */
const hasFeature = (company, feature) =>
  Array.isArray(company?.features) && company.features.includes(feature)

/**
 * Whether the company has roles at all: only a company with "Multi
 * Department" has departments, and so roles. Without it the form shows no
 * Role Name.
 */
export const hasRoles = (company) => hasFeature(company, COMPANY_FEATURE_MULTI_DEPARTMENT)

/**
 * Whether roles exist for this company at all - the User/Role switch, the
 * Role view (Create Role, Edit, Delete) and the Role Name field in the sub
 * user form: never for an Accounting Professional; otherwise exactly where
 * the company's `features` list "Multi Department" (hasRoles). Without it
 * there is nothing about roles on screen - no field, no message - and none is
 * sent. Purchase Inventory plays no part. `userType` is the logged-in user's
 * own type (SUB_USER_ROLE for a sub user); the company is checked separately.
 */
export const showsRoleField = (company, userType) => !isAccountingProfessionalType(userType) && hasRoles(company)

/**
 * Whether a sub user can be given a ROLE in this company - exactly where Role
 * Name is shown (showsRoleField). Where it is false no role is asked for and
 * no Role Name is sent, on a create or an edit.
 */
export const canAssignRole = (company, userType) => showsRoleField(company, userType)

/**
 * The company's user plan as its `features` name it - "Single User",
 * "Multi User", or null when they name neither.
 *
 * This only SAYS which plan it is. How many sub users a plan allows is the
 * backend's rule, applied when the sub user is created; no number is kept or
 * checked here.
 */
export const getCompanyUserPlan = (company) =>
  hasFeature(company, COMPANY_FEATURE_SINGLE_USER)
    ? COMPANY_FEATURE_SINGLE_USER
    : hasFeature(company, COMPANY_FEATURE_MULTI_USER)
      ? COMPANY_FEATURE_MULTI_USER
      : null

/** True for a company on the "Single User" plan. */
export const isSingleUserCompany = (company) => getCompanyUserPlan(company) === COMPANY_FEATURE_SINGLE_USER

/** One company's part of the form, with nothing chosen yet. */
export const createCompanyConfig = () => ({
  roleName: '',
  // Warehouse ids as text - what the checkboxes work in (useWarehouseOptions).
  warehouseIds: [],
  activeModules: [],
  premiumModules: [],
  // The permission keys that are ticked; the rest go up as false.
  permissions: [],
  // The GST registrations given, as text ids - only for a company with
  // multiple_gstin === true (isMultipleGstinCompany).
  gstinRegistrationIds: [],
})

/**
 * One company's part of the form after `patch`, with View ticked when the
 * patch ticks an Active Module that was not ticked before - a module is no
 * use without View. Only ever adds View: unticking a module, or View itself
 * afterwards, is left to the user, and no other permission is touched.
 * Only where the company offers View (getCompanyPermissions).
 */
export const withViewForNewModules = (current, patch, company, userType) => {
  const next = { ...current, ...patch }
  const added = (patch.activeModules ?? []).some((name) => !current.activeModules.includes(name))
  if (!added || next.permissions.includes(VIEW_PERMISSION)) return next
  if (!getCompanyPermissions(company, userType).includes(VIEW_PERMISSION)) return next
  return { ...next, permissions: [...next.permissions, VIEW_PERMISSION] }
}

const VIEW_PERMISSION = 'View'

/**
 * The GST registrations a company can give a sub user, by id - its own valid
 * ones (getGstRegistrations); an old-shape one, which has no id, never.
 */
export const getAssignableGstRegistrations = (company) =>
  getGstRegistrations(company).filter((registration) => registration.gstin_registration_id !== null)

/**
 * `gstin_registration_id` for one company's block: the ticked registrations'
 * ids, as the numbers the API sent - only those the company still has, and
 * only for a company with multiple_gstin === true. {} for any other company.
 */
const toGstinRegistrationBlock = (company, config) => {
  if (!isMultipleGstinCompany(company)) return {}
  const chosen = config.gstinRegistrationIds ?? []
  return {
    gstin_registration_id: getAssignableGstRegistrations(company)
      .map((registration) => registration.gstin_registration_id)
      .filter((id) => chosen.includes(String(id))),
  }
}

/** A warehouse id as the number the backend filed it under, where it is one. */
const toWarehouseId = (id) => (Number.isNaN(Number(id)) ? id : Number(id))

/**
 * The form -> the body of the POST.
 *
 *   account        { email, password, name, designation }
 *   parentUserId   the signed-in user's id
 *   assignments    [{ company, config }] - one per company, `company` being its
 *                  record from the store and `config` its createCompanyConfig()
 *
 *   userType       the signed-in user's profile_details.user_type
 *
 * A module is only sent for a company that can hand it out
 * (getCompanyModules), a permission only where it is offered, and a role
 * only for a company that can give one (canAssignRole), whatever the form
 * holds.
 */
export const buildSubUserPayload = ({ account, parentUserId, assignments, userType }) => ({
  email: account.email.trim().toLowerCase(),
  password: account.password,
  name: account.name.trim(),
  role: SUB_USER_ROLE,
  designation: account.designation.trim(),
  subuser_details: Object.fromEntries(
    assignments.map(({ company, config }) => [
      String(company.comp_name),
      {
        parent_user_id: parentUserId,
        ...toGstinRegistrationBlock(company, config),
        warehouse_id: config.warehouseIds.map(toWarehouseId),
        ...(canAssignRole(company, userType) ? { 'Role Name': config.roleName } : {}),
        active_modules: toActiveModules(company, config, userType),
        Permissions: toPermissionsBlock(company, config.permissions, {}, userType),
        premium_modules: toPremiumModules(company, config, userType),
      },
    ]),
  ),
})

/**
 * Creates the sub user. `skipSession`: the parent stays signed in whatever
 * the reply carries - a new account's tokens must never replace theirs.
 */
export const registerSubUser = (payload) => api.post(REGISTER_URL, payload, { skipSession: true })

/* ------------------------------------------------------------------ */
/* Changing one                                                       */
/* ------------------------------------------------------------------ */

/**
 * A listed sub user as the Edit form starts from it:
 *
 *   account       { email, password: '', name, designation }
 *   assignments   [{ companyId, config, original }] - one per block whose
 *                 company is in `companies`, in the order they came.
 *                 `config` is the block read into createCompanyConfig()'s
 *                 shape; `original` is { key, block } as it arrived
 *   kept          [[key, block]] - the blocks the form cannot show (a company
 *                 not in `companies`, or a second block for one already read),
 *                 to be sent back untouched
 */
export const getSubUserEditValues = (subUser, companies) => {
  const assignments = []
  const kept = []

  Object.entries(readDetails(subUser?.subuser_details)).forEach(([key, block]) => {
    const entry = block && typeof block === 'object' ? toCompanyEntry(key, block) : null
    const company = entry ? findSubUserCompany(entry, companies) : null
    const companyId = company ? String(company.company_id) : null

    if (!companyId || assignments.some((assignment) => assignment.companyId === companyId)) {
      kept.push([key, block])
      return
    }

    assignments.push({
      companyId,
      config: {
        ...createCompanyConfig(),
        roleName: entry.roleName,
        warehouseIds: entry.warehouseIds,
        activeModules: entry.activeModules,
        premiumModules: entry.premiumModules,
        // Only ids that are this company's own registrations - never another's.
        gstinRegistrationIds: entry.gstinRegistrationIds.filter((id) =>
          getAssignableGstRegistrations(company).some((registration) => String(registration.gstin_registration_id) === id),
        ),
        permissions: [
          ...new Set(
            entry.permissions
              .filter((permission) => permission.enabled)
              .map((permission) =>
                // Saved for a company without Inventory Management - the Product Details box.
                permission.key === MANAGE_PRODUCT_DETAILS_PERMISSION
                  ? hasInventoryManagement(company)
                    ? undefined
                    : PRODUCT_DETAILS_PERMISSION
                  : toFormPermission(permission.key),
              )
              .filter(Boolean),
          ),
        ],
      },
      original: { key, block },
    })
  })

  return {
    account: {
      email: subUser?.email ? String(subUser.email) : '',
      password: '',
      name: subUser?.name ? String(subUser.name) : '',
      designation: subUser?.designation ? String(subUser.designation) : '',
    },
    assignments,
    kept,
  }
}

/**
 * The Edit form -> the body of the PUT. See CHANGING ONE at the top.
 *
 *   subUser       the record from the list, as it came
 *   assignments   [{ company, config, original }] - `original` as
 *                 getSubUserEditValues gave it, absent for a company added
 *                 on the form
 *   kept          getSubUserEditValues' `kept`
 *   userType      the signed-in user's profile_details.user_type
 *
 * As when creating, a module is only sent for a company that can hand it
 * out, and a role only for a company that can give one.
 */
export const buildSubUserUpdatePayload = ({ subUser, assignments, kept = [], userType, parentEmail = getEmail() }) => ({
  email: subUser.email,
  designation: subUser.designation,
  subuser_details: Object.fromEntries([
    ...kept,
    ...assignments.map(({ company, config, original }) => {
      const block = original?.block ?? {}

      return [
        original?.key ?? String(company.comp_name),
        {
          ...withoutRoleName(block),
          ...(canAssignRole(company, userType) ? { 'Role Name': config.roleName } : {}),
          Permissions: toPermissionsBlock(company, config.permissions, readDetails(block.Permissions), userType),
          ...toGstinRegistrationBlock(company, config),
          warehouse_id: config.warehouseIds.map(toWarehouseId),
          active_modules: toActiveModules(company, config, userType),
          premium_modules: toPremiumModules(company, config, userType),
          parent_email: block.parent_email ?? parentEmail,
        },
      ]
    }),
  ]),
})

/** A stored block without its Role Name - a company that cannot give roles sends none back. */
const withoutRoleName = (block) => {
  const rest = { ...block }
  delete rest['Role Name']
  return rest
}

/** Saves the changes to a sub user. */
export const updateSubUser = (payload) => api.put(SUB_USER_LIST_URL, payload)

/* ------------------------------------------------------------------ */
/* The list                                                           */
/* ------------------------------------------------------------------ */

/**
 * Every sub user of the signed-in user. The email is the one saved at
 * sign-in, as for the company list (getUserCompanies) - no screen passes it.
 *
 * The records are handed back as the API sent them. A bare array, a
 * `{ data }` / `{ results }` wrapper, or an object holding the array under
 * some other name are all read; anything else is no sub users.
 */
export const getSubUsers = async (email = getEmail()) => {
  if (!email) return []

  const response = await api.post(SUB_USER_LIST_URL, { email })
  const list = Array.isArray(response)
    ? response
    : Array.isArray(response?.data)
      ? response.data
      : Array.isArray(response?.results)
        ? response.results
        : response && typeof response === 'object'
          ? Object.values(response).find(Array.isArray) ?? []
          : []

  return list.filter((record) => record && typeof record === 'object')
}

/** `subuser_details` as an object, whether it arrived as one or as JSON text. */
const readDetails = (details) => {
  let value = details
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return {}
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

/** One value or a list of them, always as a list of text with the blanks left out. */
const toTextList = (value) =>
  (Array.isArray(value) ? value : [value])
    .filter((entry) => entry !== null && entry !== undefined && entry !== '')
    .map(String)

/**
 * A permission key as words: `is_edit` -> "Edit", `bank_details` -> "Bank
 * Details". A key that is already written for reading ("E-WayBill") is kept.
 */
const toPermissionLabel = (key) =>
  /^[a-z0-9_]+$/.test(key)
    ? key
      .replace(/^is_/, '')
      .replace(/_/g, ' ')
      .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    : key

/**
 * The companies a listed sub user has, one entry per block of its
 * `subuser_details`:
 *
 *   { key, companyId, roleName, roleGroups, warehouseIds, activeModules,
 *     premiumModules, permissions: [{ key, label, enabled }] }
 *
 * `key` is what the block was filed under - a company name or a company_id,
 * see resolveSubUserCompany. Lists are text; a missing one is empty.
 */
export const getSubUserCompanies = (subUser) =>
  Object.entries(readDetails(subUser?.subuser_details))
    .filter(([, config]) => config && typeof config === 'object')
    .map(([key, config]) => toCompanyEntry(key, config))

/**
 * The GST registrations a stored block gives, as text ids. Its
 * `gstin_registration_id` (what the form sends) - one id or a list - and,
 * should the list come back otherwise, `gstin_registration_ids` or
 * `gstin_registration`; an entry may be the id itself or a registration
 * object ({ gstin_registration_id } or { id }).
 */
const toGstinIdList = (block) => {
  const value = block.gstin_registration_id ?? block.gstin_registration_ids ?? block.gstin_registration
  return toTextList(
    (Array.isArray(value) ? value : [value]).map((entry) =>
      entry && typeof entry === 'object' ? (entry.gstin_registration_id ?? entry.id) : entry,
    ),
  )
}

/** One block of `subuser_details` read into an entry - see getSubUserCompanies. */
const toCompanyEntry = (key, config) => ({
  key,
  companyId: config.company_id ?? null,
  roleName: config['Role Name'] ? String(config['Role Name']) : '',
  roleGroups: toTextList(config['Role Group']),
  warehouseIds: toTextList(config.warehouse_id),
  gstinRegistrationIds: toGstinIdList(config),
  activeModules: toTextList(config.active_modules),
  premiumModules: toTextList(config.premium_modules),
  permissions: Object.entries(readDetails(config.Permissions)).map(([permission, value]) => ({
    key: permission,
    label: toPermissionLabel(permission),
    enabled: value === true,
  })),
})

/** A permission key reduced to its letters: `is_e_invoice` and "E-Invoice" are both "einvoice". */
const permissionWord = (key) =>
  toPermissionLabel(key)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/** The form's permission (SUB_USER_PERMISSIONS) a stored key stands for - `is_edit` -> "Edit" - or undefined. */
const toFormPermission = (key) => SUB_USER_PERMISSIONS.find((name) => permissionWord(name) === permissionWord(key))

/**
 * The ticked permissions -> one company's `Permissions`: every permission the
 * company offers (getCompanyPermissions), true or false; one it does not
 * offer is left out. Over `stored` (a block's own, when it is changed), each
 * goes under the key it was stored under, and keys the form does not know
 * stay as they were - as do Send to Tally and Product Details when a sub user
 * who does not hold them makes the change (HELD_ONLY_PERMISSIONS).
 */
const toPermissionsBlock = (company, selected, stored = {}, userType) => {
  const offered = getCompanyPermissions(company, userType)
  const block = { ...stored }
  SUB_USER_PERMISSIONS.forEach((name) => {
    const storedKeys = Object.keys(stored).filter((key) => toFormPermission(key) === name)

    // A multi-GSTIN company: Send to Tally is never sent as true - false
    // where it is stored or would be offered, left out otherwise.
    if (name === SEND_TO_TALLY_PERMISSION && isMultipleGstinCompany(company)) {
      const keys = storedKeys.length > 0 ? storedKeys : offeredPermissions(company, userType).includes(name) ? [name] : []
      keys.forEach((key) => {
        block[key] = false
      })
      return
    }

    if (!offered.includes(name)) {
      if (HELD_ONLY_PERMISSIONS.includes(name) && isSubUserParent(userType)) return
      storedKeys.forEach((key) => delete block[key])
      return
    }

    // No Inventory Management (an MSME parent): Product Details goes as
    // Product Details only.
    if (name === PRODUCT_DETAILS_PERMISSION && usesManageProductDetails(company, userType)) {
      storedKeys.forEach((key) => delete block[key])
      block[MANAGE_PRODUCT_DETAILS_PERMISSION] = selected.includes(name)
      return
    }

    block[storedKeys[0] ?? name] = selected.includes(name)
  })
  return block
}

/**
 * The user's company one of those entries is, or null: by the block's own
 * `company_id`, then by its key - a company_id or a company name, depending
 * on how it was filed.
 */
const findSubUserCompany = (entry, companies) =>
  findCompanyById(companies, entry.companyId) ??
  findCompanyById(companies, entry.key) ??
  companies?.find((company) => company.comp_name === entry.key) ??
  null

/**
 * Which company one of those entries is: { name, companyId, withRoles }, from
 * the user's companies (the store's list) - see findSubUserCompany. A company
 * that is not in the list keeps the key as its name, which is the name the
 * backend filed it under.
 *
 * `withRoles`: whether THAT company has roles at all (hasRoles - "Multi
 * Department" in its `features`), so whether its Role Name and Role Group
 * are shown. A company not in the list has no `features` to read: no.
 * Only what is shown depends on it - the saved role stays as it is.
 */
export const resolveSubUserCompany = (entry, companies) => {
  const company = findSubUserCompany(entry, companies)

  return {
    name: company?.comp_name || entry.key,
    companyId: entry.companyId ?? company?.company_id ?? null,
    withRoles: hasRoles(company),
  }
}
