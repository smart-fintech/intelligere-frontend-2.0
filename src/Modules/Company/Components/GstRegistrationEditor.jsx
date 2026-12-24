/**
 * One GST registration's fields, as a card: the Company Details form shows a
 * saved one, the Add GST dialog a blank one.
 *
 * It has the registration's own details: branch name, GSTIN, phone, email,
 * address, state (and its GST state code - the selected state's own,
 * read-only, never taken from the GSTIN), country, website, pincode and
 * GST username. The company's own fields (name, PAN ...) are not repeated.
 *
 * E-Invoice and E-Way Bill (on/off, portal username and password) are NOT
 * here on purpose: the documents manage them (the Seller step and its portal
 * authentication), and this form never sends them.
 *
 * Props:
 *   entry        the registration (gstRegistrationForm's entry)
 *   index        its place in the company, for "GST Registration <n>"
 *   title        instead of "GST Registration <n>"
 *   errors       { field: message }
 *   onChange(key, field, value)
 *   disabled     while saving
 *   required     fields marked with an asterisk
 *   plain        the company-level form (one GSTIN): no frame, no heading
 *   legacy       an old-shape company (an older backend keeps its single GSTIN
 *                on the company): no branch name, country or pincode, which
 *                that backend cannot save
 *   idPrefix     keeps ids unique when two forms are on one page
 *   children     shown in the card under its fields
 */

import { Building2, Globe, Mail, Phone, User } from 'lucide-react'

import { Field, FormGrid, SelectField, TextareaField } from '@/Components/Common/FormFields'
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
  disabled = false,
  required = [],
  plain = false,
  legacy = false,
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
      <div className={cn(plain && 'hidden')}>
        <p className="text-sm font-semibold text-brand">
          {title ?? `GST Registration ${index + 1}`}
          {values.comp_branch_name.trim() ? (
            <span className="font-normal text-muted-foreground"> - {values.comp_branch_name.trim()}</span>
          ) : null}
        </p>
      </div>

      <FormGrid>
        {legacy ? null : (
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
        {legacy ? null : (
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
        {legacy ? null : (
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
