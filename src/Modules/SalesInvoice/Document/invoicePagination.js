/**
 * SPLITTING THE INVOICE INTO A4 SHEETS - from measured heights, never from
 * guesses.
 *
 * The template renders every block once, off screen, at the true sheet width
 * (MeasureHost); useInvoiceLayout reads the real pixel heights and hands them
 * here. Nothing is estimated, so what the preview shows is exactly what is
 * captured into the PDF, sheet for sheet.
 *
 *   every sheet     title, header (parties + document details), goods table head
 *   page 1          with an IRN, the e-Invoice band (metrics.irn) in place of the
 *                   title - the title is inside it
 *   non-final       goods rows to the foot of the sheet, then "Continue Page No. N"
 *   closing sheet   the remaining rows, Total, amount in words, HSN/SAC summary,
 *                   tax in words, bank, note, declaration
 *
 * The goods rows are one stream: products, other charges, discount, the GST
 * lines per rate, TCS, round off. A sheet never cuts a row in two.
 *
 * Every sheet has exactly one stretching element - the goods box, or on a
 * summary-only sheet the HSN/SAC table - so each sheet is exactly A4 and every
 * box closes with its bottom rule.
 *
 * TAX IN WORDS, BANK AND NOTE beside a Payment QR are rows of one height. A
 * Note that needs more takes it from the other rows (payRowHeights) before the
 * block grows; a long one also makes the QR smaller, when that saves a sheet.
 * A Note no sheet can hold whole is broken at a word: it fills the sheet it
 * starts on and goes on, full width, over as many as it needs (breakNote).
 * The preview and the PDF both draw the heights worked out here.
 */

/** A4 at 96 dpi, in CSS pixels - the size of one .inv-sheet. */
export const A4 = Object.freeze({ width: 794, height: 1123 })

/** The sheet's padding (invoice.css .inv-sheet), top and bottom. */
const PAGE_PADDING = 20

/** A few pixels kept free on every sheet, against sub-pixel rounding. */
const SAFETY_RESERVE = 8

const USABLE = A4.height - PAGE_PADDING * 2 - SAFETY_RESERVE

/** The Payment QR's size on the sheet (invoiceSheet.css) and the smallest it is drawn, 26 mm - still easy to scan. */
export const QR_SIZE = 150
const QR_SMALLEST = 100

/** What a broken Note finds at least on its first sheet (three lines), and what is left free below it there. */
const NOTE_START = 48
const NOTE_SLACK = 8

/** A goods row that is a product (its key is "prod-<id>") - every other row is a charge or a tax/total line. */
const isProductRow = (row) => row.key.startsWith('prod-')

/**
 * Title, header and footer - on every sheet; on page 1 (`index` 0) of an
 * invoice with an IRN, the e-Invoice band in place of the title. A one-sheet
 * invoice prints no "Page 1 of 1".
 */
const furniture = (metrics, pageCount, index = 1) =>
  (index === 0 && metrics.irn > 0 ? metrics.irn : metrics.title) + metrics.header + (pageCount === 1 ? metrics.footSingle : metrics.foot)

/** The closing stack: Total row through the declaration. */
const closingHeight = (metrics) => metrics.totalRow + metrics.words + metrics.hsn + metrics.pay + metrics.decl

const sum = (list, from = 0, to = list.length) => {
  let total = 0
  for (let index = from; index < to; index += 1) total += list[index]
  return total
}

/**
 * Room for goods rows on one sheet - negative when even an empty goods box
 * does not fit. `closing` is what the closing sheet must also hold.
 */
const capacity = (index, pageCount, metrics, closing) =>
  USABLE - furniture(metrics, pageCount, index) - metrics.thead - (index === pageCount - 1 ? closing : metrics.continued)

/**
 * Packs the rows onto exactly `pageCount` sheets, each filled as far as it
 * goes - or null when they do not fit. A middle sheet is never left empty.
 */
function pack(rows, pageCount, metrics, closing) {
  const pages = []
  let next = 0
  for (let page = 0; page < pageCount; page += 1) {
    const room = capacity(page, pageCount, metrics, closing)
    const owedToLaterSheets = Math.max(0, pageCount - 2 - page)
    const keys = []
    let used = 0
    while (next < rows.length) {
      if (page < pageCount - 1 && rows.length - next <= owedToLaterSheets) break
      if (used + rows[next].h > room) break
      keys.push(rows[next].key)
      used += rows[next].h
      next += 1
    }
    if (keys.length === 0 && rows.length > 0 && page < pageCount - 1) return null
    pages.push(keys)
  }
  return next === rows.length ? pages : null
}

/**
 * A closing sheet that came out with no goods rows - the rows filled the
 * sheets before it, and only the summary was left over - would print an empty
 * goods box above the totals, with the GST lines a page away from the Total
 * they add up to. So the charge and tax lines at the end of the previous sheet
 * move down onto it, as many as fit, and always leaving that sheet a row.
 */
function keepTotalsWithTaxLines(pages, rows, metrics, closing) {
  const last = pages.length - 1
  if (last < 1 || pages[last].length > 0) return pages

  const byKey = new Map(rows.map((row) => [row.key, row]))
  const previous = [...pages[last - 1]]
  const moved = []
  let room = capacity(last, pages.length, metrics, closing)

  while (previous.length > 1) {
    const row = byKey.get(previous[previous.length - 1])
    if (isProductRow(row) || row.h > room) break
    moved.unshift(previous.pop())
    room -= row.h
  }

  if (moved.length === 0) return pages
  return pages.map((keys, index) => (index === last - 1 ? previous : index === last ? moved : keys))
}

/** The smallest number of sheets that holds every row with the closing stack - null if none can. */
function fewestPages(rows, metrics, closing) {
  for (let pageCount = 1; pageCount <= rows.length + 1; pageCount += 1) {
    if (capacity(pageCount - 1, pageCount, metrics, closing) < 0) {
      if (pageCount > 1) return null
      continue
    }
    const pages = pack(rows, pageCount, metrics, closing)
    if (pages) return keepTotalsWithTaxLines(pages, rows, metrics, closing)
  }
  return null
}

/** Sheets of row keys -> sheets with how far each goods box stretches. */
function withFillers(pages, rows, metrics, closing) {
  const heights = new Map(rows.map((row) => [row.key, row.h]))
  return pages.map((keys, index) => ({
    keys,
    goods: true,
    isLast: index === pages.length - 1,
    filler: Math.max(0, capacity(index, pages.length, metrics, closing) - keys.reduce((total, key) => total + (heights.get(key) || 0), 0)),
  }))
}

/**
 * The goods rows first, closed by Total and the amount in words; the HSN/SAC
 * rows then flow into the room under them and on to as many summary-only
 * sheets as they need. The last one also takes tax in words, bank, note and
 * the declaration, with at least one HSN/SAC row for company.
 */
function continueSummary(rows, measured) {
  // Another sheet always follows the goods, so even a first one says "Page 1 of n".
  const metrics = { ...measured, footSingle: measured.foot }
  const hsnRows = metrics.hsnRows
  const count = hsnRows.length
  const frame = Math.max(0, metrics.hsn - metrics.hsnHead - sum(hsnRows) - metrics.hsnTot)
  const head = metrics.hsnHead + frame
  const tail = metrics.hsnTot + metrics.pay + metrics.decl
  const closeGoods = metrics.totalRow + metrics.words

  const goodsPages = fewestPages(rows, metrics, closeGoods)
  if (!goodsPages) return null

  const pages = withFillers(goodsPages, rows, metrics, closeGoods).map((page) => ({ ...page, hsn: null, pay: false }))
  let page = pages[pages.length - 1]
  let space = page.filler
  page.filler = 0
  let from = 0

  for (;;) {
    const rest = head + sum(hsnRows, from) + tail
    if (rest <= space) {
      page.hsn = { from, to: count, total: true, filler: page.goods ? 0 : space - rest }
      page.pay = true
      if (page.goods) page.filler = space - rest
      return pages
    }

    let to = from
    let used = head
    while (to < count - 1 && used + hsnRows[to] <= space) {
      used += hsnRows[to]
      to += 1
    }
    if (to > from) {
      page.hsn = { from, to, total: false, filler: page.goods ? 0 : space - used }
      if (page.goods) page.filler = space - used
    } else if (page.goods) {
      page.filler = space
    } else {
      return null
    }
    from = to

    page = { keys: [], goods: false, isLast: false, filler: 0, hsn: null, pay: false }
    pages.push(page)
    space = USABLE - furniture(metrics, 2)
  }
}

/** Every row and the whole closing stack on as few sheets as they need - null when they cannot be. */
function wholePages(rows, metrics) {
  const hsnCount = metrics.hsnRows.length
  const closing = closingHeight(metrics)
  const wholeSummary = (pages) =>
    withFillers(pages, rows, metrics, closing).map((page) => ({
      ...page,
      hsn: page.isLast && hsnCount ? { from: 0, to: hsnCount, total: true, filler: 0 } : null,
      pay: page.isLast,
    }))

  // The usual case: the whole closing stack fits under the last goods rows.
  const packed = fewestPages(rows, metrics, closing)
  if (packed) return wholeSummary(packed)

  // The HSN/SAC summary is longer than one sheet can hold - continue it.
  return hsnCount ? continueSummary(rows, metrics) : null
}

/** The block's own rule, under its rows and the QR. */
const payRule = (metrics) => metrics.pay - Math.max(sum(metrics.payRows), metrics.payQr)

/**
 * The rows' heights in `total` (never less than they need together): all the
 * same - but one that needs more than its share keeps what it needs, and the
 * others share the rest equally.
 */
const payRowHeights = (needed, total) => {
  const heights = [...needed]
  let open = needed.map((_, index) => index)
  let rest = total
  while (open.length > 0) {
    const share = rest / open.length
    const taller = open.filter((index) => needed[index] > share + 0.01)
    if (taller.length === 0) {
      open.forEach((index) => (heights[index] = share))
      break
    }
    rest -= taller.reduce((used, index) => used + needed[index], 0)
    open = open.filter((index) => !taller.includes(index))
  }
  return heights
}

/** Up to `most` px of the room a sheet's stretching element takes - what it gave up. */
const takeFiller = (page, most) => {
  const box = page.goods ? page : page.hsn
  const taken = Math.max(0, Math.min(box?.filler ?? 0, most))
  if (taken > 0) box.filler -= taken
  return taken
}

/** The closing sheet's rows and QR drawn in `payHeight`, the sheet's spare room first given back to the QR. */
function withPayLayout(pages, metrics, payHeight = metrics.pay) {
  if (!(metrics.payQr > 0)) return pages
  const page = pages[pages.length - 1]
  const height = payHeight + takeFiller(page, metrics.pay - payHeight) - payRule(metrics)
  const qr = Math.min(QR_SIZE, Math.round(height - (metrics.payQr - QR_SIZE)))
  page.payLayout = { rows: payRowHeights(metrics.payRows, height), qr, note: null }
  return pages
}

/**
 * A Note that no sheet can hold with the rest of the closing stack. The stack
 * goes as it would with a few lines of it; the Note fills the rest of that
 * sheet, then whole sheets of its own, the last with the declaration - never
 * the declaration alone. Null when there is none, or it cannot be broken.
 */
function breakNote(rows, metrics, note) {
  if (!note) return null
  const above = metrics.payRows.slice(0, -1)
  const rule = payRule(metrics)
  const start = Math.max(sum(above) + NOTE_START, metrics.payQr)
  // More sheets follow, so even a first one says "Page 1 of n".
  const pages = wholePages(rows, { ...metrics, footSingle: metrics.foot, pay: start + rule, decl: 0 })
  if (!pages) return null

  const first = pages[pages.length - 1]
  const spare = (first.goods ? first.filler : (first.hsn?.filler ?? 0)) - NOTE_SLACK
  const room = start - sum(above) + takeFiller(first, spare)
  let part = note.fit(note.text, room, { beside: true })
  if (part.length === note.text.length) part = note.fit(note.text, room / 2, { beside: true })
  if (!part || part.length === note.text.length) return null
  first.payLayout = { rows: [...above, room], qr: QR_SIZE, note: part }
  first.decl = false

  const sheet = USABLE - furniture(metrics, 2)
  let rest = note.text.slice(part.length).trimStart()
  while (rest) {
    part = note.fit(rest, sheet - metrics.decl - rule)
    const ends = part.length === rest.length
    if (!ends) {
      // The whole sheet - unless that would leave only the declaration for the next.
      const filled = note.fit(rest, sheet - rule)
      if (filled.length < rest.length) part = filled
    }
    if (!part) return null
    const height = ends ? sheet - metrics.decl : sheet
    pages.push({ keys: [], goods: false, isLast: false, filler: 0, hsn: null, pay: false, decl: ends, note: { text: part, height } })
    rest = rest.slice(part.length).trimStart()
  }
  return pages
}

/**
 * @param rows     [{ key, h }] - the goods rows, measured
 * @param metrics  the measured block heights (useInvoiceLayout)
 * @param note     { text, fit(text, room, { beside }) } - the Note, and its longest start that
 *                 fits in `room` px (beside the QR, or at full width); null for none
 * @returns [{ keys, goods, isLast, filler, hsn: { from, to, total, filler } | null, pay,
 *             payLayout?: { rows: [px], qr: px, note: its first part | null },
 *             note?: { text, height } (a sheet the Note goes on), decl? }]
 */
export function paginate(rows, metrics, note = null) {
  const whole = wholePages(rows, metrics)

  // A Note too long for its share of the QR's height: a smaller QR, if that saves a sheet.
  const { payRows, payQr } = metrics
  if (note && payQr > 0 && payRows[payRows.length - 1] > payQr / payRows.length) {
    const pay = Math.max(sum(payRows), payQr - QR_SIZE + QR_SMALLEST) + payRule(metrics)
    const pages = wholePages(rows, { ...metrics, pay })
    if (pages && (!whole || pages.length < whole.length)) return withPayLayout(pages, metrics, pay)
  }

  if (whole) return withPayLayout(whole, metrics)
  return breakNote(rows, metrics, note) ?? greedyPages(rows, metrics)
}

/** Not reachable for real input; a plain greedy fill keeps the output readable. */
function greedyPages(rows, metrics) {
  const hsnCount = metrics.hsnRows.length
  const closing = closingHeight(metrics)
  const pages = []
  let keys = []
  let used = 0
  rows.forEach((row) => {
    const room = capacity(pages.length, pages.length + 2, metrics, closing)
    if (keys.length && used + row.h > room) {
      pages.push(keys)
      keys = []
      used = 0
    }
    keys.push(row.key)
    used += row.h
  })
  pages.push(keys)
  return withFillers(pages, rows, metrics, closing).map((page) => ({
    ...page,
    hsn: page.isLast && hsnCount ? { from: 0, to: hsnCount, total: true, filler: 0 } : null,
    pay: page.isLast,
  }))
}

/**
 * What one sheet prints - its goods box, its part of the HSN/SAC summary, tax
 * in words / bank / Note (`pay`, drawn to `payLayout` when given), the rest of
 * a broken Note (`note`), and the declaration (`decl`).
 */
export const sheetParts = (page) => ({
  goods: page.goods !== false,
  hsn: page.hsn ?? null,
  pay: Boolean(page.pay),
  payLayout: page.payLayout ?? null,
  note: page.note ?? null,
  decl: page.decl ?? Boolean(page.pay),
})
