// Which transit route of one network is which of another, and what changed about each. Follows js/core/service-compare.js;
// test/compare.test.ts checks it against what the current app recorded.

export interface Named { number: string; name: string }
export type PairedBy = 'chosen' | 'same' | 'number' | 'name'
export interface RoutePair { existing: string | null; proposed: string | null; /** Null for one with no other. */ by: PairedBy | null }
/** Someone's choice. Null is none: the other one is new, or is gone. */
export interface ChosenPair { existing: string | null; proposed: string | null }

/** Transit routes that stand in for each other together: more than one on either side. */
export interface RouteGroup { existing: string[]; proposed: string[] }
/** Those that are linked, each through the others. A plain pair is none. */
export function groupsOf(links: readonly { existing: string; proposed: string }[]): RouteGroup[] {
  const groups: RouteGroup[] = []
  for (const { existing, proposed } of links) {
    const touched = groups.filter((group) => group.existing.includes(existing) || group.proposed.includes(proposed))
    const joined = touched[0] ?? { existing: [], proposed: [] }
    if (!touched.length) groups.push(joined)
    for (const other of touched.slice(1)) {
      joined.existing.push(...other.existing)
      joined.proposed.push(...other.proposed)
      groups.splice(groups.indexOf(other), 1)
    }
    if (!joined.existing.includes(existing)) joined.existing.push(existing)
    if (!joined.proposed.includes(proposed)) joined.proposed.push(proposed)
  }
  return groups.filter((group) => group.existing.length + group.proposed.length > 2)
}

const collator = new Intl.Collator('en-US', { numeric: true })
/**
 * Pairs what someone chose, then the same transit route in both, then those whose number no other has, then whose name no other has.
 * By number or else name, as in a list.
 */
export function pairRoutes(existing: ReadonlyMap<string, Named>, proposed: ReadonlyMap<string, Named>, chosen: readonly ChosenPair[] = []): RoutePair[] {
  const [olds, news] = [new Set(existing.keys()), new Set(proposed.keys())]
  const pairs: RoutePair[] = []
  const add = (a: string | null, b: string | null, by: PairedBy) => {
    if (a !== null) olds.delete(a)
    if (b !== null) news.delete(b)
    pairs.push({ existing: a, proposed: b, by })
  }
  // One that is no longer there pairs with nothing.
  for (const pair of chosen) if ((pair.existing === null || olds.has(pair.existing)) && (pair.proposed === null || news.has(pair.proposed))) add(pair.existing, pair.proposed, 'chosen')
  for (const key of [...olds]) if (news.has(key)) add(key, key, 'same')
  for (const by of ['number', 'name'] as const) {
    const onlyOnes = (keys: ReadonlySet<string>, from: ReadonlyMap<string, Named>) => {
      const found = new Map<string, string | null>()
      for (const key of keys) { const text = from.get(key)![by].trim().toLowerCase(); if (text) found.set(text, found.has(text) ? null : key) }
      return found
    }
    const others = onlyOnes(news, proposed)
    for (const [text, key] of onlyOnes(olds, existing)) { const other = others.get(text); if (key && other) add(key, other, by) }
  }
  for (const key of olds) pairs.push({ existing: key, proposed: null, by: null })
  for (const key of news) pairs.push({ existing: null, proposed: key, by: null })
  const titleOf = ({ existing: a, proposed: b }: RoutePair) => { const { number, name } = a !== null ? existing.get(a)! : proposed.get(b!)!; return number.trim() || name.trim() || (a ?? b!) }
  const keyOf = ({ existing: a, proposed: b }: RoutePair) => `${a ?? ''}\u0001${b ?? ''}`
  return pairs.sort((a, b) => collator.compare(titleOf(a), titleOf(b)) || (keyOf(a) < keyOf(b) ? -1 : 1))
}

export type Status = 'new' | 'discontinued' | 'changed' | 'same'
/** Sums of the same figures can differ in the last digits. */
const ALIKE = 0.005
/** `figures` are those that say whether anything changed, each before and after. */
export function statusOf({ existing, proposed }: ChosenPair, figures: readonly (readonly [number | null, number | null])[]): Status {
  if (existing === null) return 'new'
  if (proposed === null) return 'discontinued'
  return figures.some(([before, after]) => before !== null && after !== null && Math.abs(after - before) > ALIKE) ? 'changed' : 'same'
}
/** In percent. Null from nothing, or where one is not known. */
export const percentChange = (before: number | null, after: number | null): number | null => (before === null || after === null || !before ? null : ((after - before) / before) * 100)

/** What makes a change to a transit route a major one, in percent up or down. Null for what does not matter. */
export interface MajorChange { miles: number | null; hours: number | null; span: number | null; /** Whether a new or discontinued one always is. */ whole: boolean }
export type MajorRule = 'miles' | 'hours' | 'span' | 'whole'
/** The rules that a change meets. What does not run at all before has no percentage. */
export function rulesMet(status: Status, changes: Readonly<Record<'miles' | 'hours' | 'span', number | null>>, rules: MajorChange): MajorRule[] {
  if (status === 'same') return []
  const isMet = (id: 'miles' | 'hours' | 'span') => { const [change, limit] = [changes[id], rules[id]]; return change !== null && limit !== null && Math.abs(change) >= limit }
  return [...(['miles', 'hours', 'span'] as const).filter(isMet), ...(rules.whole && status !== 'changed' ? ['whole' as const] : [])]
}
