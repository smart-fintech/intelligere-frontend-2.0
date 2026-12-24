/**
 * MIGRATE DATA - Company row.
 *
 *   Download Format   GET tally/company-excel-upload/ -> file_url, saved as sent
 *                     (CsvDownloadButton's `request`, as the other formats)
 *   Upload File       POST the chosen .xlsx as `file` (companyMigrationService)
 *
 * THE STATUS is the company list the app already holds (fetchCompanies -
 * tally/user-companies-list/, loaded by the app shell): opening the page
 * costs no request. After an upload:
 *   - a refusal (HTTP error, or a reply that says nothing was saved) is Upload
 *     Failed with the backend's msg - and nothing is read;
 *   - a save is shown with its msg, then the company list is read once
 *     (fetchCompanies force - which also brings the new companies to the
 *     header) and the companies the reply names in `created` must be in it:
 *     Migrated only then, else Verification Pending. A failed read is Unable
 *     to Verify.
 *
 * A sub user cannot upload: the backend creates companies for main users only.
 */

import { useState } from 'react'
import { Building2 } from 'lucide-react'
import { useDispatch, useSelector } from 'react-redux'

import { CsvDownloadButton } from '@/Components/Common/CsvDownloadButton'
import { CsvUploadButton } from '@/Components/Common/CsvUploadButton'
import { toast } from '@/Library/toast'
import MigrationRow from '@/Modules/MigrateData/Components/MigrationRow'
import { deriveMigrationStatus } from '@/Modules/MigrateData/migrationStatus'
import useMigrationRun from '@/Modules/MigrateData/useMigrationRun'
import {
  COMPANY_UPLOAD_ACCEPT,
  COMPANY_UPLOAD_MAIN_USER_ONLY,
  COMPANY_UPLOAD_MAX_MB,
  checkCompaniesCreated,
  companyUploadRefusal,
  getCompanyExcelFormat,
  uploadCompanyExcel,
} from '@/Services/Company/companyMigrationService'
import { fetchCompanies, selectAllCompanies, selectCompanyError, selectCompanyStatus } from '@/Store/Slices/companySlice'
import { selectIsSubUser } from '@/Store/Slices/profileSlice'

const NOUN = { one: 'company', many: 'companies' }
// The companies belong to the signed-in user, not to the header's company: one run for the page.
const CONTEXT = 'companies'

export default function CompanyMigration() {
  const dispatch = useDispatch()
  const companies = useSelector(selectAllCompanies)
  const status = useSelector(selectCompanyStatus)
  const error = useSelector(selectCompanyError)
  const subUser = useSelector(selectIsSubUser)

  const live =
    status === 'succeeded'
      ? { state: 'ready', count: companies.length }
      : status === 'failed'
        ? { state: 'failed', error }
        : { state: 'loading' }

  const migration = useMigrationRun(CONTEXT)

  /** The company list read again -> its count, checked against the names an upload created. */
  const load = (created) => async () => {
    const result = await dispatch(fetchCompanies({ force: true }))
    if (!fetchCompanies.fulfilled.match(result)) throw new Error(result.payload || 'Could not load your companies.')
    return checkCompaniesCreated(result.payload, created)
  }

  const [uploading, setUploading] = useState(false)
  const handleSelect = async (file) => {
    if (uploading || subUser) return
    setUploading(true)
    migration.begin(live.state === 'ready' ? live.count : null)
    try {
      const reply = await uploadCompanyExcel(file)
      const refusal = companyUploadRefusal(reply)
      if (refusal) {
        toast.error(refusal)
        migration.fail(refusal)
        return
      }
      toast.success(reply?.msg || 'The companies were saved.')
      migration.verify(load(reply?.created))
    } catch (failure) {
      // `failure.message` is the backend's own msg (see authService).
      const message = failure.message || 'The file could not be uploaded.'
      toast.error(message)
      migration.fail(message)
    } finally {
      setUploading(false)
    }
  }

  return (
    <MigrationRow
      rowKey="company"
      icon={Building2}
      title="Company"
      // description="Your companies and their GST registrations"
      result={deriveMigrationStatus(live, migration.run)}
      noun={NOUN}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <CsvDownloadButton
            label="Download Format"
            fileName="Company_Upload_Format.xlsx"
            successMessage="Format downloaded."
            request={getCompanyExcelFormat}
          />
          <CsvUploadButton
            size="sm"
            variant="outline"
            accept={COMPANY_UPLOAD_ACCEPT}
            maxSizeMb={COMPANY_UPLOAD_MAX_MB}
            loading={uploading}
            disabled={subUser}
            tooltip={subUser ? COMPANY_UPLOAD_MAIN_USER_ONLY : undefined}
            onFileSelect={handleSelect}
          >
            {uploading ? 'Uploading...' : 'Upload File'}
          </CsvUploadButton>
        </div>
        {subUser ? <p className="text-xs text-muted-foreground">{COMPANY_UPLOAD_MAIN_USER_ONLY}</p> : null}
      </div>
    </MigrationRow>
  )
}
