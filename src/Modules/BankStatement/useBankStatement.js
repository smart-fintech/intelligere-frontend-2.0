/**
 * THE BANK STATEMENT SCREEN'S STATE AND ITS STEPS, for one company:
 *
 *   1. choose     the bank account, the file type and the file
 *   2. submit     the file goes up, becomes the statement's entries, and the
 *                 first page of them is read (Services/Accounting/bankStatementService)
 *   3. map        each entry gets its ledger - by hand, from a keyword mapping,
 *                 or the "remaining entries" ledger - and optionally an Agst Ref
 *   4. send       Tally: the WebSocket message; on success the rows are marked
 *                 verified, and after every reply - success or error - the page
 *                 is read again from the database, which says what is left to
 *                 send. Any other ERP: verified alone. A sent (or deleted) entry
 *                 leaves the page; an empty page reads the next one, and the
 *                 last one ends on the summary.
 *
 * Every rule about an entry is in bankStatementModel; this file holds state
 * and makes the calls.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSelector } from 'react-redux'

import { ENV } from '@/Config/env'
import { getEmail } from '@/Library/secureStorage'
import { toast } from '@/Library/toast'
import { saveFileFromUrl } from '@/Utils/fileDownload'
import {
  FILE_TYPE,
  VOUCHER,
  allocateRef,
  applyMappings,
  availableInvoices,
  effectiveLedger,
  invoicesOf,
  missingCsvColumns,
  needsRemainderType,
  parseCsv,
  toTallyRow,
  toVerifyRow,
  visibleEntries,
  withAmount,
  withLedger,
  withRemainderType,
} from '@/Modules/BankStatement/bankStatementModel'
import useTallyExchange from '@/Modules/GstCompare/useTallyExchange'
import {
  BANK_STATEMENT_SOCKET_MODULE,
  OUTSTANDING_SOURCE,
  buildBankStatementSocketMessage,
  deleteLedgerMapping,
  getLedgerMappings,
  getOutstandingInvoices,
  getStatementPage,
  getTabulaCsvUrl,
  getVoucherSummary,
  saveLedgerMapping,
  statementGstOf,
  uploadStatementAI,
  uploadStatementFile,
  verifyStatementRows,
} from '@/Services/Accounting/bankStatementService'
import { selectGstRegistrationIdForCompany } from '@/Store/Slices/companySlice'

const text = (value) => (value === null || value === undefined ? '' : String(value).trim())

/** A copy of `map` without `key`. */
const without = (map, key) => Object.fromEntries(Object.entries(map).filter(([entry]) => entry !== String(key)))

/** The origin of the Tabula reader - only its messages are listened to. */
const tabulaOrigin = (() => {
  try {
    return ENV.TABULA_URL ? new URL(ENV.TABULA_URL).origin : ''
  } catch {
    return ''
  }
})()

export default function useBankStatement({ company, companyId, banks, isTally, isIntelligere }) {
  const companyName = text(company?.comp_name)

  /* ---- 1. choosing ---- */
  const [chosenBankId, setBankId] = useState('')
  // A company with one account has nothing to choose.
  const bankId = chosenBankId || (banks.length === 1 ? String(banks[0].id) : '')
  const bank = banks.find((entry) => String(entry.id) === bankId) ?? null
  const bankLedger = text(bank?.bank_ledger_name)

  const bankLedgers = useMemo(
    () => new Set(banks.map((entry) => text(entry.bank_ledger_name).toLowerCase()).filter(Boolean)),
    [banks],
  )

  const [fileType, setFileTypeState] = useState(FILE_TYPE.CSV)
  const [file, setFileState] = useState(null)
  const [csv, setCsv] = useState(null)
  const [pdfUrl, setPdfUrl] = useState('')
  const [password, setPassword] = useState('')
  // AI PDF only: read with the advance model. Off unless ticked.
  const [useAdvanceModel, setUseAdvanceModel] = useState(false)
  const [uploading, setUploading] = useState(false)
  // PDF only: the server could not make entries of the PDF just submitted (its
  // 500 reply, "... try Download csv"). Tabula's CSV of it is kept on the
  // upload before it is read, so PDF To CSV can still fetch it. A 400 - the
  // request refused before the PDF was read - is not this: no CSV of it exists.
  const [pdfReadFailed, setPdfReadFailed] = useState(false)

  // A PDF is previewed from an object URL, which must be let go of.
  const objectUrl = useRef('')
  const showPdf = (url, owned) => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    objectUrl.current = owned ? url : ''
    setPdfUrl(url)
  }
  useEffect(() => () => objectUrl.current && URL.revokeObjectURL(objectUrl.current), [])

  const setFile = (next) => {
    setFileState(next)
    setPdfReadFailed(false)
    setCsv(null)
    showPdf('', false)
    if (!next) return
    if (fileType === FILE_TYPE.CSV) {
      next
        .text()
        .then((source) => {
          const parsed = parseCsv(source)
          setCsv(parsed)
          const missing = missingCsvColumns(parsed.fields)
          if (missing.length) toast.warning(`The file header is not valid - it needs ${missing.join(', ')}.`)
        })
        .catch(() => toast.error('The file could not be read.'))
    } else showPdf(URL.createObjectURL(next), true)
  }

  const setFileType = (next) => {
    setFileTypeState(next)
    setFileState(null)
    setPdfReadFailed(false)
    setCsv(null)
    showPdf('', false)
  }

  // The Tabula reader hands back the PDF it read: { message: "getPdfData", PDFbase64, PDFbinary, original_filename }.
  useEffect(() => {
    if (fileType !== FILE_TYPE.PDF) return undefined
    const receive = (event) => {
      if (!tabulaOrigin || event.origin !== tabulaOrigin) return
      const { message, PDFbase64, PDFbinary, original_filename: name } = event.data ?? {}
      if (message !== 'getPdfData' || !PDFbase64) return
      setFileState(new File([PDFbinary], name || 'statement.pdf', { type: 'application/pdf' }))
      setPdfReadFailed(false)
      showPdf(PDFbase64, false)
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [fileType])

  /* ---- 2. the entries ---- */
  const [entryId, setEntryId] = useState(null)
  const [total, setTotal] = useState(0)
  const [nextIndex, setNextIndex] = useState(0)
  // Where the page on screen starts - read again after a Tally reply.
  const [pageStart, setPageStart] = useState(0)
  const [entries, setEntries] = useState([])
  const [loadingPage, setLoadingPage] = useState(false)
  const [mappings, setMappings] = useState({})
  const started = entryId !== null

  const [summary, setSummary] = useState(null)
  const [loadingSummary, setLoadingSummary] = useState(false)

  const loadSummary = async (id) => {
    setLoadingSummary(true)
    try {
      setSummary(await getVoucherSummary(id))
    } catch (error) {
      toast.error(error.message)
    } finally {
      setLoadingSummary(false)
    }
  }

  /** Reads the page from `lastIndex`; `withMappings` the keywords to apply to it. */
  const loadPage = async (lastIndex, withMappings = mappings) => {
    setLoadingPage(true)
    try {
      const page = await getStatementPage({ companyId, lastIndex })
      setEntryId(page.entryId)
      setTotal(page.count)
      setPageStart(lastIndex)
      setNextIndex(lastIndex + page.rows.length)
      // Every row of the page is shown, as the reply has it - rows already
      // marked is_verified are not dropped (that left an Intelligere statement
      // whose rows were all verified with nothing on screen).
      setEntries(applyMappings(page.rows, withMappings, bankLedgers))
      if (page.rows.length === 0) await loadSummary(page.entryId)
    } catch (error) {
      toast.error(error.message)
    } finally {
      setLoadingPage(false)
    }
  }

  const submit = async () => {
    if (!bank) return toast.error('Please select a bank first.')
    if (!file) return toast.error('Please choose the statement file first.')

    setUploading(true)
    setPdfReadFailed(false)
    try {
      if (fileType === FILE_TYPE.AI_PDF) {
        await uploadStatementAI({ companyId, bankDetailId: bank.id, file, password, useAdvanceModel })
      } else {
        try {
          await uploadStatementFile({ companyId, bankDetailId: bank.id, file })
        } catch (error) {
          if (fileType === FILE_TYPE.PDF && error?.status === 500) setPdfReadFailed(true)
          throw error
        }
      }
      // POST bankstmnt-entry/ is disabled for every ERP - the page is read straight after the upload.
      // await createStatementEntry(companyId)
      // The keywords are a help, not a step: without them the entries still load.
      const keywords = await getLedgerMappings({ companyId, accountNo: bank.account_no }).catch(() => ({}))
      setMappings(keywords)
      await loadPage(0, keywords)
    } catch (error) {
      toast.error(error.message)
    } finally {
      setUploading(false)
    }
  }

  /* ---- PDF To CSV: the CSV Tabula made of the PDF just submitted ---- */
  const [downloadingCsv, setDownloadingCsv] = useState(false)
  const csvBusy = useRef(false)

  const downloadTabulaCsv = async () => {
    if (csvBusy.current) return
    csvBusy.current = true
    setDownloadingCsv(true)
    try {
      const url = await getTabulaCsvUrl(companyId)
      if (!url) throw new Error('The CSV file is not ready yet - no file link came back.')
      const name = `${(bankLedger || 'Bank').replace(/[\\/:*?"<>|]+/g, '_')}_Statement.csv`
      await saveFileFromUrl(url, name)
      toast.success('The CSV file is downloading.')
    } catch (error) {
      toast.error(error.message || 'The CSV file could not be downloaded.')
    } finally {
      csvBusy.current = false
      setDownloadingCsv(false)
    }
  }

  /** After entries leave the page: an empty page moves on - the next one, or the summary. */
  const moveOnIfDone = (remaining) => {
    if (remaining.length > 0) return
    if (nextIndex < total) loadPage(nextIndex)
    else loadSummary(entryId)
  }

  // The newest list, for a removal that comes after an await (a send) - the
  // list it started from may have been edited since.
  const entriesNow = useRef(entries)
  useEffect(() => {
    entriesNow.current = entries
  })

  const removeEntries = (srNos) => {
    const gone = new Set(srNos)
    const keep = (list) => list.filter((entry) => !gone.has(entry.sr_no))
    setEntries(keep)
    moveOnIfDone(keep(entriesNow.current))
  }

  const updateEntry = (srNo, change) => setEntries((current) => current.map((entry) => (entry.sr_no === srNo ? change(entry) : entry)))

  /* ---- 3. mapping ---- */
  const [remainingLedger, setRemainingLedger] = useState('')
  const [types, setTypes] = useState({ [VOUCHER.PAYMENT]: true, [VOUCHER.RECEIPT]: true, [VOUCHER.CONTRA]: true })
  const [unmappedOnly, setUnmappedOnly] = useState(false)

  const setLedger = (srNo, ledgerName) => {
    updateEntry(srNo, (entry) => ({ ...withLedger(entry, ledgerName, bankLedgers), manual: true }))
    // Invoices belong to a ledger - another ledger starts its Agst Ref again.
    clearRef(srNo)
  }
  const setAmount = (srNo, value) => {
    updateEntry(srNo, (entry) => withAmount(entry, value))
    clearRef(srNo)
  }
  const setNarration = (srNo, value) => updateEntry(srNo, (entry) => ({ ...entry, AccountantNarration: value }))

  const [savingKeyword, setSavingKeyword] = useState(false)
  const adoptMappings = (next) => {
    setMappings(next)
    setEntries((current) => applyMappings(current, next, bankLedgers))
  }

  const addKeyword = async (keyword, ledger) => {
    if (!text(keyword) || !text(ledger)) return toast.error('Enter a keyword and choose its ledger.')
    setSavingKeyword(true)
    try {
      adoptMappings(await saveLedgerMapping({ companyId, bankName: bankLedger, accountNo: bank?.account_no, keyword: text(keyword), ledger }))
      return true
    } catch (error) {
      toast.error(error.message)
      return false
    } finally {
      setSavingKeyword(false)
    }
  }

  const removeKeyword = async (keyword) => {
    try {
      adoptMappings(await deleteLedgerMapping({ companyId, bankName: bankLedger, accountNo: bank?.account_no, keyword }))
    } catch (error) {
      toast.error(error.message)
    }
  }

  /* ---- Agst Ref ---- */
  const [agstOn, setAgstOnState] = useState(false)
  const [chosenInvoices, setChosenInvoices] = useState({})
  const [refs, setRefs] = useState({})
  // The invoices are the selected GST registration's (and the company-level ones): read with it,
  // asked once Agst Ref is first turned on, and again when the registration changes. An answer
  // for an earlier registration is never shown, and picks made from its invoices go with it.
  const registrationId = useSelector((state) => selectGstRegistrationIdForCompany(state, companyId)) ?? null
  const outstandingKey = String(registrationId ?? '')
  const [held, setHeld] = useState({ forKey: null, lists: null })
  const asked = useRef(null)
  const [picksFor, setPicksFor] = useState(outstandingKey)
  if (picksFor !== outstandingKey) {
    setPicksFor(outstandingKey)
    setChosenInvoices({})
    setRefs({})
  }

  useEffect(() => {
    if (!agstOn || asked.current === outstandingKey) return
    const key = outstandingKey
    asked.current = key
    Promise.all([
      getOutstandingInvoices({ companyName, source: OUTSTANDING_SOURCE.PAYABLE, registrationId }),
      getOutstandingInvoices({ companyName, source: OUTSTANDING_SOURCE.RECEIVABLE, registrationId }),
    ])
      .then(([payable, receivable]) => {
        if (asked.current === key) setHeld({ forKey: key, lists: { payable, receivable } })
      })
      .catch((error) => {
        if (asked.current !== key) return
        asked.current = null // the next Agst Ref asks again
        toast.error(error.message)
        setAgstOnState(false)
      })
  }, [agstOn, outstandingKey, companyName, registrationId])

  const outstanding = held.forKey === outstandingKey ? held.lists : null
  const loadingOutstanding = agstOn && !outstanding

  const setAgstOn = (on) => setAgstOnState(on)

  function clearRef(srNo) {
    setRefs((current) => without(current, srNo))
    setChosenInvoices((current) => without(current, srNo))
  }

  const hasInvoices = (entry) => Boolean(outstanding) && invoicesOf(entry, outstanding).length > 0
  const invoicesFor = (entry) => (outstanding ? availableInvoices(entry, outstanding, refs, entries) : [])

  const chooseInvoices = (srNo, invoiceNos) => {
    setChosenInvoices((current) => ({ ...current, [srNo]: invoiceNos }))
    setRefs((current) => without(current, srNo))
  }

  const applyRef = (entry) => {
    const ref = allocateRef(entry, invoicesFor(entry), chosenInvoices[entry.sr_no] ?? [])
    if (Object.keys(ref.lines).length === 0) return toast.error('Choose the invoices to set this entry against.')
    setRefs((current) => ({ ...current, [entry.sr_no]: ref }))
  }

  const setRemainderType = (srNo, type) =>
    setRefs((current) => (current[srNo] ? { ...current, [srNo]: withRemainderType(current[srNo], type) } : current))

  /* ---- what is on screen ---- */
  const filtered = visibleEntries(entries, { types, unmappedOnly, agstFirst: false, hasInvoices })
  const visible = agstOn ? visibleEntries(filtered, { types: {}, unmappedOnly: false, agstFirst: true, hasInvoices }) : filtered
  const agstCount = agstOn ? filtered.filter(hasInvoices).length : 0
  const canSendAll = visible.length > 0 && visible.every((entry) => effectiveLedger(entry, remainingLedger))

  /* ---- 4. sending ---- */
  const [sendingIds, setSendingIds] = useState([])
  const pending = useRef(null)
  // One send at a time, from the click until its rows are settled (for Tally:
  // until the page has been read again) - a second click is ignored.
  const inFlight = useRef(false)
  const finishSending = () => {
    inFlight.current = false
    setSendingIds([])
  }

  // `withRefs`: each row also carries its Agst Ref (the same lines the Tally message sends).
  const verifyRows = (list, withRefs = false) =>
    verifyStatementRows({
      companyId,
      companyName,
      entryId,
      rows: list.map((entry) => toVerifyRow(entry, remainingLedger, withRefs ? refs[entry.sr_no] : undefined)),
    })

  // Intelligere: PUT bankstmnt-entry/ with each entry's Agst Ref, and the rows leave the page.
  const verify = async (list) => {
    if (isIntelligere) await verifyRows(list, true)
    removeEntries(list.map((entry) => entry.sr_no))
  }

  /**
   * After a Tally reply: the page on screen read again from the database
   * (POST interval-voucher/, from where it starts), which decides what is left.
   * A row the database has verified leaves the page; a row still unverified
   * stays, as it is here - with the ledger, narration and Agst Ref chosen for
   * it - ready to send again. A row deleted here stays deleted, and `alsoDrop`
   * (rows Tally has that could not be marked) leaves whatever the database says.
   */
  const refreshPage = async (alsoDrop = []) => {
    const page = await getStatementPage({ companyId, lastIndex: pageStart })
    const dropped = new Set(alsoDrop)
    const onScreen = new Map(entriesNow.current.map((entry) => [entry.sr_no, entry]))
    const left = page.rows
      .filter((row) => !row.is_verified && !dropped.has(row.sr_no) && onScreen.has(row.sr_no))
      .map((row) => onScreen.get(row.sr_no))
    setEntryId(page.entryId)
    setTotal(page.count)
    setEntries(left)
    moveOnIfDone(left)
  }

  const tally = useTallyExchange({
    module: BANK_STATEMENT_SOCKET_MODULE,
    onReply: async (reply) => {
      const list = pending.current ?? []
      pending.current = null
      const sentIds = list.map((entry) => entry.sr_no)
      const ok = String(reply.status ?? '').toLowerCase() === 'success'
      // Rows Tally has that the database could not be told about - kept off the page.
      let unmarked = []

      if (ok) {
        // Success: every row of the batch is in Tally - PUT bankstmnt-entry/ marks them verified.
        try {
          await verifyRows(list)
          toast.success(text(reply.msg) || `${list.length} entr${list.length === 1 ? 'y' : 'ies'} sent to Tally.`)
        } catch (error) {
          unmarked = sentIds
          toast.error(`Tally has the entries, but they could not be marked sent here: ${error.message}`)
        }
      } else {
        // An error reply says how many failed, not which - so nothing is marked
        // verified, and the database decides below what is still to send.
        toast.error(text(reply.msg) || 'Tally could not create the entries.')
      }

      try {
        await refreshPage(unmarked)
      } catch (error) {
        toast.error(`The entries could not be refreshed: ${error.message}`)
        // As before the refresh existed: a confirmed batch leaves the page.
        if (ok) removeEntries(sentIds)
      } finally {
        finishSending()
      }
    },
  })

  const send = async (list) => {
    if (list.length === 0) return
    if (list.some((entry) => !effectiveLedger(entry, remainingLedger))) {
      return toast.error('Please select a ledger first.')
    }
    if (list.some((entry) => needsRemainderType(refs[entry.sr_no]))) {
      return toast.error('Choose how the remaining amount of an Agst Ref entry is booked.')
    }

    // Neither ERP yet (the profile still loading): nothing is sent or verified.
    if (!isTally && !isIntelligere) return toast.error('Your ERP is not known yet - please try again in a moment.')

    if (inFlight.current) return
    inFlight.current = true
    setSendingIds(list.map((entry) => entry.sr_no))

    if (isIntelligere) {
      try {
        await verify(list)
        toast.success(`${list.length} entr${list.length === 1 ? 'y' : 'ies'} verified.`)
      } catch (error) {
        toast.error(error.message)
      } finally {
        finishSending()
      }
      return
    }

    const email = getEmail() || ''
    const rows = list.map((entry) =>
      toTallyRow(entry, { companyName, bankLedger, email, remainingLedger, ref: refs[entry.sr_no] }),
    )
    pending.current = list
    const { comp_gstin: compGstin } = statementGstOf(companyName)
    const started = await tally.start(buildBankStatementSocketMessage({ companyName, bank: bankLedger, rows, entryId, compGstin }))
    if (!started) {
      pending.current = null
      finishSending()
    }
  }

  // A lost connection or no answer ends the exchange with no reply - and so
  // with the rows still pending (a reply takes them at once).
  useEffect(() => {
    if (tally.busy || pending.current === null) return
    pending.current = null
    finishSending()
  }, [tally.busy])

  const deleteEntry = (srNo) => {
    clearRef(srNo)
    removeEntries([srNo])
  }

  /** The next page now - what is left unsent of this one is dropped. */
  const nextBatch = () => {
    if (!inFlight.current) loadPage(nextIndex)
  }

  return {
    // choosing
    bank,
    bankId,
    setBankId,
    fileType,
    setFileType,
    file,
    setFile,
    csv,
    pdfUrl,
    password,
    setPassword,
    useAdvanceModel,
    setUseAdvanceModel,
    uploading,
    submit,
    downloadTabulaCsv,
    downloadingCsv,
    pdfReadFailed,
    // the statement
    started,
    entryId,
    total,
    remainingCount: Math.max(total - nextIndex, 0),
    hasNextBatch: nextIndex < total,
    loadingPage,
    nextBatch,
    entries,
    visible,
    // mapping
    mappings,
    addKeyword,
    removeKeyword,
    savingKeyword,
    remainingLedger,
    setRemainingLedger,
    types,
    setTypes,
    unmappedOnly,
    setUnmappedOnly,
    setLedger,
    setAmount,
    setNarration,
    deleteEntry,
    // Agst Ref
    agstOn,
    setAgstOn,
    loadingOutstanding,
    agstCount,
    hasInvoices,
    invoicesFor,
    chosenInvoices,
    chooseInvoices,
    refs,
    applyRef,
    setRemainderType,
    // sending
    send,
    sendingIds,
    sending: sendingIds.length > 0,
    canSendAll,
    // the end
    summary,
    loadingSummary,
  }
}
