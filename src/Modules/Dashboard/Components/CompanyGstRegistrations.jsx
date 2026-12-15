/**
 * What a company's row opens out into on Company Details: its GST
 * registrations, one line each, with Edit and Delete at the end of each line
 * and - for a company with multiple_gstin (canAddGstRegistration) - Add GST
 * under the last one.
 *
 * Only what tells the branches apart is shown; the rest is in the Company
 * Details form, which Edit opens with that registration.
 * Mobile, Email and Address are left out when no registration has one. Text
 * too long for its column is cut off, the whole of it on hover.
 *
 * Laid out as a grid, not a <table>: it sits inside DataTable, whose rules
 * reach every cell beneath it. It is as wide as the visible part of that
 * table (100cqw - the page marks it `@container`) and pinned to its left edge,
 * so Add GST stays in sight however far the table is scrolled sideways. With
 * little room each registration becomes a small block of label and value.
 *
 * Props:
 *   company       the company record
 *   onEdit(registration)   opens it, with its company, in the Company Details form
 *   onAdd()       opens the Add GST dialog
 *   onDeleted()   reloads the company list - the lines here, the count in the
 *                 company's row and the header's dropdown all follow it
 *
 * An old-shape company (an older backend, one GSTIN kept on the company) has
 * Edit only: that backend can neither add nor delete one.
 *
 * Delete asks first, like the company's own, then sends
 *   DELETE tally/company-gst-registration/ { company_id, gstin_registration_id }
 * A company keeps at least one registration (the backend's rule), so on the
 * only one Delete says that instead of asking.
 */

import { useState } from 'react'
import { Plus } from 'lucide-react'

import { RowActions } from '@/Components/Common/DataList'
import { Button } from '@/Components/ui/button'
import { toast } from '@/Library/toast'
import { cn } from '@/Library/utils'
import { deleteGstRegistration } from '@/Services/Company/companyService'
import {
  canAddGstRegistration,
  getGstRegistrations,
  gstRegistrationLabel,
  registrationKey,
  usesGstRegistrationList,
} from '@/Services/Company/gstRegistrationService'

const COLUMNS = [
  { field: 'comp_gstin', label: 'GST Number', track: '8.5rem', always: true, empty: 'No GSTIN', className: 'font-semibold tabular-nums' },
  { field: 'comp_branch_name', label: 'Branch Name', track: 'minmax(0,1.2fr)', always: true, className: 'font-medium' },
  { field: 'comp_state', label: 'State', track: 'minmax(0,0.9fr)', always: true },
  { field: 'comp_phone', label: 'Mobile Number', track: '6.5rem' },
  { field: 'comp_email', label: 'Email', track: 'minmax(0,1.3fr)' },
  { field: 'comp_address', label: 'Address', track: 'minmax(0,1.6fr)', wide: true },
]
const ACTIONS_TRACK = '4.5rem'

export default function CompanyGstRegistrations({ company, onEdit, onAdd, onDeleted }) {
  const registrations = getGstRegistrations(company)
  // Delete needs a backend that keeps a list of registrations.
  const listed = usesGstRegistrationList(company)
  const columns = COLUMNS.filter((column) => column.always || registrations.some((registration) => registration[column.field]))
  const tracks = [...columns.map((column) => column.track), ACTIONS_TRACK].join(' ')

  // The key of the line whose "are you sure?" is open, and whether its delete is on its way.
  const [confirming, setConfirming] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const handleDelete = async (registration) => {
    if (deleting) return
    setDeleting(true)
    try {
      const response = await deleteGstRegistration(company.company_id, registration.gstin_registration_id)
      toast.success(response?.msg || 'GST registration deleted.')
      await onDeleted?.()
      setConfirming(null)
    } catch (failure) {
      toast.error(failure.message)
      // Already gone: the list is out of date either way.
      if (failure.status === 404) {
        setConfirming(null)
        onDeleted?.()
      }
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div
      className="sticky left-0 w-[calc(100cqw-2px)] animate-in border-l-2 border-brand/40 px-3 py-3 duration-200 fade-in-0 slide-in-from-top-1"
      data-testid="company-gst-registrations"
    >
      {registrations.length === 0 ? (
        <p className="text-xs text-muted-foreground">No GST registration has been added for {company.comp_name} yet.</p>
      ) : (
        <div
          role="table"
          aria-label={`GST registrations of ${company.comp_name}`}
          className="overflow-hidden rounded-md border border-border bg-card text-xs"
          style={{ '--gst-tracks': tracks }}
        >
          <div
            role="row"
            className="hidden gap-x-3 border-b border-border bg-muted px-3 py-1.5 font-semibold text-muted-foreground @3xl:grid @3xl:grid-cols-(--gst-tracks)"
          >
            {columns.map((column) => (
              <span key={column.field} role="columnheader" className="truncate">
                {column.label}
              </span>
            ))}
            <span role="columnheader" className="text-right">
              Actions
            </span>
          </div>

          {registrations.map((registration, index) => {
            const key = registrationKey(registration)
            const name = gstRegistrationLabel(registration, index).primary
            return (
              <div
                key={key}
                role="row"
                className={cn(
                  'grid grid-cols-[minmax(7.5rem,1fr)_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 px-3 py-2 @3xl:grid-cols-(--gst-tracks)',
                  index > 0 && 'border-t border-border/60',
                )}
              >
                {columns.map((column) => {
                  const value = registration[column.field]
                  return (
                    <div
                      key={column.field}
                      role="cell"
                      className={cn(
                        'min-w-0',
                        column.wide && 'col-span-2 @3xl:col-span-1',
                        // In a block, a detail it does not have takes no room.
                        !value && !column.always && 'hidden @3xl:block',
                      )}
                    >
                      <span className="block text-[11px] text-muted-foreground @3xl:hidden">{column.label}</span>
                      <span
                        title={value || undefined}
                        className={cn(
                          'block [overflow-wrap:anywhere] @3xl:truncate',
                          value ? cn('text-brand', column.className) : 'text-muted-foreground',
                        )}
                      >
                        {value || (column.empty ?? '--')}
                      </span>
                    </div>
                  )
                })}
                <div role="cell" className="col-span-2 @3xl:col-span-1">
                  <RowActions
                    label={`GST registration ${name}`}
                    onEdit={() => onEdit(registration)}
                    onDelete={listed ? () => toast.error('A company needs at least one GST registration. Edit this one instead.') : undefined}
                    deleteConfirm={
                      listed && registrations.length > 1
                        ? {
                            open: confirming === key,
                            onOpenChange: (next) => setConfirming(next ? key : null),
                            title: 'Delete GST Registration?',
                            description: (
                              <>
                                <strong>{name}</strong>
                                {registration.comp_gstin && registration.comp_gstin !== name ? ` (${registration.comp_gstin})` : ''} will be
                                removed from {company.comp_name}. The company and its other GST registrations stay.
                              </>
                            ),
                            confirmLabel: deleting ? 'Deleting...' : 'Delete',
                            busy: deleting,
                            onConfirm: () => handleDelete(registration),
                          }
                        : undefined
                    }
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}

      {canAddGstRegistration(company) ? (
        <div className="mt-2 flex justify-end">
          <Button type="button" size="sm" variant="outline" icon={Plus} aria-label={`Add GST to ${company.comp_name}`} onClick={onAdd}>
            Add GST
          </Button>
        </div>
      ) : null}
    </div>
  )
}
