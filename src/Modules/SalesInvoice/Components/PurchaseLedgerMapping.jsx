import { useMemo, useState } from 'react'
import { ArrowDownUp, Trash2 } from 'lucide-react'

import { RetryButton } from '@/Components/Common/DataList'
import { Field, SelectField } from '@/Components/Common/FormFields'
import { Button } from '@/Components/ui/button'
import { Label } from '@/Components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/Components/ui/radio-group'
import { toast } from '@/Library/toast'
import { mappedNameOf, sameKeyword } from '@/Modules/SalesInvoice/Voucher/voucherModel'

/**
 * PURCHASE INVOICE'S MAPPING - a keyword, and the product or ledger it
 * stands for (Assign Ledger / Assign Product):
 *
 *   Product | Ledger   what the dropdown lists - the company's product names
 *                      (no SKU codes; each name once) or its ledger names.
 *                      Switching empties the choice, so a product is never
 *                      saved as a ledger or the other way round.
 *   keyword            typed as it is - the mapping's key; a GST key ("cgst",
 *                      "sgst_6") is still read as the GST ledger mapping
 *                      (Utils/gstLedgers)
 *
 * Submit saves { keyword: name } through `mappings` - Create Document's
 * useDocumentMappings (invoice/document-mapping/, as purchase_mapping) or the
 * Voucher's useKeywordMappings (invoice/keyword-mapping/, under `product` or
 * `ledger` - the mode it is saved in); the table below - Keyword and the name
 * it is mapped to - is only what the server answered, read again after each
 * save or delete. Rows that say their kind (the Voucher's) are shown in their
 * own mode only: Product's under Product, Ledger's under Ledger.
 *
 * With `keywords` (no caller passes them now - the Voucher's Show Map
 * is a direct PUT, not this panel): the keyword is then picked from those names only (nothing
 * typed), picking one sets Product / Ledger by where it came from and its
 * saved mapping, if any, as the choice; the table shows only those keywords'
 * mappings (same keyword - case and extra spaces aside).
 *
 *   mappings        useDocumentMappings(companyId, 'Purchase Invoice') or
 *                   useKeywordMappings(companyId, 'Purchase Invoice' | 'Sales Invoice')
 *   ledgers         { options, status } - the company's ledgers
 *   products        { options, status } - the company's products (inventory/product/)
 *   keywords        optional - [{ name, mode: 'product' | 'ledger' }], the only keywords offered
 *   initialKeyword  optional - the keyword it opens with
 *   initialMode     optional - 'product' | 'ledger' (Ledger when not given)
 *   onSaved(keyword, name)  optional - after a mapping is saved
 */

const MODE = Object.freeze({ PRODUCT: 'product', LEDGER: 'ledger' })
const MODES = [
  { value: MODE.PRODUCT, label: 'Product' },
  { value: MODE.LEDGER, label: 'Ledger' },
]

/** Names as options - each name once, the name the value (mappings are sent by name). */
const nameOptions = (options) =>
  [...new Set(options.map((option) => String(option.label ?? '').trim()).filter(Boolean))].map((name) => ({ value: name, label: name }))

const loadingOf = (list) => list.status === 'loading' || list.status === 'idle'

export default function PurchaseLedgerMapping({ mappings, ledgers, products, disabled, keywords, initialKeyword = '', initialMode = MODE.LEDGER, onSaved }) {
  const [mode, setMode] = useState(initialMode === MODE.PRODUCT ? MODE.PRODUCT : MODE.LEDGER)
  const [keyword, setKeyword] = useState(initialKeyword)
  // The saved name of a keyword in one mode - the Voucher's mappings are kept per kind.
  const savedName = (inMode, name) => mappedNameOf(mappings.byKind ? mappings.byKind[inMode] : mappings.ledgerMapping, name)
  // A keyword already mapped opens with its saved name as the choice.
  const [choice, setChoice] = useState(() => (keywords && initialKeyword ? savedName(initialMode === MODE.PRODUCT ? MODE.PRODUCT : MODE.LEDGER, initialKeyword) : ''))
  const [errors, setErrors] = useState({})
  const [removing, setRemoving] = useState(null)

  const ledgerOptions = useMemo(() => nameOptions(ledgers.options), [ledgers.options])
  const productOptions = useMemo(() => nameOptions(products.options), [products.options])
  // The keywords offered, each name once (the first one's mode), and only their saved mappings.
  const keywordOptions = useMemo(
    () =>
      (keywords ?? [])
        .filter((entry, index, all) => String(entry.name ?? '').trim() && all.findIndex((other) => sameKeyword(other.name, entry.name)) === index)
        .map((entry) => ({ value: String(entry.name).trim(), label: String(entry.name).trim(), mode: entry.mode })),
    [keywords],
  )
  const rows = useMemo(
    () =>
      mappings.rows
        .filter((row) => !row.kind || row.kind === mode)
        .filter((row) => !keywords || keywordOptions.some((option) => sameKeyword(option.value, row.key))),
    [keywords, keywordOptions, mappings.rows, mode],
  )
  const rowId = (row) => `${row.kind ?? ''}|${row.key}`
  const isProduct = mode === MODE.PRODUCT
  const noun = isProduct ? 'Product' : 'Ledger'
  const list = isProduct ? products : ledgers
  const options = isProduct ? productOptions : ledgerOptions
  const busy = disabled || mappings.busy

  const submit = async () => {
    if (busy) return
    const key = keyword.trim()
    const found = {}
    if (!key) found.keyword = keywords ? 'Select the keyword' : 'Enter the keyword'
    else if (keywords && !keywordOptions.some((option) => option.value === key)) found.keyword = 'Select the keyword'
    // Only a name the list on screen still has.
    if (!choice || !options.some((option) => option.value === choice)) found.choice = `Select the ${noun.toLowerCase()}`
    setErrors(found)
    if (Object.keys(found).length > 0) return

    try {
      await mappings.save(key, choice, mode)
      setKeyword('')
      setChoice('')
      onSaved?.(key, choice)
    } catch (failure) {
      toast.error(failure.message)
    }
  }

  const remove = async (row) => {
    setRemoving(rowId(row))
    try {
      await mappings.remove(row)
    } catch (failure) {
      toast.error(failure.message)
    } finally {
      setRemoving(null)
    }
  }

  return (
    <div className="space-y-3">
      {/* ---- Assign ---- */}
      <section className="rounded-md border border-border" aria-label={`Assign ${noun}`}>
        <p className="border-b border-border px-3 py-2 text-center text-sm font-semibold text-brand">Assign {noun}</p>
        <div className="space-y-2 p-3">
          <RadioGroup
            value={mode}
            onValueChange={(next) => {
              if (next === mode) return
              setMode(next)
              setChoice('')
              setErrors((previous) => ({ ...previous, choice: undefined }))
            }}
            aria-label="Map the keyword to"
            className="mx-auto flex w-fit items-center gap-1 rounded-md border border-border p-0.5"
          >
            {MODES.map((option) => (
              <Label
                key={option.value}
                htmlFor={`purchase-mapping-${option.value}`}
                className={`flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs transition-colors ${
                  mode === option.value ? 'bg-brand-soft font-semibold text-brand' : 'text-muted-foreground hover:text-brand'
                }`}
              >
                <RadioGroupItem id={`purchase-mapping-${option.value}`} value={option.value} disabled={busy} />
                {option.label}
              </Label>
            ))}
          </RadioGroup>

          {keywords ? (
            <SelectField
              id="purchase-mapping-keyword"
              ariaLabel="Keyword"
              searchable
              searchPlaceholder="Search keyword"
              placeholder={keywordOptions.length === 0 ? 'No keywords' : 'Select a Keyword'}
              options={keywordOptions}
              value={keyword}
              error={errors.keyword}
              disabled={busy || keywordOptions.length === 0}
              onValueChange={(value) => {
                const picked = keywordOptions.find((option) => option.value === value)
                if (!picked) return
                setKeyword(picked.value)
                const pickedMode = picked.mode === MODE.PRODUCT ? MODE.PRODUCT : MODE.LEDGER
                setMode(pickedMode)
                setChoice(savedName(pickedMode, picked.value))
                setErrors({})
              }}
            />
          ) : (
            <Field
              id="purchase-mapping-keyword"
              aria-label="Keyword"
              placeholder="Enter Keyword"
              value={keyword}
              error={errors.keyword}
              disabled={busy}
              onChange={(event) => {
                setKeyword(event.target.value)
                setErrors((previous) => ({ ...previous, keyword: undefined }))
              }}
            />
          )}
          <div className="flex justify-center text-brand" aria-hidden="true">
            <ArrowDownUp className="size-4" />
          </div>
          <SelectField
            id="purchase-mapping-choice"
            ariaLabel={noun}
            searchable
            searchPlaceholder={`Search ${noun.toLowerCase()}`}
            placeholder={loadingOf(list) ? `Loading ${noun.toLowerCase()}s...` : options.length === 0 ? `No ${noun.toLowerCase()}s` : `Select a ${noun}`}
            options={options}
            value={choice}
            error={errors.choice}
            disabled={busy || options.length === 0}
            onValueChange={(value) => {
              if (!value) return
              setChoice(value)
              setErrors((previous) => ({ ...previous, choice: undefined }))
            }}
          />
          {list.status === 'failed' ? (
            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              The {noun.toLowerCase()}s could not be loaded. {list.retry ? <RetryButton onClick={list.retry} /> : null}
            </div>
          ) : null}

          <div className="flex justify-center pt-1">
            <Button
              type="button"
              size="sm"
              className="bg-brand text-brand-foreground hover:bg-brand-dark hover:text-brand-foreground"
              loading={mappings.busy}
              disabled={disabled}
              onClick={submit}
            >
              Submit
            </Button>
          </div>
        </div>
      </section>

      {/* ---- What the server holds ---- */}
      <section className="rounded-md border border-border" aria-label="Saved mappings">
        {mappings.status === 'failed' ? (
          <div className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
            The mappings could not be loaded. <RetryButton onClick={mappings.reload} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-brand-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Keyword</th>
                  {/* The answer does not say which a name is - a row may be either. */}
                  <th className="px-3 py-2 font-medium">{mappings.byKind ? noun : 'Ledger / Product'}</th>
                  <th className="w-10 px-3 py-2">
                    <span className="sr-only">Delete</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={rowId(row)} className="border-t border-border text-brand" data-testid="purchase-mapping-row">
                    <td className="px-3 py-2 break-words">{row.key}</td>
                    <td className="px-3 py-2 break-words">{row.value}</td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        type="button"
                        variant="iconDelete"
                        size="icon-xs"
                        icon={Trash2}
                        tooltip="Delete mapping"
                        aria-label={`Delete mapping ${row.key}`}
                        loading={removing === rowId(row)}
                        disabled={busy}
                        onClick={() => remove(row)}
                      />
                    </td>
                  </tr>
                ))}
                {rows.length === 0 ? (
                  <tr className="border-t border-border">
                    <td colSpan={3} className="px-3 py-2 text-xs text-muted-foreground">
                      {mappings.status === 'ready' ? 'No keywords mapped yet.' : 'Loading...'}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
