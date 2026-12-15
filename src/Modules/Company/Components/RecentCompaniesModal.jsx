/**
 * "Delete Company" - asked before a Tally Gold user's Refresh when the
 * backend still has recent companies on record.
 *
 * The recent companies are the ones the Tally fetch has JUST created (GET
 * tally/recent_companies/ returns the caller's companies made in the last
 * 15 seconds), so "adding" one means keeping it: there is no add request,
 * the company list reloaded after the modal closes is what shows it. Every
 * company is listed with a checkbox, NONE TICKED when it opens - the old
 * app's "Company Fetch From Tally" rule:
 *
 *   ticked     ADD it      - kept, never sent to the Delete API
 *   unticked   DELETE it   - its Comp_id goes in the payload
 *
 * "Continue" hands both lists to the screen, which deletes the unticked ones
 * (none unticked -> no Delete call). "Continue Without Delete" keeps them all.
 *
 *   <RecentCompaniesModal
 *     open={Boolean(recent)}
 *     companies={recent ?? []}          [{ Comp_id, Comp_name }]
 *     busy={processing}
 *     onContinue={(deleteIds, addIds) => ...}   UNTICKED / TICKED ids (either may be [])
 *     onSkip={() => ...}                "Continue Without Delete"
 *     onCancel={() => ...}              the X / Escape / backdrop
 *   />
 *
 * The screen that opens it owns the requests, so this holds nothing but the
 * ticks - the same split as ConfirmDialog.
 */

import { useState } from 'react'

import { Modal } from '@/Components/Common/Modal'
import { Button } from '@/Components/ui/button'
import { Checkbox } from '@/Components/ui/checkbox'
import { Label } from '@/Components/ui/label'

export default function RecentCompaniesModal({
  open,
  companies = [],
  busy = false,
  onContinue,
  onSkip,
  onCancel,
}) {
  // The Comp_ids the user TICKED - the ones to add (keep). Empty means none
  // is ticked, which is how each opening starts: the modal is unmounted
  // while closed, so no tick survives from an earlier Refresh.
  const [ticked, setTicked] = useState(() => new Set())

  const toggle = (companyId, checked) => {
    setTicked((previous) => {
      const next = new Set(previous)
      if (checked) next.add(companyId)
      else next.delete(companyId)
      return next
    })
  }

  // In the list's own order, so the payload reads the same as the screen.
  // A Set per id, so a company listed twice is still sent once.
  const unique = (ids) => [...new Set(ids)]
  const allIds = companies.map((company) => company.Comp_id)
  const addIds = unique(allIds.filter((companyId) => ticked.has(companyId)))
  const deleteIds = unique(allIds.filter((companyId) => !ticked.has(companyId)))

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onCancel?.()
      }}
      title="Delete Company"
      description="Tick the recent companies to add before fetching from Tally. Unticked companies are deleted."
      size="sm"
      closeOnBackdropClick={!busy}
      closeOnEsc={!busy}
      showCloseButton={!busy}
      footer={
        <>
          <Button type="button" variant="ghost" disabled={busy} onClick={onSkip}>
            Continue Without Delete
          </Button>

          {companies.length > 0 && (
            <Button
              type="button"
              loading={busy}
              onClick={() => onContinue?.(deleteIds, addIds)}
            >
              Continue
            </Button>
          )}
        </>
      }
    >
      {/* No recent companies: nothing to tick - the modal only confirms. */}
      {companies.length === 0 && (
        <p className="text-sm text-muted-foreground">No recent companies found.</p>
      )}

      <ul className="space-y-2">
        {companies.map((company) => {
          const inputId = `recent-company-${company.Comp_id}`
          return (
            <li key={company.Comp_id} className="flex items-center gap-2">
              <Checkbox
                id={inputId}
                checked={ticked.has(company.Comp_id)}
                disabled={busy}
                onCheckedChange={(checked) => toggle(company.Comp_id, checked === true)}
              />
              <Label htmlFor={inputId} className="font-normal">
                {company.Comp_name || `Company ${company.Comp_id}`}
              </Label>
            </li>
          )
        })}
      </ul>

      {companies.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
          {addIds.length} to add, {deleteIds.length} to delete
        </p>
      )}
    </Modal>
  )
}
