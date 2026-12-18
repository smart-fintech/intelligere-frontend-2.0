import { useState } from 'react'
import { Download } from 'lucide-react'
import { useSelector } from 'react-redux'

import { ConfirmDialog } from '@/Components/Common/ConfirmDialog'
import { ViewSwitch } from '@/Components/Common/ViewSwitch'
import { Button } from '@/Components/ui/button'
import { PR_VIEW, PR_VIEW_OPTIONS } from '@/Constants/payableReceivable'
import { MASTER_DATA_STALE_MS, QUERY } from '@/Constants/queryKeys'
import { useFeatureAccess } from '@/Hooks/useModuleAccess'
import { invalidateQueries, useQuery } from '@/Library/queryCache'
import OutstandingList from '@/Modules/PayableReceivable/Components/OutstandingList'
import LedgerExportScreen from '@/Modules/PayableReceivable/LedgerExport/LedgerExportScreen'
import { readLastSync } from '@/Modules/PayableReceivable/payableReceivable'
import useTallySync from '@/Modules/PayableReceivable/useTallySync'
import {
  TALLY_RECEIVABLE_PAYABLE_MODULE,
  buildReceivablePayableSyncMessage,
  getLastSync,
} from '@/Services/Accounting/payableReceivableService'
import { FEATURE_PERMISSIONS, noFeatureMessage } from '@/Services/Auth/accessService'
import { selectIsTallyErp } from '@/Store/Slices/profileSlice'

/**
 * The module's screen: the three radio buttons, and what they show.
 *
 *   Payable, Receivable   OutstandingList, the same component either way
 *   Ledger Export         LedgerExportScreen - first opened when chosen, then
 *                         kept mounted, so a sync running there is not lost
 *                         when the user looks at another list
 *
 * A Tally user also gets Last Sync (POST with only the company name) and Sync
 * Now, which asks the Tally agent to send both lists again. A sync replaces
 * what is held, so it asks first once there is data to lose. Its loader,
 * failures and timeout are useTallySync's. A user on another ERP has neither:
 * nothing there comes from Tally.
 *
 * A SUB USER may Sync Now only with "Send to Tally" in the active company
 * (useFeatureAccess) - without it the button is disabled and the sync cannot
 * be started from its confirm either. Anyone else, as before.
 */

const SYNC_MESSAGES = Object.freeze({
  done: 'Payables and receivables synced from Tally.',
  failed: 'Tally could not sync the payables and receivables.',
})

export default function PayableReceivableScreen({ companyName, companyId }) {
  const isTally = useSelector(selectIsTallyErp)
  const [view, setView] = useState(PR_VIEW.PAYABLE)
  const [confirmingSync, setConfirmingSync] = useState(false)
  const [ledgerExportOpened, setLedgerExportOpened] = useState(false)
  if (view === PR_VIEW.LEDGER_EXPORT && !ledgerExportOpened) setLedgerExportOpened(true)

  // Each time the module is opened, tally/receivable_payable/ is read afresh: the cached answers are marked stale
  // once, as the screen mounts and before the queries below ask, so each asks exactly once (one already on its way
  // is shared). Switching Payable / Receivable or a re-render asks nothing more.
  useState(() => {
    invalidateQueries(QUERY.RECEIVABLE_PAYABLE)
    invalidateQueries(QUERY.RECEIVABLE_PAYABLE_SYNC)
  })

  // The time is the whole company's: one entry per company. Each request still carries the
  // selected gstin_registration_id (getLastSync reads it as the request is made).
  const lastSync = useQuery({
    key: [QUERY.RECEIVABLE_PAYABLE_SYNC, companyName],
    fetch: () => getLastSync(companyName).then(readLastSync),
    staleTime: MASTER_DATA_STALE_MS,
    enabled: isTally,
  })
  const syncedAt = lastSync.data?.lastSync ?? null

  const sync = useTallySync({
    moduleName: TALLY_RECEIVABLE_PAYABLE_MODULE,
    companyName,
    buildMessage: buildReceivablePayableSyncMessage,
    messages: SYNC_MESSAGES,
    onSuccess: () => {
      lastSync.reload()
      invalidateQueries(QUERY.RECEIVABLE_PAYABLE, { refetchActive: true })
    },
  })

  // A sub user's Sync Now needs Send to Tally in the active company - see the note at the top.
  const sendToTally = useFeatureAccess(FEATURE_PERMISSIONS.SEND_TO_TALLY)
  const canSync = sendToTally.allowed

  const syncNow = () => {
    if (!canSync) return
    if (syncedAt) setConfirmingSync(true)
    else sync.start()
  }

  const lastSyncText = lastSync.status === 'failed' ? 'could not be read' : lastSync.data ? syncedAt || 'Not synced yet' : '...'

  // Ledger Export stays mounted once opened, so on another ERP its list is asked
  // for again here, each time the user comes back to it (the first open asks as it mounts).
  const changeView = (next) => {
    if (next === PR_VIEW.LEDGER_EXPORT && view !== next && ledgerExportOpened && !isTally) {
      invalidateQueries(QUERY.ERP_LEDGER, { refetchActive: true })
    }
    setView(next)
  }

  const syncActions = isTally ? (
    <>
      <span className="text-xs text-muted-foreground" title={lastSync.error || lastSync.data?.message || undefined}>
        <span className="font-medium">Last Sync:</span> {lastSyncText}
      </span>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        icon={Download}
        loading={sync.syncing}
        disabled={!canSync}
        title={sendToTally.known && !canSync ? noFeatureMessage(FEATURE_PERMISSIONS.SEND_TO_TALLY) : undefined}
        onClick={syncNow}
      >
        {sync.syncing ? 'Syncing...' : 'Sync Now'}
      </Button>
    </>
  ) : null

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
        <h1 className="text-xl font-semibold text-brand sm:text-2xl">Payable Receivable</h1>

        <ViewSwitch
          options={PR_VIEW_OPTIONS}
          value={view}
          onValueChange={changeView}
          label="Payable Receivable view"
          idPrefix="pr-view"
          className="mx-auto w-fit max-w-full"
        />
      </div>

      {ledgerExportOpened ? (
        <div hidden={view !== PR_VIEW.LEDGER_EXPORT}>
          <LedgerExportScreen companyName={companyName} companyId={companyId} />
        </div>
      ) : null}

      {view === PR_VIEW.LEDGER_EXPORT ? null : (
        // A remount per list: what is open and filtered is that list's own.
        <OutstandingList
          key={view}
          companyName={companyName}
          companyId={companyId}
          source={view}
          syncing={sync.syncing}
          syncActions={syncActions}
          emptyHint={isTally && !syncedAt && canSync ? 'Use Sync Now to bring this company’s data over from Tally.' : undefined}
        />
      )}

      <ConfirmDialog
        open={confirmingSync}
        onOpenChange={setConfirmingSync}
        title="Sync from Tally?"
        description="All previous data will be replaced."
        confirmLabel="Sync"
        variant="secondary"
        onConfirm={() => {
          setConfirmingSync(false)
          if (canSync) sync.start()
        }}
      />
    </div>
  )
}
