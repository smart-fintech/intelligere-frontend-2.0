/**
 * Add Vendor, from outside the Vendor tab - the simple Product page's header
 * (BasicProducts) offers it to an MSME on Tally without Inventory Management,
 * whose product form has no Vendor field of its own.
 *
 * Nothing of its own: the Vendor tab's dialog (VendorFormModal) - its form,
 * Find Existing Vendor, validation and save - handed the same inputs the
 * Vendor tab hands it: the company's ledgers (the shared ledgerSlice list,
 * free when another page already loaded it) and the company's vendors
 * (useVendorOptions - getVendors, the Vendor tab's list), the vendors read
 * only once the dialog is opened. Who may see the button is the page's call.
 *
 *   onSaved()   after a vendor was saved, the dialog already closed
 */

import { useEffect, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Plus } from 'lucide-react'

import { Button } from '@/Components/ui/button'
import { useActiveCompany } from '@/Hooks/useActiveCompany'
import useVendorOptions from '@/Hooks/useVendorOptions'
import {
  fetchLedgers,
  selectLedgerError,
  selectLedgerStatus,
  selectLedgers,
  selectLedgersCompanyId,
} from '@/Store/Slices/ledgerSlice'
import VendorFormModal from './VendorFormModal'

// A stable empty list, so "no ledgers yet" does not hand the form a new array on every render.
const NO_LEDGERS = []

export default function AddVendorButton({ onSaved }) {
  const dispatch = useDispatch()
  const { activeCompanyId: companyId } = useActiveCompany()

  // `session` is the dialog's key, so each opening starts from fresh values.
  const [dialog, setDialog] = useState({ open: false, session: 0 })
  const vendors = useVendorOptions(dialog.open)

  // The ledgers, used only once they are THIS company's - as on the Vendor tab.
  const allLedgers = useSelector(selectLedgers)
  const ledgersFor = useSelector(selectLedgersCompanyId)
  const ledgerStatus = useSelector(selectLedgerStatus)
  const ledgerError = useSelector(selectLedgerError)
  const ledgersReady = ledgersFor === companyId

  useEffect(() => {
    if (dialog.open && companyId) dispatch(fetchLedgers({ companyId }))
  }, [dispatch, dialog.open, companyId])

  const close = () => setDialog((previous) => ({ ...previous, open: false }))

  return (
    <>
      <Button
        type="button"
        size="sm"
        icon={Plus}
        disabled={!companyId}
        onClick={() => setDialog((previous) => ({ open: true, session: previous.session + 1 }))}
      >
        Add Vendor
      </Button>

      <VendorFormModal
        key={dialog.session}
        open={dialog.open}
        onOpenChange={(next) => {
          if (!next) close()
        }}
        vendor={null}
        vendors={vendors.rows}
        companyId={companyId}
        ledgers={ledgersReady ? allLedgers : NO_LEDGERS}
        ledgersStatus={ledgersReady || ledgerStatus === 'failed' ? ledgerStatus : 'loading'}
        ledgersError={ledgerStatus === 'failed' ? ledgerError : null}
        onRetryLedgers={() => dispatch(fetchLedgers({ companyId, force: true }))}
        onSaved={() => {
          close()
          onSaved?.()
        }}
      />
    </>
  )
}
