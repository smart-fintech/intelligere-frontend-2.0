/**
 * MIGRATE DATA - Ledger row.
 *
 * Nothing of the ledger import is written here. The download and upload are
 * Ledger Details' own card, LedgerCsvUpload, mounted with the same props that
 * page gives it (the active company, its name, and Tally only when the user
 * may write to Tally - useTallyWrite), so the format request, the upload, the
 * Tally socket leg, the checks and the messages are exactly that card's.
 *
 * THE STATUS is the ledger list Ledger Details shows - the store's
 * fetchLedgers (POST tally/create-ledger/ with company_id and the selected GST
 * registration), never a second copy:
 *   opening the page    fetchLedgers({ companyId }) - nothing if the store
 *                       already holds this company's list
 *   after an upload     fetchLedgers({ companyId, force: true }) once, the same
 *                       reload Ledger Details does after an import, and its
 *                       count compared with the count before the upload
 *
 * PERMISSIONS are Ledger Details': the list (and so the status) only with
 * View, the upload only with Create.
 */

import { useEffect } from 'react'
import { useDispatch, useSelector, useStore } from 'react-redux'
import { BookOpen, Lock } from 'lucide-react'

import { useTallyWrite } from '@/Hooks/useModuleAccess'
import useSectionAccess from '@/Hooks/useSectionAccess'
import LedgerCsvUpload from '@/Modules/Dashboard/Components/LedgerCsvUpload'
import MigrationRow, { EmbeddedCard } from '@/Modules/MigrateData/Components/MigrationRow'
import { deriveMigrationStatus } from '@/Modules/MigrateData/migrationStatus'
import useMigrationRun from '@/Modules/MigrateData/useMigrationRun'
import { ACCESS_SECTIONS } from '@/Services/Auth/accessService'
import {
  selectActiveCompany,
  selectActiveCompanyId,
  selectCompanyStatus,
  selectGstRegistrationIdForCompany,
} from '@/Store/Slices/companySlice'
import {
  fetchLedgers,
  selectLedgerError,
  selectLedgers,
  selectLedgersCompanyId,
  selectLedgersRegistrationId,
  selectLedgerStatus,
} from '@/Store/Slices/ledgerSlice'

const NOUN = { one: 'ledger', many: 'ledgers' }
const sameId = (a, b) => String(a ?? '') === String(b ?? '')

export default function LedgerMigration() {
  const dispatch = useDispatch()
  const store = useStore()
  const access = useSectionAccess(ACCESS_SECTIONS.LEDGER)
  const writesToTally = useTallyWrite().toTally

  const company = useSelector(selectActiveCompany)
  const companyId = useSelector(selectActiveCompanyId)
  const companyStatus = useSelector(selectCompanyStatus)
  const registrationId = useSelector((state) => selectGstRegistrationIdForCompany(state, companyId)) ?? null

  const ledgers = useSelector(selectLedgers)
  const status = useSelector(selectLedgerStatus)
  const error = useSelector(selectLedgerError)
  const loadedFor = useSelector(selectLedgersCompanyId)
  const loadedRegistration = useSelector(selectLedgersRegistrationId)

  // Ledger Details' own first load: a no-op when the store already has this list.
  useEffect(() => {
    if (companyStatus !== 'succeeded' || !companyId || !access.view) return
    dispatch(fetchLedgers({ companyId }))
  }, [dispatch, companyStatus, companyId, access.view])

  const live = (() => {
    if (!access.known) return { state: 'loading' }
    if (!access.view) return { state: 'unavailable', reason: 'You cannot view ledgers in this company, so their migration status cannot be checked.' }
    if (!companyId) return companyStatus === 'idle' || companyStatus === 'loading' ? { state: 'loading' } : { state: 'unavailable', reason: 'Choose a company in the header to check its ledgers.' }
    if (status === 'failed') return { state: 'failed', error }
    if (status === 'succeeded' && sameId(loadedFor, companyId) && sameId(loadedRegistration, registrationId)) {
      return { state: 'ready', count: ledgers.length }
    }
    return { state: 'loading' }
  })()

  const migration = useMigrationRun(`${companyId}|${registrationId ?? ''}`)

  /** The ledger list read again (the store's reload) -> its count. */
  const load = async () => {
    if (!access.view) throw new Error('You cannot view ledgers in this company.')
    const result = await dispatch(fetchLedgers({ companyId, force: true }))
    if (fetchLedgers.fulfilled.match(result)) return result.payload.items.length
    // Skipped: the same list is already on its way - its answer is the one to read.
    if (result.meta?.condition) return waitForLedgers(store)
    throw new Error(result.payload || 'Could not load ledgers.')
  }

  const result = deriveMigrationStatus(live, migration.run)

  return (
    <MigrationRow
      rowKey="ledger"
      icon={BookOpen}
      title="Ledger"
      // description="Customers, suppliers and other ledgers - the Ledger Details import"
      result={result}
      noun={NOUN}
      scope={company?.comp_name ? `for ${company.comp_name}` : undefined}
    >
      {access.known && !access.create ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="size-4 shrink-0" aria-hidden="true" />
          Uploading ledgers needs Create on Ledger Details in this company. Ask the account owner if you need it.
        </p>
      ) : (
        <EmbeddedCard>
          <LedgerCsvUpload
            companyId={companyId}
            companyName={company?.comp_name}
            isTally={writesToTally}
            onUploadStart={() => migration.begin(live.state === 'ready' ? live.count : null)}
            onUploadFailed={(message) => migration.fail(message)}
            onImported={() => migration.verify(load)}
          />
        </EmbeddedCard>
      )}
    </MigrationRow>
  )
}

/** Resolves with the ledger count once the request already in flight has answered. */
function waitForLedgers(store) {
  return new Promise((resolve, reject) => {
    const settle = () => {
      const { status, items, error } = store.getState().ledger
      if (status === 'loading') return false
      if (status === 'succeeded') resolve(items.length)
      else reject(new Error(error || 'Could not load ledgers.'))
      return true
    }
    if (settle()) return
    const unsubscribe = store.subscribe(() => {
      if (settle()) unsubscribe()
    })
  })
}
