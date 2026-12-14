import { Building2 } from 'lucide-react'

import { StateMessage } from '@/Components/Common/DataList'
import { Card, CardContent } from '@/Components/ui/card'
import { SELECT_GST_FOR_INVOICE } from '@/Services/Company/gstRegistrationService'

/**
 * Shown in place of a way to make a Sales / Purchase document while All is
 * picked in the header's GST dropdown: a document belongs to one GSTIN.
 */
export default function SelectGstNotice() {
  return (
    <Card className="border-border/70" role="alert" data-testid="select-gst-notice">
      <CardContent className="px-4">
        <StateMessage icon={Building2} title={SELECT_GST_FOR_INVOICE}>
          All GST registrations are selected. Choose one in the header&apos;s GST dropdown to continue.
        </StateMessage>
      </CardContent>
    </Card>
  )
}
