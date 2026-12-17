/**
 * Add Vendor, from outside the Vendor tab - the simple Product form's Vendor
 * field (BasicProductForm) offers it to an MSME on Tally without Inventory
 * Management. The form decides when it is open; who may open it is the
 * page's call.
 *
 * Nothing of its own: the Vendor tab's dialog (VendorFormModal) - its form,
 * Find Existing Vendor, validation and save - handed the same inputs the
 * Vendor tab hands it: the company's ledgers (the shared ledgerSlice list,
 * free when another page already loaded it) and the company's vendors
 * (useVendorOptions - getVendors, the Vendor tab's list), the vendors read
 * only once the dialog is opened.
 *
 * Give it a new `key` for each opening, so each starts from fresh values.
 *
 *   open        whether the dialog is shown
 *   onClose()   the dialog was dismissed
 *   onSaved()   after a vendor was saved - the caller closes the dialog
 */

import { useEffect } from 'react'
import { useDispatch, useSelector } from 'react-redux'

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

export default function AddVendorDialog({ open, onClose, onSaved }) {
  const dispatch = useDispatch()
  const { activeCompanyId: companyId } = useActiveCompany()
  const vendors = useVendorOptions(open)

  // The ledgers, used only once they are THIS company's - as on the Vendor tab.
  const allLedgers = useSelector(selectLedgers)
  const ledgersFor = useSelector(selectLedgersCompanyId)
  const ledgerStatus = useSelector(selectLedgerStatus)
  const ledgerError = useSelector(selectLedgerError)
  const ledgersReady = ledgersFor === companyId

  useEffect(() => {
    if (open && companyId) dispatch(fetchLedgers({ companyId }))
  }, [dispatch, open, companyId])

  return (
    <VendorFormModal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose?.()
      }}
      vendor={null}
      vendors={vendors.rows}
      companyId={companyId}
      ledgers={ledgersReady ? allLedgers : NO_LEDGERS}
      ledgersStatus={ledgersReady || ledgerStatus === 'failed' ? ledgerStatus : 'loading'}
      ledgersError={ledgerStatus === 'failed' ? ledgerError : null}
      onRetryLedgers={() => dispatch(fetchLedgers({ companyId, force: true }))}
      onSaved={() => onSaved?.()}
    />
  )
}
