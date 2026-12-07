import { Modal } from '@/Components/Common/Modal'
import { Button } from '@/Components/ui/button'
import { QuotationFooter, QuotationSteps } from '@/Modules/SalesInvoice/Components/RequestQuotation'
import { PROCUREMENT_STATE as STATE, QUOTATION_STATES } from '@/Modules/SalesInvoice/procurement'

/**
 * REQUEST FOR QUOTATION FROM HISTORY - a saved Sales Order's request, opened
 * from the Inventory Sales Order view. The request itself is Inventory
 * Details' own (RequestQuotation's QuotationSteps and QuotationFooter, the
 * same useProcurement workflow, inventory/request_quotation/ and the vendor's
 * Word file on Download); only where it starts differs: its requirement is
 * inventory/so_order_requirement/'s, fetched before this opens
 * (procurement.requirementReceived), so there is no stock view - Back from
 * the first step closes, as Done does.
 *
 *   open         whether it is shown
 *   documentNo   the order's number
 *   procurement  useProcurement(...) - this order's request
 */
export default function SalesOrderQuotationModal({ open, documentNo, procurement, onClose }) {
  const submitting = procurement.state === STATE.QUOTATION_SUBMITTING
  const quoting = QUOTATION_STATES.includes(procurement.state)
  return (
    <Modal
      open={open}
      // Not while a request is being sent - its answer is waited for.
      onOpenChange={(next) => !next && !submitting && onClose()}
      title={`Request for Quotation - ${documentNo || 'Sales Order'}`}
      size="xxl"
      autoFocus={false}
      footer={
        quoting ? (
          <QuotationFooter procurement={procurement} onStock={onClose} onDone={onClose} />
        ) : (
          <div className="flex justify-end">
            <Button type="button" onClick={onClose}>
              Close
            </Button>
          </div>
        )
      }
    >
      {quoting ? (
        <QuotationSteps procurement={procurement} />
      ) : (
        <p className="rounded-md border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground" data-testid="no-purchase-required">
          No purchase needed - the stock covers this order.
        </p>
      )}
    </Modal>
  )
}
