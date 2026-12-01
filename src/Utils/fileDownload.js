import { S3_DEV_PROXY_PATH, S3_FILES_ORIGIN } from '@/Config/s3DevProxy'

/**
 * Saves text the app already has as a file, under exactly the name given.
 *
 * For content that is in the bundle rather than behind a URL - the blank CSV
 * formats in Assets/format, imported with Vite's `?raw`. Nothing is fetched,
 * so it works offline and the saved file is named by the caller, not by
 * whatever the build happened to call the asset.
 *
 * @param {string} fileName - The name the file is saved as, e.g. "JV_Ledger_Format.csv".
 * @param {string} text - The file's contents.
 * @param {string} mimeType - Defaults to CSV, which is what the formats are.
 */
export function downloadTextFile(fileName, text, mimeType = 'text/csv;charset=utf-8') {
    if (!fileName || text === undefined || text === null) {
        throw new Error('A file name and its contents are both required.')
    }

    const blobUrl = window.URL.createObjectURL(new Blob([text], { type: mimeType }))

    const link = document.createElement('a')
    link.href = blobUrl
    link.setAttribute('download', fileName)
    document.body.appendChild(link)
    link.click()

    // Clean up memory
    link.remove()
    window.URL.revokeObjectURL(blobUrl)
}

/**
 * Downloads a file from an external or local URL.
 * Fetches as a Blob to prevent cross-origin issues and enforce custom file names.
 *
 * @param {string} fileUrl - Direct link to the file returned by the backend.
 * @param {string} defaultFileName - Fallback name if the URL does not contain one.
 * @param {object} options
 * @param {boolean} options.keepGivenName - Save under defaultFileName whatever the URL
 *   says - for a URL whose last part is a storage key rather than a name.
 */
export async function downloadFileFromUrl(fileUrl, defaultFileName = 'download.log', { keepGivenName = false } = {}) {
    if (!fileUrl) {
        throw new Error('No valid file URL provided.')
    }

    try {
        const response = await fetch(fileUrl)
        if (!response.ok) {
            throw new Error(`Failed to fetch file: ${response.statusText}`)
        }

        const blob = await response.blob()
        const blobUrl = window.URL.createObjectURL(blob)

        // Extract file name from URL if possible, otherwise use fallback
        const resolvedName = keepGivenName
            ? defaultFileName
            : fileUrl.split('/').pop()?.split('?')[0] || defaultFileName

        const link = document.createElement('a')
        link.href = blobUrl
        link.setAttribute('download', resolvedName)
        document.body.appendChild(link)
        link.click()

        // Clean up memory
        link.remove()
        window.URL.revokeObjectURL(blobUrl)
    } catch {
        // Fallback direct link trigger if fetch gets blocked (e.g. strict CORS)
        const fallbackLink = document.createElement('a')
        fallbackLink.href = fileUrl
        fallbackLink.setAttribute('download', defaultFileName)
        fallbackLink.setAttribute('target', '_blank')
        fallbackLink.rel = 'noopener noreferrer'
        document.body.appendChild(fallbackLink)
        fallbackLink.click()
        fallbackLink.remove()
    }
}

/* ------------------------------------------------------------------ */
/* Saving a file without ever opening it                              */
/* ------------------------------------------------------------------ */

// What a browser cannot show, so always saves, even when the server says "inline".
const ALWAYS_SAVED = /\.(docx?|xlsx?|pptx?|csv|zip|rar|7z)$/i

// Long enough for a slow server to start answering; the download itself outlives the frame.
const FRAME_LIFETIME_MS = 60_000

/** The same file through the dev server (vite.config.js); null in a built site, or for another host. */
const devProxyUrl = (url) =>
    import.meta.env.DEV && url.origin === S3_FILES_ORIGIN ? `${S3_DEV_PROXY_PATH}${url.pathname}${url.search}` : null

/** The file's response, or null when the page may not read it. `no-store`: a copy cached by an <img> has no CORS headers. */
async function readFile(url) {
    const proxied = devProxyUrl(url)
    for (const address of [url.href, proxied]) {
        if (!address) continue
        try {
            const response = await fetch(address, { cache: 'no-store', credentials: 'omit' })
            // A dev server started before the proxy was added answers with the app's own
            // page. S3 puts this header on every answer, so without it this is not the file.
            if (address !== proxied || response.headers.has('x-amz-request-id')) return response
        } catch {
            // Blocked, or no connection - fetch does not say which. Try the next one.
        }
    }
    return null
}

/** Whether the server answers at all - allowed whatever its CORS rules, as nothing is read. */
const isReachable = (url) =>
    fetch(url, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', credentials: 'omit' }).then(
        () => true,
        () => false,
    )

function saveThroughHiddenFrame(url) {
    const frame = document.createElement('iframe')
    frame.hidden = true
    frame.src = url.href
    document.body.appendChild(frame)
    setTimeout(() => frame.remove(), FRAME_LIFETIME_MS)
}

/**
 * Saves a file to the device. Unlike downloadFileFromUrl it never opens a tab
 * or leaves the page, whatever the file is: it is saved, or an Error says why not.
 *
 * The page reads the file and saves it under `fileName`. A server that sends no
 * CORS headers does not let it, and a link's `download` attribute is ignored
 * for another site's file. Then only the types browsers always save can be had,
 * through a hidden frame and under the name in the URL; a PDF or an image would
 * be shown instead, so it is refused.
 *
 * @param {string} fileUrl - The file's full http(s) address. A bare name or a
 *   path is refused: this site would answer it with its own page, saved as the file.
 * @param {string} fileName - The name to save it under.
 */
export async function saveFileFromUrl(fileUrl, fileName) {
    if (!/^https?:\/\//i.test(fileUrl ?? '') || !URL.canParse(fileUrl)) {
        throw new Error('This document has no valid file link.')
    }

    const url = new URL(fileUrl)
    const name = fileName || 'document'

    const response = await readFile(url)
    if (response) {
        if (!response.ok) {
            throw new Error(`${name} could not be downloaded: the file storage answered ${response.status}.`)
        }
        const blob = await response.blob().catch(() => {
            throw new Error(`${name} could not be downloaded: the connection was lost. Please try again.`)
        })
        const blobUrl = window.URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = blobUrl
        link.setAttribute('download', name)
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.URL.revokeObjectURL(blobUrl)
        return
    }

    if (!(await isReachable(url))) {
        throw new Error(`${name} could not be downloaded. Check your connection and try again.`)
    }
    if (!ALWAYS_SAVED.test(url.pathname)) {
        throw new Error(`${name} could not be downloaded: the file storage does not allow downloads from this site. Please contact support.`)
    }
    saveThroughHiddenFrame(url)
}