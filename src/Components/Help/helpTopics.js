/**
 * WHICH HELP TOPIC BELONGS TO THE SCREEN THAT IS OPEN - worked out from the
 * URL, the same way AppRoutes picks the page:
 *
 *   const key = resolveHelpTopicKey(location.pathname)   // 'Bank Statement', 'dashboard', ... or null
 *   const topic = getHelpTopic(key)                      // ready to draw, or null
 *
 * The routes come from ROUTES and PRODUCT_MODULES themselves, so a new
 * product module is matched with no change here - it only needs its text in
 * helpContent.js. A new page outside the modules needs one line in
 * ROUTE_TOPICS.
 */

import { CircleHelp, CreditCard, LayoutGrid, LifeBuoy, UserCog, UserPlus } from 'lucide-react'

import { MODULE_NAV, PRODUCT_MODULES } from '@/Constants/dashboardModules'
import { ROUTES } from '@/Constants/routes'

import { HELP_TOPICS } from './helpContent'

const navIcon = (key) => MODULE_NAV.find((page) => page.key === key)?.icon

/** The pages outside the product modules: path -> topic key, plus the icon of its header. */
const ROUTE_TOPICS = [
  { path: ROUTES.DASHBOARD, key: 'dashboard', icon: LayoutGrid },
  { path: ROUTES.COMPANY_DETAILS, key: 'company-details', icon: navIcon('company') },
  { path: ROUTES.BANK_DETAILS, key: 'bank-details', icon: navIcon('bank') },
  { path: ROUTES.LEDGER_DETAILS, key: 'ledger-details', icon: navIcon('ledger') },
  { path: ROUTES.INVENTORY_DETAILS, key: 'inventory-details', icon: navIcon('inventory') },
  { path: ROUTES.PAYMENT, key: 'payment', icon: CreditCard },
  { path: ROUTES.PAYMENT_SUCCESS, key: 'payment', icon: CreditCard },
  { path: ROUTES.PAYMENT_STATUS, key: 'payment', icon: CreditCard },
  { path: ROUTES.PREMIUM_PAYMENT, key: 'payment', icon: CreditCard },
  { path: ROUTES.CREATE_SUB_USER, key: 'sub-user', icon: UserPlus },
  { path: ROUTES.PROFILE, key: 'profile', icon: UserCog },
  { path: ROUTES.ISSUE, key: 'issue', icon: LifeBuoy },
]

// React Router matches paths case-insensitively and ignores a trailing
// slash; module keys hold spaces and "/", which arrive percent-encoded.
const normalise = (path) => {
  let decoded = path
  try {
    decoded = decodeURIComponent(path)
  } catch {
    // A malformed escape: compare it as it is.
  }
  return decoded.replace(/\/+$/, '').toLowerCase() || '/'
}

const TOPIC_BY_PATH = new Map([
  ...ROUTE_TOPICS.map(({ path, key }) => [normalise(path), key]),
  ...PRODUCT_MODULES.map(({ path, key }) => [normalise(path), key]),
])

/** The help topic key of a URL path, or null when nothing is written for it. */
export const resolveHelpTopicKey = (pathname) => TOPIC_BY_PATH.get(normalise(pathname ?? '')) ?? null

/**
 * A topic, ready to draw: helpContent's entry plus its title and icon (a
 * product module's name and icon by default). null when there is none.
 */
export function getHelpTopic(key) {
  const content = key ? HELP_TOPICS[key] : null
  if (!content) return null
  const module = PRODUCT_MODULES.find((entry) => entry.key === key)
  const page = ROUTE_TOPICS.find((entry) => entry.key === key)
  return {
    key,
    ...content,
    title: content.title ?? module?.name ?? key,
    icon: module?.icon ?? page?.icon ?? CircleHelp,
    steps: content.steps ?? [],
  }
}

/** Whether a product module has help written for it (the dashboard's module list). */
export const hasHelpTopic = (key) => Boolean(HELP_TOPICS[key])

const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtube-nocookie.com']
const VIDEO_ID = /^[\w-]{6,20}$/

/**
 * A configured demo link, checked: { url, thumbnail } for an https YouTube
 * link (thumbnail null when the link names no single video, e.g. a
 * playlist), or null for an empty or unexpected value - the drawer then
 * says the demo is coming soon instead of opening a stray site.
 */
export function readYoutubeLink(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  let url
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || !YOUTUBE_HOSTS.includes(url.hostname)) return null

  const [first, second] = url.pathname.split('/').filter(Boolean)
  const id =
    url.hostname === 'youtu.be'
      ? first
      : url.searchParams.get('v') ?? (['embed', 'shorts', 'live'].includes(first) ? second : null)

  return {
    url: url.href,
    thumbnail: id && VIDEO_ID.test(id) ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null,
  }
}
