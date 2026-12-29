import { ArrowRight, FileSpreadsheet, Sparkles, Zap } from 'lucide-react'
import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'

import { Button } from '@/Components/ui/button'
import { Card } from '@/Components/ui/card'
import { Tooltip } from '@/Components/ui/tooltip'
import {
  BALANCE_SHEET_FOR_ALL,
  MODULE_STATUS,
  PRODUCT_MODULES,
  findModule,
} from '@/Constants/dashboardModules'
import { ROUTES } from '@/Constants/routes'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import useModuleVisibility from '@/Hooks/useModuleVisibility'
import ModuleLayout from '@/Modules/Dashboard/Components/ModuleLayout'
import AppStatusCard from '@/Modules/Dashboard/Components/AppStatusCard'
import { cn } from '@/Library/utils'
import { toast } from '@/Library/toast'
import useModuleAccess from '@/Hooks/useModuleAccess'
import { NO_VIEW_MESSAGE, hasActiveModule } from '@/Services/Auth/accessService'
import { selectIsIntelligereErp, selectIsSubUser, selectIsTallyErp } from '@/Store/Slices/profileSlice'

/**
 * Modules & Features - the landing page after signing in, and the first tab
 * in the dashboard navigation.
 *
 * It lists the thirteen product features (Bank Statement, GST Compare, and so
 * on) from Constants/dashboardModules. These are NOT the pages in the
 * navigation bar above them - see the note at the top of that file.
 *
 * Nothing here names a feature or hardcodes a status: a card shows the Coming
 * Soon badge purely because its `status` says so, and its tooltip is its
 * `description`, which is why both are an edit to that list and no change at
 * all in this file.
 */

/**
 * One feature card: icon, name, and its status.
 *
 * A released module the company has (its `active_modules` - hasActiveModule)
 * is a link to the module's page, the same path its sidebar row uses; the
 * whole card is that one link. A released module the company does not have
 * stays a card, and its tooltip says so. One still coming is a card too.
 */
function FeatureCard({ module, company }) {
  const Icon = module.icon
  const released = module.status === MODULE_STATUS.AVAILABLE
  // A sub user also needs it in this company, and View (useModuleAccess).
  const access = useModuleAccess(module.key)
  const has = access.subUser ? access.available : hasActiveModule(company, module.key)
  const viewable = access.known && access.view
  const open = released && has && viewable
  // The lift and the brand colours are for a card that does something.
  const available = open

  const card = (
    <Card
      // Focusable only when the module is available
      tabIndex={available ? 0 : -1}
      aria-disabled={!available}
      className={cn(
        'gap-0 border-border/70 p-4 transition-all duration-200 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',

        // Available module
        available
          ? 'hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-md cursor-pointer'
          : 'opacity-50 grayscale cursor-not-allowed pointer-events-none select-none',
      )}
    >
      <div className="flex items-center gap-3">
        <span
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-lg',
            available
              ? 'bg-brand-soft text-brand dark:bg-brand/15'
              // : 'bg-muted text-muted-foreground',
              : 'bg-muted text-brand',
          )}
        >
          <Icon className="size-5" strokeWidth={1.75} />
        </span>

        <div className="min-w-0">
          <h2 className="text-sm font-medium text-brand">{module.name}</h2>

          {/* {available ? (
              <span className="mt-1.5 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                Available
              </span>
            ) : (
              <span className="mt-1.5 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                Coming Soon
              </span>
            )} */}
        </div>
      </div>
    </Card>
  )

  return (
    // The app's shared tooltip, the same one the header buttons use.
    <Tooltip
      text={
        released && !open
          ? has && access.known && !viewable
            ? NO_VIEW_MESSAGE
            : `${module.name} is not active for this company`
          : module.description
      }
    >
      {open ? (
        <Link
          to={module.path}
          aria-label={`Open ${module.name}`}
          className="block rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {card}
        </Link>
      ) : (
        card
      )}
    </Tooltip>
  )
}

/**
 * The Premium Features row under the module grid: the way into the premium
 * recharge page (ROUTES.PREMIUM_PAYMENT), which is separate from the package
 * payment in the sidebar. What is on sale there is the price list's.
 *
 * Only an active company whose own `is_paid` is true may recharge; for any
 * other (false, missing, or no company yet) the button looks disabled and a
 * click is stopped with a message. `company` is the store's active company,
 * so switching companies re-renders this with the new one's flag.
 *
 * A sub user is not shown it at all: recharging is the owner's to do.
 */
const PREMIUM_PAYMENT_REQUIRED = 'Please complete the payment or select any company first to access Premium Features.'

function PremiumFeaturesCard({ company }) {
  const paid = company?.is_paid === true

  const handleRechargeClick = (event) => {
    // Checked on click too, so the disabled look cannot be bypassed.
    if (company?.is_paid === true) return
    event.preventDefault()
    toast.error(PREMIUM_PAYMENT_REQUIRED)
  }

  // The same shape as the Intelligere Desktop App card beside it: icon and
  // text on top, a status line and the one action below the divider.
  return (
    <Card className="h-full gap-0 border-border/70 bg-gradient-to-br from-brand-soft to-card p-5">
      <div className="flex flex-1 items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground">
          <Sparkles className="size-5" />
        </span>
        <div className="min-w-0 flex-1 ">
          <h2 className="font-semibold text-brand">Premium Features</h2>
          <p className="text-sm text-muted-foreground">
            Recharge E-Invoice, E-Way Bill, GST filings and more for your company.
          </p>
        </div>
        <Button
          asChild
          size="sm"
          className={cn('w-full sm:w-auto', !paid && 'cursor-not-allowed opacity-50 active:scale-100')}
        >
          <Link to={ROUTES.PREMIUM_PAYMENT} aria-disabled={!paid} onClick={handleRechargeClick}>
            <Zap /> Recharge Premium
          </Link>
        </Button>
      </div>

    </Card>
  )
}

/** The way into Balance Sheet & P&L (ERP Intelligere only, unless BALANCE_SHEET_FOR_ALL), in the shape of the Premium Features card. */
function BalanceSheetCard() {
  const page = findModule('balance-sheet')
  return (
    <Card className="h-full gap-0 border-border/70 bg-gradient-to-br from-brand-soft to-card p-5">
      <div className="flex flex-1 flex-wrap items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground">
          <FileSpreadsheet className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-brand">{page.label}</h2>
          <p className="text-sm text-muted-foreground">
            See the statements with their groups and ledgers, and download the PDF.
          </p>
        </div>
        <Button asChild size="sm" className="w-full sm:w-auto">
          <Link to={page.path}>
            <ArrowRight /> Open
          </Link>
        </Button>
      </div>
    </Card>
  )
}

export default function Dashboard() {
  const page = findModule('home')
  const { activeCompany } = useActiveCompany()
  // Recharging is the owner's: a sub user has no Premium Features card.
  const subUser = useSelector(selectIsSubUser)
  // Only Tally has the desktop app; a sub user never had its status (the old
  // AddUser.js showed it under erp "Tally" only, and a sub user's was "repository").
  const isTally = useSelector(selectIsTallyErp)
  const isIntelligere = useSelector(selectIsIntelligereErp)
  const showBalanceSheet = BALANCE_SHEET_FOR_ALL || isIntelligere
  // A module the user's type is denied has no card at all (useModuleVisibility).
  const { isHidden } = useModuleVisibility()
  const modules = PRODUCT_MODULES.filter((module) => !isHidden(module.key))

  return (
    <ModuleLayout title={page.label}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {modules.map((module) => (
          <FeatureCard key={module.key} module={module} company={activeCompany} />
        ))}
      </div>

      {/* One row on wide screens - the desktop app's status (Tally owners) and
          Premium Features side by side, equal height - stacking on narrow
          ones. Balance Sheet & P&L sits between them for whoever may
          see it, and it is all a sub user has here. */}
      {subUser && !showBalanceSheet ? null : (
        <div
          className={cn(
            'mt-6 grid grid-cols-1 gap-4',
            (isTally || (showBalanceSheet && !subUser)) && 'lg:grid-cols-2',
            isTally && showBalanceSheet && 'xl:grid-cols-3',
          )}
        >
          {isTally ? <AppStatusCard /> : null}
          {showBalanceSheet ? <BalanceSheetCard /> : null}
          {subUser ? null : <PremiumFeaturesCard company={activeCompany} />}
        </div>
      )}
    </ModuleLayout>
  )
}
