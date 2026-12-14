/**
 * Adds one GST registration (branch) to a company, in a dialog. Company
 * Details opens it from its form's Add GST and from the opened company row's.
 * An existing one is edited in the Company Details form, not here.
 *
 * The form opens BLANK every time - every field empty, Country included:
 * nothing is taken from the selected branch or any other. Its request is a
 * POST, so adding can never change an existing branch:
 *   1. the company has a registration but multiple_gstin is not on yet  ->
 *      PUT tally/user-companies-list/ { company_id, multiple_gstin: true } -
 *      the backend refuses a second registration without it
 *   2. POST tally/company-gst-registration/ { company_id, ...filled fields }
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
import { Plus } from 'lucide-react'

import { Modal } from '@/Components/Common/Modal'
import { Button } from '@/Components/ui/button'
import { toast } from '@/Library/toast'
import { RegistrationCard } from '@/Modules/Company/Components/GstRegistrationEditor'
import {
  emptyRegistrationValues,
  entryChanges,
  newRegistrationEntry,
  validateRegistrations,
} from '@/Modules/Company/gstRegistrationForm'
import { addGstRegistration, updateCompany } from '@/Services/Company/companyService'
import { getGstRegistrations } from '@/Services/Company/gstRegistrationService'

const REQUIRED = ['comp_branch_name']

/** Every field empty - Country too (India is only its placeholder; the backend reads an empty one as India). */
const blankEntry = () => newRegistrationEntry({ ...emptyRegistrationValues(), comp_country: '' })
const FORM_ID = 'gst-registration-form'

export default function GstRegistrationDialog({ open, onOpenChange, company, onSaved }) {
  const [entry, setEntry] = useState(blankEntry)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const close = () => {
    if (!saving) onOpenChange(false)
  }

  const setField = (key, field, value) => {
    setEntry((previous) => (previous.key === key ? { ...previous, values: { ...previous.values, [field]: value } } : previous))
    setErrors((previous) => (previous[field] ? { ...previous, [field]: undefined } : previous))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!company || saving) return

    const registrations = getGstRegistrations(company)
    const otherGstins = registrations.map((other) => other.comp_gstin)
    const found = validateRegistrations([entry], { required: REQUIRED, otherGstins })[entry.key] ?? {}
    setErrors(found)
    if (Object.keys(found).length > 0) {
      toast.error('Check the highlighted fields.')
      return
    }

    setSaving(true)
    try {
      if (registrations.length > 0 && company.multiple_gstin !== true) {
        await updateCompany({ company_id: company.company_id, multiple_gstin: true })
      }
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
      closeOnBackdropClick={!saving}
      closeOnEsc={!saving}
      showCloseButton={!saving}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving} icon={saving ? undefined : Plus}>
            {saving ? 'Adding...' : 'Add GST'}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate>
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
      </form>
    </Modal>
  )
}
