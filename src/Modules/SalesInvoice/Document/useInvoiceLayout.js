import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import { noteLabel } from '@/Modules/SalesInvoice/Document/invoiceFormat'
import { paginate } from '@/Modules/SalesInvoice/Document/invoicePagination'

/** The blocks measured as a whole. */
const SLOTS = ['irn', 'title', 'header', 'thead', 'totalRow', 'continued', 'words', 'hsn', 'pay', 'decl', 'foot', 'footSingle']

/**
 * The Note for paginate(): its text, and fit(text, room, { beside }) - the
 * longest start of `text`, to a whole word, that the sheet prints in `room`
 * px: beside the Payment QR (the Note's own row), or across the sheet as it
 * goes on. Set in MeasureHost's own probe, so it wraps as the sheet does.
 * Null when there is no Note.
 */
const noteOf = (blocks, model) => {
  const probe = blocks.noteProbe
  const ownRow = blocks.pay?.querySelector('.inv-pay-note')
  if (!probe || !ownRow) return null
  const block = ownRow.closest('.inv-pay')

  const fit = (text, room, { beside = false } = {}) => {
    probe.style.width = `${beside ? ownRow.offsetWidth : block.clientWidth}px`
    const fits = (count) => {
      probe.textContent = `${noteLabel(!beside)}${text.slice(0, count)}`
      return probe.getBoundingClientRect().height <= room
    }
    try {
      if (fits(text.length)) return text
      let most = 0
      let tooMany = text.length
      while (tooMany - most > 1) {
        const middle = Math.floor((most + tooMany) / 2)
        if (fits(middle)) most = middle
        else tooMany = middle
      }
      // Back to the end of a word - inside one only when a single word fills the room.
      const wordEnd = text.slice(0, most + 1).search(/\s\S*$/)
      return text.slice(0, wordEnd > 0 ? wordEnd : most).trimEnd()
    } finally {
      probe.textContent = ''
    }
  }
  return { text: String(model.other.note), fit }
}

/**
 * Measures every block of the invoice off screen (MeasureHost) and works out
 * the sheets:
 *
 *   const { register, layout } = useInvoiceLayout(model)
 *   <MeasureHost model={model} register={register} />
 *
 *   layout   { model, pages, metrics, rowPx } - `model` is the one it was
 *            measured for, so a caller can tell a layout that has caught up
 *            from one that has not; `metrics` / `rowPx` are the measured block
 *            and goods-row heights, which the PDF document is drawn to
 *
 * `active` is false while the sheets are hidden: nothing is measured then,
 * and they are measured as soon as they show again.
 *
 * It measures again whenever the model changes, and once more when an image
 * inside the host finishes loading - a logo or QR that arrives after the
 * first measurement must not leave a sheet split for the wrong heights.
 */
export default function useInvoiceLayout(model, active = true) {
  const refs = useRef({ rows: new Map() })
  const [layout, setLayout] = useState(null)
  const [imagesLoaded, setImagesLoaded] = useState(0)

  /** register('header') for a block, register('row', key) for a goods row. */
  const register = useCallback(
    (slot, key) => (element) => {
      if (slot === 'row') {
        if (element) refs.current.rows.set(key, element)
        else refs.current.rows.delete(key)
      } else {
        refs.current[slot] = element
      }
    },
    [],
  )

  useLayoutEffect(() => {
    // Hidden (the History view is showing), every block measures 0 - the
    // sheets are measured when they are on screen again.
    if (!active) return undefined
    const blocks = refs.current
    const height = (element) => (element ? element.getBoundingClientRect().height : 0)
    const heightsOf = (element, selector) => (element ? [...element.querySelectorAll(selector)].map(height) : [])

    const metrics = Object.fromEntries(SLOTS.map((slot) => [slot, height(blocks[slot])]))
    // The HSN/SAC summary can continue on the next sheet row by row, so its
    // head, rows and Total row are measured one by one as well.
    metrics.hsnHead = height(blocks.hsn?.querySelector('thead'))
    metrics.hsnRows = heightsOf(blocks.hsn, 'tbody tr:not(.tot)')
    metrics.hsnTot = height(blocks.hsn?.querySelector('tbody tr.tot'))
    // Tax in words, bank and Note share the Payment QR's height (paginate), so each is measured - and the QR.
    metrics.payRows = heightsOf(blocks.pay, '.inv-pay-row')
    metrics.payQr = height(blocks.pay?.querySelector('.inv-pay-qr'))

    const rows = model.rows.map((row) => ({ key: row.key, h: height(blocks.rows.get(row.key)) }))
    setLayout({
      model,
      pages: paginate(rows, metrics, noteOf(blocks, model)),
      metrics,
      rowPx: Object.fromEntries(rows.map((row) => [row.key, row.h])),
    })

    // Measure again when an image still on its way lands.
    const pending = [...(blocks.header?.ownerDocument ?? document).querySelectorAll('.measure-host img')].filter(
      (image) => !image.complete,
    )
    if (pending.length === 0) return undefined
    const settle = () => setImagesLoaded((count) => count + 1)
    pending.forEach((image) => {
      image.addEventListener('load', settle, { once: true })
      image.addEventListener('error', settle, { once: true })
    })
    return () =>
      pending.forEach((image) => {
        image.removeEventListener('load', settle)
        image.removeEventListener('error', settle)
      })
  }, [model, imagesLoaded, active])

  return { register, layout }
}
