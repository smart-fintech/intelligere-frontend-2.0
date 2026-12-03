/**
 * The barcodes of a product just created - saved as soon as they are shown,
 * no button to press (see ProductBarcodes):
 *
 *   const barcodes = useProductBarcodes(companyName)
 *
 *   barcodes.start(response)   the create's reply -> one label per SKU it
 *                              saved (readSavedSkus), and sends them at once;
 *                              false (nothing sent) when it named none
 *   barcodes.labels            null before start, else
 *                              [{ key, productId, skuCode, skuDetails, value,
 *                                 status: 'saving' | 'saved' | 'failed', error }]
 *   barcodes.retry()           sends again only the labels that failed
 *   barcodes.saving            a save is on its way
 *
 * One PUT per label, one after the other (saveProductBarcode), its `barcode`
 * the label's PNG - the one Download saves (barcodePngFile). Sent from
 * start - the create's success, not a render or an effect - so a re-render,
 * or the dialog shown again, never sends a barcode twice; a saved label is
 * never sent again, and a retry while one is on its way does nothing.
 *
 * Only called once the company's Master Details have barcodes switched on
 * (useBarcodeEnabled) - this hook does not ask.
 */

import { useRef, useState } from 'react'

import { toast } from '@/Library/toast'
import { productBarcodeValue, readSavedSkus, saveProductBarcode } from '@/Services/Inventory/inventoryProductService'
import { barcodePngFile } from '@/Utils/barcode'

export default function useProductBarcodes(companyName) {
  const [labels, setLabels] = useState(null)
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)

  const send = async (list) => {
    if (busy.current) return
    const pending = list.filter((label) => label.status !== 'saved')
    if (pending.length === 0) return

    busy.current = true
    setSaving(true)
    const mark = (key, change) => setLabels((current) => current.map((label) => (label.key === key ? { ...label, ...change } : label)))
    const waiting = new Set(pending.map((label) => label.key))
    setLabels((current) => current.map((label) => (waiting.has(label.key) ? { ...label, status: 'saving', error: '' } : label)))

    let failed = 0
    for (const label of pending) {
      try {
        const image = await barcodePngFile(label)
        await saveProductBarcode({ companyName, productId: label.productId, barcode: image })
        mark(label.key, { status: 'saved' })
      } catch (failure) {
        failed += 1
        // `failure.message` is the backend's own `msg`.
        mark(label.key, { status: 'failed', error: failure.message || 'The barcode could not be saved.' })
      }
    }

    busy.current = false
    setSaving(false)

    const plural = pending.length === 1 ? 'Barcode' : 'Barcodes'
    if (failed === 0) toast.success(`${plural} saved successfully`)
    else if (failed === pending.length) toast.error(`${plural} could not be saved. Please try again.`)
    else toast.error(`${failed} of ${pending.length} barcodes could not be saved. Please try again.`)
  }

  const start = (response) => {
    const list = readSavedSkus(response).map((sku, index) => ({
      ...sku,
      key: `${index}:${sku.productId}`,
      value: productBarcodeValue(sku),
      status: 'saving',
      error: '',
    }))
    if (list.length === 0) return false
    setLabels(list)
    send(list)
    return true
  }

  const retry = () => {
    if (labels) send(labels)
  }

  return { labels, saving, start, retry }
}
