import { brokenLinks } from './check.ts'
import type { NearRule, Project, Study } from './types.ts'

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
  if (saved.version > 2) throw new OpenError('newer')
  let [project, broken]: [Project | null, string[]] = [null, []]
  try {
    project = (saved.version as number) === 1 ? fromVersion1(saved as unknown as OldProject) : saved as Project
    broken = brokenLinks(project)
  } catch {
    throw new OpenError('damaged')
  }
  if (broken.length) throw new OpenError('damaged', broken.join('; '))
  return project
}

type OldProject = Omit<Project, 'version' | 'study'> & { study: Omit<Study, 'near'> & { near: { bus: NearRule; rail: NearRule; site: NearRule } } }
/** A site was a third kind of point, with its own look and distance. */
function fromVersion1({ study: { near: { bus, rail, site }, ...study }, features, ...rest }: OldProject): Project {
  return {
    ...rest, version: 2,
    study: { ...study, near: { point: site, bus, rail } },
    features: Object.fromEntries(Object.entries(features).map(([id, feature]) => [id, feature.type === 'point' && (feature.role as string) === 'site'
      ? { ...feature, role: null, look: { color: '#b83280', size: 14, icon: 'ring', ...feature.look } } : feature])),
  }
}
