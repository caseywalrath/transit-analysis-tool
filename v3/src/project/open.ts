import { brokenLinks } from './check.ts'
import type { Project } from './types.ts'

export type OpenProblem = 'notProject' | 'newer' | 'damaged'
export class OpenError extends Error {
  problem: OpenProblem
  constructor(problem: OpenProblem, detail = '') {
    super(`Cannot open project: ${problem} ${detail}`.trim())
    this.name = 'OpenError'
    this.problem = problem
  }
}

/** Checks saved data, whatever its age, and brings it up to the current shape. */
export function readProject(data: unknown): Project {
  const saved = data as Partial<Project> | null
  if (typeof saved !== 'object' || saved?.format !== 'transit-analysis' || typeof saved.version !== 'number') throw new OpenError('notProject')
  if (saved.version > 1) throw new OpenError('newer')
  let broken: string[]
  try {
    broken = brokenLinks(saved as Project)
  } catch {
    throw new OpenError('damaged')
  }
  if (broken.length) throw new OpenError('damaged', broken.join('; '))
  return saved as Project
}
