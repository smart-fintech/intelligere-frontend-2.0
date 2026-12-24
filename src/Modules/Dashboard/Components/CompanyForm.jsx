/**
 * The Company Details form card, on the left of the Company Details page.
 *
 * ------------------------------------------------------------------
 * EDIT ONLY
 * ------------------------------------------------------------------
 * Companies are added from the header (the + beside the company picker), so
 * this form never creates one: it shows one existing company and changes it.
 * Its only action is Update.
 *
 * The company NAME is shown but cannot be changed - it is read-only here and
 * is never part of what is sent.
 *
 * Which company is shown is the page's decision (the one of the GST line
 * whose Edit was clicked, or else the one the header is working in). The page
 * gives this component a new `key` for another company and for every Edit, so
 * each remounts it and the fields fill in from the record - nothing typed
 * before is kept, and no effect copies the record into state.
 *
 * ------------------------------------------------------------------
 * WHICH FORM
 * ------------------------------------------------------------------
 *   one GSTIN    the company-level form: the company's fields, with its only
 *                GST registration's - all of them (branch name, GSTIN,
 *                address, country, pincode ...) - among them. Only an
 *                old-shape company leaves out the ones its backend cannot save
 *   several      ONE GST registration - its form, with the company's own
 *                fields (PAN, CST, VAT, Udyam, Category) at the bottom. A
 *                company with several, or with multiple_gstin, and any
 *                registration opened with Edit
 *
 * multiple_gstin is set when the company is created (Add Company). It is only
 * read here - never changed, never sent - and Add GST is there only when it is
 * true (canAddGstRegistration).
 *
 * The registration shown is found by its gstin_registration_id:
 *
 *   `editKey`     the one whose Edit was clicked in the Company List, whatever
 *                 the header has selected - All included
 *   otherwise     the one selected for this company (the header's dropdown).
 *                 With All selected, or none added yet, a note takes its place
 *
 * What the fields show is read from the company record, with only what the
 * user has typed (`draft`) kept here - so a registration changed elsewhere on
 * the page is never shown out of date. A draft belongs to one registration:
 * another one drops it (and says so), so nothing hidden is ever saved.
 *
 * ------------------------------------------------------------------
 * WHAT IS SENT
 * ------------------------------------------------------------------
 *   PUT tally/user-companies-list/   { company_id, ...only the changed fields }
 *
 * Only what the user actually edited goes up, so a field the list did not
 * return can never be blanked by saving the form.
 *
 * The company's own fields (PAN, VAT, CST, Udyam, Category) go on the company.
 * The registration shown goes through tally/company-gst-registration/ - with
 * the company's company_id AND the registration's own gstin_registration_id:
 *
 *   PUT   { company_id, gstin_registration_id, ...changed }
 *
 * A new one is added in its own dialog (the page's - GstRegistrationDialog);
 * one is deleted from its line in the Company List, never here.
 *
 * Entity Type (`entity_type`, a company field) is there for ERP Intelligere
 * users only - whatever the GST registrations, Inventory Management or not -
 * and, like every company field, sent only once it is changed.
 *
 * Never an E-Invoice / E-Way Bill setting or portal login: the documents
 * keep those. An old-shape company (no gstin_registration list - an older
 * backend) gets its single GSTIN's fields flat on the company, exactly as
 * before, and cannot add one. See Modules/Company/gstRegistrationForm.
 */

import { useMemo, useState } from 'react'
import { useSelector } from 'react-redux'
import { Building2, Plus } from 'lucide-react'

import { StateMessage } from '@/Components/Common/DataList'
import { Field, FormActions, FormGrid } from '@/Components/Common/FormFields'
import { Panel } from '@/Components/Common/Panel'
import { Button } from '@/Components/ui/button'
import { useCompanyGstSelection } from '@/Hooks/useActiveGstRegistration'
import { toast } from '@/Library/toast'
import EntityTypeField from '@/Modules/Company/Components/EntityTypeField'
import { RegistrationCard } from '@/Modules/Company/Components/GstRegistrationEditor'
import { knownEntityType, selectShowsEntityType } from '@/Modules/Company/entityType'
import {
  LEGACY_FORM_FIELDS,
  entryChanges,
  entryFromRegistration,
  validateRegistrations,
} from '@/Modules/Company/gstRegistrationForm'
import { updateCompany, updateGstRegistration } from '@/Services/Company/companyService'
import {
  canAddGstRegistration,
  findGstRegistration,
  gstRegistrationLabel,
  registrationKey,
  usesGstRegistrationList,
} from '@/Services/Company/gstRegistrationService'

/*
 * The COMPANY's own fields the user may change, named exactly as the company
 * API names them. The GST registration's fields (address, email, phone,
 * website, GSTIN, state, GST username ...) are edited on its entry - see
 * gstRegistrationForm - and saved through tally/company-gst-registration/.
 *
 * `cst_no`, `udyam` and `category` are not in the list reply today. They are
 * shown empty and, like every field here, only sent once the user types into
 * them.
 */
const EDITABLE_FIELDS = ['cst_no', 'vat_no', 'pan_no', 'udyam', 'category', 'entity_type']

// Codes written in capitals whatever case they are typed in.
const UPPERCASE_FIELDS = new Set(['pan_no', 'udyam'])

/** A company record as form values - every field text, null and missing as ''. */
const formFrom = (company) =>
  Object.fromEntries(
    EDITABLE_FIELDS.map((field) => {
      const value = company?.[field]
      const textValue = value === null || value === undefined ? '' : String(value)
      return [field, field === 'entity_type' ? knownEntityType(textValue) : textValue]
    }),
  )

/** A field's value as it would be saved: trimmed, and capitalised where it is a code. */
const cleaned = (field, value) => {
  const text = value.trim()
  return UPPERCASE_FIELDS.has(field) ? text.toUpperCase() : text
}

/** Nothing typed into the registration `key` yet. `lost`: the branch whose unsaved changes were dropped to show this one. */
const emptyDraft = (key, lost = '') => ({ key, name: '', values: {}, errors: {}, lost })

/**
 * Props:
 *   company     the company record to show, or null
 *   isActive    it is the company the header is working in
 *   editKey     the registration being edited (registrationKey), or null for
 *               the one selected
 *   onSaved()   reloads the company list - returns the reload (a fetchCompanies
 *               dispatch, whose `.unwrap()` fails when the reload does)
 *   onAddGst()  opens the dialog that adds a GST registration to this company
 */
export default function CompanyForm({ company, isActive = false, editKey = null, onSaved, onAddGst }) {
  // Entity Type is shown - and can be sent - for ERP Intelligere users only.
  const isIntelligere = useSelector(selectShowsEntityType)
  // What the company holds, as last loaded or saved - what "changed" is
  // measured against - and what the fields show now.
  const [saved, setSaved] = useState(() => formFrom(company))
  const [form, setForm] = useState(() => formFrom(company))
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)

  /* ---- The GST registration shown ----
     Only a company that came with a gstin_registration list can have more
     than one: an older backend keeps a single GSTIN on the company. */
  const supportsMultiple = usesGstRegistrationList(company)
  const selection = useCompanyGstSelection(company)
  const { registrations } = selection
  const edited = editKey === null ? null : findGstRegistration(company, editKey)
  const registration = edited ?? selection.registration
  const allSelected = !edited && selection.allSelected
  const several = registrations.length > 1
  const index = registrations.indexOf(registration)
  const branchName = registration ? gstRegistrationLabel(registration, index).primary : ''

  // One registration's own form, rather than the company-level one.
  const multiple = supportsMultiple && (Boolean(edited) || several || company?.multiple_gstin === true)

  const shownKey = `${multiple ? 'on' : 'off'}:${allSelected ? 'all' : registrationKey(registration)}`
  const [draft, setDraft] = useState(() => emptyDraft(shownKey))
  // Another one: what was typed into the last one goes with it.
  if (draft.key !== shownKey) setDraft(emptyDraft(shownKey, Object.keys(draft.values).length > 0 ? draft.name : ''))

  const savedEntry = useMemo(
    () => (registration ? entryFromRegistration(registration) : null),
    [registration],
  )
  const entry = savedEntry ? { ...savedEntry, values: { ...savedEntry.values, ...draft.values } } : null

  const setField = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }))
    setErrors((previous) => ({ ...previous, [field]: undefined }))
  }

  /** Changes one field of the registration shown; put back as it was saved, it is no longer a change. */
  const setRegistrationField = (key, field, value) => {
    setDraft((previous) => {
      const values = { ...previous.values, [field]: value }
      if (value === savedEntry.saved[field]) delete values[field]
      return { ...previous, name: branchName, values, errors: { ...previous.errors, [field]: undefined }, lost: '' }
    })
  }

  /** The company list read again - false when that failed (the page shows why; what was saved stands). */
  const reload = async () => {
    try {
      await onSaved?.()?.unwrap?.()
      return true
    } catch {
      return false
    }
  }

  /**
   * Checks the form and returns an object of error messages.
   *
   * The company's fields are optional, so each is checked for shape only
   * when it has something in it - an empty field never blocks an update.
   */
  const validate = () => {
    const found = {}
    const pan = form.pan_no.trim().toUpperCase()
    if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) found.pan_no = 'Enter a valid 10-character PAN'
    return found
  }

  /** The errors of the registration shown - only those of fields the form has. */
  const validateGst = () => {
    if (!entry) return {}
    const otherGstins = registrations.filter((other) => other !== registration).map((other) => other.comp_gstin)
    const found = validateRegistrations([entry], { required: multiple ? ['comp_branch_name'] : [], otherGstins })[entry.key] ?? {}
    return supportsMultiple ? found : Object.fromEntries(Object.entries(found).filter(([field]) => LEGACY_FORM_FIELDS.includes(field)))
  }

  /**
   * What Update sends, worked out from the form:
   *
   *   company        PUT tally/user-companies-list/ { company_id, ...changed
   *                  company fields } - an old-shape company's single GSTIN
   *                  fields here too, flat, as before. Never multiple_gstin
   *   registration   the changed fields of the registration shown, for
   *                  tally/company-gst-registration/
   */
  const planSave = () => {
    const changedCompany = EDITABLE_FIELDS.reduce((payload, field) => {
      if (field === 'entity_type' && !isIntelligere) return payload
      const value = cleaned(field, form[field])
      if (value !== saved[field]) payload[field] = value
      return payload
    }, {})
    const companyFields = { ...changedCompany }
    let registrationFields = {}
    if (entry && supportsMultiple) registrationFields = entryChanges(entry)
    else if (entry) Object.assign(companyFields, entryChanges(entry, LEGACY_FORM_FIELDS))
    return { changedCompany, companyFields, registrationFields }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!company || submitting) return

    const found = validate()
    const gstFound = validateGst()
    setErrors(found)
    setDraft((previous) => ({ ...previous, errors: gstFound }))
    if (Object.keys(found).length > 0 || Object.keys(gstFound).length > 0) {
      toast.error('Check the highlighted fields.')
      return
    }

    const { changedCompany, companyFields, registrationFields } = planSave()
    const changesRegistration = Object.keys(registrationFields).length > 0
    if (Object.keys(companyFields).length === 0 && !changesRegistration) {
      toast.info('Nothing has been changed.')
      return
    }

    setSubmitting(true)
    let saves = 0
    let registrationSaved = true
    try {
      // 1. The company itself.
      if (Object.keys(companyFields).length > 0) {
        await updateCompany({ company_id: company.company_id, ...companyFields })
        saves += 1
        // What was just saved is the new starting point, so saving again
        // without further edits correctly says "nothing has been changed".
        const nowSaved = { ...saved, ...changedCompany }
        setSaved(nowSaved)
        setForm(nowSaved)
      }
    } catch (failure) {
      // `failure.message` is the backend's own text (see authService). Nothing else is sent.
      toast.error(failure.message)
      setSubmitting(false)
      return
    }

    // 2. The registration on its own: refused, the company's changes still stand.
    if (changesRegistration) {
      try {
        await updateGstRegistration(company.company_id, entry.id, registrationFields)
        saves += 1
      } catch (failure) {
        registrationSaved = false
        toast.error(`${branchName}: ${failure.message}`)
      }
    }

    if (saves > 0) {
      toast.success(`${company.comp_name} has been updated.`)
      // Read back from the new list; what was typed is kept only while it is not saved (or could not be read back).
      if (await reload()) {
        if (registrationSaved) setDraft((previous) => emptyDraft(previous.key))
      }
    }
    setSubmitting(false)
  }

  // No company to show: nothing is selected in the header and no Edit has
  // been clicked yet.
  if (!company) {
    return (
      <Panel title="Company Details">
        <StateMessage icon={Building2} title="No company selected">
          Choose a company in the header, or open one in the list and click Edit on its GST registration.
        </StateMessage>
      </Panel>
    )
  }

  /** PAN, CST, VAT, Udyam, Category - the company's own, in either form. */
  const companyFields = (
    <FormGrid>
      <Field
        id="pan_no"
        label="PAN Number"
        maxLength={10}
        value={form.pan_no}
        error={errors.pan_no}
        disabled={submitting}
        inputClassName="uppercase"
        onChange={(e) => setField('pan_no', e.target.value.toUpperCase())}
      />

      <Field
        id="cst_no"
        label="CST Number"
        value={form.cst_no}
        disabled={submitting}
        onChange={(e) => setField('cst_no', e.target.value)}
      />

      <Field
        id="vat_no"
        label="VAT Number"
        value={form.vat_no}
        disabled={submitting}
        onChange={(e) => setField('vat_no', e.target.value)}
      />

      <Field
        id="udyam"
        label="Udyam Number"
        value={form.udyam}
        disabled={submitting}
        inputClassName="uppercase"
        onChange={(e) => setField('udyam', e.target.value.toUpperCase())}
      />

      <Field
        id="category"
        label="Category"
        value={form.category}
        disabled={submitting}
        onChange={(e) => setField('category', e.target.value)}
      />

      {/* ERP Intelligere only (the field's own rule, shared with Add
            Company) - a company field, so it is here for every company,
            however many GST registrations it has. */}
      <EntityTypeField
        value={form.entity_type}
        disabled={submitting}
        onChange={(value) => setField('entity_type', value)}
      />
    </FormGrid>
  )

  return (
    <Panel
      title="Company Details"
      actions={
        canAddGstRegistration(company) ? (
          <Button type="button" size="sm" icon={Plus} disabled={submitting} onClick={onAddGst}>
            Add GST
          </Button>
        ) : null
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Read-only, and never sent: a company keeps its name. */}
        <Field id="comp_name" label="Company Name" readOnly value={company.comp_name ?? ''} />


        {draft.lost ? (
          <p role="status" className="text-xs text-muted-foreground">
            Your unsaved changes to {draft.lost} were not kept.
          </p>
        ) : null}

        {entry ? (
          <RegistrationCard
            // Another registration is another card: nothing of the last one's stays in a field.
            key={shownKey}
            idPrefix="company-form-gst"
            entry={entry}
            index={index}
            title={multiple ? 'GST Registration' : 'Company Details'}
            errors={draft.errors}
            onChange={setRegistrationField}
            disabled={submitting}
            required={multiple ? ['comp_branch_name'] : []}
            plain={!multiple}
            legacy={!supportsMultiple}
          >
            {companyFields}
          </RegistrationCard>
        ) : (
          <>
            {multiple ? (
              <div className="rounded-md border border-dashed border-border" data-testid="no-gst-shown">
                {allSelected ? (
                  <StateMessage icon={Building2} title="All GST registrations are selected">
                    {isActive ? 'Select one in the header to see it here, or edit one' : 'Edit one'} in the Company List.
                  </StateMessage>
                ) : (
                  <StateMessage icon={Building2} title="No GST registration yet">
                    Use Add GST above to add one.
                  </StateMessage>
                )}
              </div>
            ) : null}
            {companyFields}


          </>
        )}

        {/* ---------------- Action ----------------
            Update only - there is no Create here. */}
        <FormActions>
          <Button type="submit" loading={submitting} disabled={submitting}>
            {submitting ? 'Updating...' : 'Update'}
          </Button>
        </FormActions>
      </form>
    </Panel>
  )
}
