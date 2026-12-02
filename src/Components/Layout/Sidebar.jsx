import { NavLink } from 'react-router-dom'

import { CREATE_SUB_USER_LINK, NAV_SECTIONS, PAYMENT_LINK } from '@/Constants/navigation'
import useModuleVisibility from '@/Hooks/useModuleVisibility'
import { cn } from '@/Library/utils'
import useModuleAccess from '@/Hooks/useModuleAccess'
import { NO_VIEW_MESSAGE } from '@/Services/Auth/accessService'

import { useSelector } from 'react-redux'
import { selectIsSubUser } from '@/Store/Slices/profileSlice'
/**
 * The menu down the left hand side of every signed-in page.
 *
 * It draws the sections in Constants/navigation.js, in order:
 *
 *   Dashboard
 *   PRODUCT MODULES          <- one row per PRODUCT_MODULES entry
 *     Bank Statement
 *     GST Compare ...
 *   ACCOUNT
 *     Payment
 *     Create Sub User
 *   ...planned rows
 *
 * Nothing here names a section or an item, so adding either is a change to
 * that file only. Items marked `ready: false` are shown greyed out and cannot
 * be clicked, because those pages do not exist yet; items marked `comingSoon`
 * are real links to a placeholder page and carry a small badge.
 *
 * `open` is owned by AppLayout and toggled by the button in the header:
 *   - wide screens: open = full width with labels, closed = a narrow
 *     icon-only rail (the menu never disappears completely)
 *   - small screens: open = slides over the page, closed = off screen
 */
export default function Sidebar({ open, onClose }) {
  // A product module the user's type is denied has no row (useModuleVisibility);
  // the other rows' keys are never module keys, so they are never hidden.
  const { isHidden } = useModuleVisibility()
  // A sub user has no Payment and no Create Sub User - not even greyed out.
  const subUser = useSelector(selectIsSubUser)

  return (
    <>
      {/* ---------- Dimmed backdrop, small screens only ----------
          Tapping it closes the drawer. Hidden once there is room for the
          sidebar to sit beside the content (lg and up). */}
      {open ? (
        <button
          type="button"
          aria-label="Close menu"
          onClick={onClose}
          className="fixed inset-0 z-20 bg-foreground/40 lg:hidden dark:bg-black/60"
        />
      ) : null}
      <aside
        className={cn(
          'z-30 flex shrink-0 flex-col text-primary shadow-lg transition-all duration-200',
          // --- small screens: slide off-canvas drawer ---
          'fixed inset-y-0 left-0 w-64',
          !open && '-translate-x-full',
          // --- large screens: collapse width to 0 when closed ---
          'lg:static lg:translate-x-0',
          open ? 'lg:w-60' : 'lg:w-0',
          // --- completely hide content & prevent leaks when closed ---
          !open && 'overflow-hidden pointer-events-none invisible lg:visible',
          !open && 'lg:overflow-hidden'
        )}
        aria-hidden={!open}
      >
        <nav className={`flex flex-1 flex-col gap-1 p-2 ${open ? "overflow-y-auto" : "overflow-hidden"}`}>
          {NAV_SECTIONS.map((section, index) => (
            <div
              key={section.key}
              role="group"
              aria-label={section.title}
              // Every section after the first is set off by a thin rule.
              className={cn('flex flex-col gap-1', index > 0 && 'mt-1 border-t border-border pt-2')}
            >
              {section.title ? (
                <p
                  className={cn(
                    'px-3 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase',
                    !open && 'lg:hidden',
                  )}
                >
                  {!(subUser && SUB_USER_HIDDEN_LINKS.includes('create-sub-user') && section.title !== 'Account') ? null : section.title}
                </p>
              ) : null}

              {/* A nested section hangs its rows off a guide line under the
                  title, so they read as children of it. */}
              <div
                className={cn(
                  'flex flex-col gap-1',
                  section.nested && open && 'border-l border-border',
                )}
              >
                {section.items
                  .filter((item) => !isHidden(item.key) && !(subUser && SUB_USER_HIDDEN_LINKS.includes(item.key)))
                  .map((item) => (
                    <SidebarItem key={item.key} item={item} open={open} onClose={onClose} />
                  ))}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  )
}

/** The rows a sub user never sees. */
const SUB_USER_HIDDEN_LINKS = [PAYMENT_LINK.key, CREATE_SUB_USER_LINK.key]

/**
 * One row of the menu: a link, or a dead row - for a page not built yet, or
 * a product module a sub user may not open in this company (useModuleAccess).
 */
function SidebarItem({ item: { label, icon: Icon, path, ready, comingSoon, moduleKey }, open, onClose }) {
  const access = useModuleAccess(moduleKey)
  // Not known yet counts as not allowed, so a link never works for a moment.
  const blocked = access && !(access.known && access.view)
  const blockedTitle = !access?.known
    ? label
    : access.available
      ? NO_VIEW_MESSAGE
      : `${label} is not active for this company`

  // Pages that do not exist yet: a dead row, not a link.
  if (!ready || blocked) {
    return (
      <span
        title={blocked ? blockedTitle : `${label} (coming soon)`}
        aria-disabled="true"
        className={cn(
          'flex h-10 cursor-not-allowed items-center gap-3 rounded-md px-3 opacity-50',
          !open && 'lg:justify-center lg:px-0 ',
        )}
      >
        <Icon className="size-5 shrink-0" />
        <span className={cn('truncate text-sm', !open && 'lg:hidden')}>
          {label}
        </span>
      </span>
    )
  }

  return (
    <NavLink
      to={path}
      // Closes the drawer after a tap on small screens. On large
      // screens the sidebar stays as it was.
      onClick={onClose}
      title={comingSoon ? `${label} (coming soon)` : label}
      // NavLink hands its render function an `isActive` flag that
      // is true when the current URL matches `to`. That is how the
      // page you are on gets highlighted - no manual comparing.
      // It also matches the pages BELOW `to`, which is what keeps
      // Dashboard lit on /dashboard/company-details, and will keep a
      // module lit on its own sub-pages once it has them.
      className={({ isActive }) =>
        cn(
          'flex h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors',
          'hover:bg-brand-foreground/15',
          isActive && 'bg-brand-foreground/20 font-semibold',
          !open && 'lg:justify-center lg:px-0',
        )
      }
    >
      <Icon className="size-5 shrink-0" />

      <span className={cn('min-w-0 flex-1 truncate', !open && 'lg:hidden')}>{label}</span>
      {comingSoon ? (
        // Same colours as the Coming Soon badge on the Modules & Features cards.
        <span
          className={cn(
            'shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
            !open && 'lg:hidden',
          )}
        >
          Soon
        </span>
      ) : null}
    </NavLink>
  )
}
