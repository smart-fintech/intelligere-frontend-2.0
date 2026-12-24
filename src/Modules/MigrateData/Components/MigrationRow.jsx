import { useId, useState } from 'react'
import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Clock,
  Loader2,
  Lock,
  XCircle,
} from 'lucide-react'

import { cn } from '@/Library/utils'
import { MIGRATION_STATUS } from '@/Modules/MigrateData/migrationStatus'

const S = MIGRATION_STATUS

/** How each status looks: its label, icon and colour. */
const LOOK = {
  [S.CHECKING]: { label: 'Checking', icon: Loader2, spin: true, tone: 'text-brand' },
  [S.UPLOADING]: { label: 'Uploading', icon: Loader2, spin: true, tone: 'text-brand' },
  [S.VERIFYING]: { label: 'Verifying', icon: Loader2, spin: true, tone: 'text-brand' },
  [S.MIGRATED]: { label: 'Migrated', icon: CircleCheck, tone: 'text-emerald-600 dark:text-emerald-400' },
  [S.NOT_MIGRATED]: { label: 'Not Migrated', icon: CircleAlert, tone: 'text-amber-600 dark:text-amber-400' },
  [S.PENDING]: { label: 'Verification Pending', icon: Clock, tone: 'text-amber-600 dark:text-amber-400' },
  [S.UPLOAD_FAILED]: { label: 'Upload Failed', icon: XCircle, tone: 'text-destructive' },
  [S.STATUS_FAILED]: { label: 'Unable to Verify', icon: CircleHelp, tone: 'text-muted-foreground' },
  [S.UNAVAILABLE]: { label: 'Not Available', icon: Lock, tone: 'text-muted-foreground' },
}

const plural = (count, noun) => `${count} ${count === 1 ? noun.one : noun.many}`

/** The sentence in the open row, from the result and what the row counts. */
// function describe(result, noun, scope) {
//   const where = scope ? ` ${scope}` : ''
//   switch (result.status) {
//     case S.CHECKING:
//       return `Reading the ${noun.many} list${where}...`
//     case S.UPLOADING:
//       return 'Uploading the file...'
//     case S.VERIFYING:
//       return `Upload finished - reading the ${noun.many} list${where} to confirm it.`
//     case S.MIGRATED:
//       return result.added > 0
//         ? `${plural(result.added, noun)} added by the upload - ${result.count} in total${where}.`
//         : `${plural(result.count, noun)} found in Intelligere${where}.`
//     case S.NOT_MIGRATED:
//       return `No ${noun.many} found${where} yet. Download the format, fill it in and upload it.`
//     case S.PENDING:
//       return `The upload went through, but the list${where} does not show the new ${noun.many} yet${
//         result.count > 0 ? ` (${result.count} in total)` : ''
//       }. They may still be processing - check again in a moment.`
//     case S.UPLOAD_FAILED:
//       return result.message
//     case S.STATUS_FAILED:
//       return result.afterUpload
//         ? `The upload went through, but the ${noun.many} list could not be read, so the migration is not confirmed: ${result.message}`
//         : result.message || `The ${noun.many} list could not be read.`
//     default:
//       return result.message
//   }
// }

/** The status icon and label - the row's right-hand side. */
function StatusIndicator({ result, noun }) {
  const look = LOOK[result.status] ?? LOOK[S.UNAVAILABLE]
  const Icon = look.icon
  return (
    <span className={cn('flex min-w-0 items-center gap-2', look.tone)}>
      <Icon className={cn('size-5 shrink-0', look.spin && 'animate-spin')} aria-hidden="true" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold" data-testid="migration-status">
          {look.label}
        </span>
        {Number.isFinite(result.count) && result.status !== S.UPLOAD_FAILED ? (
          <span className="hidden truncate text-xs text-muted-foreground sm:block">{plural(result.count, noun)}</span>
        ) : null}
      </span>
    </span>
  )
}

/** The column widths the rows and the list's heading share. */
export const MIGRATION_ROW_COLUMNS = 'grid grid-cols-[minmax(0,1fr)_auto_2rem] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_13rem_2rem]'

/**
 * ONE ROW of the Migrate Data list:
 *
 *   [icon] Ledger                     (o) Migrated        v
 *          what it is                     4 ledgers
 *   ------------------------------------------------------- (open)
 *   the status in words - read again by itself after every upload
 *   the row's actions - Download Format, Upload File
 *
 *   icon, title, description   what the row migrates
 *   result      deriveMigrationStatus(live, run)
 *   noun        { one: 'ledger', many: 'ledgers' } - what the list counts
 *   scope       optional, after the noun: "for DDSPL", "in all financial years"
 *   children    the actions, shown while the row is open
 *
 * Every row opens and closes on its own and starts closed. The actions stay
 * mounted while it is closed (only hidden and inert), so an upload still on
 * its way - a Tally import, say - is not cut off by closing the row.
 */
export function MigrationRow({ rowKey, icon: Icon, title, description, result, noun, 
  // scope, 
  children }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  // const look = LOOK[result.status] ?? LOOK[S.UNAVAILABLE]

  return (
    <li data-testid={`migration-row-${rowKey}`} className={cn('transition-colors', open && 'bg-muted/30')}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          MIGRATION_ROW_COLUMNS,
          'w-full px-4 py-3 text-left transition-colors outline-none hover:bg-brand-soft/60 focus-visible:bg-brand-soft focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50',
        )}
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
            <Icon className="size-[18px]" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-foreground">{title}</span>
            <span className="hidden truncate text-xs text-muted-foreground sm:block">{description}</span>
          </span>
        </span>
        <StatusIndicator result={result} noun={noun} />
        <span className="flex justify-end text-muted-foreground" aria-hidden="true">
          <ChevronDown className={cn('size-5 transition-transform duration-200', open && 'rotate-180')} />
        </span>
        <span className="sr-only">{open ? `Hide ${title} actions` : `Show ${title} actions`}</span>
      </button>

      {/* Height animated with the grid-rows trick; closed = 0fr, inert, and invisible once the
          collapse has played (visibility is part of the transition, so it flips at its end). */}
      <div
        id={panelId}
        role="region"
        aria-label={`${title} migration`}
        inert={!open}
        className={cn('grid transition-[grid-template-rows,visibility] duration-200 ease-out', open ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr]')}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-3 px-4 pt-1 pb-4 sm:pl-16">
            {/* <p className={cn('text-sm', result.status === S.UPLOAD_FAILED ? look.tone : 'text-muted-foreground')} data-testid="migration-status-text">
              {describe(result, noun, scope)}
            </p> */}
            {children}
          </div>
        </div>
      </div>
    </li>
  )
}

/**
 * An existing upload card (Ledger / Product CSV Upload - a Panel) shown inside
 * an open row without its card frame: no border, shadow, padding or title bar,
 * so its buttons sit in the row like the others' (Download Format first). The card itself is not
 * changed - only how it is drawn here. Its busy loader still shows.
 */
export function EmbeddedCard({ children }) {
  return (
    <div
      className={cn(
        '[&_[data-slot=card]]:gap-0 [&_[data-slot=card]]:border-0 [&_[data-slot=card]]:bg-transparent [&_[data-slot=card]]:p-0 [&_[data-slot=card]]:shadow-none',
        '[&_[data-slot=card-content]]:px-0',
        // The title bar: its heading for screen readers only, its loader kept.
        '[&_[data-slot=card-content]>div:first-child]:m-0 [&_[data-slot=card-content]>div:first-child]:border-0 [&_[data-slot=card-content]>div:first-child]:p-0',
        '[&_[data-slot=card-content]>div:first-child>h2]:sr-only [&_[data-slot=card-content]>div:first-child:has(>:not(h2))]:mb-2',
        // Its two buttons: side by side on the left, Download Format first - as in the other rows.
        '[&_[data-slot=card-content]>div:last-child]:flex-row-reverse [&_[data-slot=card-content]>div:last-child]:justify-end',
      )}
    >
      {children}
    </div>
  )
}

export default MigrationRow
