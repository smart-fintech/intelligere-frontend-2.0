/**
 * The Product Form card, on the left of the simple Product page - laid out
 * and behaving like the Ledger Form on the Ledger Details page.
 *
 * ------------------------------------------------------------------
 * ONE FORM, TWO MODES
 * ------------------------------------------------------------------
 * There is no separate edit screen. `product` decides which mode this is:
 *
 *   product = null    ADD    clean fields
 *   product = {...}   EDIT   its values (a product of the list, as
 *                            toBasicProduct gives it)
 *
 * The fields start filled in from `product` as the component mounts. The
 * page gives this component a `key` that changes with the row being edited,
 * and after every save, so React remounts it and the initialiser runs again
 * - which is what keeps the form free of "copy the row into state" effects.
 *
 * ------------------------------------------------------------------
 * ONE FORM, TWO ERPs - WHICH SHARE NOTHING BUT THE FRAME
 * ------------------------------------------------------------------
 * `erp` picks the field list (BASIC_PRODUCT_FIELDS in productService), and
 * with it everything else: the form holds its values under THAT ERP's own
 * payload keys, so what is sent is the form with nothing renamed.
 *
 *   Intelligere   saved over HTTP: POST to add, PUT with the product's `id`
 *                 to change. The backend can decline an add because the
 *                 product already exists - that is said as a warning and
 *                 the form keeps what was typed. Has optional Vendors -
 *                 as many as the product is bought from.
 *
 *   Tally         saved over the app's shared WebSocket, exactly as the
 *                 Ledger form saves a ledger: the message is sent, and the
 *                 reply that comes back under the same module name with
 *                 action_status "stop_loader" ends it. An edit carries the
 *                 product's `stockitem_guid`. Tally's product message has
 *                 no place for a vendor, so there is a Vendor field only
 *                 with `tallyVendors` (an MSME's account - see the page),
 *                 and the vendors are saved apart, after Tally has: the
 *                 product's own PUT with nothing but `vendor`
 *                 (updateProductVendors). An edit sends it when the vendors
 *                 changed (and only it, when nothing else did); a new
 *                 product is looked up by its name in the list Tally's save
 *                 has just written to, and given its vendors.
 *
 * ------------------------------------------------------------------
 * THE DROPDOWNS
 * ------------------------------------------------------------------
 *   Group      the company's product groups. A new one is added from the
 *              header's Add menu (StockGroupModal) - it reloads this list
 *              when it is done (refreshProductGroups)
 *   Unit       the units the backend lists
 *   HSN        the HSN list, searched by code or description, each code's
 *              description on hover (HsnSelector) - or a code typed in
 *   GST Rate   the GST slabs, and under it what the chosen rate is made of:
 *              CGST + SGST for a sale within the state, IGST for one across
 *              states. Both are shown - which applies belongs to a sale,
 *              not to a product - and it is only a reading aid: what is
 *              sent is the rate itself.
 *
 *   Vendor     the company's vendors (the Vendor tab's list), any number of
 *              them: search, a tick per vendor, each chosen one a chip with
 *              an x (MultiSelectField). None is fine. With `canAddVendor`,
 *              a product saved with no vendor (or a new one) has Add Vendor
 *              under the field: the Vendor tab's own dialog (AddVendorDialog).
 *              Once it has saved, the list is read again and the vendor it
 *              added is offered - verified or not yet - and chosen; nothing
 *              else typed in this form is touched.
 *
 * A product saved with a group, unit, rate or vendor that is no longer in its
 * list still shows what it holds.
 *
 * WHEN THE GROUPS OR THE UNITS CANNOT BE LOADED nothing is said about it:
 * no error line, no toast. The dropdown is simply empty - "No options", and
 * shut - and the rest of the form works as usual; neither field is
 * required, so the product can still be saved. (A new group can still be
 * added with the "+", which then becomes the dropdown's one option.)
 *
 * Props:
 *   erp           BASIC_PRODUCT_ERP.TALLY or .INTELLIGERE
 *   product       the row being edited, or null to add one
 *   companyName   the active company - shown read-only, never typed
 *   groups        useProductGroups()
 *   units         useProductUnits()
 *   vendors       useVendorOptions() - Intelligere only
 *   tallyVendors  the Vendor field on the Tally form too - see above
 *   canAddVendor  Add Vendor under the Vendor field - see "The dropdowns"
 *   withVendors   false = no Vendor field (an Accounting Professional
 *                 without Inventory Management - see offersVendors). Then
 *                 an edit sends the product's vendors back exactly as they
 *                 were saved, and a new product has none. Default true.
 *   onSaved()     after a successful save; the page reloads the list and
 *                 goes back to an empty form
 *   onCancel()    leaves edit mode
 *   defaults      a new product only: fields to start filled in, named as
 *                 toBasicProduct names them ({ name, hsn, gstRate }) - Sales
 *                 Entries' missing stock item suggests its own
 */

import { useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'

import { InlineAlert, RetryButton } from '@/Components/Common/DataList'
import { Field, FormActions, FormGrid, SelectField } from '@/Components/Common/FormFields'
import { HsnSelector } from '@/Components/Common/HsnSelector'
import { MultiSelectField } from '@/Components/Common/MultiSelectField'
import { Panel } from '@/Components/Common/Panel'
import { Button } from '@/Components/ui/button'
import { GST_RATES, gstBreakdown } from '@/Constants/gst'
import { toOptions } from '@/Constants/inventory'
import { NO_VERIFIED_VENDORS } from '@/Hooks/useVendorOptions'
import { getProducts } from '@/Services/Inventory/inventoryProductService'
import { useWebSocket } from '@/Hooks/useWebSocket'
import { toast } from '@/Library/toast'
import {
  BASIC_PRODUCT_CHOICES,
  BASIC_PRODUCT_ERP,
  BASIC_PRODUCT_FIELDS,
  TALLY_PRODUCT_ALTER_MODULE,
  TALLY_PRODUCT_CREATE_MODULE,
  buildIntelligereProductPayload,
  buildTallyProductAlterMessage,
  buildTallyProductCreateMessage,
  createIntelligereProduct,
  isProductAlreadyExists,
  updateIntelligereProduct,
  updateProductVendors,
} from '@/Services/Product/productService'
import { readProducts } from '../productList'
import AddVendorDialog from './AddVendorDialog'

const GST_OPTIONS = toOptions(GST_RATES)

/** A long list gets a search box; a short one does not need it. */
const SEARCHABLE_FROM = 8

/**
 * Safety net for a Tally save: the longest the form waits for Tally's
 * stop_loader. The reply normally ends the wait long before this.
 */
const TALLY_SAVE_TIMEOUT_MS = 2 * 60 * 1000

/** What a number box may hold while it is being typed: "", "12.", ".5" - never a minus. */
const NUMBER_IN_PROGRESS = /^\d*\.?\d*$/

/** A number as people type one, once they have finished. */
const NUMBER_PATTERN = /^(\d+\.?\d*|\.\d+)$/

/** A saved value as a form value - null becomes '', numbers become text. */
const textOf = (value) => (value === null || value === undefined ? '' : String(value))

/**
 * A dropdown's options plus the saved value when the list does not have it,
 * so a product saved with one this list does not offer still shows what it
 * holds.
 */
const withSaved = (options, saved) =>
  !saved || options.some((option) => option.value === saved)
    ? options
    : [...options, { value: saved, label: saved }]

const initialForm = (fields, product) =>
  Object.fromEntries(fields.map(({ key, from }) => [key, product ? textOf(product[from]).trim() : '']))

/** A saved vendor's identifier, as the multi-select's value - null when it has none. */
const vendorValueOf = (vendor) => (vendor?.id === null || vendor?.id === undefined ? null : String(vendor.id))

/** The vendors a product was saved with, as the multi-select's values - [] when it has none. */
const initialVendors = (product) => (product?.vendors ?? []).map(vendorValueOf).filter((value) => value !== null)

/** Whether two lists of vendor values hold the same vendors, in any order. */
const sameVendors = (a, b) => a.length === b.length && a.every((value) => b.includes(value))

export default function BasicProductForm({
  erp,
  product,
  companyName,
  groups,
  units,
  vendors,
  withVendors = true,
  tallyVendors = false,
  canAddVendor = false,
  onSaved,
  onCancel,
  defaults,
}) {
  const editing = Boolean(product)
  const isTally = erp === BASIC_PRODUCT_ERP.TALLY
  // Whether the Vendor field is drawn at all - Intelligere's, and Tally's
  // only with `tallyVendors`; never where vendors are not offered (`withVendors`).
  const showVendors = withVendors && (!isTally || tallyVendors)
  const fields = BASIC_PRODUCT_FIELDS[erp]

  const [initial] = useState(() => ({ form: initialForm(fields, product ?? defaults), vendors: initialVendors(product) }))
  const [form, setForm] = useState(initial.form)
  const [chosenVendors, setChosenVendors] = useState(initial.vendors)
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)

  /* ---------------- Add Vendor ----------------
     `session` is the dialog's key, so each opening starts afresh. `added` are
     the vendors added from here (their values), offered even before they are
     verified. `awaiting` is the list of vendor values from before a save,
     while the list is read again: whatever is new in it was just added. */
  const [vendorDialog, setVendorDialog] = useState({ open: false, session: 0 })
  const [added, setAdded] = useState([])
  const awaitingRef = useRef(null)

  const vendorSaved = () => {
    setVendorDialog((previous) => ({ ...previous, open: false }))
    awaitingRef.current = vendors.known.map((option) => option.value)
    vendors.retry()
  }

  useEffect(() => {
    const before = awaitingRef.current
    if (!before) return
    if (vendors.status === 'failed') awaitingRef.current = null
    if (vendors.status !== 'ready') return

    awaitingRef.current = null
    const fresh = vendors.known.filter((option) => !before.includes(option.value)).map((option) => option.value)
    if (fresh.length === 0) return
    setAdded((previous) => [...previous, ...fresh.filter((value) => !previous.includes(value))])
    setChosenVendors((previous) => [...previous, ...fresh.filter((value) => !previous.includes(value))])
  }, [vendors.status, vendors.known])

  // One handler for every field; editing a field clears its error.
  const setField = (key, value) => {
    setForm((previous) => ({ ...previous, [key]: value }))
    setErrors((previous) => ({ ...previous, [key]: undefined }))
  }

  const validate = () => {
    const found = {}

    fields.forEach(({ key, label, required, numeric, hidden }) => {
      // A field the user cannot see is never one they are asked to fix.
      if (hidden) return

      const value = form[key].trim()

      if (!value) {
        if (required) found[key] = `${label} is required`
      } else if (numeric && !NUMBER_PATTERN.test(value)) {
        found[key] = 'Enter a valid number'
      }
    })

    return found
  }

  /* The vendors to send. Ones the user has not touched go back exactly as the
     product came with them - so an edit of the name never drops a vendor
     that is no longer in the list. A change sends what is chosen now, each
     as the list names it - or, for one the list no longer has but that is
     still chosen, as it was saved. */
  const chosenVendorList = () =>
    editing && sameVendors(chosenVendors, initial.vendors)
      ? product.vendors
      : chosenVendors.reduce((list, value) => {
          const listed =
            vendors.options.find((option) => option.value === value) ??
            (added.includes(value) ? vendors.known.find((option) => option.value === value) : undefined)
          const saved = product?.vendors?.find((entry) => vendorValueOf(entry) === value)
          if (listed) list.push({ id: listed.id, name: listed.label })
          else if (saved) list.push(saved)
          return list
        }, [])

  /* ---------------------------------------------------------------- */
  /* Tally: saving over the WebSocket                                 */
  /* ---------------------------------------------------------------- */

  // The Tally save in flight - the module its reply comes back under - or
  // null. A ref: the socket callback reads it.
  const tallySaveRef = useRef(null)
  const tallyTimerRef = useRef(null)
  // The vendors to save once Tally has saved the product - { list } - or null.
  const tallyVendorsRef = useRef(null)

  const endTallySave = () => {
    tallySaveRef.current = null
    clearTimeout(tallyTimerRef.current)
    tallyTimerRef.current = null
    setSubmitting(false)
  }

  /**
   * The app's shared WebSocket - no new connection. Only the reply to this
   * form's own save counts, and only its stop_loader ends it.
   */
  const { send } = useWebSocket({
    onMessage: (data) => {
      const reply = data?.res
      const moduleName = tallySaveRef.current
      if (!reply || !moduleName || reply.return_module_name !== moduleName) return
      if (reply.action_status !== 'stop_loader') return

      endTallySave()
      const pendingVendors = tallyVendorsRef.current
      tallyVendorsRef.current = null

      if (reply.status === 'error') {
        toast.error(reply.msg || 'Tally could not save the product.')
        return
      }

      toast.success(reply.msg || (editing ? 'Product updated successfully.' : 'Product added successfully.'))
      if (pendingVendors) saveTallyVendors(pendingVendors.list).finally(() => onSaved?.())
      else onSaved?.()
    },
  })

  // Nothing of a Tally save may outlive the form.
  useEffect(
    () => () => {
      tallySaveRef.current = null
      tallyVendorsRef.current = null
      clearTimeout(tallyTimerRef.current)
    },
    [],
  )

  /**
   * A Tally product's vendors, after Tally has saved it (see the note at the
   * top): the edited product by its id; a new one by its name, in the list
   * Tally's save has just written to. Says what went wrong, and answers
   * whether the vendors were saved.
   */
  const saveTallyVendors = async (list) => {
    setSubmitting(true)
    try {
      let productId = editing ? product.product_id : null
      if (!editing) {
        const name = form.product_name.trim().toLowerCase()
        const found = readProducts(await getProducts(companyName)).find(
          (entry) => String(entry.name ?? '').trim().toLowerCase() === name,
        )
        productId = found?.variants.find((variant) => variant.productId !== null)?.productId ?? null
      }
      if (productId === null || productId === undefined) {
        toast.warning('The product was saved, but its vendors could not be added. Edit the product to add them.')
        return false
      }
      const response = await updateProductVendors(companyName, productId, list)
      toast.success(response?.msg || 'Vendors saved successfully.')
      return true
    } catch (failure) {
      toast.error(`The vendors could not be saved: ${failure.message}`)
      return false
    } finally {
      setSubmitting(false)
    }
  }

  /** Sends the Tally create / alter; the reply finishes it (see onMessage). */
  const saveToTally = async () => {
    // Tally finds the stock item by its own identifier, so an edit without
    // one cannot be sent - and is never sent under a made-up one.
    if (editing && !product.guid) {
      toast.error('This product has no Tally identifier, so it cannot be edited. Use Sync Now and try again.')
      return
    }

    const moduleName = editing ? TALLY_PRODUCT_ALTER_MODULE : TALLY_PRODUCT_CREATE_MODULE
    const message = editing
      ? buildTallyProductAlterMessage(companyName, form, product.guid)
      : buildTallyProductCreateMessage(companyName, form)

    tallySaveRef.current = moduleName
    // Vendors chosen (a new product), or changed (an edit): saved once Tally has.
    const vendorsToSave =
      showVendors && (editing ? !sameVendors(chosenVendors, initial.vendors) : chosenVendors.length > 0)
    tallyVendorsRef.current = vendorsToSave ? { list: chosenVendorList() } : null
    setSubmitting(true)

    const delivered = await send(message)

    // Already answered, or the form has gone away.
    if (tallySaveRef.current !== moduleName) return

    if (!delivered) {
      console.error('[Product Tally] WebSocket error:', `${moduleName} could not be sent`)
      tallyVendorsRef.current = null
      endTallySave()
      toast.error('Could not reach the live server. Please try again.')
      return
    }

    tallyTimerRef.current = setTimeout(() => {
      if (tallySaveRef.current !== moduleName) return
      endTallySave()
      toast.error('Tally did not finish saving the product in time. Please try again.')
    }, TALLY_SAVE_TIMEOUT_MS)
  }

  /* ---------------------------------------------------------------- */
  /* Intelligere: saving over HTTP                                    */
  /* ---------------------------------------------------------------- */

  const saveToIntelligere = async () => {
    // The backend finds the product by its id - never by its name.
    if (editing && (product.product_id === null || product.product_id === undefined)) {
      toast.error('This product has no identifier, so it cannot be edited. Refresh the list and try again.')
      return
    }

    const vendorList = chosenVendorList()

    const payload = buildIntelligereProductPayload(companyName, form, vendorList)

    setSubmitting(true)

    try {
      const response = editing
        ? await updateIntelligereProduct(product.product_id, payload)
        : await createIntelligereProduct(payload)

      // Declined, not failed: nothing was created, so nothing is cleared or
      // reloaded - the user changes the name and tries again.
      if (isProductAlreadyExists(response)) {
        toast.warning(response.msg)
        return
      }

      toast.success(response?.msg || (editing ? 'Product updated successfully' : 'Product created successfully'))
      onSaved?.()
    } catch (failure) {
      // `failure.message` is the backend's own `msg` (see authService).
      toast.error(failure.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    // Enter in a box arrives here too, even while Save is off.
    if (submitting) return

    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) return

    const fieldsUnchanged = fields.every(({ key }) => form[key].trim() === initial.form[key])
    const vendorsUnchanged = sameVendors(chosenVendors, initial.vendors)
    if (editing && fieldsUnchanged && vendorsUnchanged) {
      toast.info('Nothing has been changed.')
      return
    }

    // Cannot normally happen - the button is disabled without one - but a
    // product with no owner is worth refusing out loud.
    if (!companyName) {
      toast.error('Select a company before saving a product.')
      return
    }

    // A Tally product whose vendors alone changed: nothing for Tally to do.
    if (isTally && editing && fieldsUnchanged) {
      if (!product.product_id && product.product_id !== 0) {
        toast.error('This product has no identifier, so its vendors cannot be saved. Refresh the list and try again.')
        return
      }
      // Only a save resets the form; a failure leaves the choice to try again.
      saveTallyVendors(chosenVendorList()).then((saved) => {
        if (saved) onSaved?.()
      })
      return
    }

    if (isTally) saveToTally()
    else saveToIntelligere()
  }

  /* ---------------------------------------------------------------- */
  /* Drawing one field                                                */
  /* ---------------------------------------------------------------- */

  const renderField = ({ key, label, required, numeric, choices, gstRate, hsn }) => {
    const id = `basic-product-${key}`

    if (hsn) {
      return (
        <HsnSelector
          key={key}
          id={id}
          label={label}
          required={required}
          value={form[key]}
          error={errors[key]}
          disabled={submitting}
          onChange={(value) => setField(key, value)}
        />
      )
    }

    if (choices === BASIC_PRODUCT_CHOICES.GROUPS) {
      const loading = groups.status === 'loading' && groups.options.length === 0
      const options = withSaved(groups.options, form[key])

      return (
        <SelectField
          key={key}
          id={id}
          label={label}
          required={required}
          // A list that could not be loaded is simply an empty one - see
          // "The dropdowns" at the top.
          placeholder={loading ? 'Loading...' : options.length === 0 ? 'No options' : 'Select'}
          options={options}
          value={form[key]}
          error={errors[key]}
          disabled={submitting || loading || options.length === 0}
          searchable={groups.options.length >= SEARCHABLE_FROM}
          searchPlaceholder="Search group..."
          onValueChange={(value) => setField(key, value)}
        />
      )
    }

    if (choices === BASIC_PRODUCT_CHOICES.UNITS) {
      const loading = units.status === 'loading'
      const options = withSaved(units.options, form[key])

      return (
        <SelectField
          key={key}
          id={id}
          label={label}
          required={required}
          placeholder={loading ? 'Loading...' : options.length === 0 ? 'No options' : 'Select'}
          options={options}
          value={form[key]}
          error={errors[key]}
          disabled={submitting || loading || options.length === 0}
          searchable={units.options.length >= SEARCHABLE_FROM}
          searchPlaceholder="Search unit..."
          onValueChange={(value) => setField(key, value)}
        />
      )
    }

    if (gstRate) {
      const tax = gstBreakdown(form[key])

      return (
        <div key={key} className="space-y-1">
          <SelectField
            id={id}
            label={label}
            required={required}
            placeholder="Select"
            options={withSaved(GST_OPTIONS, form[key])}
            value={form[key]}
            error={errors[key]}
            disabled={submitting}
            onValueChange={(value) => setField(key, value)}
          />
          {/* What the rate is made of - both readings, see the note at the top. */}
          {tax ? (
            <p className="text-xs leading-snug text-muted-foreground">
              CGST {tax.cgst}% + SGST {tax.sgst}%, or IGST {tax.igst}%
            </p>
          ) : null}
        </div>
      )
    }

    return (
      <Field
        key={key}
        id={id}
        label={label}
        required={required}
        inputMode={numeric ? 'decimal' : undefined}
        autoComplete="off"
        // The name is the one field worth the whole row.
        className={key === 'product_name' ? 'sm:col-span-2' : undefined}
        value={form[key]}
        error={errors[key]}
        // A saved product keeps its name - only a new one is named here.
        disabled={submitting || (editing && key === 'product_name')}
        onChange={(event) => {
          // A keystroke that would stop it being a number is not taken.
          if (!numeric || NUMBER_IN_PROGRESS.test(event.target.value)) setField(key, event.target.value)
        }}
      />
    )
  }

  /* The company's VERIFIED vendors (useVendorOptions), plus any the product
     was saved with that the list does not offer - deleted since, or not
     verified (yet) - so those still show by name, are sent back as saved
     (saveToIntelligere), and can be removed. */
  const addedChoices = vendors.known.filter(
    (option) => added.includes(option.value) && !vendors.options.some((offered) => offered.value === option.value),
  )
  const vendorChoices = [
    ...vendors.options,
    ...addedChoices,
    ...(product?.vendors ?? [])
      .filter((entry) => {
        const value = vendorValueOf(entry)
        return value !== null && ![...vendors.options, ...addedChoices].some((option) => option.value === value)
      })
      .map((entry) => ({ value: vendorValueOf(entry), label: entry.name || 'Vendor ' + entry.id })),
  ]
  const loadingVendors = vendors.status === 'loading'
  // Add Vendor - for a product saved with no vendor, or a new one.
  const offersAddVendor = showVendors && canAddVendor && (product?.vendors ?? []).length === 0

  return (
    <>
      <Panel title={editing ? 'Edit Product' : 'Product Form'}>
        {/* A product can still be saved without vendors. */}
        {showVendors && vendors.status === 'failed' ? (
          <InlineAlert action={<RetryButton onClick={vendors.retry} />}>
            Vendors could not be loaded. {vendors.error}
          </InlineAlert>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          {/* Read-only: the company comes from the header's picker, and this
              is here so the user can see what they are filing under. */}
          <Field
            id="basic-product-company"
            label="Selected Company"
            required
            readOnly
            value={companyName || 'No company selected'}
          />

          <FormGrid>
            {/* `hidden` fields (Intelligere's Unit Rate) are sent, not drawn. */}
            {fields.filter((field) => !field.hidden).map(renderField)}

            {/* Optional, and Intelligere's alone - see the note at the top.
                The whole row, so the chosen vendors' chips have room. */}
            {showVendors ? (
              <div className="space-y-1.5 sm:col-span-2">
                <MultiSelectField
                  id="basic-product-vendor"
                  label="Vendor"
                  placeholder={
                    loadingVendors ? 'Loading...' : vendors.options.length === 0 ? NO_VERIFIED_VENDORS : 'Select vendors'
                  }
                  searchPlaceholder="Search vendor..."
                  options={vendorChoices}
                  // None shown while the list loads: there is nothing yet to
                  // show a vendor by.
                  value={loadingVendors ? [] : chosenVendors}
                  disabled={submitting || loadingVendors || vendorChoices.length === 0}
                  onChange={setChosenVendors}
                />
                {offersAddVendor ? (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      icon={Plus}
                      className="h-auto px-0"
                      disabled={submitting}
                      onClick={() => setVendorDialog((previous) => ({ open: true, session: previous.session + 1 }))}
                    >
                      Add Vendor
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </FormGrid>

          {/* Cancel only exists while editing - there is nothing to go back
              to from an empty form. */}
          <FormActions>
            {editing ? (
              <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting}>
                Cancel
              </Button>
            ) : null}

            <Button type="submit" loading={submitting} disabled={!companyName}>
              {submitting ? 'Saving...' : editing ? 'Update Product' : 'Add Product'}
            </Button>
          </FormActions>
        </form>
      </Panel>

      {/* Outside the <form>: the dialog's own form submits through React's
          tree, which would otherwise reach this form's submit too. */}
      {offersAddVendor ? (
        <AddVendorDialog
          key={vendorDialog.session}
          open={vendorDialog.open}
          onClose={() => setVendorDialog((previous) => ({ ...previous, open: false }))}
          onSaved={vendorSaved}
        />
      ) : null}
    </>
  )
}
