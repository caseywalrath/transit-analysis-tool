// Riders per hour against frequency: whether the transit routes that come often carry enough for it.
import { useId } from 'react'
import { useTooltip } from '../controls/Tooltip.tsx'

export interface Dot { key: string; name: string; every: number; perHour: number }
const [WIDTH, HEIGHT, LEFT, BOTTOM, TOP] = [296, 190, 28, 34, 8]
const TICKS = [5, 10, 15, 30, 60, 120]
/** About four steps that are easy to read. */
export function stepFor(most: number): number {
  const size = 10 ** Math.floor(Math.log10(most / 4))
  return [1, 2, 5, 10].map((one) => one * size).find((step) => most / step <= 5)!
}

/** Twice the time between trips is as far along wherever it starts, since it matters as much. */
export function RidersChart({ dots }: { dots: readonly Dot[] }) {
  const id = useId()
  const [least, most] = [Math.min(10, ...dots.map(({ every }) => every)), Math.max(60, ...dots.map(({ every }) => every))]
  const highest = Math.max(1, ...dots.map(({ perHour }) => perHour))
  const step = stepFor(highest)
  const top = Math.ceil(highest / step) * step
  const x = (every: number) => LEFT + 8 + ((Math.log(every) - Math.log(least)) / (Math.log(most) - Math.log(least))) * (WIDTH - LEFT - 16)
  const y = (perHour: number) => HEIGHT - BOTTOM - (perHour / top) * (HEIGHT - BOTTOM - TOP)
  return (
    <figure className="riders-chart" aria-labelledby={id}>
      <figcaption id={id}>Riders per hour</figcaption>
      <svg className="scatter num" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group">
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => Number((i * step).toPrecision(3))).map((value) => (
          <g key={value}>
            <line x1={LEFT} x2={WIDTH} y1={y(value)} y2={y(value)} />
            <text x={LEFT - 6} y={y(value)} dominantBaseline="central" textAnchor="end">{value}</text>
          </g>
        ))}
        {TICKS.filter((tick) => tick >= least && tick <= most).map((tick) => <text key={tick} x={x(tick)} y={HEIGHT - BOTTOM + 14} textAnchor="middle">{tick}</text>)}
        <text x={(LEFT + WIDTH) / 2} y={HEIGHT - 4} textAnchor="middle">Weekday midday frequency (min)</text>
        {dots.map((dot) => <Mark key={dot.key} text={`${dot.name}: ${dot.perHour.toFixed(1)} at ${Math.round(dot.every)} min`} x={x(dot.every)} y={y(dot.perHour)} />)}
      </svg>
    </figure>
  )
}
function Mark({ text, x, y }: { text: string; x: number; y: number }) {
  return (
    <g {...useTooltip(text)} role="img" aria-label={text}>
      <circle className="dot" cx={x} cy={y} r={5} />
      <circle className="hit" cx={x} cy={y} r={10} />
    </g>
  )
}
