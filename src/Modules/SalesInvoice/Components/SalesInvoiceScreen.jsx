import { useDeferredValue, useState } from 'react'
import { useSelector } from 'react-redux'

import { ListSkeleton } from '@/Components/Common/DataList'
import { ViewSwitch } from '@/Components/Common/ViewSwitch'
import { useFeatureAccess } from '@/Hooks/useModuleAccess'
import useModuleVisibility from '@/Hooks/useModuleVisibility'
import { toast } from '@/Library/toast'
import ImsView from '@/Modules/PurchaseInvoice/Ims/ImsView'
import SelectGstNotice from '@/Modules/SalesInvoice/Components/SelectGstNotice'
import SalesInvoiceWorkspace from '@/Modules/SalesInvoice/Components/SalesInvoiceWorkspace'
import DocumentHistory from '@/Modules/SalesInvoice/History/DocumentHistory'
import TallyVouchers from '@/Modules/SalesInvoice/Voucher/TallyVouchers'
import VoucherModes from '@/Modules/SalesInvoice/Voucher/VoucherModes'
import { FEATURE_PERMISSIONS, noFeatureMessage } from '@/Services/Auth/accessService'
import { SELECT_GST_FOR_INVOICE } from '@/Services/Company/gstRegistrationService'
import { selectIsAllGstSelected } from '@/Store/Slices/companySlice'
import { selectIsMsmeAccount, selectIsTallyErp } from '@/Store/Slices/profileSlice'

/**
 * THE SALES INVOICE SCREEN - Create Document (the form and its preview) or
 * History (the saved documents), chosen in the heading; the company it is
 * all about on the right. Purchase Invoice shows the same screen with its own
 * title, flow and history (`title`, `flow`, `history`).
 *
 * Edit on a history row opens that document in Create Document, filled in
 * (the workspace's editRequest); a document saved or updated there reads the
 * history again (`refresh`).
 *
 * Voucher shows the company's Tally vouchers. Every view stays mounted once
 * opened and is only hidden while another is shown, so switching never loses an invoice half typed, the history's
 * filters, or a Tally fetch still running.
 *
 * With All picked in the header's GST dropdown no document can be made or
 * edited: a document belongs to one GSTIN. Create Document then says so
 * (SelectGstNotice), Edit is refused, and so are the two ways a voucher is
 * added (AiVoucher, SharedInvoices); History and the vouchers stay open. The
 * page mounts this afresh once a registration is picked.
 *
 *   company   the active company's record (the page mounts this afresh, by
 *             its id, when the company changes)
 *   title     the heading - "Sales Invoice"
 *   flow      the workspace's flow - Sales Invoice's when not given
 *   history   DocumentHistory's own options (documentTypesOf, defaultType,
 *             partyLabel, tally: false to leave out Fetch from Tally)
 *   vouchers  TallyVouchers' own options (types, labels) - Sales Invoice,
 *             Credit Note and Debit Note when not given; `sharedInvoices: true`
 *             adds Add Voucher (Purchase Invoice) and `aiVoucher` - the
 *             document_type the AI reads for - AI Voucher, beside View Voucher
 *             (VoucherModes). An MSME never has AI Voucher: with no other way
 *             to add one (Sales Invoice), its vouchers are shown with no choice.
 *             The view waits until the user type is known
 *   prefillRequest   optional - a new document filled from elsewhere (Raise a
 *             PO): handed to the workspace (see its note), on Create Document
 *   approvalsRequest   optional - each new value opens History on the Outbound
 *             Purchase Orders' Approvals (an approval notification clicked)
 *   ims       true - IMS beside Voucher: the GST portal's Invoice Management
 *             System (Purchase Invoice - ImsView), mounted once opened. A sub
 *             user without the IMS permission in the active company
 *             (useFeatureAccess) sees it disabled and cannot open it - nor
 *             stay on it if the permission goes while it is open
 */
const VIEWS = [
  { value: 'create', label: 'Create Document' },
  { value: 'history', label: 'History' },
  // The company's Tally vouchers - one shared answer per company (useTallyVouchers).
  { value: 'voucher', label: 'Voucher' },
]
const IMS_VIEW = { value: 'ims', label: 'IMS' }
const NO_IMS_VIEW = Object.freeze({ ...IMS_VIEW, disabled: true, disabledReason: noFeatureMessage(FEATURE_PERMISSIONS.IMS) })

export default function SalesInvoiceScreen({ company, title = 'Sales Invoice', flow, history = {}, vouchers = {}, prefillRequest = null, approvalsRequest = null, ims = false }) {
  const [view, setView] = useState('create')
  // IMS for a sub user only with the IMS permission (anyone else: always).
  const imsAccess = useFeatureAccess(FEATURE_PERMISSIONS.IMS)
  if (view === 'ims' && !imsAccess.allowed) setView('create')
  // A document filled from elsewhere is shown where it is filled in.
  const [seenPrefill, setSeenPrefill] = useState(null)
  if (prefillRequest && prefillRequest !== seenPrefill) {
    setSeenPrefill(prefillRequest)
    setView('create')
  }
  const [historyOpened, setHistoryOpened] = useState(false)
  const [seenApprovals, setSeenApprovals] = useState(null)
  if (approvalsRequest && approvalsRequest !== seenApprovals) {
    setSeenApprovals(approvalsRequest)
    setView('history')
    setHistoryOpened(true)
  }
  // Mounted - and so asked for - only once opened; kept mounted after, like History.
  const [voucherOpened, setVoucherOpened] = useState(false)
  // Counts each time Voucher is chosen: every choice reads the latest vouchers (useTallyVouchers).
  const [voucherSelection, setVoucherSelection] = useState(0)
  const [imsOpened, setImsOpened] = useState(false)
  // A new object per Edit press, so pressing Edit on the same row again reloads it.
  const [editRequest, setEditRequest] = useState(null)
  const [historyRefresh, setHistoryRefresh] = useState(0)
  const { tally = true, ...historyOptions } = history
  const { sharedInvoices = false, aiVoucher = null, ...voucherOptions } = vouchers
  // An MSME and its sub users (selectIsMsmeAccount) never have AI Voucher; anyone else as before.
  const msmeAccount = useSelector(selectIsMsmeAccount)
  const { known: userTypeKnown } = useModuleVisibility()
  const addModes = [...(sharedInvoices ? ['shared'] : []), ...(aiVoucher && !msmeAccount ? ['ai'] : [])]
  // The screen usually appears the moment the company list arrives - inside
  // that request's handler, where a store update renders synchronously. The
  // heading shows then; the form and its preview (hundreds of elements) are
  // mounted in a background render right after, which React splits into
  // short slices instead of one long task.
  const workspaceReady = useDeferredValue(true, false)
  // Fetch from Tally is for a Tally user - the same answer Ledger and Product Sync use.
  const isTally = useSelector(selectIsTallyErp)
  const gstRequired = useSelector(selectIsAllGstSelected)

  const choose = (next) => {
    if (!next) return
    if (next === 'ims' && !imsAccess.allowed) return
    if (next === 'voucher' && view !== 'voucher') setVoucherSelection((count) => count + 1)
    setView(next)
    if (next === 'history') setHistoryOpened(true)
    if (next === 'voucher') setVoucherOpened(true)
    if (next === 'ims') setImsOpened(true)
  }

  /** Edit on a history row: Create Document, with that document in the form. */
  const edit = (record) => {
    if (!record) return
    if (gstRequired) {
      toast.error(SELECT_GST_FOR_INVOICE)
      return
    }
    setEditRequest({ record })
    setView('create')
  }

  return (
    <div className="space-y-3 p-3 sm:p-4">
      <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
        <h1 className="text-xl font-semibold text-brand">{title}</h1>

        <ViewSwitch options={ims ? [...VIEWS, imsAccess.allowed ? IMS_VIEW : NO_IMS_VIEW] : VIEWS} value={view} onValueChange={choose} label={`${title} view`} idPrefix="view" />

        {/*<p className="truncate text-sm text-muted-foreground sm:text-right">{company.comp_name}</p>*/}
      </div>

      <div hidden={view !== 'create'}>
        {gstRequired ? (
          <SelectGstNotice />
        ) : workspaceReady ? (
          <SalesInvoiceWorkspace
            company={company}
            {...(flow ? { flow } : null)}
            editRequest={editRequest}
            prefillRequest={prefillRequest}
            onDocumentSaved={() => setHistoryRefresh((count) => count + 1)}
          />
        ) : (
          <ListSkeleton rows={6} />
        )}
      </div>

      {voucherOpened ? (
        <div hidden={view !== 'voucher'}>
          {!userTypeKnown ? (
            <ListSkeleton rows={6} />
          ) : addModes.length ? (
            <VoucherModes
              // Another user type's ways to add one: none of the last one's stays open.
              key={addModes.join()}
              company={company}
              parties={flow?.parties}
              options={voucherOptions}
              addModes={addModes}
              aiDocumentType={aiVoucher}
              active={view === 'voucher'}
              selection={voucherSelection}
            />
          ) : (
            <TallyVouchers company={company} parties={flow?.parties} {...voucherOptions} selection={voucherSelection} />
          )}
        </div>
      ) : null}

      {ims && imsOpened ? (
        <div hidden={view !== 'ims'}>
          <ImsView company={company} />
        </div>
      ) : null}

      {historyOpened ? (
        <div hidden={view !== 'history'}>
          <DocumentHistory company={company} isTally={tally && isTally} {...historyOptions} onEdit={edit} refresh={historyRefresh} approvalsRequest={approvalsRequest} />
        </div>
      ) : null}
    </div>
  )
}
