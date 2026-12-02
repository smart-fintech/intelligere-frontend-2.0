import { Navigate } from 'react-router-dom'
import { Building2, Lock } from 'lucide-react'

import { ListSkeleton, StateMessage } from '@/Components/Common/DataList'
import { Card, CardContent } from '@/Components/ui/card'
import { ROUTES } from '@/Constants/routes'
import useModuleAccess, { ModuleAccessProvider } from '@/Hooks/useModuleAccess'
import useModuleVisibility from '@/Hooks/useModuleVisibility'
import { useAccessScope } from '@/Hooks/useSectionAccess'

/**
 * The page of one product module, for a user who may open it.
 *
 * A module hidden from the user's type (Hooks/useModuleVisibility) cannot be
 * opened by typing or pasting its URL either: the user is sent back to the
 * dashboard, and the page - and every request it would make - never mounts.
 * While the user type is not known yet a module some type is denied shows a
 * skeleton rather than its page.
 *
 * A SUB USER may open it only when the active company has it and gives them
 * View (useModuleAccess). Otherwise the page does not mount at all, and a
 * short message says why - the same for a typed URL as for a click.
 *
 * Every page is wrapped in ModuleAccessProvider, so what is inside can ask
 * useModuleAccess() without naming the module.
 *
 *   <ModuleRouteGate moduleKey="Cheque Printing"><ChequePrintingPage /></ModuleRouteGate>
 */
export default function ModuleRouteGate({ moduleKey, children }) {
  const { known, isHidden } = useModuleVisibility()
  const access = useModuleAccess(moduleKey)
  const { company } = useAccessScope()

  if (isHidden(moduleKey)) {
    if (!known) return <Waiting />
    return <Navigate to={ROUTES.DASHBOARD} replace />
  }

  if (access.subUser) {
    if (!access.known) return <Waiting />
    if (!company) {
      return (
        <Blocked icon={Building2} title="Select a company">
          Choose a company in the header to open {moduleKey}.
        </Blocked>
      )
    }
    if (!access.available) {
      return (
        <Blocked title={`No access to ${moduleKey}`}>
          {moduleKey} has not been given to your account in this company. Ask the account owner if you need it.
        </Blocked>
      )
    }
    if (!access.view) {
      return (
        <Blocked title={`No access to ${moduleKey}`}>
          You don&apos;t have permission to view in this company. Ask the account owner if you need it.
        </Blocked>
      )
    }
  }

  return <ModuleAccessProvider moduleKey={moduleKey}>{children}</ModuleAccessProvider>
}

function Waiting() {
  return (
    <div className="p-4 sm:p-6">
      <ListSkeleton rows={6} />
    </div>
  )
}

function Blocked({ icon = Lock, title, children }) {
  return (
    <div className="p-4 sm:p-6">
      <Card className="border-border/70">
        <CardContent className="px-4">
          <StateMessage icon={icon} title={title}>
            {children}
          </StateMessage>
        </CardContent>
      </Card>
    </div>
  )
}
