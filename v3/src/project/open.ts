import { brokenLinks } from './check.ts'
import type { Id, Layer, Look, NearRule, Project, ShapesSource, Study } from './types.ts'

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
  if (saved.version > 5) throw new OpenError('newer')
  let [project, broken]: [Project | null, string[]] = [null, []]
  try {
    const [version, recent] = [saved.version as number, (saved.version as number) === 1 ? fromVersion1(saved as unknown as OldProject) : saved as Project]
    project = version < 4 ? fromVersion3(version < 3 ? fromVersion2(recent) : recent) : { ...recent, version: 5 }
    broken = brokenLinks(project)
  } catch {
    throw new OpenError('damaged')
  }
  if (broken.length) throw new OpenError('damaged', broken.join('; '))
  return project
}

type OldProject = Omit<Project, 'version' | 'study'> & { study: Omit<Study, 'near'> & { near: { bus: NearRule; rail: NearRule; site: NearRule } } }
/** Every layer held shapes until version 4. */
type OldLayer = Layer & { source: ShapesSource }
/** A site was a third kind of point, with its own look and distance. */
function fromVersion1({ study: { near: { bus, rail, site }, ...study }, features, ...rest }: OldProject): Project {
  return {
    ...rest, version: 5,
    study: { ...study, near: { point: site, bus, rail } },
    features: Object.fromEntries(Object.entries(features).map(([id, feature]) => [id, feature.type === 'point' && (feature.role as string) === 'site'
      ? { ...feature, role: null, look: { color: '#b83280', size: 14, icon: 'ring', ...feature.look } } : feature])),
  }
}

/** The inside of a polygon was a fixed part of the opacity of its outline. That of the study area had no color. */
function fromVersion2({ features, layers, ...rest }: Project): Project {
  const { areaId } = rest.study
  const filled = <T extends { look?: Look }>(items: Record<Id, T>, part: number, isFilled: (item: T) => boolean) =>
    Object.fromEntries(Object.entries(items).map(([id, item]) => [id, item.look?.opacity !== undefined && isFilled(item) ? { ...item, look: { ...item.look, fill: Math.round(item.look.opacity * part * 100) / 100 } } : item]))
  return { ...rest, version: 5, features: filled(features, 0.25, ({ id, type }) => type === 'polygon' && id !== areaId), layers: filled(layers as Record<Id, OldLayer>, 0.2, ({ source }) => source.has.includes('polygon')) }
}

/** One date was meant for every feed. No project had a feed yet. */
function fromVersion3({ study, ...rest }: Project): Project {
  const { feedDate: _, ...kept } = study as Study & { feedDate?: string | null }
  return { ...rest, version: 5, study: kept }
}
