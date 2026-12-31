/**
 * Company Details: the Company Form on the left, the Company List on the
 * right - the same arrangement as Bank Details and Ledger Details.
 *
 * ------------------------------------------------------------------
 * TWO LISTS: ONE TO SHOW, ONE TO WORK ON
 * ------------------------------------------------------------------
 * The table shows tally/company-details/ (useCompanyDetailsList) - display
 * only. The form, Edit, Delete and Add GST work from tally/user-companies-list/,
 * the list the whole app already has: fetched once, by AppLayout, into the
 * store (Store/Slices/companySlice). A row only says WHICH company; the record
 * that is edited is always the store's. These reach the network:
 *
 *   opening the page       the table's list, unless it was read just before
 *   Retry                  the list that failed
 *   Update / Delete        the change, then one forced reload of the store's
 *                          list - which reads the table's again with it
 *
 * Filtering, sorting and paging work on the rows already in memory (see
 * Hooks/useListView).
 *
 * ------------------------------------------------------------------
 * WHICH COMPANY IS IN THE FORM
 * ------------------------------------------------------------------
 * The company the header is working in - so the form is useful the moment the
 * page opens - until Edit is clicked on a GST registration in the list: then
 * that company, with exactly that registration, whatever the header has
 * selected. A company with no GST registration at all has Edit on its own
 * row instead, which opens that company the same way. The header's selection is not changed by it. Choosing another
 * company or GST registration in the header brings the form back to that one.
 * The company's row is tinted in the table.
 *
 * ------------------------------------------------------------------
 * GST REGISTRATIONS
 * ------------------------------------------------------------------
 * The table counts them. For a company that has any, the arrow in its row's
 * Actions opens the row out into that company's own (CompanyGstRegistrations) - one company at a time, from
 * the list already here, so opening one asks for nothing. Edit there opens
 * the form (above); Add GST there, and in the form, open the one Add GST
 * dialog - only for a company with multiple_gstin; Delete there removes that
 * registration only.
 */

import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { AlertCircle, Building2, ChevronRight } from 'lucide-react'

import { CsvDownloadButton } from '@/Components/Common/CsvDownloadButton'
import {
  InlineAlert,
  ListSkeleton,
  RetryButton,
  RowActions,
  StateMessage,
} from '@/Components/Common/DataList'
import { Panel } from '@/Components/Common/Panel'
import {
  DataTable,
  PlainHead,
  SortableHead,
  TableFilters,
  TablePager,
} from '@/Components/Common/TableTools'
import { Button } from '@/Components/ui/button'
import { TableCell, TableRow } from '@/Components/ui/table'
import { useCompanyGstSelection } from '@/Hooks/useActiveGstRegistration'
import useCompanyDetailsList from '@/Hooks/useCompanyDetailsList'
import { useListView } from '@/Hooks/useListView'
import { toast } from '@/Library/toast'
import { cn } from '@/Library/utils'
import { getEmail } from '@/Library/secureStorage'
import GstRegistrationDialog from '@/Modules/Company/Components/GstRegistrationDialog'
import { deleteCompany, getCompanyStatus } from '@/Services/Company/companyService'
import { findGstRegistration, getGstRegistrations, registrationKey } from '@/Services/Company/gstRegistrationService'
import { CSV_SOURCES } from '@/Services/Global/csvService'
import {
  fetchCompanies,
  removeCompany,
  selectAllCompanies,
  selectCompanyError,
  selectCompanyStatus,
  selectActiveCompanyId,
} from '@/Store/Slices/companySlice'
import { formatLongDate } from '@/Utils/date'
import { orDash } from '@/Utils/display'
import CompanyForm from './CompanyForm'
import CompanyGstRegistrations from './CompanyGstRegistrations'

// const SEARCH_FIELDS = ['comp_name', 'comp_gstin', 'comp_email', 'comp_phone', 'pan_no']
// `gst_numbers`: every GSTIN of the company, so any branch's finds it.
const SEARCH_FIELDS = ['comp_name', 'gst_numbers']
const FILTER_FIELDS = {
  status_label: 'Status',
  // comp_state: 'State',
}

/** The badge colour for each status - see getCompanyStatus in companyService. */
const STATUS_TONES = {
  active: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  paid: 'bg-brand-soft text-brand dark:bg-brand/15',
  trial: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-400',
  expired: 'bg-destructive/10 text-destructive',
  inactive: 'bg-muted text-muted-foreground',
}

/**
 * The status as a small coloured pill. The reason behind it ("Free trial
 * until 10 Sep 2027") is its tooltip, so the column stays narrow.
 */
function StatusBadge({ status }) {
  return (
    <span
      title={status.detail}
      className={cn(
        'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
        STATUS_TONES[status.tone] ?? STATUS_TONES.inactive,
      )}
    >
      {status.label}
    </span>
  )
}

/** A row whose company (or GST registration) the store's list does not have, or not yet. */
const NOT_LOADED = 'This company is not ready to edit yet. Please refresh and try again.'

/** The table's columns, Actions included - what an opened row spans. */
const COLUMN_COUNT = 8

/**
 * "3 GSTINs" - the company's GST registrations that have a GST number. One
 * saved without (a branch, or a company added with its PAN alone) is counted
 * apart, so the number is never more than the GST numbers there are.
 */
function GstCount({ count, withoutGstin }) {
  return (
    <>
      {count} {count === 1 ? 'GSTIN' : 'GSTINs'}
      {withoutGstin > 0 ? <span className="ml-1 text-xs text-muted-foreground">+{withoutGstin} without GSTIN</span> : null}
    </>
  )
}

export default function CompanyDetails() {
  const dispatch = useDispatch()

  // What the table shows.
  const list = useCompanyDetailsList()
  // What the form, Edit, Delete and Add GST work from - the app's own list.
  const companies = useSelector(selectAllCompanies)
  const companiesStatus = useSelector(selectCompanyStatus)
  const companiesError = useSelector(selectCompanyError)
  // The company the header is working in.
  const selectedId = useSelector(selectActiveCompanyId)

  // The GST registration whose Edit was clicked: its company, its key, and what
  // the header had selected then. `opened` counts the clicks, so each starts clean.
  // `companyOnly`: Edit on the row of a company with no GST registration - no key.
  const [edit, setEdit] = useState({ opened: 0, companyId: null, editKey: null, companyOnly: false, header: null })
  const formRef = useRef(null)
  // The row whose "are you sure?" popover is open - one at a time, beside
  // that row's Delete button.
  const [confirming, setConfirming] = useState(null)
  const [deleting, setDeleting] = useState(false)
  // The company whose row is opened out, or null - one at a time.
  const [expandedId, setExpandedId] = useState(null)
  // The Add GST dialog: whose. `opened` counts the openings, so each starts
  // clean; kept while it closes.
  const [gstDialog, setGstDialog] = useState({ open: false, opened: 0, companyId: null })
  const openGstDialog = (companyId) => {
    if (!companyOf(companyId)) {
      toast.error(NOT_LOADED)
      return
    }
    setGstDialog((previous) => ({ open: true, opened: previous.opened + 1, companyId }))
  }

  /* AppLayout has normally loaded the list already; this only makes sure,
     and the thunk's `condition` turns it into a no-op when it has. */
  useEffect(() => {
    dispatch(fetchCompanies())
  }, [dispatch])

  /**
   * One controlled reload, after every change: the store's list, and the
   * table's with it (see fetchCompanies). Returns the dispatch (`.unwrap()` -
   * the store's new list).
   */
  const reload = () => dispatch(fetchCompanies({ force: true }))
  /** The same, done only once the table has its new rows too. */
  const reloadTable = () => Promise.all([reload(), list.settled()])
  /** Retry: only the table's list when it alone failed. */
  const retry = () => (companiesStatus === 'failed' ? reload() : list.reload())

  /* Each company with its status worked out once, as a plain field, so the
     Status filter and the Status column read the same value. */
  const rows = useMemo(
    () =>
      list.companies.map((company) => {
        // Active = the app's active company (is_active, or a Gold user's pick).
        const companyStatus = getCompanyStatus(company, { isActive: company.company_id === selectedId })
        // The State / Email / GST columns are its GST registrations' (the
        // first one's, and how many) - table fields only, under their own
        // names; the company record itself is not changed. `gst_numbers` is
        // what the search box looks through.
        const registrations = getGstRegistrations(company)
        const first = registrations[0]
        const gstins = registrations.map((registration) => registration.comp_gstin).filter(Boolean)
        return {
          ...company,
          status: companyStatus,
          status_label: companyStatus.label,
          gst_state: first?.comp_state ?? '',
          gst_email: first?.comp_email ?? '',
          gst_numbers: gstins.join(', '),
          gst_count: gstins.length,
          gst_without_number: registrations.length - gstins.length,
          // None at all: the row has Edit instead of the arrow.
          gst_none: registrations.length === 0,
        }
      }),
    [list.companies, selectedId],
  )

  const view = useListView(rows, {
    searchFields: SEARCH_FIELDS,
    filterFields: FILTER_FIELDS,
  })

  const companyOf = (companyId) => companies.find((company) => company.company_id === companyId) ?? null

  // What the header has selected, as one value: the company and its GST registration (or All).
  const headerGst = useCompanyGstSelection(companyOf(selectedId))
  const header = `${selectedId}:${headerGst.allSelected ? 'all' : registrationKey(headerGst.registration)}`

  // The form: the registration being edited - while it is there, and the header
  // still has what it had - else the header's company.
  // A company opened from its own row stays while it still has no registration.
  const editedCompany = companyOf(edit.companyId)
  const editing =
    edit.header === header &&
    (edit.companyOnly
      ? editedCompany !== null && getGstRegistrations(editedCompany).length === 0
      : findGstRegistration(editedCompany, edit.editKey) !== null)
  // Over for good: the header going back to what it had does not open it again.
  if (edit.companyId !== null && !editing) setEdit((previous) => ({ ...previous, companyId: null, editKey: null, companyOnly: false, header: null }))
  const formId = editing ? edit.companyId : selectedId
  const formCompany = companyOf(formId)

  /**
   * Edit on a GST line: that company and that registration in the form, which
   * is brought into view. Without a registration (Edit on the row of a company
   * that has none): that company alone.
   */
  const editRegistration = (company, registration = null) => {
    // The row is the table's; what is edited is the store's record of it.
    const record = companyOf(company.company_id)
    const found = registration
      ? findGstRegistration(record, registrationKey(registration)) !== null
      : record !== null && getGstRegistrations(record).length === 0
    if (!found) {
      toast.error(NOT_LOADED)
      return
    }
    setEdit((previous) => ({
      opened: previous.opened + 1,
      companyId: company.company_id,
      editKey: registration ? registrationKey(registration) : null,
      companyOnly: !registration,
      header,
    }))
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      formRef.current?.focus({ preventScroll: true })
    })
  }

  const gstCompany = companyOf(gstDialog.companyId)

  /** Removes the company the user confirmed. */
  const handleDelete = async () => {
    if (!confirming || deleting) return

    setDeleting(true)

    try {
      const response = await deleteCompany(confirming.company_id)
      toast.success(response?.msg)

      // Out of the table at once, then the list is reloaded to be sure it
      // matches the backend (and, if it was the header's company, so a new
      // one is picked).
      dispatch(removeCompany(confirming.company_id))
      list.removeCompany(confirming.company_id)
      setConfirming(null)
      reload()
    } catch (failure) {
      // A 404 means it is already gone, so the list is stale either way.
      toast.error(failure.message)
      if (failure.status === 404) {
        setConfirming(null)
        reload()
      }
    } finally {
      setDeleting(false)
    }
  }

  const loading = list.status === 'loading'
  // Either list: the table's rows, or what Edit and the form read.
  const error = list.error ?? (companiesStatus === 'failed' ? companiesError : null)

  /* ---------------- What fills the list card ---------------- */
  const renderList = () => {
    if (loading && list.companies.length === 0) return <ListSkeleton />

    // Nothing tries again on its own; the button below is the only way.
    if (list.status === 'failed' && list.companies.length === 0) {
      return (
        <StateMessage
          icon={AlertCircle}
          tone="error"
          title="Could not load your companies"
          action={<RetryButton onClick={retry} />}
        >
          {list.error}
        </StateMessage>
      )
    }

    if (list.companies.length === 0) {
      return (
        <StateMessage icon={Building2} title="No companies found">
          Add a company with the + beside the company picker in the header.
        </StateMessage>
      )
    }

    return (
      <>
        <TableFilters
          view={view}
          searchPlaceholder="Search name or GST"
          // Every company of the signed-in user: the export is asked for by
          // their email, the one saved at sign-in - the same value the
          // company list itself is requested with (getCompanyDetails).
          actions={
            <CsvDownloadButton
              payload={{ source: CSV_SOURCES.COMPANY, email: getEmail() }}
              disabled={!getEmail()}
            />
          }
        />

        {view.total === 0 ? (
          <StateMessage icon={Building2} title="No matching companies">
            Nothing matches the current filters.
          </StateMessage>
        ) : (
          // Wide: it scrolls sideways inside its own box, and the Actions
          // column stays pinned on the right while it does (see DataTable).
          // `@container`: an opened row is as wide as this box, not the table.
          <div className="@container">
            <DataTable
              head={
                <>
                  <SortableHead view={view} field="comp_name" width={200}>
                    Company Name
                  </SortableHead>
                  <SortableHead view={view} field="gst_count" width={190}>
                    GST Registrations
                  </SortableHead>
                  <SortableHead view={view} field="gst_state" width={140}>
                    State
                  </SortableHead>
                  <SortableHead view={view} field="gst_email" width={220}>
                    Email
                  </SortableHead>
                  <SortableHead view={view} field="status_label" width={120}>
                    Status
                  </SortableHead>
                  <SortableHead view={view} field="created_date" width={150}>
                    Active Date
                  </SortableHead>
                  <SortableHead view={view} field="renew_date" width={150}>
                    Last Date
                  </SortableHead>
                  <PlainHead width={110} className="text-right">Actions</PlainHead>
                </>
              }
            >
              {view.rows.map((company) => {
                const expanded = company.company_id === expandedId
                return (
                  // `company_id` - the company's own, stable identifier.
                  <Fragment key={company.company_id}>
                    <TableRow
                      className="text-brand"
                      data-state={company.company_id === formId ? 'selected' : undefined}
                    >
                      <TableCell className="font-medium">{orDash(company.comp_name)}</TableCell>
                      <TableCell title={company.gst_numbers || undefined}>
                        <GstCount count={company.gst_count} withoutGstin={company.gst_without_number} />
                      </TableCell>
                      <TableCell>{orDash(company.gst_state)}</TableCell>
                      <TableCell>{orDash(company.gst_email)}</TableCell>
                      <TableCell><StatusBadge status={company.status} /></TableCell>
                      <TableCell>{formatLongDate(company.created_date)}</TableCell>
                      <TableCell>{formatLongDate(company.renew_date)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          {/* No GST registration: nothing to open out - Edit
                              (in RowActions below) opens the company in the
                              form instead. Otherwise one arrow, turning as
                              the row opens and closes. */}
                          {company.gst_none ? null : (
                            <Button
                              type="button"
                              variant="iconEdit"
                              size="icon-sm"
                              icon={ChevronRight}
                              className={cn('[&_svg]:transition-transform [&_svg]:duration-200', expanded && '[&_svg]:rotate-90')}
                              tooltip={`${expanded ? 'Hide' : 'Show'} GST registrations`}
                              aria-label={`${expanded ? 'Hide' : 'Show'} GST registrations of ${company.comp_name}`}
                              aria-expanded={expanded}
                              onClick={() => setExpandedId(expanded ? null : company.company_id)}
                            />
                          )}
                          {/* Nothing is deleted on the click itself - the popover
                              beside the button asks first. */}
                          <RowActions
                            label={company.comp_name}
                            onEdit={company.gst_none ? () => editRegistration(company) : undefined}
                            deleteConfirm={{
                              open: confirming?.company_id === company.company_id,
                              onOpenChange: (next) => setConfirming(next ? company : null),
                              title: 'Delete Company?',
                              description: (
                                <>
                                  Are you sure you want to delete <strong>{company.comp_name}</strong> ? {
                                    company.company_id === selectedId ? 'It is the company you are working in now. ' : ''
                                  }This cannot be undone.
                                </>
                              ),
                              confirmLabel: deleting ? 'Deleting...' : 'Delete',
                              busy: deleting,
                              onConfirm: handleDelete,
                            }}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                    {/* One cell across every column (see "A ROW THAT OPENS" in DataTable). */}
                    {expanded && !company.gst_none ? (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={COLUMN_COUNT} wrap className="overflow-visible! bg-muted/40 p-0 py-0!">
                          <CompanyGstRegistrations
                            company={company}
                            onEdit={(registration) => editRegistration(company, registration)}
                            onAdd={() => openGstDialog(company.company_id)}
                            onDeleted={reloadTable}
                          />
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                )
              })}
            </DataTable>
          </div>
        )}

        <TablePager view={view} />
      </>
    )
  }

  return (
    <>
      {/* The form keeps roughly a third; the table takes the rest. They stack
          on anything narrower than `lg`, form first. */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div
          ref={formRef}
          tabIndex={-1}
          role="group"
          aria-label="Company Details form"
          className="w-full shrink-0 scroll-mt-4 outline-none lg:w-[32%]"
        >
          {/* `key` is what fills the form in for a different company, and for
              every Edit: React remounts it, so its initialiser runs again. */}
          <CompanyForm
            key={`${formId ?? 'none'}:${edit.opened}`}
            company={formCompany}
            isActive={formId === selectedId}
            editKey={editing ? edit.editKey : null}
            onSaved={reload}
            onAddGst={() => openGstDialog(formId)}
          />
        </div>

        {/* `min-w-0` lets the wide table scroll inside this column instead of
            stretching the whole page. */}
        <div className="min-w-0 flex-1">
          <Panel
            title="Company List"
            meta={`(Total Count: ${list.companies.length})`}
          >
            {/* A failed refresh with rows still on screen: they stay, and this
                says why they have not changed. */}
            {error && list.companies.length > 0 ? (
              <InlineAlert action={<RetryButton onClick={retry} />}>{error}</InlineAlert>
            ) : null}

            {renderList()}
          </Panel>
        </div>
      </div>

      {gstCompany ? (
        <GstRegistrationDialog
          key={gstDialog.opened}
          open={gstDialog.open}
          onOpenChange={(open) => setGstDialog((previous) => ({ ...previous, open }))}
          company={gstCompany}
          onSaved={reloadTable}
        />
      ) : null}
    </>
  )
}
