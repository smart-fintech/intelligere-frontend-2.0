/**
 * ONE place for making and saving PDFs. Every PDF in the app goes through here:
 *
 *   const bytes = await createPdf(() => import('./MyPdfDocument'), { ...props })
 *   downloadPdf(bytes, 'Report.pdf')
 *
 * @react-pdf/renderer is large, so it and the document are only loaded when a
 * PDF is first made. Keep this file free of static imports of either: a screen
 * can import it without paying for them.
 *
 * Loading can fail, and every on-demand PDF module goes through loadOnDemand
 * (createPdf here; `loadOnDemand(() => import('.../invoicePdf'))` elsewhere):
 *
 *   - a page from an older release: the deploy replaced the site's files, and a
 *     tab opened before it asks for chunk names that are no longer there (S3
 *     answers 403 AccessDenied for a missing file, through CloudFront). That
 *     is told apart by reading the site's index.html again: when its entry
 *     script is not this page's, this page is outdated - said so (reload), and
 *     from then on refused at once, without asking for those files again.
 *     (The deploy keeps earlier releases' assets/ - .github/workflows - so this
 *     is only a page older than that, or files removed by hand.)
 *   - anything else (the connection dropped): said as such. The browser keeps a
 *     failed import failed for the rest of the page (asking for the same module
 *     again answers at once, from that failure, without a request), so the next
 *     try asks for the file the failure names ONCE MORE under another address
 *     (`?retry=`); loaded, it is kept for every later try. One request per try,
 *     made only when the user tries again - never repeated on its own.
 *
 * The browser's "Failed to fetch dynamically imported module" means nothing to
 * the user, so the screen is handed something it can show. The real error goes
 * to the console.
 */

import { createElement } from 'react'

const LOAD_FAILED = 'The PDF tools could not be loaded. Check your connection and try again - if it keeps failing, reload the page.'
const APP_UPDATED = 'Intelligere has been updated since this page was opened. Reload the page to make PDFs again.'

// Set once this page is known to be an older release: its files are gone for good.
let outdated = false

/** The site serves another release than this page's: its index.html no longer names this page's entry script. */
const isOutdatedRelease = async () => {
  const entry = document.querySelector('script[type="module"][src]')?.getAttribute('src')
  if (!entry) return false
  try {
    const response = await fetch('/', { cache: 'no-store' })
    if (!response.ok) return false
    return !(await response.text()).includes(entry)
  } catch {
    return false
  }
}

// Files that failed to load (their addresses, as the browser's error names them), and each one loaded again under another address.
const failedFiles = new Set()
const reloaded = new Map()
let retries = 0
const failedFileOf = (failure) => String(failure?.message ?? '').match(/https?:\/\/[^\s'"]+?\.js\b/)?.[0] ?? null

/** The failed file once more, under an address the browser has no failure kept for - kept once it loads. */
const loadAgain = (file) => {
  if (!reloaded.has(file)) {
    retries += 1
    const again = import(/* @vite-ignore */ `${file}?retry=${retries}`)
    reloaded.set(file, again)
    // A failure is not kept: the next try asks once more.
    again.catch(() => reloaded.delete(file))
  }
  return reloaded.get(file)
}

const appUpdated = (cause) => Object.assign(new Error(APP_UPDATED, { cause }), { reloadRequired: true })

/** True when `error` (or what it wraps) says the page must be reloaded - a retry on this page cannot work. */
export const needsReload = (error) => {
  for (let at = error; at; at = at.cause) if (at.reloadRequired) return true
  return false
}

/**
 * A module loaded on demand - `loadOnDemand(() => import('...'))` - its failure
 * said in words (see above). Nothing is asked for once the page is outdated.
 */
export async function loadOnDemand(load) {
  if (outdated) throw appUpdated()
  try {
    return await load()
  } catch (failure) {
    const file = failedFileOf(failure)
    // Loaded again on an earlier try (or being loaded): that copy, nothing asked.
    if (file && reloaded.has(file)) {
      try {
        return await reloaded.get(file)
      } catch {
        // Failed after all - on as below.
      }
    }
    console.error('[PDF] Could not load the PDF tools:', failure)
    if (await isOutdatedRelease()) {
      outdated = true
      throw appUpdated(failure)
    }
    // A file that failed on an earlier try (this one answered from that failure, unasked): it, once more.
    if (file && failedFiles.has(file)) {
      try {
        return await loadAgain(file)
      } catch (again) {
        console.error('[PDF] Could not load the PDF tools again:', again)
      }
    }
    if (file) failedFiles.add(file)
    throw new Error(LOAD_FAILED, { cause: failure })
  }
}

/**
 * A react-pdf document as PDF bytes - refused when it comes out empty.
 *
 *   loadDocument   () => import('...') of a module whose default export is the
 *                  document component
 *   props          what the document is drawn from
 */
export async function createPdf(loadDocument, props) {
  // Each on its own: a failure names its own file, which is what a later try loads again.
  const [{ pdf }, { default: PdfDocument }] = await Promise.all([loadOnDemand(() => import('@react-pdf/renderer')), loadOnDemand(loadDocument)])
  const blob = await pdf(createElement(PdfDocument, props)).toBlob()
  const bytes = new Uint8Array(await blob.arrayBuffer())
  if (bytes.length < 500 || String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') {
    throw new Error('The PDF came out empty.')
  }
  return bytes
}

/** PDF bytes as a Blob - what a download or an upload carries. */
export const pdfBlob = (bytes) => new Blob([bytes], { type: 'application/pdf' })

/** Saves PDF bytes to the user's disk under `fileName`. */
export function downloadPdf(bytes, fileName) {
  const url = URL.createObjectURL(pdfBlob(bytes))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Long enough for the browser to start the download, then the URL is released.
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/** What a file name cannot hold, made safe - a company or ledger name may have any of it. */
export const safeFileName = (name) => String(name).replace(/[\\/:*?"<>|]+/g, '-').trim()

/**
 * react-pdf breaks lines only at spaces, so a long run with none would run out
 * of its column. Any word longer than `max` characters is broken up beforehand.
 */
export const breakLongWords = (text, max) =>
  String(text ?? '')
    .split(/(\s+)/)
    .map((word) => (word.length > max ? word.match(new RegExp(`.{1,${max}}`, 'g')).join('\n') : word))
    .join('')
