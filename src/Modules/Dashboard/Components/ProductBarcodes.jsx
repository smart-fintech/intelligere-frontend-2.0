/**
 * The barcodes of a product just created, in the product dialog once the
 * create has succeeded (ProductFormModal) - one compact card per SKU the reply
 * named: the barcode (its value - productBarcodeValue - in the bars) and,
 * under it, "SKU_CODE PRODUCT_ID" as text only, and the SKU's details folded
 * away. Every card the same size; the text exactly as wide as the bars, one
 * size for all cards, as large as fits.
 *
 * They are being saved as they appear (useProductBarcodes) - the line above
 * the cards says how that went. A card's Download and Print open once its
 * barcode is saved; until then, and when a save failed, the card says so.
 * Print All (several barcodes) prints every saved one.
 *
 *   labels   useProductBarcodes().labels
 *   onPrint(labels)   prints these labels (printBarcodes) - the dialog's, so
 *                     a failure is told the same way everywhere
 */

import { CheckCircle2, ChevronRight, CircleAlert, Download, Loader2, Printer } from 'lucide-react'

import { Button } from '@/Components/ui/button'
import { toast } from '@/Library/toast'
import { cn } from '@/Library/utils'
import { barcodeCaption, CAPTION_FONT, CAPTION_WEIGHT, drawBarcode, downloadBarcodePng, screenBarsPx, screenCaptionPx } from '@/Utils/barcode'
import { skuAttributes } from '@/Utils/skuAttributes'

const STATUS = {
  idle: { text: 'Not saved', className: 'bg-muted text-muted-foreground' },
  saving: { text: 'Saving...', icon: Loader2, spin: true, className: 'bg-brand-soft text-brand' },
  saved: { text: 'Saved', icon: CheckCircle2, className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' },
  failed: { text: 'Not saved', icon: CircleAlert, className: 'bg-destructive/10 text-destructive' },
}

// Code 128 carries plain ASCII only - anything else is said, not drawn wrong.
// eslint-disable-next-line no-control-regex
const isDrawable = (value) => /^[\x00-\x7F]+$/.test(value)

function StatusPill({ status }) {
  const { text, icon: Icon, spin, className } = STATUS[status] ?? STATUS.idle
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors duration-300', className)}>
      {Icon ? <Icon className={cn('size-3', spin && 'animate-spin')} aria-hidden="true" /> : null}
      {text}
    </span>
  )
}

function BarcodeCard({ label, index, count, captionPx, onPrint }) {
  const saved = label.status === 'saved'
  const drawable = isDrawable(label.value)
  const details = skuAttributes({ sku_details: label.skuDetails })

  const download = () => {
    try {
      downloadBarcodePng(label)
    } catch (failure) {
      toast.error(failure.message)
    }
  }

  return (
    <article
      className={cn(
        'animate-in fade-in-0 slide-in-from-bottom-2 flex min-w-0 flex-col gap-1.5 rounded-lg border bg-card p-2 duration-300 transition-colors',
        label.status === 'failed' ? 'border-destructive/40' : saved ? 'border-emerald-500/40' : 'border-border',
      )}
      style={{ animationDelay: `${Math.min(index, 7) * 50}ms`, animationFillMode: 'backwards' }}
      data-testid="product-barcode"
    >
      <header className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground tabular-nums">{count > 1 ? `${index + 1} of ${count}` : 'Barcode'}</span>
        <StatusPill status={label.status} />
      </header>

      {/* The label: always black on white, in light and dark mode alike - what a scanner reads.
          The bars are drawn at their own size (never shrunk: squeezed, they blur and a scanner
          cannot read them), centred, with their quiet zones - a longer value widens the label
          (and, past the card, scrolls) rather than shrink. The caption is exactly as wide as
          the bars, wrapping (after a hyphen or the space) only if it cannot fit at 8 px. */}
      <div className="max-w-full overflow-x-auto">
        <div className="mx-auto flex w-fit flex-col items-center rounded-md bg-white pt-2 pb-1.5 shadow-[0_1px_3px_rgb(0_0_0/0.07)] ring-1 ring-neutral-200/70">
          {drawable ? (
            <>
              <svg
                ref={(node) => {
                  if (node) drawBarcode(node, label.value)
                }}
                className="block max-w-none shrink-0"
                role="img"
                aria-label={`Barcode ${label.value}`}
              />
              <p
                className="mt-1 text-center leading-tight text-neutral-600 [overflow-wrap:anywhere]"
                style={{ width: screenBarsPx(label.value), fontFamily: CAPTION_FONT, fontWeight: CAPTION_WEIGHT, fontSize: captionPx }}
              >
                {barcodeCaption(label)}
              </p>
            </>
          ) : (
            <p className="w-48 px-2 py-3 text-center text-xs text-destructive" role="alert">
              This value has characters a barcode cannot carry: {label.value}
              <span className="mt-1 block text-neutral-600">{barcodeCaption(label)}</span>
            </p>
          )}
        </div>
      </div>

      {details.length > 0 ? (
        <details className="group rounded-md bg-muted/40 text-xs">
          <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md px-2 py-1 text-muted-foreground transition-colors select-none hover:text-foreground [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-3.5 transition-transform duration-200 group-open:rotate-90" aria-hidden="true" />
            SKU details
          </summary>
          <dl className="animate-in fade-in-0 slide-in-from-top-1 space-y-0.5 px-2 pb-1.5 duration-200">
            {details.map(({ name, value }) => (
              <div key={name} className="flex min-w-0 gap-1.5">
                <dt className="shrink-0 text-muted-foreground">{name}:</dt>
                <dd className="min-w-0 font-medium break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}

      {label.status === 'failed' ? (
        <p className="animate-in fade-in-0 rounded-md bg-destructive/5 px-2 py-1 text-xs break-words text-destructive" role="alert">
          {label.error}
        </p>
      ) : null}

      <div className="mt-auto flex justify-center gap-1.5">
        <Button type="button" size="xs" variant="outline" icon={Download} 
        // disabled={!saved || !drawable}
         onClick={download}>
          Download
        </Button>
        <Button type="button" size="xs" variant="outline" icon={Printer} disabled={!saved || !drawable} onClick={() => onPrint([label])}>
          Print
        </Button>
      </div>
    </article>
  )
}

export default function ProductBarcodes({ labels, onPrint }) {
  const many = labels.length > 1
  const saving = labels.some((label) => label.status === 'saving')
  const failed = labels.filter((label) => label.status === 'failed').length
  const saved = labels.filter((label) => label.status === 'saved')
  const allSaved = saved.length === labels.length
  const captionPx = screenCaptionPx(labels)

  const state = saving ? 'saving' : failed > 0 ? 'failed' : 'saved'
  const message = {
    saving: `Product saved. Saving ${many ? `its ${labels.length} barcodes` : 'its barcode'}...`,
    failed: `${failed === labels.length ? (many ? 'The barcodes' : 'The barcode') : `${failed} of ${labels.length} barcodes`} could not be saved. Press Retry to try again.`,
    saved: `${many ? 'Barcodes' : 'Barcode'} saved. You can now download or print ${many ? 'them' : 'it'}.`,
  }[state]

  return (
    <div className="animate-in fade-in-0 space-y-3 p-1 duration-300" data-testid="product-barcodes">
      <div className="flex flex-wrap items-center gap-2">
        <p
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors duration-300',
            state === 'saved' && 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
            state === 'saving' && 'bg-brand-soft text-brand',
            state === 'failed' && 'bg-destructive/10 text-destructive',
          )}
          role="status"
        >
          {state === 'saving' ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" /> : null}
          {message}
        </p>
        {many && saved.length > 0 && !saving ? (
          <Button type="button" size="sm" variant="outline" icon={Printer} className="animate-in fade-in-0" onClick={() => onPrint(saved)}>
            {allSaved ? 'Print All' : 'Print Saved'}
          </Button>
        ) : null}
      </div>

      {/* Fixed-size tracks (auto-fill): as many cards per row as fit, the rest wrap;
          a single card keeps the same compact size instead of stretching. 14rem holds a
          product id's label at 2 px a module (100% display scaling) and the card's padding. */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2">
        {labels.map((label, index) => (
          <BarcodeCard key={label.key} label={label} index={index} count={labels.length} captionPx={captionPx} onPrint={onPrint} />
        ))}
      </div>
    </div>
  )
}
