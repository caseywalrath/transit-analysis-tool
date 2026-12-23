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
