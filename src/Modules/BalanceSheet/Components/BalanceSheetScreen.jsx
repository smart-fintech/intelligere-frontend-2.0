import { useState } from 'react'
import { useSelector } from 'react-redux'
import { AlertCircle, CheckCircle2, Download, Eye } from 'lucide-react'

import { InlineAlert, ListSkeleton, RetryButton, StateMessage } from '@/Components/Common/DataList'
import { SelectField } from '@/Components/Common/FormFields'
import { Panel } from '@/Components/Common/Panel'
import { ViewSwitch } from '@/Components/Common/ViewSwitch'
import { Button } from '@/Components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table'
import { QUERY } from '@/Constants/queryKeys'
import { useQuery } from '@/Library/queryCache'
import { toast } from '@/Library/toast'
import { cn } from '@/Library/utils'
import { amountText, yearOptions } from '@/Modules/BalanceSheet/balanceSheet'
import StatementTable from '@/Modules/BalanceSheet/Components/StatementTable'
import { currentFinancialYear } from '@/Modules/PayableReceivable/LedgerExport/ledgerExport'
import { getBalanceSheet } from '@/Services/Accounting/balanceSheetService'
import { selectGstRegistrationIdForCompany } from '@/Store/Slices/companySlice'
import { formatIndianCurrency } from '@/Utils/currency'
import { downloadFileFromUrl } from '@/Utils/fileDownload'

/**
 * BALANCE SHEET & P&L of the active company, for the GST registration chosen
 * in the header (All = the whole company) and a financial year.
 *
 * One request gives the PDF's link and everything shown here, in the format of
 * the company's entity type. The screen is the same for every entity type:
 * a part one of them does not have (a partner's account, the trading summary)
 * comes without rows and is left out.
 */

const YEAR_OPTIONS = yearOptions()
const VIEWS = [
  { value: 'balance_sheet', label: 'Balance Sheet' },
  { value: 'profit_loss', label: 'Profit & Loss' },
]
const FORMATS = [
  { value: 'standard', label: 'Standard format' },
  { value: 'tally', label: 'Tally format' },
]

function SummaryCards({ summary }) {
  const cards = [
    ['Total income', summary.total_income],
    ['Total expenses', summary.total_expenses],
    [summary.profit < 0 ? 'Net loss' : 'Net profit', summary.profit],
    ['Total assets', summary.total_assets],
    ['Cash and bank', summary.cash_and_bank],
    ['Trade receivables', summary.receivables],
    ['Trade payables', summary.payables],
    ['Inventories', summary.inventories],
  ]
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(([label, value]) => (
        <div key={label} className="rounded-md border border-border/70 bg-card px-4 py-3 shadow-sm">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className={cn('mt-1 text-lg font-semibold text-brand tabular-nums', value < 0 && 'text-destructive')}>
            {formatIndianCurrency(value)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** The owners' accounts or the trading summary: plain rows under the statement they belong to. */
function ExtraTable({ title, columns, rows, isTotal, nameOf }) {
  if (rows.length === 0) return null
  return (
    <section className="mt-5">
      <h3 className="mb-2 text-sm font-semibold text-brand">{title}</h3>
      <Table containerClassName="rounded-md border border-border">
        <TableHeader className="bg-muted">
          <TableRow className="hover:bg-transparent">
            <TableHead>Particulars</TableHead>
            {columns.map(([key, label]) => (
              <TableHead key={key} width={150} className="text-right">
                {label} (₹)
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={index} className={cn(isTotal(row) && 'bg-brand-soft font-semibold text-brand dark:bg-brand/15')}>
              <TableCell wrap className="py-2">
                {nameOf(row)}
              </TableCell>
              {columns.map(([key]) => (
                <TableCell key={key} className="py-2 text-right whitespace-nowrap tabular-nums">
                  {amountText(row[key])}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  )
}

function Report({ data, view, onView, format, onFormat }) {
  // The same books as Tally shows them; a backend without it has only the standard format.
  const tally = format === 'tally' ? data.tally_format : null

  return (
    <div className="space-y-4">
      <SummaryCards summary={data.summary} />

      <div className="flex flex-wrap items-center justify-center gap-3">
        <ViewSwitch options={VIEWS} value={view} onValueChange={onView} label="Report view" idPrefix="balance-sheet" />
        {data.tally_format ? (
          <ViewSwitch options={FORMATS} value={format} onValueChange={onFormat} label="Report format" idPrefix="balance-sheet-format" />
        ) : null}
      </div>

      <Panel
        title={VIEWS.find((option) => option.value === view).label}
        meta={` - ${tally ? 'Tally format' : data.format}`}
        actions={
          <span
            className={cn(
              'flex items-center gap-1.5 text-xs font-medium',
              data.summary.is_balanced ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive',
            )}
          >
            {data.summary.is_balanced ? <CheckCircle2 className="size-4" /> : <AlertCircle className="size-4" />}
            {data.summary.is_balanced ? 'Both sides agree' : 'The two sides do not agree'}
          </span>
        }
      >
        {tally ? <StatementTable key={`tally-${view}`} statement={tally[view]} /> : null}

        {!tally && view === 'balance_sheet' ? (
          <>
            <StatementTable key="balance_sheet" statement={data.balance_sheet} />
            <ExtraTable
              title={data.owners_accounts.title}
              rows={data.owners_accounts.rows}
              columns={[
                ['opening', 'Opening'],
                ['added', 'Added'],
                ['withdrawn', 'Withdrawn'],
                ['closing', 'Closing'],
              ]}
              isTotal={(row) => row.is_total}
              nameOf={(row) => row.name}
            />
          </>
        ) : null}

        {!tally && view === 'profit_loss' ? (
          <>
            <StatementTable key="profit_loss" statement={data.profit_loss} />
            <ExtraTable
              title="Trading summary"
              rows={data.trading.rows}
              columns={[
                ['current', data.profit_loss.current_label],
                ['previous', data.profit_loss.previous_label],
              ]}
              isTotal={(row) => row.type === 'total'}
              nameOf={(row) => row.text}
            />
          </>
        ) : null}
      </Panel>

      {data.review.length > 0 ? (
        <Panel title="Points to review">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            {data.review.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ol>
        </Panel>
      ) : null}
    </div>
  )
}

export default function BalanceSheetScreen({ companyId, companyName }) {
  const [financialYear, setFinancialYear] = useState(() => currentFinancialYear())
  const [view, setView] = useState('balance_sheet')
  const [format, setFormat] = useState('standard')
  const [downloading, setDownloading] = useState(false)
  const registrationId = useSelector((state) => selectGstRegistrationIdForCompany(state, companyId))

  const report = useQuery({
    key: [QUERY.BALANCE_SHEET, companyId, companyName, financialYear, registrationId ?? ''],
    // No stale time: opening the page always asks for the latest entries.
    fetch: () => getBalanceSheet({ companyName, financialYear, registrationId }),
  })
  const data = report.data?.data
  const fileUrl = report.data?.file_url

  const downloadPdf = async () => {
    setDownloading(true)
    try {
      await downloadFileFromUrl(fileUrl, `Balance_Sheet_${financialYear}.pdf`)
    } catch (failure) {
      toast.error(failure.message)
    } finally {
      setDownloading(false)
    }
  }

  const renderReport = () => {
    if (data) {
      return (
        <>
          {report.status === 'failed' ? <InlineAlert action={<RetryButton onClick={report.reload} />}>{report.error}</InlineAlert> : null}
          <Report data={data} view={view} onView={setView} format={format} onFormat={setFormat} />
        </>
      )
    }
    return (
      <Panel title="Balance Sheet & P&L">
        {report.status === 'failed' ? (
          <StateMessage
            icon={AlertCircle}
            tone="error"
            title="Could not show the Balance Sheet"
            action={<RetryButton onClick={report.reload} />}
          >
            {report.error}
          </StateMessage>
        ) : (
          <>
            <p className="text-sm text-muted-foreground" role="status">
              Preparing the report. A company with many invoices can take a little longer.
            </p>
            <ListSkeleton rows={8} />
          </>
        )}
      </Panel>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{companyName}</span>
          {data ? ` - ${data.company.entity_type} - ${data.company.branch || data.company.gstin || 'Whole company'}` : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            id="balance-sheet-year"
            ariaLabel="Financial year"
            size="sm"
            placeholder="Financial year"
            options={YEAR_OPTIONS}
            value={financialYear}
            onValueChange={(year) => {
              if (!year) return
              setFinancialYear(year)
            }}
            className="w-36"
          />
          {fileUrl ? (
            <Button asChild variant="outline" size="sm">
              <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                <Eye /> View PDF
              </a>
            </Button>
          ) : null}
          <Button type="button" size="sm" icon={Download} loading={downloading} disabled={!fileUrl} onClick={downloadPdf}>
            Download PDF
          </Button>
        </div>
      </div>

      {renderReport()}
    </div>
  )
}
