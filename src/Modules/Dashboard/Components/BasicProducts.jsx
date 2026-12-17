/**
 * The Product section for a user WITHOUT Inventory Management: the Product
 * CSV Upload card and the Product Form on the left, the Product List on the
 * right - the same arrangement as Ledger Details, built from the same pieces.
 *
 * For an Accounting Professional whose company lacks Inventory Management
 * this is their Simple Inventory, the same page less the Vendor field (and
 * the request for the vendors behind it) - see offersVendors.
 *
 * WHICH PRODUCT IS IN THE FORM
 * The one whose Edit was clicked - that row is tinted in the table - and
 * otherwise none: an empty form, ready to add one.
 *
 * (With Inventory Management the Product section is the SKU-based form
 * instead - Products.jsx. InventoryDetails decides which, through
 * useInventoryAccess; this page never asks.)
 *
 * ------------------------------------------------------------------
 * WHAT REACHES THE NETWORK
 * ------------------------------------------------------------------
 *   opening the section / company change   the list   POST inventory/product/ { company_name }
 *                                           the product groups   POST { company_name }
 *                                           the units            POST { company_name }
 *                                           the vendors (Intelligere only,
 *                                           and not without vendors)
 *   Refresh / Retry                         the list
 *   Save in the form                        see BasicProductForm - HTTP for
 *                                           Intelligere, the WebSocket for
 *                                           Tally - then the list again
 *   Sync Now (Tally only)                   the WebSocket, then the list and
 *                                           the groups again
 *
 * After every change the list is read again from the backend rather than
 * patched by hand, so the table always shows what is really saved.
 *
 * THE LIST ITSELF is ProductTable - the one product table both Product
 * pages draw: one row per product, with search and filters. Its arrow
 * and eye belong to Inventory Management, which nobody on this page has,
 * so a row here has one action - this page's own: Edit, which loads a
 * product into the form.
 *
 * ------------------------------------------------------------------
 * SYNC NOW (Tally users)
 * ------------------------------------------------------------------
 * Asks Tally, over the app's shared WebSocket, to send this company's
 * products again: { payload: { module_name: "tally_product_fetch",
 * company_name, source } }. The same job as Ledger Details' Sync Now and
 * done the same way: the loader stays on from the click until the
 * `tally_product_fetch` reply with action_status "stop_loader", and the list
 * is then read again.
 *
 * ------------------------------------------------------------------
 * WHICH ERP
 * ------------------------------------------------------------------
 * From the profile in the store, the app's one answer to it. It decides the
 * form's fields (BASIC_PRODUCT_FIELDS), how a product is saved, and whether
 * there is a Sync Now - nothing about who may be here, nor what the list
 * shows.
 *
 * THERE IS NO DELETE: how a simple product is removed has not been
 * confirmed (see the note in productService), so a row has Edit only.
 *
 * THE CSV CARD imports many products at once - POST
 * inventory/product_csv_import/, then for Tally the parsed rows on over the
 * WebSocket - and reloads the list (and the groups, which a file can add
 * to) when it has finished. See ProductCsvUpload.
 *
 * The list itself comes through Hooks/useProducts - the same call, and the
 * same hook, the full SKU product page uses.
 */

import { useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import { AlertCircle, CloudDownload, Package } from 'lucide-react'

import { CsvDownloadButton } from '@/Components/Common/CsvDownloadButton'
import { InlineAlert, ListSkeleton, RetryButton, StateMessage } from '@/Components/Common/DataList'
import { Loader } from '@/Components/Common/Loader'
import { Panel } from '@/Components/Common/Panel'
import { Button } from '@/Components/ui/button'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import useProductGroups from '@/Hooks/useProductGroups'
import useProducts from '@/Hooks/useProducts'
import useProductUnits from '@/Hooks/useProductUnits'
import useSectionAccess from '@/Hooks/useSectionAccess'
import useVendorOptions from '@/Hooks/useVendorOptions'
import { useWebSocket } from '@/Hooks/useWebSocket'
import { toast } from '@/Library/toast'
import { ACCESS_SECTIONS } from '@/Services/Auth/accessService'
import { CSV_SOURCES } from '@/Services/Global/csvService'
import {
  BASIC_PRODUCT_ERP,
  TALLY_PRODUCT_FETCH_MODULE,
  buildFetchProductsMessage,
  toBasicProduct,
} from '@/Services/Product/productService'
import { selectCompanyStatus } from '@/Store/Slices/companySlice'
import { hasInventoryManagement, offersVendors } from '@/Services/Inventory/inventoryService'
import {
  selectIsProfessionalAccount,
  selectIsMsmeAccount,
  selectIsTallyErp,
} from '@/Store/Slices/profileSlice'
import BasicProductForm from './BasicProductForm'
import ProductCsvUpload from './ProductCsvUpload'
import ProductTable from './ProductTable'

import { useTallyWrite } from '@/Hooks/useModuleAccess'
/**
 * Safety net for Sync Now: the longest the loader waits for Tally's
 * stop_loader. A large company can take a while, so this is generous - it
 * only stops the page spinning for ever if the reply never comes.
 */
const SYNC_TIMEOUT_MS = 5 * 60 * 1000

export default function BasicProducts() {
  const { activeCompany, activeCompanyId: companyId, activeCompanyName: companyName } = useActiveCompany()
  const companyStatus = useSelector(selectCompanyStatus)
  const professional = useSelector(selectIsProfessionalAccount)

  // Tally, or - for everyone else - Intelligere. See "Which ERP" at the top.
  const isTally = useSelector(selectIsTallyErp)
  // Saving a product, or a file of them, is a write: to Tally only with Send to
  // Tally (useTallyWrite). The list and Fetch from Tally keep the ERP.
  const writesToTally = useTallyWrite().toTally
  const erp = writesToTally ? BASIC_PRODUCT_ERP.TALLY : BASIC_PRODUCT_ERP.INTELLIGERE

  /* ---------------- The list ----------------
     The one product list every user has (useProducts - POST inventory/product/
     with the company's name), read again for each company. The hook keeps
     the rows on screen while a reload is on its way and announces a failed
     request itself.

     `reload` is one controlled reload - Refresh, Retry, and after every
     save or sync. */
  const current = useProducts()
  const { reload } = current
  const loading = current.status === 'loading'

  // How many products the company has - the list itself is drawn, and
  // read, by ProductTable (see renderList).
  const rows = current.rows

  /* ---------------- The form ----------------
     `editing` is the row open in the form, or null while adding. `saves`
     counts the saves: with the row's key it makes the form's `key`, so the
     form starts afresh when another row is chosen AND after every save -
     an add leaves an empty form behind it, ready for the next product. */
  const [editing, setEditing] = useState(null)
  const [saves, setSaves] = useState(0)

  // The row is kept with the company it was picked under: when the header
  // moves to another company, its form must not open on the last one's product.
  const editingProduct = editing?.company === companyName ? editing.product : null

  /** A save finished: back to an empty form, and the list read again. */
  const handleSaved = () => {
    setEditing(null)
    setSaves((count) => count + 1)
    reload()
  }

  /* What the form's dropdowns offer. The groups and the units are this
     company's, read again when the company changes; the vendors are the
     same the Vendor tab lists, asked for only where the form has a Vendor
     field. */
  const groups = useProductGroups()
  const units = useProductUnits()
  // No vendors at all for an Accounting Professional without Inventory
  // Management (Simple Inventory - see offersVendors): no field, no request.
  const withVendors = offersVendors(professional, activeCompany)

  // An MSME's account on Tally - the MSME or one of its sub users, never an Accounting Professional's -
  // whose company has no Inventory Management: the form has a Vendor field whichever way it saves
  // (to Tally too), with Add Vendor (the Vendor tab's own dialog) - for a sub user only with Create on
  // Product Details - and the list opens a product's row onto its vendors.
  const msmeAccount = useSelector(selectIsMsmeAccount)
  const productAccess = useSectionAccess(ACCESS_SECTIONS.PRODUCT)
  const vendorUser = isTally && msmeAccount && withVendors && !hasInventoryManagement(activeCompany)
  const canAddVendor = vendorUser && productAccess.create

  // The form's Vendor field needs them; the list's vendor rows read their details too.
  const vendors = useVendorOptions((!writesToTally && withVendors) || vendorUser)

  /* ---------------- Sync Now (Tally) ---------------- */

  // True from the click until Tally says it has finished.
  const [syncing, setSyncing] = useState(false)
  // Where the sync is: 'idle' | 'sending' | 'waiting' (for stop_loader). A
  // ref, because the socket callback that reads it was registered on mount.
  const syncPhaseRef = useRef('idle')
  const syncTimerRef = useRef(null)

  /** Loader off, and ready for the next Sync Now. */
  const endSync = () => {
    syncPhaseRef.current = 'idle'
    clearTimeout(syncTimerRef.current)
    syncTimerRef.current = null
    setSyncing(false)
  }

  /** The sync failed before stop_loader: stop, say so, reload nothing. */
  const failSync = (message, error) => {
    console.error('[Product Sync] WebSocket error:', error ?? message)
    endSync()
    toast.error(message)
  }

  /**
   * The app's shared WebSocket - no new connection. `module` means only
   * tally_product_fetch replies reach this handler.
   */
  const { send, status: socketStatus } = useWebSocket({
    module: TALLY_PRODUCT_FETCH_MODULE,
    onMessage: (data) => {
      const reply = data?.res
      if (!reply || reply.return_module_name !== TALLY_PRODUCT_FETCH_MODULE) return

      // Not a sync this page started (or already finished): ignore it.
      const phase = syncPhaseRef.current
      if (phase !== 'waiting' && phase !== 'sending') return

      // Several replies can arrive; only stop_loader ends the Tally part.
      if (reply.action_status !== 'stop_loader') return

      if (reply.msg) {
        if (reply.status === 'error') toast.error(reply.msg)
        else if (reply.status === 'success') toast.success(reply.msg)
        else toast.info(reply.msg)
      }

      // The list is read again either way: a sync that failed part of the
      // way through still leaves what is on screen out of date. A sync that
      // worked can have brought Tally's stock groups over as well, so the
      // Group dropdown is refilled too.
      endSync()
      reload()
      if (reply.status !== 'error') groups.reload()
    },
  })

  // The connection dropped while Tally was working: its reply is lost, so
  // stop rather than spin until the safety timeout.
  useEffect(() => {
    if (socketStatus === 'closed' && syncPhaseRef.current === 'waiting') {
      failSync('The live server connection was lost during the product sync. Please try again.')
    }
    // failSync is a plain function recreated each render; only the status
    // should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socketStatus])

  // Nothing of the sync may outlive the page.
  useEffect(
    () => () => {
      syncPhaseRef.current = 'idle'
      clearTimeout(syncTimerRef.current)
    },
    [],
  )

  /** Sync Now. A click while a sync is running is ignored. */
  const handleSync = async () => {
    if (!isTally || syncPhaseRef.current !== 'idle') return

    const name = companyName?.trim()
    if (!name) {
      toast.error('Please select an active company before syncing Product data.')
      return
    }

    syncPhaseRef.current = 'sending'
    setSyncing(true)

    const delivered = await send(buildFetchProductsMessage(name))

    // The reply may already have arrived, or the page gone away.
    if (syncPhaseRef.current !== 'sending') return

    if (!delivered) {
      failSync('Could not reach the live server. Please try again.')
      return
    }

    syncPhaseRef.current = 'waiting'
    syncTimerRef.current = setTimeout(() => {
      if (syncPhaseRef.current === 'waiting') {
        failSync('Tally did not finish the product sync in time. Please try again.')
      }
    }, SYNC_TIMEOUT_MS)
  }

  /* ---------------- What fills the list card ---------------- */
  const renderList = () => {
    // Sync Now first: the whole list area is the loader until Tally has
    // finished - never "No products found" in between.
    if (syncing) {
      return (
        <Loader
          variant="page"
          label={`Syncing products from Tally for ${companyName}...`}
          description="The product list will appear as soon as the sync finishes."
        />
      )
    }

    if (!companyName) {
      if (companyStatus === 'idle' || companyStatus === 'loading') return <ListSkeleton />

      return (
        <StateMessage icon={Package} title="No company selected">
          Choose a company in the header to see its products.
        </StateMessage>
      )
    }

    if (loading && rows.length === 0) return <ListSkeleton />

    // Nothing tries again on its own; Retry is the only way.
    if (current.status === 'failed' && rows.length === 0) {
      return (
        <StateMessage
          icon={AlertCircle}
          tone="error"
          title="Could not load products"
          action={<RetryButton onClick={reload} />}
        >
          {current.error}
        </StateMessage>
      )
    }

    // An empty list is an answer, not a failure.
    if (rows.length === 0) {
      return (
        <StateMessage icon={Package} title="No products found">
          {isTally
            ? 'Use the Product Form to add one, or Sync Now to bring this company’s products over from Tally.'
            : 'There are no products for this company. Use the Product Form to add one.'}
        </StateMessage>
      )
    }

    // The one product table every user has - search and filters. Edit is
    // this page's own: it loads the product into the form on the left (see
    // toBasicProduct for how), and waits while a sync is replacing the
    // list. There is no Delete beside it - see the note at the top.
    return (
      <ProductTable
        rows={rows}
        selectedKey={editingProduct?.key}
        onEdit={(product) => setEditing({ product: toBasicProduct(product), company: companyName })}
        editDisabled={syncing}
        // A row opens onto ITS OWN vendors (the product's `vendor` list), each filled in from the
        // company's vendor list - see vendorUser.
        withVendorRows={vendorUser}
        vendorRows={vendors.rows}
        // The export the Ledger list has, for products: the backend builds
        // the file for the company the header is on, by name.
        actions={
          <CsvDownloadButton
            label="Download Product CSV"
            payload={{ source: CSV_SOURCES.PRODUCT, company_name: companyName }}
            disabled={!companyName}
          />
        }
      />
    )
  }

  return (
    // The form keeps roughly a third; the table takes the rest. They stack
    // on anything narrower than `lg`, form first - as on Ledger Details.
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <div className="w-full shrink-0 space-y-4 lg:w-[32%]">
        <ProductCsvUpload
          companyId={companyId}
          companyName={companyName}
          isTally={writesToTally}
          onImported={() => {
            reload()
            groups.reload()
          }}
        />

        {/* `key` is what fills the form in when a different row is chosen
            for editing, and empties it after a save: React remounts it, so
            its initialiser runs again. No effect, and no request. */}
        <BasicProductForm
          key={`${erp}#${companyName}#${editingProduct?.key ?? 'new'}#${saves}`}
          erp={erp}
          product={editingProduct}
          companyName={companyName}
          groups={groups}
          units={units}
          vendors={vendors}
          withVendors={withVendors}
          tallyVendors={vendorUser}
          canAddVendor={canAddVendor}
          onSaved={handleSaved}
          onCancel={() => setEditing(null)}
        />
      </div>

      {/* `min-w-0` lets the wide table scroll inside this column instead of
          stretching the whole page. */}
      <div className="min-w-0 flex-1">
        <Panel
          title="Product List"
          meta={companyName && rows.length > 0 ? `(Total Count: ${rows.length})` : undefined}
          actions={
            <div className="flex items-center gap-2">
              {/* Fetches from Tally, so only Tally users get it. */}
              {isTally ? (
                <Button
                  type="button"
                  size="sm"
                  icon={CloudDownload}
                  loading={syncing}
                  disabled={!companyName}
                  onClick={handleSync}
                >
                  {syncing ? 'Syncing...' : 'Sync Now'}
                </Button>
              ) : null}
            </div>
          }
        >
          {/* A failed refresh with rows still on screen: they stay, and this
              says why they have not changed. */}
          {!syncing && current.status === 'failed' && rows.length > 0 ? (
            <InlineAlert action={<RetryButton onClick={reload} />}>{current.error}</InlineAlert>
          ) : null}

          {renderList()}
        </Panel>
      </div>
    </div>
  )
}
