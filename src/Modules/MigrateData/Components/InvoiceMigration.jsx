/**
 * MIGRATE DATA - Invoice row.
 *
 *   ( ) Sales Invoice  ( ) Purchase Invoice   which History's upload to use
 *   Document Type [ select ]                  that History's types - none chosen at
 *                                             first, and cleared on every switch
 *   [Download Format] [Upload File]           both disabled until a type is chosen;
 *                                             Upload File opens THAT History's own
 *                                             modal, on the chosen type
 *
 * There is no Financial Year here: the status counts the documents of every
 * financial year History offers (financialYearOptions - this one and the five
 * before), so an upload of older documents is seen too.
 *
 * The modal is Document History's ExcelUploadModal itself - its Document Type
 * list, Download Format (GET invoice/document-excel-upload/), file checks,
 * upload (POST, with company_id, gstin_registration_id and document_type),
 * row errors and messages - opened inside the chosen module's
 * ModuleAccessProvider, so a sub user's Create is that module's, exactly as in
 * History. Its types are the ones History offers: the module's own document
 * types the company may make (getDocumentTypeAccess /
 * getPurchaseDocumentTypeAccess) that the Excel upload takes
 * (EXCEL_UPLOAD_DOCUMENT_TYPES).
 *
 * Each choice is offered when the company has the module (its active_modules,
 * as the module page checks) and, for a sub user, View on it.
 *
 * THE STATUS is the History list - getDocumentHistory (POST
 * invoice/business-document-history/ with company_id, the selected GST
 * registration, type and financial year), read for each of History's financial
 * years and counted as History lists it (each document once). It is the chosen
 * Document Type's - or, until one is chosen, the kind's main type (Sales
 * Invoice / Purchase Invoice), so the closed row has a status too. Opening the
 * page, or another type, reads it once; an upload reads it once more, for the
 * type uploaded, and compares the count with the count before (known when that
 * type was the one on screen).
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, Upload } from 'lucide-react'
import { useSelector } from 'react-redux'

import { CsvDownloadButton } from '@/Components/Common/CsvDownloadButton'
import { SelectField } from '@/Components/Common/FormFields'
import { ViewSwitch } from '@/Components/Common/ViewSwitch'
import { Button } from '@/Components/ui/button'
import { PURCHASE_DOCUMENT_TYPE_INVOICE } from '@/Constants/purchaseInvoice'
import { DOCUMENT_TYPE_INVOICE } from '@/Constants/salesInvoice'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import useModuleAccess, { ModuleAccessProvider } from '@/Hooks/useModuleAccess'
import useModuleVisibility from '@/Hooks/useModuleVisibility'
import MigrationRow from '@/Modules/MigrateData/Components/MigrationRow'
import { deriveMigrationStatus } from '@/Modules/MigrateData/migrationStatus'
import useMigrationRun from '@/Modules/MigrateData/useMigrationRun'
import { ExcelUploadModal } from '@/Modules/SalesInvoice/History/DocumentHistory'
import { financialYearOptions, readHistoryRow, uniqueHistoryRows } from '@/Modules/SalesInvoice/History/historyHelpers'
import { NO_VIEW_MESSAGE } from '@/Services/Auth/accessService'
import { EXCEL_UPLOAD_DOCUMENT_TYPES, getDocumentExcelFormat, getDocumentHistory } from '@/Services/Invoice/documentHistoryService'
import { getPurchaseDocumentTypeAccess, hasPurchaseInvoiceModule } from '@/Services/Invoice/purchaseInvoiceService'
import { getDocumentTypeAccess, hasSalesInvoiceModule } from '@/Services/Invoice/salesInvoiceService'
import { selectActiveGstRegistrationId, selectCompanyStatus } from '@/Store/Slices/companySlice'

/** The two Histories, with what each one's own page and History use. */
const KINDS = [
  {
    value: 'sales',
    label: 'Sales Invoice',
    moduleKey: 'Sales Invoice',
    hasModule: hasSalesInvoiceModule,
    typesOf: getDocumentTypeAccess,
    defaultType: DOCUMENT_TYPE_INVOICE,
  },
  {
    value: 'purchase',
    label: 'Purchase Invoice',
    moduleKey: 'Purchase Invoice',
    hasModule: hasPurchaseInvoiceModule,
    typesOf: getPurchaseDocumentTypeAccess,
    defaultType: PURCHASE_DOCUMENT_TYPE_INVOICE,
  },
]

/** Why a kind cannot be chosen, or null when it can. */
const blockedReason = (kind, company, access) => {
  if (!kind.hasModule(company)) return `${kind.label} is not active for this company`
  if (!access || !access.known) return `Checking access to ${kind.label}...`
  if (!access.available) return `${kind.label} has not been given to your account in this company`
  if (!access.view) return NO_VIEW_MESSAGE
  return null
}

/** History's count of a list: each document once (as History shows it). */
const countDocuments = (list) => uniqueHistoryRows(list.map(readHistoryRow)).length

/**
 * A type's documents in all of History's financial years - one History request a
 * year, side by side; any one failing fails the count (a part is not the status).
 */
const countAllYears = async (companyId, documentType) => {
  const counts = await Promise.all(
    financialYearOptions().map(({ value }) =>
      getDocumentHistory({ companyId, financialYear: value, documentType }).then(countDocuments),
    ),
  )
  return counts.reduce((sum, count) => sum + count, 0)
}

export default function InvoiceMigration() {
  const { activeCompany: company, activeCompanyId: companyId } = useActiveCompany()
  const registrationId = useSelector(selectActiveGstRegistrationId) ?? null
  const companyStatus = useSelector(selectCompanyStatus)
  const { isHidden } = useModuleVisibility()
  const salesAccess = useModuleAccess('Sales Invoice')
  const purchaseAccess = useModuleAccess('Purchase Invoice')

  /* ---- Sales or Purchase ---- */
  const kinds = useMemo(
    () =>
      KINDS.filter((kind) => !isHidden(kind.moduleKey)).map((kind) => {
        const reason = blockedReason(kind, company, kind.value === 'sales' ? salesAccess : purchaseAccess)
        return { ...kind, disabled: Boolean(reason), disabledReason: reason ?? undefined }
      }),
    [isHidden, company, salesAccess, purchaseAccess],
  )
  const [chosenKind, setChosenKind] = useState('sales')
  // The choice, unless it cannot be made - then the first that can.
  const kind = kinds.find((entry) => entry.value === chosenKind && !entry.disabled) ?? kinds.find((entry) => !entry.disabled) ?? null

  /* ---- the document types of that History which the Excel upload takes ---- */
  const typeOptions = useMemo(
    () =>
      kind
        ? kind
            .typesOf(company)
            .filter((type) => type.enabled && EXCEL_UPLOAD_DOCUMENT_TYPES.has(type.value))
            .map((type) => ({ value: type.value, label: type.label }))
        : [],
    [kind, company],
  )

  // Nothing chosen at first; a switch of Sales / Purchase clears it. Download and upload wait for it.
  const [chosenType, setChosenType] = useState(null)
  const selectedType = typeOptions.some((type) => type.value === chosenType) ? chosenType : null
  // What the status is of: the chosen type - until there is one, the kind's main type.
  const statusType = selectedType ?? (typeOptions.find((type) => type.value === kind?.defaultType) ?? typeOptions[0])?.value ?? null
  const typeLabel = typeOptions.find((type) => type.value === statusType)?.label ?? statusType

  /* ---- the History list: its count, read once per company, branch and type ---- */
  const keyFor = (type) => (companyId && type ? `${companyId}|${registrationId ?? ''}|${type}` : null)
  const key = keyFor(statusType)
  const [listState, setListState] = useState({ forKey: null, state: 'loading', count: 0, error: null })
  const latest = useRef(null)
  // A type the modal switched the status to as its upload started: that list is read only by the
  // check after the upload - a read started now would be in flight during the upload, and the
  // check (same request, shared - sharedRequest) could be handed its pre-upload answer.
  const skipFetchFor = useRef(null)

  useEffect(() => {
    if (!key) return
    latest.current = key
    if (skipFetchFor.current === key) {
      skipFetchFor.current = null
      return
    }
    countAllYears(companyId, statusType)
      .then((count) => {
        if (latest.current === key) setListState({ forKey: key, state: 'ready', count, error: null })
      })
      .catch((failure) => {
        if (latest.current === key) setListState({ forKey: key, state: 'failed', count: 0, error: failure.message })
      })
  }, [key, companyId, statusType])

  const live = !companyId
    ? companyStatus === 'idle' || companyStatus === 'loading'
      ? { state: 'loading' }
      : { state: 'unavailable', reason: 'Choose a company in the header to check its documents.' }
    : !kind
    ? { state: 'unavailable', reason: 'Neither Sales Invoice nor Purchase Invoice can be used in this company.' }
    : !statusType
      ? { state: 'unavailable', reason: `${kind.label} has no document type this company can upload.` }
      : listState.forKey === key
        ? listState
        : { state: 'loading' }

  const migration = useMigrationRun(key)

  /** The History list for `type` read again -> its count (and shown, if it is the one on screen). */
  const loadFor = (type) => async () => {
    const typeKey = keyFor(type)
    try {
      const count = await countAllYears(companyId, type)
      if (latest.current === typeKey) setListState({ forKey: typeKey, state: 'ready', count, error: null })
      return count
    } catch (failure) {
      if (latest.current === typeKey) setListState({ forKey: typeKey, state: 'failed', count: 0, error: failure.message })
      throw failure
    }
  }

  /* ---- the modal ---- */
  const [modalOpen, setModalOpen] = useState(false)
  // The upload in flight - the modal names its type as it starts - and whether its list was left unread.
  const upload = useRef({ type: null, unread: false })

  const uploadStarted = (type) => {
    const typeKey = keyFor(type)
    const switched = type !== statusType
    upload.current = { type, unread: switched }
    // The count before is known only for the type on screen.
    const baseline = !switched && live.state === 'ready' ? live.count : null
    if (switched) {
      skipFetchFor.current = typeKey
      setChosenType(type)
    }
    migration.begin(baseline, typeKey)
  }
  const uploadFailed = (message) => {
    const { type, unread } = upload.current
    migration.fail(message, keyFor(type))
    // Nothing was saved, so the list of the type switched to can be read now.
    if (unread) loadFor(type)().catch(() => undefined)
  }
  const uploaded = (type) => migration.verify(loadFor(type), keyFor(type))

  const result = deriveMigrationStatus(live, migration.run)
  const busy = result.status === 'uploading' || result.status === 'verifying'

  return (
    <>
      <MigrationRow
        rowKey="invoice"
        icon={FileText}
        title="Invoice"
        // description="Sales and purchase documents - the History Excel upload"
        result={result}
        noun={{ one: typeLabel ?? 'document', many: `${typeLabel ?? 'document'} documents` }}
        scope="in all financial years"
      >
        <div className="space-y-3">
          {/* 1. Sales or Purchase - a switch clears the Document Type. */}
          <ViewSwitch
            options={kinds.map(({ value, label, disabled, disabledReason }) => ({ value, label, disabled, disabledReason }))}
            value={kind?.value ?? ''}
            onValueChange={(value) => {
              setChosenKind(value)
              setChosenType(null)
            }}
            label="Invoice type"
            idPrefix="migrate-invoice"
            className="w-fit justify-start"
          />

          {kind && typeOptions.length > 0 ? (
            <>
              {/* 2. That History's document types the Excel upload takes. */}
              <SelectField
                id="migrate-invoice-type"
                label="Document Type"
                size="sm"
                className="max-w-xs"
                placeholder="Select document type"
                options={typeOptions}
                value={selectedType ?? ''}
                disabled={busy}
                onValueChange={(value) => setChosenType(value || null)}
              />

              {/* 3. History's own format (the request its modal's button makes) and its modal, on the chosen type. */}
              <div className="flex flex-wrap items-center gap-2">
                <CsvDownloadButton
                  label="Download Format"
                  fileName="Invoice_Upload_Format.xlsx"
                  successMessage="Format downloaded."
                  disabled={!selectedType}
                  request={getDocumentExcelFormat}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  icon={Upload}
                  disabled={!selectedType || !companyId || busy}
                  onClick={() => setModalOpen(true)}
                >
                  Upload File
                </Button>
              </div>
              {!selectedType ? (
                <p className="text-xs text-muted-foreground">Select a document type to download its format and upload the file.</p>
              ) : null}
            </>
          ) : kind ? (
            <p className="text-sm text-muted-foreground">{kind.label} has no document type this company can upload.</p>
          ) : null}
        </div>
      </MigrationRow>

      {/* History's own modal, mounted only while open (so it starts cleared), under the chosen module's permissions. */}
      {modalOpen && kind && selectedType ? (
        <ModuleAccessProvider moduleKey={kind.moduleKey}>
          <ExcelUploadModal
            onClose={() => setModalOpen(false)}
            companyId={companyId}
            typeOptions={typeOptions}
            initialType={selectedType}
            onUploadStart={uploadStarted}
            onUploadFailed={uploadFailed}
            onUploaded={uploaded}
          />
        </ModuleAccessProvider>
      ) : null}
    </>
  )
}
