import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Download, LoaderCircle, MonitorCheck, RefreshCw } from 'lucide-react'

import { Modal } from '@/Components/Common/Modal'
import { Button } from '@/Components/ui/button'
import { Card } from '@/Components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/Components/ui/table'
import { cn } from '@/Library/utils'
import { toast } from '@/Library/toast'
import { getEmail } from '@/Library/secureStorage'
import {
  APP_STATUS,
  downloadIntelligereExe,
  getApplicationStatusSnapshot,
  readCachedApplicationStatus,
  runApplicationStatusCheck,
  subscribeApplicationStatus,
  summariseApplicationStatus,
} from '@/Services/Tally/intelligereAppService'

/**
 * "Check Application Status" on the dashboard - the old AddUser.js checkEXE,
 * for a Tally owner only (Dashboard decides that). Which version of the
 * Intelligere desktop app every Tally PC runs, and the download for the ones
 * that need it. The calls, the cache and the download are in
 * Services/Tally/intelligereAppService.
 *
 * The card itself carries ONE button, Check Application Status, and a status
 * line. A successful check opens the App Details table - one row per PC, with
 * the Download for the ones that need it - for Silver and Gold alike: with the
 * card's own Download and View details gone, the table is where both are.
 * (The old code's `tc` split had Silver read the answer beside the button and
 * Gold open the table; that line is still on the card for everyone.)
 *
 * The sign-in itself runs the check (intelligereAppService.runSignInChecks),
 * so a Tally owner lands here with it running or done; until one has run in
 * this session the card shows the last check saved in this browser, dated. A
 * click always asks the server - or joins the check already running - and a
 * failed check hides the old answer instead of passing it off as current.
 */

const STATUS_TONE = {
  [APP_STATUS.UP_TO_DATE]: 'text-emerald-600 dark:text-emerald-400',
  [APP_STATUS.UPDATE]: 'text-amber-600 dark:text-amber-400',
  [APP_STATUS.INSTALL]: 'text-red-600 dark:text-red-400',
  [APP_STATUS.UNKNOWN]: 'text-muted-foreground',
}

const STATUS_DOT = {
  [APP_STATUS.UP_TO_DATE]: 'bg-emerald-500',
  [APP_STATUS.UPDATE]: 'bg-amber-500',
  [APP_STATUS.INSTALL]: 'bg-red-500',
  [APP_STATUS.UNKNOWN]: 'bg-muted-foreground/50',
}

const STATUS_BADGE = {
  [APP_STATUS.UP_TO_DATE]: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  [APP_STATUS.UPDATE]: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  [APP_STATUS.INSTALL]: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-400',
  [APP_STATUS.UNKNOWN]: 'bg-muted text-muted-foreground',
}

const STATUS_LABEL = {
  [APP_STATUS.UP_TO_DATE]: 'Up to date',
  [APP_STATUS.UPDATE]: 'Update Intelligere',
  [APP_STATUS.INSTALL]: 'Install Intelligere',
}

/** RUNNING green, STOP_PENDING red, anything else plain - as in the old table. */
const serviceTone = (value) => {
  const status = String(value ?? '').toUpperCase()
  if (status === 'RUNNING') return 'text-emerald-600 dark:text-emerald-400'
  if (status === 'STOP_PENDING') return 'text-red-600 dark:text-red-400'
  return 'text-foreground'
}

const formatCheckedAt = (iso) => {
  const date = iso ? new Date(iso) : null
  if (!date || Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The one line the card shows for a check, and its colour. */
const describe = (summary) => {
  if (summary.totalPcs === 0) {
    return { tone: APP_STATUS.INSTALL, text: 'Intelligere is not installed on any PC yet.' }
  }
  if (summary.allUpToDate) {
    const version = summary.latestVersion || 'Intelligere'
    return {
      tone: APP_STATUS.UP_TO_DATE,
      text:
        summary.totalPcs === 1
          ? `${version} up to date`
          : `${version} up to date on all ${summary.totalPcs} PCs`,
    }
  }
  const parts = []
  if (summary.needUpdate) parts.push(`${plural(summary.needUpdate, 'PC')} need${summary.needUpdate === 1 ? 's' : ''} an update`)
  if (summary.needInstall) parts.push(`${plural(summary.needInstall, 'PC')} need${summary.needInstall === 1 ? 's' : ''} Intelligere installed`)
  return {
    tone: summary.needInstall ? APP_STATUS.INSTALL : APP_STATUS.UPDATE,
    text: parts.length ? parts.join(', ') : `Status unclear on ${plural(summary.totalPcs, 'PC')}`,
  }
}

function DownloadButton({ exeFile, size = 'sm', label = 'Download' }) {
  if (!exeFile) return null
  return (
    <Button size={size} variant="default" onClick={() => downloadIntelligereExe(exeFile)}>
      <Download /> {label}
    </Button>
  )
}

function SummaryTile({ label, value, tone, hint }) {
  return (
    <div className="min-w-0 rounded-lg border border-border/70 bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('mt-1 truncate text-lg font-semibold text-brand', tone)} title={hint || undefined}>
        {value}
      </p>
      {hint ? <p className="truncate text-xs text-muted-foreground" title={hint}>{hint}</p> : null}
    </div>
  )
}

/** The App Details popup: the numbers, then one row per PC. */
function AppStatusModal({ open, onOpenChange, result, loading, error, onRefresh }) {
  const summary = result ? summariseApplicationStatus(result) : null
  const exeFile = result?.exe?.exeFile ?? ''
  const rows = result?.pcs ?? []

  let body
  if (loading && !result) {
    body = (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" /> Checking every PC...
      </div>
    )
  } else if (error || !result) {
    body = (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-destructive">{error || 'The application status could not be loaded.'}</p>
        <Button size="sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw className={cn(loading && 'animate-spin')} /> Try again
        </Button>
      </div>
    )
  } else {
    body = (
      <div className={cn('flex flex-col gap-4', loading && 'pointer-events-none opacity-60')}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <SummaryTile label="Total PCs" value={summary.totalPcs} />
          <SummaryTile
            label="Versions installed"
            value={summary.versions.length}
            hint={summary.versions.join(', ')}
          />
          <SummaryTile label="Latest version" value={summary.latestVersion || '--'} />
          <SummaryTile
            label="Need update"
            value={summary.needUpdate}
            tone={summary.needUpdate ? STATUS_TONE[APP_STATUS.UPDATE] : undefined}
          />
          <SummaryTile
            label="Need install"
            value={summary.needInstall}
            tone={summary.needInstall ? STATUS_TONE[APP_STATUS.INSTALL] : undefined}
          />
        </div>

        {summary.totalPcs === 0 ? (
          <p className="text-sm text-muted-foreground">
            No PC has reported Intelligere yet. Download it below and install it on your Tally PC.
          </p>
        ) : null}

        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No PC details were returned.</p>
        ) : (
          <Table containerClassName="rounded-lg border border-border/70">
            <TableHeader>
              <TableRow>
                <TableHead>PC Name</TableHead>
                <TableHead>Installed Version</TableHead>
                <TableHead>Service Status</TableHead>
                <TableHead>Application Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, index) => {
                const needsDownload = row.status === APP_STATUS.UPDATE || row.status === APP_STATUS.INSTALL
                return (
                  <TableRow key={row.newConnection ? 'new-connection' : `${row.pcName}-${index}`}>
                    <TableCell className={cn('font-medium', row.newConnection && 'italic text-muted-foreground')}>
                      {row.newConnection ? 'New Connection' : row.pcName || '--'}
                    </TableCell>
                    <TableCell className={cn(!row.version && 'text-muted-foreground')}>
                      {row.version || 'Not found'}
                    </TableCell>
                    <TableCell className={row.serviceStatus ? serviceTone(row.serviceStatus) : 'text-muted-foreground'}>
                      {row.serviceStatus || 'Not found'}
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          'inline-block rounded-full px-2 py-0.5 text-xs font-medium',
                          STATUS_BADGE[row.status],
                        )}
                      >
                        {STATUS_LABEL[row.status] || row.msg || '--'}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      {needsDownload && exeFile ? (
                        <DownloadButton exeFile={exeFile} size="xs" />
                      ) : needsDownload ? (
                        // exe_file was empty or not a full URL: no broken link
                        <span className="text-xs text-muted-foreground">Link unavailable</span>
                      ) : (
                        <span className="text-muted-foreground">--</span>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </div>
    )
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title="App Details"
      description={
        result?.checkedAt && !error
          ? `Intelligere on each Tally PC - checked ${formatCheckedAt(result.checkedAt)}`
          : 'Intelligere on each Tally PC'
      }
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button onClick={onRefresh} disabled={loading}>
            <RefreshCw className={cn(loading && 'animate-spin')} /> {loading ? 'Checking...' : 'Check again'}
          </Button>
        </div>
      }
    >
      {body}
    </Modal>
  )
}

/** The card's status line: a coloured dot, what was found, and when. */
function StatusLine({ loading, error, line, checkedAt }) {
  let dot = STATUS_DOT[APP_STATUS.UNKNOWN]
  let text = 'Not checked yet'
  let tone = 'text-muted-foreground'
  if (error) {
    dot = STATUS_DOT[APP_STATUS.INSTALL]
    text = error
    tone = 'text-destructive'
  } else if (line) {
    dot = STATUS_DOT[line.tone]
    text = line.text
    tone = STATUS_TONE[line.tone]
  } else if (loading) {
    text = 'Checking your PCs...'
  }

  return (
    <div className="flex min-w-0 flex-1 items-start gap-2">
      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', dot, loading && 'animate-pulse')} />
      <div className="min-w-0">
        <p className={cn('text-sm font-medium', tone)}>{text}</p>
        {line && !error && checkedAt ? (
          <p className="text-xs text-muted-foreground">Checked {formatCheckedAt(checkedAt)}</p>
        ) : null}
      </div>
    </div>
  )
}

export default function AppStatusCard() {
  // This session's check (from the sign-in or a click), shared with the service.
  const live = useSyncExternalStore(subscribeApplicationStatus, getApplicationStatusSnapshot)
  // The last check saved in this browser for this user, until one has run.
  const [cached] = useState(readCachedApplicationStatus)
  const result = live.result === undefined ? cached : live.result
  const { loading, error } = live
  const [open, setOpen] = useState(false)

  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // One pair of calls at a time, however often it is clicked: the service
  // joins a check that is already running (the sign-in's, or an earlier click).
  // A successful check opens the App Details table.
  const check = async ({ openDetails = false } = {}) => {
    const email = getEmail()
    if (!email) {
      toast.error('Your email is not available. Please sign in again.')
      return
    }
    const outcome = await runApplicationStatusCheck(email)
    if (!mounted.current || outcome.stale) return
    if (!outcome.ok) toast.error(outcome.error)
    else if (openDetails) setOpen(true)
  }

  const summary = result ? summariseApplicationStatus(result) : null
  const line = summary ? describe(summary) : null

  return (
    <Card className="gap-0 border-border/70 bg-gradient-to-br from-brand-soft to-card p-5">
      <div className="flex flex-1 items-center justify-between gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand dark:bg-brand/15">
          <MonitorCheck className="size-5" />
        </span>
        <div className="min-w-0 flex-1 ">
          <h2 className="font-semibold text-brand">Intelligere Desktop App</h2>
            <StatusLine loading={loading} error={error} line={line} checkedAt={result?.checkedAt} />
        </div>
        <Button
          size="sm"
          className="w-full sm:w-auto"
          onClick={() => check({ openDetails: true })}
          disabled={loading}
          aria-busy={loading}
        >
          {loading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
          {loading ? 'Checking...' : 'Check Application Status'}
        </Button>
      </div>

      <AppStatusModal
        open={open}
        onOpenChange={setOpen}
        result={result}
        loading={loading}
        error={error}
        onRefresh={() => check()}
      />
    </Card>
  )
}
