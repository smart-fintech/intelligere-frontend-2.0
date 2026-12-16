/**
 * Adds one GST registration (branch) to a company, in a dialog. Company
 * Details opens it from its form's Add GST and from the opened company row's,
 * both only there when the company has multiple_gstin (canAddGstRegistration).
 * An existing one is edited in the Company Details form, not here.
 *
 * The form opens BLANK every time - every field empty,
 * Country included: nothing is taken from the selected branch or any other.
 * Its request is a POST, so adding can never change an existing branch:
 *   POST tally/company-gst-registration/ { company_id, ...filled fields }
 * The company's multiple_gstin is never changed here; without it the backend
 * refuses a second registration.
 *
 * The checks (gstRegistrationForm):
 *   Branch Name   required
 *   GSTIN         optional, not checked for format or PAN here (the backend
 *                 checks one it is sent; its message is shown as it is) -
 *                 only refused when the company already has it
 *   State Code    the selected state's own (read-only)
 *
 * Props:
 *   open, onOpenChange
 *   company        the company it belongs to
 *   onSaved()      after a successful save - the caller reloads the company
 *                  list (awaited, so it is up to date when the dialog closes)
 *
 * What it holds is set once, when it is mounted: give it a new `key` each time
 * it is opened.
 */

import { useState } from 'react'
import { Plus, Search } from 'lucide-react'

import { Field, SwitchField } from '@/Components/Common/FormFields'
import { Modal } from '@/Components/Common/Modal'
import { Button } from '@/Components/ui/button'
import { useGstLookup } from '@/Hooks/useGstLookup'
import { toast } from '@/Library/toast'
import { RegistrationCard } from '@/Modules/Company/Components/GstRegistrationEditor'
import {
  emptyRegistrationValues,
  entryChanges,
  newRegistrationEntry,
  validateRegistrations,
} from '@/Modules/Company/gstRegistrationForm'
import { addGstRegistration } from '@/Services/Company/companyService'
import { getGstRegistrations } from '@/Services/Company/gstRegistrationService'

const REQUIRED = ['comp_branch_name']

/** Every field empty - Country too (India is only its placeholder; the backend reads an empty one as India). */
const blankEntry = () => newRegistrationEntry({ ...emptyRegistrationValues(), comp_country: '' })
const FORM_ID = 'gst-registration-form'

export default function GstRegistrationDialog({ open, onOpenChange, company, onSaved }) {
  const [entry, setEntry] = useState(blankEntry)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  /*
   * "Fill from GSTIN" - the Ledger form's switch and lookup (Hooks/useGstLookup).
   * While it is on, only the GSTIN and Fetch Details are shown; a successful
   * fetch fills the fields and switches back, so they can be checked and
   * edited before Add GST. Off, the form is filled in by hand as before.
   */
  const [gstMode, setGstMode] = useState(false)
  const gst = useGstLookup()
  const busy = saving || gst.looking

  const close = () => {
    if (!busy) onOpenChange(false)
  }

  const setField = (key, field, value) => {
    setEntry((previous) => (previous.key === key ? { ...previous, values: { ...previous.values, [field]: value } } : previous))
    setErrors((previous) => (previous[field] ? { ...previous, [field]: undefined } : previous))
  }

  const toggleGstMode = (next) => {
    setGstMode(next)
    setErrors({})
  }

  /**
   * Looks up the GSTIN the user typed and writes what comes back into the new
   * registration. As on the Ledger form, a value the record carries replaces
   * the field and one it does not carry leaves it alone. The registration type
   * has no field in this form (nor in what is sent), so it is not written.
   */
  const runGstLookup = async () => {
    const result = await gst.lookup(entry.values.comp_gstin, { successMessage: 'Details filled in from GSTIN.' })

    if (result.fieldError) {
      setErrors({ comp_gstin: result.fieldError })
      return
    }
    // Failed: the message has been shown and every field is left as it was.
    if (!result.details) return

    const details = result.details
    setEntry((previous) => ({
      ...previous,
      values: {
        ...previous.values,
        comp_gstin: details.gstNumber || previous.values.comp_gstin.trim().toUpperCase(),
        // The name the GST record carries, as the Ledger form names a party.
        comp_branch_name: details.legalName || details.name || previous.values.comp_branch_name,
        // No city field: the district goes on the end of the address, as on the Ledger form.
        comp_address: [details.address, details.district].filter(Boolean).join(', ') || previous.values.comp_address,
        pincode: details.pincode || previous.values.pincode,
        comp_state: details.state || previous.values.comp_state,
      },
    }))
    setErrors({})
    setGstMode(false)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!company || busy) return

    // In GSTIN mode the button (and Enter) fetches instead of saving.
    if (gstMode) {
      runGstLookup()
      return
    }

    const otherGstins = getGstRegistrations(company).map((other) => other.comp_gstin)
    const found = validateRegistrations([entry], { required: REQUIRED, otherGstins })[entry.key] ?? {}
    setErrors(found)
    if (Object.keys(found).length > 0) {
      toast.error('Check the highlighted fields.')
      return
    }

    setSaving(true)
    try {
      const response = await addGstRegistration(company.company_id, entryChanges(entry))
      toast.success(response?.msg || 'GST registration added.')
      await onSaved?.()
      onOpenChange(false)
    } catch (failure) {
      // The backend's own text (an invalid or duplicate GSTIN, say); the form keeps what was typed.
      toast.error(failure.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title="Add GST Registration"
      description={company ? `A new GST registration for ${company.comp_name}.` : undefined}
      size="lg"
      closeOnBackdropClick={!busy}
      closeOnEsc={!busy}
      showCloseButton={!busy}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>
            Cancel
          </Button>
          {gstMode ? (
            <Button type="submit" form={FORM_ID} loading={gst.looking} icon={Search}>
              {gst.looking ? 'Fetching...' : 'Fetch Details'}
            </Button>
          ) : (
            <Button type="submit" form={FORM_ID} loading={saving} icon={saving ? undefined : Plus}>
              {saving ? 'Adding...' : 'Add GST'}
            </Button>
          )}
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-3">
        <div className="flex justify-end">
          <SwitchField
            id="gst-dialog-fill-from-gstin"
            label="Fill from GSTIN"
            checked={gstMode}
            disabled={busy}
            onCheckedChange={toggleGstMode}
          />
        </div>

        {gstMode ? (
          /* As on the Ledger form: only the GSTIN until the fetch fills the rest. */
          <Field
            id="gst-dialog-gstin-lookup"
            label="GSTIN"
            required
            maxLength={15}
            autoFocus
            autoComplete="off"
            placeholder="Enter GSTIN"
            value={entry.values.comp_gstin}
            error={errors.comp_gstin}
            disabled={gst.looking}
            inputClassName="uppercase"
            onChange={(e) => setField(entry.key, 'comp_gstin', e.target.value.toUpperCase())}
          />
        ) : (
          <RegistrationCard
            entry={entry}
            index={0}
            title="New GST Registration"
            errors={errors}
            onChange={setField}
            disabled={saving}
            required={REQUIRED}
            idPrefix="gst-dialog"
          />
        )}
      </form>
    </Modal>
  )
}
