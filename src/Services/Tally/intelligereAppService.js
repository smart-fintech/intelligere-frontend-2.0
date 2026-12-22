/**
 * The Intelligere desktop app (the "EXE" on each Tally PC): which version each
 * PC runs, and whether it needs an update or an install. Ported from the old
 * project's AddUser.js (checkEXE, donwloadExe, the App Details modal) and its
 * Login.js (the Exe_name socket message at sign-in).
 *
 * Only for a Tally owner: Intelligere users have no desktop app, and a sub
 * user's old ERP was "repository", which never had this.
 *
 * ------------------------------------------------------------------
 * THE CONVERSATION
 * ------------------------------------------------------------------
 * At sign-in (once the profile says Tally - the login reply has no erp) the
 * app sends, on its shared socket (ws/tally-connector/<uuid>/):
 *
 *   { "payload": { "module_name": "Exe_name", "loging_user": "<email>" } }
 *
 * The consumer passes it to every connection of the user, the EXE on each
 * running PC included. The EXE answers by POSTing its own PC's details to
 * notifications/tallyExeData/ (the frontend never calls that one) - which is
 * what keeps the per-PC list below current. Nothing comes back on the socket.
 *
 * Straight after it - not waiting for the socket, nor for Tally - the sign-in
 * runs the two calls below, as the old login's checkEXE did, and the
 * dashboard card shows their answer. "Check Application Status" runs them
 * again (JSON, with the token):
 *
 *   POST notifications/intelligereExe/  { email }       -> 201
 *     { exe_file, New_exe_name, tally_exe_name, pc_name, status, msg, pc_count }
 *     exe_file is the installer's COMPLETE address ("https://.../IntelligereSetup1.2.exe"),
 *     used exactly as sent - see readDownloadUrl.
 *     The backend also sends the same Exe_name message to the socket itself,
 *     so every running PC reports again.
 *
 *   POST notifications/Intelligere_status/  { email }   -> 200
 *     [{ desktop_name, version, service_status, msg }, ...]
 *     One row per PC; the LAST row is always
 *     { "Not found", "Not found", "Not found", "Install Intelligere" } - the
 *     place for a new PC, not a PC. msg is "up to date", "Update Intelligere"
 *     or "Install Intelligere" (STOP_PENDING / Not found).
 *     Errors: 400 / 404 { msg }, 401 { detail }.
 *
 * Why the screen takes each PC's status from the SECOND call: intelligereExe's
 * `status` / `msg` look only at the most recently CREATED PC record, and say
 * "up to date" only when that record is less than a minute old - so a PC that
 * was registered earlier always reads "Update Intelligere", whatever it runs.
 * Intelligere_status compares every PC's version with the latest one. From
 * intelligereExe the screen uses the latest version and the download file.
 */

import {
  ERP,
  STORAGE_KEYS,
  getEmail,
  getJSON,
  getUuid,
  isSubUserSession,
  setItem,
} from '@/Library/secureStorage'
import { api } from '@/Services/Global/apiService'
import { appSocket } from '@/Services/Global/socketService'

const EXE_INFO_URL = 'notifications/intelligereExe/'
const PC_STATUS_URL = 'notifications/Intelligere_status/'

/** The EXE's name for this conversation. */
export const EXE_NAME_MODULE = 'Exe_name'

/** The backend's placeholder text in the last row ("Not found"). */
const NOT_FOUND = 'not found'

/** Each PC's application status, as Intelligere_status words it. */
export const APP_STATUS = Object.freeze({
  UP_TO_DATE: 'up_to_date',
  UPDATE: 'update',
  INSTALL: 'install',
  UNKNOWN: 'unknown',
})

/* ------------------------------------------------------------------ */
/* Sign-in: Exe_name, then the checks                                  */
/* ------------------------------------------------------------------ */

/** What is sent at sign-in - field names exactly as the EXE reads them. */
export const buildExeNameMessage = (email) => ({
  payload: { module_name: EXE_NAME_MODULE, loging_user: email },
})

// The uuid of a sign-in whose checks have not run yet. Set once per sign-in
// (markSignInPending) and cleared the moment they run, so a re-render or a
// second token change can never run them twice.
let pendingFor = null

// Undoes the wait for the socket to open (sendExeName), if one is booked.
let stopWaitingForOpen = null

// Bumped at sign-out: a reply to an earlier session is then ignored.
let epoch = 0

/**
 * Sends Exe_name once. Normally send() queues it and it goes out as the
 * shared socket opens. If that first attempt fails, the socket gives up and
 * drops it - then it goes out ONCE, the next time anything opens the shared
 * socket. Tally does not have to be connected for any of this: the message
 * only asks each running EXE to report.
 */
const sendExeName = (email) => {
  const mine = epoch
  const message = buildExeNameMessage(email)
  appSocket.send(message).then((delivered) => {
    if (delivered || mine !== epoch) return
    stopWaitingForOpen?.()
    stopWaitingForOpen = appSocket.onOpen(() => {
      stopWaitingForOpen?.()
      stopWaitingForOpen = null
      if (mine === epoch) appSocket.send(message)
    })
  })
}

/**
 * Sign-in has happened (SocketProvider's sign-in step - never a reload,
 * as the old app did this only from its login page). The checks wait only
 * for the ERP, which the login reply does not carry: see runSignInChecks.
 */
export const markSignInPending = () => {
  pendingFor = getUuid()
}

/**
 * Runs a pending sign-in's checks once this sign-in's profile has loaded
 * (SocketProvider calls it with the profile's ERP whenever a profile
 * arrives). For a Tally owner, as the old Login.js did:
 *
 *   1. Exe_name on the shared socket (sendExeName), and straight away
 *   2. the status calls (runApplicationStatusCheck) - the old checkEXE.
 *
 * Neither waits for the socket to be open or for Tally to be connected.
 * An Intelligere user or a sub user gets neither.
 */
export const runSignInChecks = (erp) => {
  const uuid = getUuid()
  if (!pendingFor || pendingFor !== uuid) return
  if (!erp) return // the profile has not said yet - wait for it
  pendingFor = null

  const email = getEmail()
  if (erp !== ERP.TALLY || isSubUserSession() || !email) return

  sendExeName(email)
  runApplicationStatusCheck(email)
}

/** Sign-out: forget the session's checks, its result, and any wait. */
export const resetIntelligereAppSession = () => {
  epoch += 1
  pendingFor = null
  stopWaitingForOpen?.()
  stopWaitingForOpen = null
  inFlight = null
  setLive(IDLE)
}

/* ------------------------------------------------------------------ */
/* The two calls                                                       */
/* ------------------------------------------------------------------ */

const text = (value) => (typeof value === 'string' ? value.trim() : '')
const isNotFound = (value) => text(value).toLowerCase() === NOT_FOUND

/**
 * exe_file as a download address: the backend sends the installer's complete
 * http(s) URL, and it is used exactly as sent - nothing is added to it. Any
 * other value (empty, or a bare file name from an older backend) gives '',
 * which hides the Download buttons rather than offering a broken link.
 */
export const readDownloadUrl = (value) => {
  const url = text(value)
  return /^https?:\/\//i.test(url) && URL.canParse(url) ? url : ''
}

/** intelligereExe's reply, as the screen uses it. */
export const readExeInfo = (data) => ({
  exeFile: readDownloadUrl(data?.exe_file),
  latestVersion: text(data?.New_exe_name),
  pcCount: Number.isInteger(data?.pc_count) ? data.pc_count : null,
  upToDate: data?.status === true,
  msg: text(data?.msg),
})

/** One msg of Intelligere_status as one of APP_STATUS. */
const readAppStatus = (msg) => {
  const value = text(msg).toLowerCase()
  if (value === 'up to date' || value.endsWith(' up to date')) return APP_STATUS.UP_TO_DATE
  if (value.startsWith('update')) return APP_STATUS.UPDATE
  if (value.startsWith('install')) return APP_STATUS.INSTALL
  return APP_STATUS.UNKNOWN
}

/**
 * Intelligere_status's rows, as the screen uses them. The "Not found" row is
 * kept, marked `newConnection`: it is where a new PC is installed from, not a
 * PC, so it never counts as one.
 */
export const readPcRows = (data) =>
  (Array.isArray(data) ? data : [])
    .filter((row) => row && typeof row === 'object')
    .map((row) => {
      const newConnection = isNotFound(row.desktop_name)
      return {
        pcName: newConnection ? '' : text(row.desktop_name),
        version: isNotFound(row.version) ? '' : text(row.version),
        serviceStatus: isNotFound(row.service_status) ? '' : text(row.service_status),
        msg: text(row.msg),
        status: readAppStatus(row.msg),
        newConnection,
      }
    })

/**
 * Both calls, in the old order: intelligereExe first (which also asks every
 * running PC to report), then the per-PC list. Either failing rejects with
 * the backend's message (apiService), so nothing half-checked is shown.
 */
export const checkApplicationStatus = async (email) => {
  const exe = readExeInfo(await api.post(EXE_INFO_URL, { email }))
  const pcs = readPcRows(await api.post(PC_STATUS_URL, { email }))
  return { exe, pcs }
}

/* ------------------------------------------------------------------ */
/* One check at a time, shared by the sign-in and the button           */
/* ------------------------------------------------------------------ */

/**
 * The live answer, for the dashboard card (useSyncExternalStore):
 *   result   undefined - nothing checked this session yet (show the cache)
 *            null      - the last check failed (show nothing as current)
 *            { exe, pcs, checkedAt }
 */
const IDLE = Object.freeze({ loading: false, error: '', result: undefined })
let live = IDLE
let inFlight = null
const liveListeners = new Set()

const setLive = (next) => {
  live = next
  liveListeners.forEach((listener) => listener())
}

export const subscribeApplicationStatus = (listener) => {
  liveListeners.add(listener)
  return () => liveListeners.delete(listener)
}

export const getApplicationStatusSnapshot = () => live

/**
 * Runs checkApplicationStatus, or joins the one already running - so the
 * sign-in check and any number of clicks make one pair of calls. Resolves
 * to { ok: true, result } or { ok: false, error }; { stale: true } when the
 * user signed out meanwhile. A success is also saved to the cache.
 */
export const runApplicationStatusCheck = (email) => {
  if (inFlight) return inFlight
  const mine = epoch
  setLive({ ...live, loading: true, error: '' })

  const running = checkApplicationStatus(email).then(
    (fresh) => {
      if (mine !== epoch) return { ok: false, stale: true }
      saveCachedApplicationStatus(email, fresh)
      const result = { ...fresh, checkedAt: new Date().toISOString() }
      setLive({ loading: false, error: '', result })
      return { ok: true, result }
    },
    (failure) => {
      if (mine !== epoch) return { ok: false, stale: true }
      const error = failure?.message || 'The application status could not be checked.'
      // Never leave an older answer on screen as if it were this one.
      setLive({ loading: false, error, result: null })
      return { ok: false, error }
    },
  )
  inFlight = running
  running.finally(() => {
    if (inFlight === running) inFlight = null
  })
  return running
}

/** The numbers at the top of the details: real PCs only. */
export const summariseApplicationStatus = ({ exe, pcs }) => {
  const real = pcs.filter((row) => !row.newConnection)
  return {
    totalPcs: real.length,
    versions: [...new Set(real.map((row) => row.version).filter(Boolean))],
    latestVersion: exe?.latestVersion ?? '',
    needUpdate: real.filter((row) => row.status === APP_STATUS.UPDATE).length,
    needInstall: real.filter((row) => row.status === APP_STATUS.INSTALL).length,
    allUpToDate: real.length > 0 && real.every((row) => row.status === APP_STATUS.UP_TO_DATE),
  }
}

/* ------------------------------------------------------------------ */
/* The cache                                                           */
/* ------------------------------------------------------------------ */

/**
 * The last successful check, kept so the dashboard can say what it found
 * after a reload. Only a cache: a click always asks the server again, and a
 * failed check never overwrites it. It records whose check it is, and a
 * different signed-in email never sees it; logout wipes it with the rest of
 * storage (clearAll).
 */
const sameEmail = (a, b) => text(a).toLowerCase() !== '' && text(a).toLowerCase() === text(b).toLowerCase()

export const saveCachedApplicationStatus = (email, result) => {
  // A reply that lands after sign-out, or after another user signed in, is not kept.
  if (!sameEmail(email, getEmail())) return
  setItem(STORAGE_KEYS.INTELLIGERE_APP_STATUS, {
    email,
    checkedAt: new Date().toISOString(),
    exe: result.exe,
    pcs: result.pcs,
  })
}

/** The signed-in user's last check, or null. */
export const readCachedApplicationStatus = () => {
  const cached = getJSON(STORAGE_KEYS.INTELLIGERE_APP_STATUS)
  if (!cached || !sameEmail(cached.email, getEmail())) return null
  if (!cached.exe || !Array.isArray(cached.pcs)) return null
  // A check saved before exe_file became a URL holds a bare name: no link.
  return { ...cached, exe: { ...cached.exe, exeFile: readDownloadUrl(cached.exe.exeFile) } }
}

/* ------------------------------------------------------------------ */
/* Download                                                            */
/* ------------------------------------------------------------------ */

/**
 * Downloads the installer from exe_file's complete URL, as it came: a link to
 * it, clicked, the way the old donwloadExe did. An .exe is always saved, never
 * shown in a tab. Returns false, and does nothing, without a valid URL.
 */
export const downloadIntelligereExe = (exeFile) => {
  const url = readDownloadUrl(exeFile)
  if (!url) return false
  const anchor = document.createElement('a')
  anchor.style.display = 'none'
  anchor.href = url
  anchor.download = ''
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  return true
}
