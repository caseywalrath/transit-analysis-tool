// The panel of a result: its answer, what it is about, how it looks, and where its figures come from.
import type { ReactNode } from 'react'
import { useResults } from '../hooks.ts'
import type { Id, Result } from '../../project/types.ts'
import { retryResult } from '../../results.ts'
import { view } from '../../view.ts'
import { Notice } from '../controls/Notice.tsx'
import { resultProblems } from '../warnings.ts'
import { useProject } from '../hooks.ts'
import { CoverageAnswer, ProfileAnswer, ReachAnswer } from './answers.tsx'
import { CoverageInputs, ProfileInputs, ReachInputs } from './inputs.tsx'
import { ResultLookSection } from './ResultLook.tsx'

function answerOf(result: Result): ReactNode {
  switch (result.kind) {
    case 'areaProfile': return result.output && <ProfileAnswer result={result} output={result.output} />
    case 'coverage': return result.output && <CoverageAnswer result={result} output={result.output} />
    case 'reach': return result.output && <ReachAnswer result={result} output={result.output} />
  }
}
function inputsOf(result: Result): ReactNode {
  switch (result.kind) {
    case 'areaProfile': return <ProfileInputs result={result} />
    case 'coverage': return <CoverageInputs result={result} />
    case 'reach': return <ReachInputs result={result} />
  }
}

export function ResultDetails({ id }: { id: Id }) {
  const project = useProject((current) => current)
  const { stale, problems } = useResults()
  const result = project.results[id]
  if (!result) return null
  const found = resultProblems(project, result, problems[id] ?? null)
  const answer = answerOf(result)
  return (
    <>
      {found.length > 0 && (
        <div className="c-section">
          {found.map(({ text, action }) => <Notice key={text} kind="warn" text={text} {...(action && { action: { label: action, onClick: () => retryResult(id) } })} />)}
        </div>
      )}
      {/* The figures of a profile are many, so what they are about comes first. */}
      {result.kind === 'areaProfile' && inputsOf(result)}
      {answer && <div className="answer" data-stale={stale.has(id) || undefined}>{answer}</div>}
      {result.kind !== 'areaProfile' && inputsOf(result)}
      {result.output && <ResultLookSection result={result} />}
      {result.output && (
        <div className="c-section">
          <button type="button" className="link" onClick={() => view.set({ sourcesOpen: true })}>Method</button>
        </div>
      )}
    </>
  )
}
