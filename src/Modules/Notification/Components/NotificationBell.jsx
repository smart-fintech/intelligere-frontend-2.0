import { Bell, CheckCheck, RotateCw } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import IconAction from '@/Components/Layout/IconAction'
import Spinner from '@/Components/Common/Loader/Spinner'
import { Button } from '@/Components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover'
import { Skeleton } from '@/Components/ui/skeleton'
import { PRODUCT_MODULES } from '@/Constants/dashboardModules'
import { PURCHASE_INVOICE_MODULE } from '@/Constants/purchaseInvoice'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import { useNotifications } from '@/Hooks/useNotifications'
import { useVirtualRows } from '@/Hooks/useVirtualRows'
import { cn } from '@/Library/utils'

const PURCHASE_PATH = PRODUCT_MODULES.find((module) => module.key === PURCHASE_INVOICE_MODULE)?.path

/**
 * The header's bell: the company's unread count on the icon, and a panel of
 * its unread notifications under it.
 *
 *   - the count is the server's (notifications/count/ and the bell's socket)
 *   - opening the panel reads the list again; new notifications that arrive
 *     while it is open go to the top, and a read anywhere reloads it
 *   - clicking an unread notification marks it read; once the backend has
 *     confirmed it, the row slides out to the right, fades, and folds away,
 *     and the rows below it rise into its place. "Mark all as read" does them
 *     all. The count then comes back from the server, never guessed.
 *   - one about a document approval also closes the panel and opens the
 *     Outbound Purchase Orders' Approvals (PurchaseInvoicePage)
 *   - a row that arrives while the list is on screen unfolds into place
 *   - the panel opens at once, whatever the API is doing: skeleton rows until
 *     the first list arrives, then only the rows in sight are drawn
 *     (useVirtualRows), so a list of thousands opens and scrolls as fast as
 *     one of ten
 *
 * Everything it knows comes from useNotifications, which keeps it to the
 * company open in the header.
 */
export default function NotificationBell() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { activeCompanyId } = useActiveCompany()
  const {
    count,
    items,
    listLoaded,
    listLoading,
    listError,
    pendingIds,
    markingAll,
    hasCompany,
    leavingIds,
    arrivingIds,
    setPanelOpen,
    reloadList,
    markRead,
    markAllRead,
    finishLeaving,
    finishArriving,
  } = useNotifications()

  // One key per row, for the windowing - the ids, in the backend's order.
  const keys = items.map((item) => String(item.id))
  const { attachScrollBox, measure, start, end, padTop, padBottom } = useVirtualRows({ keys })

  const handleOpenChange = (next) => {
    setOpen(next)
    setPanelOpen(next)
  }

  const handleItemClick = (item) => {
    markRead(item.id)
    if (!item.approval || !PURCHASE_PATH) return
    handleOpenChange(false)
    navigate(PURCHASE_PATH, { state: { openApprovals: { companyId: activeCompanyId, at: Date.now() } } })
  }

  const hasUnread = count > 0 || items.some((item) => !item.isRead)
  const label = count > 0 ? `Notifications (${count} unread)` : 'Notifications'

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <IconAction label={label} icon={Bell} badge={count} />
      </PopoverTrigger>

      <PopoverContent align="end" className="flex w-96 flex-col p-0" aria-label="Notifications">
        {/* ---------------- Title row ---------------- */}
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <p className="font-semibold text-primary">Notifications</p>
            {count > 0 ? (
              <span className="rounded-full bg-destructive px-2 text-xs leading-5 font-semibold text-white">
                {count} unread
              </span>
            ) : null}
            {/* A reload of a list already on screen keeps the list and spins here. */}
            {listLoading && listLoaded ? <Spinner size="xs" /> : null}
          </div>

          <Button
            type="button"
            variant="link"
            size="xs"
            icon={CheckCheck}
            loading={markingAll}
            disabled={!hasCompany || !hasUnread}
            onClick={markAllRead}
          >
            Mark all as read
          </Button>
        </div>

        {/* ---------------- The list ---------------- */}
        {/* overflow-x-hidden: a row sliding out must not flash a sideways scrollbar.
            overflow-anchor: none - useVirtualRows keeps the view still itself. */}
        <div ref={attachScrollBox} className="max-h-96 overflow-x-hidden overflow-y-auto [overflow-anchor:none]">
          {!hasCompany ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-muted-foreground">
              <Bell className="size-6 opacity-50" />
              <p className="text-sm">No company selected.</p>
              <p className="text-xs">Choose a company to see its notifications.</p>
            </div>
          ) : listError ? (
            <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
              <p className="text-sm text-destructive">{listError}</p>
              <Button type="button" size="sm" icon={RotateCw} loading={listLoading} onClick={reloadList}>
                Try again
              </Button>
            </div>
          ) : !listLoaded ? (
            <NotificationSkeleton />
          ) : items.length === 0 ? (
            <div className="flex animate-in flex-col items-center gap-2 px-4 py-8 text-center text-muted-foreground duration-300 fade-in-0">
              <Bell className="size-6 opacity-50" />
              <p className="text-sm">You are all caught up.</p>
              <p className="text-xs">New notifications for this company will appear here.</p>
            </div>
          ) : (
            // Only rows start..end are drawn; the two spacers stand in for the rest.
            <>
              <div aria-hidden="true" style={{ height: padTop }} />
              <ul className="divide-y divide-border">
                {items.slice(start, end).map((item) => {
                  const leaving = leavingIds.some((id) => String(id) === String(item.id))
                  return (
                    <AnimatedItem
                      key={item.id}
                      id={item.id}
                      leaving={leaving}
                      arriving={arrivingIds.some((id) => String(id) === String(item.id))}
                      measure={measure}
                      onLeft={finishLeaving}
                      onArrived={finishArriving}
                    >
                      <NotificationRow
                        item={item}
                        pending={pendingIds.some((id) => String(id) === String(item.id))}
                        leaving={leaving}
                        onClick={handleItemClick}
                      />
                    </AnimatedItem>
                  )
                })}
              </ul>
              <div aria-hidden="true" style={{ height: padBottom }} />
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/* ------------------------------------------------------------------ */
/* Row animations - the browser's own (Web Animations API), as         */
/* Hooks/useReorderAnimation does: no library.                         */
/* ------------------------------------------------------------------ */

const LEAVE_MS = 420
const ENTER_MS = 280
const EASE_IN_OUT = 'cubic-bezier(0.4, 0, 0.2, 1)'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * The <li> of one notification, and how it comes and goes.
 *
 *   leaving   the backend confirmed the read: slide right and fade (first
 *             60%), then fold the height to nothing (the rest) - the rows
 *             below rise with it, no jump. onLeft(id) then takes it out of
 *             the list. With reduced motion it goes at once.
 *   arriving  a live notification that came in while the panel was open:
 *             unfolds from nothing into its place, then onArrived(id). A row
 *             that is only drawn because it was scrolled to does not move.
 *
 * Each row runs its own animation, so several leaving at once, or one
 * arriving while another leaves, never get in each other's way. `measure`
 * (useVirtualRows) watches its height the whole time, so the rows around a
 * folding row stay where they really are.
 */
function AnimatedItem({ id, leaving, arriving, measure, onLeft, onArrived, children }) {
  const ref = useRef(null)

  // A live arrival unfolds. Runs on mount only - a row is not "arriving"
  // twice; the store forgets it once the animation is over.
  useLayoutEffect(() => {
    const node = ref.current
    if (!node || !arriving || leaving) return
    if (reducedMotion() || typeof node.animate !== 'function') {
      onArrived(id)
      return
    }
    const height = node.offsetHeight
    node.style.overflow = 'hidden'
    const enter = node.animate(
      [
        { height: '0px', opacity: 0, transform: 'translateX(-12px)' },
        { height: `${height}px`, opacity: 1, transform: 'translateX(0)' },
      ],
      { duration: ENTER_MS, easing: EASE_IN_OUT },
    )
    enter.onfinish = () => {
      node.style.overflow = ''
      onArrived(id)
    }
    return () => {
      enter.cancel()
      node.style.overflow = ''
    }
    // Mount only: see above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Leaving: slide, fade, fold - then out of the list.
  useLayoutEffect(() => {
    const node = ref.current
    if (!leaving || !node) return
    if (reducedMotion() || typeof node.animate !== 'function') {
      onLeft(id)
      return
    }
    const height = node.offsetHeight
    node.style.overflow = 'hidden'
    node.style.pointerEvents = 'none'
    const leave = node.animate(
      [
        { transform: 'translateX(0)', opacity: 1, height: `${height}px`, offset: 0 },
        { transform: 'translateX(55%)', opacity: 0, height: `${height}px`, offset: 0.6 },
        { transform: 'translateX(55%)', opacity: 0, height: '0px', borderBottomWidth: '0px', offset: 1 },
      ],
      // fill: forwards keeps it folded until React removes the node.
      { duration: LEAVE_MS, easing: EASE_IN_OUT, fill: 'forwards' },
    )
    let finished = false
    leave.onfinish = () => {
      finished = true
      onLeft(id)
    }
    return () => {
      leave.cancel()
      // Unmounted mid-way - scrolled out of the drawn rows, or the panel
      // closed: the read is done, so the row goes now rather than linger.
      if (!finished) onLeft(id)
    }
  }, [leaving, id, onLeft])

  return (
    <li
      data-row-key={String(id)}
      ref={(node) => {
        ref.current = node
        return measure(node)
      }}
    >
      {children}
    </li>
  )
}

/** The first-load placeholder: the shape of a few rows, the panel's own size. */
function NotificationSkeleton() {
  return (
    <ul className="divide-y divide-border" aria-label="Loading notifications" aria-busy="true">
      {[0, 1, 2, 3].map((index) => (
        <li key={index} className="flex items-start gap-3 px-4 py-3">
          <Skeleton className="mt-1.5 size-2 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="h-2.5 w-1/4" />
          </div>
        </li>
      ))}
    </ul>
  )
}

/**
 * One notification. Unread: bold, with a dot, and a click marks it read.
 * Read: muted, and nothing to click. While its read is being saved it shows
 * a spinner; once saved it is leaving and can no longer be clicked.
 */
function NotificationRow({ item, pending, leaving, onClick }) {
  const unread = !item.isRead

  return (
    <button
      type="button"
      disabled={!unread || pending || leaving}
      onClick={() => onClick(item)}
      title={!unread ? undefined : item.approval ? 'Open Approvals' : 'Mark as read'}
      className={cn(
        'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors',
        unread ? 'cursor-pointer hover:bg-brand-soft' : 'cursor-default opacity-60',
        pending && 'cursor-wait',
      )}
    >
      {/* The unread dot - or the spinner while it is being marked read. */}
      <span className="mt-1.5 flex size-2 shrink-0 items-center justify-center">
        {pending ? (
          <Spinner size="xs" />
        ) : unread ? (
          <span className="size-2 rounded-full bg-brand" aria-label="Unread" />
        ) : null}
      </span>

      <span className="min-w-0 flex-1 space-y-0.5">
        <span className={cn('block text-sm wrap-break-word text-primary', unread && 'font-semibold')}>
          {item.title || 'Notification'}
        </span>
        {item.description ? (
          <span className="block text-xs wrap-break-word text-foreground">{item.description}</span>
        ) : null}
        {item.createdAt ? (
          <span className="block text-[11px] text-muted-foreground">{item.createdAt}</span>
        ) : null}
      </span>
    </button>
  )
}
