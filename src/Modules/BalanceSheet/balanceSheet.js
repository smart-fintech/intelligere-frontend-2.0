/**
 * What the Balance Sheet & P&L screen works out from the report
 * (Services/Accounting/balanceSheetService). Amounts are only shown here,
 * never calculated again - except a group's total.
 */

import { currentFinancialYear } from '@/Modules/PayableReceivable/LedgerExport/ledgerExport'

const decimals = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** As the PDF prints it: 1,23,456.00, a negative amount in brackets, "-" for 0 and '' for none. */
export const amountText = (amount) => {
  if (amount === null || amount === undefined) return ''
  if (amount === 0) return '-'
  const text = decimals.format(Math.abs(amount))
  return amount < 0 ? `(${text})` : text
}

/**
 * A line's ledgers as a tree: the main group, the groups under it, and in each
 * the ledgers that are in it. Every node: { id, name, current, previous, groups, ledgers }.
 */
export const groupTree = (ledgers) => {
  const node = (id, name) => ({ id, name, current: 0, previous: 0, count: 0, groups: [], ledgers: [] })
  const root = node('', '')
  for (const ledger of ledgers) {
    let parent = root
    const path = [root]
    for (const name of ledger.groups ?? []) {
      let group = parent.groups.find((other) => other.name === name)
      if (!group) {
        group = node(`${parent.id}/${name}`, name)
        parent.groups.push(group)
      }
      path.push(group)
      parent = group
    }
    parent.ledgers.push(ledger)
    path.forEach((group) => {
      group.current = Math.round((group.current + ledger.current) * 100) / 100
      group.previous = Math.round((group.previous + ledger.previous) * 100) / 100
      group.count += 1
    })
  }
  return root
}

/** This financial year and the four before it. */
export const yearOptions = () => {
  const first = Number(currentFinancialYear().slice(0, 4))
  return [0, 1, 2, 3, 4].map((back) => {
    const label = `${first - back}-${first - back + 1}`
    return { value: label, label }
  })
}
