/**
 * The GST registrations of a company, one card each - used by Add Company
 * when "Multiple GST Registrations" is on.
 *
 * Every card has the registration's own details: branch name, GSTIN, phone,
 * email, address, state (and its GST state code - the selected state's own,
 * read-only, never taken from the GSTIN), country, website, pincode and
 * GST username. The company's own fields (name, PAN ...) are not repeated.
 *
 * E-Invoice and E-Way Bill (on/off, portal username and password) are NOT
 * here on purpose: the documents manage them (the Seller step and its portal
 * authentication), and this form never sends them.
 *
 * Props:
 *   entries              the registrations (gstRegistrationForm's entries)
 *   errors               { [entry.key]: { field: message } }
 *   onChange(key, field, value)
 *   onAdd()              the Add button (none without it)
 *   onRemove(entry)      Remove - not offered on the only card
 *   disabled             while saving
 *   required             fields marked with an asterisk
 *   idPrefix             keeps ids unique when two forms are on one page
 *
 * RegistrationCard (one card) is exported too: the Company Details form shows
 * one saved registration's, the Add GST dialog a blank one. Its own props:
 *
 *   title      instead of "GST Registration <n>"
 *   children   shown in the card under its fields
 *   plain      the company-level form (Multi-GSTIN off): no frame, no heading,
 *              and no branch name, country or pincode
 */

import { Building2, Globe, Mail, Phone, Plus, Trash2, User } from 'lucide-react'

import { Field, FormGrid, SelectField, TextareaField } from '@/Components/Common/FormFields'
import { Button } from '@/Components/ui/button'
import { INDIAN_STATES } from '@/Constants/indianStates'
import { cn } from '@/Library/utils'
import { DEFAULT_COUNTRY, stateCodeOfValues } from '@/Modules/Company/gstRegistrationForm'

const STATE_OPTIONS = INDIAN_STATES.map((state) => ({ value: state.name, label: state.name }))

export function RegistrationCard({
  entry,
  index,
  title = null,
  errors = {},
  onChange,
  onRemove = null,
  disabled = false,
  required = [],
  plain = false,
  idPrefix = 'gst',
  children = null,
}) {
  const { values } = entry
  const id = (field) => `${idPrefix}-${entry.key}-${field}`
  const set = (field) => (event) => onChange(entry.key, field, event.target.value)
  const isRequired = (field) => required.includes(field)
  const stateCode = stateCodeOfValues(values)
  // A branch not saved yet: the browser is not to offer another branch's details.
  const autoComplete = entry.id === null ? 'off' : undefined

  return (
    <fieldset className={cn('space-y-3', !plain && 'rounded-md border border-border p-3')} disabled={disabled}>
      <legend className="sr-only">{title ?? `GST Registration ${index + 1}`}</legend>
      <div className={cn('flex items-center justify-between gap-2', plain && 'hidden')}>
        <p className="text-sm font-semibold text-brand">
          {title ?? `GST Registration ${index + 1}`}
          {values.comp_branch_name.trim() ? (
            <span className="font-normal text-muted-foreground"> - {values.comp_branch_name.trim()}</span>
          ) : null}
        </p>
        {onRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            disabled={disabled}
            onClick={() => onRemove(entry)}
            aria-label={`Remove GST registration ${index + 1}`}
          >
            <Trash2 />
            Remove
          </Button>
        ) : null}
      </div>

      <FormGrid>
        {plain ? null : (
          <Field
            id={id('comp_branch_name')}
            autoComplete={autoComplete}
            label="Company Branch Name"
            icon={Building2}
            required={isRequired('comp_branch_name')}
            value={values.comp_branch_name}
            error={errors.comp_branch_name}
            onChange={set('comp_branch_name')}
          />
        )}
        <Field
          id={id('comp_gstin')}
          autoComplete={autoComplete}
          label="GSTIN"
          required={isRequired('comp_gstin')}
          maxLength={15}
          inputClassName="uppercase"
          value={values.comp_gstin}
          error={errors.comp_gstin}
          onChange={(event) => onChange(entry.key, 'comp_gstin', event.target.value.toUpperCase())}
        />
        <Field
          id={id('comp_phone')}
          autoComplete={autoComplete}
          label="Phone Number"
          icon={Phone}
          inputMode="numeric"
          maxLength={10}
          required={isRequired('comp_phone')}
          value={values.comp_phone}
          error={errors.comp_phone}
          onChange={(event) => onChange(entry.key, 'comp_phone', event.target.value.replace(/\D/g, ''))}
        />
        <Field
          id={id('comp_email')}
          autoComplete={autoComplete}
          label="Email"
          type="email"
          icon={Mail}
          required={isRequired('comp_email')}
          value={values.comp_email}
          error={errors.comp_email}
          onChange={set('comp_email')}
        />
        <TextareaField
          id={id('comp_address')}
          autoComplete={autoComplete}
          label="Address"
          rows={2}
          className="sm:col-span-2"
          required={isRequired('comp_address')}
          value={values.comp_address}
          error={errors.comp_address}
          onChange={set('comp_address')}
        />
        <SelectField
          id={id('comp_state')}
          label="State"
          placeholder="Select a state"
          searchable
          searchPlaceholder="Search state..."
          required={isRequired('comp_state')}
          value={values.comp_state}
          error={errors.comp_state}
          disabled={disabled}
          onValueChange={(value) => onChange(entry.key, 'comp_state', value)}
          options={STATE_OPTIONS}
        />
        {/* Read-only: filled from the selected state (Constants/indianStates), never from the GSTIN. */}
        <Field id={id('state_code')} label="State Code" readOnly value={stateCode} placeholder="Select a state" />
        {plain ? null : (
          <Field
            id={id('comp_country')}
            autoComplete={autoComplete}
            label="Country"
            placeholder={DEFAULT_COUNTRY}
            required={isRequired('comp_country')}
            value={values.comp_country}
            error={errors.comp_country}
            onChange={set('comp_country')}
          />
        )}
        <Field
          id={id('comp_website')}
          autoComplete={autoComplete}
          label="Website"
          icon={Globe}
          value={values.comp_website}
          error={errors.comp_website}
          onChange={set('comp_website')}
        />
        {plain ? null : (
          <Field
            id={id('pincode')}
            autoComplete={autoComplete}
            label="Pincode"
            inputMode="numeric"
            maxLength={6}
            required={isRequired('pincode')}
            value={values.pincode}
            error={errors.pincode}
            onChange={(event) => onChange(entry.key, 'pincode', event.target.value.replace(/\D/g, ''))}
          />
        )}
        <Field
          id={id('gst_username')}
          label="GST Username"
          icon={User}
          autoComplete="off"
          maxLength={20}
          value={values.gst_username}
          error={errors.gst_username}
          onChange={set('gst_username')}
        />
      </FormGrid>

      {children}
    </fieldset>
  )
}

export default function GstRegistrationEditor({
  entries,
  errors = {},
  onChange,
  onAdd = null,
  onRemove,
  disabled = false,
  required = [],
  idPrefix = 'gst',
}) {
  return (
    <div className="space-y-3">
      {entries.map((entry, index) => (
        <RegistrationCard
          key={entry.key}
          entry={entry}
          index={index}
          errors={errors[entry.key]}
          onChange={onChange}
          onRemove={entries.length > 1 ? onRemove : null}
          disabled={disabled}
          required={required}
          idPrefix={idPrefix}
        />
      ))}

      {onAdd ? (
        <Button type="button" variant="outline" size="sm" onClick={onAdd} disabled={disabled}>
          <Plus />
          Add GST Registration
        </Button>
      ) : null}
    </div>
  )
}
