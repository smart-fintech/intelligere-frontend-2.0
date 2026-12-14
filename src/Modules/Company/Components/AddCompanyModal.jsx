/**
 * The Add company form, in a modal.
 *
 * Opened by the Add company button in the header (see CompanySwitcher).
 * It POSTs to tally/intelligere-company-create/, and that reply is the new
 * full list of companies - which is handed back through `onCreated` so the
 * picker beside the button updates without a second call.
 *
 * ------------------------------------------------------------------
 * TWO WAYS TO FILL THIS IN
 * ------------------------------------------------------------------
 * The "Fill from GSTIN" switch at the top chooses between them:
 *
 *   OFF (normal)   every field is shown and typed in by hand.
 *
 *   ON  (lookup)   every field is hidden except the GST number. The button
 *                  becomes "Fetch details": it looks the number up through
 *                  Services/Gst/gstService, writes the name, address, pincode
 *                  and state into the form, and switches back to the full
 *                  form so the user can add the one thing a GST record does
 *                  not carry - a mobile number - and save.
 *
 * Props:
 *   open        whether the modal is showing
 *   onOpenChange(next)  called when it should open or close
 *   onCreated(companies)  the new list, after a successful save
 *
 * ------------------------------------------------------------------
 * GST NUMBER OR PAN
 * ------------------------------------------------------------------
 * A company has a GST number, a PAN, or both - at least one. The create
 * endpoint reads no PAN (it would be dropped without a word), so one entered
 * is saved right after, on the new company, the way Company Details saves it:
 * PUT tally/user-companies-list/ { company_id, pan_no }. It is never sent as
 * a GST number, and no GST registration is made for it here.
 *
 * Every rule about what may be saved lives in `validate()` below, next to
 * the fields it is about - nothing is validated in the service layer.
 *
 * ------------------------------------------------------------------
 * MULTIPLE GST REGISTRATIONS (switch, default off)
 * ------------------------------------------------------------------
 * Off: the form above, sent as it always was. On: the company name, then one
 * card per GSTIN (branch) with its details (GstRegistrationEditor - never
 * an E-Invoice / E-Way Bill login: the documents keep those). The create
 * endpoint makes a company with ONE registration, so saving is:
 *
 *   1. POST tally/intelligere-company-create/   the company and its first
 *      registration - { comp_name, gst_no, mobile_no, comp_address, pincode,
 *      comp_state, comp_country, multiple_gstin: true }
 *      (then the PAN, when one is entered - see above)
 *   2. PUT  tally/company-gst-registration/   { company_id, gstin_registration_id
 *      (the first's), ...its other details (branch name, email ...) }
 *   3. POST tally/company-gst-registration/   { company_id, ...details } for
 *      each further registration
 *
 * If 2 or 3 fails the company still exists with what was saved; the message
 * names the registration, which can be added from Company Details.
 */

import { useState } from 'react'
import { Search } from 'lucide-react'

import { Field, FormGrid, SelectField, SwitchField } from '@/Components/Common/FormFields'
import { Modal } from '@/Components/Common/Modal'
import { Button } from '@/Components/ui/button'
import { INDIAN_STATES, findStateByGstNumber } from '@/Constants/indianStates'
import { toast } from '@/Library/toast'
import { cn } from '@/Library/utils'
import {
  addGstRegistration,
  createIntelligereCompany,
  updateCompany,
  updateGstRegistration,
} from '@/Services/Company/companyService'
import { getGstRegistrations, usesGstRegistrationList } from '@/Services/Company/gstRegistrationService'
import GstRegistrationEditor from '@/Modules/Company/Components/GstRegistrationEditor'
import {
  emptyRegistrationValues,
  entryChanges,
  newRegistrationEntry,
  validateRegistrations,
} from '@/Modules/Company/gstRegistrationForm'
import { useGstLookup } from '@/Hooks/useGstLookup'
import { isValidGstNumber } from '@/Services/Gst/gstService'
import { isValidPan } from '@/Utils/validation'

/* ------------------------------------------------------------------ */
/* The form                                                           */
/* ------------------------------------------------------------------ */

// The six fields the backend asks for, named exactly as it names them, so
// the payload is the form with nothing renamed on the way out - and pan_no,
// the company's own field, saved by a call of its own (savePan).
const EMPTY_FORM = {
  comp_name: '',
  gst_no: '',
  pan_no: '',
  mobile_no: '',
  comp_address: '',
  pincode: '',
  comp_state: '',
}

/**
 * What every registration card must have: a branch name, and what the single
 * form requires besides its GSTIN. A card's GSTIN is optional and not checked
 * for format or PAN (gstRegistrationForm) - the backend checks the further
 * cards' GSTINs when they are added.
 */
const REQUIRED_REGISTRATION_FIELDS = ['comp_branch_name', 'comp_phone', 'comp_address', 'pincode', 'comp_state']

/** The fields the create call itself saves on the first registration - not sent again by the PUT. */
const CREATE_CALL_FIELDS = ['comp_gstin', 'comp_phone', 'comp_address', 'pincode', 'comp_state', 'comp_country']

const GST_OR_PAN_REQUIRED = 'Please enter either GST Number or PAN Number.'

/** A PAN as typed: '' is fine here (see GST_OR_PAN_REQUIRED), anything else must be one. */
const panError = (pan) => (pan && !isValidPan(pan) ? 'Enter a valid 10-character PAN' : null)

/** The company just created, out of the reply's list. Names are unique; the backend saves them single-spaced. */
const nameKey = (name) => String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const findCreated = (companies, name) => companies.find((company) => nameKey(company.comp_name) === nameKey(name)) ?? null

export default function AddCompanyModal({ open, onOpenChange, onCreated }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)

  // Multiple GST Registrations: off by default; on, one card per GSTIN.
  const [multiple, setMultiple] = useState(false)
  const [entries, setEntries] = useState(() => [newRegistrationEntry()])
  const [registrationErrors, setRegistrationErrors] = useState({})

  // Whether the form is in "look it up" mode rather than "type it in" mode.
  const [lookupMode, setLookupMode] = useState(false)
  // The GST lookup, shared with the Ledger form so both behave the same -
  // see Hooks/useGstLookup. `fetching` is true while it is asking.
  const gst = useGstLookup()
  const fetching = gst.looking

  const busy = submitting || fetching

  // One handler for every field. Editing a field also clears its error, so
  // a message disappears as soon as the user starts fixing it rather than
  // sitting there until the next save.
  const setField = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }))
    setErrors((previous) => {
      const next = { ...previous, [field]: undefined }
      // Either one answers "GST Number or PAN Number", wherever it is shown.
      if (field === 'gst_no' || field === 'pan_no') {
        ;['gst_no', 'pan_no'].forEach((other) => {
          if (next[other] === GST_OR_PAN_REQUIRED) next[other] = undefined
        })
      }
      return next
    })
  }

  /**
   * Checks the form and returns an object of error messages.
   * An empty object means everything passed.
   */
  const validate = () => {
    const found = {}

    const name = form.comp_name.trim()
    if (!name) found.comp_name = 'Company name is required'
    else if (name.length < 2) found.comp_name = 'Enter at least 2 characters'

    const gst = form.gst_no.trim().toUpperCase()
    const pan = form.pan_no.trim().toUpperCase()
    if (!gst && !pan) found.gst_no = GST_OR_PAN_REQUIRED
    else if (gst && !isValidGstNumber(gst))
      found.gst_no = 'Enter a valid 15-character GST number'
    const panFound = panError(pan)
    if (panFound) found.pan_no = panFound

    if (!form.mobile_no.trim()) found.mobile_no = 'Mobile number is required'
    else if (!/^[6-9]\d{9}$/.test(form.mobile_no.trim()))
      found.mobile_no = 'Enter a valid 10-digit mobile number'

    if (!form.comp_address.trim()) found.comp_address = 'Address is required'

    if (!form.pincode.trim()) found.pincode = 'Pincode is required'
    else if (!/^[1-9][0-9]{5}$/.test(form.pincode.trim()))
      found.pincode = 'Enter a valid 6-digit pincode'

    if (!form.comp_state) found.comp_state = 'Please select a state'

    // The first two digits of a GST number ARE the state code, so a GST
    // from Gujarat filed under Maharashtra is a typo the user can fix now
    // rather than a rejected company later. Only worth saying when both
    // fields are otherwise valid.
    if (gst && !found.gst_no && !found.comp_state) {
      const gstState = findStateByGstNumber(gst)
      if (gstState && gstState.name !== form.comp_state) {
        found.gst_no = `That GST number belongs to ${gstState.name}`
      }
    }

    return found
  }

  const close = () => {
    // A half-typed form is thrown away on close, so opening the modal again
    // always starts clean - in the normal mode, not whichever one was last
    // used.
    setForm(EMPTY_FORM)
    setErrors({})
    setLookupMode(false)
    setMultiple(false)
    setEntries([newRegistrationEntry()])
    setRegistrationErrors({})
    onOpenChange(false)
  }

  /* ---------------------------------------------------------------- */
  /* Multiple GST Registrations                                       */
  /* ---------------------------------------------------------------- */

  /** On: the first card starts from what the single form already holds (a GSTIN lookup, say). */
  const toggleMultiple = (next) => {
    if (next) {
      setEntries([
        newRegistrationEntry({
          ...emptyRegistrationValues(),
          comp_gstin: form.gst_no.trim().toUpperCase(),
          comp_phone: form.mobile_no.trim(),
          comp_address: form.comp_address,
          pincode: form.pincode.trim(),
          comp_state: form.comp_state,
        }),
      ])
      setLookupMode(false)
    }
    setMultiple(next)
    setErrors({})
    setRegistrationErrors({})
  }

  const setRegistrationField = (key, field, value) => {
    setEntries((previous) =>
      previous.map((entry) => (entry.key === key ? { ...entry, values: { ...entry.values, [field]: value } } : entry)),
    )
    setRegistrationErrors((previous) =>
      previous[key]?.[field] ? { ...previous, [key]: { ...previous[key], [field]: undefined } } : previous,
    )
  }

  /**
   * The PAN, when one was entered, on the company just created (see the top).
   * The company stands whatever happens here, so a failure is only said.
   */
  const savePan = async (companies, name) => {
    const pan = form.pan_no.trim().toUpperCase()
    if (!pan) return
    try {
      const created = findCreated(companies, name)
      if (!created) throw new Error('the new company is not in the list yet.')
      await updateCompany({ company_id: created.company_id, pan_no: pan })
    } catch (error) {
      toast.error(`${name} was added, but its PAN was not saved: ${error.message} Add it from Company Details.`)
    }
  }

  /**
   * Multiple on: POST the company with its first registration, then PUT the
   * first's other fields and every further registration (see the top).
   */
  const createWithRegistrations = async () => {
    const name = form.comp_name.trim()
    const [first, ...rest] = entries
    const value = (field) => String(first.values[field] ?? '').trim()

    const companies = await createIntelligereCompany({
      gst_no: value('comp_gstin').toUpperCase(),
      mobile_no: value('comp_phone'),
      comp_name: name,
      comp_address: value('comp_address'),
      pincode: value('pincode'),
      comp_state: first.values.comp_state,
      comp_country: value('comp_country'),
      multiple_gstin: true,
    })

    await savePan(companies, name)

    const created = findCreated(companies, name)
    const firstSaved = getGstRegistrations(created).find((registration) => !registration.is_legacy) ?? null
    const firstExtra = Object.fromEntries(
      Object.entries(entryChanges(first)).filter(([field]) => !CREATE_CALL_FIELDS.includes(field)),
    )
    if (rest.length === 0 && Object.keys(firstExtra).length === 0) return companies

    if (!created || !usesGstRegistrationList(created)) {
      toast.warning(`${name} was added with its first GSTIN only - this server does not take more. Add them from Company Details.`)
      return companies
    }

    // The first registration's other details (branch name, email ...), by its own id.
    if (firstSaved && Object.keys(firstExtra).length > 0) {
      try {
        await updateGstRegistration(created.company_id, firstSaved.gstin_registration_id, firstExtra)
      } catch (error) {
        toast.error(`${name} was added, but GST Registration 1's details were not all saved: ${error.message}`)
      }
    }
    // Every further registration, each on its own.
    for (const [index, entry] of rest.entries()) {
      try {
        await addGstRegistration(created.company_id, entryChanges(entry))
      } catch (error) {
        toast.error(`${name} was added, but GST Registration ${index + 2} was not: ${error.message} Add it from Company Details.`)
      }
    }
    return companies
  }

  /* ---------------------------------------------------------------- */
  /* Filling the form from a GST number                               */
  /* ---------------------------------------------------------------- */

  const runLookup = async () => {
    const result = await gst.lookup(form.gst_no, {
      successMessage: 'Details filled in. Add a mobile number to finish.',
    })

    if (result.fieldError) {
      setErrors({ gst_no: result.fieldError })
      return
    }

    // Failed: the message has been shown and the form is left as it was.
    if (!result.details) return

    const details = result.details

    // Only what came back is written; anything the record does not carry
    // keeps whatever was already typed. A GST record has no mobile number at
    // all, which is why the form reopens after this.
    setForm((previous) => ({
      ...previous,
      gst_no: details.gstNumber || previous.gst_no.trim().toUpperCase(),
      comp_name: details.name || previous.comp_name,
      comp_address: details.address || previous.comp_address,
      pincode: details.pincode || previous.pincode,
      comp_state: details.state || previous.comp_state,
    }))
    setErrors({})

    // Back to the full form, so the user can see what arrived, add the
    // mobile number, and save.
    setLookupMode(false)
  }

  /* ---------------------------------------------------------------- */
  /* Saving                                                           */
  /* ---------------------------------------------------------------- */

  const handleSubmit = async (event) => {
    event.preventDefault()

    // In lookup mode the button fetches instead of saving - there is not
    // enough in the form to save yet.
    if (lookupMode) {
      runLookup()
      return
    }

    if (multiple) {
      const name = form.comp_name.trim()
      const nameError = !name ? 'Company name is required' : name.length < 2 ? 'Enter at least 2 characters' : null
      const gstFound = validateRegistrations(entries, { required: REQUIRED_REGISTRATION_FIELDS })
      const firstPhone = String(entries[0]?.values.comp_phone ?? '').trim()
      // The create call takes the first registration's mobile, under the single form's rule.
      if (firstPhone && !/^[6-9]\d{9}$/.test(firstPhone) && !gstFound[entries[0].key]?.comp_phone) {
        gstFound[entries[0].key] = { ...gstFound[entries[0].key], comp_phone: 'Enter a valid 10-digit mobile number' }
      }
      const pan = form.pan_no.trim().toUpperCase()
      const anyGstin = entries.some((entry) => String(entry.values.comp_gstin ?? '').trim())
      const found = {}
      if (nameError) found.comp_name = nameError
      const panFound = !pan && !anyGstin ? GST_OR_PAN_REQUIRED : panError(pan)
      if (panFound) found.pan_no = panFound
      setErrors(found)
      setRegistrationErrors(gstFound)
      if (Object.keys(found).length > 0 || Object.keys(gstFound).length > 0) return

      setSubmitting(true)
      try {
        const companies = await createWithRegistrations()
        toast.success(`${name} has been added.`)
        onCreated?.(companies)
        close()
      } catch (error) {
        toast.error(error.message)
      } finally {
        setSubmitting(false)
      }
      return
    }

    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSubmitting(true)

    try {
      // Trimmed here, once, so no stray space is ever saved. GST is sent in
      // upper case because that is the only form the backend recognises.
      const companies = await createIntelligereCompany({
        gst_no: form.gst_no.trim().toUpperCase(),
        mobile_no: form.mobile_no.trim(),
        comp_name: form.comp_name.trim(),
        comp_address: form.comp_address.trim(),
        pincode: form.pincode.trim(),
        comp_state: form.comp_state,
      })

      // Before the list is read again (onCreated), so the new company arrives with it.
      await savePan(companies, form.comp_name.trim())

      toast.success(`${form.comp_name.trim()} has been added.`)
      // The reply IS the new list, so the picker is handed it directly.
      onCreated?.(companies)
      close()
    } catch (error) {
      // `error.message` is the text the backend sent, nothing else.
      toast.error(error.message)
    } finally {
      setSubmitting(false)
    }
  }

  // The same field in both forms - the company has one PAN, however many GSTINs.
  const panField = (
    <Field
      id="pan_no"
      label="PAN Number"
      maxLength={10}
      value={form.pan_no}
      error={errors.pan_no}
      onChange={(e) => setField('pan_no', e.target.value.toUpperCase())}
      inputClassName="uppercase"
    />
  )

  return (
    <Modal
      open={open}
      // Closing by Escape or by the X goes through the same tidy-up as
      // Cancel, so there is one way out and it always clears the form.
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title="Add Company"
      // Wider with one card per GSTIN.
      size={multiple ? 'xl' : 'lg'}
      // While a request is in flight the modal cannot be dismissed by
      // accident - it would carry on regardless and the user would never
      // see whether it worked.
      closeOnBackdropClick={!busy}
      closeOnEsc={!busy}
      showCloseButton={!busy}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>
            Cancel
          </Button>

          {/* `form="add-company-form"` links this button to the form below,
              which is what makes the Enter key work as well as the click. */}
          <Button
            type="submit"
            form="add-company-form"
            loading={busy}
            icon={lookupMode ? Search : undefined}
          >
            {fetching
              ? 'Fetching...'
              : submitting
                ? 'Adding...'
                : lookupMode
                  ? 'Fetch Details'
                  : 'Add Company'}
          </Button>
        </>
      }
    >
      <form id="add-company-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {/* ---------------- Fill from GSTIN ----------------
              The single-GSTIN form's; turning Multiple on carries what it filled into the first card. */}
          {multiple ? null : (
            <SwitchField
              id="fill-from-gstin"
              label="Fill from GSTIN"
              checked={lookupMode}
              disabled={busy}
              onCheckedChange={(next) => {
                setLookupMode(next)
                setErrors({})
              }}
            />
          )}

          {/* ---------------- Multiple GST Registrations ---------------- */}
          {lookupMode ? null : (
            <SwitchField
              id="add-multiple-gstin"
              label="Multiple GST Registrations"
              checked={multiple}
              disabled={busy}
              onCheckedChange={toggleMultiple}
            />
          )}
        </div>

        {multiple ? (
          <>
            <FormGrid>
              <Field
                id="comp_name"
                label="Company Name"
                required
                value={form.comp_name}
                error={errors.comp_name}
                onChange={(e) => setField('comp_name', e.target.value)}
              />
              {panField}
            </FormGrid>
            <GstRegistrationEditor
              idPrefix="add-company-gst"
              entries={entries}
              errors={registrationErrors}
              onChange={setRegistrationField}
              onAdd={() => setEntries((previous) => [...previous, newRegistrationEntry()])}
              onRemove={(removed) => setEntries((previous) => previous.filter((entry) => entry.key !== removed.key))}
              disabled={busy}
              required={REQUIRED_REGISTRATION_FIELDS}
            />
          </>
        ) : (
        <FormGrid>
          {/* The GST number is the one field shown in BOTH modes - it is
              what the lookup needs, and what the company is saved with. On
              its own it takes the full width. */}
          {lookupMode ? null : (
            <>
              <Field
                id="comp_name"
                label="Company Name"
                required
                value={form.comp_name}
                error={errors.comp_name}
                onChange={(e) => setField('comp_name', e.target.value)}
              />
            </>
          )}
          <Field
            id="gst_no"
            label="GST Number"
            // Needed for the lookup; otherwise it or the PAN will do (validate).
            required={lookupMode}
            maxLength={15}
            autoFocus={lookupMode}
            // Typed in lower case, stored in upper - the user does not have
            // to hold shift for fifteen characters.
            value={form.gst_no}
            error={errors.gst_no}
            onChange={(e) => setField('gst_no', e.target.value.toUpperCase())}
            inputClassName="uppercase"
            className={cn(lookupMode && 'sm:col-span-2')}
          />

          {/* ---------------- Everything else ----------------
              Hidden entirely in lookup mode rather than greyed out: in that
              mode they are not waiting for input, they are about to be
              filled in. */}
          {lookupMode ? null : (
            <>
              {panField}

              <Field
                id="mobile_no"
                label="Mobile Number"
                required
                inputMode="numeric"
                maxLength={10}
                // Anything that is not a digit is dropped as it is typed, so
                // the field cannot hold a value validation would reject.
                value={form.mobile_no}
                error={errors.mobile_no}
                onChange={(e) => setField('mobile_no', e.target.value.replace(/\D/g, ''))}
              />

              <Field
                id="pincode"
                label="Pincode"
                required
                inputMode="numeric"
                maxLength={6}
                value={form.pincode}
                error={errors.pincode}
                onChange={(e) => setField('pincode', e.target.value.replace(/\D/g, ''))}
              />

              <SelectField
                id="comp_state"
                label="State"
                required
                placeholder="Select a state"
                value={form.comp_state}
                error={errors.comp_state}
                onValueChange={(value) => setField('comp_state', value)}
                options={INDIAN_STATES.map((state) => ({ value: state.name, label: state.name }))}
              />

              <Field
                id="comp_address"
                label="Address"
                required
                className="sm:col-span-2"
                value={form.comp_address}
                error={errors.comp_address}
                onChange={(e) => setField('comp_address', e.target.value)}
              />
            </>
          )}
        </FormGrid>
        )}
      </form>
    </Modal>
  )
}
