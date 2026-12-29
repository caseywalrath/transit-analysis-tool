// The panel of a result: its answer, what it is about, how it looks, and where its figures come from.
import { useState, type MouseEvent, type ReactNode } from 'react'
import { isDrawn } from '../../analyses/looks.ts'
import { useAllFeeds, useResults } from '../hooks.ts'
import { asAnswered } from '../../project/asAnswered.ts'
import { ANALYSES, listedAs } from '../../analyses/index.ts'
import { HEXAGON_ACRES } from '../../engines/hexagons.ts'
import { lighterFor, manyHexagons } from '../../project/geography.ts'
import type { AnalysisKind, DemandResult, Id, Project, Result, TimesResult } from '../../project/types.ts'
import { isFrozen, runResult, wideOf } from '../../results.ts'
import { view } from '../../view.ts'
import { Button } from '../controls/Button.tsx'
import { Notice } from '../controls/Notice.tsx'
import { Folding } from '../controls/Section.tsx'
import { TipsContext } from '../controls/tips.ts'
import { resultTips } from '../tips.ts'
import { FIXES, resultProblems, warnings, type Fix } from '../warnings.ts'
import { useProject } from '../hooks.ts'
import { AdaAnswer } from './AdaAnswer.tsx'
import { CostAnswer, CoverageAnswer, DemandAnswer, FrequencyAnswer, ProfileAnswer, ReachAnswer, TimesAnswer } from './answers.tsx'
import { RouteReachAnswer } from './RoutesAnswer.tsx'
import { EquityAnswer } from './EquityAnswer.tsx'
import { edit } from './fields.tsx'
import { fixResult } from './fixes.ts'
import { isConnections } from '../../project/flows.ts'
import { ConnectionsAnswer } from './ConnectionsAnswer.tsx'
import { FlowsAnswer, FlowsInputs, FlowsSubject } from './FlowsAnswer.tsx'
import { ComminglingAnswer } from './ComminglingAnswer.tsx'
import { ComminglingInputs, ComminglingSubject } from './ComminglingInputs.tsx'
import { MicrotransitAnswer } from './MicrotransitAnswer.tsx'
import { MicrotransitInputs, MicrotransitSubject } from './MicrotransitInputs.tsx'
import { ParatransitAnswer } from './ParatransitAnswer.tsx'
import { ParatransitInputs, ParatransitSubject } from './ParatransitInputs.tsx'
import { CostInputs, EquityInputs, EquitySubject, ProfileInputs, ProfileSubject, RidershipInputs, RidershipSubject, RoutesSubject, StopsInputs, StopsSubject } from './inputs.tsx'
import { DemandInputs, DemandSubject, RouteReachInputs, RouteReachSubject } from './MarketInputs.tsx'
import { ServiceInputs, ServiceSubject } from './ServiceInputs.tsx'
import { ReachInputs, ReachSubject, TimesInputs, TimesSubject } from './TravelInputs.tsx'
import { RidershipAnswer } from './RidershipAnswer.tsx'
import { ResultLookSection } from './ResultLook.tsx'
import { StopsAnswer } from './StopsAnswer.tsx'
import { TripSection } from './TripSection.tsx'

/** The figures of a result. */
export function answerOf(project: Project, result: Result): ReactNode {
  switch (result.kind) {
    case 'adaArea': return result.output && <AdaAnswer project={project} result={result} output={result.output} />
    case 'paratransit': return result.output && <ParatransitAnswer project={project} result={result} output={result.output} />
    case 'microtransit': return result.output && <MicrotransitAnswer project={project} result={result} output={result.output} />
    case 'commingling': return result.output && <ComminglingAnswer result={result} output={result.output} />
    case 'flows': return result.output && (isConnections(result.output) ? <ConnectionsAnswer result={result} output={result.output} /> : <FlowsAnswer result={result} output={result.output} />)
    case 'areaProfile': return result.output && <ProfileAnswer result={result} output={result.output} />
    case 'coverage': return result.output && <CoverageAnswer result={result} output={result.output} />
    case 'reach': return result.output && <ReachAnswer result={result} output={result.output} />
    case 'equity': return result.output && <EquityAnswer project={project} result={result} output={result.output} />
    case 'demand': return result.output && <DemandAnswer result={result} output={result.output} />
    case 'routeReach': return result.output && <RouteReachAnswer project={project} result={result} output={result.output} />
    case 'times': return result.output && <TimesAnswer project={project} result={result} output={result.output} />
    case 'frequency': return result.output && <FrequencyAnswer project={project} result={result} output={result.output} />
    case 'cost': return result.output && <CostAnswer project={project} result={result} output={result.output} />
    case 'ridership': return result.output && <RidershipAnswer project={project} result={result} />
    case 'stops': return result.output && <StopsAnswer result={result} output={result.output} />
  }
}
function subjectOf(result: Result): ReactNode {
  switch (result.kind) {
    case 'adaArea': case 'paratransit': return <ParatransitSubject result={result} />
    case 'microtransit': return <MicrotransitSubject result={result} />
    case 'commingling': return <ComminglingSubject result={result} />
    case 'flows': return <FlowsSubject result={result} />
    case 'areaProfile': return <ProfileSubject result={result} />
    case 'coverage': case 'frequency': return <ServiceSubject result={result} />
    case 'reach': return <ReachSubject result={result} />
    case 'equity': return <EquitySubject result={result} />
    case 'cost': return <RoutesSubject result={result} />
    case 'demand': return <DemandSubject result={result} />
    case 'routeReach': return <RouteReachSubject result={result} />
    case 'times': return <TimesSubject result={result} />
    case 'ridership': return <RidershipSubject result={result} />
    case 'stops': return <StopsSubject result={result} />
  }
}
function inputsOf(result: Result): ReactNode {
  switch (result.kind) {
    case 'adaArea': case 'paratransit': return <ParatransitInputs result={result} />
    case 'microtransit': return <MicrotransitInputs result={result} />
    case 'commingling': return <ComminglingInputs result={result} />
    case 'flows': return <FlowsInputs result={result} />
    case 'areaProfile': return <ProfileInputs result={result} />
    case 'coverage': case 'frequency': return <ServiceInputs result={result} />
    case 'reach': return <ReachInputs result={result} />
    case 'equity': return <EquityInputs result={result} />
    case 'demand': return <DemandInputs result={result} />
    case 'routeReach': return <RouteReachInputs result={result} />
    case 'times': return <TimesInputs result={result} />
    case 'cost': return <CostInputs result={result} />
    case 'ridership': return <RidershipInputs result={result} />
    case 'stops': return <StopsInputs result={result} />
  }
}

/** What the analysis is for, what to decide with it, and its limits. */
export const GuideLink = ({ kind }: { kind: AnalysisKind }) => (
  <a className="link" href={`dist/analysis-guide.html#${listedAs(kind)}`} target="_blank" rel="noopener" title="Opens in a new tab">{`${ANALYSES[kind].name} Guide`}</a>
)
/** Of one that is not worked out until someone says so. */
function RunBar({ id, isOld }: { id: Id; isOld: boolean }) {
  const project = useProject((current) => current)
  const result = project.results[id]!
  const { text: large, lighter } = sizeOf(project, result)
  return (
    <div className="run-bar">
      {(large || isOld) && <span>{large ?? warnings.outOfDate}</span>}
      {lighter && <Button onClick={() => setCells(result as DemandResult | TimesResult, lighter)}>{`Use ${lighter} acres`}</Button>}
      <Button kind="main" onClick={() => runResult(id)}>Run</Button>
    </div>
  )
}
/** How large a map is when it is large, and hexagons that make it quicker. */
export function sizeOf(project: Project, result: Result): { text: string | null; lighter: number | null } {
  const many = manyHexagons(project, result)
  if (many) return { text: warnings.manyHexagons(many.count), lighter: many.lighter }
  const wide = wideOf(project, result)
  return typeof wide === 'number' ? { text: warnings.wideMap(wide), lighter: lighterFor(result, wide * 640) } : { text: null, lighter: null }
}
const setCells = (result: DemandResult | TimesResult, acres: number) => edit('Set geography', result, ({ inputs }) => {
  if (acres === HEXAGON_ACRES) delete inputs.geography
  else inputs.geography = { kind: 'hex', acres }
})

/** A row of a table that can be chosen by its name can be clicked anywhere. A row that is a switch is only one where it says so. */
function clickRow({ target, currentTarget }: MouseEvent<HTMLElement>): void {
  const spot = target as HTMLElement
  if (spot.closest('button, a, input, label') || String(getSelection() ?? '')) return
  const row = spot.closest('tbody tr')
  const names = row && currentTarget.contains(row) ? row.querySelectorAll<HTMLButtonElement>(':scope > th button:not([role="checkbox"])') : []
  if (names.length === 1) names[0]!.click()
}

export function ResultDetails({ id }: { id: Id }) {
  const project = useProject((current) => current)
  const { stale, waiting, working, kept, problems } = useResults()
  const [copying, setCopying] = useState<'done' | 'failed' | null>(null)
  // For the names of what is in them.
  useAllFeeds()
  const result = project.results[id]
  if (!result) return null
  const found = [...(kept.has(id) ? [{ text: warnings.lockedOld }] : []), ...resultProblems(project, result, problems[id] ?? null)]
  const answer = answerOf(project, asAnswered(result))
  const fix = (one: Fix) => fixResult(id, one).then(() => { if (one === 'copyDetails') setCopying('done') }, () => setCopying('failed'))
  return (
    <TipsContext.Provider value={resultTips(result.kind)}>
      <fieldset className="c-section subject plain" disabled={isFrozen(result)}>{subjectOf(result)}</fieldset>
      {found.length > 0 && (
        <div className="c-section">
          {found.map(({ text, fixes = [] }) => <Notice key={text} kind="warn" text={text} actions={fixes.map((one) => ({ label: one === 'copyDetails' && copying === 'done' ? 'Copied' : FIXES[one], onClick: () => void fix(one) }))} />)}
          {copying === 'failed' && <Notice kind="error" text={warnings.copyFailed} />}
        </div>
      )}
      {answer && <div className="answer" data-stale={stale.has(id) || undefined} onClick={clickRow}><Folding value={result.kind}>{answer}{result.kind === 'reach' && <TripSection project={project} result={result} />}</Folding></div>}
      {!answer && working === id && <div className="c-section waiting" aria-busy="true" aria-hidden>{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} />)}</div>}
      <div key={id}>{inputsOf(result)}</div>
      {result.output && isDrawn(result) && <ResultLookSection result={result} />}
      <div className="c-section links">
        {result.output && <button type="button" className="link" onClick={() => view.set({ sourcesOpen: true })}>Method and sources</button>}
        <GuideLink kind={result.kind} />
      </div>
      {waiting.has(id) && <RunBar id={id} isOld={!!answer} />}
    </TipsContext.Provider>
  )
}
