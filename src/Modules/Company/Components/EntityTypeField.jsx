/**
 * The Entity Type dropdown - the same field in Add Company and Company
 * Details (see Modules/Company/entityType). It draws nothing for a user who
 * is not on ERP Intelligere, so both forms follow one visibility rule.
 *
 *   <EntityTypeField value={form.entity_type} onChange={(value) => ...} />
 *
 * `onChange('')` when it is cleared with the field's X.
 */

import { useSelector } from 'react-redux'

import { SelectField } from '@/Components/Common/FormFields'
import { entityTypeOptions, selectShowsEntityType } from '@/Modules/Company/entityType'

export default function EntityTypeField({ id = 'entity_type', value = '', onChange, disabled = false, error, className }) {
  const shown = useSelector(selectShowsEntityType)
  if (!shown) return null

  return (
    <SelectField
      id={id}
      label="Entity Type"
      placeholder="Select entity type"
      value={value}
      error={error}
      disabled={disabled}
      className={className}
      options={entityTypeOptions(value)}
      onValueChange={onChange}
      onClear={() => onChange('')}
    />
  )
}
