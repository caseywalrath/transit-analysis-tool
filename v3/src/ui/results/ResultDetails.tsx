// The panel of a result: its answer, what it is about, how it looks, and where its figures come from.
import { useState, type ReactNode } from 'react'
import { isDrawn } from '../../analyses/looks.ts'
import { useAllFeeds, useResults } from '../hooks.ts'
import { asAnswered } from '../../project/asAnswered.ts'
import { ANALYSES } from '../../analyses/index.ts'
import { HEXAGON_ACRES } from '../../engines/hexagons.ts'
import { manyHexagons } from '../../project/geography.ts'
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
import { CostAnswer, CoverageAnswer, DemandAnswer, FrequencyAnswer, ProfileAnswer, ReachAnswer, RouteReachAnswer, TimesAnswer } from './answers.tsx'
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
import { AdaInputs, AdaSubject, CostInputs, CoverageInputs, CoverageSubject, DemandInputs, DemandSubject, EquityInputs, EquitySubject, FrequencyInputs, FrequencySubject, ProfileInputs, ProfileSubject, ReachInputs, ReachSubject, RidershipInputs, RidershipSubject, RouteReachInputs, RouteReachSubject, RoutesSubject, StopsInputs, StopsSubject, TimesInputs, TimesSubject } from './inputs.tsx'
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
    case 'adaArea': return <AdaSubject result={result} />
    case 'paratransit': return <ParatransitSubject result={result} />
    case 'microtransit': return <MicrotransitSubject result={result} />
    case 'commingling': return <ComminglingSubject result={result} />
    case 'flows': return <FlowsSubject result={result} />
    case 'areaProfile': return <ProfileSubject result={result} />
    case 'coverage': return <CoverageSubject result={result} />
    case 'reach': return <ReachSubject result={result} />
    case 'frequency': return <FrequencySubject result={result} />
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
    case 'adaArea': return <AdaInputs result={result} />
    case 'paratransit': return <ParatransitInputs result={result} />
    case 'microtransit': return <MicrotransitInputs result={result} />
    case 'commingling': return <ComminglingInputs result={result} />
    case 'flows': return <FlowsInputs result={result} />
    case 'areaProfile': return <ProfileInputs result={result} />
    case 'coverage': return <CoverageInputs result={result} />
    case 'reach': return <ReachInputs result={result} />
    case 'equity': return <EquityInputs result={result} />
    case 'demand': return <DemandInputs result={result} />
    case 'routeReach': return <RouteReachInputs result={result} />
    case 'times': return <TimesInputs result={result} />
    case 'frequency': return <FrequencyInputs result={result} />
    case 'cost': return <CostInputs result={result} />
    case 'ridership': return <RidershipInputs result={result} />
    case 'stops': return <StopsInputs result={result} />
  }
}

/** What the analysis is for, what to decide with it, and its limits. */
export const GuideLink = ({ kind }: { kind: AnalysisKind }) => (
  <a className="link" href={`dist/analysis-guide.html#${kind}`} target="_blank" rel="noopener" title="Opens in a new tab">{`${ANALYSES[kind].name} Guide`}</a>
)
/** Of one that is not worked out until someone says so. */
function RunBar({ id, isOld }: { id: Id; isOld: boolean }) {
  const project = useProject((current) => current)
  const result = project.results[id]!
  const many = manyHexagons(project, result)
  const wide = wideOf(project, result)
  const large = many ? warnings.manyHexagons(many.count) : typeof wide === 'number' ? warnings.wideMap(wide) : null
  return (
    <div className="run-bar">
      {(large || isOld) && <span>{large ?? warnings.outOfDate}</span>}
      {many?.lighter && <Button onClick={() => setCells(result as DemandResult | TimesResult, many.lighter!)}>{`Use ${many.lighter} acres`}</Button>}
      <Button kind="main" onClick={() => runResult(id)}>Run</Button>
    </div>
  )
}
const setCells = (result: DemandResult | TimesResult, acres: number) => edit('Set geography', result, ({ inputs }) => {
  if (acres === HEXAGON_ACRES) delete inputs.geography
  else inputs.geography = { kind: 'hex', acres }
})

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
      {answer && <div className="answer" data-stale={stale.has(id) || undefined}><Folding value={result.kind}>{answer}{result.kind === 'reach' && <TripSection project={project} result={result} />}</Folding></div>}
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
