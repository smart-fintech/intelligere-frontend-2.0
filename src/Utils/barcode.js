/**
 * Product barcodes - drawn, downloaded and printed. Code 128 (JsBarcode),
 * which carries any value productBarcodeValue makes (Services/Inventory/
 * inventoryProductService) - the product id now, and letters, hyphens and
 * spaces too should the SKU code be added to it later.
 *
 *   drawBarcode(svg, value)          on screen, the bars only, into an <svg>;
 *                                    false when the value cannot be a Code 128
 *                                    barcode
 *   barcodeCaption(label)            the text under it: "SKU_CODE PRODUCT_ID"
 *   screenBarsPx(value)              on screen, how wide the bars are - the
 *                                    caption's width
 *   screenCaptionPx(labels)          that text's font size on screen
 *   downloadBarcodePng(label)        a PNG, named <SKU code>_<product id>.png
 *   barcodePngFile(label)            that PNG as a File - what is saved (PUT)
 *   printBarcodes(labels)            only the labels, from a hidden iframe -
 *                                    nothing of the page around them
 *   printBarcodeImage(url)           a saved barcode IMAGE (its URL) as it is
 *
 * A label is { value, skuCode, productId } - read from the create's reply,
 * never made up here. The caption is shown only: the bars carry `value`.
 */

import JsBarcode from 'jsbarcode'

/*
 * The bars, in modules (the narrowest bar or space): JsBarcode draws one unit
 * per module at width 1, sized afterwards - never stretched. Black on white,
 * with the 10-module quiet zone a scanner needs either side.
 */
const QUIET_MODULES = 10
const BARS = {
  format: 'CODE128',
  width: 1,
  marginTop: 0,
  marginBottom: 0,
  marginLeft: QUIET_MODULES,
  marginRight: QUIET_MODULES,
  background: '#ffffff',
  lineColor: '#000000',
  displayValue: false,
}

// On screen a module is about 1.5 CSS px, the bars 30 modules tall; the PNG is 2 px a module.
const SCREEN_MODULE_PX = 1.5
const SCREEN_BAR_MODULES = 18
const PNG_MODULE_PX = 2

/** Draws `value` into `target` (an <svg> or a <canvas>). Returns whether it could be drawn. */
const draw = (target, value, options = {}) => {
  let drawn = false
  try {
    JsBarcode(target, String(value ?? ''), { ...BARS, ...options, valid: (ok) => { drawn = ok } })
  } catch {
    drawn = false
  }
  return drawn
}

/** Sizes a drawn <svg> from its modules - `unit` ('px' / 'mm') per module, nothing squeezed. */
const sizeSvg = (svg, perModule, unit) => {
  const [, , width, height] = svg.getAttribute('viewBox').split(' ').map(Number)
  svg.setAttribute('width', `${width * perModule}${unit}`)
  svg.setAttribute('height', `${height * perModule}${unit}`)
  svg.setAttribute('preserveAspectRatio', 'none')
  return svg
}

/** How many modules wide the bars of `value` are (quiet zones not counted); 0 when it cannot be drawn. */
const barModules = (value) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  if (!draw(svg, value, { height: 1 })) return 0
  return Number(svg.getAttribute('viewBox').split(' ')[2]) - 2 * QUIET_MODULES
}

/*
 * On screen a module is a whole number of the display's own pixels - at least
 * 2: a bar edge falling inside a pixel is drawn grey, and a scanner cannot
 * read the barcode off the screen. So about 1.5 CSS px - 1.6 at 125 %
 * display scaling, 1.33 at 150 %, 1.5 at 200 % - and 2 at 100 %.
 */
const screenModulePx = () => {
  const ratio = window.devicePixelRatio || 1
  return Math.max(2, Math.round(SCREEN_MODULE_PX * ratio)) / ratio
}

/** On screen: the bars and their quiet zones; the caption is the card's own text. */
export const drawBarcode = (svg, value) => {
  if (!draw(svg, value, { height: SCREEN_BAR_MODULES })) return false
  sizeSvg(svg, screenModulePx(), 'px')
  // Every edge on a whole pixel, wherever the label's centring puts the barcode.
  svg.setAttribute('shape-rendering', 'crispEdges')
  return true
}

/** On screen: how wide (CSS px) the bars of `value` are - the caption's width. */
export const screenBarsPx = (value) => barModules(value) * screenModulePx()

/* ---------------- The caption: "SKU_CODE PRODUCT_ID" ---------------- */

export const CAPTION_FONT = 'Arial, Helvetica, sans-serif'
export const CAPTION_WEIGHT = 400

/**
 * The text under a barcode - the SKU code, then the product id:
 * "POL-GAR-BAD-2-14999 19799"; the product id alone without a SKU code.
 * Shown only - never in the bars.
 */
export const barcodeCaption = ({ skuCode, productId }) =>
  [skuCode, productId].map((part) => String(part ?? '').trim()).filter(Boolean).join(' ')

let ruler = null
const textWidthPx = (text, sizePx) => {
  ruler ??= document.createElement('canvas').getContext('2d')
  ruler.font = `${CAPTION_WEIGHT} ${sizePx}px ${CAPTION_FONT}`
  return ruler.measureText(text).width
}

/**
 * The largest font size (px, from max down to min) at which every text fits
 * its width on one line - one size for all, so the labels match. At min a
 * text still too long wraps (after a hyphen or the space), never cut off.
 */
const fitCaptionPx = (items, { min, max }) => {
  for (let size = max; size > min; size -= 0.25) {
    if (items.every(({ text, widthPx }) => textWidthPx(text, size) <= widthPx)) return size
  }
  return min
}

// On screen and in the PNG the caption is exactly as wide as the bars: 8 - 11 px.
const BAR_CAPTION = { min: 8, max: 11 }

/** On screen: the caption's font size (px) for these labels - each fitted to its own bars. */
export const screenCaptionPx = (labels) =>
  fitCaptionPx(labels.map((label) => ({ text: barcodeCaption(label), widthPx: screenBarsPx(label.value) })), BAR_CAPTION)

/** `text` in lines no wider than `widthPx` - broken only after a hyphen or at the space, as the screen does. */
const wrapCaption = (text, widthPx, sizePx) => {
  const lines = []
  let line = ''
  for (const piece of text.split(/(?<=[- ])/)) {
    if (line && textWidthPx((line + piece).trimEnd(), sizePx) > widthPx) {
      lines.push(line.trimEnd())
      line = piece
    } else line += piece
  }
  return [...lines, line.trimEnd()].filter(Boolean)
}

/* ---------------- Download ---------------- */

/** The barcode - bars, then the caption as wide as them - on a canvas, or null when it cannot be drawn. */
const barcodeCanvas = (label) => {
  const module = PNG_MODULE_PX
  const bars = document.createElement('canvas')
  const drawn = draw(bars, label.value, {
    width: module,
    height: SCREEN_BAR_MODULES * module,
    marginLeft: QUIET_MODULES * module,
    marginRight: QUIET_MODULES * module,
  })
  if (!drawn) return null

  const text = barcodeCaption(label)
  const barsWidth = barModules(label.value) * module
  const size = fitCaptionPx([{ text, widthPx: barsWidth }], BAR_CAPTION)
  const lines = wrapCaption(text, barsWidth, size)
  const lineHeight = Math.round(size * 1.3)
  const top = 8
  const textTop = top + bars.height + 4

  const canvas = document.createElement('canvas')
  canvas.width = bars.width
  canvas.height = textTop + lines.length * lineHeight + 6
  const context = canvas.getContext('2d')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bars, 0, top)
  context.fillStyle = '#404040'
  context.font = `${CAPTION_WEIGHT} ${size}px ${CAPTION_FONT}`
  context.textAlign = 'center'
  context.textBaseline = 'top'
  lines.forEach((line, index) => context.fillText(line, canvas.width / 2, textTop + index * lineHeight))
  return canvas
}

/** "POL-GAR-BAD-2-14999_19799.png" - a SKU without a code is "barcode_19799.png". */
export const barcodeFileName = ({ skuCode, productId }) => {
  const safe = (text) => String(text ?? '').trim().replace(/[\\/:*?"<>|\s]+/g, '_')
  return `${skuCode ? safe(skuCode) : 'barcode'}_${safe(productId)}.png`
}

/** Saves one label as a PNG. Throws when it cannot be drawn. */
export const downloadBarcodePng = (label) => {
  const canvas = barcodeCanvas(label)
  if (!canvas) throw new Error('This barcode could not be drawn, so nothing was downloaded.')
  const url = canvas.toDataURL('image/png')

  const link = document.createElement('a')
  link.href = url
  link.download = barcodeFileName(label)
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/** The same PNG as Download saves, as a File (image/png, named as the download) - what is saved. Rejects when it cannot be drawn. */
export const barcodePngFile = (label) =>
  new Promise((resolve, reject) => {
    const canvas = barcodeCanvas(label)
    if (!canvas) {
      reject(new Error('This barcode could not be drawn, so it was not saved.'))
      return
    }
    canvas.toBlob((blob) => {
      if (blob) resolve(new File([blob], barcodeFileName(label), { type: 'image/png' }))
      else reject(new Error('This barcode could not be drawn, so it was not saved.'))
    }, 'image/png')
  })

/*
 * PRINTING - sized for a scanner, never for the page.
 *
 * The bars are printed as vectors (SVG, not a bitmap), the narrowest bar (one
 * module) exactly 1/150 inch (0.169 mm) wide: 2 whole dots on a 300 dpi
 * office printer, 4 on a 600 dpi one - chosen by the user for those printers.
 * NOT for 203 dpi (8 dots/mm) thermal label printers: there a module is 1.35
 * dots, its bars land between dots and a scanner may not read them (0.25 mm
 * - exactly 2 dots there - is the size for those). Never scaled to fit: a
 * barcode squeezed onto a smaller page lands its bars between the printer's
 * dots too. A product id is about 17 mm wide with its quiet zones - 10
 * modules of white either side, part of the barcode, nothing drawn near
 * them. On paper too narrow for it, print preview says so instead of cutting
 * it off.
 */
const PRINT_MODULE_MM = 25.4 / 150
const PRINT_BAR_MODULES = Math.round(10 / PRINT_MODULE_MM) // 10 mm tall
const PRINT_LABEL_PADDING_MM = 1.5
const PRINT_PAGE_MARGIN_MM = 6
// Every label on a sheet is the same width: its widest caption on one line (at most 44 mm -
// four across A4 / Letter, two across A6 or a 100 mm label), never narrower than its widest barcode.
const PRINT_LABEL_MAX_MM = 44
// The caption: 5.5 pt to 7 pt (in CSS px), regular weight, one line - as large as fits the label.
const PRINT_CAPTION = { min: 22 / 3, max: 28 / 3 }
const MM_TO_PX = 96 / 25.4

/** The barcode as print-ready SVG in `page`, or null when it cannot be drawn. */
const printSvg = (page, value) => {
  const svg = page.createElementNS('http://www.w3.org/2000/svg', 'svg')
  if (!draw(svg, value, { height: PRINT_BAR_MODULES, xmlDocument: page })) return null
  sizeSvg(svg, PRINT_MODULE_MM, 'mm')
  svg.setAttribute('shape-rendering', 'crispEdges')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', value)
  return svg
}

const PRINT_STYLE = `
  @page { margin: ${PRINT_PAGE_MARGIN_MM}mm; }
  html, body { margin: 0; padding: 0; font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .labels { container: sheet / inline-size; display: grid; grid-template-columns: repeat(auto-fill, var(--label-width)); gap: 3mm; justify-content: center; align-items: start; }
  .label { box-sizing: border-box; break-inside: avoid; page-break-inside: avoid; padding: ${PRINT_LABEL_PADDING_MM}mm; text-align: center; overflow-wrap: anywhere; }
  .label svg { display: block; margin: 0 auto; max-width: none; }
  .label p { margin: 0.8mm 0 0; line-height: 1.2; }
  .label .caption { font-family: ${CAPTION_FONT}; font-size: var(--caption-size); font-weight: ${CAPTION_WEIGHT}; color: #222; }
  .label .narrow { display: none; margin: 0 auto; padding: 2mm; border: 0.3mm solid #000; font-size: 9pt; font-weight: bold; }
`

/**
 * Prints the labels - each its barcode and, under it, "SKU_CODE PRODUCT_ID"
 * (text only) - in a grid of same-size labels, and nothing else. Resolves
 * once the print dialog has been called for; rejects (nothing printed) when a
 * barcode cannot be drawn. Whether the user then printed or cancelled, a
 * browser does not tell; the iframe goes when the dialog closes.
 */
export const printBarcodes = (labels) =>
  new Promise((resolve, reject) => {
    if (labels.length === 0 || labels.some((label) => !printSvg(document, label.value))) {
      reject(new Error('A barcode could not be drawn, so nothing was printed.'))
      return
    }

    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.position = 'absolute'
    frame.style.top = '-10000px'
    document.body.appendChild(frame)

    const page = frame.contentDocument
    page.open()
    page.write(`<!doctype html><html><head><title>Barcode</title><style>${PRINT_STYLE}</style></head><body><div class="labels"></div></body></html>`)
    page.close()

    // Built with text nodes, so a code is shown as written whatever it holds.
    const line = (className, text) => {
      const paragraph = page.createElement('p')
      paragraph.className = className
      paragraph.textContent = String(text)
      return paragraph
    }

    const svgs = labels.map((label) => printSvg(page, label.value))
    const neededOf = (svg) => parseFloat(svg.getAttribute('width')) + 2 * PRINT_LABEL_PADDING_MM
    const captions = labels.map(barcodeCaption)
    const widestCaptionMm = Math.max(...captions.map((text) => textWidthPx(text, PRINT_CAPTION.max))) / MM_TO_PX
    const labelWidth = Math.max(...svgs.map(neededOf), Math.min(PRINT_LABEL_MAX_MM, widestCaptionMm + 2 * PRINT_LABEL_PADDING_MM + 0.5))
    const captionWidthPx = (labelWidth - 2 * PRINT_LABEL_PADDING_MM) * MM_TO_PX
    const holder = page.querySelector('.labels')
    holder.style.setProperty('--label-width', `${labelWidth.toFixed(2)}mm`)
    holder.style.setProperty('--caption-size', `${fitCaptionPx(captions.map((text) => ({ text, widthPx: captionWidthPx })), PRINT_CAPTION)}px`)
    const fits = page.createElement('style')
    labels.forEach((label, index) => {
      const box = page.createElement('div')
      box.className = `label label-${index}`
      const svg = svgs[index]
      // Paper narrower than this barcode would cut it off - a note in its place, seen in print preview.
      const needed = neededOf(svg)
      const narrow = page.createElement('p')
      narrow.className = 'narrow'
      narrow.textContent = `This paper is too narrow for this barcode. Choose paper at least ${Math.ceil(needed + 2 * PRINT_PAGE_MARGIN_MM)} mm wide, at 100% scale.`
      fits.append(`@container sheet (max-width: ${(needed - 0.01).toFixed(2)}mm) { .label-${index} svg { display: none; } .label-${index} .narrow { display: block; } }\n`)
      // The SKU code is printed as text only - it is not in the barcode.
      box.append(svg, narrow, line('caption', barcodeCaption(label)))
      holder.append(box)
    })
    page.head.append(fits)

    // Inline SVG - nothing to load; a turn lets the frame lay the labels out first.
    setTimeout(() => {
      const view = frame.contentWindow
      view.addEventListener('afterprint', () => frame.remove(), { once: true })
      view.focus()
      view.print()
      resolve()
    }, 0)
  })

/**
 * Prints a saved barcode image - the file at `url`, exactly as stored - and
 * nothing else, from a hidden iframe. Never redrawn: printed at its own size,
 * one image pixel to one CSS pixel (1/96 in), its pixels kept square-edged so
 * no bar is blurred. Only an image wider than the paper is scaled down to fit.
 * Resolves once the print dialog has been called for; rejects (nothing
 * printed) when the image cannot be loaded.
 */
export const printBarcodeImage = (url) =>
  new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.position = 'absolute'
    frame.style.top = '-10000px'
    document.body.appendChild(frame)

    const page = frame.contentDocument
    page.open()
    page.write(`<!doctype html><html><head><title>Barcode</title><style>
      @page { margin: ${PRINT_PAGE_MARGIN_MM}mm; }
      html, body { margin: 0; padding: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      img { display: block; margin: 0 auto; max-width: 100%; height: auto; image-rendering: pixelated; }
    </style></head><body></body></html>`)
    page.close()

    const image = page.createElement('img')
    image.alt = 'Barcode'
    // Focus goes back where it was once the dialog is called for, so the viewer still answers Escape.
    const returnTo = document.activeElement
    image.onload = () => {
      image.style.width = `${image.naturalWidth}px`
      setTimeout(() => {
        const view = frame.contentWindow
        view.addEventListener('afterprint', () => frame.remove(), { once: true })
        view.focus()
        view.print()
        returnTo?.focus?.()
        // Still inside the frame (what had it can no longer take it): back to the page.
        if (document.activeElement === frame) window.focus()
        resolve()
      }, 0)
    }
    image.onerror = () => {
      frame.remove()
      reject(new Error('The barcode image could not be loaded, so nothing was printed.'))
    }
    image.src = url
    page.body.append(image)
  })
