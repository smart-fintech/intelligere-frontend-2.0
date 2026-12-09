/**
 * A FLOATING BUTTON THE USER CAN DRAG ANYWHERE ON THE SCREEN - and find it
 * there again after a reload:
 *
 *   const drag = useDraggablePosition({ id: 'helpButton', getMargin, getDefault })
 *
 *   <div ref={drag.ref} style={drag.style} {...drag.handlers} className="fixed touch-none select-none">
 *     <button onClick={...}>HELP</button>
 *   </div>
 *
 *   id          the button's name in storage - one per button, so moving one
 *               never moves another
 *   getMargin   (viewportWidth) => { x, y }: how close to the window's edges
 *               the button may go, in px
 *   getDefault  ({ vw, vh, w, h }) => { left, top }: where it sits, in px,
 *               until the user moves it (and after a reset)
 *
 * Returns
 *   ref        for the positioned element (the wrapper, not the button)
 *   style      its left / top (hidden until its size is known, so it never
 *              shows in the wrong place for a frame)
 *   handlers   onPointerDown, for the same element
 *   dragging   true while it is being moved
 *   docked     'left' | 'right' | null - it touches that edge of the window
 *
 * DRAGGING: pointer events, so mouse, touch and pen all work. Nothing moves
 * until the pointer has travelled DRAG_THRESHOLD px, so an ordinary click or
 * tap is still a click; the click that ends a real drag is swallowed. The
 * element needs `touch-action: none` (touch-none) or a touch drag scrolls
 * the page instead.
 *
 * WHERE IT IS KEPT: localStorage FLOATING_POSITIONS_KEY, in plain text like
 * the theme (Library/theme.js) - it is not sensitive:
 *
 *   { "helpButton": { "x": 1, "y": 0.18 }, "askButton": { "x": 1, "y": 0.86 } }
 *
 * x / y are FRACTIONS (0-1) of the room the button has to move in, not
 * pixels: 1 is the right / bottom edge whatever the window's size. So a
 * button parked on the right edge stays on it when the window is resized or
 * a phone is turned, and it can never end up outside the window. Logout
 * clears localStorage, so positions are back to the defaults after it.
 *
 * Dropping one floating button on another moves it just clear of it
 * (avoidOthers), so the two never end up stacked.
 */

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'

export const FLOATING_POSITIONS_KEY = 'floating_buttons'

const DRAG_THRESHOLD = 5
// The space kept between two floating buttons.
const GAP = 8

/* ---------------- Storage ---------------- */

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max))

const readAll = () => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(FLOATING_POSITIONS_KEY) ?? 'null')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

const readSaved = (id) => {
  const saved = readAll()[id]
  if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return null
  return { x: clamp(saved.x, 0, 1), y: clamp(saved.y, 0, 1) }
}

const writeSaved = (id, position) => {
  try {
    window.localStorage.setItem(FLOATING_POSITIONS_KEY, JSON.stringify({ ...readAll(), [id]: position }))
  } catch {
    // Storage blocked or full: the button simply stays where it was dropped
    // until the next reload.
  }
}

// Every mounted button, so a reset reaches all of them at once.
const resetListeners = new Set()

/** Puts every floating button back where it starts (Help drawer's "Reset"). */
export function resetFloatingPositions() {
  try {
    window.localStorage.removeItem(FLOATING_POSITIONS_KEY)
  } catch {
    // Nothing saved could be removed - the buttons still move back below.
  }
  resetListeners.forEach((listener) => listener())
}

/* ---------------- Geometry ---------------- */

// The window's size, re-read on resize (a phone's rotation fires it too).
const subscribeViewport = (onChange) => {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}
const viewportWidth = () => window.innerWidth
const viewportHeight = () => window.innerHeight

// Where the button's top-left corner may go.
const boundsFor = (vw, vh, w, h, margin) => ({
  minLeft: margin.x,
  maxLeft: vw - margin.x - w,
  minTop: margin.y,
  maxTop: vh - margin.y - h,
})

const clampTo = ({ left, top }, bounds) => ({
  left: clamp(left, bounds.minLeft, bounds.maxLeft),
  top: clamp(top, bounds.minTop, bounds.maxTop),
})

const toPixels = ({ x, y }, bounds) => ({
  left: bounds.minLeft + x * Math.max(0, bounds.maxLeft - bounds.minLeft),
  top: bounds.minTop + y * Math.max(0, bounds.maxTop - bounds.minTop),
})

const round = (value) => Math.round(value * 10000) / 10000

const toFraction = ({ left, top }, bounds) => {
  const rangeX = bounds.maxLeft - bounds.minLeft
  const rangeY = bounds.maxTop - bounds.minTop
  return {
    x: rangeX > 0 ? round(clamp((left - bounds.minLeft) / rangeX, 0, 1)) : 1,
    y: rangeY > 0 ? round(clamp((top - bounds.minTop) / rangeY, 0, 1)) : 0,
  }
}

// The positioned element of every floating button on screen, by id.
const placed = new Map()

const overlaps = (a, b) =>
  a.left < b.right + GAP && a.left + a.width > b.left - GAP && a.top < b.bottom + GAP && a.top + a.height > b.top - GAP

/** `position`, or the nearest spot next to any other floating button it would cover. */
function avoidOthers(id, position, size, bounds) {
  let next = position
  placed.forEach((element, otherId) => {
    if (otherId === id || !element.isConnected) return
    const other = element.getBoundingClientRect()
    if (!other.width || !overlaps({ ...next, width: size.w, height: size.h }, other)) return
    const fits = (spot) =>
      spot.left >= bounds.minLeft && spot.left <= bounds.maxLeft && spot.top >= bounds.minTop && spot.top <= bounds.maxTop
    const distance = (spot) => Math.abs(spot.left - next.left) + Math.abs(spot.top - next.top)
    const spots = [
      { left: next.left, top: other.bottom + GAP },
      { left: next.left, top: other.top - GAP - size.h },
      { left: other.right + GAP, top: next.top },
      { left: other.left - GAP - size.w, top: next.top },
    ]
      .filter(fits)
      .sort((a, b) => distance(a) - distance(b))
    if (spots.length) next = spots[0]
  })
  return next
}

/* ---------------- The hook ---------------- */

export default function useDraggablePosition({ id, getMargin, getDefault }) {
  const vw = useSyncExternalStore(subscribeViewport, viewportWidth)
  const vh = useSyncExternalStore(subscribeViewport, viewportHeight)

  // The positioned element. State, not a ref: the ASK button leaves the page
  // while the Copilot is open and comes back as a new element.
  const [node, setNode] = useState(null)
  const [size, setSize] = useState(null)
  const [saved, setSaved] = useState(() => readSaved(id))
  // Where it is while being dragged (px); null otherwise.
  const [drag, setDrag] = useState(null)

  // Its size (it changes at the sm breakpoint), measured before the first
  // paint - a ResizeObserver reports once as soon as it starts observing.
  useLayoutEffect(() => {
    if (!node) return undefined
    placed.set(id, node)
    const observer = new ResizeObserver(() => {
      const w = node.offsetWidth
      const h = node.offsetHeight
      setSize((previous) => (previous?.w === w && previous?.h === h ? previous : { w, h }))
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
      if (placed.get(id) === node) placed.delete(id)
    }
  }, [id, node])

  useEffect(() => {
    const onReset = () => setSaved(null)
    resetListeners.add(onReset)
    return () => resetListeners.delete(onReset)
  }, [])

  const w = size?.w ?? 0
  const h = size?.h ?? 0
  const bounds = boundsFor(vw, vh, w, h, getMargin(vw))
  const position = drag ?? clampTo(saved ? toPixels(saved, bounds) : getDefault({ vw, vh, w, h }), bounds)

  const docked =
    position.left <= bounds.minLeft + 1 ? 'left' : position.left >= bounds.maxLeft - 1 ? 'right' : null

  const onPointerDown = (event) => {
    // Primary button only (a touch or pen contact is button 0 as well).
    if (event.button !== 0 || !node) return
    const pointerId = event.pointerId
    const start = { x: event.clientX, y: event.clientY, left: position.left, top: position.top }
    // Read fresh on every move: the window may be resized mid-drag.
    const currentBounds = () => {
      const width = window.innerWidth
      return boundsFor(width, window.innerHeight, node.offsetWidth, node.offsetHeight, getMargin(width))
    }
    let last = null

    const onMove = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return
      const dx = moveEvent.clientX - start.x
      const dy = moveEvent.clientY - start.y
      if (!last && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      last = clampTo({ left: start.left + dx, top: start.top + dy }, currentBounds())
      setDrag(last)
    }

    const onEnd = (endEvent) => {
      if (endEvent.pointerId !== pointerId) return
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      if (!last) return

      // The click that follows this pointerup (in the same task) is the end
      // of the drag, not a press of the button: swallowed before anything
      // sees it. The listener is gone after that task either way.
      const swallowClick = (clickEvent) => {
        clickEvent.preventDefault()
        clickEvent.stopPropagation()
      }
      window.addEventListener('click', swallowClick, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 0)

      const finalBounds = currentBounds()
      const dropped = avoidOthers(id, last, { w: node.offsetWidth, h: node.offsetHeight }, finalBounds)
      const fraction = toFraction(dropped, finalBounds)
      writeSaved(id, fraction)
      setSaved(fraction)
      setDrag(null)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
  }

  return {
    ref: setNode,
    style: { left: position.left, top: position.top, visibility: size ? undefined : 'hidden' },
    handlers: { onPointerDown },
    dragging: drag !== null,
    docked,
  }
}
