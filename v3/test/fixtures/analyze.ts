// Runs an analysis as the worker does.
import assert from 'node:assert/strict'
import { ANALYSES, questionOf } from '../../src/analyses/index.ts'
import { jobs } from '../../src/worker/jobs.ts'
import type { Answer } from '../../src/data/answering.ts'
import type { AnalysisKind, Project, ResultOf } from '../../src/project/types.ts'

const tools = { pause: async () => {}, progress: () => {} }
export async function analyze<K extends AnalysisKind>(project: Project, kind: K, inputs: Partial<ResultOf<K>['inputs']>): Promise<NonNullable<ResultOf<K>['output']>> {
  const start = ANALYSES[kind].start(project, [])!
  const result = { ...start, id: kind, name: '', kind, inputsHash: '', output: null, inputs: { ...start.inputs, ...inputs } } as unknown as ResultOf<K>
  const found = await (jobs[kind] as unknown as (question: unknown, use: typeof tools) => Promise<Answer<NonNullable<ResultOf<K>['output']>>>)(questionOf(project, result), tools)
  assert.ok('output' in found, JSON.stringify(found))
  return found.output
}
