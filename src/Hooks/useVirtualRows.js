import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

/**
 * WINDOWING A LIST IN ITS OWN SCROLL BOX - only the rows in sight (and a few
 * either side) are drawn; the rows left out are padding of the right height
 * above and below, so the box is as tall and scrolls as far as with every row.
 *
 *   const rows = useVirtualRows({ keys })          // keys: one string per row, in order
 *
 *   <div ref={rows.attachScrollBox} className="max-h-96 overflow-y-auto">
 *     <div style={{ height: rows.padTop }} />
 *     <ul>
 *       {items.slice(rows.start, rows.end).map((item) => (
 *         <li key={item.id} data-row-key={item.id} ref={rows.measure}>...</li>
 *       ))}
 *     </ul>
 *     <div style={{ height: rows.padBottom }} />
 *   </div>
 *
 * THE VIEW STAYS PUT. When rows above the view change - one added at the top,
 * one measured taller than guessed, one folding away - the row at the top of
 * the view is kept exactly where it was on screen: the hook remembers it, and
 * its distance from the box's top, and scrolls by the difference before the
 * screen is painted. The browser's own scroll anchoring does not do this
 * reliably for a list drawn this way, so give the box `overflow-anchor: none`.
 * At the very top nothing is held, so a row added there is seen arriving.
 *
 * The sibling of useWindowedRows, which is for TABLES scrolled by the page,
 * whose rows are all one line: it measures one row and takes every row to be
 * that tall. Here rows differ (text wraps), and a row may change height while
 * it is on screen (an animation folding it away), so EVERY drawn row is
 * measured with a ResizeObserver, by its key, and rows not yet seen count as
 * the average of those measured (`estimate` before any is), so the scroll
 * height settles fast. The positions are rebuilt from those heights - a loop over the
 * keys, cheap even for thousands - and a row's height is kept by its key, so
 * rows added at the top or taken out of the middle do not muddle them.
 *
 *   attachScrollBox   a callback ref for the scroll box
 *   measure     a callback ref for each drawn row; the row needs data-row-key
 *   start, end  the rows to draw: [start, end)
 *   padTop, padBottom   the height of the rows left out above and below
 *
 * The box's scroll and size are listened to (one frame at most per redraw),
 * and the list is drawn again only when the rows to draw have changed.
 */

/** The first row whose bottom is below `y` - offsets[i] is where row i starts. */
const rowAt = (offsets, y) => {
  let low = 0
  let high = Math.max(0, offsets.length - 2)
  while (low < high) {
    const middle = (low + high) >> 1
    if (offsets[middle + 1] > y) high = middle
    else low = middle + 1
  }
  return low
}

/** Rows drawn before the box has been measured: about one panel's worth. */
const FIRST_RANGE = { start: 0, end: 12 }

export function useVirtualRows({ keys, estimate = 80, overscan = 4 }) {
  // The scroll box: in state, so the listeners below follow it when the panel
  // opens and closes, and in a ref for update() to read it from.
  const [box, setBox] = useState(null)
  const boxNode = useRef(null)
  const attachScrollBox = useCallback((node) => {
    boxNode.current = node
    setBox(node)
  }, [])
  // key -> measured height, px
  const [heights, setHeights] = useState(() => new Map())
  const [range, setRange] = useState(FIRST_RANGE)
  const count = keys.length
  // The row at the top of the view and how far the view is into it - null at
  // the very top. See "THE VIEW STAYS PUT".
  const anchor = useRef(null)

  const offsets = useMemo(() => {
    // What a row not yet measured is taken to be: the average of the rows of
    // this list that have been.
    let measured = 0
    let total = 0
    for (let index = 0; index < count; index += 1) {
      const height = heights.get(keys[index])
      if (height != null) {
        measured += 1
        total += height
      }
    }
    const guess = measured > 0 ? total / measured : estimate

    const list = new Float64Array(count + 1)
    for (let index = 0; index < count; index += 1) {
      list[index + 1] = list[index] + (heights.get(keys[index]) ?? guess)
    }
    return list
  }, [keys, count, heights, estimate])

  const update = useCallback(() => {
    const node = boxNode.current
    if (!node) return
    const top = node.scrollTop
    const bottom = top + (node.clientHeight || 0)
    const first = rowAt(offsets, top)
    anchor.current = top > 0 && count > 0 ? { key: keys[first], into: top - offsets[first] } : null
    const start = Math.max(0, first - overscan)
    const end = Math.min(count, rowAt(offsets, bottom) + 1 + overscan)
    setRange((previous) => (previous.start === start && previous.end === end ? previous : { start, end }))
  }, [offsets, keys, count, overscan])

  // Before paint, whenever the rows above may have moved: the top row back
  // where it was. Declared before the update below, which then reads the
  // corrected position.
  useLayoutEffect(() => {
    const node = boxNode.current
    const held = anchor.current
    if (!node || !held) return
    const index = keys.indexOf(held.key)
    if (index < 0) return
    const wanted = offsets[index] + held.into
    if (Math.abs(wanted - node.scrollTop) > 0.5) node.scrollTop = wanted
  }, [offsets, keys])

  // Before paint: the rows for THIS list at THIS scroll position.
  useLayoutEffect(update, [update, box])

  // The scroll and resize listeners are added once per box; they call the
  // newest update() through a ref, at most once a frame.
  const updateRef = useRef(update)
  useEffect(() => {
    updateRef.current = update
  }, [update])

  useEffect(() => {
    if (!box) return undefined
    let frame = 0
    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0
          updateRef.current()
        })
      }
    }
    box.addEventListener('scroll', schedule, { passive: true })
    const resize = new ResizeObserver(schedule)
    resize.observe(box)
    return () => {
      box.removeEventListener('scroll', schedule)
      resize.disconnect()
      cancelAnimationFrame(frame)
      // A box opened again starts at the top, so its first rows are the top ones.
      setRange(FIRST_RANGE)
    }
  }, [box])

  // The keys now, for the observer below to let go of heights of rows long gone.
  const keysNow = useRef(keys)
  useEffect(() => {
    keysNow.current = keys
  }, [keys])

  // One observer for every drawn row; the heights it reports go in one update.
  const rowObserver = useRef(null)
  useEffect(() => () => rowObserver.current?.disconnect(), [])

  const measure = useCallback(
    (node) => {
      if (!node) return undefined
      if (!rowObserver.current) {
        rowObserver.current = new ResizeObserver((entries) => {
          setHeights((previous) => {
            let next = null
            entries.forEach((entry) => {
              const key = entry.target.dataset.rowKey
              if (key == null) return
              const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height
              if (Math.abs((previous.get(key) ?? -1) - height) < 0.5) return
              next ??= new Map(previous)
              next.set(key, height)
            })
            // Heights of rows long gone are let go once they far outnumber the list.
            if (next && next.size > keysNow.current.length * 2 + 200) {
              const live = new Set(keysNow.current)
              next = new Map([...next].filter(([key]) => live.has(key)))
            }
            return next ?? previous
          })
        })
      }
      const observer = rowObserver.current
      observer.observe(node)
      return () => observer.unobserve(node)
    },
    [],
  )

  const start = Math.min(range.start, count)
  const end = Math.min(Math.max(range.end, start), count)

  return {
    attachScrollBox,
    measure,
    start,
    end,
    padTop: offsets[start],
    padBottom: offsets[count] - offsets[end],
  }
}

export default useVirtualRows
