import { CheckboxField } from '@/Components/Common/FormFields'
import { formatINR } from '@/Modules/Payment/pricing'
import VendorCurrencyFields from '@/Modules/Procurement/Components/VendorCurrencyFields'
import { fromBaseAmount, moneyIn, rateNumber, currencyErrorKey, currencyValue, findCurrency } from '@/Modules/Procurement/vendorCurrency'
import { InvoiceCard } from '@/Modules/SalesInvoice/Components/InvoiceGrid'
import { atConversionRate, documentCurrencyErrorKey, withoutEnteredCurrency } from '@/Modules/SalesInvoice/documentCurrency'

/**
 * The Currency card under the ledger party's step - a Sales Invoice's buyer, a
 * Purchase Invoice's supplier - once that party is chosen (documentCurrency).
 * Its Other Currency box: unticked, the document is in the company's currency
 * and nothing else is shown; ticked, Procurement's own fields
 * (VendorCurrencyFields): the currency, starting on USD (or the one saved),
 * and its conversion rate, with "1 USD = 83.50 INR" under it; and the
 * document's total in that currency. A changed rate works the company-currency
 * amounts out again from those typed in the currency (atConversionRate);
 * unticking drops what was typed in it (withoutEnteredCurrency).
 *
 *   entry        documentCurrencyParty - the party as Procurement lists a vendor
 *   partyKey     'buyer' | 'seller' - where its errors are (buyer.currency ...)
 *   currency     useCompanyCurrency's { status, error, currencies, base, reload }
 *   totalPaise   the document's total, in the company's currency
 */
export default function PartyCurrencyCard({ invoice, entry, partyKey, currency, totalPaise, disabled }) {
  const { form, errors, setField, setErrors, updateEntry } = invoice
  const fieldKeys = ['currency', 'conversion_rate'].map((field) => documentCurrencyErrorKey(partyKey, field))
  const clearFieldErrors = () =>
    setErrors((previous) => {
      if (!fieldKeys.some((key) => key in previous)) return previous
      const next = { ...previous }
      fieldKeys.forEach((key) => delete next[key])
      return next
    })
  // { lines, entry, charges, discount, tcs } into the form - each section replaced whole.
  const setAmounts = (amounts) => {
    ;['lines', 'charges', 'discount', 'tcs'].forEach((section) => setField(section, amounts[section]))
    updateEntry(() => amounts.entry)
  }
  const otherCurrency = Boolean(form.otherCurrency)
  const baseCode = currency.base?.code || 'INR'
  // The form's errors under the names the fields read them by.
  const shown = Object.fromEntries(
    ['currency', 'conversion_rate'].map((field) => [currencyErrorKey(entry.key, field), errors[documentCurrencyErrorKey(partyKey, field)]]),
  )

  const value = currencyValue(entry, form.currency, currency.currencies)
  const chosen = findCurrency(currency.currencies, value.currency)
  const rate = rateNumber(value.conversion_rate)
  const total = Math.round(totalPaise || 0) / 100
  const converted = chosen && rate && total > 0 ? fromBaseAmount(total, rate) : null

  return (
    <InvoiceCard title="Currency">
      <CheckboxField
        id={`${partyKey}-other-currency`}
        label="Other Currency"
        checked={otherCurrency}
        disabled={disabled}
        onCheckedChange={(checked) => {
          setField('otherCurrency', checked)
          if (!checked) setAmounts(withoutEnteredCurrency(form))
          clearFieldErrors()
        }}
      />
      <p className="text-xs text-muted-foreground">
        {otherCurrency
          ? `Rates, charges and discounts are entered in the selected currency - the ${baseCode} amounts are worked out at the conversion rate.`
          : `The document is in ${baseCode}. Tick Other Currency to enter it in another currency.`}
      </p>
      {otherCurrency ? (
        <VendorCurrencyFields
          vendors={[entry]}
          values={form.currency}
          currencies={currency.currencies}
          base={currency.base}
          status={currency.status}
          loadError={currency.error}
          onReload={currency.reload}
          errors={shown}
          disabled={disabled}
          idPrefix={`${partyKey}-currency`}
          loadNote="Other Currency needs it for its currencies, so this cannot be saved until it loads."
          onChange={(values) => {
            setField('currency', values)
            const nextRate = values[entry.key]?.conversion_rate
            if (rateNumber(nextRate) !== rate) {
              const amounts = atConversionRate(form, nextRate)
              if (amounts) setAmounts(amounts)
            }
            clearFieldErrors()
          }}
        />
      ) : null}
      {otherCurrency && converted ? (
        <p className="text-sm text-muted-foreground tabular-nums" data-testid="party-currency-total">
          Total {formatINR(totalPaise)} = <span className="font-semibold text-foreground">{moneyIn(converted.value, chosen.code)}</span>
        </p>
      ) : null}
    </InvoiceCard>
  )
}
