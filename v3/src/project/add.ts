// Making new drawings.
import { newId } from './create.ts'
import { listFirst } from './arrange.ts'
import type { Feature, FeatureType, Id, Project } from './types.ts'

const WORDS: Record<FeatureType, string> = { point: 'Point', line: 'Line', route: 'Route', polygon: 'Polygon', text: 'Text' }

/** "Line 3" when "Line 2" is the highest one there is. */
export function nextName({ features }: Pick<Project, 'features'>, word: string): string {
  const taken = Object.values(features).map(({ name }) => (name.startsWith(`${word} `) ? Number(name.slice(word.length + 1)) : 0)).filter(Number.isInteger)
  return `${word} ${Math.max(0, ...taken) + 1}`
}

type New = Feature extends infer F ? (F extends Feature ? Omit<F, 'id' | 'name'> & { name?: string } : never) : never
/** Adds a drawing at the top of the list and returns its id. */
export function addFeature(draft: Project, feature: New): Id {
  const id = newId()
  draft.features[id] = { ...feature, id, name: feature.name ?? nextName(draft, WORDS[feature.type]) } as Feature
  listFirst(draft, id)
  return id
}
