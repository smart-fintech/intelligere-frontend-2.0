/**
 * AN IMAGE THE BROWSER MAY SHOW BUT NOT READ - a bank's payment QR, on S3
 * with no CORS. An <img> prints it in the preview, but the PDF holds the
 * picture itself, and no script may read it (fetch, canvas - and react-pdf
 * fetches a link too).
 *
 *   readImageByServer(url)   the picture as a data URL (PNG or JPEG) - null
 *                            when the server could not load it
 *
 * The server may read it. The Copilot's HTML to PDF (its PDF export) loads an
 * <img> itself and answers a PDF that holds the whole picture, at its own
 * size whatever the size it is drawn at:
 *
 *   POST copilot/ai_export_pdf/   { html, filename }  ->  the PDF
 *
 * The picture is taken out of that PDF as it was put in (xhtml2pdf /
 * reportlab): a JPEG is its own file, unchanged; any other image is its
 * pixels, 8 bits a colour, with its transparency beside it (SMask). Nothing
 * is saved on the server, and the link itself is unchanged.
 */

import { api } from '@/Services/Global/apiService'

const HTML_TO_PDF_URL = 'copilot/ai_export_pdf/'

// The save waits for this - a server that does not answer must not hold it for the app's whole timeout.
const TIMEOUT_MS = 30_000

/** Ascii85, as PDF writes it: "z" is four zero bytes, "~>" the end, white space nothing. */
const fromAscii85 = (bytes) => {
  // A "z" is one character for four bytes, so more than 4 for every 5 characters is possible.
  const zeros = bytes.reduce((count, byte) => count + (byte === 0x7a ? 1 : 0), 0)
  const out = new Uint8Array(Math.ceil(((bytes.length - zeros) * 4) / 5) + zeros * 4 + 4)
  let at = 0
  let group = 0
  let digits = 0
  const write = (value, count) => {
    for (let index = 0; index < count; index += 1) out[at + index] = (value >>> (24 - index * 8)) & 255
    at += count
  }
  for (const byte of bytes) {
    if (byte === 0x7e) break
    if (byte === 0x7a && digits === 0) {
      at += 4
    } else if (byte >= 0x21 && byte <= 0x75) {
      group = group * 85 + (byte - 0x21)
      digits += 1
      if (digits === 5) {
        write(group, 4)
        group = 0
        digits = 0
      }
    }
  }
  // A last, shorter group: filled up with "u"s, and that many bytes fewer.
  if (digits > 1) {
    const missing = 5 - digits
    for (let index = 0; index < missing; index += 1) group = group * 85 + 84
    write(group, 4 - missing)
  }
  return out.subarray(0, at)
}

const inflate = async (bytes) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())

/** The PDF's pictures: { id, entry(name), data, filters } - one character of `text` is one byte of the file. */
const picturesIn = (bytes) => {
  const text = new TextDecoder('latin1').decode(bytes)
  return [...text.matchAll(/(\d+) 0 obj\s*<<((?:(?!endobj)[\s\S])*?)>>\s*stream\r?\n/g)]
    .filter(([, , dictionary]) => /\/Subtype\s*\/Image\b/.test(dictionary))
    .map((match) => {
      const [, id, dictionary] = match
      const entry = (name) => new RegExp(`/${name}\\s*(\\[[^\\]]*\\]|/?\\w+)`).exec(dictionary)?.[1] ?? ''
      const start = match.index + match[0].length
      return { id, entry, data: bytes.subarray(start, start + Number(entry('Length'))), filters: entry('Filter').match(/\w+/g) ?? [] }
    })
}

/** A picture's bytes: a JPEG file (`jpeg`), or its pixels. */
const decoded = async ({ data, filters }) => {
  let bytes = data
  for (const filter of filters) {
    if (filter === 'DCTDecode') return { bytes, jpeg: true }
    if (filter === 'ASCII85Decode') bytes = fromAscii85(bytes)
    else if (filter === 'FlateDecode') bytes = await inflate(bytes)
    else throw new Error(`The picture is stored as ${filter}.`)
  }
  return { bytes, jpeg: false }
}

const dataUrlOf = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

/** The one picture of a PDF made from one <img>, as a data URL - null for a PDF without one, or one all one colour. */
export const pictureOfPdf = async (bytes) => {
  const pictures = picturesIn(bytes)
  const masks = new Set(pictures.map((picture) => picture.entry('SMask')).filter(Boolean))
  const picture = pictures.find(({ id }) => !masks.has(id))
  if (!picture) return null

  const { bytes: pixels, jpeg } = await decoded(picture)
  if (jpeg) return dataUrlOf(new Blob([pixels], { type: 'image/jpeg' }))

  const width = Number(picture.entry('Width'))
  const height = Number(picture.entry('Height'))
  const colours = { '/DeviceRGB': 3, '/DeviceGray': 1 }[picture.entry('ColorSpace')]
  if (!colours || picture.entry('BitsPerComponent') !== '8' || pixels.length < width * height * colours) {
    throw new Error('The picture is stored in a way that is not read here.')
  }
  const mask = pictures.find(({ id }) => id === picture.entry('SMask'))
  const opacity = mask ? (await decoded(mask)).bytes : null

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  const image = context.createImageData(width, height)
  let plain = true
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const alpha = opacity ? opacity[pixel] / 255 : 1
    for (let colour = 0; colour < 3; colour += 1) {
      const value = pixels[pixel * colours + (colours === 3 ? colour : 0)]
      // On white, as the sheet shows it.
      image.data[pixel * 4 + colour] = Math.round(value * alpha + 255 * (1 - alpha))
      if (image.data[pixel * 4 + colour] !== image.data[colour]) plain = false
    }
    image.data[pixel * 4 + 3] = 255
  }
  // All one colour is no picture: xhtml2pdf 0.2.17 drops a grey PNG's transparency, which can leave it all black.
  if (plain) return null
  context.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}

export const readImageByServer = async (url) => {
  // Only a web address, as one attribute of the <img> - never anything else in the HTML.
  const address = new URL(url)
  if (!/^https?:$/.test(address.protocol)) return null
  const src = address.href.replace(/&/g, '&amp;').replace(/"/g, '%22')
  const pdf = await api.post(
    HTML_TO_PDF_URL,
    { html: `<img src="${src}" width="50" height="50">`, filename: 'image.pdf' },
    { responseType: 'arraybuffer', timeout: TIMEOUT_MS, skipSession: true },
  )
  return pictureOfPdf(new Uint8Array(pdf))
}
