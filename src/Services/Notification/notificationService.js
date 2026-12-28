/**
 * THE BELL - its four API calls, its own WebSocket, and how to read what that
 * socket says. Nothing here holds state or shows anything: the bell's state
 * is Hooks/useNotifications, the panel is Modules/Notification.
 *
 * ------------------------------------------------------------------
 * THE API (every call needs the sign-in token - apiService adds it)
 * ------------------------------------------------------------------
 *   POST notifications/count/   { company_name, email }
 *        -> { unread_count }
 *   POST notifications/         { company_name, email }
 *        -> [{ id, title, description, is_read, company_name, created_at }]
 *           the company's UNREAD notifications only, newest first;
 *           created_at is already formatted ("26-Oct-26 03:45 PM");
 *           an approval's also has data: { type: "document_approval", ... }
 *   PUT  notifications/         { company_name, email, id }      -> { msg }
 *   PUT  notifications/         { company_name, email, id: "all" } -> { msg }
 *
 *   A 400 { msg } is "company name is required", "email is required",
 *   "Company not found" (also when the email is neither the company's owner
 *   nor one of its sub users) or "Notification not found".
 *
 * Notifications belong to a COMPANY: its owner and all its sub users share
 * the same ones and the same unread count. `email` is the SIGNED-IN user's
 * own (owner or sub user) - the backend only uses it to check access.
 *
 * ------------------------------------------------------------------
 * THE SOCKET:  ws(s)://<server>/ws/notifications/?uuid=<signed-in uuid>
 * ------------------------------------------------------------------
 * Receive-only - nothing is ever sent on it. Only bell messages arrive:
 *
 *   { module: "notification", action: "popup", company_id, company_name,
 *     notification: { ...same fields as the list... }, unread_count }
 *       a notification was saved - or an existing one was updated: the
 *       "Sub User Ledger Create" row keeps its id and only its count
 *       ("2 New Ledger..." -> "3 New Ledger...") and time change
 *   { module: "notification", action: "count", company_id, company_name,
 *     unread_count }
 *       something was read (here, in another tab, or by another user of the
 *       company), or a batch was saved without popups
 *
 * unread_count is always the company's WHOLE count, never a +1/-1. Every
 * open app of the company's owner and sub users gets every message, for
 * every company they belong to, so each message is checked against the
 * company open in the header (isForCompany).
 *
 * The socket is separate from the app's shared one (ws/tally-connector/) and
 * from the footer's Tally check, so the Tally conversations never see bell
 * messages and the bell never sees theirs.
 */

import { ENV } from '@/Config/env'
import { api } from '@/Services/Global/apiService'
import { createSocket } from '@/Services/Global/socketService'

const NOTIFICATIONS_URL = 'notifications/'
const COUNT_URL = 'notifications/count/'

/** After WS_BASE_URL (ws://127.0.0.1:8000/ locally, wss://api.digitaldocsys.in/ live). */
const SOCKET_PATH = 'ws/notifications/'

/** The `module` of every bell message. */
export const NOTIFICATION_MODULE = 'notification'

/**
 * The bell's connection - created once, here, never in a component.
 * keepAlive: it stays up for the whole session and comes back by itself
 * after a drop or a backend restart. Allowed on sign-in and closed on
 * sign-out by SocketProvider, like the other two.
 */
export const notificationSocket = createSocket({
  name: 'Notification WS',
  // ws://127.0.0.1:8000/ locally, wss://api.digitaldocsys.in/ in production -
  // both from VITE_API_WEBSOCKET_URL. Without it there is no address to use
  // (env.js already says so in development), so nothing is attempted.
  buildUrl: (uuid) =>
    ENV.WS_BASE_URL ? `${ENV.WS_BASE_URL}${SOCKET_PATH}?uuid=${encodeURIComponent(uuid)}` : null,
  keepAlive: true,
})

// Development only: when Vite hot-reloads this file it builds a new
// connection, and the old one - which never gives up - would go on retrying
// (or stay open) beside it until the page is reloaded.
if (import.meta.hot) import.meta.hot.dispose(() => notificationSocket.disconnect())

/* ------------------------------------------------------------------ */
/* API                                                                */
/* ------------------------------------------------------------------ */

const scope = ({ companyName, email }) => ({ company_name: companyName, email })

/**
 * The two reads take axios options as a second argument, for `{ signal }`:
 * the bell cancels a read that a company switch or sign-out has made useless.
 */

/** The company's unread count, as a number (0 when the reply has none). */
export const getUnreadCount = async (company, options) => {
  const data = await api.post(COUNT_URL, scope(company), options)
  return toCount(data?.unread_count) ?? 0
}

/** The company's unread notifications, newest first, as the backend orders them. */
export const getNotifications = async (company, options) => {
  const data = await api.post(NOTIFICATIONS_URL, scope(company), options)
  return Array.isArray(data) ? data.map(readNotification).filter(Boolean) : []
}

/** Marks one read. The new count comes back over the socket. */
export const markNotificationRead = (company, id) =>
  api.put(NOTIFICATIONS_URL, { ...scope(company), id })

/** Marks every unread one of the company read. */
export const markAllNotificationsRead = (company) =>
  api.put(NOTIFICATIONS_URL, { ...scope(company), id: 'all' })

/* ------------------------------------------------------------------ */
/* Reading                                                            */
/* ------------------------------------------------------------------ */

/** A whole, non-negative count - or null when the value is not one. */
const toCount = (value) => {
  const number = Number(value)
  return value !== null && value !== '' && Number.isInteger(number) && number >= 0 ? number : null
}

/** One notification as the panel uses it, or null without an id. */
export const readNotification = (row) => {
  if (!row || typeof row !== 'object' || row.id == null) return null
  return {
    id: row.id,
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    isRead: row.is_read === true,
    companyName: String(row.company_name ?? ''),
    createdAt: String(row.created_at ?? ''),
    // About a document approval: a click opens the Approvals (NotificationBell).
    approval: row.data?.type === 'document_approval',
  }
}

/**
 * A bell message, or null for anything else:
 *   { action: 'popup' | 'count', companyId, companyName, unreadCount, notification }
 * unreadCount is null when the message carries none; notification only on a popup.
 */
export const readSocketMessage = (data) => {
  if (!data || typeof data !== 'object' || data.module !== NOTIFICATION_MODULE) return null
  if (data.action !== 'popup' && data.action !== 'count') return null

  return {
    action: data.action,
    companyId: data.company_id ?? null,
    companyName: String(data.company_name ?? ''),
    unreadCount: toCount(data.unread_count),
    notification: data.action === 'popup' ? readNotification(data.notification) : null,
  }
}

const sameName = (a, b) => a.trim() !== '' && a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * True when a socket message is about `company` ({ id, name }), the company
 * open in the header. The id decides whenever both sides have one (it is the
 * same companydata id the company list calls company_id); the name only when
 * one of them has no id. A message with neither is nobody's.
 */
export const isForCompany = (message, company) => {
  if (!message || !company) return false

  const theirs = message.companyId
  const ours = company.id
  if (theirs != null && theirs !== '' && ours != null && ours !== '') {
    return String(theirs) === String(ours)
  }
  return sameName(message.companyName, company.name ?? '')
}
