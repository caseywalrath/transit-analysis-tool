// Turns the reasons there can be no answer into one.
import { FetchError } from './fetchJson.ts'
import type { Tools } from './near.ts'

/** `streets` or `failed`: something could not be downloaded. `feed` or `forecast`: the file of one is not in this browser. */
export type Unanswered = 'streets' | 'failed' | 'tooLarge' | 'feed' | 'forecast'
export type Answer<Output> = { output: Output } | { problem: Unanswered }

export class CannotAnswer extends Error {
  problem: Unanswered
  constructor(problem: Unanswered) {
    super(problem)
    this.problem = problem
  }
}
/** Saved with the project, so without digits that mean nothing. */
export const tidyNumber = (value: number) => Number(value.toPrecision(9))

/** `work` gives null when the streets could not be downloaded. */
export const answering = <Question, Output>(work: (question: Question, pause: Tools['pause']) => Promise<Output | null>) =>
  async (question: Question, { pause }: Tools): Promise<Answer<Output>> => {
    try {
      const output = await work(question, pause)
      return output ? { output } : { problem: 'streets' }
    } catch (error) {
      if (error instanceof CannotAnswer) return { problem: error.problem }
      if (error instanceof FetchError) return { problem: 'failed' }
      throw error
    }
  }

/** The same question about two networks. */
export interface Both<Question> { existing: Question; proposed: Question }
export const isBoth = <Question,>(question: Question | Both<Question>): question is Both<Question> => typeof question === 'object' && question !== null && 'existing' in question
const beside = <Output extends { before?: unknown }>(found: Output, before: Output | null): Output => (before ? { ...found, before } : found)
/** One that can be asked about two networks. `finish` turns what was found into the answer, with what was found for the existing one if there are two. */
export function comparing<Question extends object, Output extends { before?: unknown }>(work: (question: Question, pause: Tools['pause']) => Promise<Output | null>): (question: Question | Both<Question>, tools: Tools) => Promise<Answer<Output>>
export function comparing<Question extends object, Found, Output>(work: (question: Question, pause: Tools['pause']) => Promise<Found | null>, finish: (found: Found, before: Found | null, question: Question, pause: Tools['pause']) => Output | Promise<Output>): (question: Question | Both<Question>, tools: Tools) => Promise<Answer<Output>>
export function comparing(work: (question: object, pause: Tools['pause']) => Promise<object | null>, finish: (found: never, before: never, question: never, pause: Tools['pause']) => unknown = beside) {
  return answering(async (question: object | Both<object>, pause) => {
    const [existing, proposed] = isBoth(question) ? [question.existing, question.proposed] : [null, question]
    const before = existing && await work(existing, pause)
    const found = await work(proposed, pause)
    return found && (before || !existing) ? finish(found as never, before as never, proposed as never, pause) : null
  })
}
