import { Fragment, useState } from 'react'
import { ChevronRight } from 'lucide-react'

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table'
import { cn } from '@/Library/utils'
import { amountText, groupTree } from '@/Modules/BalanceSheet/balanceSheet'

/**
 * The Balance Sheet or the P&L, line by line as the PDF. A line that has
 * ledgers opens out as in Tally: its main groups, the groups under them, then
 * the ledgers (parties).
 *
 *   statement   data.balance_sheet or data.profit_loss
 */

const ROW_STYLES = {
  head: 'font-semibold text-brand',
  sum: 'font-semibold',
  total: 'bg-brand-soft font-semibold text-brand hover:bg-brand-soft dark:bg-brand/15',
}

const AMOUNT = 'text-right whitespace-nowrap tabular-nums'

function Amounts({ row }) {
  return (
    <>
      <TableCell className={cn('py-2', AMOUNT)}>{amountText(row.current)}</TableCell>
      <TableCell className={cn('py-2', AMOUNT)}>{amountText(row.previous)}</TableCell>
    </>
  )
}

const DETAIL_ROW = 'text-xs text-muted-foreground'
const indent = (depth) => ({ paddingLeft: `${0.75 + depth * 1.375}rem` })

// Thousands of parties in one group are drawn a part at a time.
const LEDGERS_AT_ONCE = 200

/** What is in a group (or a line): the groups under it, then its own ledgers. */
function GroupRows({ group, depth }) {
  const [shown, setShown] = useState(LEDGERS_AT_ONCE)
  const more = group.ledgers.length - shown
  // A group with nothing beside it opens by itself.
  const isOnly = group.groups.length === 1 && group.ledgers.length === 0

  return (
    <>
      {group.groups.map((child) => (
        <GroupRow key={child.id} group={child} depth={depth} startOpen={isOnly} />
      ))}
      {group.ledgers.slice(0, shown).map((ledger) => (
        <TableRow key={ledger.name} className={cn('bg-muted/30', DETAIL_ROW)}>
          <TableCell wrap className="py-1.5" style={indent(depth + 1)}>
            {ledger.name}
          </TableCell>
          <TableCell className="py-1.5" />
          <TableCell className={cn('py-1.5', AMOUNT)}>{amountText(ledger.current)}</TableCell>
          <TableCell className={cn('py-1.5', AMOUNT)}>{amountText(ledger.previous)}</TableCell>
        </TableRow>
      ))}
      {more > 0 ? (
        <TableRow className={DETAIL_ROW}>
          <TableCell colSpan={4} className="py-1.5" style={indent(depth + 1)}>
            <button
              type="button"
              onClick={() => setShown((count) => count + LEDGERS_AT_ONCE)}
              className="cursor-pointer rounded-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              Show {Math.min(more, LEDGERS_AT_ONCE)} more ({more} left)
            </button>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  )
}

function GroupRow({ group, depth, startOpen }) {
  const [isOpen, setIsOpen] = useState(startOpen)
  return (
    <>
      <TableRow className="bg-muted/50 text-xs font-semibold text-foreground">
        <TableCell wrap className="py-1.5" style={indent(depth)}>
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={() => setIsOpen((previous) => !previous)}
            className="flex w-full cursor-pointer items-start gap-1.5 rounded-sm text-left outline-none hover:text-brand focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <ChevronRight className={cn('size-4 shrink-0 transition-transform', isOpen && 'rotate-90')} />
            <span>
              {group.name} <span className="font-normal text-muted-foreground">({group.count})</span>
            </span>
          </button>
        </TableCell>
        <TableCell className="py-1.5" />
        <TableCell className={cn('py-1.5', AMOUNT)}>{amountText(group.current)}</TableCell>
        <TableCell className={cn('py-1.5', AMOUNT)}>{amountText(group.previous)}</TableCell>
      </TableRow>
      {isOpen ? <GroupRows group={group} depth={depth + 1} /> : null}
    </>
  )
}

export default function StatementTable({ statement }) {
  const [open, setOpen] = useState({})
  const notes = new Map(statement.notes.map((note) => [note.line, note]))

  return (
    <section aria-label={statement.title}>
      <p className="mb-2 text-sm text-muted-foreground">{statement.period}. Click a line to see its groups and ledgers.</p>
      <Table containerClassName="rounded-md border border-border">
        <TableHeader className="bg-muted">
          <TableRow className="hover:bg-transparent">
            <TableHead>Particulars</TableHead>
            <TableHead width={70} className="text-center">
              Note
            </TableHead>
            <TableHead width={170} className="text-right">
              {statement.current_label} (₹)
            </TableHead>
            <TableHead width={170} className="text-right">
              {statement.previous_label} (₹)
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {statement.rows.map((row, index) => {
            const note = row.line ? notes.get(row.line) : null
            const isOpen = Boolean(note && open[row.line])
            return (
              <Fragment key={index}>
                <TableRow className={ROW_STYLES[row.type]}>
                  <TableCell wrap className="py-2">
                    {note ? (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpen((previous) => ({ ...previous, [row.line]: !previous[row.line] }))}
                        className="flex w-full cursor-pointer items-start gap-1.5 rounded-sm text-left outline-none hover:text-brand focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      >
                        <ChevronRight className={cn('mt-0.5 size-4 shrink-0 transition-transform', isOpen && 'rotate-90')} />
                        {row.text}
                      </button>
                    ) : (
                      <span className={cn('block', row.type === 'line' && 'pl-5.5')}>{row.text}</span>
                    )}
                  </TableCell>
                  <TableCell className="py-2 text-center">{row.note}</TableCell>
                  <Amounts row={row} />
                </TableRow>

                {isOpen ? <GroupRows group={groupTree(note.ledgers)} depth={1} /> : null}
              </Fragment>
            )
          })}
        </TableBody>
      </Table>
    </section>
  )
}
