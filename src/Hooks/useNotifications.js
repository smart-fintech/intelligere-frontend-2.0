/**
 * THE BELL'S STATE - the unread count and the open panel's list, for the
 * company open in the header.
 *
 *   const {
 *     count, items, listLoaded, listLoading, listError, pendingIds, markingAll,
 *     hasCompany, leavingIds, arrivingIds,
 *     setPanelOpen, reloadList, markRead, markAllRead, finishLeaving, finishArriving,
 *   } = useNotifications()
 *
 * Mounted by the bell (Modules/Notification/Components/NotificationBell) and
 * nothing else. The state lives in this file, outside React, so the bell is
 * the only thing that re-renders when it changes - not the header, not the
 * page - and so the socket's handler always sees the current company.
 *
 * ------------------------------------------------------------------
 * THE RULES IT KEEPS
 * ------------------------------------------------------------------
 * 1. THE COUNT IS ONLY EVER THE SERVER'S. It is set from notifications/count/
 *    or from a socket message's unread_count - never +1/-1 here, and never
 *    before the backend has confirmed a read.
 * 2. ONE COMPANY AT A TIME. Switching company empties the bell, asks for the
 *    new company's count, and makes every reply still on its way for the old
 *    company land nowhere (`generation`). Socket messages for any other
 *    company are ignored.
 * 3. A REPLY NEVER UNDOES A NEWER ANSWER. A count request remembers which
 *    count it was asked over (`countVersion`); if the socket has set the
 *    count since, the reply is dropped.
 * 4. NO PILE-UPS. While a count or list request is running, asking again
 *    only books ONE more run for when it finishes - so a burst of socket
 *    messages costs two requests, not twenty, and nothing stale is reused.
 * 5. NOTHING WHILE SIGNED OUT, and everything is forgotten at sign-out.
 * 6. A READ ROW LEAVES, AND STAYS GONE. Once the backend confirms a read, the
 *    row is put in `leavingIds`: it stays in `items`, in its place, while the
 *    panel animates it out, and finishLeaving(id) then removes it. Its id is
 *    remembered (`readIds`) for this company, so a list reply that set off
 *    before the read, or a late popup, can never bring it back. The backend
 *    never makes a read notification unread again - an updated "Sub User
 *    Ledger Create" after a read is a NEW row with a new id.
 * 7. MARK ALL CLEARS ON THE BACKEND'S WORD. Once the PUT succeeds the list is
 *    emptied there and then - it does not wait for the socket's count message,
 *    which never comes while the socket is down, nor when nothing was unread.
 *    Every list reply that set off before that moment is thrown away
 *    (`listEpoch`), so a slow one cannot bring the old rows back.
 * 8. A READ NOBODY NEEDS IS CANCELLED. A company switch or sign-out aborts
 *    the count and list requests still on their way.
 */

import { useEffect, useSyncExternalStore } from 'react'

import { useActiveCompany } from '@/Hooks/useActiveCompany'
import { getEmail } from '@/Library/secureStorage'
import { toast } from '@/Library/toast'
import { isLoggedIn, onTokensChanged } from '@/Services/Auth/tokenService'
import {
  NOTIFICATION_MODULE,
  getNotifications,
  getUnreadCount,
  isForCompany,
  markAllNotificationsRead,
  markNotificationRead,
  notificationSocket,
  readSocketMessage,
} from '@/Services/Notification/notificationService'

/* ------------------------------------------------------------------ */
/* The store                                                          */
/* ------------------------------------------------------------------ */

const EMPTY = Object.freeze({
  // Whether the bell has a company to be about - false until the company
  // list has arrived, and while the user has none picked. Kept here, in the
  // snapshot, rather than read from `company` during render: the React
  // Compiler caches a render-time call that takes no arguments.
  hasCompany: false,
  count: 0,
  items: [],
  listLoaded: false, // the list has been read at least once for this company
  listLoading: false,
  listError: '',
  pendingIds: [], // notifications being marked read right now
  leavingIds: [], // read and confirmed: on their way out of the list (rule 6)
  arrivingIds: [], // came in live while the panel was open: they unfold in
  markingAll: false,
})

let state = EMPTY
const listeners = new Set()

const setState = (patch) => {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const getSnapshot = () => state

// Who and what the bell is about: { id, name, email }, or null.
let company = null
// Bumped on every company change (and sign-out): a reply that started under
// an older generation is about another company and is thrown away.
let generation = 0
// Bumped every time the count is set; see rule 3.
let countVersion = 0
let panelOpen = false

// Ids the backend has confirmed read, for the current company (rule 6).
const readIds = new Set()
const isReadHere = (id) => readIds.has(String(id))

const sameId = (a, b) => String(a) === String(b)
const isLeaving = (id) => state.leavingIds.some((leaving) => sameId(leaving, id))

/**
 * A list the server sent, as the panel shows it: rows already read here are
 * dropped, and a row still animating out keeps its place, so a reload that
 * lands mid-animation does not cut it off.
 */
const withLeavingRows = (rows) => {
  const next = rows.filter((row) => !isReadHere(row.id))
  state.items.forEach((item, index) => {
    if (isLeaving(item.id) && !next.some((row) => sameId(row.id, item.id))) {
      next.splice(Math.min(index, next.length), 0, item)
    }
  })
  return next
}

const countRun = { busy: false, again: false }
const listRun = { busy: false, again: false }

// The requests on their way, so a company switch or sign-out can cancel them.
let countAbort = null
let listAbort = null
const abortReads = () => {
  countAbort?.abort()
  listAbort?.abort()
  countAbort = null
  listAbort = null
}

// Bumped when Mark all as read succeeds: an older list reply is discarded (rule 7).
let listEpoch = 0

// What each popup last showed, by notification id, so the same socket
// message arriving twice gives one toast - while an UPDATED row (the "Sub
// User Ledger Create" counter keeps its id) still gives a new one.
const shownPopups = new Map()
const MAX_REMEMBERED_POPUPS = 200

const scopeKey = (scope) => (scope ? `${scope.id ?? ''}|${scope.name}|${scope.email}` : '')

const canAsk = () => Boolean(company?.name && company?.email && isLoggedIn())

/** The API's view of the company: { companyName, email }. */
const apiScope = () => ({ companyName: company.name, email: company.email })

/* ------------------------------------------------------------------ */
/* Count                                                              */
/* ------------------------------------------------------------------ */

const setServerCount = (count) => {
  countVersion += 1
  setState({ count })
}

const loadCount = async () => {
  if (!canAsk()) return
  if (countRun.busy) {
    countRun.again = true
    return
  }

  countRun.busy = true
  const asked = { generation, version: countVersion }
  const controller = new AbortController()
  countAbort = controller
  try {
    const count = await getUnreadCount(apiScope(), { signal: controller.signal })
    if (asked.generation === generation && asked.version === countVersion) setServerCount(count)
  } catch (error) {
    // The bell is in the background: a failure here is not worth a toast on
    // every page. The panel shows its own error when it is opened.
    if (!controller.signal.aborted) console.warn('[Notifications] Could not read the unread count:', error.message)
  } finally {
    if (countAbort === controller) countAbort = null
    countRun.busy = false
    if (countRun.again) {
      countRun.again = false
      loadCount()
    }
  }
}

/* ------------------------------------------------------------------ */
/* List                                                               */
/* ------------------------------------------------------------------ */

const loadList = async () => {
  if (!canAsk()) return
  if (listRun.busy) {
    listRun.again = true
    // Still loading, as far as the panel is concerned - even when the run
    // in flight was for the company before.
    if (!state.listLoading) setState({ listLoading: true, listError: '' })
    return
  }

  listRun.busy = true
  const asked = generation
  const epoch = listEpoch
  const controller = new AbortController()
  listAbort = controller
  setState({ listLoading: true, listError: '' })
  try {
    const items = await getNotifications(apiScope(), { signal: controller.signal })
    if (asked !== generation) return
    if (epoch !== listEpoch) {
      // Asked before Mark all as read went through - out of date. An open
      // panel asks again.
      if (panelOpen) listRun.again = true
      return
    }
    // A fresh list replaces the old: no live arrivals left to unfold.
    setState({ items: withLeavingRows(items), listLoaded: true, arrivingIds: [] })
  } catch (error) {
    if (asked === generation && !controller.signal.aborted) {
      setState({ listError: error.message || 'Could not load notifications.' })
    }
  } finally {
    if (listAbort === controller) listAbort = null
    listRun.busy = false
    if (asked === generation) setState({ listLoading: false })
    if (listRun.again) {
      listRun.again = false
      loadList()
    }
  }
}

/** Puts a notification at the top of the list, replacing an older copy of it. */
const putOnTop = (notification) => {
  const rest = state.items.filter((item) => !sameId(item.id, notification.id))
  setState({
    items: [notification, ...rest],
    // Only a row arriving in front of the user unfolds in.
    arrivingIds: panelOpen ? [...state.arrivingIds, notification.id] : state.arrivingIds,
  })
}

/** The panel has finished unfolding a live arrival. */
const finishArriving = (id) => {
  if (!state.arrivingIds.some((arriving) => sameId(arriving, id))) return
  setState({ arrivingIds: state.arrivingIds.filter((arriving) => !sameId(arriving, id)) })
}

/* ------------------------------------------------------------------ */
/* What the bell can do                                               */
/* ------------------------------------------------------------------ */

/**
 * The company (and user) the bell is about. Called by the hook whenever the
 * header's company changes; the same company again does nothing.
 */
const setScope = (next) => {
  const valid = next?.name && next?.email ? next : null
  if (scopeKey(valid) === scopeKey(company)) return

  generation += 1
  countVersion += 1
  company = valid
  abortReads()
  shownPopups.clear()
  readIds.clear()
  // Re-running requests belong to the old company; the new ones start below.
  countRun.again = false
  listRun.again = false
  state = { ...EMPTY, hasCompany: valid !== null }
  listeners.forEach((listener) => listener())

  loadCount()
  if (panelOpen) loadList()
}

/** The panel opened or closed. Opening reads the list again. */
const setPanelOpen = (open) => {
  panelOpen = open
  if (open) {
    loadList()
    return
  }
  // Closed mid-animation: nobody will see the rest, so the rows go now.
  if (state.leavingIds.length > 0 || state.arrivingIds.length > 0) {
    setState({
      items: state.items.filter((item) => !isLeaving(item.id)),
      leavingIds: [],
      arrivingIds: [],
    })
  }
}

/** The panel has finished animating a read row out: it leaves the list. */
const finishLeaving = (id) => {
  if (!isLeaving(id)) return
  setState({
    items: state.items.filter((item) => !sameId(item.id, id)),
    leavingIds: state.leavingIds.filter((leaving) => !sameId(leaving, id)),
  })
}

const isPending = (id) => state.pendingIds.some((pending) => String(pending) === String(id))

/**
 * After a confirmed read the count is the socket's to send. Only when the
 * socket is not open right now is it read over the API instead, so the bell
 * cannot stay wrong while the connection is coming back.
 */
const countAfterRead = () => {
  if (!notificationSocket.isSocketOpen()) loadCount()
}

/** Marks one notification read - once, however often it is clicked. */
const markRead = async (id) => {
  if (!canAsk() || isPending(id) || isLeaving(id) || isReadHere(id)) return
  const item = state.items.find((one) => sameId(one.id, id))
  if (item?.isRead) return

  const asked = generation
  setState({ pendingIds: [...state.pendingIds, id] })
  try {
    // Any 2xx is the backend's "Notification marked as read"; a failure
    // throws (apiService) and the row stays where it is, ready for a retry.
    await markNotificationRead(apiScope(), id)
    if (asked !== generation) return
    // Confirmed: the row starts leaving (the panel animates it out and calls
    // finishLeaving). The count still only comes from the server.
    readIds.add(String(id))
    // Still listed (Mark all as read may have emptied the list meanwhile)?
    if (state.items.some((one) => sameId(one.id, id))) setState({ leavingIds: [...state.leavingIds, id] })
    countAfterRead()
  } catch (error) {
    if (asked === generation) toast.error(error.message || 'Could not mark the notification as read.')
  } finally {
    if (asked === generation) {
      setState({ pendingIds: state.pendingIds.filter((pending) => String(pending) !== String(id)) })
    }
  }
}

/** Marks every unread notification of the company read. */
const markAllRead = async () => {
  if (!canAsk() || state.markingAll) return

  const asked = generation
  const versionAtClick = countVersion
  setState({ markingAll: true })
  try {
    await markAllNotificationsRead(apiScope())
    if (asked !== generation) return
    // Confirmed (rule 7): every listed row is read, and stays gone.
    state.items.forEach((one) => readIds.add(String(one.id)))
    listEpoch += 1
    setState({ items: [], leavingIds: [], arrivingIds: [], listLoaded: true, listError: '' })
    // The backend has just said nothing is unread, so the bell shows 0 - unless
    // the socket has sent a count since the click, which is newer and wins
    // (a notification saved in between). Never a guess, never a -1.
    if (countVersion === versionAtClick) setServerCount(0)
    countAfterRead()
  } catch (error) {
    if (asked === generation) toast.error(error.message || 'Could not mark the notifications as read.')
  } finally {
    if (asked === generation) setState({ markingAll: false })
  }
}

/* ------------------------------------------------------------------ */
/* The socket                                                         */
/* ------------------------------------------------------------------ */

const showPopup = (notification) => {
  const key = String(notification.id)
  const fingerprint = `${notification.title}|${notification.description}|${notification.createdAt}`
  if (shownPopups.get(key) === fingerprint) return false

  shownPopups.delete(key)
  shownPopups.set(key, fingerprint)
  if (shownPopups.size > MAX_REMEMBERED_POPUPS) shownPopups.delete(shownPopups.keys().next().value)

  toast.info(notification.title || 'New notification', {
    description: notification.description || undefined,
    // One toast per notification, so two alerts with the same title both
    // show, and an updated row replaces its own toast.
    id: `notification:${key}`,
  })
  return true
}

const handleSocketMessage = (data) => {
  const message = readSocketMessage(data)
  if (!message || !canAsk() || !isForCompany(message, company)) return

  if (message.unreadCount != null) setServerCount(message.unreadCount)

  if (message.action === 'popup' && message.notification) {
    // A late popup about a row already read here is old news.
    if (isReadHere(message.notification.id)) return
    const isNew = showPopup(message.notification)
    // Into the list once it has been read for this company; a closed panel
    // reads the whole list again when it opens anyway.
    if (isNew && state.listLoaded) putOnTop(message.notification)
    return
  }

  // A count change means rows were read or added somewhere: the open list
  // is read again so it matches the server.
  if (message.action === 'count' && panelOpen) loadList()
}

/**
 * Messages sent while the connection was down are not sent again, so after
 * a RE-connect the count (and an open list) is read once more. The first
 * open needs nothing - the company's first count is already on its way.
 */
let socketWasOpen = false
const handleSocketOpen = () => {
  if (socketWasOpen) {
    loadCount()
    if (panelOpen) loadList()
  }
  socketWasOpen = true
}

/* ------------------------------------------------------------------ */
/* Sign-out                                                           */
/* ------------------------------------------------------------------ */

onTokensChanged((accessToken) => {
  if (accessToken) return
  // The socket itself is closed by SocketProvider; this forgets the rest.
  company = null
  generation += 1
  countVersion += 1
  abortReads()
  panelOpen = false
  socketWasOpen = false
  shownPopups.clear()
  readIds.clear()
  countRun.again = false
  listRun.again = false
  state = EMPTY
  listeners.forEach((listener) => listener())
})

/* ------------------------------------------------------------------ */
/* The hook                                                           */
/* ------------------------------------------------------------------ */

export const useNotifications = () => {
  const { activeCompanyId, activeCompanyName } = useActiveCompany()
  // The signed-in user's own email (an owner's, or a sub user's).
  const email = getEmail() || ''
  const name = activeCompanyName.trim() ? activeCompanyName : ''

  // On mount, and whenever the company in the header changes.
  useEffect(() => {
    setScope({ id: activeCompanyId, name, email })
  }, [activeCompanyId, name, email])

  // The panel is gone with the bell; forget that it was open.
  useEffect(() => () => setPanelOpen(false), [])

  // Only listens. The connection itself is SocketProvider's: opened once at
  // sign-in and kept for the whole session, whether or not the bell is on
  // screen. Subscribing here directly rather than through useWebSocket keeps
  // the bell from re-rendering on every connecting/closed change - nothing
  // in it shows the connection status. Both handlers live at module level,
  // so this runs once per mount.
  useEffect(() => {
    const stopMessages = notificationSocket.onMessage(handleSocketMessage, {
      module: NOTIFICATION_MODULE,
    })
    const stopOpen = notificationSocket.onOpen(handleSocketOpen)
    return () => {
      stopMessages()
      stopOpen()
    }
  }, [])

  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  return {
    ...snapshot,
    setPanelOpen,
    reloadList: loadList,
    markRead,
    markAllRead,
    finishLeaving,
    finishArriving,
  }
}

export default useNotifications
