import { useEffect, useRef, useState } from 'react'
import { LogOut, RefreshCw, User } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Button } from '@/Components/ui/button'
import IconAction from '@/Components/Layout/IconAction'
import Logo from '@/Components/Layout/Logo'
import ThemeToggle from '@/Components/Layout/ThemeToggle'
import CompanySwitcher from '@/Modules/Company/Components/CompanySwitcher'
import SubUserCompanySwitcher from '@/Modules/Company/Components/SubUserCompanySwitcher'
import GstRegistrationSwitcher from '@/Modules/Company/Components/GstRegistrationSwitcher'
import LedgerActions from '@/Modules/Dashboard/Components/LedgerActions'
import { ENV } from '@/Config/env'
import { ROUTES } from '@/Constants/routes'
import { isSubUserSession } from '@/Library/secureStorage'
// import { STORAGE_KEYS, getItem } from '@/Library/secureStorage'
import { toast } from '@/Library/toast'
import { cn } from '@/Library/utils'
import { logout } from '@/Services/Auth/tokenService'
import {
  COMPANY_SOCKET_MODULE,
  buildActiveCompanyMessage,
  buildDeleteRecentCompaniesPayload,
  deleteRecentCompanies,
  getRecentCompanies,
} from '@/Services/Company/companySyncService'
import { useWebSocket } from '@/Hooks/useWebSocket'
import Bars from '../ui/CustomIcons/Bars'
import { useDispatch, useSelector } from 'react-redux'
import {
  selectIsGoldTally,
  selectIsIntelligereErp,
  selectIsSilverTally,
  selectIsTallyErp,
} from '@/Store/Slices/profileSlice'
import { fetchCompanies } from '@/Store/Slices/companySlice'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import RecentCompaniesModal from '@/Modules/Company/Components/RecentCompaniesModal'
import NotificationBell from '@/Modules/Notification/Components/NotificationBell'

// import { selectActiveCompany } from '@/Store/Slices/companySlice'

/* ------------------------------------------------------------------ */
/* The header                                                         */
/* ------------------------------------------------------------------ */

/**
 * How long the Refresh button keeps spinning while it waits for the backend's
 * reply. It is only a safety net so the spinner cannot run for ever - the
 * reply normally stops it, and whether the REQUEST went out is answered by
 * send() itself, not by a timer.
 */
const REPLY_TIMEOUT_MS = 15000

/** Tally Gold: how long after Refresh's fetch is sent to read the recent companies. */
const RECENT_COMPANIES_DELAY_MS = 5000

/** "1 company", "3 companies". */
const companiesLabel = (count) => `${count} compan${count === 1 ? 'y' : 'ies'}`

/**
 * A browser-console line about the recent-companies step (ENV.DEBUG_LOGS).
 * The socket itself logs its messages as "[Header Tally WS] Message:".
 */
const debug = (...args) => {
  if (ENV.DEBUG_LOGS) console.log('[Tally Recent Companies]', ...args)
}

/**
 * The bar across the top of every signed-in page.
 *
 *   left  - sidebar toggle button, then the Intelligere logo
 *   right - the company picker, refresh, notifications, the user, and logout
 *
 * The company picker and its Add company button appear for Intelligere
 * users only. That rule lives inside CompanySwitcher, which renders nothing
 * at all for anyone else, so nothing here has to ask. A sub user, on any ERP
 * or plan, gets SubUserCompanySwitcher in its place.
 *
 * `onToggleSidebar` is handed down from AppLayout, which owns whether the
 * sidebar is open. The header only asks for the flip; it does not track it.
 */
export default function Header({ onToggleSidebar }) {
  // The email saved at login. Shown next to the avatar so the user can see
  // which account they are in.
  // const email = getItem(STORAGE_KEYS.EMAIL) || 'Signed in'

  // True only while the refresh animation is running.
  const [refreshing, setRefreshing] = useState(false)

  const dispatch = useDispatch()
  // Read once: the role only changes with a new sign-in.
  const [subUser] = useState(isSubUserSession)
  // The shared company data - the header never works it out itself.
  const { activeCompanyName } = useActiveCompany()

  // Next to Refresh, for Silver users only: the company the BACKEND marks
  // is_active in tally/user-companies-list/ - never the name a socket reply
  // carried, so a reload of that list is what changes it.
  const isSilver = useSelector(selectIsSilverTally)
  // Tally Gold: RECENT_COMPANIES_DELAY_MS after Refresh's fetch is sent,
  // offers to delete recent companies.
  const isGoldTally = useSelector(selectIsGoldTally)
  // Every Tally-only step below is skipped for any other ERP.
  const isTally = useSelector(selectIsTallyErp)
  // Whether a company picker is drawn (CompanySwitcher's own rule, or the sub
  // user's): it carries the GST registration dropdown beside it. Without one,
  // that dropdown goes beside the company name instead.
  const isIntelligere = useSelector(selectIsIntelligereErp)
  const hasCompanyPicker = subUser || isIntelligere || isGoldTally

  // Gold Refresh: waiting for / fetching the recent companies, the list shown
  // in the Delete Company modal (null = closed), and the delete.
  const [preparing, setPreparing] = useState(false)
  const [recentCompanies, setRecentCompanies] = useState(null)
  const [deletingRecent, setDeletingRecent] = useState(false)
  // Set the moment Continue starts, so a second click before the re-render
  // (which disables the button) cannot send a second Delete.
  const continuingRef = useRef(false)
  // A sub user's own switcher already shows the name.
  const companyLabel = isSilver && !subUser ? activeCompanyName.trim() : ''
  // The company being worked in - what the Refresh message is about.
  // const selectedCompany = useSelector(selectActiveCompany)

  // Refs, not state, because they are read inside a socket callback that was
  // created on mount: a ref is always the CURRENT value, while state read in
  // there would be the value from the render that registered it.
  const waitingRef = useRef(false)
  const timerRef = useRef(null)
  const isGoldRef = useRef(isGoldTally)
  const isTallyRef = useRef(isTally)
  // The 5s wait before tally/recent_companies/.
  const recentTimerRef = useRef(null)
  // One Gold Refresh, from the send until the company list is reloaded:
  // { stopped, closed } - the socket has finished (stop_loader or timeout),
  // and the modal has closed. null when none is running.
  const goldCycleRef = useRef(null)

  useEffect(() => {
    isGoldRef.current = isGoldTally
    isTallyRef.current = isTally
  }, [isGoldTally, isTally])

  /**
   * Ends a Gold Refresh: once BOTH the socket has finished and the modal has
   * closed, tally/user-companies-list/ is reloaded - exactly once per Refresh.
   */
  const finishGoldCycle = () => {
    const cycle = goldCycleRef.current
    if (!cycle || !cycle.stopped || !cycle.closed) return

    goldCycleRef.current = null
    dispatch(fetchCompanies({ force: true }))
  }

  /** Stops the spinner and forgets the safety-net timer. */
  const stopWaiting = () => {
    waitingRef.current = false
    clearTimeout(timerRef.current)
    timerRef.current = null
    setRefreshing(false)
  }

  /**
   * The app's one WebSocket. There is no `new WebSocket` here, and no
   * connection is created when this component renders: the header only says
   * WHAT to send and WHAT to do with the answer. See Services/Global/socketService.js.
   *
   * `module` means "only company replies, please" - a ledger screen asks for
   * its own module and the two never hear each other. Messages the backend
   * sends to everybody (stop_loader and the like) still arrive here.
   */
  const { send } = useWebSocket({
    module: COMPANY_SOCKET_MODULE,
    onMessage: (data) => {
      // { res: { return_module_name, action_status, status, msg, company_name } }
      // Only fetch_tally_company replies count - a bare message the backend
      // sends to everybody is not an answer to Refresh.
      if (!isTallyRef.current) return
      const reply = data?.res ?? {}
      if (reply.return_module_name !== COMPANY_SOCKET_MODULE) return

      // Several replies can arrive; anything before stop_loader is progress.
      if (reply.action_status !== 'stop_loader') return

      const requested = waitingRef.current
      if (requested) stopWaiting()

      if (isGoldRef.current) {
        // Gold: the list is reloaded once, when the Refresh's modal has
        // closed (finishGoldCycle) - not on every stop_loader.
        if (goldCycleRef.current) {
          goldCycleRef.current.stopped = true
          finishGoldCycle()
        }
      } else {
        // ALWAYS after stop_loader, success or error: reload
        // tally/user-companies-list/ so the store (picker, dashboard, footer
        // check, the name beside Refresh) reflects which company is is_active.
        dispatch(fetchCompanies({ force: true }))
      }

      // The toasts answer a Refresh this header asked for, not a late reply.
      if (!requested) return

      // "No Tally company found", "Free trial is over...", and the like.
      if (reply.status === 'error') {
        toast.error(reply.msg || 'Could not refresh the Tally company.')
        return
      }

      const companyName = typeof reply.company_name === 'string' ? reply.company_name.trim() : ''

      if (reply.status === 'success' && companyName) {
        toast.success(`Tally company "${companyName}" found successfully.`)
        return
      }

      toast.success('Company data refreshed.')
    },
  })

  /**
   * The fetch_tally_company request - what Refresh has always sent, for
   * every user (Gold included). It is sent once per Refresh.
   *
   * The payload is built by companyService (buildActiveCompanyMessage) from the
   * selected company in the store, so its company_id and name go with it -
   * empty only when no company has been chosen yet.
   *
   * Nothing here guesses at timing. `await send(...)` resolves when the
   * message is really on the wire, so the button can say honestly whether the
   * request went; the spinner then waits for the backend's reply, not for a
   * fixed delay.
   */
  const startFetchTallyCompany = async () => {
    if (waitingRef.current) return

    waitingRef.current = true
    setRefreshing(true)

    // const payload = buildActiveCompanyMessage(selectedCompany)
    const payload = buildActiveCompanyMessage()
    // FIX: Wrap the payload in JSON.stringify()
    const delivered = await send(JSON.stringify(payload))

    if (!delivered) {
      console.error('[Header Tally] WebSocket error:', 'the fetch_tally_company request could not be sent')
      stopWaiting()
      toast.error('Could not reach the live server. Please try again.')
      return
    }

    // Tally Gold: the recent companies follow after a fixed wait - one timer,
    // one request per Refresh.
    if (isGoldRef.current) {
      goldCycleRef.current = { stopped: false, closed: false }
      setPreparing(true)
      recentTimerRef.current = setTimeout(showRecentCompanies, RECENT_COMPANIES_DELAY_MS)
    }

    // Sent. Wait for the answer, but never for ever.
    timerRef.current = setTimeout(() => {
      if (!waitingRef.current) return

      console.warn('[Header Tally WS]', `No stop_loader after ${REPLY_TIMEOUT_MS}ms - spinner stopped`)
      stopWaiting()
      toast.info('Refresh sent. The server has not answered yet.')

      // Gold: stop waiting for the socket; the list reloads when the modal closes.
      if (goldCycleRef.current) {
        goldCycleRef.current.stopped = true
        finishGoldCycle()
      }
    }, REPLY_TIMEOUT_MS)
  }

  /**
   * The Refresh button: the fetch_tally_company socket request, for everyone.
   * Tally Gold also reads tally/recent_companies/ RECENT_COMPANIES_DELAY_MS
   * later (showRecentCompanies). A Gold Refresh still in progress blocks
   * another one. Never for a sub user: the button is always disabled for them,
   * whatever the company or its permissions.
   */
  const handleRefresh = () => {
    if (!isTally || subUser) return
    if (waitingRef.current || preparing || recentCompanies || goldCycleRef.current) return
    startFetchTallyCompany()
  }

  /**
   * Tally Gold, RECENT_COMPANIES_DELAY_MS after the Refresh was sent:
   * GET tally/recent_companies/, shown in the Delete Company modal. An empty
   * list (or one that could not be read) opens no modal: the Refresh simply
   * carries on with the socket request already sent, exactly as if the modal
   * had been closed. Nothing here reloads the company list; closeRecentModal
   * does, once the socket has finished.
   */
  const showRecentCompanies = async () => {
    recentTimerRef.current = null
    let recent = []
    try {
      recent = await getRecentCompanies()
    } catch (error) {
      console.error('[Header Tally] Could not load recent companies:', error)
      toast.warning(`Could not load recent companies: ${error.message}`)
    } finally {
      setPreparing(false)
    }

    if (recent.length === 0) {
      closeRecentModal()
      return
    }

    setRecentCompanies(recent)
  }

  /** Every way the modal closes: close it, then end the Gold Refresh. */
  const closeRecentModal = () => {
    setRecentCompanies(null)
    if (goldCycleRef.current) {
      goldCycleRef.current.closed = true
      finishGoldCycle()
    }
  }

  /**
   * "Continue": `deleteIds` are the UNTICKED companies, `addIds` the ticked
   * ones. Adding needs no request of its own - the Tally fetch has already
   * created them (see RecentCompaniesModal), and the company list reloaded
   * once the modal closes is what shows them. So only the existing Delete is
   * sent, and only when something is unticked.
   *
   * The modal closes once that is done. If the Delete fails it stays open
   * with the ticks as they were, and nothing is reported as done, so the
   * user can try again or Continue Without Delete.
   */
  const handleContinueRecent = async (deleteIds, addIds) => {
    if (continuingRef.current) return

    if (deleteIds.length === 0) {
      toast.success(`${companiesLabel(addIds.length)} added.`)
      closeRecentModal()
      return
    }

    continuingRef.current = true
    debug('Delete payload:', buildDeleteRecentCompaniesPayload(deleteIds))
    setDeletingRecent(true)
    try {
      const response = await deleteRecentCompanies(deleteIds)

      // The backend lists what it removed; only the caller's own companies
      // go. Without that list, a 200 means all of them did.
      const removed = Array.isArray(response?.deleted_ids)
        ? new Set(response.deleted_ids.map(String))
        : null
      const deleted = removed ? deleteIds.filter((id) => removed.has(String(id))).length : deleteIds.length
      const missed = deleteIds.length - deleted
      const added = addIds.length ? `${companiesLabel(addIds.length)} added, ` : ''

      if (missed > 0) {
        toast.warning(`${added}${deleted} of ${deleteIds.length} deleted - ${companiesLabel(missed)} could not be deleted.`)
      } else {
        toast.success(`${added}${companiesLabel(deleted)} deleted.`)
      }
    } catch (error) {
      console.error('[Header Tally] Recent companies delete failed:', error)
      toast.error(`Could not delete the unticked companies: ${error.message}`)
      return
    } finally {
      continuingRef.current = false
      setDeletingRecent(false)
    }

    closeRecentModal()
  }

  /** "Continue Without Delete". */
  const handleSkipRecent = () => {
    closeRecentModal()
  }

  /** The modal's X / Escape: just closes it - the Refresh already ran. */
  const handleCancelRecent = () => {
    closeRecentModal()
  }

  // A timer must not outlive the header - it would call setState on a
  // component that is no longer on screen.
  useEffect(
    () => () => {
      clearTimeout(timerRef.current)
      clearTimeout(recentTimerRef.current)
    },
    [],
  )

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-4">
      {/* ---------------- Left: sidebar button + logo ---------------- */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          title="Toggle sidebar"
          aria-label="Toggle sidebar"
          className="text-brand"
        >
          {/* <PanelLeft className="size-5" />
           */}
          <Bars
            strokeWidth={3}
            className="text-primary size-5 transition-colors hover:text-brand"
          />
        </Button>

        {/* Clicking the logo goes home, the way it does on most sites. */}
        <Link
          to={ROUTES.DASHBOARD}
          className="text-brand transition-opacity hover:opacity-80"
        >
          <Logo size="lg" />
        </Link>
      </div>

      {/* ---------------- Right: the action buttons ----------------
          They sit at the right end because this row is `justify-between`
          and this is the second (last) child. To reorder them, just move
          the lines below around. */}
      <div className="flex items-center gap-1 sm:gap-2">
        {/* The company picker (and, for Intelligere, its Add button). It
            draws itself only for Intelligere and Tally Gold users - see
            CompanySwitcher, which holds that rule so this bar does not. */}
        {subUser ? <SubUserCompanySwitcher /> : <CompanySwitcher />}

        {/* Refresh (Tally users) asks the backend to re-read the company
            the user is working in. A sub user sees it, always disabled. */}
        {/* Only when there is a name to show - no empty placeholder. */}
        {isTally && companyLabel && (
          <span
            title={companyLabel}
            className="max-w-24 truncate text-md font-medium text-brand sm:max-w-48"
          >
            {companyLabel}
          </span>
        )}

        {/* No company picker (Tally Silver and the like): the GST registration
            dropdown still shows when the company has several. */}
        {!hasCompanyPicker && <GstRegistrationSwitcher />}

        {isTally &&
          <IconAction
            label="Refresh Company"
            icon={RefreshCw}
            onClick={handleRefresh}
            // Always disabled for a sub user - see handleRefresh.
            disabled={subUser || refreshing || preparing || Boolean(recentCompanies)}
            // `animate-spin` is added only while a refresh is in progress.
            className={cn((refreshing || preparing) && '[&_svg]:animate-spin')}
          />
        }

        {/* "Add Ledger", and the two modals it opens. Here rather than on the
            Ledger page so a ledger can be added from wherever the user is,
            and because the header is mounted once by AppLayout, that is also
            what keeps it to ONE copy of each modal for the whole app.
            Which options it offers, and everything that happens after one is
            chosen, are its own - see LedgerActions. */}
        <LedgerActions />

        {/* Tally Gold only: opened after Refresh's fetch when recent companies exist.
            Mounted only while open, so each opening starts unticked. */}
        {recentCompanies && (
          <RecentCompaniesModal
            open
            companies={recentCompanies}
            busy={deletingRecent}
            onContinue={handleContinueRecent}
            onSkip={handleSkipRecent}
            onCancel={handleCancelRecent}
          />
        )}


        {/* For everybody - Intelligere and Tally, owners and sub users. It
            follows the company the store says is active, whoever picked it.
            The bell keeps its own state (the company's unread count, its
            panel and its socket), so a new notification re-renders it, not
            the header. */}
        <NotificationBell />
        {/* Light / dark mode, for everybody. The choice is saved in this
            browser until logout - see Library/theme.js. */}
        <ThemeToggle />

        {/* A thin divider so the account area reads as its own group. */}
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" />

        {/* ---------------- User profile ----------------
            The avatar is a link: clicking it opens /profile, which reads the
            user's details out of the Redux store. */}
        <div className="flex items-center gap-2">
          <Link
            to={ROUTES.PROFILE}
            title="Profile"
            aria-label="Profile"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground transition-opacity hover:opacity-80"
          >
            <User className="size-4" />
          </Link>

          {/* Hidden on narrow screens - the avatar alone is enough there. */}
          {/* <span className="hidden max-w-40 truncate text-sm text-foreground md:block">
            {email}
          </span> */}
        </div>

        {/* ---------------- Logout ----------------
            logout() tells the server, clears localStorage, and then
            sends the browser back to the login page. The same IconAction
            as Refresh and the bell, so every header button matches. */}
        <IconAction label="Logout" icon={LogOut} onClick={logout} />
      </div>
    </header>
  )
}
