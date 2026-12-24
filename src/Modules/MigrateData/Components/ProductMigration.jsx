/**
 * MIGRATE DATA - Product (inventory) row.
 *
 * Opened, it shows Download Format and Upload File side by side for every
 * company - with Inventory Management or without, which is not asked here.
 * They are Inventory Details' own product file card, ProductCsvUpload, with
 * the props BasicProducts gives it (the active company, its name, and Tally
 * only when the user may write to Tally), so the format, the upload, the Tally
 * leg, the checks and the messages are that card's. After an import the
 * product groups are marked stale too, as BasicProducts reloads them (a file
 * can add groups) - only screens showing them refetch.
 *
 * The one condition is the user's own access: Product Details must be given to
 * them (useSectionAccess), as on Inventory Details.
 *
 * THE STATUS is the one product list every screen reads, useProducts (POST
 * inventory/product/ with the company's name and GST registration, kept in
 * the shared cache): opening the page reuses a fresh cached list, an upload
 * reloads it once by itself and compares its count with the count before.
 */

import { Lock, Package } from 'lucide-react'
import { useSelector } from 'react-redux'

import { useActiveCompany } from '@/Hooks/useActiveCompany'
import { useTallyWrite } from '@/Hooks/useModuleAccess'
import { refreshProductGroups } from '@/Hooks/useProductGroups'
import useProducts from '@/Hooks/useProducts'
import useSectionAccess from '@/Hooks/useSectionAccess'
import ProductCsvUpload from '@/Modules/Dashboard/Components/ProductCsvUpload'
import MigrationRow, { EmbeddedCard } from '@/Modules/MigrateData/Components/MigrationRow'
import { deriveMigrationStatus } from '@/Modules/MigrateData/migrationStatus'
import useMigrationRun from '@/Modules/MigrateData/useMigrationRun'
import { ACCESS_SECTIONS } from '@/Services/Auth/accessService'
import { selectCompanyStatus, selectGstRegistrationIdForCompanyName } from '@/Store/Slices/companySlice'

const NOUN = { one: 'product', many: 'products' }

export default function ProductMigration() {
  const { activeCompanyId: companyId, activeCompanyName: companyName } = useActiveCompany()
  const registrationId = useSelector((state) => selectGstRegistrationIdForCompanyName(state, companyName)) ?? null
  const companyStatus = useSelector(selectCompanyStatus)
  const access = useSectionAccess(ACCESS_SECTIONS.PRODUCT)
  const writesToTally = useTallyWrite().toTally

  const canView = access.known && access.view
  const products = useProducts({ enabled: canView })

  const live = (() => {
    if (!access.known) return { state: 'loading' }
    if (!access.view) return { state: 'unavailable', reason: 'You cannot view Product Details in this company, so the migration status cannot be checked.' }
    if (!companyName) return companyStatus === 'idle' || companyStatus === 'loading' ? { state: 'loading' } : { state: 'unavailable', reason: 'Choose a company in the header to check its products.' }
    if (products.status === 'ready') return { state: 'ready', count: products.rows.length }
    if (products.status === 'failed') return { state: 'failed', error: products.error }
    return { state: 'loading' }
  })()

  const migration = useMigrationRun(`${companyName}|${registrationId ?? ''}`)

  /** The product list read again (useProducts' reload) -> its count. */
  const load = async () => {
    if (!canView) throw new Error('You cannot view Product Details in this company.')
    const rows = await products.reload()
    // reload() resolves with nothing when the request failed (useProducts has said why).
    if (!Array.isArray(rows)) throw new Error('The product list could not be loaded.')
    return rows.length
  }

  const result = deriveMigrationStatus(live, migration.run)

  const actions = (() => {
    if (!access.known) return <p className="text-sm text-muted-foreground">Checking access...</p>
    if (!access.view) {
      return (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="size-4 shrink-0" aria-hidden="true" />
          Your account has not been given Product Details in this company. Ask the account owner if you need it.
        </p>
      )
    }
    return (
      <EmbeddedCard>
        <ProductCsvUpload
          companyId={companyId}
          companyName={companyName}
          isTally={writesToTally}
          onUploadStart={() => migration.begin(live.state === 'ready' ? live.count : null)}
          onUploadFailed={(message) => migration.fail(message)}
          onImported={() => {
            migration.verify(load)
            refreshProductGroups()
          }}
        />
      </EmbeddedCard>
    )
  })()

  return (
    <MigrationRow
      rowKey="product"
      icon={Package}
      title="Product"
      // description="The company's products - the Inventory Details product import"
      result={result}
      noun={NOUN}
      scope={companyName ? `for ${companyName}` : undefined}
    >
      {actions}
    </MigrationRow>
  )
}
