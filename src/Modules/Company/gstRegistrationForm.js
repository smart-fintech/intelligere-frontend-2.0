/**
 * The GST registrations of a company, as the Add Company and Company Details
 * forms edit them - the values, their checks, and what is sent.
 *
 * Each registration in a form is an ENTRY:
 *
 *   {
 *     key,     stable React key: "saved-<gstin_registration_id>" or "new-<n>"
 *     id,      gstin_registration_id - null for one not saved yet (and for an
 *              old-shape company's, which has none)
 *     values,  what the fields show, all text (REGISTRATION_FIELDS)
 *     saved,   the values as last loaded or saved (null for a new one) - what
 *              "changed" is measured against
 *   }
 *
 * The form edits ONLY the registration's own details (REGISTRATION_FIELDS).
 * E-Invoice / E-Way Bill - on/off and the portal usernames and passwords -
 * are not here: the documents set those up themselves (the Seller step's
 * settings and PortalAuthModal), and nothing this form sends can blank or
 * overwrite them - a field left out of a request is left as it is.
 *
 * The form checks only what it must: a branch name on every new branch, the
 * shape of phone / email / pincode / website, and a GSTIN not entered twice.
 * The GSTIN itself is optional and NOT checked for format, check digit, PAN
 * or state here - the backend checks a GSTIN it is sent and its message is
 * shown as it is. The state code shown is the selected state's own.
 *
 * Saved through tally/company-gst-registration/ (companyService):
 *   new entry          POST   { company_id, ...its filled fields }
 *   changed entry      PUT    { company_id, gstin_registration_id, ...changed fields }
 *   removed entry      DELETE { company_id, gstin_registration_id }  (after a confirmation)
 */

import { findStateByName } from '@/Constants/indianStates'
import { isValidEmail, isValidPincode, isValidWebsite } from '@/Utils/validation'

/** The registration fields the forms show and send, as the backend names them. */
export const REGISTRATION_FIELDS = [
  'comp_branch_name',
  'comp_gstin',
  'comp_phone',
  'comp_email',
  'comp_address',
  'comp_state',
  'comp_country',
  'comp_website',
  'pincode',
  'gst_username',
]

/** The fields an old-shape company's single GSTIN has (an older backend) - the form shows and sends only these. */
export const LEGACY_FORM_FIELDS = ['comp_address', 'comp_email', 'comp_phone', 'comp_website', 'comp_gstin', 'comp_state', 'gst_username']

/** A new registration's country - every state offered is India's. */
export const DEFAULT_COUNTRY = 'India'

let sequence = 0
const newKey = () => `new-${++sequence}`

const text = (value) => (value === null || value === undefined ? '' : String(value))

/** Empty values for a new registration. */
export const emptyRegistrationValues = () => ({
  ...Object.fromEntries(REGISTRATION_FIELDS.map((field) => [field, ''])),
  comp_country: DEFAULT_COUNTRY,
})

/** A registration (gstRegistrationService) as form values. */
const valuesOf = (registration) => Object.fromEntries(REGISTRATION_FIELDS.map((field) => [field, text(registration?.[field])]))

/**
 * An entry for a registration the company already has. `key` keeps the
 * card's own key when a saved registration is read again after a save.
 */
export const entryFromRegistration = (registration, key = null) => {
  const values = valuesOf(registration)
  const id = registration.is_legacy ? null : registration.gstin_registration_id
  return { key: key ?? (id === null ? newKey() : `saved-${id}`), id, values, saved: values }
}

/** An entry for a registration not saved yet. */
export const newRegistrationEntry = (values = emptyRegistrationValues()) => ({ key: newKey(), id: null, values, saved: null })

/** The selected state's 2-digit GST state code (Constants/indianStates) - '' with no state. Never from the GSTIN. */
export const stateCodeOfValues = (values) => findStateByName(values.comp_state)?.code ?? ''

/** A value as it is saved: trimmed; the GSTIN in capitals. */
const cleaned = (field, value) => {
  const trimmed = text(value).trim()
  return field === 'comp_gstin' ? trimmed.toUpperCase() : trimmed
}

/* ------------------------------------------------------------------ */
/* Checks                                                             */
/* ------------------------------------------------------------------ */

/** The message a required field shows when it is empty. */
const REQUIRED_MESSAGES = {
  comp_branch_name: 'Branch name is required',
  comp_phone: 'Phone number is required',
  comp_address: 'Address is required',
  pincode: 'Pincode is required',
  comp_state: 'Please select a state',
}

/**
 * One registration's errors, by field ({} when it is fine).
 *
 *   required   the fields that must be filled (each form says which) - on a
 *              new registration always; on a saved one only once the user
 *              has emptied it, so an older branch saved without one (a
 *              branch name, say) can still be edited
 *   saved      the values as loaded, for a saved registration - a field is
 *              checked for shape only when it is not what was loaded, so a
 *              value saved before these checks existed never blocks an
 *              unrelated change
 *
 * A field is checked for shape only when it has something in it.
 */
export const validateRegistration = (values, { required = [], saved = null } = {}) => {
  const found = {}
  const value = (field) => text(values[field]).trim()
  const changed = (...fields) => !saved || fields.some((field) => cleaned(field, values[field]) !== cleaned(field, saved[field]))
  const check = (field) => value(field) !== '' && changed(field)

  required.forEach((field) => {
    if (!value(field) && changed(field)) found[field] = REQUIRED_MESSAGES[field] ?? 'Required'
  })

  if (check('comp_phone') && !/^\d{10}$/.test(value('comp_phone'))) found.comp_phone = 'Enter a valid 10-digit mobile number'
  if (check('comp_email') && !isValidEmail(value('comp_email'))) found.comp_email = 'Enter a valid email address'
  const india = ['', DEFAULT_COUNTRY.toLowerCase()].includes(value('comp_country').toLowerCase())
  if (check('pincode') && india && !isValidPincode(value('pincode'))) found.pincode = 'Enter a valid 6-digit pincode'
  if (check('comp_website') && !isValidWebsite(value('comp_website'))) found.comp_website = 'Enter a valid website'
  return found
}

/**
 * Every entry's errors - { [entry.key]: { field: message } }, only entries
 * with one. Besides each entry's own checks: a GSTIN only once in the
 * company - `otherGstins` are the company's GSTINs not in `entries` (the
 * Add GST dialog and the Company Details form hold only one). Held only against an entry
 * that will be sent (new, or changed): one left as it is is not saved.
 */
export const validateRegistrations = (entries, { otherGstins = [], ...options } = {}) => {
  const errors = {}
  const seen = new Set(otherGstins.map((gstin) => cleaned('comp_gstin', gstin)).filter(Boolean))
  entries.forEach((entry) => {
    const found = validateRegistration(entry.values, { ...options, saved: entry.saved })
    const gstin = cleaned('comp_gstin', entry.values.comp_gstin)
    const sent = !entry.saved || Object.keys(entryChanges(entry)).length > 0
    if (gstin && !found.comp_gstin) {
      if (sent && seen.has(gstin)) found.comp_gstin = 'This GST number is already in this company'
      seen.add(gstin)
    }
    if (Object.keys(found).length > 0) errors[entry.key] = found
  })
  return errors
}

/* ------------------------------------------------------------------ */
/* What is sent                                                       */
/* ------------------------------------------------------------------ */

/**
 * The fields of an entry to send:
 *   saved one   only those that differ from `saved`
 *   new one     every one with something in it - never an empty value the
 *               form simply does not hold
 * `only` limits it to some fields (an old-shape company's).
 */
export const entryChanges = (entry, only = null) => {
  const changes = {}
  REGISTRATION_FIELDS.filter((field) => !only || only.includes(field)).forEach((field) => {
    const value = cleaned(field, entry.values[field])
    if (entry.saved) {
      if (value !== cleaned(field, entry.saved[field])) changes[field] = value
    } else if (value !== '') {
      changes[field] = value
    }
  })
  return changes
}
