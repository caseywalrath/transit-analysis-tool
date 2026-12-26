// Miles of street with transit in each hour of the day, by class of frequency.
import { useId, type ReactNode } from 'react'
import { whole } from '../../format.ts'
import { useTooltip } from '../controls/Tooltip.tsx'
import { timeLabel } from '../schedule/times.ts'
import { stepFor } from './RidersChart.tsx'

const [WIDTH, HEIGHT, LEFT, BOTTOM, TOP] = [296, 150, 34, 20, 8]
/** Every so many hours has its time under it. */
const LABELED = 6

/** `byHour` has the miles of each class, in the order of the classes, for each hour from midnight. */
export function HoursChart({ byHour, classes }: { byHour: readonly (readonly number[])[]; classes: readonly { label: string; color: string }[] }) {
  const id = useId()
  const totals = byHour.map((miles) => miles.reduce((sum, one) => sum + one, 0))
  const start = totals.findIndex((miles) => miles > 0)
  const end = totals.findLastIndex((miles) => miles > 0) + 1
  if (start < 0) return null
  const highest = Math.max(...totals)
  const step = stepFor(highest)
  const top = Math.ceil(highest / step) * step
  const wide = (WIDTH - LEFT) / (end - start)
  const y = (miles: number) => HEIGHT - BOTTOM - (miles / top) * (HEIGHT - BOTTOM - TOP)
  return (
    <figure className="riders-chart" aria-labelledby={id}>
      <figcaption id={id}>Miles of street</figcaption>
      <svg className="scatter num" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group">
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => Number((i * step).toPrecision(3))).map((value) => (
          <g key={value}>
            <line x1={LEFT} x2={WIDTH} y1={y(value)} y2={y(value)} />
            <text x={LEFT - 6} y={y(value)} dominantBaseline="central" textAnchor="end">{whole(value)}</text>
          </g>
        ))}
        {byHour.slice(start, end).map((miles, i) => {
          const hour = start + i
          const x = LEFT + i * wide
          return (
            <g key={hour}>
              {hour % LABELED === 0 && <text x={Math.min(x + wide / 2, WIDTH - 16)} y={HEIGHT - 4} textAnchor="middle">{timeLabel(hour * 60).replace(':00', '')}</text>}
              <Column text={`${timeLabel(hour * 60)}: ${whole(totals[hour]!)} mi. ${miles.flatMap((one, at) => (Math.round(one) > 0 ? [`${classes[at]!.label} ${whole(one)}`] : [])).join(', ')}`} x={x} wide={wide}>
                {miles.map((one, at) => {
                  const below = miles.slice(0, at).reduce((sum, other) => sum + other, 0)
                  const [from, to] = [y(below), y(below + one)]
                  // A thin gap keeps classes with similar colors apart.
                  return from - to > 0.5 && <rect key={at} x={x + 1} width={Math.max(1, wide - 2)} y={to} height={Math.max(0.5, from - to - (from - to > 2 ? 1 : 0))} fill={classes[at]!.color} />
                })}
              </Column>
            </g>
          )
        })}
      </svg>
    </figure>
  )
}
function Column({ text, x, wide, children }: { text: string; x: number; wide: number; children: ReactNode }) {
  return (
    <g {...useTooltip(text)} role="img" aria-label={text}>
      {children}
      <rect className="hit" x={x} width={wide} y={TOP} height={HEIGHT - BOTTOM - TOP} />
    </g>
  )
}
