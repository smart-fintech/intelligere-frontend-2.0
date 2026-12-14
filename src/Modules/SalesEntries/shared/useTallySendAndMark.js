/**
 * SEND TO TALLY - every view's Send, built on useTallySync's send-and-wait as
 * Amount Distribution and Journal Voucher send:
 *
 *   const tally = useTallySendAndMark({ moduleName, companyName, buildMessage, onSent, onSettled })
 *   tally.send([{ invoiceNo, row }])   false when it could not start
 *   tally.busy                         true from the click until Tally's reply (or a failure)
 *   tally.inFlight                     the invoice numbers going now
 *
 *   buildMessage(companyName, rows)    the view's message (Services)
 *   onSent(invoiceNumbers)             optional - after Tally answers status "success"
 *   labels                             optional { done, failed, busy } - the texts shown when
 *                                      Tally's reply has none, and for a second click. Default:
 *                                      sales entries (B2B / CNDN pass their own)
 *
 * The WebSocket reply settles the send - no further request is made. On
 * "success" Tally created every one of them: `onSent` runs with their numbers.
 * On "error", a lost connection or no reply, nothing more is done and they
 * stay, to be put right and sent again; useTallySync says what went wrong.
 *
 * One send at a time: a second click while one runs is refused. `onSettled`
 * runs after a send that ended (either way), to load the batch again.
 *
 * Every message sent here also carries the company's selected GST
 * registration at the root of its `payload`: `gstin_registration_id` and that
 * same registration's GSTIN as `company_gstin` - read as the message is built,
 * so a branch or company switch before Send is what goes; none selected (a
 * company without registrations), both keys are left out.
 */

import { useEffect, useRef, useState } from 'react'

import { toast } from '@/Library/toast'
import useTallySync from '@/Modules/PayableReceivable/useTallySync'
import { withGstRegistrationAndGstinByName } from '@/Services/Company/activeGstRegistrationId'

const SEND_MESSAGES = Object.freeze({
  done: 'Sales entries sent to Tally.',
  failed: 'Tally could not take the sales entries.',
  busy: 'Sales entries are still being sent to Tally. Please wait for it to finish.',
})

const NOTHING = Object.freeze([])

export default function useTallySendAndMark({ moduleName, companyName, buildMessage, onSent, onSettled, labels = SEND_MESSAGES }) {
  const [inFlight, setInFlight] = useState(NOTHING)
  // The invoice numbers of the running send - a ref, read by Tally's reply.
  const pendingRef = useRef(null)
  const latestRef = useRef({ onSent, onSettled })

  useEffect(() => {
    latestRef.current = { onSent, onSettled }
  })

  const finish = () => {
    pendingRef.current = null
    setInFlight(NOTHING)
    latestRef.current.onSettled?.()
  }

  // The view's message, with that company's selected GST registration (id + GSTIN) added at the payload's root.
  const buildWithRegistration = (name, ...args) => {
    const message = buildMessage(name, ...args)
    return message?.payload ? { ...message, payload: withGstRegistrationAndGstinByName(message.payload, name) } : message
  }

  const sync = useTallySync({
    moduleName,
    companyName,
    buildMessage: buildWithRegistration,
    messages: labels,
    onSuccess: () => {
      const numbers = pendingRef.current ?? []
      if (numbers.length > 0) latestRef.current.onSent?.(numbers)
      finish()
    },
    onFailure: finish,
  })

  const send = async (items) => {
    if (pendingRef.current) {
      toast.error(labels.busy ?? SEND_MESSAGES.busy)
      return false
    }
    if (items.length === 0) return false

    const numbers = items.map((item) => item.invoiceNo)
    pendingRef.current = numbers
    setInFlight(numbers)
    const started = await sync.start(items.map((item) => item.row))
    // Not started for want of a company or a session: useTallySync has said why.
    if (!started && pendingRef.current === numbers) {
      pendingRef.current = null
      setInFlight(NOTHING)
    }
    return started
  }

  return { busy: sync.syncing, inFlight, send }
}
