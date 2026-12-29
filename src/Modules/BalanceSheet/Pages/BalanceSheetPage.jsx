import { AlertCircle, Building2, FileSpreadsheet } from 'lucide-react'
import { useDispatch, useSelector } from 'react-redux'

import { ListSkeleton, RetryButton, StateMessage } from '@/Components/Common/DataList'
import { Card, CardContent } from '@/Components/ui/card'
import { BALANCE_SHEET_FOR_ALL, findModule } from '@/Constants/dashboardModules'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import BalanceSheetScreen from '@/Modules/BalanceSheet/Components/BalanceSheetScreen'
import ModuleLayout from '@/Modules/Dashboard/Components/ModuleLayout'
import { fetchCompanies, selectCompanyError, selectCompanyStatus } from '@/Store/Slices/companySlice'
import { selectIsErpKnown, selectIsIntelligereErp } from '@/Store/Slices/profileSlice'

/**
 * /dashboard/balance-sheet - Balance Sheet & P&L, for ERP Intelligere only,
 * or for every ERP while BALANCE_SHEET_FOR_ALL is on (the backend has its own
 * ERP check, and its message is shown). The screen starts afresh for each company.
 */
export default function BalanceSheetPage() {
  const dispatch = useDispatch()
  const { activeCompany, activeCompanyId, activeCompanyName } = useActiveCompany()
  const status = useSelector(selectCompanyStatus)
  const error = useSelector(selectCompanyError)
  const isErpKnown = useSelector(selectIsErpKnown)
  const isIntelligere = useSelector(selectIsIntelligereErp)

  const renderPage = () => {
    if (!BALANCE_SHEET_FOR_ALL && isErpKnown && !isIntelligere) {
      return (
        <StateMessage icon={FileSpreadsheet} title="Not available for your ERP">
          Balance Sheet and P&amp;L are available only for Intelligere users.
        </StateMessage>
      )
    }
    if (!activeCompany && status === 'failed') {
      return (
        <StateMessage
          icon={AlertCircle}
          tone="error"
          title="Could not load your companies"
          action={<RetryButton onClick={() => dispatch(fetchCompanies({ force: true }))} />}
        >
          {error}
        </StateMessage>
      )
    }
    if ((!BALANCE_SHEET_FOR_ALL && !isErpKnown) || (!activeCompany && status !== 'succeeded')) return <ListSkeleton rows={6} />
    if (!activeCompany) {
      return (
        <StateMessage icon={Building2} title="No company selected">
          Choose a company in the header, then come back here.
        </StateMessage>
      )
    }
    return null
  }

  const message = renderPage()
  return (
    <ModuleLayout title={findModule('balance-sheet').label}>
      {message ? (
        <Card className="border-border/70">
          <CardContent className="px-4">{message}</CardContent>
        </Card>
      ) : (
        <BalanceSheetScreen key={activeCompanyId} companyId={activeCompanyId} companyName={activeCompanyName} />
      )}
    </ModuleLayout>
  )
}
