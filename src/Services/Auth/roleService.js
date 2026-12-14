/**
 * The roles of the company the user is working in (Create Sub User -> Role).
 *
 * ONE endpoint does all four jobs - the method and the body say which:
 *
 *   POST    tally/company_roles/   list them    { company_id, gstin_registration_id? }
 *   POST    tally/company_roles/   add one      { company, gstin_registration_id?, role_name,
 *                                                 under_role, payment_permission, role_group }
 *   PUT     tally/company_roles/   change one   { role_obj_id, gstin_registration_id?, role_id, ...fields }
 *   DELETE  tally/company_roles/   remove one   { company_id, gstin_registration_id?, role_id }
 *
 * gstin_registration_id is the company's selected GST registration
 * (Services/Company/activeGstRegistrationId). Roles belong to ONE
 * registration: its list has only its roles - the backend does not fall back
 * to the company-level ones, and nor does this file. A company with no
 * registration (old shape) sends no key: the company-level roles, as before.
 * No roles yet answers 204 with no body: an empty list.
 *
 * Nothing here catches an error: the shared axios setup (Services/Global/apiService)
 * already turns a failure into an Error carrying the backend's own text.
 */

import { withGstRegistrationId } from '@/Services/Company/activeGstRegistrationId'
import { api } from '@/Services/Global/apiService'

const COMPANY_ROLES_URL = 'tally/company_roles/'

/** The groups a role can belong to - the options of the Role Group field. */
export const ROLE_GROUPS = [
  'Management',
  'Finance',
  'Procurement',
  'Stores',
  'Sales',
  'Production',
  'Dispatch',
]

/**
 * The list reply is one record per company holding its roles:
 *
 *   { role_obj_id: 10, company_id: 12, roles: [{ role_id, role_name, ... }] }
 *
 * Each role is handed back with its record's `role_obj_id` on it (the PUT
 * needs both ids from the row). An array of such records, or a
 * `{ data }` wrapper, is read the same way; anything else is no roles.
 */
const toRoleList = (response) => {
  const body = response?.data && !Array.isArray(response) && !response.roles ? response.data : response
  const records = Array.isArray(body) ? body : body ? [body] : []

  return records.flatMap((record) =>
    (Array.isArray(record?.roles) ? record.roles : [])
      .filter((role) => role && role.role_id != null)
      .map((role) => ({ ...role, role_obj_id: role.role_obj_id ?? record.role_obj_id })),
  )
}

/** Every role of one company. No company, no request. */
export const getCompanyRoles = async (companyId) => {
  if (!companyId) return []
  // Only company_id (+ gstin_registration_id) - that is what makes this POST a list.
  return toRoleList(await api.post(COMPANY_ROLES_URL, withGstRegistrationId({ company_id: companyId }, companyId)))
}

/**
 * Adds a role: { company, role_name, under_role, payment_permission, role_group }.
 * (The list still answers each role as role_name / under_role.)
 */
export const createCompanyRole = (payload) => api.post(COMPANY_ROLES_URL, withGstRegistrationId(payload, payload?.company))

/**
 * Changes a role: { role_obj_id, role_id, role_name, under_role, payment_permission, role_group }.
 * `companyId` (not sent - the body has no company) says whose registration to send.
 */
export const updateCompanyRole = (payload, companyId) => api.put(COMPANY_ROLES_URL, withGstRegistrationId(payload, companyId))

/** Removes a role. A DELETE body goes under `data` for axios. */
export const deleteCompanyRole = (companyId, roleId) =>
  api.delete(COMPANY_ROLES_URL, { data: withGstRegistrationId({ company_id: companyId, role_id: roleId }, companyId) })
