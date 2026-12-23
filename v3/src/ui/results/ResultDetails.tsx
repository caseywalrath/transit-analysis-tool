// The panel of a result: its answer, what it is about, how it looks, and where its figures come from.
import type { ReactNode } from 'react'
import { isDrawn } from '../../analyses/looks.ts'
import { useAllFeeds, useResults } from '../hooks.ts'
import type { Id, Project, Result } from '../../project/types.ts'
import { retryResult } from '../../results.ts'
import { view } from '../../view.ts'
import { reloadApp } from '../../worker/run.ts'
import { Notice } from '../controls/Notice.tsx'
import { showCounts } from '../add/counts.ts'
import { resultProblems } from '../warnings.ts'
import { useProject } from '../hooks.ts'
import { CostAnswer, CoverageAnswer, DemandAnswer, FrequencyAnswer, ProfileAnswer, ReachAnswer, ScoresAnswer, StopsAnswer, TimesAnswer } from './answers.tsx'
import { EquityAnswer } from './EquityAnswer.tsx'
import { CostInputs, CoverageInputs, DemandInputs, EquityInputs, FrequencyInputs, ProfileInputs, ReachInputs, RidershipInputs, ScoresInputs, StopsInputs, TimesInputs } from './inputs.tsx'
import { RidershipAnswer } from './RidershipAnswer.tsx'
import { ResultLookSection } from './ResultLook.tsx'

function answerOf(project: Project, result: Result): ReactNode {
  switch (result.kind) {
    case 'areaProfile': return result.output && <ProfileAnswer result={result} output={result.output} />
    case 'coverage': return result.output && <CoverageAnswer result={result} output={result.output} />
    case 'reach': return result.output && <ReachAnswer result={result} output={result.output} />
    case 'equity': return result.output && <EquityAnswer project={project} result={result} output={result.output} />
    case 'demand': return result.output && <DemandAnswer result={result} output={result.output} />
    case 'routeScores': return result.output && <ScoresAnswer project={project} result={result} output={result.output} />
    case 'times': return result.output && <TimesAnswer project={project} result={result} output={result.output} />
    case 'frequency': return result.output && <FrequencyAnswer project={project} result={result} output={result.output} />
    case 'cost': return result.output && <CostAnswer project={project} result={result} output={result.output} />
    case 'ridership': return result.output && <RidershipAnswer project={project} result={result} />
    case 'stops': return result.output && <StopsAnswer project={project} result={result} output={result.output} />
  }
}
function inputsOf(result: Result): ReactNode {
  switch (result.kind) {
    case 'areaProfile': return <ProfileInputs result={result} />
    case 'coverage': return <CoverageInputs result={result} />
    case 'reach': return <ReachInputs result={result} />
    case 'equity': return <EquityInputs result={result} />
    case 'demand': return <DemandInputs result={result} />
    case 'routeScores': return <ScoresInputs result={result} />
    case 'times': return <TimesInputs result={result} />
    case 'frequency': return <FrequencyInputs result={result} />
    case 'cost': return <CostInputs result={result} />
    case 'ridership': return <RidershipInputs result={result} />
    case 'stops': return <StopsInputs result={result} />
  }
}

export function ResultDetails({ id }: { id: Id }) {
  const project = useProject((current) => current)
  const { stale, problems } = useResults()
  // For the names of what is in them.
  useAllFeeds()
  const result = project.results[id]
  if (!result) return null
  const found = resultProblems(project, result, problems[id] ?? null)
  const answer = answerOf(project, result)
  return (
    <>
      {found.length > 0 && (
        <div className="c-section">
          {found.map(({ text, action, opens }) => <Notice key={text} kind="warn" text={text} {...(action && { action: { label: action, onClick: () => (opens === 'app' ? void reloadApp() : opens ? showCounts() : retryResult(id)) } })} />)}
        </div>
      )}
      {/* The figures of a profile are many, so what they are about comes first. */}
      {result.kind === 'areaProfile' && inputsOf(result)}
      {answer && <div className="answer" data-stale={stale.has(id) || undefined}>{answer}</div>}
      {result.kind !== 'areaProfile' && inputsOf(result)}
      {result.output && isDrawn(result) && <ResultLookSection result={result} />}
      {result.output && (
        <div className="c-section">
          <button type="button" className="link" onClick={() => view.set({ sourcesOpen: true })}>Method</button>
        </div>
      )}
    </>
  )
}
