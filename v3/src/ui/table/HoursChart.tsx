// The table of transit routes as bars on one clock.
import { useLayoutEffect, useRef, useState } from 'react'
import type { Band } from '../../engines/schedule.ts'
import type { TransitRoute } from '../../project/types.ts'
import { Badge } from '../list/Mark.tsx'
import { Bars, Hours, lastOf } from '../schedule/bars.tsx'
import { timeLabel } from '../schedule/times.ts'
import { toCSV, type Column } from './tableModel.ts'

export interface HoursRow { id: string; route: Pick<TransitRoute, 'number' | 'name' | 'color'>; bands: readonly Band[] }
interface HoursChartProps { label: string; rows: HoursRow[]; selected: readonly string[]; onSelect: (ids: string[]) => void }

export function HoursChart({ label, rows, selected, onSelect }: HoursChartProps) {
  const scale = useRef<HTMLDivElement>(null)
  // Once for all of them: a feed can have hundreds.
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const resized = new ResizeObserver(() => setWidth(scale.current?.clientWidth ?? 0))
    resized.observe(scale.current!)
    return () => resized.disconnect()
  }, [])
  const chosen = new Set(selected)
  return (
    <div className="hours" role="group" aria-label={label}>
      <div className="hours-row hours-head"><span /><div ref={scale}><Hours /></div></div>
      {rows.map(({ id, route, bands }) => (
        <button
          key={id} type="button" className="hours-row" aria-pressed={chosen.has(id)}
          onClick={(event) => onSelect(!event.ctrlKey && !event.metaKey && !event.shiftKey ? [id] : chosen.has(id) ? selected.filter((one) => one !== id) : [...selected, id])}
        >
          <span className="hours-name"><Badge route={route} /><span className="row-name">{route.name || route.number}</span></span>
          <Bars bands={bands} width={width} />
        </button>
      ))}
    </div>
  )
}

type Period = Omit<HoursRow, 'bands'> & { band: Band; to: number }
const COLUMNS: Column<Period>[] = [
  { id: 'number', label: 'Number', value: ({ route }) => route.number },
  { id: 'name', label: 'Name', value: ({ route }) => route.name },
  { id: 'from', label: 'From', value: ({ band }) => timeLabel(band.from) },
  { id: 'to', label: 'To', value: ({ to }) => timeLabel(to) },
  { id: 'every', label: 'Every (min)', value: ({ band }) => band.everyMin },
]
/** What the bars show: a line for each period. */
export const hoursCSV = (rows: readonly HoursRow[]): string =>
  toCSV(COLUMNS, rows.flatMap(({ bands, ...row }) => bands.map((band, i): Period => ({ ...row, band, to: i === bands.length - 1 ? lastOf(band) : band.to }))))
