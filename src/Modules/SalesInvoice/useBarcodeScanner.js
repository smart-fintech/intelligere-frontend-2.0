/**
 * BARCODE SCANNING with no box of its own - Step 4's product entry
 * (ProductsStep) listens to the keyboard while it is on screen:
 *
 *   useBarcodeScanner({ enabled, products, pending, onFound, onEnter })
 *
 * A barcode scanner types what the bars hold - the SKU's product_id (see
 * Utils/barcode) - very fast, then Enter. That is how a scan is told from a
 * person: every key well under SCAN_GAP_MS after the last (a person takes
 * 100ms and more), at least SCAN_MIN_LENGTH of them, then Enter. Wherever the
 * focus is - nowhere, a button, Quantity or another text box - a scan is
 * taken; a text box it typed into is put back as it was. Typing by hand is
 * never touched. A dialog's keys are left alone.
 *
 * The code is looked up in the product list already on the page
 * (findByProductId - every SKU of every product), so the exact SKU is found
 * and nothing is asked of the backend:
 *   found          onFound(match) - the entry form is filled in
 *   not found, not a number, the list still loading, or `pending` (the
 *   entry form holds a product whose typed quantity is not added yet)
 *                  a message (toast) - nothing is filled in or lost
 *
 * Enter typed by hand in one of the entry form's one-line boxes (`entry-<field>`
 * ids) calls onEnter - Add Product - so scan, quantity, Enter needs no click.
 *
 *   enabled    listening at all (product lines, Sales documents, not locked)
 *   products   { list, status } - the workspace's products (useInvoiceReferenceData)
 *   pending    the message for a scan while a typed quantity is not added, or ''
 */

import { useEffect, useEffectEvent, useRef } from 'react'

import { toast } from '@/Library/toast'
import { findByProductId } from '@/Modules/SalesInvoice/salesInvoiceForm'

const SCAN_GAP_MS = 40
const SCAN_MIN_LENGTH = 4

const isTextBox = (element) => element?.tagName === 'INPUT' || element?.tagName === 'TEXTAREA'

/** One of the entry form's own one-line boxes - where Enter adds the product. */
const isEntryInput = (element) => element?.tagName === 'INPUT' && element.id.startsWith('entry-')

/** A text box put back to `value`, through the change React listens for - as if typed. */
const putBack = (box, value) => {
  const prototype = box.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(box, value)
  box.dispatchEvent(new Event('input', { bubbles: true }))
}

export default function useBarcodeScanner({ enabled, products, pending = '', onFound, onEnter }) {
  const burst = useRef(null)

  /** `typedQuantity` - a scan put back out of Quantity: what Quantity really held (not the scan's digits). */
  const scan = (raw, typedQuantity) => {
    const value = raw.trim()
    if (!/^\d+$/.test(value)) return toast.error(`"${value}" is not a product barcode - it should be a Product ID (numbers only).`)
    if (products.list.length === 0 && (products.status === 'loading' || products.status === 'idle')) {
      return toast.error('The products are still loading - scan again in a moment.')
    }
    const match = findByProductId(products.list, value)
    if (!match) return toast.error(`Product not found for barcode ${value}.`)
    if (pending && (typedQuantity === null || typedQuantity.trim())) return toast.error(pending)
    onFound(match)
  }

  const onKeyDown = useEffectEvent((event) => {
    const target = event.target
    if (!enabled || event.defaultPrevented || event.isComposing || target?.closest?.('[role="dialog"]')) return
    const printable = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey

    if (printable) {
      const last = burst.current
      if (last && last.target === target && event.timeStamp - last.at < SCAN_GAP_MS) burst.current = { ...last, keys: last.keys + event.key, at: event.timeStamp }
      else burst.current = { target, before: isTextBox(target) ? target.value : null, keys: event.key, at: event.timeStamp }
      return
    }
    if (event.key !== 'Enter') return

    const last = burst.current
    burst.current = null
    if (last && last.target === target && last.keys.length >= SCAN_MIN_LENGTH && event.timeStamp - last.at < SCAN_GAP_MS) {
      // A scan: its Enter does nothing else (no button pressed, no list opened), what it typed is undone.
      event.preventDefault()
      event.stopPropagation()
      if (last.before !== null) putBack(target, last.before)
      scan(last.keys, target.id === 'entry-quantity' ? last.before : null)
      return
    }
    if (isEntryInput(target)) {
      event.preventDefault()
      onEnter?.()
    }
  })

  useEffect(() => {
    const listener = (event) => onKeyDown(event)
    document.addEventListener('keydown', listener, true)
    return () => document.removeEventListener('keydown', listener, true)
  }, [])
}
