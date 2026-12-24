/**
 * /migrate-data - MIGRATE DATA, from the sidebar: a checklist of four rows.
 *
 *   Data Type                       Status
 *   Ledger                          (v) Migrated           v
 *   Product                         (!) Not Migrated       v
 *   Invoice                         (o) Checking           v
 *   Company                         (v) Migrated           v
 *
 * Each row (MigrationRow) shows its status and opens on its arrow to Download
 * Format and Upload File. A second way into imports that already exist - never
 * a copy of them:
 *   Ledger    Ledger Details' upload card and ledger list
 *   Product   the Product page's upload card and product list
 *   Invoice   Sales / Purchase Invoice History's format, Excel upload modal and list
 *   Company   tally/company-excel-upload/ (companyMigrationService) and the
 *             company list the app already holds
 *
 * Every row is its own component with its own requests, all mounted with the
 * page - so opening the page reads each status once (from the shared store or
 * cache where it is already held), and removing a row is deleting its line in
 * ROWS. A row needing the header's company says so itself when there is none.
 */

import { DatabaseBackup } from 'lucide-react'

import { cn } from '@/Library/utils'
import CompanyMigration from '@/Modules/MigrateData/Components/CompanyMigration'
import InvoiceMigration from '@/Modules/MigrateData/Components/InvoiceMigration'
import LedgerMigration from '@/Modules/MigrateData/Components/LedgerMigration'
import { MIGRATION_ROW_COLUMNS } from '@/Modules/MigrateData/Components/MigrationRow'
import ProductMigration from '@/Modules/MigrateData/Components/ProductMigration'

/** The rows, in order. */
const ROWS = [
  { key: 'ledger', Row: LedgerMigration },
  { key: 'product', Row: ProductMigration },
  { key: 'invoice', Row: InvoiceMigration },
  { key: 'company', Row: CompanyMigration },
]

export default function MigrateDataPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <header className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground shadow-sm">
          <DatabaseBackup className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-brand sm:text-2xl">Migrate Data</h1>
          <p className="text-sm text-muted-foreground">
            Download the required format, upload your existing data and verify migration.
          </p>
        </div>
      </header>

      <section aria-label="Data to migrate" className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
        <div
          aria-hidden="true"
          className={cn(
            MIGRATION_ROW_COLUMNS,
            'border-b border-border bg-muted/50 px-4 py-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase',
          )}
        >
          <span>Data Type</span>
          <span>Status</span>
          <span />
        </div>
        <ul className="divide-y divide-border">
          {ROWS.map(({ key, Row }) => (
            <Row key={key} />
          ))}
        </ul>
      </section>
    </div>
  )
}
