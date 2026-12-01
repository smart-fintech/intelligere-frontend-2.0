/**
 * The dev server's way to the files on S3 - read by vite.config.js, which
 * forwards it, and by Utils/fileDownload.js, which asks for it.
 *
 * Plain values only, with no `@/` import: vite.config.js loads this file too.
 */

export const S3_FILES_ORIGIN = 'https://digitaldocsys-media.s3.amazonaws.com'

export const S3_DEV_PROXY_PATH = '/s3-files'
