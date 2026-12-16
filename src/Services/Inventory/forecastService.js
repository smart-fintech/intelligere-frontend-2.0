/**
 * AI Forecasting - the rules a company may forecast with, and a forecast.
 */

import { gstRegistrationIdForCompanyName, withGstRegistrationIdByNameOf } from '@/Services/Company/activeGstRegistrationId'
import { api } from '@/Services/Global/apiService'

/*
 *   POST  inventory/forecastRules/  { company_name, source: "prediction" }
 *         -> { show_module, sales: [{ "<rule>": true | false }], purchase: [...] }
 *   POST  inventory/forecast/       { company_name, voucherType, fromYear, fromMonth, toYear,
 *                                     toMonth, metric, productList: ["<product name>", ...] }
 *         -> [{ item, unit, metric, forecast: [{ year, month, prediction }], status ("200" | "400"),
 *              msg, available_months, minimum_required, historical_months_used }]
 *
 * (see forecasting). Neither changes anything, so neither marks anything stale.
 *
 * Both also send gstin_registration_id at the root: worked out from that GST
 * registration's invoices only ('' - the whole company; left out when it has
 * none). The forecast names the one its rules were read with (useForecastRules).
 */
const FORECAST_RULES_URL = 'inventory/forecastRules/'
const FORECAST_URL = 'inventory/forecast/'
const FORECAST_SOURCE = 'prediction'

export const getForecastRules = ({ companyName, registrationId = gstRegistrationIdForCompanyName(companyName) }) =>
  api.post(FORECAST_RULES_URL, withGstRegistrationIdByNameOf({ company_name: companyName, source: FORECAST_SOURCE }, companyName, registrationId))

export const generateForecast = (body, registrationId) => api.post(FORECAST_URL, withGstRegistrationIdByNameOf(body, body?.company_name, registrationId))
