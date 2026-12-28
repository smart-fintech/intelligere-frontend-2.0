import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { ArrowLeft, ArrowRight, Boxes, Download, FilePlus, RefreshCw, Save, X } from 'lucide-react'

import { InlineAlert } from '@/Components/Common/DataList'
import { CheckboxField } from '@/Components/Common/FormFields'
import { Modal } from '@/Components/Common/Modal'
import { Stepper } from '@/Components/Common/Stepper'
import { Button } from '@/Components/ui/button'
import { Card, CardContent } from '@/Components/ui/card'
import {
  CHALLAN_COPIES,
  DOCUMENT_TYPE_CHALLAN,
  DOCUMENT_TYPE_INVOICE,
  INVOICE_STEP,
  INVOICE_STEPS,
  findDocumentType,
} from '@/Constants/salesInvoice'
import { PURCHASE_DOCUMENT_TYPE_INVOICE } from '@/Constants/purchaseInvoice'
import { toast } from '@/Library/toast'
import BuyerStep from '@/Modules/SalesInvoice/Components/BuyerStep'
import DocumentStep from '@/Modules/SalesInvoice/Components/DocumentStep'
import DocumentTypeCard from '@/Modules/SalesInvoice/Components/DocumentTypeCard'
import GstLedgerCheck from '@/Modules/SalesInvoice/Components/GstLedgerCheck'
import MasterDataNotice from '@/Modules/SalesInvoice/Components/MasterDataNotice'
import { masterDataReadiness } from '@/Modules/SalesInvoice/masterDataReadiness'
import PortalAuthModal from '@/Modules/SalesInvoice/Components/PortalAuthModal'
import ShareInvoiceModal from '@/Modules/SalesInvoice/Components/ShareInvoiceModal'
import ProductsStep from '@/Modules/SalesInvoice/Components/ProductsStep'
import SellerStep from '@/Modules/SalesInvoice/Components/SellerStep'
import DocumentFileUpload from '@/Modules/SalesInvoice/Document/DocumentFileUpload'
import InvoicePreview from '@/Modules/SalesInvoice/Document/InvoicePreview'
import { toEwayBillModel } from '@/Modules/SalesInvoice/Document/ewayBillModel'
import { toInvoiceModel } from '@/Modules/SalesInvoice/Document/invoiceModel'
import useFileDataUrl from '@/Modules/SalesInvoice/Document/useFileDataUrl'
import useBuyerProducts from '@/Modules/SalesInvoice/useBuyerProducts'
import useDocumentMappings from '@/Modules/SalesInvoice/useDocumentMappings'
import useDocumentNumbering from '@/Modules/SalesInvoice/useDocumentNumbering'
import useInvoiceReferenceData from '@/Modules/SalesInvoice/useInvoiceReferenceData'
import useSalesInvoiceForm from '@/Modules/SalesInvoice/useSalesInvoiceForm'
import { formFromSavedDocument, formPrefilledFrom } from '@/Modules/SalesInvoice/documentPrefill'
import useDocumentPrefill from '@/Modules/SalesInvoice/useDocumentPrefill'
import useOrderProducts from '@/Modules/SalesInvoice/useOrderProducts'
import { orderReference, orderReferenceDate, orderReferences } from '@/Modules/SalesInvoice/orderProducts'
import OrderProducts from '@/Modules/SalesInvoice/Components/OrderProducts'
import InventoryBookingModal from '@/Modules/SalesInvoice/Components/InventoryBookingModal'
import StockBookingModal from '@/Modules/SalesInvoice/Components/StockBookingModal'
import ChallanStockModal from '@/Modules/SalesInvoice/Components/ChallanStockModal'
import PartyCurrencyCard from '@/Modules/SalesInvoice/Components/PartyCurrencyCard'
import {
  checkDocumentCurrency,
  documentCurrencyOf,
  documentCurrencyParty,
  foreignCurrencyForm,
  foreignEntryActions,
  foreignEntryInvoice,
  moneyFormatter,
} from '@/Modules/SalesInvoice/documentCurrency'
import { findCurrency } from '@/Modules/Procurement/vendorCurrency'
import HistoryPdfJob from '@/Modules/SalesInvoice/History/HistoryPdfJob'
import useCompanyCurrency from '@/Modules/Procurement/useCompanyCurrency'
import { allocateStock, buildStockSummaryRequest, needsChallanStock, readSavedStockSummary, readStockSummary, withSavedStock } from '@/Modules/SalesInvoice/challanStock'
import InventoryDetailsModal from '@/Modules/SalesInvoice/Components/InventoryDetailsModal'
import { buildBookingBody } from '@/Modules/SalesInvoice/inventoryBooking'
import { keptLineId, needsStockBooking, needsStockRebooking, productLinesChanged, savedLinesAfterSave, savedLinesOf, savedSourceOf, stockBookingItems, stockLinesUnchanged } from '@/Modules/SalesInvoice/stockBooking'
import { PROCUREMENT_STATE, QUOTATION_STATES } from '@/Modules/SalesInvoice/procurement'
import useProcurement from '@/Modules/SalesInvoice/useProcurement'
import useTallyLedgerAlter from '@/Modules/SalesInvoice/useTallyLedgerAlter'
import { isTallyConnectedFor } from '@/Services/Tally/tallyConnectionService'
import useInventoryAccess from '@/Hooks/useInventoryAccess'
import useModuleVisibility from '@/Hooks/useModuleVisibility'
import { useSkuManagement } from '@/Hooks/useMasterDetails'
import useCustomFields from '@/Hooks/useCustomFields'
import { isAccountingProfessionalType } from '@/Services/Auth/accessService'
import { buildPrefillFrom, getPrefillDocumentDetails, readPrefillFrom } from '@/Services/Invoice/documentPrefillService'
import { downloadTextFile } from '@/Utils/fileDownload'
import { bookInventory, getStockSummary } from '@/Services/Inventory/inventoryBookingService'
import { SAVE_OUTCOME, runSaveWorkflow } from '@/Modules/SalesInvoice/saveWorkflow'
import {
  buyerFromLedger,
  effectiveDispatch,
  effectiveShipping,
  errorStep,
  gstByRate,
  activeOrderOf,
  applicableForm,
  createInvoiceForm,
  documentProfile,
  invoiceDescriptionFields,
  invoiceFigures,
  invoiceNumberOf,
  lineVariant,
  rateText,
  sellerFromCompany,
  settingsFromCompany,
  showsDocumentField,
  stateCodeOf,
  textOf,
  validateInvoice,
} from '@/Modules/SalesInvoice/salesInvoiceForm'
import { MAPPING_DOCUMENT_TYPE } from '@/Services/Invoice/documentMappingService'
import {
  buildBuyerLedgerPayload,
  buildCompanyFilesUpdate,
  buildCompanyUpdatePayload,
  buildInvoiceSaveRequest,
  companyFilesOf,
  createBusinessDocument,
  documentPdfFileName,
  getDocumentTypeAccess,
  saveBuyerLedger,
  saveDocumentFile,
  saveDocumentPdf,
  saveSellerCompany,
  updateBusinessDocument,
} from '@/Services/Invoice/salesInvoiceService'
import { PORTAL_AUTH, hasPortalCredentials, needsPortalAuth } from '@/Services/Invoice/gstPortalService'
import { findBuyerCompany, getAllCompanies } from '@/Services/Invoice/invoiceSharingService'
import { getLedgerId } from '@/Services/Ledger/ledgerService'
import { getCountries, getStates } from '@/Services/Global/locationService'
import { fetchCompanies } from '@/Store/Slices/companySlice'
import { useActiveGstRegistration } from '@/Hooks/useActiveGstRegistration'
import { findGstRegistration, registrationKey } from '@/Services/Company/gstRegistrationService'
import { selectUserType } from '@/Store/Slices/profileSlice'
import { formatDate, isDateText } from '@/Utils/date'
import { loadOnDemand, needsReload } from '@/Utils/pdf'
import { missingGstLedgers, missingGstTypes, resolveGstLedgers } from '@/Utils/gstLedgers'

import { useModuleAction } from '@/Hooks/useModuleAccess'
import { useTallyWrite } from '@/Hooks/useModuleAccess'
/**
 * Makes sure the preview has drawn the latest state before it is captured:
 * the sheets are re-paginated in a layout effect, so two frames is enough.
 */
const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

/**
 * The vector PDF of the invoice on screen (Document/invoicePdf), drawn to the
 * preview's measured layout. Loaded on demand, so the PDF renderer stays out
 * of the page until a PDF is first made.
 */
const makeInvoicePdf = async (model, layoutRef, copies) => {
  const { createInvoicePdf } = await loadOnDemand(() => import('@/Modules/SalesInvoice/Document/invoicePdf'))
  await nextPaint()
  return createInvoicePdf({ model, layout: layoutRef.current, copies })
}

/**
 * The E-Way Bill PDF of the invoice on screen (toEwayBillModel) - before the
 * e-way bill is generated, so its number and date are not on it yet.
 */
const makeEwayBillPdf = async (model, documentType) => {
  const { createEwayBillPdf } = await loadOnDemand(() => import('@/Modules/SalesInvoice/Document/invoicePdf'))
  return createEwayBillPdf(toEwayBillModel(model, { documentType, enteredDate: new Date() }))
}

/** The types offered for sharing with the buyer's company once saved (invoice/xy-invoice/). */
const SHARED_DOCUMENT_TYPES = Object.freeze(['Sales Invoice', 'Credit Note', 'Debit Note'])

/** Every challan copy, in order - what Download PDF prints, and what Save Challan starts with ticked. */
const ALL_COPIES = CHALLAN_COPIES.map((copy) => copy.value)

/** The Sales Order document type - its stock is booked, and its PDF save answers with it. */
const SALES_ORDER = 'Sales Order'

const saveToDisk = async (bytes, fileName) => {
  const { downloadPdf } = await loadOnDemand(() => import('@/Modules/SalesInvoice/Document/invoicePdf'))
  downloadPdf(bytes, fileName)
}

/**
 * Compact controls for the whole form: 32px boxes instead of 36-40px, so the
 * fields read as a dense, wide sheet rather than a long column.
 */
const COMPACT_CONTROLS =
  '[&_[data-slot=input]]:h-8 [&_[data-slot=select-trigger]]:h-8! [&_[data-slot=textarea]]:min-h-8 [&_[data-slot=textarea]]:py-1.5'

/**
 * WHAT A MODULE BRINGS TO THIS SCREEN - Sales Invoice's own, unless another
 * module (Purchase Invoice) passes its `flow`:
 *
 *   createForm(company, registration)   a new form (registration: the selected GST registration)
 *   documentTypes(company)  the types offered, each with `enabled`
 *   validate                validateFormWith(...) with the module's party checks
 *   SellerStep, BuyerStep   Steps 1 and 2
 *   parties                 which side is the company and which the ledger:
 *                           { company: 'seller', ledger: 'buyer' } on a sale.
 *                           The company's side is saved to the company record,
 *                           the ledger's to that ledger (on that step's Next);
 *                           the ledger is the buyer_id saved, and the one whose
 *                           earlier products are offered.
 *   chargeLedgerSac         each Other Charges ledger needs its SAC number,
 *                           saved with the charge as ledger_sac (Sales only)
 */
const SALES_FLOW = Object.freeze({
  createForm: createInvoiceForm,
  documentTypes: getDocumentTypeAccess,
  validate: validateInvoice,
  SellerStep,
  BuyerStep,
  parties: Object.freeze({ company: 'seller', ledger: 'buyer' }),
  chargeLedgerSac: true,
})

/** A history record's document number when it is only inside invoice_master_details. */
const objectDocumentNo = (record) => {
  const master = record.invoice_master_details
  if (master && typeof master === 'object') return master.document_no
  try {
    return JSON.parse(master || '{}').document_no
  } catch {
    return ''
  }
}

/** The step a side is entered on. */
const STEP_OF_PARTY = { seller: INVOICE_STEP.SELLER, buyer: INVOICE_STEP.BUYER }

/**
 * THE DOCUMENT CREATION SCREEN - the multi-step form and the live invoice,
 * side by side, each half the width.
 *
 * The page mounts this with a `key` of the company, so a company switch
 * starts a fresh invoice for the new company and nothing of the old one's
 * seller, ledgers or products is carried over.
 *
 * ------------------------------------------------------------------
 * MOVING BETWEEN STEPS
 * ------------------------------------------------------------------
 * Next checks only the step on screen; Previous and the Stepper's ticked
 * steps move back without checking. Every value stays in the one form state
 * whichever step is open, and the preview follows every change.
 *
 * ------------------------------------------------------------------
 * SAVING (Services/Invoice/salesInvoiceService)
 * ------------------------------------------------------------------
 *   1. the whole form is checked; the first step with a problem opens
 *   2. POST invoice/business-documents/        -> document_id
 *   3. the PDF is made from the preview sheets  (Document/invoicePdf)
 *   4. POST invoice/save-document-pdf/  { id: document_id, file }
 *
 * Success is announced only after step 4. If step 2 fails nothing else runs.
 * Once step 2 has succeeded the document exists: its id is kept (`saved`),
 * the form is locked so the PDF cannot drift from what was saved, and Save
 * becomes "Retry PDF" - which repeats steps 3-4 only, never step 2, so a
 * retry can never create a second document.
 *
 * SAVED, IT STAYS OPEN: once step 4 is done the form is NOT cleared - the
 * document stays on screen, as it is, and becomes the document being edited
 * (`editing`, as History's Edit makes it, under the id step 2 gave): the next
 * Save is an Update - PUT under that id, never a second POST - with its PDF
 * made and uploaded again. Download PDF (beside Save) then saves to disk the
 * very PDF last uploaded (`savedPdf`; a type that uploads its own file: that
 * file) - the latest saved version, not unsaved edits - and is not offered
 * while a Retry is pending. New Document leaves it for a new, empty one. What
 * an update needs from the saved record that the form does not hold - a
 * purchase's line ids (stockBooking's savedLinesAfterSave), a Challan's
 * skuWarehouseSummary - is read back once, after the save
 * (invoice/prefill-document-details/, by its id), only for those types; read
 * or not, the form is left as it is. A type that uploads its own file sends
 * it again only when another file was chosen since.
 *
 * Except an Outbound Purchase Order over the user's role limit (`saved.approval`
 * - saveWorkflow): it is not created until a higher role accepts it, so there is
 * nothing to update - the user is told who it waits for, and a new form starts.
 *
 * ------------------------------------------------------------------
 * A TYPE THAT UPLOADS ITS OWN FILE (the profile's `uploadsFile` - Purchase
 * Invoice, Inbound Challan) makes no PDF at all: the preview panel is a file
 * picker (DocumentFileUpload), and steps 3-4 are the chosen file uploaded as
 * it is - or nothing, when no file was chosen (save-document-pdf/ is then
 * never called). A failed upload keeps the document (Retry Upload sends the
 * file chosen then - never a second document).
 *
 * PREFILL FROM (useDocumentPrefill, beside the Document Type)
 * ------------------------------------------------------------------
 * A type with sources (PREFILL_SOURCES) offers Prefill From - a source type,
 * then one of the company's documents of it. The chosen document is read
 * (invoice/prefill-document-details/) and, once the ledger, product and bank
 * lists are in, put into the form (formPrefilledFrom): the new document keeps
 * its own type, number, date and company side. It is saved with
 *   prefill_from   { document_from, document_id: [...] }
 * - only while that source is still one its type allows; otherwise {}. An
 * order source (ORDER PRODUCTS, below) is recorded the same way: its type,
 * and the document_id of each of its documents the lines were taken from.
 * Never offered to an Accounting Professional on a sale (Document Type then has
 * the row to itself) - nor before the user type is known.
 * Not offered while editing (an update keeps the record's own prefill_from)
 * or once the document is saved.
 *
 * ORDER PRODUCTS (useOrderProducts - Challan, Inbound Challan, Purchase Invoice)
 * ------------------------------------------------------------------
 * Step 2's Next asks for the party's order numbers (invoice/order-document-
 * numbers/ - the ledger chosen, as buyer_id); Products lists the chosen
 * orders' products (OrderProducts - on the Document step too, where the
 * Reference No. it fills is checked), and a product's + fills the entry form.
 * The rows ticked set Reference No. when they all share one. Another party
 * or type shows nothing of the last one's.
 *
 * A SALES ORDER'S STOCK (Inventory Management)
 * ------------------------------------------------------------------
 * A NEW Sales Order, for a company with Inventory Management, has its stock
 * booked FIRST: Save (once the form checks out) opens InventoryBookingModal,
 * and only its OK goes on - the order is created (invoice/business-documents/),
 * then booked with the quantities chosen and the document_id just returned
 * (saveWorkflow's step 2b - inventory/inventory_booking/), then its PDF.
 * Closed, nothing is created. A booking the server refuses leaves the order
 * saved and waiting: Book Inventory opens the modal again (with the quantities
 * chosen) and sends only the booking, Skip booking goes on to the PDF - nothing
 * is ever created twice, and a booking done is never asked for again. One
 * being edited does the same on Update, but only when its product lines changed
 * (stockBooking's productLinesChanged) - updated (PUT) instead of created, then
 * booked again (the backend replaces the order's booking). Every
 * Sales Order's PDF save answers with its `stock`, kept for Inventory Details
 * (InventoryDetailsModal) - offered once the order is saved.
 *
 * From there the order's purchasing runs as one workflow (useProcurement -
 * procurement.js): saved, booking, then - once Request for Quotation is
 * pressed - its requirements calculated from that stock
 * (inventory/order_requirement/) and, when something must be bought, a
 * Request for Quotation - inside Inventory Details, its only entry point
 * (RequestQuotation: what is bought at which level, the raw materials'
 * vendors, then each seller's quantities and Download -
 * inventory/request_quotation/).
 *
 * A PURCHASE'S STOCK (Purchase Invoice, Inbound Challan - Inventory Management)
 * ------------------------------------------------------------------
 * Once a NEW one is created, and before its file / PDF is saved, its product
 * lines are booked into warehouses (saveWorkflow's step 2b -
 * StockBookingModal: each line in the product form, filled from the product
 * list, the warehouse the user's to choose; one product POST per line, with
 * the document_id). It cannot be closed; a retry of the upload never books
 * again. Not for a Purchase Invoice whose Prefill From is an Inbound Challan
 * (needsStockBooking) - that stock came in with the challan.
 * EDITING one: nothing is asked as it opens. Update sends each line whose
 * product, SKU and quantity are as saved under its own product_id, so it keeps
 * its stock (stockBooking's keptLineId); a changed or added line goes as a new
 * one - its old stock taken out by the update - and, once updated, the same
 * StockBookingModal books those lines alone, with their new quantities. Nothing
 * changed, nothing is booked.
 *
 * A CHALLAN'S / SALES INVOICE'S STOCK (no Prefill From - Inventory Management)
 * ------------------------------------------------------------------
 * Before a NEW one is created: its products' stock summary (POST
 * inventory/SKUWarehouseSummaryAPI/), ChallanStockModal to take each one's
 * quantity out of a warehouse's free stock or a Sales Order's booking - and
 * what it takes out (the body once PUT to that API, whole) goes with the
 * document as its `skuWarehouseSummary`: no PUT of its own. Closed, nothing is
 * saved. Chosen once for the same lines (a create that fails is sent again
 * with the same skuWarehouseSummary, not asked for again). EDITING a saved
 * one (History's Edit, or one that stays open once saved): nothing is read or
 * asked as it opens. On Update, with its product lines as saved (product, SKU,
 * quantity - stockLinesUnchanged): no modal - each line goes under its own
 * product_id, so the update keeps it with the stock it took, and no
 * skuWarehouseSummary is sent. With them changed: the POST for the lines as
 * they are, the modal starting with its saved skuWarehouseSummary's quantities
 * (counted back into the stock), or empty when it has none - then, on OK, the
 * PUT carrying what OK gave. Closed, nothing is sent. One with no saved
 * skuWarehouseSummary can also go on without taking stock: the PUT as before,
 * without the key. Not with a Prefill From - its stock is the source's (a
 * Sales Order's booking, a Challan's stock out); a Proforma's as it always
 * was (needsChallanStock).
 *
 * EDITING A SAVED DOCUMENT (History's Edit)
 * ------------------------------------------------------------------
 *   editRequest   { record, ... } - a new object each time Edit is pressed;
 *                 `record` is the history row as the server sent it
 *   onDocumentSaved()   after a document is saved or updated, with its PDF
 *
 * The record is put into the form (formFromSavedDocument) once the ledger,
 * product and bank lists are in - until then the form is locked and Save is
 * not offered. Its `document_id` is kept, from the moment it is loaded until
 * the update is done or Cancel Edit is pressed, and is the id the update
 * names - never the number, a party's id or a row's place. While editing, the document number and type cannot change and
 * no new number is asked for; Save is "Update ..." and step 2 is
 *   PUT invoice/business-documents/  { ...the same body, document_id }
 * (updateBusinessDocument) - never a POST, so no second document is made.
 * The PDF is then made and uploaded under the same id, as on a save, with
 * the same Retry PDF if that fails. Cancel edit goes back to a new, empty
 * document; a finished update stays open, as a saved one does (above).
 *
 * ------------------------------------------------------------------
 * A NEW DOCUMENT FILLED FROM ELSEWHERE (Compare Quotation's Raise a PO)
 * ------------------------------------------------------------------
 *   prefillRequest   { documentType, build({ ledgers, products }) -> { record, warnings } }
 *                    - a new object each time; `record` in the shape of a saved
 *                    document (see quotationPurchaseOrder)
 *
 * Once the ledger, product and bank lists are in, the form becomes a NEW
 * document of that type filled from the record - exactly as Prefill From
 * fills one (formPrefilledFrom) - and each warning is shown. A type this
 * company may not make is refused, and nothing is filled.
 */
export default function SalesInvoiceWorkspace({ company, flow = SALES_FLOW, editRequest = null, prefillRequest = null, onDocumentSaved }) {
  // The company side's GST registration (GSTIN, address, state, E-Invoice /
  // E-Way Bill) - the one picked in the header, read apart from the company.
  // The page remounts this workspace when it changes, as for a company switch.
  const { selectedGstRegistration: gstRegistration, selectedGstRegistrationId: gstRegistrationId } = useActiveGstRegistration()
  const invoice = useSalesInvoiceForm(company, flow.createForm, gstRegistration)
  const { form, setErrors, reset } = invoice
  const { ledgers, banks, countries, products } = useInvoiceReferenceData(company.company_id)
  const { SellerStep: SellerDetails, BuyerStep: BuyerDetails, parties, validate } = flow

  const documentTypes = useMemo(() => flow.documentTypes(company), [flow, company])
  const allowedTypes = useMemo(
    () => documentTypes.filter((type) => type.enabled).map((type) => type.value),
    [documentTypes],
  )

  // The form as this document type has it - what it does not show cleared
  // (applicableForm): the figures, the preview and the saved document read
  // this, so nothing hidden can change a total or be saved.
  const applicable = useMemo(() => applicableForm(form), [form])
  const figures = useMemo(() => invoiceFigures(applicable), [applicable])
  const companyId = company.company_id
  const documentTypeValue = form.documentType
  const isInvoice = documentTypeValue === DOCUMENT_TYPE_INVOICE
  const profile = documentProfile(form)
  // A new company (Intelligere, or just fetched from Tally / another ERP) may
  // have no ledgers or products yet - said up front, read from the lists
  // already loaded (no request of its own).
  const masterData = masterDataReadiness({ ledgers, products, productsRequired: !profile.services })
  // A challan (or Inbound Challan): goods only - no GST, no ledgers to check, its own sheet and copies.
  const isChallanDoc = Boolean(profile.challan)
  // Purchase Invoice / Inbound Challan: no PDF made - the user's own file, uploaded when there is one.
  const uploadsFile = Boolean(profile.uploadsFile)
  // A sale (Sales Invoice, Credit Note, Debit Note) can be shared with its buyer's own company once saved.
  const sharesWithBuyer = parties.company === 'seller' && SHARED_DOCUMENT_TYPES.includes(form.documentType)
  // E-Way Bill ticked, on a type that has the setting - its own PDF goes up with the invoice's (makeDocumentPdfs).
  const makesEwayBill = profile.settings.includes('eWayBill') && Boolean(form.settings.eWayBill)
  const [documentFile, setDocumentFile] = useState(null)
  // Every type but a challan charges GST - listed, mapped and posted to ledgers.
  const chargesGst = profile.gst

  /* ---- the document number: a new round each time a document is saved ----
     (useDocumentNumbering: asked by Step 2's Next only - a save itself asks
     nothing; the next document asks at its own Step 2 Next) */
  const [numberingRound, setNumberingRound] = useState(0)
  const { applyDocumentDefaults } = invoice

  /* ---- the GST ledgers ----
     Every document that charges GST names, in gst_charges, the LEDGER each
     tax is posted to - so every type needs a real ledger for each tax and
     rate it charges. The GST mappings (invoice/document-mapping/) are the
     company's for its side - 'Sales Invoice' on a sale, 'Purchase Invoice'
     on a purchase - read once per company and side (shared cache) for every
     type that charges GST; ledgers are also matched by name. One rule,
     Utils/gstLedgers - the table, the preview, the check before saving and
     the saved gst_charges all read the same answer. */
  const mappingType = parties.company === 'seller' ? MAPPING_DOCUMENT_TYPE.SALES : MAPPING_DOCUMENT_TYPE.PURCHASE
  const mappings = useDocumentMappings(companyId, chargesGst ? mappingType : null)
  const ledgerMapping = chargesGst ? mappings.ledgerMapping : null

  /* ---- the buyer's earlier products - once the Buyer step is completed ---- */
  // The ledger side's (the buyer's on a sale, the supplier's on a purchase), once its step is completed.
  const [confirmedLedgerId, setConfirmedLedgerId] = useState(null)
  const buyerProducts = useBuyerProducts({ companyId, ledgerId: confirmedLedgerId, documentType: documentTypeValue })

  /* ---- what the company record held when last read or saved ---- */
  const [sellerBaseline, setSellerBaseline] = useState(() => ({
    seller: sellerFromCompany(company, gstRegistration),
    settings: settingsFromCompany(company, gstRegistration),
  }))

  /* ---- E-Invoice / E-Way Bill: authenticated before they tick ----
     Ticking one whose portal credentials the company record does not hold
     (both username and password) opens PortalAuthModal for THAT feature; the
     box ticks only once its own endpoint says so. Then tally/user-companies-list/
     is read again, and the box (and the baseline the Seller step's save
     compares against) follows the feature's flag as the company now has it.
     Each feature on its own - one never stands in for the other. The record
     read is always the latest `company` (the store's); a company switch
     remounts the workspace, so nothing of another company's carries over. */
  const dispatch = useDispatch()
  const { setField } = invoice
  const [portalAuth, setPortalAuth] = useState(null)
  const changeSetting = (key, checked) => {
    if (checked && needsPortalAuth(key) && !hasPortalCredentials(gstRegistration, key)) {
      setPortalAuth(key)
      return
    }
    setField(`settings.${key}`, checked)
  }
  const portalAuthenticated = async (key, reply) => {
    const { label } = PORTAL_AUTH[key]
    setPortalAuth(null)
    setField(`settings.${key}`, true)
    toast.success(reply?.msg || `${label} authenticated.`)
    let companies
    try {
      companies = await dispatch(fetchCompanies({ force: true })).unwrap()
    } catch {
      // The reload's own failure is shown by AppLayout; the authentication stands, so the box stays ticked.
      return
    }
    const latest = companies.find((entry) => String(entry.company_id) === String(companyId))
    if (!latest) return
    // The same GST registration, as the company now has it.
    const on = settingsFromCompany(latest, findGstRegistration(latest, registrationKey(gstRegistration)))[key]
    setField(`settings.${key}`, on)
    setSellerBaseline((previous) => ({ ...previous, settings: { ...previous.settings, [key]: on } }))
    if (!on) toast.info(`${label} is authenticated, but it is still off for this company. Tick it again to turn it on.`)
  }
  // A challan charges no GST - none is printed, checked or saved.
  const gst = useMemo(() => (chargesGst ? gstByRate(figures) : []), [chargesGst, figures])
  // The same entries, each with its ledger: the one for that rate (mapped,
  // else matched by name), else the tax's basic one, else none (`ledger`
  // null) - never a default.
  const gstLedgers = useMemo(
    () => resolveGstLedgers(gst, { ledgerMapping, ledgers: ledgers.named }),
    [gst, ledgerMapping, ledgers.named],
  )

  /* ---- can it be saved, as far as GST ledgers go? ----
     Only the taxes and rates this document charges are checked, and only
     once both lists are in - a list still loading, or one that failed, is
     not "no ledger". */
  const { retry: retryLedgers } = ledgers
  const { reload: reloadMappings } = mappings
  const gstCheck = useMemo(() => {
    const retry = () => {
      retryLedgers()
      reloadMappings()
    }
    if (gstLedgers.length === 0) return { status: 'ok', missing: [], retry }
    // The mappings count only where they are read (a type that charges GST).
    const mappingStatus = chargesGst ? mappings.status : 'ready'
    if (ledgers.status === 'failed' || mappingStatus === 'failed') return { status: 'failed', missing: [], retry }
    if (ledgers.status !== 'succeeded' || mappingStatus !== 'ready') return { status: 'loading', missing: [], retry }
    const missing = missingGstLedgers(gstLedgers)
    return { status: missing.length > 0 ? 'missing' : 'ok', missing, retry }
  }, [gstLedgers, chargesGst, ledgers.status, mappings.status, retryLedgers, reloadMappings])
  /* ---- an Other Charges ledger's SAC (Sales Invoice) ----
     Missing, it blocks the save either way; the ERP (the profile in the
     store) says what is offered - Add SAC on Intelligere, what to do in Tally
     on Tally. null until the profile says which. */
  // Both are writes - the SAC is added in Tally only with Send to Tally; without
  // it a Tally sub user adds it through the Intelligere API (useTallyWrite).
  const tallyWrite = useTallyWrite()
  const erp = tallyWrite.known ? (tallyWrite.toTally ? 'tally' : 'intelligere') : null
  const alterTallyLedger = useTallyLedgerAlter()
  const chargeSacRule = useMemo(() => (flow.chargeLedgerSac ? { erp } : null), [flow.chargeLedgerSac, erp])

  // The ledger party's currency when it is from another country - Procurement's rules and fields
  // (documentCurrency), on every document type: checked on that party's step, saved in
  // invoice_master_details, printed under the amount in words (a challan prints no money).
  const companyCurrency = useCompanyCurrency()
  const { countryList, companyCountry, loaded: countriesLoaded, currencies } = companyCurrency
  const currencyRules = useMemo(
    () => ({ countryList, companyCountry, loaded: countriesLoaded, currencies }),
    [countryList, companyCountry, countriesLoaded, currencies],
  )
  const checkCurrency = useCallback(
    (checked, found) => checkDocumentCurrency(checked, found, parties.ledger, currencyRules),
    [parties.ledger, currencyRules],
  )
  const currencyEntry = documentCurrencyParty(form, parties.ledger, currencyRules)
  // What is saved, and printed - null for a domestic party (or one with no rate yet).
  const documentCurrency = useMemo(() => documentCurrencyOf(applicable, parties.ledger, currencyRules), [applicable, parties.ledger, currencyRules])

  const context = useMemo(
    () => ({ allowedTypes, productsByKey: products.byKey, ledgersById: ledgers.byId, chargeSac: chargeSacRule, checkCurrency }),
    [allowedTypes, products.byKey, ledgers.byId, chargeSacRule, checkCurrency],
  )

  /* ---- the live preview ---- */
  // A saved logo / signature and the bank's payment QR from their own URL (nothing fetched); a picked file read from the disk.
  const logo = useFileDataUrl(form.seller.logo, { linked: true })
  const signature = useFileDataUrl(form.seller.signature, { linked: true })
  // A type with no bank or Payment QR field prints neither (applicable has them empty).
  const paymentQr = useFileDataUrl(applicable.document.paymentQr, { linked: true })
  const bank = banks.list.find((entry) => String(entry.id) === String(applicable.document.bankId)) ?? null
  // SKU codes are printed only for a company that manages SKUs.
  const showSku = useSkuManagement() === true
  // Its Customised Fields marked "invoice_description" - what a SKU's Description of Goods is made of (lineFromSku).
  const customFieldRows = useCustomFields().rows
  const descriptionFields = useMemo(() => (showSku ? invoiceDescriptionFields(customFieldRows) : []), [showSku, customFieldRows])

  const model = useMemo(
    () =>
      toInvoiceModel({
        form: applicable,
        figures,
        gst: gstLedgers,
        productsByKey: products.byKey,
        ledgersById: ledgers.byId,
        bank,
        images: { logo, signature, paymentQr },
        // A party from another country: its total in its currency, under the amount in words.
        currency: documentCurrency,
        baseCode: companyCurrency.base?.code ?? 'INR',
        showSku,
        descriptionFields,
      }),
    [applicable, figures, gstLedgers, products.byKey, ledgers.byId, bank, logo, signature, paymentQr, documentCurrency, companyCurrency.base, showSku, descriptionFields],
  )
  /* ---- the same document in the party's currency (documentCurrency's foreignCurrencyForm) ----
     A second calculation beside the one above, never in its place: saved as
     invoice_master_details.salling_currency_rate, and shown when the preview's
     currency toggle is on the party's currency. A challan prints no money. */
  const baseCode = companyCurrency.base?.code ?? 'INR'
  const foreign = useMemo(() => {
    const foreignForm = isChallanDoc ? null : foreignCurrencyForm(applicable, documentCurrency)
    if (!foreignForm) return null
    const foreignFigures = invoiceFigures(foreignForm)
    const foreignGst = resolveGstLedgers(chargesGst ? gstByRate(foreignFigures) : [], { ledgerMapping, ledgers: ledgers.named })
    return { form: foreignForm, figures: foreignFigures, gst: foreignGst }
  }, [isChallanDoc, applicable, documentCurrency, chargesGst, ledgerMapping, ledgers.named])
  const partyCurrencyName = documentCurrency ? (findCurrency(currencies, documentCurrency.currency)?.name ?? '') : ''
  const foreignModel = useMemo(
    () =>
      foreign
        ? toInvoiceModel({
            form: foreign.form,
            figures: foreign.figures,
            gst: foreign.gst,
            productsByKey: products.byKey,
            ledgersById: ledgers.byId,
            bank,
            images: { logo, signature, paymentQr },
            baseCode,
            // Every amount on this sheet is in the party's currency - said under the words, with the company-currency total.
            money: {
              code: documentCurrency.currency,
              name: partyCurrencyName,
              rate: documentCurrency.conversion_rate,
              base: baseCode,
              baseTotal: Math.round(figures.totalPaise) / 100,
            },
            showSku,
            descriptionFields,
          })
        : null,
    [foreign, products.byKey, ledgers.byId, bank, logo, signature, paymentQr, baseCode, documentCurrency, partyCurrencyName, figures.totalPaise, showSku, descriptionFields],
  )
  // The preview's currency toggle: what is SHOWN (and downloaded) only - nothing saved changes with it.
  // Until it is used, it follows Other Currency: the document in the currency it is entered in.
  const [previewInParty, setPreviewInParty] = useState(null)
  const shownModel = (previewInParty ?? Boolean(form.otherCurrency)) && foreignModel ? foreignModel : model

  /* ---- Other Currency: the Products step's amounts typed in the party's currency (documentCurrency) ----
     The step is given the form, its figures and its GST in that currency;
     what it types is kept as typed and in the company's currency. */
  const enteringForeign = Boolean(form.otherCurrency && documentCurrency)
  const { setField: setFormField, setFields: setFormFields, updateEntry: updateFormEntry, updateCharge: updateFormCharge } = invoice
  // By its values - the pair is worked out again with every change to the form; the actions stay the same while it does not change.
  const enteredCode = enteringForeign ? documentCurrency.currency : ''
  const enteredRate = enteringForeign ? documentCurrency.conversion_rate : null
  const entryActions = useMemo(
    () =>
      enteredCode
        ? foreignEntryActions(
            { setField: setFormField, setFields: setFormFields, updateEntry: updateFormEntry, updateCharge: updateFormCharge },
            { currency: enteredCode, conversion_rate: enteredRate },
          )
        : null,
    [enteredCode, enteredRate, setFormField, setFormFields, updateFormEntry, updateFormCharge],
  )
  const productsInvoice = entryActions ? foreignEntryInvoice(invoice, documentCurrency, entryActions) : invoice
  const entered = useMemo(() => {
    if (!enteringForeign) return null
    if (foreign) return { figures: foreign.figures, gst: foreign.gst }
    // A challan (no party-currency sheet): its figures in that currency all the same.
    const enteredFigures = invoiceFigures(foreignCurrencyForm(applicable, documentCurrency))
    return { figures: enteredFigures, gst: resolveGstLedgers(chargesGst ? gstByRate(enteredFigures) : [], { ledgerMapping, ledgers: ledgers.named }) }
  }, [enteringForeign, foreign, applicable, documentCurrency, chargesGst, ledgerMapping, ledgers.named])
  const enteredMoney = useMemo(() => (enteredCode ? moneyFormatter(enteredCode) : undefined), [enteredCode])
  const previewCurrencies = foreignModel
    ? {
        options: [
          { value: 'base', label: baseCode },
          { value: 'party', label: documentCurrency.currency },
        ],
        value: shownModel === foreignModel ? 'party' : 'base',
        onChange: (value) => setPreviewInParty(value === 'party'),
      }
    : null
  // A PDF of a model the preview is not showing - measured off screen (HistoryPdfJob), one at a time.
  const [pdfJob, setPdfJob] = useState(null)
  const pdfJobCount = useRef(0)
  const makeOffScreenPdf = (printable) =>
    new Promise((resolve, reject) => {
      pdfJobCount.current += 1
      setPdfJob({ id: pdfJobCount.current, model: printable, resolve, reject })
    }).finally(() => setPdfJob(null))

  // The preview's measured layout for the current model - what the PDF is drawn to.
  const layoutRef = useRef(null)
  const keepLayout = useCallback((layout) => {
    layoutRef.current = layout
  }, [])

  /* ---- steps ---- */
  const [stepIndex, setStepIndex] = useState(0)
  const step = INVOICE_STEPS[stepIndex]
  const lastStep = stepIndex === INVOICE_STEPS.length - 1
  const topRef = useRef(null)

  // Asked only by the Buyer step's Next (see next() below) - never on opening,
  // on a render, between other steps, or after a save.
  // Auto Increment's box changes only once the company's setting is saved (numbering.setAutoIncrement).
  const setAutoIncrement = useCallback((on) => setField('document.autoIncrement', on), [setField])
  const numbering = useDocumentNumbering({
    companyId,
    documentType: documentTypeValue,
    round: numberingRound,
    apply: applyDocumentDefaults,
    setAutoIncrement,
  })


  const goTo = (index) => {
    setStepIndex(index)
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  /** After the errors are drawn, the first field with one gets the focus. */
  const focusFirstError = () => {
    requestAnimationFrame(() => window.document.querySelector('[aria-invalid="true"]')?.focus())
  }

  /* ---- saving ---- */
  // 'idle' | 'step' | 'creating' | 'booking' | 'pdf' | 'uploading'
  const [phase, setPhase] = useState('idle')
  const busyRef = useRef(false)
  // { documentId, invoiceNo } once the document exists and only its PDF is still to go.
  const [saved, setSaved] = useState(null)
  // The PDF (or own file) the last finished save uploaded - what Download PDF saves: { bytes, fileName } | { file }.
  const [savedPdf, setSavedPdf] = useState(null)
  // What a save, once done, keeps for the updates after it: { prefillFrom, keptIds, stockBody } (see SAVED, IT STAYS OPEN).
  const afterSaveRef = useRef(null)

  /* ---- History's Edit ----
     `editing` is the saved document being edited ({ documentId, documentNo })
     or null for a new one; `pendingEdit` a record waiting for the lists it is
     read against. A new Edit replaces whatever was in the form - nothing of
     the previous document is kept. */
  const [editing, setEditing] = useState(null)
  const [pendingEdit, setPendingEdit] = useState(null)
  const [seenEditRequest, setSeenEditRequest] = useState(null)

  /* ---- Prefill From ----
     `prefilledFrom` - the source the form was last filled from ({ documentFrom,
     documentIds }), what prefill_from records; `pendingPrefill` a record waiting
     for the lists it is read against, as an Edit's does. */
  const [prefilledFrom, setPrefilledFrom] = useState(null)
  const [pendingPrefill, setPendingPrefill] = useState(null)
  // A prefillRequest waiting for the lists it is read against (see the note at the top).
  const [pendingRequest, setPendingRequest] = useState(null)
  const [seenPrefillRequest, setSeenPrefillRequest] = useState(null)
  const professionalSale = isAccountingProfessionalType(useSelector(selectUserType)) && parties.company === 'seller'
  const { known: userTypeKnown } = useModuleVisibility()
  const offersPrefill = parties.company !== 'seller' || (userTypeKnown && !professionalSale)
  const prefill = useDocumentPrefill({
    companyId,
    documentType: documentTypeValue,
    enabled: offersPrefill && !saved && !editing && !pendingEdit,
    onDocument: (record, source) => setPendingPrefill({ record, source }),
    onClear: () => {
      setPendingPrefill(null)
      setPrefilledFrom(null)
    },
  })
  const { clear: clearPrefill } = prefill

  /* ---- a Sales Order's stock ----
     `procurement` - the saved order's purchasing. `bookingAsk` - the booking
     modal, open while a save waits for its answer (bookingAnswer: the
     quantities chosen, or null - closed); `bookedRef` the quantities last
     chosen, for a booking that was refused. `inventoryDetails` - { documentId,
     documentNo, stock } from the last Sales Order's PDF save, for Inventory Details. */
  const inventoryAccess = useInventoryAccess()
  // A NEW Sales Order of a company with Inventory Management books its stock - an update only when its product
  // lines changed (productLinesChanged), booked again the same way (the backend replaces the order's booking).
  const booksInventory = documentTypeValue === SALES_ORDER && inventoryAccess.full && (!editing || productLinesChanged(applicable.lines, editing.savedLines))
  // { documentId, documentNo, items } while its lines are being booked; stockAnswer settles the save's step 2b.
  const [stockAsk, setStockAsk] = useState(null)
  const stockAnswer = useRef(null)
  const procurement = useProcurement({ companyId })
  const bookingAnswer = useRef(null)
  const bookedRef = useRef(null)
  const [bookingAsk, setBookingAsk] = useState(null)
  const [inventoryDetails, setInventoryDetails] = useState(null)
  const [inventoryOpen, setInventoryOpen] = useState(false)
  /**
   * The saved order as its purchasing needs it - taken as it is saved, since
   * the form is cleared once its PDF is. Its date (DD/MM/YYYY, as the request
   * for quotation's Word file shows it) and the company asking - the active
   * company's own details - are for that file.
   */
  const orderSnapshot = (documentId, documentNo) => {
    const own = sellerFromCompany(company, gstRegistration)
    return {
      documentId,
      documentNo,
      documentDate: formatDate(form.document.invoiceDate, '').replace(/-/g, '/'),
      companyName: company.comp_name,
      buyer: { name: own.name, address: own.address, gstin: own.gstin, phone: own.phone, email: own.email },
      lines: applicable.lines,
      productsByKey: products.byKey,
      booked: null,
      // The GST registration the order is saved under - its requirement and request for quotation send it.
      registrationId: gstRegistrationId,
    }
  }
  /** Opens the booking modal - its answer: { items, booked } on OK, null when closed. */
  const askBooking = (documentNo, initialBooked) =>
    new Promise((resolve) => {
      bookingAnswer.current = resolve
      setBookingAsk({ documentNo, initialBooked })
    })
  const settleBooking = (answer) => {
    const resolve = bookingAnswer.current
    bookingAnswer.current = null
    setBookingAsk(null)
    resolve?.(answer)
  }
  // Nothing of a booking outlives the workspace.
  useEffect(
    () => () => {
      bookingAnswer.current?.(null)
      stockAnswer.current?.('paused')
    },
    [],
  )
  /**
   * The saved purchase's lines booked into warehouses (step 2b) - 'booked'
   * once the last is saved; 'skipped' when it has no product to book. A line
   * whose product is no longer in the product list is left out, and said so.
   */
  const bookStock = (documentId, documentNo, lines = applicable.lines) => {
    const { items, unmatched } = stockBookingItems({ lines, productsByKey: products.byKey })
    if (unmatched.length > 0) toast.warning(`Not in the product list, so not booked into a warehouse: ${unmatched.join(', ')}.`)
    if (items.length === 0) return Promise.resolve('skipped')
    return new Promise((resolve) => {
      stockAnswer.current = resolve
      setStockAsk({ documentId, documentNo, items })
    })
  }
  /**
   * The saved order booked with the quantities chosen (step 2b) - 'booked', or
   * 'paused' when the server refuses it (its message shown; the order stays saved).
   */
  const sendBooking = async (documentId, { items, booked }) => {
    const body = buildBookingBody({ companyName: company.comp_name, documentId, items, booked })
    // Every goods line is sent, also one no warehouse holds; an order of services only has nothing to book.
    if (body.products.length > 0) {
      try {
        // The registration the order was just saved under (the workspace is remounted on a switch).
        const reply = await bookInventory(body, gstRegistrationId)
        toast.success(reply?.msg || 'The stock was booked.')
      } catch (failure) {
        toast.error(failure.message || 'The stock could not be booked.')
        return 'paused'
      }
    }
    procurement.bookingConfirmed(booked)
    return 'booked'
  }

  /* ---- order products - the party's orders, after Step 2 ---- */
  const ledgerParty = form[parties.ledger]
  const orders = useOrderProducts({
    companyId,
    documentType: documentTypeValue,
    partyKey: ledgerParty.ledgerId,
    // The ticked rows' one shared Reference No. / Date go into the document's; rows that differ leave them as
    // they are - on a Challan, every order's go in (orderReferences).
    onCheckedChange: (rows) => {
      const { referenceNo, referenceDate } =
        documentTypeValue === DOCUMENT_TYPE_CHALLAN
          ? orderReferences(rows)
          : { referenceNo: orderReference(rows), referenceDate: orderReferenceDate(rows) }
      if (referenceNo) setField('document.referenceNo', referenceNo)
      // Several orders' dates never stay beside other Reference Nos. than their own.
      if (referenceDate || (referenceNo && isDateText(form.document.referenceDate))) setField('document.referenceDate', referenceDate)
    },
  })
  // A NEW Purchase Invoice / Inbound Challan books its stock after it is created - not one prefilled from an Inbound Challan (needsStockBooking).
  const booksStock = needsStockBooking({ documentType: documentTypeValue, orderSource: orders.source, inventory: inventoryAccess.full, editing: Boolean(editing) })
  // One being edited books again only the lines its edit changed, once updated (see the note at the top).
  const rebooksStock = Boolean(editing) && needsStockRebooking({ documentType: documentTypeValue, prefillFrom: editing.prefillFrom, inventory: inventoryAccess.full })
  /**
   * Prefill From's order source (Challan from a Sales Order, Purchase Invoice
   * from an Inbound Challan, Inbound Challan from an Outbound Purchase Order)
   * as prefill_from records it: the source type, and the document_id of each
   * of its documents a line was taken from (each line's `order`) - null when
   * none is chosen or no line came from one.
   */
  const orderPrefillFrom = () => {
    if (!orders.source) return null
    const documentIds = []
    applicable.lines.forEach((line) => {
      const id = activeOrderOf(line)?.documentId
      if (id === null || id === undefined || String(id).trim() === '') return
      if (!documentIds.some((known) => String(known) === String(id))) documentIds.push(id)
    })
    return documentIds.length > 0 ? { documentFrom: orders.source, documentIds } : null
  }
  // A NEW Challan / Sales Invoice with nothing in Prefill From takes its stock out before it is created - and a
  // saved one being edited: nothing in its own prefill_from (as sent, or as the server keeps it - savedSourceOf),
  // or a skuWarehouseSummary saved (needsChallanStock) - on Update, only when its product lines changed.
  const takesChallanStock = needsChallanStock({
    documentType: documentTypeValue,
    inventory: inventoryAccess.full,
    prefilled: editing ? Boolean(savedSourceOf(editing.prefillFrom)) : Boolean(orders.source || prefill.sourceType || prefilledFrom),
    savedStock: editing?.stockSummary ?? null,
  })
  // { rows, entered, documentNo } while the modal is open; challanStockAnswer settles the save's wait for it;
  // challanStockFor - { lines, body }: the lines whose stock was chosen, and what is taken out (null - nothing to take).
  const [challanStockAsk, setChallanStockAsk] = useState(null)
  const challanStockAnswer = useRef(null)
  const challanStockFor = useRef(null)
  // Editing: { lines, answer } - the POST for these lines (its promise), which an Update asked again for the
  // same lines reads (the modal closed, a refused update) - with no second POST for them.
  const challanStockRows = useRef(null)
  // The Edit press (or the save it stays open after) whose stock refs are its own - once each.
  const challanStockOpened = useRef(null)
  // The lines - and, editing, which document - the stock is chosen for.
  const linesTaken = JSON.stringify([editing?.documentId ?? null, applicable.lines.map((line) => [line.productKey, line.skuValue, line.quantity])])
  /** The stock summary of the lines as they are - the rows to take from. */
  const readChallanStock = () => {
    if (editing && challanStockRows.current?.lines === linesTaken) return challanStockRows.current.answer
    const { body, items } = buildStockSummaryRequest({ companyName: company.comp_name, lines: applicable.lines, productsByKey: products.byKey })
    if (body.length === 0) return Promise.resolve([])
    const answer = getStockSummary(body, gstRegistrationId).then((reply) => readStockSummary(reply, items))
    if (editing) challanStockRows.current = { lines: linesTaken, answer }
    return answer
  }
  /**
   * The Challan's stock to take out (POST, the modal) - the body of what is taken out (sent as the
   * document's skuWarehouseSummary); null - nothing to take; false - not saved. Editing: the modal
   * starts with the saved skuWarehouseSummary's quantities, counted back into the stock (withSavedStock);
   * a new Challan: with its quantities worked out (allocateStock).
   */
  const takeChallanStock = async (documentNo) => {
    let rows
    try {
      rows = await readChallanStock()
    } catch (failure) {
      // Refused - the next Update Challan asks again.
      challanStockRows.current = null
      toast.error(failure.message || 'The stock could not be read.')
      return false
    }
    if (rows.length === 0) return null
    const ask = editing?.stockSummary ? withSavedStock(rows, editing.stockSummary) : { rows, entered: editing ? {} : allocateStock(rows) }
    return new Promise((resolve) => {
      challanStockAnswer.current = resolve
      setChallanStockAsk({ ...ask, documentNo, autoFilled: !editing, canSkip: Boolean(editing && !editing.stockSummary) })
    })
  }
  const settleChallanStock = (taken) => {
    const resolve = challanStockAnswer.current
    challanStockAnswer.current = null
    setChallanStockAsk(null)
    resolve?.(taken)
  }
  // Nor does a Challan's wait for its stock.
  useEffect(
    () => () => {
      challanStockAnswer.current?.(false)
    },
    [],
  )
  // A document opened for editing starts with nothing chosen - once per Edit press. Nothing is read as it
  // opens: the stock summary only on an Update whose product lines changed (stockLinesUnchanged).
  useEffect(() => {
    if (!editing || challanStockOpened.current === editing) return
    challanStockOpened.current = editing
    challanStockFor.current = null
    challanStockRows.current = null
  }, [editing])

  if (editRequest && editRequest !== seenEditRequest) {
    setSeenEditRequest(editRequest)
    setPendingEdit(editRequest.record)
    setEditing(null)
    setSaved(null)
    setSavedPdf(null)
    setPreviewInParty(null)
    setStepIndex(0)
    setPendingPrefill(null)
    setPrefilledFrom(null)
    clearPrefill()
  }
  const listsSettled = ![ledgers.status, products.status, banks.status].some((status) => status === 'idle' || status === 'loading')
  if (pendingPrefill && listsSettled) {
    const { record, source } = pendingPrefill
    setPendingPrefill(null)
    // Still a source this type allows (the type may have changed while it loaded).
    if (prefill.sources.includes(source.documentType)) {
      invoice.prefill(
        formPrefilledFrom(record, form, {
          createForm: flow.createForm,
          company,
          registration: gstRegistration,
          parties,
          ledgers,
          products: products.list,
          banks: banks.list,
          countries: { countryNames: getCountries(countries.data), stateNamesOf: (country) => getStates(countries.data, country) },
        }),
      )
      setPrefilledFrom({ documentFrom: source.documentType, documentIds: [source.documentId] })
      // Another party may be in the form now: its earlier products wait for its step again.
      setConfirmedLedgerId(null)
    }
  }
  if (pendingEdit && listsSettled) {
    const record = pendingEdit
    const loaded = formFromSavedDocument(record, {
      createForm: flow.createForm,
      company,
      registration: gstRegistration,
      parties,
      ledgers,
      products: products.list,
      banks: banks.list,
      countries: { countryNames: getCountries(countries.data), stateNamesOf: (country) => getStates(countries.data, country) },
      // A ship_to / dispatch_from saved empty is never "Same as ..." - only one that matches its party.
      sameAsWhenUnsaved: false,
      editing: true,
    })
    invoice.load(loaded)
    setEditing({
      // Each line as loaded, with its saved product_id - what a purchase's update keeps (stockBooking).
      savedLines: savedLinesOf(record.product_data, loaded.lines),
      // The record's own document_id (business-document-history) - what the PUT names.
      documentId: record.document_id,
      documentNo: String(record.document_no ?? '').trim() || String(objectDocumentNo(record) ?? ''),
      // Where it was prefilled from, as saved - an update keeps it.
      prefillFrom: readPrefillFrom(record.prefill_from),
      // A Challan's stock taken out, as saved - null when it has none (edited as before).
      stockSummary: readSavedStockSummary(record.skuWarehouseSummary),
    })
    setPendingEdit(null)
    setConfirmedLedgerId(null)
    setDocumentFile(null)
  }
  if (prefillRequest && prefillRequest !== seenPrefillRequest) {
    setSeenPrefillRequest(prefillRequest)
    setPendingRequest(prefillRequest)
    setStepIndex(0)
  }
  if (pendingRequest && listsSettled && !pendingEdit && !editing && !saved) {
    const { documentType, build } = pendingRequest
    setPendingRequest(null)
    if (!allowedTypes.includes(documentType)) {
      toast.error(`${documentType} is not available for this company.`)
    } else {
      const { record, warnings = [] } = build({ ledgers, products: products.list })
      setPendingPrefill(null)
      setPrefilledFrom(null)
      clearPrefill()
      invoice.prefill(
        formPrefilledFrom(record, { ...form, documentType }, {
          createForm: flow.createForm,
          company,
          registration: gstRegistration,
          parties,
          ledgers,
          products: products.list,
          banks: banks.list,
          countries: { countryNames: getCountries(countries.data), stateNamesOf: (country) => getStates(countries.data, country) },
        }),
      )
      setConfirmedLedgerId(null)
      setDocumentFile(null)
      warnings.forEach((warning) => toast.warning(warning))
    }
  }

  /**
   * The Seller and Buyer steps write back to where their details live, on
   * Next, and only when something changed - on a sale:
   *
   *   Seller   PUT  tally/user-companies-list/   the company - as FormData
   *                                              when a Seller Logo / Signature
   *                                              was picked (companyFilesOf)
   *   Buyer    PUT  tally/create-ledger/         the buyer's ledger
   *
   * (a purchase the other way round - `flow.parties`). A failed save keeps
   * the user on the step (the message is the backend's own); nothing is sent
   * while typing. Completing the ledger's step is also what lets that
   * ledger's earlier products be loaded. Once either save succeeds, the
   * company list (tally/user-companies-list/ - companySlice) is read again, so
   * every screen has the company as it is now; nothing sent, nothing read.
   */
  const refreshCompanies = () => {
    // Its own failure is shown by AppLayout; the step was saved either way.
    dispatch(fetchCompanies({ force: true })).catch(() => {})
  }
  const saveStep = async () => {
    if (step.key === STEP_OF_PARTY[parties.company]) {
      const details = form[parties.company]
      // Branch fields go to the selected GST registration, company fields to the company (splitCompanyUpdate).
      const target = { company, registration: gstRegistration }
      const payload = buildCompanyUpdatePayload(companyId, { seller: details, settings: form.settings }, sellerBaseline, target)
      const files = companyFilesOf(details, sellerBaseline.seller)
      if (!payload && !files) return true
      await saveSellerCompany(files ? buildCompanyFilesUpdate(companyId, payload, files) : payload)
      setSellerBaseline({ seller: { ...details }, settings: { ...form.settings } })
      refreshCompanies()
      return true
    }

    if (step.key === STEP_OF_PARTY[parties.ledger]) {
      const party = form[parties.ledger]
      const ledger = ledgers.byId.get(party.ledgerId)
      if (!ledger) return false
      const lists = {
        countryNames: getCountries(countries.data),
        stateNamesOf: (country) => getStates(countries.data, country),
      }
      const payload = buildBuyerLedgerPayload(companyId, ledger, party, buyerFromLedger(ledger, party.ledgerId, lists))
      if (payload) {
        // A Tally user's ledger is changed in Tally, as the Ledger Form does -
        // the API update would have the backend send Tally India for the
        // country (see useTallyLedgerAlter). The EXE finds it by its GUID.
        // Only while the footer's Tally check found this company connected -
        // otherwise nothing is sent to Tally, and the API update alone saves it.
        if (tallyWrite.toTally && textOf(ledger.ledger_guid) && isTallyConnectedFor(company.comp_name)) {
          if (!(await alterTallyLedger(company.comp_name, { ...payload, ledger_guid: ledger.ledger_guid }))) return false
        } else {
          await saveBuyerLedger(payload)
        }
        // The list is read again, so the next comparison is against what was saved.
        ledgers.retry()
        refreshCompanies()
      }
      setConfirmedLedgerId(getLedgerId(ledger))
      return true
    }

    return true
  }

  const next = async () => {
    if (busyRef.current) return
    const found = validate(form, context, step.key)
    if (Object.keys(found).length > 0) {
      setErrors((previous) => ({ ...previous, ...found }))
      toast.error('Please correct the highlighted fields.')
      focusFirstError()
      return
    }

    busyRef.current = true
    setPhase('step')
    try {
      if (await saveStep()) {
        // Step 2's Next is the one moment the document number is asked for -
        // for the type chosen on Step 1 (a repeat for the same type asks nothing).
        // (Never while editing - the document keeps the number it was saved under.)
        if (step.key === INVOICE_STEP.BUYER && !editing) numbering.request()
        // ...and the party's order numbers, for a type that takes order products - buyer_id as the save sends it.
        // (A type that chooses its source keeps the party for when one is chosen - Prefill From.)
        if (step.key === INVOICE_STEP.BUYER && (orders.source || orders.choices.length > 0)) {
          const ledger = ledgers.byId.get(ledgerParty.ledgerId)
          orders.request(getLedgerId(ledger) ?? ledgerParty.ledgerId)
        }
        goTo(stepIndex + 1)
      }
    } catch (failure) {
      toast.error(failure.message)
    } finally {
      busyRef.current = false
      setPhase('idle')
    }
  }

  // Another module's type names itself in its profile (label).
  const documentType = profile.label ? { label: profile.label } : findDocumentType(form.documentType)
  const busy = phase !== 'idle'
  const locked = busy || Boolean(saved) || Boolean(pendingEdit)
  const fileNameFor = (invoiceNo) => documentPdfFileName(documentType?.label, invoiceNo)

  /* ---- the E-Way Bill PDF ----
     With E-Way Bill ticked (Sales Invoice, Credit Note, Debit Note - the types
     that have the setting), the save's PDF step makes the E-Way Bill PDF right
     after the invoice's, and nothing is sent unless BOTH are made. The two then
     go up together in ONE save-document-pdf/ request - { id, file,
     e_way_bill_pdf }. A failed upload's retry sends the same two again, once;
     a failed PDF step makes both again. Without E-Way Bill: the invoice's PDF
     alone, as always. */
  const makeDocumentPdfs = (copies) => async () => {
    // Always in the company's currency - drawn off screen while the preview shows the party's.
    const invoice = shownModel === model ? await makeInvoicePdf(model, layoutRef, isChallanDoc ? copies : undefined) : await makeOffScreenPdf(model)
    if (!makesEwayBill) return invoice
    try {
      return { invoice, ewayBill: await makeEwayBillPdf(model, form.documentType) }
    } catch (failure) {
      throw new Error(`The E-Way Bill PDF could not be generated: ${failure.message}`, { cause: failure })
    }
  }
  const uploadDocumentPdfs = (invoiceNo) => (documentId, pdfs) =>
    pdfs instanceof Uint8Array
      ? saveDocumentPdf(documentId, pdfs, fileNameFor(invoiceNo))
      : saveDocumentPdf(documentId, pdfs.invoice, fileNameFor(invoiceNo), {
          bytes: pdfs.ewayBill,
          fileName: documentPdfFileName('E-Way Bill', invoiceNo),
        })

  /**
   * Download PDF (beside Save, once saved): the very PDF the last finished
   * save uploaded - the invoice's (an E-Way Bill's goes up with it, but is
   * not this) - or, a type that uploads its own file, that file as chosen.
   */
  const downloadSaved = async () => {
    if (!savedPdf) return
    try {
      if (savedPdf.file) downloadTextFile(savedPdf.file.name, savedPdf.file, savedPdf.file.type || 'application/octet-stream')
      // Shown in the party's currency: that sheet's PDF, drawn from the preview (the one saved is the company's currency).
      else if (shownModel !== model) await saveToDisk(await makeInvoicePdf(shownModel, layoutRef), savedPdf.fileName.replace(/(\.pdf)?$/i, `-${shownModel.money.code}.pdf`))
      else await saveToDisk(savedPdf.bytes, savedPdf.fileName)
    } catch (failure) {
      console.error('[Sales Invoice] PDF download failed:', failure)
      toast.error(`The PDF could not be downloaded: ${failure.message}`)
    }
  }

  /** The saved record as the server keeps it (one read, by its id) - null when it could not be read. */
  const readSavedRecord = async (documentId) => {
    try {
      const rows = await getPrefillDocumentDetails([{ documentId, documentNo: '' }])
      return rows.find((row) => String(row.document_id) === String(documentId)) ?? null
    } catch (failure) {
      console.warn('[Sales Invoice] The saved document could not be read back:', failure)
      return null
    }
  }

  /** The outcome of a save attempt, in words - and what is kept for a retry, or for the updates after it (`after`). */
  const report = ({ outcome, saved: keep, error, uploaded, reply, pdfBytes }, invoiceNo, after = null) => {
    const what = `${documentType?.label ?? 'Document'} ${invoiceNo}`
    // What goes with the document: its PDF (and its E-Way Bill PDF), or (a type that uploads its own) the file chosen.
    const attachment = uploadsFile ? 'file' : makesEwayBill ? 'PDFs' : 'PDF'
    const retry = uploadsFile ? 'Retry Upload' : 'Retry PDF'
    switch (outcome) {
      case SAVE_OUTCOME.DONE:
        // Over the user's role limit: waiting for approval, not saved - nothing here to go on editing.
        if (keep?.approval) {
          toast.info(`${what} is over your limit. It is sent to ${keep.approval.role || 'a higher role'} for approval - see History > Approvals.`)
          startNew()
          onDocumentSaved?.()
          return
        }
        toast.success(
          `${what} ${editing ? 'updated' : 'saved'}${uploadsFile && !uploaded ? '.' : makesEwayBill ? ', with its PDF and E-Way Bill PDF.' : `, with its ${attachment}.`}`,
        )
        // A Sales Order's PDF save answers with its stock - kept for Inventory Details.
        if (documentTypeValue === SALES_ORDER && reply?.stock && typeof reply.stock === 'object')
          setInventoryDetails({ documentId: keep?.documentId ?? null, documentNo: invoiceNo, stock: reply.stock })
        // Its purchasing goes on from that stock (only an order whose booking is done or skipped waits for it).
        if (documentTypeValue === SALES_ORDER && keep?.documentId != null) procurement.stockArrived(keep.documentId, reply?.stock ?? null)
        bookedRef.current = null
        challanStockFor.current = null
        // It stays open, as it is - the document being edited now, so the next Save updates it (SAVED, IT STAYS OPEN).
        // Its stock is read only when an Update with changed product lines asks for it.
        setEditing({ ...after, documentId: keep.documentId, documentNo: invoiceNo, afterSave: true })
        setSaved(null)
        if (uploaded && pdfBytes) {
          setSavedPdf(
            uploadsFile
              ? { file: pdfBytes }
              : { bytes: pdfBytes instanceof Uint8Array ? pdfBytes : pdfBytes.invoice, fileName: fileNameFor(invoiceNo) },
          )
        }
        setPrefilledFrom(null)
        clearPrefill()
        orders.clearSource()
        onDocumentSaved?.()
        return
      case SAVE_OUTCOME.CREATE_FAILED:
        // Nothing was saved - every value is still in the form.
        toast.error(error.message)
        return
      case SAVE_OUTCOME.NO_DOCUMENT_ID:
        toast.error('The server did not return the saved document. Please check before saving again.')
        return
      case SAVE_OUTCOME.BOOKING_PAUSED:
        // The order is saved, its booking refused; its stock (and so its PDF) waits for Book Inventory or Skip booking.
        setSaved(keep)
        toast.info(`${what} is saved, but its inventory could not be booked. Press Book Inventory to try again - or Skip booking.`)
        return
      case SAVE_OUTCOME.PDF_FAILED:
        console.error('[Sales Invoice] PDF generation failed:', error)
        setSaved(keep)
        // An outdated page (a new release since it was opened) cannot make it - Retry PDF would fail the same way.
        toast.error(
          `${what} was ${editing ? 'updated' : 'saved'}, but its PDF could not be generated: ${error.message} ${
            needsReload(error) ? 'After reloading, open it from History and press Update to make its PDF.' : 'Press Retry PDF.'
          }`,
        )
        return
      case SAVE_OUTCOME.UPLOAD_FAILED:
        console.error(`[Sales Invoice] ${attachment} upload failed:`, error)
        setSaved(keep)
        toast.error(`${what} was ${editing ? 'updated' : 'saved'}, but its ${attachment} could not be uploaded: ${error.message} Press ${retry}.`)
        return
      default:
    }
  }

  /**
   * Everything a new document is checked for before it is saved - the form,
   * then a ledger for every GST tax it charges. False (and the problem shown,
   * its step opened) when it cannot be saved yet.
   */
  const readyToSave = () => {
    const found = validate(form, context)
    if (Object.keys(found).length > 0) {
      setErrors(found)
      const at = errorStep(found)
      if (at >= 0 && at !== stepIndex) goTo(at)
      toast.error('Some details need attention before the document can be saved.')
      focusFirstError()
      return false
    }

    // Every GST tax and rate it charges must have a ledger - none is ever assumed.
    if (gstCheck.status !== 'ok') {
      const productsStep = INVOICE_STEPS.findIndex((entry) => entry.key === INVOICE_STEP.PRODUCTS)
      if (stepIndex !== productsStep) goTo(productsStep)
      toast.error(
        gstCheck.status === 'missing'
          ? missingGstTypes(gstCheck.missing)
              .map(
                (type) =>
                  `${type.tax} ledger is missing (needed for ${type.rates.map((rate) => `${type.tax} ${rateText(rate)}%`).join(', ')}). Please create the required ${type.tax} ledger before creating this invoice.`,
              )
              .join(' ')
          : gstCheck.status === 'loading'
            ? 'The GST ledgers are still being checked. Please save again in a moment.'
            : 'The GST ledgers could not be checked. Press Retry, then save.',
      )
      return false
    }
    return true
  }

  /* ---- a challan's copies ----
     Save Challan first asks which copies to print. They go into ONE PDF for
     the ONE saved document - choosing three never saves three challans. A
     Retry PDF prints the same copies again (`copiesRef`). */
  const [copyDialog, setCopyDialog] = useState({ open: false, copies: ALL_COPIES })
  const copiesRef = useRef(ALL_COPIES)

  /** The Save button: a challan asks for its copies first (once the form is fine); anything else saves. */
  const onSaveClick = () => {
    if (busyRef.current) return
    if (isChallanDoc && !saved && !uploadsFile) {
      if (readyToSave()) setCopyDialog((previous) => ({ ...previous, open: true }))
      return
    }
    save(copiesRef.current)
  }

  const save = async (copies = ALL_COPIES, { skipBooking = false } = {}) => {
    if (busyRef.current) return
    busyRef.current = true
    copiesRef.current = copies

    try {
      let request = null
      // A document that already exists needs only its PDF - nothing is checked or created again.
      if (!saved) {
        if (!readyToSave()) return

        const dispatch = effectiveDispatch(form)
        const shipping = effectiveShipping(form)
        request = buildInvoiceSaveRequest({
          // Only what this type has - nothing hidden is saved.
          form: applicable,
          figures,
          // Each with the real ledger it is posted to - gst_charges is keyed by it.
          gstCharges: gstLedgers.map((entry) => ({ ...entry, rateText: rateText(entry.rate) })),
          company,
          dispatch: { ...dispatch, stateCode: stateCodeOf(dispatch.state) },
          shipping: { ...shipping, stateCode: stateCodeOf(shipping.state) },
          invoiceNo: invoiceNumberOf(form.document),
          ledgersById: ledgers.byId,
          banks: banks.list,
          productsByKey: products.byKey,
          lineVariantOf: lineVariant,
          // The ledger side is the buyer_id saved - the buyer on a sale, the supplier on a purchase.
          partyLedgerId: applicable[parties.ledger].ledgerId,
          rules: {
            goodsOnly: isChallanDoc,
            pricedLines: Boolean(profile.pricedLines),
            pricedOrderLines: Boolean(profile.pricedOrderLines),
            invoiceRef: showsDocumentField(form, 'challanInvoiceNo'),
            challanType: showsDocumentField(form, 'challanType'),
            deliveryDays: showsDocumentField(form, 'deliveryDays'),
          },
          chargeLedgerSac: Boolean(flow.chargeLedgerSac),
          currency: documentCurrency,
          // The same document in that currency - saved as invoice_master_details.salling_currency_rate.
          foreign: foreign
            ? {
                form: foreign.form,
                figures: foreign.figures,
                gstCharges: foreign.gst.map((entry) => ({ ...entry, rateText: rateText(entry.rate) })),
                baseCurrency: baseCode,
              }
            : null,
          prefillFrom: editing
            ? editing.prefillFrom
            : buildPrefillFrom(prefilledFrom && prefill.sources.includes(prefilledFrom.documentFrom) ? prefilledFrom : orderPrefillFrom()),
        })
        afterSaveRef.current = { prefillFrom: request.prefillFrom, keptIds: {}, stockBody: null }
      }

      const invoiceNo = saved?.invoiceNo ?? request.invoiceNo
      // A new Sales Order's stock is chosen BEFORE it is created (or, saved with
      // its booking refused, again before only the booking is sent). Closed -
      // nothing is created, nothing sent.
      let booking = null
      if (booksInventory && !skipBooking && (!saved || saved.booked === false)) {
        setPhase('booking')
        booking = await askBooking(invoiceNo, saved ? bookedRef.current : null)
        if (!booking) return
        bookedRef.current = booking.booked
      }
      // A new Challan / Sales Invoice with no Prefill From (or one being edited): its stock out of the warehouses
      // chosen first - once for these lines - and sent with it (skuWarehouseSummary), also when a create or update
      // that failed is tried again. Edited with its product lines as saved (stockLinesUnchanged): no modal and no
      // skuWarehouseSummary - each line goes under its own product_id, so the update keeps it and the stock it took.
      if (!saved && takesChallanStock && editing && stockLinesUnchanged(applicable.lines, editing.savedLines)) {
        request = { ...request, lines: request.lines.map((line) => ({ ...line, savedLineId: keptLineId(line, editing.savedLines) })) }
        afterSaveRef.current.keptIds = Object.fromEntries(applicable.lines.map((line) => [line.id, keptLineId(line, editing.savedLines)]))
      } else if (!saved && takesChallanStock) {
        if (challanStockFor.current?.lines !== linesTaken) {
          setPhase('booking')
          const taken = await takeChallanStock(invoiceNo)
          if (taken === false) return
          challanStockFor.current = { lines: linesTaken, body: taken }
        }
        if (challanStockFor.current?.body) request = { ...request, skuWarehouseSummary: challanStockFor.current.body }
        afterSaveRef.current.stockBody = challanStockFor.current?.body ?? null
      }
      // An edited purchase: the lines kept as saved go under their product_id; the rest are booked once updated.
      const rebookLines = rebooksStock ? applicable.lines.filter((line) => !keptLineId(line, editing.savedLines)) : []
      if (request && rebooksStock) {
        request = { ...request, lines: request.lines.map((line) => ({ ...line, savedLineId: keptLineId(line, editing.savedLines) })) }
        afterSaveRef.current.keptIds = Object.fromEntries(applicable.lines.map((line) => [line.id, keptLineId(line, editing.savedLines)]))
      }
      // A type that uploads its own file: sent again only when another was chosen since the last one went up.
      const fileToSend = uploadsFile && savedPdf?.file && savedPdf.file === documentFile ? null : documentFile
      const result = await runSaveWorkflow({
        // A retry of a type that uploads its own file sends the file chosen NOW (it may have been replaced).
        // (`booked` kept, so a retry never books the stock again.)
        saved: uploadsFile && saved ? { documentId: saved.documentId, invoiceNo: saved.invoiceNo, booked: saved.booked } : saved,
        invoiceNo,
        // Editing: the saved document is updated (PUT, its document_id) - never a new one made.
        createDocument: () => (editing ? updateBusinessDocument(editing.documentId, request) : createBusinessDocument(request)),
        // A new Sales Order with Inventory Management (or one edited with changed product lines): booked with the
        // quantities chosen, before the PDF (or skipped, as asked).
        book: booksInventory
          ? (documentId) => {
              procurement.orderSaved(orderSnapshot(documentId, invoiceNo))
              if (!booking) {
                procurement.bookingSkipped()
                return Promise.resolve('skipped')
              }
              return sendBooking(documentId, booking)
            }
          : booksStock
            ? (documentId) => bookStock(documentId, invoiceNo)
            : rebooksStock
              ? (documentId) => bookStock(documentId, invoiceNo, rebookLines)
              : null,
        // Purchase Invoice / Inbound Challan: the chosen file, or none - never a PDF made from the form.
        makePdf: uploadsFile ? () => fileToSend : makeDocumentPdfs(copies),
        uploadPdf: uploadsFile
          ? (documentId, file) => saveDocumentFile(documentId, file)
          : uploadDocumentPdfs(invoiceNo),
        onStage: setPhase,
      })
      // The document exists (created now or before): the product list read again (inventory/product/) for its new stock.
      if (result.saved) products.retry()
      // A new sale, saved with its PDF: offered for sharing with its buyer's company (after the form is cleared).
      const shareCheck =
        result.outcome === SAVE_OUTCOME.DONE && !editing && sharesWithBuyer
          ? {
              documentId: result.saved.documentId,
              documentNo: invoiceNo,
              documentType: form.documentType,
              buyerName: applicable.buyer.name,
              buyerGstin: applicable.buyer.gstin,
            }
          : null
      // Saved: what its updates need, for it stays open (SAVED, IT STAYS OPEN) - read back only where the form lacks it.
      let after = null
      if (result.outcome === SAVE_OUTCOME.DONE) {
        const { prefillFrom, keptIds, stockBody } = afterSaveRef.current ?? { prefillFrom: {}, keptIds: {}, stockBody: null }
        const rebooks = needsStockRebooking({ documentType: documentTypeValue, prefillFrom, inventory: inventoryAccess.full })
        const challanStock = needsChallanStock({ documentType: documentTypeValue, inventory: inventoryAccess.full, prefilled: Boolean(savedSourceOf(prefillFrom)) })
        const record = rebooks || challanStock ? await readSavedRecord(result.saved.documentId) : null
        after = {
          prefillFrom,
          // Its lines' ids now - what the next Update keeps a line (and its stock) under.
          // A Sales Order: its lines as saved (no read needed) - the next Update books again only when they change.
          savedLines: rebooks || challanStock
            ? savedLinesAfterSave(record?.product_data, applicable.lines, keptIds)
            : documentTypeValue === SALES_ORDER
              ? savedLinesOf(null, applicable.lines)
              : {},
          stockSummary: record ? readSavedStockSummary(record.skuWarehouseSummary) : readSavedStockSummary(stockBody),
        }
      }
      report(result, invoiceNo, after)
      if (shareCheck) offerSharing(shareCheck)
    } finally {
      busyRef.current = false
      setPhase('idle')
    }
  }

  /* ---- sharing with the buyer's company ----
     Once a NEW sale is saved (PDF and all), its buyer's name is looked for
     among the companies on Intelligere (tally/AllCompanyList/ - findBuyerCompany:
     case and spacing aside, never this company). Found, ShareInvoiceModal asks
     whether to share it; only its OK sends anything. One offer at a time. */
  const [shareOffer, setShareOffer] = useState(null)
  const offerSharing = async (saved) => {
    let list
    try {
      list = await getAllCompanies()
    } catch (failure) {
      // No list, no offer - the document itself is saved.
      console.warn('[Sales Invoice] The company list for sharing could not be read:', failure)
      return
    }
    const match = findBuyerCompany(list, { buyerName: saved.buyerName, buyerGstin: saved.buyerGstin, ownCompanyId: companyId })
    if (match) setShareOffer((current) => current ?? { ...saved, companyId, company: match })
  }

  /**
   * Leaves a saved document whose PDF did not go up (or the one being
   * edited, or one finished - New Document), and starts a fresh one: the
   * whole module as it opens, with nothing of the last order kept - its
   * purchasing, and its Inventory Details notice.
   */
  const startNew = () => {
    procurement.reset()
    setInventoryOpen(false)
    setInventoryDetails(null)
    bookedRef.current = null
    challanStockFor.current = null
    setSaved(null)
    setSavedPdf(null)
    setPreviewInParty(null)
    setEditing(null)
    setPendingEdit(null)
    setDocumentFile(null)
    setPendingPrefill(null)
    setPrefilledFrom(null)
    clearPrefill()
    orders.clearSource()
    reset()
    // That document used its number: the next one is asked for at Step 2.
    setNumberingRound((round) => round + 1)
    goTo(0)
  }

  const createAction = useModuleAction('create')
  const saveAction = useModuleAction(editing ? 'edit' : 'create')
  const saveWord = `${editing ? 'Update' : 'Save'} ${isInvoice ? 'Invoice' : (documentType?.label ?? 'Document')}`
  // A saved Sales Order whose booking was refused: Save books it.
  const bookingPending = Boolean(saved) && saved.booked === false
  const retryWord = uploadsFile ? 'Retry Upload' : 'Retry PDF'
  const saveLabel = {
    creating: 'Saving...',
    booking: 'Booking inventory...',
    pdf: uploadsFile ? 'Saving...' : 'Generating PDF...',
    uploading: uploadsFile ? 'Uploading file...' : 'Uploading PDF...',
  }[phase] ?? (bookingPending ? 'Book Inventory' : saved ? retryWord : saveWord)

  const stepProps = { invoice, disabled: locked }

  // The purchasing of the order Inventory Details shows - none for an order updated, or another order.
  const purchasing = Boolean(inventoryDetails) && procurement.order !== null && String(procurement.order.documentId) === String(inventoryDetails.documentId)
  const purchaseNote = !purchasing
    ? ''
    : {
        [PROCUREMENT_STATE.REQUIREMENTS_LOADING]: procurement.machine.error ? 'Its purchase requirements could not be calculated.' : 'Calculating its purchase requirements...',
        [PROCUREMENT_STATE.NO_PURCHASE_REQUIRED]: 'No purchase is needed.',
        [PROCUREMENT_STATE.QUOTATION_SUCCESS]: 'A request for quotation is sent.',
      }[procurement.state] ?? (QUOTATION_STATES.includes(procurement.state) ? 'A request for quotation is under way.' : '')

  return (
    <div ref={topRef} className="scroll-mt-4 space-y-3">
      {pdfJob ? <HistoryPdfJob key={pdfJob.id} job={pdfJob} /> : null}
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        {/* ---------------- The form - half the width ---------------- */}
        <section aria-label="Document form" className={`@container min-w-0 space-y-3 ${COMPACT_CONTROLS}`}>
          <Card className="border-border/70 py-2.5 shadow-sm">
            <CardContent className="px-3">
              <Stepper steps={INVOICE_STEPS} current={stepIndex} onStepClick={goTo} disabled={busy} />
            </CardContent>
          </Card>

          <MasterDataNotice readiness={masterData} />

          {pendingEdit ? (
            <InlineAlert>Loading {String(pendingEdit.document_no ?? '').trim() || 'the document'} for editing...</InlineAlert>
          ) : null}
          {bookingPending ? (
            <InlineAlert
              action={
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" disabled={busy || !saveAction.allowed} onClick={() => save(copiesRef.current)}>
                    Book Inventory
                  </Button>
                  <Button type="button" variant="outline" size="sm" disabled={busy || !saveAction.allowed} onClick={() => save(copiesRef.current, { skipBooking: true })}>
                    Skip booking
                  </Button>
                </div>
              }
            >
              {saved.invoiceNo} is saved (document {saved.documentId}), but its inventory could not be booked - its PDF is made once it is (or once you skip booking). It will not be saved a second time.
            </InlineAlert>
          ) : saved ? (
            <InlineAlert
              action={
                <Button type="button" variant="outline" size="sm" icon={FilePlus} title={createAction.title} disabled={busy || !createAction.allowed} onClick={() => startNew()}>
                  Start new
                </Button>
              }
            >
              {saved.invoiceNo} is saved (document {saved.documentId}), but its {uploadsFile ? 'file' : 'PDF'} is not uploaded yet. Press{' '}
              {retryWord} - the document will not be saved a second time.
            </InlineAlert>
          ) : null}

          {step.key === INVOICE_STEP.SELLER ? (
            <>
              <DocumentTypeCard {...stepProps} documentTypes={documentTypes} locked={Boolean(saved) || Boolean(editing)} prefill={offersPrefill ? prefill : null} orderSource={offersPrefill ? orders : null} fullWidth={professionalSale} />
              <SellerDetails {...stepProps} ledgers={ledgers} countries={countries} onSettingChange={changeSetting} />
            </>
          ) : null}
          {step.key === INVOICE_STEP.BUYER ? <BuyerDetails {...stepProps} ledgers={ledgers} countries={countries} /> : null}
          {/* The ledger party's step (a sale's buyer, a purchase's supplier): Other Currency, once the party is chosen. */}
          {step.key === (parties.ledger === 'seller' ? INVOICE_STEP.SELLER : INVOICE_STEP.BUYER) && currencyEntry ? (
            <PartyCurrencyCard
              {...stepProps}
              entry={currencyEntry}
              partyKey={parties.ledger}
              currency={companyCurrency}
              // A challan carries goods, not money - saved with a total of 0, so none is converted.
              totalPaise={isChallanDoc ? 0 : figures.totalPaise}
            />
          ) : null}
          {step.key === INVOICE_STEP.DOCUMENT && orders.source ? (
            <OrderProducts orders={orders} partyLabel={parties.ledger === 'buyer' ? 'buyer' : 'supplier'} disabled={locked} />
          ) : null}
          {step.key === INVOICE_STEP.DOCUMENT ? (
            <DocumentStep {...stepProps} banks={banks} numbering={numbering} numberLocked={Boolean(saved) || Boolean(editing)} />
          ) : null}
          {step.key === INVOICE_STEP.PRODUCTS && enteringForeign ? (
            <p className="text-sm text-muted-foreground" data-testid="entered-currency-note">
              Rates, charges, discount and TCS are entered in <span className="font-semibold text-foreground">{documentCurrency.currency}</span> (1{' '}
              {documentCurrency.currency} = {documentCurrency.conversion_rate} {baseCode}).
            </p>
          ) : null}
          {step.key === INVOICE_STEP.PRODUCTS ? (
            <ProductsStep
              {...stepProps}
              // Other Currency: everything in the currency it is entered in (see above).
              invoice={productsInvoice}
              figures={entered ? entered.figures : figures}
              formatMoney={enteredMoney}
              products={products}
              ledgers={ledgers}
              mappings={mappings}
              gstLedgers={entered ? entered.gst : gstLedgers}
              gstCheck={gstCheck}
              buyerProducts={buyerProducts}
              orders={orders}
              partyLabel={parties.ledger === 'buyer' ? 'buyer' : 'supplier'}
              showMapping={chargesGst}
              mappingType={mappingType}
              // Sales Invoice and its other documents only - not Purchase Invoice.
              productLookup={parties.company === 'seller'}
              descriptionFields={descriptionFields}
              chargeSac={
                chargeSacRule
                  ? {
                      erp,
                      companyId,
                      // The SAC is on the ledger now: the list is read again, and the charge's error goes.
                      onSaved: async (chargeId) => {
                        await ledgers.retry()
                        setErrors((previous) =>
                          Object.fromEntries(Object.entries(previous).filter(([key]) => key !== `charges.${chargeId}.ledgerId`)),
                        )
                      },
                    }
                  : null
              }
            />
          ) : null}
          {step.key === INVOICE_STEP.PRODUCTS && !saved ? (
            <GstLedgerCheck
              check={gstCheck}
              companyId={companyId}
              companyName={company.comp_name}
              disabled={locked}
              onOpenMapping={() => {
                invoice.setField('gstLedgerMapping', true)
                topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
            />
          ) : null}

          {/* A saved Sales Order's stock - just above Download PDF. */}
          {inventoryDetails && !saved ? (
            // Not a problem - a notice, in the brand's colour (InlineAlert is for what went wrong).
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-brand/30 bg-brand-soft px-2.5 py-2 text-xs text-brand" role="status" data-testid="inventory-details-notice">
              <Boxes className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                {inventoryDetails.documentNo} is saved - see its products&apos; stock.{purchaseNote ? ` ${purchaseNote}` : ''}
              </span>
              <Button type="button" size="sm" onClick={() => setInventoryOpen(true)}>
                Inventory Details
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Dismiss inventory details"
                onClick={() => {
                  setInventoryDetails(null)
                  procurement.reset()
                }}
              >
                Dismiss
              </Button>
            </div>
          ) : null}

          {/* ---------------- Previous / Next / Save ---------------- */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" icon={ArrowLeft} disabled={stepIndex === 0 || busy} onClick={() => goTo(stepIndex - 1)}>
                Previous
              </Button>
              {/* Leaves the document being edited, unsaved, for a new one - or, saved here, for the next one. */}
              {editing && !saved ? (
                editing.afterSave ? (
                  <Button type="button" variant="outline" icon={FilePlus} title={createAction.title} disabled={busy || !createAction.allowed} onClick={() => startNew()}>
                    New Document
                  </Button>
                ) : (
                  <Button type="button" variant="outline" icon={X} disabled={busy} onClick={() => startNew()}>
                    Cancel Edit
                  </Button>
                )
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* The latest saved version's PDF - not while its update's PDF is still to go up. Never on a
                  Purchase Invoice (its PDF stays in Purchase Invoice History). */}
              {savedPdf && !saved && documentTypeValue !== PURCHASE_DOCUMENT_TYPE_INVOICE ? (
                <Button type="button" variant="outline" icon={Download} disabled={busy} onClick={downloadSaved}>
                  {savedPdf.file && !/\.pdf$/i.test(savedPdf.file.name) ? 'Download File' : 'Download PDF'}
                </Button>
              ) : null}
              {lastStep || saved ? (
                <Button type="button" variant="secondary" icon={saved ? RefreshCw : Save} loading={busy} title={saveAction.title} disabled={Boolean(pendingEdit) || !saveAction.allowed} onClick={onSaveClick}>
                  {saveLabel}
                </Button>
              ) : (
                <Button type="button" icon={ArrowRight} loading={phase === 'step'} disabled={busy} onClick={next}>
                  Next
                </Button>
              )}
            </div>
          </div>
        </section>

        {/* ---------------- The live invoice - the other half ---------------- */}
        <aside
          aria-label="Document preview"
          className="min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm h-[75vh] lg:sticky lg:top-3 lg:h-[calc(100dvh-9rem)]"
        >
          {uploadsFile ? (
            // No PDF from the form for this type: the user's own document, chosen here and uploaded on save.
            <DocumentFileUpload file={documentFile} onChange={setDocumentFile} disabled={busy} />
          ) : (
            // Its PDF is downloaded beside Save, once saved - the preview itself offers no download.
            <InvoicePreview model={shownModel} onLayout={keepLayout} disabled={busy} currencies={previewCurrencies} />
          )}
        </aside>
      </div>

      {/* ---------------- Save Challan: which copies to print ---------------- */}
      <Modal
        open={copyDialog.open}
        onOpenChange={(open) => setCopyDialog((previous) => ({ ...previous, open }))}
        title={saveWord}
        description="The challan is saved once; each copy ticked is printed in its PDF under its own heading."
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCopyDialog((previous) => ({ ...previous, open: false }))}>
              Cancel
            </Button>
            <Button
              type="button"
              icon={Save}
              disabled={copyDialog.copies.length === 0 || !saveAction.allowed}
              onClick={() => {
                const copies = ALL_COPIES.filter((value) => copyDialog.copies.includes(value))
                setCopyDialog((previous) => ({ ...previous, open: false }))
                save(copies)
              }}
            >
              {saveWord}
            </Button>
          </div>
        }
      >
        <div className="space-y-2.5" role="group" aria-label="Challan copies">
          {CHALLAN_COPIES.map((copy) => (
            <CheckboxField
              key={copy.value}
              id={`challan-copy-${copy.value}`}
              label={copy.label}
              checked={copyDialog.copies.includes(copy.value)}
              onCheckedChange={(checked) =>
                setCopyDialog((previous) => ({
                  ...previous,
                  copies: checked ? [...new Set([...previous.copies, copy.value])] : previous.copies.filter((value) => value !== copy.value),
                }))
              }
            />
          ))}
          {copyDialog.copies.length === 0 ? <p className="text-xs text-destructive">Choose at least one copy.</p> : null}
        </div>
      </Modal>

      {shareOffer ? <ShareInvoiceModal offer={shareOffer} onClose={() => setShareOffer(null)} /> : null}

      {/* A new Challan's stock, taken out before it is saved - mounted only while the save waits for it. */}
      {challanStockAsk ? (
        <ChallanStockModal
          rows={challanStockAsk.rows}
          initialEntered={challanStockAsk.entered}
          autoFilled={challanStockAsk.autoFilled}
          companyName={company.comp_name}
          documentNo={challanStockAsk.documentNo}
          onDone={(body) => settleChallanStock(body)}
          onSkip={challanStockAsk.canSkip ? () => settleChallanStock(null) : null}
          onClose={() => settleChallanStock(false)}
        />
      ) : null}
      {/* A saved purchase's stock, line by line - mounted only while a save waits for it. */}
      {stockAsk ? (
        <StockBookingModal
          items={stockAsk.items}
          documentId={stockAsk.documentId}
          documentNo={stockAsk.documentNo}
          onDone={() => {
            const resolve = stockAnswer.current
            stockAnswer.current = null
            setStockAsk(null)
            resolve?.('booked')
          }}
        />
      ) : null}
      {/* A new Sales Order's stock - mounted afresh each time a save asks, so nothing typed for one reaches another. */}
      {bookingAsk ? (
        <InventoryBookingModal
          open
          lines={applicable.lines}
          productsByKey={products.byKey}
          companyId={companyId}
          documentNo={bookingAsk.documentNo}
          initialBooked={bookingAsk.initialBooked}
          onConfirm={(items, booked) => settleBooking({ items, booked })}
          onClose={() => settleBooking(null)}
        />
      ) : null}
      <InventoryDetailsModal
        stock={inventoryOpen ? inventoryDetails?.stock : null}
        documentNo={inventoryDetails?.documentNo}
        procurement={purchasing ? procurement : null}
        onClose={() => setInventoryOpen(false)}
      />

      {/* Mounted only while a feature is being authenticated - its username and password go with it. */}
      {portalAuth ? (
        <PortalAuthModal key={portalAuth} setting={portalAuth} companyId={companyId} onAuthenticated={portalAuthenticated} onClose={() => setPortalAuth(null)} />
      ) : null}
    </div>
  )
}
