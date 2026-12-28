import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LogIn, Mail } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { Field, PasswordField } from '@/Components/Common/FormFields'
import { Button } from '@/Components/ui/button'
import { ROUTES } from '@/Constants/routes'
import { toast } from '@/Library/toast'
import { cn } from '@/Library/utils'
import { sharedRequest } from '@/Services/Global/apiHelpers'
import { api } from '@/Services/Global/apiService'
import AuthShell from '../Components/AuthShell'

// The values the form starts out with.
const EMPTY_FORM = { email: '', password: '' }

/* ------------------------------------------------------------------ */
/* The announcement above the form (tally/generalmessage/)            */
/* ------------------------------------------------------------------ */

// Only what is listed here gets through. Any other tag is unwrapped (its text
// is kept), and the DROPPED ones go together with their content.
// Utils/richText has a sanitizer too, but it removes links, colours and font
// sizes on purpose, and this message needs them.
const ALLOWED_TAGS = new Set(
  'a b big br center code div em font h1 h2 h3 h4 h5 h6 hr i li mark ol p s small span strike strong sub sup u ul'.split(' '),
)
const DROPPED_TAGS = new Set(
  'script style iframe frame object embed noscript template textarea select title svg math audio video'.split(' '),
)
const ALLOWED_STYLES = [
  'color', 'background-color', 'font-size', 'font-weight', 'font-style', 'font-family', 'text-decoration-line', 'text-align',
]
const FONT_ATTRIBUTES = ['color', 'size', 'face']
const LINK_PROTOCOLS = ['http:', 'https:', 'mailto:', 'tel:']

// The link as a full URL, or null for anything that is not a plain link (javascript:, data: ...).
const safeLink = (href) => {
  const raw = (href ?? '').trim()
  if (!raw) return null
  try {
    const url = new URL(/^www\./i.test(raw) ? `https://${raw}` : raw, window.location.origin)
    return LINK_PROTOCOLS.includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

// Copies the allowed parts of `source` into `target`, building every element
// afresh, so an attribute that is not named here (onclick, id ...) never makes it.
const copySafe = (source, target) => {
  for (const node of source.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      target.append(node.data)
      continue
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue

    const tag = node.localName
    if (DROPPED_TAGS.has(tag)) continue
    if (!ALLOWED_TAGS.has(tag)) {
      copySafe(node, target)
      continue
    }

    const element = target.ownerDocument.createElement(tag)
    for (const property of ALLOWED_STYLES) {
      const value = node.style.getPropertyValue(property)
      if (value) element.style.setProperty(property, value)
    }
    if (tag === 'font') {
      for (const name of FONT_ATTRIBUTES) {
        if (node.hasAttribute(name)) element.setAttribute(name, node.getAttribute(name))
      }
    }
    const href = tag === 'a' ? safeLink(node.getAttribute('href')) : null
    if (href) {
      element.setAttribute('href', href)
      element.setAttribute('target', '_blank')
      element.setAttribute('rel', 'noopener noreferrer')
    }
    copySafe(node, element)
    target.append(element)
  }
}

// The message as safe HTML - '' when there is nothing to read in it. A parsed
// document is inert: nothing in it runs or loads while it is being read.
const toSafeMessage = (message) => {
  if (typeof message !== 'string' || !message.trim()) return ''
  const parser = new DOMParser()
  const clean = parser.parseFromString('', 'text/html').body
  copySafe(parser.parseFromString(message, 'text/html').body, clean)
  return clean.textContent.trim() ? clean.innerHTML : ''
}

const MESSAGE_URL = 'tally/generalmessage/'
// Pixels a second. One crossing is the box's width plus the message's, so a
// longer message takes longer and every message moves at the same speed.
const SCROLL_SPEED = 60

// The site's CSS reset flattens these, so they are given their look back.
const MESSAGE_CLASS =
  '[&_a]:font-medium [&_a]:text-[#13669a] [&_a]:underline [&_a]:underline-offset-2 [&_:is(h1,h2,h3,h4,h5,h6)]:font-bold [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5'

/**
 * The general message, at the top centre of the page around `children`. It
 * asks for the message itself and keeps its own state, so the form never waits
 * for it: no message, or a failed call, simply shows nothing.
 *
 * The message crosses the strip from right to left, again and again: it comes
 * in from outside the right edge and leaves the left one completely before
 * the next round (the `marquee` class in index.css - one copy, no timer). It
 * pauses under the mouse or while one of its links has the keyboard focus.
 * With reduced motion it stays still and wraps onto more lines instead.
 */
function LoginAnnouncement({ children }) {
  const [html, setHtml] = useState('')
  // One crossing in seconds (0 = not measured yet: the class's own default),
  // and the room the strip takes at the top of the page.
  const [layout, setLayout] = useState({ duration: 0, space: 0 })
  const stripRef = useRef(null)
  const windowRef = useRef(null)
  const messageRef = useRef(null)

  useEffect(() => {
    let active = true
    sharedRequest(MESSAGE_URL, null, () => api.get(MESSAGE_URL, { skipAuth: true, skipSession: true }))
      .then((data) => {
        if (active) setHtml(toSafeMessage(data?.message))
      })
      // An announcement that cannot be read is not worth interrupting a sign-in for.
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  // Measured before the first paint, then again whenever a size changes
  // (window resized, font loaded).
  useLayoutEffect(() => {
    if (!html) return undefined
    const measure = () => {
      const strip = stripRef.current
      const distance = windowRef.current.clientWidth + messageRef.current.offsetWidth
      // To a tenth of a second, so a pixel's change in size does not restart it.
      const duration = Math.max(1, Math.round((distance / SCROLL_SPEED) * 10) / 10)
      const space = strip.offsetTop * 2 + strip.offsetHeight
      setLayout((previous) =>
        previous.duration === duration && previous.space === space ? previous : { duration, space },
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    for (const ref of [stripRef, windowRef, messageRef]) observer.observe(ref.current)
    return () => observer.disconnect()
  }, [html])


  return (
    // The strip lies over the page's empty top edge. The same room is kept free
    // above AND below the form, so the form stays exactly where it was, and only
    // a screen too short for both gets taller.
    <div
      className={cn('relative', html && '[&>div]:py-(--announcement-space)')}
      style={html ? { '--announcement-space': `${layout.space}px` } : undefined}
    >
      {html ? (
        // White in dark mode too: the message's own colours are picked for a
        // light background. No shadow - a flat strip with a light border. A
        // fixed width (the side gaps leave the theme switch free), because the
        // message crosses the whole of it.
        <aside
          ref={stripRef}
          aria-label="Announcement"
          className="absolute inset-x-14 top-3 z-10 mx-auto w-[min(48rem,calc(100%-7rem))] animate-in rounded-2xl  px-4 py-2.5 text-base text-slate-800 duration-500 fade-in-0 motion-reduce:animate-none sm:top-4 sm:px-6"
        >
          <div
            ref={windowRef}
            className="marquee"
            // Tabbing to a link out of sight scrolls it into view; this undoes that afterwards.
            onBlur={(event) => {
              event.currentTarget.scrollLeft = 0
            }}
          >
            <div
              className="marquee-track"
              style={layout.duration ? { '--marquee-duration': `${layout.duration}s` } : undefined}
            >
              <div ref={messageRef} className={MESSAGE_CLASS} dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          </div>
        </aside>
      ) : null}
      {children}
    </div>
  )
}

export default function Login() {
  // `useNavigate` is how you move to another URL from inside JavaScript
  // (a <Link> is for something the user clicks). We use it after a
  // successful login to send the user on to the dashboard.
  const navigate = useNavigate()

  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})

  // True while the API call is in flight - used to disable the button so the
  // user cannot fire the same login twice.
  const [submitting, setSubmitting] = useState(false)

  // One handler for every field: pass the field name and its new value.
  const setField = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }))
    // Clear that field's error as soon as the user edits it.
    setErrors((previous) => ({ ...previous, [field]: undefined }))
  }

  // Checks the form and returns an object of error messages.
  // An empty object means everything passed.
  const validate = () => {
    const found = {}

    if (!form.email.trim()) found.email = 'Email is required'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
      found.email = 'Enter a valid email address'

    if (!form.password) found.password = 'Password is required'

    return found
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    const found = validate()
    setErrors(found)

    // Stop here if anything failed validation.
    if (Object.keys(found).length > 0) return

    setSubmitting(true)

    try {
      // Just the call. The tokens and user details in the response are
      // written to localStorage centrally (see Services/Global/apiService.js), so
      // there is nothing to save here.
      const data = await api.post('useraccount/login/', {
        email: form.email.trim().toLowerCase(),
        password: form.password,
      })

      // ---- Signed in: go to the dashboard, NOW ----
      // A successful sign-in is the only thing this waits for. The profile
      // is not asked for here at all - AppLayout loads it as the dashboard's
      // shell mounts, in the background, and the header fills itself in when
      // it arrives. So a slow, failing or unreachable profile API can never
      // keep anyone on this screen: this page no longer knows it exists.
      //
      // `replace: true` drops the login page from the history, so pressing
      // Back from the dashboard does not return to a form already used.
      navigate(ROUTES.DASHBOARD, { replace: true })

      toast.success(data?.msg)
    } catch (error) {
      // `error.message` is the text the backend sent back, nothing else.
      toast.error(error.message)
    } finally {
      // `finally` runs whether it worked or not, so the button can never
      // stay stuck on "Signing in...".
      setSubmitting(false)
    }
  }

  return (
    <LoginAnnouncement>
      <AuthShell
        footer={
          <>
            New to Intelligere?
            <Button asChild variant="secondary"  className="mt-1 border-1 border-brand/40">
              <Link to={ROUTES.REGISTER}>Register Here</Link>
            </Button>
            {/* Procurement's vendors sign in to their own portal. */}
            <Link to={ROUTES.VENDOR_LOGIN} className="mt-1 text-xs font-medium text-brand underline-offset-4 hover:underline">
              Vendor? Login to the Vendor Portal
            </Link>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Field
            id="email"
            label="Email"
            required
            icon={Mail}
            type="email"
            placeholder="Email"
            autoComplete="email"
            value={form.email}
            error={errors.email}
            onChange={(e) => setField('email', e.target.value)}
          />

          {/* The show / hide eye is part of PasswordField. */}
          <PasswordField
            id="password"
            label="Password"
            required
            placeholder="Password"
            autoComplete="current-password"
            value={form.password}
            error={errors.password}
            onChange={(e) => setField('password', e.target.value)}
          />

          {/* ---------- Forgot password ----------
              Sits right under the password box, pushed to the right.
              <Link> is the router's replacement for <a>: it changes the URL
              without reloading the whole page. */}
          <div className="flex justify-end">
            <Link
              to={ROUTES.FORGOT_PASSWORD}
              className="text-sm font-medium text-brand underline-offset-4 transition-colors hover:text-brand-dark hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          {/* ---------- Submit ----------
              The standard action button, full width. `loading` disables it
              while the request is running, so one click = one attempt. */}
          <Button type="submit" icon={LogIn} loading={submitting} className="w-full">
            {submitting ? 'Logging in...' : 'Login'}
          </Button>
        </form>
      </AuthShell>
    </LoginAnnouncement>
  )
}
