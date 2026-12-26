// The same figures of two networks, side by side.
import type { ReactNode } from 'react'
import { percentChange } from '../../engines/routePairs.ts'
import { percent, short } from '../../format.ts'
import { FigureName } from '../FigureName.tsx'
import { Num } from '../Num.tsx'

export interface ComparedRow {
  label: string
  before: number | null
  after: number | null
  /** Usually a count. */
  text?: (value: number) => string
}
/** With its sign. None where it reads as nothing. */
export const signed = (change: number, text: (value: number) => string): string => (text(Math.abs(change)) === text(0) ? text(0) : `${change < 0 ? '−' : '+'}${text(Math.abs(change))}`)
export function ComparedTable({ of = '', inPercent = false, first = 'Existing', beside = 'Proposed', rows, children }: { /** What the columns are called. */ first?: string; beside?: string; /** What they are figures of. */ of?: string; /** Shows the change in percent, and not only on hover. */ inPercent?: boolean; rows: readonly ComparedRow[]; children?: ReactNode }) {
  return (
    <table className="figures compared">
      <thead><tr><td>{of}</td><th scope="col">{first}</th><th scope="col">{beside}</th><th scope="col">Change</th></tr></thead>
      <tbody>
        {rows.map(({ label, before, after, text = short }) => {
          const share = percentChange(before, after)
          const [change, inShare] = [before === null || after === null ? undefined : signed(after - before, text), share === null ? undefined : signed(share, percent)]
          return (
            <tr key={label}>
              <th scope="row"><FigureName label={label} /></th>
              <td className="num">{before === null ? '' : text(before)}</td>
              <td className="num">{after === null ? '' : text(after)}</td>
              <td>{change === undefined ? '' : inPercent ? <Num margin={change}>{inShare ?? ''}</Num> : <Num margin={inShare}>{change}</Num>}</td>
            </tr>
          )
        })}
        {children}
      </tbody>
    </table>
  )
}
