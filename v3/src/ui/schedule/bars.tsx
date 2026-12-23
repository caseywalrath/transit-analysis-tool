// The pieces of a schedule's bar, shared by the control and by the charts that only show one.
import { useLayoutEffect, useRef, useState } from 'react'
import { classOf, EDGES } from '../../engines/frequency.ts'
import { DAY_END, DAY_START, tripsIn, type Band } from '../../engines/schedule.ts'
import { frequencyLabel, hourLabel, periodLabel } from './times.ts'

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 180 + 1 }, (_, index) => DAY_START + index * 180)

export const percent = (minutes: number) => (100 * (minutes - DAY_START)) / (DAY_END - DAY_START)
export const span = ({ from, to }: Pick<Band, 'from' | 'to'>) => ({ left: `${percent(from)}%`, width: `${percent(to) - percent(from)}%` })
/** The class of its frequency, which has the same color as on maps. */
export const shade = (band: Band) => (tripsIn(band) < 2 ? EDGES.length : classOf(Math.round(band.everyMin)))
// Roughly what a character of the block's text takes, plus its margins.
const fits = (text: string, width: number) => width >= text.length * 7 + 6
/** As much of "15 min" as there is room for. */
export function blockText(everyMin: number, width: number): string {
  const full = frequencyLabel(everyMin)
  const short = String(everyMin)
  return width < 22 ? '' : fits(full, width) ? full : fits(short, width) ? short : ''
}

/** The hours under a bar. */
export const Hours = () => (
  <div className="sch-hours" aria-hidden>
    {HOURS.map((time) => <span key={time} style={{ left: `${percent(time)}%` }}>{hourLabel(time)}</span>)}
  </div>
)

/** A feed's trips are rarely evenly apart. */
const rounded = (band: Band): Band => ({ ...band, everyMin: Math.round(band.everyMin) })
/** When its last trip leaves. */
export const lastOf = (band: Band) => band.from + Math.max(0, tripsIn(band) - 1) * band.everyMin

/** A schedule that cannot be changed here. It ends when the last trip leaves. */
export function Bar({ bands }: { bands: readonly Band[] }) {
  const holder = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const measure = () => setWidth(holder.current?.clientWidth ?? 0)
    measure()
    const resized = new ResizeObserver(measure)
    resized.observe(holder.current!)
    return () => resized.disconnect()
  }, [])
  return <div ref={holder}><Bars bands={bands} width={width} /></div>
}
/** The same, in a bar as wide as `width`. */
export function Bars({ bands, width }: { bands: readonly Band[]; width: number }) {
  return (
    <div className="sch-line" role="img" aria-label={bands.map((band) => periodLabel(rounded(band))).join('; ') || 'No trips'}>
      {bands.map((band, i) => {
        const to = i === bands.length - 1 ? lastOf(band) : band.to
        const wide = ((percent(to) - percent(band.from)) / 100) * width
        return <span key={band.from} className="sch-block" style={span({ from: band.from, to })} data-step={shade(band)} data-thin={wide < 8 || undefined} title={periodLabel(rounded(band))}>{blockText(rounded(band).everyMin, wide)}</span>
      })}
    </div>
  )
}
