// The transit trips that commutes have: the share with one, why the others have none, and between which places most of those are.
import type { ReactNode } from 'react'
import { LongList, useRows } from './LongList.tsx'
import { changeText, jobsText } from '../../engines/flows.ts'
import { gainedIn, lostIn, pairName, pairsOf, payOf, tripKinds, type PairShown } from '../../project/flows.ts'
import type { Connections, FlowsResult } from '../../project/types.ts'
import { view } from '../../view.ts'
import { FigureName } from '../FigureName.tsx'
import { Section } from '../controls/Section.tsx'
import { useChosen } from './answers.tsx'
import { ComparedTable } from './ComparedTable.tsx'
import { comparedRow, flowFigures, partText } from './figures.ts'

/** On paper. */
const FEW_PAIRS = 8
export function ConnectionsAnswer({ result, output }: { result: FlowsResult; output: Connections }): ReactNode {
  const pay = payOf(result)
  const pairs = pairsOf(output, pay)
  const isCompared = !!output.before
  const ranked = pairs.filter((pair) => pair.from !== pair.to && (isCompared ? pair.changed.some((jobs) => jobs > 0) : pair.gap > 0))
  const shown = useRows(ranked, FEW_PAIRS)
  const chosen = useChosen(result.id).flatMap((at) => pairs[at] ?? [])
  if (!output.years.length) return null
  const [connected, ...others] = flowFigures(result)
  const show = (pair: PairShown) => view.set({ shapes: [pairs.indexOf(pair)] })
  return (
    <>
      <div className="c-section">
        {isCompared
          ? <ComparedTable rows={[comparedRow(connected!)]} />
          : <div className="headline"><span><FigureName label={connected!.label} /></span><strong className="num">{connected!.sides[0]!.text || '—'}</strong></div>}
        <table className="figures">
          <thead><tr><td /><th scope="col">{isCompared ? 'Jobs' : 'Share'}</th></tr></thead>
          <tbody>{others.map(({ id, label, sides: [one] }) => <tr key={id}><th scope="row"><FigureName label={label} /></th><td className="num">{one!.text}</td></tr>)}</tbody>
        </table>
      </div>
      {chosen.length === 1 && (
        <Section name="Chosen" title={pairName(chosen[0]!)}>
          <table className="figures">
            <thead><tr><td>{`${jobsText(chosen[0]!.all)} jobs`}</td><th scope="col">Share</th></tr></thead>
            <tbody>{tripKinds(output).map(({ id, label, at }) => <tr key={id}><th scope="row"><FigureName label={label} /></th><td className="num">{partText(chosen[0]!.jobs[at]!, chosen[0]!.all)}</td></tr>)}</tbody>
          </table>
        </Section>
      )}
      {shown.length > 0 && (
        <Section title={isCompared ? 'Largest changes' : 'Largest gaps'}>
          <LongList count={ranked.length} few={FEW_PAIRS} of="All pairs"><table className="figures">
            <thead><tr><td>Home to work</td><th scope="col">{isCompared ? 'Gain' : 'Jobs'}</th><th scope="col">{isCompared ? 'Lose' : 'No trip'}</th></tr></thead>
            <tbody>
              {shown.map((pair) => (
                <tr key={`${pair.from.id} ${pair.to.id}`}>
                  <th scope="row"><button type="button" className="link" onClick={() => show(pair)}>{pairName(pair)}</button></th>
                  {(isCompared ? [gainedIn(pair.changed), lostIn(pair.changed)] : [pair.all, pair.gap]).map((jobs, i) => <td key={i} className="num">{changeText(jobs)}</td>)}
                </tr>
              ))}
            </tbody>
          </table></LongList>
        </Section>
      )}
    </>
  )
}
