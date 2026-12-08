/**
 * A company's saved Master Details, read-only, with the Edit button that
 * turns them into the form (MasterDetailsForm). In the same order as the
 * form, so switching between the two keeps every value where it was.
 *
 * Props:
 *   record    the saved record
 *   compName  the active company's name - shown when the record has no name
 *   email     the signed-in user's email - likewise
 *   onEdit()  switches to the form
 */

import { Pencil } from 'lucide-react'

import { DetailItem, DetailList, YesNo } from '@/Components/Common/DetailList'
import { FormActions } from '@/Components/Common/FormFields'
import { Panel } from '@/Components/Common/Panel'
import { Button } from '@/Components/ui/button'
import InvoiceFormatPdf from './InvoiceFormatPdf'

export default function MasterDetailsView({ record, compName, email, onEdit }) {
  return (
    <Panel title="Master Details">
      <DetailList className="">
        <DetailItem label="Company Name">{record.company || compName}</DetailItem>
        <DetailItem label="Email">{record.user || email}</DetailItem>
        <DetailItem label="Industry Type">{record.industry_type}</DetailItem>
        <DetailItem label="Business Type">{record.business_type}</DetailItem>
        <DetailItem label="Inventory Valuation Method">{record.fifo_lifo}</DetailItem>
        <DetailItem label="Allow Negative Inventory">
          <YesNo value={record.is_negative} />
        </DetailItem>
        <DetailItem label="Enable Barcode">
          <YesNo value={record.barcode} />
        </DetailItem>
        <DetailItem label="Enable SKU">
          <YesNo value={record.sku} />
        </DetailItem>
        <DetailItem label="Dead Stock">{record.dead_stock}</DetailItem>
        <DetailItem label="Expiry Alert Days">{record.expiry_alert_days}</DetailItem>
      </DetailList>

      <div className="mt-3">
        <InvoiceFormatPdf  onEdit={onEdit} />
      </div>

      <FormActions className="mt-3 border-t-0 pt-0 pb-1">
        {/* Left out with no onEdit - a sub user's view is read-only. */}
        {onEdit ? (
          <Button type="button" icon={Pencil} onClick={onEdit}>
            Edit Master Details
          </Button>
        ) : null}
      </FormActions>
    </Panel>
  )
}
