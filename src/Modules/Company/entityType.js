/**
 * A company's Entity Type - the company field `entity_type`, for ERP
 * Intelligere users only (whatever the GST registrations, Inventory
 * Management or not). One list and one rule for both forms that have it:
 * Add Company (sent with the create) and Company Details (sent on Update
 * once changed). The field itself is Components/EntityTypeField.
 *
 * The value sent is the text shown. There is no default: an empty or missing
 * entity_type shows the placeholder and, in Add Company, is not sent at all.
 */

import { selectIsIntelligereErp } from '@/Store/Slices/profileSlice'

export const ENTITY_TYPES = ['Private / Public Limited Company', 'Partnership Firm', 'Proprietorship']

/** Whether the signed-in user is shown - and may send - Entity Type. */
export const selectShowsEntityType = selectIsIntelligereErp

/** A saved entity_type as one of ENTITY_TYPES when it is one in another case; anything else as it is. */
export const knownEntityType = (value) => {
  const text = value === null || value === undefined ? '' : String(value)
  return ENTITY_TYPES.find((type) => type.toLowerCase() === text.trim().toLowerCase()) ?? text
}

/**
 * The dropdown's options. A value the list does not have (saved some other
 * way) is added as it is, so opening a form never changes it.
 */
export const entityTypeOptions = (value) => {
  const options = ENTITY_TYPES.map((type) => ({ value: type, label: type }))
  return value && !ENTITY_TYPES.includes(value) ? [...options, { value, label: value }] : options
}
