/**
 * The invoice format of Master Details: one PDF that ships with the app
 * (Assets/format/InvoiceFormat.pdf). In the form and the saved view alike it
 * is a small ticked row - the format in use - and its eye opens the whole PDF
 * in a modal, in the browser's PDF viewer (PdfFrame, as History's PDFs).
 * Nothing is fetched or chosen; the PDF loads only when the modal opens.
 */

import { useState } from 'react'
import { Check, Eye, FileText } from 'lucide-react'

import { FieldLabel } from '@/Components/Common/FormFields'
import { Modal } from '@/Components/Common/Modal'
import { Button } from '@/Components/ui/button'
import invoiceFormatUrl from '@/Assets/format/InvoiceFormat.pdf?url'
import { PdfFrame } from '@/Modules/SalesInvoice/History/HistoryPdfModal'

const NAME = 'Sales Invoice format'

export default function InvoiceFormatPdf({ onEdit }) {
  const [previewing, setPreviewing] = useState(false)

  return (
    <div className="space-y-2">
      <FieldLabel>Invoice Format</FieldLabel>

      <div className="flex w-full max-w-xs items-center gap-2.5 rounded-md border border-brand bg-brand-soft px-2.5 py-1.5 shadow-xs ring-2 ring-brand/30 transition-colors dark:bg-brand/15">
        {/* Ticked, like a chosen checkbox: this is the format in use. */}
        {!onEdit ? (
          <span className="flex size-4 shrink-0 items-center justify-center rounded-[4px] bg-brand text-white" aria-hidden="true">
            <Check className="size-3" strokeWidth={3} />
          </span>
        ) : null}
        <FileText className="size-4 shrink-0 text-brand" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-brand">
          {NAME} <span className="font-normal text-muted-foreground">(PDF)</span>
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          icon={Eye}
          tooltip="View PDF"
          aria-label={`View ${NAME} PDF`}
          onClick={() => setPreviewing(true)}
          className="shrink-0 bg-card text-brand"
        />
      </div>

      <Modal
        open={previewing}
        onOpenChange={setPreviewing}
        title="Invoice Format"
        description={`${NAME} (PDF)`}
        size="xxl"
        autoFocus={false}
        // The viewer scrolls; the modal does not - it takes the screen's height and the viewer the rest of it.
        scrollable={false}
        className="h-[calc(100dvh-4rem)]"
        footer={
          <div className="flex justify-end">
            <Button type="button" onClick={() => setPreviewing(false)}>
              Close
            </Button>
          </div>
        }
      >
        <PdfFrame url={invoiceFormatUrl} title="Invoice Format" heightClass="h-full" />
      </Modal>
    </div>
  )
}
