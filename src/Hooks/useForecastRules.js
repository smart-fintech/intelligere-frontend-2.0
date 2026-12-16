/**
 * Whether the active company has enough data to forecast from - the rules
 * of inventory/forecastRules/:
 *
 *   const rules = useForecastRules(enabled)
 *
 *   status    'idle' | 'loading' | 'ready' | 'failed'
 *   rules     readForecastRules(...) of the reply - null until it is in
 *   error     the message when the request failed
 *   reload()  asks again now - Retry
 *   registrationId   the GST registration the rules were read for - the forecast sends the same
 *
 * Nothing is asked while `enabled` is false (the tab not open, or the
 * company's plan without Forecasting). Kept in the shared cache
 * (Library/queryCache) under [FORECAST_RULES, companyName, gstin_registration_id]
 * for the whole session: asked the first time the tab is opened for a company
 * (and GST registration - the rules are checked on its invoices only), and never
 * again for it - leaving the tab and coming back reuses the answer, and
 * another company or registration asks for its own.
 */

import { useSelector } from 'react-redux'

import { QUERY } from '@/Constants/queryKeys'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import { useQuery } from '@/Library/queryCache'
import { readForecastRules } from '@/Modules/Dashboard/forecasting'
import { getForecastRules } from '@/Services/Inventory/forecastService'
import { selectGstRegistrationIdForCompanyName } from '@/Store/Slices/companySlice'

export default function useForecastRules(enabled = true) {
  const { activeCompanyName: companyName } = useActiveCompany()
  const registrationId = useSelector((state) => selectGstRegistrationIdForCompanyName(state, companyName))

  const query = useQuery({
    key: companyName ? [QUERY.FORECAST_RULES, companyName, registrationId ?? ''] : null,
    fetch: () => getForecastRules({ companyName, registrationId }).then(readForecastRules),
    staleTime: Infinity,
    enabled,
  })

  return {
    status: !enabled || !companyName ? 'idle' : query.status,
    rules: query.data ?? null,
    error: query.status === 'failed' ? query.error : null,
    reload: query.reload,
    registrationId,
  }
}
