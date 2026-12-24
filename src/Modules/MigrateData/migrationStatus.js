/**
 * MIGRATE DATA - what one row's status says, worked out in one place.
 *
 * Two inputs, and nothing else - never the fact that a file was chosen:
 *
 *   live   the row's list as the existing GET has it right now
 *            { state: 'loading' }
 *            { state: 'ready', count }          the list arrived, `count` rows
 *            { state: 'failed', error }         the GET failed
 *            { state: 'unavailable', reason }   it cannot be asked (no company,
 *                                               no permission, API not connected)
 *
 *   run    this session's upload for the SAME context (company, GST registration,
 *          type, year), or null - see useMigrationRun:
 *            phase          'uploading' | 'verifying' | 'done'
 *            baseline       the list's count just before the upload (null: not known)
 *            failure        the upload's own error message, or null
 *            verifiedCount  the count the GET after the upload returned, or null
 *            confirmed      true / false when that GET could check the upload's own
 *                           records (Company: the names the upload reply listed as
 *                           created), null when only the counts can be compared
 *            added          how many records the upload added, when known that way
 *            verifyError    that GET's failure message, or null
 *
 * "Migrated" after an upload means the GET read AFTER it holds the records the
 * upload reported (`confirmed`), or - when it cannot tell - has more rows than
 * before it (or, when the count before is not known, has any rows at all). An
 * upload that succeeded but whose list shows nothing new is "Verification
 * Pending", and one whose GET failed is "Unable to Verify" - never
 * "Migrated". With no upload this session the badge is the list itself: rows
 * there -> Migrated, none -> Not Migrated.
 */

export const MIGRATION_STATUS = Object.freeze({
  CHECKING: 'checking',
  NOT_MIGRATED: 'not-migrated',
  MIGRATED: 'migrated',
  UPLOADING: 'uploading',
  VERIFYING: 'verifying',
  PENDING: 'pending',
  UPLOAD_FAILED: 'upload-failed',
  STATUS_FAILED: 'status-failed',
  UNAVAILABLE: 'unavailable',
})

const S = MIGRATION_STATUS

/** -> { status, count?, added?, message? } - see the top of this file. */
export function deriveMigrationStatus(live, run) {
  if (run?.phase === 'uploading') return { status: S.UPLOADING }
  if (run?.phase === 'verifying') return { status: S.VERIFYING }
  if (run?.failure) return { status: S.UPLOAD_FAILED, message: run.failure, count: run.verifiedCount }
  if (run?.verifyError) return { status: S.STATUS_FAILED, message: run.verifyError, afterUpload: true }

  if (run && run.verifiedCount !== null) {
    const { verifiedCount: count, baseline, confirmed, added } = run
    const migrated = confirmed ?? (baseline === null ? count > 0 : count > baseline)
    if (migrated) return { status: S.MIGRATED, count, added: added ?? (baseline === null ? null : count - baseline) }
    return { status: S.PENDING, count }
  }

  switch (live?.state) {
    case 'ready':
      return live.count > 0 ? { status: S.MIGRATED, count: live.count, added: null } : { status: S.NOT_MIGRATED, count: 0 }
    case 'failed':
      return { status: S.STATUS_FAILED, message: live.error }
    case 'unavailable':
      return { status: S.UNAVAILABLE, message: live.reason }
    default:
      return { status: S.CHECKING }
  }
}
