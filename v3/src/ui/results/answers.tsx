// What each analysis found.
import type { KeyboardEvent, ReactNode } from 'react'
import { classesOn } from '../../legend.ts'
import type { Counts, Figure } from '../../engines/people.ts'
import { FIGURES, type Amount, type FigureKind } from '../../engines/profile.ts'
import { amount, percent, squareMiles, whole } from '../../format.ts'
import type { AreaProfile, AreaProfileResult, Coverage, CoverageResult, Reach, ReachResult } from '../../project/types.ts'
import { store } from '../../session.ts'
import { Strip } from '../controls/RampField.tsx'
import { nextIndex } from '../controls/roving.ts'
import { Section } from '../controls/Section.tsx'
import { useTooltip } from '../controls/Tooltip.tsx'
import { Swatch, usePaper } from '../Legend.tsx'
import { marginText, Num } from '../Num.tsx'

const count = (figure: Figure) => (figure.value === null ? '' : <Num margin={marginText(figure.margin)}>{whole(figure.value)}</Num>)

const COUNTED = [{ key: 'residents', label: 'Residents' }, { key: 'jobs', label: 'Jobs' }] as const
/** The figures of a coverage result, for each of its bands. */
function bandsOf({ near, nearFrequent, whole: all }: Coverage) {
  const less = (from: Figure, taken: Figure): Figure => (from.value === null || taken.value === null ? from : { value: Math.max(0, from.value - taken.value), years: from.years, areas: from.areas })
  const each = (from: Counts, taken: Counts): Counts => ({ residents: less(from.residents, taken.residents), jobs: less(from.jobs, taken.jobs) })
  return { frequent: nearFrequent, other: each(near, nearFrequent), not: all && each(all, near) }
}

export function CoverageAnswer({ result, output }: { result: CoverageResult; output: Coverage }) {
  const classes = classesOn(result, usePaper())
  const bands = bandsOf(output)
  const rows: { key: keyof typeof bands; label: string; color?: string }[] = [
    { key: 'frequent', label: classes[0]!.label, color: classes[0]!.color },
    { key: 'other', label: classes[1]!.label, color: classes[1]!.color },
    { key: 'not', label: 'Not near' },
  ]
  const shown = COUNTED.filter(({ key }) => output.near[key].value !== null)
  return (
    <div className="c-section">
      {shown.map(({ key, label }) => {
        const all = output.whole?.[key].value
        const share = (figure: Figure | undefined) => (all && figure?.value ? figure.value / all * 100 : 0)
        return (
          <div key={key} className="headline">
            <span>{label}</span>
            <strong className="num">{all ? percent(share(output.near[key])) : whole(output.near[key].value!)}</strong>
            {!!all && (
              <span className="bar" aria-hidden>
                {rows.map((row) => row.color && <span key={row.key} style={{ width: `${share(bands[row.key]?.[key])}%`, background: row.color }} />)}
              </span>
            )}
          </div>
        )
      })}
      <table className="figures">
        <thead><tr><td /><th scope="col">Residents</th><th scope="col">Jobs</th></tr></thead>
        <tbody>
          {rows.map(({ key, label, color }) => bands[key] && (
            <tr key={key}>
              <th scope="row"><span><Swatch color={color} />{label}</span></th>
              <td>{count(bands[key].residents)}</td>
              <td>{count(bands[key].jobs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ReachAnswer({ result, output }: { result: ReachResult; output: Reach }) {
  const classes = classesOn(result, usePaper())
  return (
    <div className="c-section">
      <table className="figures">
        <thead><tr><td /><th scope="col">Residents</th><th scope="col">Jobs</th><th scope="col">Area</th></tr></thead>
        <tbody>
          {output.times.map(({ minutes, residents, jobs, sqMi }, i) => (
            <tr key={minutes}>
              <th scope="row"><span><Swatch color={classes[i]!.color} />{classes[i]!.label}</span></th>
              <td>{count(residents)}</td>
              <td>{count(jobs)}</td>
              <td><Num>{squareMiles(sqMi)}</Num></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ShadeRow({ figure, found, colors, isStop, onChoose }: { figure: FigureKind; found: Amount; /** Of the map, when it is colored by this. */ colors: readonly string[] | null; isStop: boolean; onChoose: () => void }) {
  const tooltip = useTooltip(marginText(found.margin, (margin) => amount(figure.unit, margin)))
  return (
    <button {...tooltip} type="button" role="radio" aria-checked={colors !== null} tabIndex={isStop ? 0 : -1} className="shade" data-id={figure.id} onClick={onChoose}>
      <span>{figure.label}</span>
      {colors && <Strip colors={colors} />}
      <span className="num">{amount(figure.unit, found.value!)}</span>
    </button>
  )
}
/** Every figure. Choosing one colors the map by it. */
export function ProfileAnswer({ result, output }: { result: AreaProfileResult; output: AreaProfile }) {
  const colors = classesOn(result, usePaper()).map(({ color }) => color)
  const known = FIGURES.flatMap((figure) => { const found = output.total[figure.id]; return found && found.value !== null ? [{ figure, found }] : [] })
  const choices = known.filter(({ figure }) => figure.unit !== 'sqMi').map(({ figure }) => figure.id)
  const stop = choices.includes(result.shade) ? result.shade : choices[0]
  const shade = (id: string) => {
    if (id !== result.shade) store.edit('Color map', (draft) => { (draft.results[result.id] as AreaProfileResult).shade = id })
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = nextIndex(event.key, choices.indexOf((event.target as HTMLElement).dataset.id ?? ''), choices.length)
    if (next === null) return
    event.preventDefault()
    shade(choices[next]!)
    event.currentTarget.querySelector<HTMLElement>(`[data-id="${choices[next]}"]`)?.focus()
  }
  const themes = [...new Set(known.flatMap(({ figure }) => figure.theme ?? []))]
  const row = ({ figure, found }: (typeof known)[number]): ReactNode =>
    (figure.unit === 'sqMi'
      ? <div key={figure.id} className="shade"><span>{figure.label}</span><span className="num">{squareMiles(found.value!)}</span></div>
      : <ShadeRow key={figure.id} figure={figure} found={found} colors={figure.id === result.shade ? colors : null} isStop={figure.id === stop} onChoose={() => shade(figure.id)} />)
  const rowsOf = (theme?: string) => known.filter(({ figure }) => figure.theme === theme).map(row)
  return (
    <div role="radiogroup" aria-label="Map" onKeyDown={onKeyDown}>
      <div className="c-section">{rowsOf()}</div>
      {themes.map((theme) => <Section key={theme} title={theme}>{rowsOf(theme)}</Section>)}
    </div>
  )
}
