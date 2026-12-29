/**
 * The routing table of the whole application.
 *
 * ------------------------------------------------------------------
 * How routing works, in three sentences
 * ------------------------------------------------------------------
 * 1. <BrowserRouter> (added in main.jsx) watches the address bar.
 * 2. <Routes> looks at the current URL and picks the ONE <Route> that
 *    matches best.
 * 3. That <Route>'s `element` is rendered on screen. No page reload
 *    happens - React just swaps the component.
 *
 * ------------------------------------------------------------------
 * Two kinds of page in this app
 * ------------------------------------------------------------------
 * BARE pages (login, register, 404) fill the whole window on their own.
 *
 * SHELL pages (dashboard, and everything built from here on) are wrapped
 * in <AppLayout>, which draws the header, sidebar and footer around them.
 * They are written as CHILD routes of a parent route whose element is the
 * layout - so the shell is declared once and every page inside it inherits
 * the whole thing. To give a new page the shell, add one <Route> line in
 * that block; there is nothing to change in the page itself.
 *
 * ------------------------------------------------------------------
 * The map for this project
 * ------------------------------------------------------------------
 *   /                  ->  sends you to /login
 *   /login             ->  Login.jsx                    (bare)
 *   /register          ->  Register.jsx                 (bare)
 *   /register/:referralBy -> Register.jsx, from a referral link  (bare)
 *   /forgot-password   ->  ForgotPassword.jsx           (bare)
 *   /dashboard         ->  Dashboard.jsx - the module grid   (inside the shell)
 *   /dashboard/bank-details    ->  BankDetailsPage.jsx   (inside the shell)
 *   /dashboard/company-details ->  ModulePlaceholder     (inside the shell)
 *   /dashboard/ledger-details  ->  LedgerDetailsPage.jsx (inside the shell)
 *   /dashboard/inventory-details -> InventoryDetailsPage.jsx (inside the shell)
 *   /dashboard/balance-sheet   ->  BalanceSheetPage.jsx  (inside the shell)
 *   /modules/<key>     ->  one per PRODUCT_MODULES entry; its real page, or
 *                          ComingSoonPage until built    (inside the shell)
 *   /payment           ->  PaymentPage                  (inside the shell)
 *   /paymentsuccess    ->  PaymentStatusPage - Cashfree's return_url   (inside the shell)
 *   /payment/status    ->  PaymentStatusPage, the same page            (inside the shell)
 *   /payment/premium-feature -> PremiumRechargePage, from the Dashboard (inside the shell)
 *   /sub-users/create  ->  CreateSubUser                (inside the shell)
 *   /migrate-data      ->  MigrateDataPage              (inside the shell)
 *   /profile           ->  Profile.jsx                  (inside the shell)
 *   /issue             ->  ReportIssue.jsx              (inside the shell)
 *   anything else      ->  NotFound.jsx    (inside the shell when signed in,
 *                                           bare when signed out)
 *
 * ------------------------------------------------------------------
 * Why the 404 appears twice below
 * ------------------------------------------------------------------
 * A wrong URL should not throw a signed-in user out of the app: the header
 * and sidebar stay put, so they can carry on with one click. A signed-out
 * visitor has no shell to keep - showing them a header and an empty sidebar
 * would only suggest they are logged in when they are not.
 *
 * So the "*" route is written in both blocks, and exactly ONE of them exists
 * at a time - the `signedIn` check below decides which. Two live wildcards
 * would be a tie for React Router to break, and this way there is nothing to
 * break: the router only ever sees one.
 */

import { Navigate, Route, Routes, useLocation } from 'react-router-dom'

import AppLayout from '@/Components/Layout/AppLayout'
import { PRODUCT_MODULES } from '@/Constants/dashboardModules'
import { CREATE_SUB_USER_LINK, MIGRATE_DATA_LINK, PAYMENT_LINK } from '@/Constants/navigation'
import { ROUTES } from '@/Constants/routes'
import useIsLoggedIn from '@/Hooks/useIsLoggedIn'
import ForgotPassword from '@/Modules/Auth/Pages/ForgetPassword'
import Login from '@/Modules/Auth/Pages/Login'
import Register from '@/Modules/Auth/Pages/Register'
import BalanceSheetPage from '@/Modules/BalanceSheet/Pages/BalanceSheetPage'
import B2BCndnPage from '@/Modules/B2BCNDN/Pages/B2BCndnPage'
import BankStatementPage from '@/Modules/BankStatement/Pages/BankStatementPage'
import Dashboard from '@/Modules/Dashboard/Pages/Dashboard'
import BankDetailsPage from '@/Modules/Dashboard/Pages/BankDetailsPage'
import CompanyDetailsPage from '@/Modules/Dashboard/Pages/CompanyDetailsPage'
import InventoryDetailsPage from '@/Modules/Dashboard/Pages/InventoryDetailsPage'
import LedgerDetailsPage from '@/Modules/Dashboard/Pages/LedgerDetailsPage'
import AmountDistributionPage from '@/Modules/AmountDistribution/Pages/AmountDistributionPage'
import BusinessHealthPage from '@/Modules/BusinessHealth/Pages/BusinessHealthPage'
import ChequePrintingPage from '@/Modules/ChequePrinting/Pages/ChequePrintingPage'
import DocuVaultPage from '@/Modules/DocuVault/Pages/DocuVaultPage'
import JournalVoucherPage from '@/Modules/JournalVoucher/Pages/JournalVoucherPage'
import MigrateDataPage from '@/Modules/MigrateData/Pages/MigrateDataPage'
import PayableReceivablePage from '@/Modules/PayableReceivable/Pages/PayableReceivablePage'
import PaymentPage from '@/Modules/Payment/Pages/PaymentPage'
import PaymentStatusPage from '@/Modules/Payment/Pages/PaymentStatusPage'
import PremiumRechargePage from '@/Modules/Payment/Pages/PremiumRechargePage'
import ProcurementPage from '@/Modules/Procurement/Pages/ProcurementPage'
import Profile from '@/Modules/Profile/Pages/Profile'
import ComingSoonPage from '@/Modules/Misc/Pages/ComingSoonPage'
import GstComparePage from '@/Modules/GstCompare/Pages/GstComparePage'
import PurchaseInvoicePage from '@/Modules/PurchaseInvoice/Pages/PurchaseInvoicePage'
import SalesEntriesPage from '@/Modules/SalesEntries/Pages/SalesEntriesPage'
import SalesInvoicePage from '@/Modules/SalesInvoice/Pages/SalesInvoicePage'
import CreateSubUser from '@/Modules/SubUser/Pages/CreateSubUser'
import NotFound from '@/Modules/Misc/Pages/NotFound'
import ReportIssue from '@/Modules/Support/Pages/ReportIssue'
import ModuleRouteGate from '@/Routes/ModuleRouteGate'
import VendorLoginPage from '@/Modules/VendorPortal/Pages/VendorLoginPage'
import VendorPortalPage from '@/Modules/VendorPortal/Pages/VendorPortalPage'

/**
 * The real page of each product module that has one, by its key in
 * PRODUCT_MODULES. A module missing from here gets the Coming Soon page.
 *
 * TO BUILD A MODULE: import its page above and add one line, e.g.
 *   'gst-compare': GstComparePage,
 * then set its status to AVAILABLE in Constants/dashboardModules. Its route,
 * sidebar row and card already exist.
 */
const PRODUCT_MODULE_PAGES = {
  'Bank Statement': BankStatementPage,
  'Sales Invoice': SalesInvoicePage,
  'Sales Entries': SalesEntriesPage,
  'B2B/CNDN': B2BCndnPage,
  'Purchase Invoice': PurchaseInvoicePage,
  'GST Compare': GstComparePage,
  'Payable Receivable': PayableReceivablePage,
  'Amount Distribution': AmountDistributionPage,
  'Cheque Printing': ChequePrintingPage,
  'Business Health Indicators': BusinessHealthPage,
  'Journal Voucher': JournalVoucherPage,
  'Procurement Automation': ProcurementPage,
  DocuVault: DocuVaultPage,
}

/**
 * The bare domain. A vendor's emails link here too: the bid invitation as it
 * is, and the password reset page with ?email=...&pass=... on the end - that
 * one is sent on to the vendor login, query and all, which signs it in.
 */
function RootRedirect() {
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  if (params.get('email') && params.get('pass')) return <Navigate to={{ pathname: ROUTES.VENDOR_LOGIN, search }} replace />
  return <Navigate to={ROUTES.LOGIN} replace />
}

export default function AppRoutes() {
  // The project's existing session check, read as a value so these routes
  // follow the user in and out - see Hooks/useIsLoggedIn.
  const signedIn = useIsLoggedIn()

  return (
    <Routes>
      {/* ---------- Landing ----------
          Someone typing just the domain has not asked for any page in
          particular, so we forward them to the login screen.

          `replace` swaps the current history entry instead of adding one.
          Without it, pressing Back would take you to "/", which would
          bounce you forward to /login again - a Back button that does
          nothing. */}
      <Route path={ROUTES.ROOT} element={<RootRedirect />} />

      {/* ---------- Auth pages ----------
          Deliberately OUTSIDE the layout below: there is no sidebar to show
          to someone who has not signed in yet. */}
      <Route path={ROUTES.LOGIN} element={<Login />} />
      <Route path={ROUTES.REGISTER} element={<Register />} />
      {/* The referral link lands here. Same page - it just arrives with the
          inviter's uuid in the URL, which Register reads and sends on. */}
      <Route path={ROUTES.REGISTER_WITH_REFERRAL} element={<Register />} />
      <Route path={ROUTES.FORGOT_PASSWORD} element={<ForgotPassword />} />

      {/* ---------- The vendor portal ----------
          Outside the app shell as well: a vendor is not an app user, and its
          session (Modules/VendorPortal/vendorSession) is not the app's. */}
      <Route path={ROUTES.VENDOR_LOGIN} element={<VendorLoginPage />} />
      <Route path={ROUTES.VENDOR_PORTAL} element={<VendorPortalPage />} />

      {/* ---------- Pages inside the app shell ----------
          This parent <Route> has no `path` of its own - it exists only to
          wrap its children in <AppLayout>. Each child below is rendered
          into the <Outlet /> inside that layout.

          TODO: wrap this parent in a route guard that checks isLoggedIn()
          from Services/Auth/tokenService, so these pages cannot be opened by
          typing the URL while signed out. */}
      <Route element={<AppLayout />}>
        <Route path={ROUTES.DASHBOARD} element={<Dashboard />} />

        {/* ---- The dashboard modules ----
            All four are built. A new one starts on the shared placeholder,
            <ModulePlaceholder moduleKey="..." />, which looks its module up
            in Constants/dashboardModules and shows Coming Soon for it.
            Inventory Details has tabs of its own, and its unbuilt tabs show
            Coming Soon inside the page - see InventoryDetails. */}
        <Route path={ROUTES.BANK_DETAILS} element={<BankDetailsPage />} />
        <Route path={ROUTES.COMPANY_DETAILS} element={<CompanyDetailsPage />} />
        <Route path={ROUTES.LEDGER_DETAILS} element={<LedgerDetailsPage />} />
        <Route path={ROUTES.INVENTORY_DETAILS} element={<InventoryDetailsPage />} />
        <Route path={ROUTES.BALANCE_SHEET} element={<BalanceSheetPage />} />

        {/* ---- The product modules ----
            One route per PRODUCT_MODULES entry, at /modules/<key>, generated
            from that list so a new module needs no line here. A module the
            user's type is denied goes back to the dashboard (ModuleRouteGate). */}
        {PRODUCT_MODULES.map(({ key, name, icon, path }) => {
          const Page = PRODUCT_MODULE_PAGES[key]
          return (
            <Route
              key={key}
              path={path}
              element={
                <ModuleRouteGate moduleKey={key}>
                  {Page ? <Page /> : <ComingSoonPage title={name} icon={icon} />}
                </ModuleRouteGate>
              }
            />
          )
        })}

        {/* ---- Account pages ---- */}
        <Route path={PAYMENT_LINK.path} element={<PaymentPage />} />
        <Route path={ROUTES.PAYMENT_SUCCESS} element={<PaymentStatusPage />} />
        <Route path={ROUTES.PAYMENT_STATUS} element={<PaymentStatusPage />} />
        <Route path={ROUTES.PREMIUM_PAYMENT} element={<PremiumRechargePage />} />
        <Route path={CREATE_SUB_USER_LINK.path} element={<CreateSubUser />} />
        <Route path={MIGRATE_DATA_LINK.path} element={<MigrateDataPage />} />

        <Route path={ROUTES.PROFILE} element={<Profile />} />
        <Route path={ROUTES.ISSUE} element={<ReportIssue />} />
        {/* Add new signed-in pages here - they get header/sidebar/footer. */}

        {/* The 404 of a signed-in user. Being a child of this parent is the
            whole point: it is rendered into the <Outlet /> of AppLayout, so
            the header, sidebar and footer stay exactly where they were. */}
        {signedIn && <Route path="*" element={<NotFound />} />}
      </Route>

      {/* ---------- Catch-all ----------
          "*" matches any URL none of the routes above claimed, so a typed
          or stale link shows a friendly page instead of a blank screen.

          This is the signed-OUT one: outside the block above, so it fills the
          window on its own with no app shell around it. Keep it last: it is
          the fallback. */}
      {!signedIn && <Route path="*" element={<NotFound />} />}
    </Routes>
  )
}
