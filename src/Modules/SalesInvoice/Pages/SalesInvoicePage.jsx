import { AlertCircle, Building2, Lock } from 'lucide-react'
import { useDispatch, useSelector } from 'react-redux'
import { Link } from 'react-router-dom'

import { ListSkeleton, RetryButton, StateMessage } from '@/Components/Common/DataList'
import { Button } from '@/Components/ui/button'
import { Card, CardContent } from '@/Components/ui/card'
import { ROUTES } from '@/Constants/routes'
import { DOCUMENT_TYPE_INVOICE } from '@/Constants/salesInvoice'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import { registrationKey } from '@/Services/Company/gstRegistrationService'
import SalesInvoiceScreen from '@/Modules/SalesInvoice/Components/SalesInvoiceScreen'
import { isAccountingProfessionalType } from '@/Services/Auth/accessService'
import { hasSalesInvoiceModule } from '@/Services/Invoice/salesInvoiceService'
import { fetchCompanies, selectActiveGstRegistration, selectCompanyError, selectCompanyStatus } from '@/Store/Slices/companySlice'
import { selectUserType } from '@/Store/Slices/profileSlice'

/**
 * /modules/Sales Invoice - the Sales Invoice module.
 *
 * Who gets in is the active company's record from tally/user-companies-list/
 * (already in the store - nothing is fetched for it here):
 *
 *   still loading                    a skeleton - no answer is assumed
 *   no active company                pick one in the header first
 *   "Sales Invoice" not in its       the module is not part of this
 *   active_modules                   company's plan, with the way to Payment
 *   otherwise                        the screen - Create Document or History
 *
 * Which document types the company may make (premium_modules) is decided
 * inside the screen, per type - see getDocumentTypeAccess.
 */

/** Voucher's options: the usual vouchers, and AI Voucher - invoice files read by the AI as Sales Invoices. */
const SALES_VOUCHERS = Object.freeze({ aiVoucher: DOCUMENT_TYPE_INVOICE })
/** An Accounting Professional's: the Sales Invoice vouchers alone, so no choice of type is shown. */
const PROFESSIONAL_SALES_VOUCHERS = Object.freeze({ ...SALES_VOUCHERS, types: Object.freeze([DOCUMENT_TYPE_INVOICE]) })

function Frame({ children }) {
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <h1 className="text-xl font-semibold text-brand sm:text-2xl">Sales Invoice</h1>
      <Card className="border-border/70">
        <CardContent className="px-4">{children}</CardContent>
      </Card>
    </div>
  )
}

export default function SalesInvoicePage() {
  const dispatch = useDispatch()
  const { activeCompany, activeCompanyId } = useActiveCompany()
  // The selected GST registration's key - the document's company side is that branch.
  const gstKey = registrationKey(useSelector(selectActiveGstRegistration))
  const status = useSelector(selectCompanyStatus)
  const error = useSelector(selectCompanyError)
  const vouchers = isAccountingProfessionalType(useSelector(selectUserType)) ? PROFESSIONAL_SALES_VOUCHERS : SALES_VOUCHERS

  // A reload of the company list (the header's Refresh) keeps the screen - and
  // the invoice being typed - as long as the company is still there.
  if ((status === 'idle' || status === 'loading') && !activeCompany) {
    return (
      <Frame>
        <ListSkeleton rows={6} />
      </Frame>
    )
  }

  if (status === 'failed' && !activeCompany) {
    return (
      <Frame>
        <StateMessage
          icon={AlertCircle}
          tone="error"
          title="Could not load your companies"
          action={<RetryButton onClick={() => dispatch(fetchCompanies({ force: true }))} />}
        >
          {error}
        </StateMessage>
      </Frame>
    )
  }

  if (!activeCompany) {
    return (
      <Frame>
        <StateMessage icon={Building2} title="No company selected">
          Choose the company to invoice from in the header, then come back here.
        </StateMessage>
      </Frame>
    )
  }

  if (!hasSalesInvoiceModule(activeCompany)) {
    return (
      <Frame>
        <StateMessage
          icon={Lock}
          title="Sales Invoice is not active for this company"
          action={
            <Button asChild variant="secondary">
              <Link to={ROUTES.PAYMENT}>View plans</Link>
            </Button>
          }
        >
          {activeCompany.comp_name} does not have the Sales Invoice module. Ask the account owner, or add it to the
          company&apos;s plan.
        </StateMessage>
      </Frame>
    )
  }

  // A switch of company OR of GST registration (the seller's branch) starts afresh.
  return <SalesInvoiceScreen key={`${activeCompanyId}:${gstKey}`} company={activeCompany} vouchers={vouchers} />
}
