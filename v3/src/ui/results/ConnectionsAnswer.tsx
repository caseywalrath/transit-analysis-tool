// The transit trips that commutes have: the share with one, why the others have none, and between which places most of those are.
import type { ReactNode } from 'react'
import { LongList, useRows } from './LongList.tsx'
import { changeText, jobsText } from '../../engines/flows.ts'
import { placeAt } from '../../analyses/looks.ts'
import { gainedIn, isConnections, lineName, linesOf, lostIn, pairName, payOf, sharesSaid, sideOf, tripKinds, widthOf, type LinesShown, type PairShown, type Sized } from '../../project/flows.ts'
import type { Connections, FlowsResult, Id } from '../../project/types.ts'
import { view } from '../../view.ts'
import { FigureName } from '../FigureName.tsx'
import { Button } from '../controls/Button.tsx'
import { Section } from '../controls/Section.tsx'
import { Value } from '../details/Value.tsx'
import { useChosen } from './answers.tsx'
import { ComparedTable } from './ComparedTable.tsx'
import { edit } from './fields.tsx'
import { comparedRow, flowFigures, partText } from './figures.ts'

/** On paper. */
const FEW_PAIRS = 8
/** A row that shows its arrow on the map while the pointer is on it. */
export const pointing = (id: Id, shape: number) => ({
  onPointerEnter: () => view.set({ pointed: { id, shape } }),
  onPointerLeave: () => { if (view.get().pointed?.shape === shape) view.set({ pointed: null }) },
})
/** `null` is all of them. */
export const setCity = (result: FlowsResult, city: string | null) => {
  edit('Set city', result, (draft) => {
    // Two colors for the way there and back do not suit the share with a trip.
    delete draft.look
    if (city) draft.inputs.city = city
    else delete draft.inputs.city
  })
  view.set({ shapes: [] })
}
const TITLES: Record<Sized, string> = { all: 'Most commutes', without: 'Largest gaps', with: 'Most with a trip', change: 'Largest changes' }
/** The pairs of places with the most of what the lines stand for. */
export function PairsSection({ id, lines }: { id: Id; lines: LinesShown }) {
  const { pairs, sized, first, isPlain } = lines
  const ranked = pairs.filter((pair) => pair.from !== pair.to && (sized === 'change' ? pair.changed.some((jobs) => jobs > 0) : widthOf(pair, sized) > 0))
  const shown = useRows(ranked, FEW_PAIRS)
  if (!shown.length) return null
  const columns: [name: string, of: (pair: PairShown) => string][] = sized === 'change' ? [['Gain', ({ changed }) => changeText(gainedIn(changed))], ['Lose', ({ changed }) => changeText(lostIn(changed))]]
    : [['Workers', ({ all }) => jobsText(all)], ...(isPlain ? [['Share', ({ share }: PairShown) => share || '—']] as [string, (pair: PairShown) => string][] : [sized === 'without' ? ['No trip', ({ gap }: PairShown) => changeText(gap)] : ['Trip', ({ connected }: PairShown) => changeText(connected)]] as [string, (pair: PairShown) => string][])]
  return (
    <Section title={TITLES[sized]}>
      <LongList count={ranked.length} few={FEW_PAIRS} of="All pairs" part={first ? 2 : 0}><table className="figures">
        <thead><tr><td>Home to work</td>{columns.map(([name]) => <th key={name} scope="col">{name}</th>)}</tr></thead>
        <tbody>
          {shown.map((pair) => (
            <tr key={`${pair.from.id} ${pair.to.id}`} {...pointing(id, first + pairs.indexOf(pair))}>
              <th scope="row"><button type="button" className="link" onClick={() => view.set({ shapes: [first + pairs.indexOf(pair)] })}>{pairName(pair)}</button></th>
              {columns.map(([name, of]) => <td key={name} className="num">{of(pair)}</td>)}
            </tr>
          ))}
        </tbody>
      </table></LongList>
    </Section>
  )
}
/** The line that someone chose on the map or in a list, with the trips of its commutes. */
export function ChosenPair({ result, lines }: { result: FlowsResult; lines: LinesShown }) {
  const chosen = useChosen(result.id).flatMap((at) => lines.pairs[at - lines.first] ?? [])
  const [pair] = chosen
  if (!pair || chosen.length > 1) return null
  const { output } = result
  const kinds = lines.isPlain ? [] : tripKinds(isConnections(output) ? output : output!.links!)
  return (
    <Section name="Chosen" title={lineName(pair, lines, sideOf(result))}>
      {kinds.length ? (
        <table className="figures">
          <thead><tr><td>{`${jobsText(pair.all)} workers`}</td><th scope="col">Share</th></tr></thead>
          <tbody>{kinds.map(({ id, label, at }) => <tr key={id}><th scope="row"><FigureName label={label} /></th><td className="num">{partText(pair.jobs[at]!, pair.all)}</td></tr>)}</tbody>
        </table>
      ) : <Value label="Workers">{jobsText(pair.all)}</Value>}
      {pair.share && <p className="note">{sharesSaid(pair)}</p>}
    </Section>
  )
}
const WAYS = [['out', 'Live here, work elsewhere'], ['in', 'Work here, live elsewhere'], ['within', 'Live and work here']] as const
/** One place, with its commutes in both directions. */
function CitySection({ result, city, isOnly }: { result: FlowsResult; city: LinesShown['pairs'][number]['from']; isOnly: boolean }) {
  const pay = payOf(result)
  if (!city.sums) return null
  return (
    <Section name="City" title={city.name} actions={<Button kind="quiet" onClick={() => setCity(result, isOnly ? null : city.id)}>{isOnly ? 'Show all' : 'Only this one'}</Button>}>
      <table className="figures">
        <thead><tr><td /><th scope="col">Workers</th></tr></thead>
        <tbody>{WAYS.map(([way, label]) => <tr key={way}><th scope="row"><FigureName label={label} /></th><td className="num">{jobsText(city.sums![way][pay])}</td></tr>)}</tbody>
      </table>
    </Section>
  )
}
export function ConnectionsAnswer({ result, output }: { result: FlowsResult; output: Connections }): ReactNode {
  const lines = linesOf(result)!
  const isCompared = !!output.before
  const at = useChosen(result.id)
  if (!output.years.length) return null
  const [main, ...others] = flowFigures(result)
  const pointed = at.length === 1 ? placeAt(lines, at[0]!) : undefined
  const city = pointed ?? lines.city
  return (
    <>
      <div className="c-section">
        {isCompared
          ? <ComparedTable rows={[comparedRow(main!)]} />
          : <div className="headline"><span><FigureName label={main!.label} /></span><strong className="num">{main!.sides[0]!.text || '—'}</strong></div>}
        {others.length > 0 && <table className="figures">
          <thead><tr><td /><th scope="col">{isCompared ? 'Workers' : 'Share'}</th></tr></thead>
          <tbody>{others.map(({ id, label, sides: [one] }) => <tr key={id}><th scope="row"><FigureName label={label} /></th><td className="num">{one!.text}</td></tr>)}</tbody>
        </table>}
      </div>
      <ChosenPair result={result} lines={lines} />
      {city && <CitySection result={result} city={city} isOnly={city === lines.city} />}
      <PairsSection id={result.id} lines={lines} />
    </>
  )
}
