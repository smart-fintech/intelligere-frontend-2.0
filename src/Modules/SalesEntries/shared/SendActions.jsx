import { Send, Waypoints } from 'lucide-react'

import { ConfirmDialog } from '@/Components/Common/ConfirmDialog'
import { Button } from '@/Components/ui/button'
import { plural } from '@/Modules/SalesEntries/shared/ledgerLists'

import { useModuleAction, useTallyWrite } from '@/Hooks/useModuleAccess'
import { noFeatureMessage } from '@/Services/Auth/accessService'
/**
 * The right of the list's filter row: Keyword Mapping, how many are ticked,
 * and Send to Tally - with the "send anyway?" question of useGuardedSend.
 *
 *   isTally   Send is for a Tally account only; Mapping is for everyone
 *   tally     useTallySendAndMark;  guard  useGuardedSend
 *   onMapping      optional - no mapping button without it (B2B / CNDN put theirs in the card's header)
 *   mappingLabel   optional - the mapping button's text (default Keyword Mapping)
 *   mappingActive  optional - the button is a toggle (Sales Entries' Show / Hide
 *                  Mapping): true while the mapping is shown
 *   showCount      optional, default true - false leaves out "N entries selected"
 *                  (Sales Entries sends the whole batch, as the old screen)
 *   blocked        optional - why nothing may be sent now (B2B / CNDN's GST ledger
 *                  check): Send is disabled and the reason shown beside it
 */
export default function SendActions({ isTally, count, tally, guard, busy, onMapping, mappingLabel = 'Keyword Mapping', mappingActive, blocked, showCount = true }) {
  const createAction = useModuleAction('create')
  // Tally-only, with no Intelligere save to fall back on: without Send to
  // Tally (a Tally sub user) it stays visible but cannot be pressed.
  const tallyWrite = useTallyWrite()
  const noTally = tallyWrite.inApp ? noFeatureMessage('Send to Tally') : undefined
  const send = () => {
    if (!tallyWrite.toTally || !createAction.allowed) return
    guard.send()
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {onMapping ? (
        <Button
          type="button"
          variant={mappingActive ? 'secondary' : 'outline'}
          size="sm"
          icon={Waypoints}
          aria-pressed={mappingActive === undefined ? undefined : mappingActive}
          disabled={busy}
          onClick={onMapping}
        >
          {mappingLabel}
        </Button>
      ) : null}
      {isTally ? (
        <>
          {blocked ? (
            <span role="status" className="text-xs font-medium text-destructive">
              {blocked}
            </span>
          ) : showCount ? (
            <span className="text-xs text-muted-foreground">{plural(count, 'entry', 'entries')} selected</span>
          ) : null}
          <Button type="button" size="sm" icon={Send} loading={tally.busy} title={noTally ?? createAction.title} disabled={count === 0 || busy || Boolean(blocked) || !createAction.allowed || !tallyWrite.toTally} onClick={send}>
            {tally.marking ? 'Marking as sent...' : tally.busy ? 'Sending...' : `Send ${count || ''} to Tally`}
          </Button>
        </>
      ) : null}
      <ConfirmDialog
        open={guard.confirming > 0}
        onOpenChange={guard.cancel}
        title="Send entries whose ledger is not in Tally?"
        description={`${plural(guard.confirming, 'selected entry has', 'selected entries have')} a party ledger the company does not have. Tally will refuse those vouchers, and then nothing of this send is marked as sent.`}
        confirmLabel="Send anyway"
        variant="default"
        onConfirm={() => {
          if (tallyWrite.toTally && createAction.allowed) guard.proceed()
          else guard.cancel()
        }}
      />
    </div>
  )
}
