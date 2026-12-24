/**
 * One row's upload, followed from the moment the file is sent to the GET that
 * checks it (see migrationStatus.js for what the badge then says):
 *
 *   const migration = useMigrationRun(contextKey)
 *   migration.run                 this context's run, or null
 *   migration.begin(baseline)     the upload started; `baseline` = the list's count now
 *   migration.fail(message)       the upload failed
 *   migration.verify(load)        the upload succeeded: `load()` - the row's own GET,
 *                                 resolving with the list's count, or with
 *                                 { count, confirmed, added } when it can check the
 *                                 upload's own records - is called ONCE
 *
 * `contextKey` names what the run is about (company, GST registration, and for
 * invoices the type and year). A run kept for another key is not this one's:
 * moving to another company, branch or type shows that list's own status. Each
 * call may name its key explicitly, for an upload that changes the key itself.
 *
 * Nothing here calls an API - only the `load` a tab hands in.
 */

import { useState } from 'react'

const freshRun = (key, baseline = null) => ({
  key,
  baseline,
  phase: 'uploading',
  failure: null,
  verifiedCount: null,
  confirmed: null,
  added: null,
  verifyError: null,
})

export default function useMigrationRun(contextKey) {
  const [run, setRun] = useState(null)
  const current = run && run.key === contextKey ? run : null

  /** The run for `key`: the one held when it is that key's, else a new one. */
  const runFor = (previous, key) => (previous?.key === key ? previous : freshRun(key))

  const begin = (baseline, key = contextKey) =>
    setRun(freshRun(key, Number.isFinite(baseline) ? baseline : null))

  const fail = (message, key = contextKey) =>
    setRun((previous) => ({ ...runFor(previous, key), phase: 'done', failure: message || 'The file could not be uploaded.' }))

  const verify = async (load, key = contextKey) => {
    setRun((previous) => ({ ...runFor(previous, key), phase: 'verifying', verifyError: null }))
    try {
      const value = await load()
      const { count, confirmed = null, added = null } = typeof value === 'number' ? { count: value } : value
      setRun((previous) =>
        previous?.key === key ? { ...previous, phase: 'done', verifiedCount: count, confirmed, added, verifyError: null } : previous,
      )
    } catch (failure) {
      setRun((previous) =>
        previous?.key === key
          ? { ...previous, phase: 'done', verifyError: failure?.message || 'The migration status could not be fetched.' }
          : previous,
      )
    }
  }

  return { run: current, begin, fail, verify }
}
