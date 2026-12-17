/**
 * Inventory Details: the sections across the top, the open section's tabs
 * under them, and the open page underneath.
 *
 *   Product | Inventory Master | Compare Quotation   <- sections
 *   Master Details  Warehouse  Vendor  Customised Fields   <- its tabs
 *   ...the page...
 *
 * Both rows are drawn from INVENTORY_SECTIONS in Constants/inventory, so a
 * new section or tab appears the moment it is added to that list. One whose
 * `ready` is false, or which has no page below, shows the shared Coming Soon
 * placeholder - so adding one never needs a change here until the day it is
 * built.
 *
 * ------------------------------------------------------------------
 * TWO USERS, TWO SETS OF PAGES
 * ------------------------------------------------------------------
 * Whether the user has Inventory Management (useInventoryAccess - who they
 * are, and their company's plan) decides what is here at all:
 *
 *   with it      everything above. Product has its tabs - Inventory (the
 *                full, SKU-based products: see InventoryOverview), Inventory
 *                Adjustments (InventoryAdjustments) and Transfer Note
 *                (TransferNotes) - and Compare Quotation is there (CompareQuotation).
 *   without      Product | Vendor. Product is the simple product list, with
 *                none of Product's tabs (all Inventory Management's), and
 *                the tabs that are part of Inventory Management (Master
 *                Details, Warehouse, Customised Fields) are not offered -
 *                nor reachable by typing their address, and neither is
 *                Compare Quotation. Vendor, the one tab
 *                left, is shown as a section under its own name rather than
 *                as a lone tab under "Inventory Master".
 *
 * Until that is known NOTHING is drawn but a placeholder: nobody is shown
 * screens that are then taken away.
 *
 * AN ACCOUNTING PROFESSIONAL whose active company's plan lacks Inventory
 * Management (hasInventoryManagement) has SIMPLE INVENTORY: Product is the
 * simple product form and list (BasicProducts), exactly as for anyone else
 * without it - but there is no Vendor, neither the tab (not shown, not
 * reachable by address: `professionalNeedsInventory` in Constants/inventory)
 * nor the form's Vendor field (see offersVendors in inventoryService).
 * Read again when the header moves to another company.
 *
 * A sub user who may not VIEW Product Details in this company
 * (useSectionAccess) still sees the Product section, disabled: it cannot be
 * opened, by click, keyboard or address, and says why on hover and focus.
 * With View, what they may do inside it is up to the pages there.
 *
 * ------------------------------------------------------------------
 * WHERE THE USER IS, IS IN THE ADDRESS
 * ------------------------------------------------------------------
 * ?section=product, ?tab=warehouse - the way the Payment page keeps its own
 * tab - so a reload or a shared link lands on the same page. The default of
 * each is left out of the address: a plain /dashboard/inventory-details is
 * Inventory Master on Master Details (the product list, without Inventory
 * Management), and ?tab=warehouse alone still opens the Warehouse tab, as it
 * did before there were sections.
 *
 * ------------------------------------------------------------------
 * A PAGE ONCE OPENED STAYS AS IT WAS LEFT
 * ------------------------------------------------------------------
 * Going from Warehouse to Master Details and back does not empty the
 * Warehouse search, filters or page, nor ask for its list again: a page that
 * has been opened is hidden rather than removed while another is showing.
 * Nothing is loaded before it is first opened, and nothing is kept anywhere
 * but in the pages themselves.
 */

import { PackageX } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSelector } from 'react-redux'
import { useSearchParams } from 'react-router-dom'

import ComingSoon from '@/Components/Common/ComingSoon'
import { ListSkeleton, StateMessage } from '@/Components/Common/DataList'
import { Card, CardContent } from '@/Components/ui/card'
import { Tooltip } from '@/Components/ui/tooltip'
import {
  FORECASTING_UNAVAILABLE_MESSAGE,
  INVENTORY_DEFAULT_SECTION,
  INVENTORY_DEFAULT_SECTION_WITHOUT_INVENTORY,
  INVENTORY_NOTHING_TO_OPEN,
  INVENTORY_SECTIONS,
} from '@/Constants/inventory'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import useInventoryAccess from '@/Hooks/useInventoryAccess'
import useSectionAccess from '@/Hooks/useSectionAccess'
import { cn } from '@/Library/utils'
import { ACCESS_SECTIONS, NO_VIEW_MESSAGE, listsModule } from '@/Services/Auth/accessService'
import { offersVendors } from '@/Services/Inventory/inventoryService'
import { selectActiveCompany, selectCompanyStatus } from '@/Store/Slices/companySlice'
import { selectIsProfessionalAccount, selectProfile, selectProfileStatus } from '@/Store/Slices/profileSlice'
import AIForecasting from './AIForecasting'
import BasicProducts from './BasicProducts'
import CompareQuotation from './CompareQuotation'
import CustomFields from './CustomFields'
import InventoryAdjustments from './InventoryAdjustments'
import InventoryOverview from './InventoryOverview'
import MasterDetails from './MasterDetails'
import OpeningStock from './OpeningStock'
import TransferNotes from './TransferNotes'
import Vendors from './Vendors'
import Warehouses from './Warehouses'

/**
 * The real page of each section or tab that has one. A tab is named by its
 * section and its own key, a section without tabs by its key alone.
 *
 * Two maps, because `product` is a different page for each kind of user -
 * and the pages a user has no access to are simply not in theirs.
 *
 * TO BUILD ONE: import its component above, add one line here, and set its
 * `ready` to true in Constants/inventory.
 */
const PAGES_WITH_INVENTORY = {
  'product/inventory': InventoryOverview,
  'product/inventory-adjustments': InventoryAdjustments,
  'product/transfer-note': TransferNotes,
  'inventory-master/master-details': MasterDetails,
  'inventory-master/warehouse': Warehouses,
  'inventory-master/vendor': Vendors,
  'inventory-master/customised-fields': CustomFields,
  'inventory-master/opening-stock': OpeningStock,
  'compare-quotation': CompareQuotation,
  'ai-forecasting': AIForecasting,
}

const PAGES_WITHOUT_INVENTORY = {
  product: BasicProducts,
  'inventory-master/vendor': Vendors,
  'ai-forecasting': AIForecasting,
}

/** The one a list opens on: its first ready entry, else simply its first. */
const firstReady = (entries) => entries.find((entry) => entry.ready) ?? entries[0]

/** The id of a page in the maps above - see the note there. */
const pageId = (section, tab) => (tab ? `${section.key}/${tab.key}` : section.key)

/** The section that is Product Details - see useSectionAccess. */
const PRODUCT_SECTION = 'product'

/**
 * The sections a user is offered. Without Inventory Management the tabs
 * that are part of it are taken out. A section left with no tabs at all
 * goes with them - unless it is a page of its own for this user (Product:
 * the simple product list), which then simply has no tabs. A section that is
 * itself part of it (Compare Quotation) goes too. Without View on Product
 * Details (`canViewProduct`), Product is still listed, `disabled` - and so
 * is a section whose `requiresModule` the company's `active_modules` lacks
 * (AI Forecasting), each with the reason it says on hover.
 * `withoutVendors` (an Accounting Professional without Inventory
 * Management - see offersVendors) takes out whatever is marked
 * `professionalNeedsInventory`.
 */
const sectionsFor = (full, pages, canViewProduct, activeModules, withoutVendors) =>
  INVENTORY_SECTIONS.map((section) => {
    if (withoutVendors && section.professionalNeedsInventory) return null
    const entry =
      section.key === PRODUCT_SECTION && !canViewProduct
        ? { ...section, disabled: true, disabledReason: NO_VIEW_MESSAGE }
        : section.requiresModule && !listsModule(activeModules, [section.requiresModule])
          ? { ...section, disabled: true, disabledReason: FORECASTING_UNAVAILABLE_MESSAGE }
          : section
    if (full) return entry
    if (entry.requiresInventory) return null
    if (!entry.tabs) return entry

    const tabs = entry.tabs.filter((tab) => !tab.requiresInventory && !(withoutVendors && tab.professionalNeedsInventory))
    if (tabs.length > 0) return { ...entry, tabs }
    return pages[entry.key] ? { ...entry, tabs: undefined } : null
  }).filter(Boolean)

export default function InventoryDetails() {
  const access = useInventoryAccess()
  const product = useSectionAccess(ACCESS_SECTIONS.PRODUCT)
  const professional = useSelector(selectIsProfessionalAccount)
  const company = useSelector(selectActiveCompany)
  const companyStatus = useSelector(selectCompanyStatus)
  const profile = useSelector(selectProfile)
  const profileStatus = useSelector(selectProfileStatus)

  // Whose account it is (a sub user's too - its owner's type) comes with the
  // profile, so the Vendor tab waits for it: never shown, then taken away.
  const profileSettled = Boolean(profile) || profileStatus === 'failed'

  // An Accounting Professional's Vendor tab hangs on the company's plan, so
  // for one the companies have to be in first.
  const companiesSettled = companyStatus === 'succeeded' || companyStatus === 'failed'
  const professionalKnown = profileSettled && (!professional || companiesSettled)
  const withoutVendors = !offersVendors(professional, company)

  // Not known yet: a placeholder, never one user's screens for a moment.
  if (!access.known || !product.known || !professionalKnown) {
    return (
      <Card className="border-border/70">
        <CardContent className="px-4">
          <ListSkeleton />
        </CardContent>
      </Card>
    )
  }

  // `key`: a different kind of user (the header moved to a company on
  // another plan, or one with other permissions) starts again, so no page
  // of the other set is left mounted.
  return (
    <InventoryNavigation
      key={`${access.full ? 'with-inventory' : 'without-inventory'}#${product.view ? 'product' : 'no-product'}#${withoutVendors ? 'no-vendors' : 'vendors'}`}
      full={access.full}
      canViewProduct={product.view}
      withoutVendors={withoutVendors}
    />
  )
}

function InventoryNavigation({ full, canViewProduct, withoutVendors }) {
  const [params, setParams] = useSearchParams()
  // Read again whenever the header moves to another company.
  const { activeCompany } = useActiveCompany()
  const activeModules = activeCompany?.active_modules

  const pages = full ? PAGES_WITH_INVENTORY : PAGES_WITHOUT_INVENTORY
  const sections = useMemo(
    () => sectionsFor(full, pages, canViewProduct, activeModules, withoutVendors),
    [full, pages, canViewProduct, activeModules, withoutVendors],
  )
  // What can be opened - a disabled section is shown, never open.
  const openable = sections.filter((entry) => !entry.disabled)
  
  // The landing section is named, not worked out - see INVENTORY_DEFAULT_SECTION.
  const defaultKey = full ? INVENTORY_DEFAULT_SECTION : INVENTORY_DEFAULT_SECTION_WITHOUT_INVENTORY
  const defaultSection = openable.find((entry) => entry.key === defaultKey) ?? firstReady(openable)

  // An unknown or missing value falls back to the default, so a stale or
  // mistyped link - or one to a tab this user is not offered, or a section
  // they cannot open - still opens a real page.
  // None at all only when Product cannot be viewed (a sub user), there is no
  // Vendor tab and AI Forecasting is not on the plan: then `section` is null
  // and the page says so.
  const section = openable.find((entry) => entry.key === params.get('section')) ?? defaultSection ?? null
  const tabs = section?.tabs ?? []
  const defaultTab = tabs.length > 0 ? firstReady(tabs) : null
  const tab = tabs.find((entry) => entry.key === params.get('tab')) ?? defaultTab

  // What is open: the tab when the section has tabs, else the section itself.
  const open = tab ?? section
  const openId = section ? pageId(section, tab) : null
  const openIsBuilt = Boolean(open?.ready && pages[openId])

  /* The pages opened so far - these stay mounted (see the note at the top).
     Added to while rendering rather than in the click handlers, so a page
     reached by a link or the Back button is remembered just the same. */
  const [opened, setOpened] = useState(openId ? [openId] : [])
  if (openId && !opened.includes(openId)) setOpened([...opened, openId])

  /** A section was clicked: it opens on its own default tab. */
  const chooseSection = (key) => {
    const next = new URLSearchParams(params)
    if (key === defaultSection?.key) next.delete('section')
    else next.set('section', key)
    next.delete('tab')
    setParams(next, { replace: true })
  }

  /** A tab of the open section was clicked. */
  const chooseTab = (key) => {
    const next = new URLSearchParams(params)
    if (key === defaultTab?.key) next.delete('tab')
    else next.set('tab', key)
    setParams(next, { replace: true })
  }

  // A row of one tab is no choice at all, so it is not drawn: its section's
  // button carries the tab's own name instead (see below).
  const showTabs = tabs.length > 1

  // The control that names the open page, for its panel's aria-labelledby.
  const labelledBy = tab && showTabs ? `inventory-tab-${tab.key}` : section ? `inventory-section-${section.key}` : undefined
  return (
    <div className="space-y-3">
      {/* ---------------- Sections ----------------
          Wraps rather than scrolls. A scrolling strip makes the browser treat
          overflow-y as auto as well, and each button's -mb-px (the overlap
          that joins its underline to this border) then shows up as a vertical
          scrollbar at the strip's right end. */}
      <div role="tablist" aria-label="Inventory sections" className="flex flex-wrap  gap-1 border-b border-border">
        {sections.map((entry) => {
          const selected = entry.key === section?.key
          // A section with a single tab IS that tab: "Vendor", not
          // "Inventory Master" with one lonely tab beneath it.
          const { label, icon: Icon } = entry.tabs?.length === 1 ? entry.tabs[0] : entry

          // Shown, dimmed, and inert: no click handler, so neither the mouse
          // nor Enter / Space opens it. Not the `disabled` attribute, which
          // would take it out of the keyboard order and silence its tooltip.
          if (entry.disabled) {
            return (
              <Tooltip key={entry.key} text={entry.disabledReason}>
                <button
                  id={`inventory-section-${entry.key}`}
                  type="button"
                  role="tab"
                  aria-selected={false}
                  aria-disabled="true"
                  className="-mb-px flex cursor-not-allowed items-center gap-2 border-b-2 border-transparent px-4 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground opacity-50 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <Icon className="size-4" />
                  {label}
                </button>
              </Tooltip>
            )
          }

          return (
            <button
              key={entry.key}
              id={`inventory-section-${entry.key}`}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => chooseSection(entry.key)}
              className={cn(
                '-mb-px flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-none',
                'focus-visible:ring-[3px] focus-visible:ring-ring/50',
                selected ? 'border-brand text-brand' : 'border-transparent text-muted-foreground hover:text-brand',
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          )
        })}
      </div>

      {/* ---------------- The open section's tabs ----------------
          Smaller, and filled rather than underlined, so the two rows read as
          two levels and not as one long list. They wrap onto a second line
          on a narrow screen - nothing here can push the page sideways. */}
      {showTabs ? (
        <div role="tablist" aria-label={section.label} className="flex flex-wrap justify-center gap-1">
          {tabs.map(({ key, label, icon: Icon }) => {
            const selected = key === tab?.key
            return (
              <button
                key={key}
                id={`inventory-tab-${key}`}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => chooseTab(key)}
                className={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors outline-none',
                  'focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  selected
                    ? 'bg-brand-soft text-brand dark:bg-brand/15'
                    : 'text-muted-foreground hover:bg-brand-soft hover:text-brand dark:hover:bg-brand/15',
                )}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            )
          })}
        </div>
      ) : null}

      {/* ---------------- The built pages ----------------
          Each one that has been opened, with all but the open one hidden. */}
      {Object.entries(pages).map(([id, Page]) => {
        const showing = openIsBuilt && id === openId
        if (!showing && !opened.includes(id)) return null

        return (
          <div key={id} role="tabpanel" hidden={!showing} aria-labelledby={showing ? labelledBy : undefined}>
            {/* `active`: whether it is the one showing - a page that asks only while seen (AI Forecasting) reads it. */}
            <Page active={showing} />
          </div>
        )
      })}

      {/* ---------------- Nothing this user can open ---------------- */}
      {section ? null : (
        <Card className="animate-in border-border/70 duration-200 fade-in-0">
          <StateMessage icon={PackageX} title={INVENTORY_NOTHING_TO_OPEN.title}>
            {INVENTORY_NOTHING_TO_OPEN.message}
          </StateMessage>
        </Card>
      )}

      {/* ---------------- Not built yet ---------------- */}
      {openIsBuilt || !section ? null : (
        <div role="tabpanel" aria-labelledby={labelledBy}>
          <Card className="border-border/70">
            <ComingSoon icon={open.icon} title={open.label} />
          </Card>
        </div>
      )}
    </div>
  )
}
