import type { ReactNode } from 'react'
import { view } from '../../view.ts'
import { useIsPrinted } from '../Legend.tsx'

/** Rows that a list in a panel has at most, so that thousands of pairs do not hold up the panel. */
const MOST = 500
/** What a list shows: all of it on the screen, where it scrolls, and only the first `few` on paper. */
export function useRows<T>(rows: readonly T[], few: number): readonly T[] {
  return rows.slice(0, useIsPrinted() ? few : MOST)
}

interface LongListProps {
  /** Its table. */
  children: ReactNode
  /** How many rows there are, and how many fit on paper. */
  count: number
  few: number
  /** What the link says on paper, before how many more there are. */
  of: string
  /** Which of the result's tables has them. */
  part?: number
  /** Whether the table has more about each of them. */
  hasMore?: boolean
}
/** A table of a panel that can be longer than the panel. Its headings stay while it scrolls. */
export function LongList({ children, count, few, of, part = 0, hasMore }: LongListProps) {
  const [isPrinted, isLong] = [useIsPrinted(), count > few]
  const link = (label: string) => <button type="button" className="link" data-more={isLong ? count - few : undefined} onClick={() => view.set({ tableOpen: true, resultPart: part })}>{label}</button>
  return (
    <>
      <div className="long-list" data-long={(isLong && !isPrinted) || undefined}>{children}</div>
      {(isLong || hasMore) && link(isPrinted ? of : 'Open Table')}
    </>
  )
}
