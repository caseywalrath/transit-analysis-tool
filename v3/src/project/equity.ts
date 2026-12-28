// The policy of a project about who bears a change, and which changes of transit routes it calls major.
import { percentChange, rulesMet, statusOf, type MajorChange, type MajorRule, type Status } from '../engines/routePairs.ts'
import type { EquityLimit } from '../engines/serviceEquity.ts'
import type { Equity, EquityGroup, EquityPolicy, RouteRuns, Study } from './types.ts'

/** What each kind of limit starts with. */
export const LIMITS: Record<EquityLimit['kind'], number> = { points: 5, ratio: 0.8 }
/** To start from, in line with what most agencies have. */
export const USUAL_POLICY: EquityPolicy = { limit: { kind: 'points', value: LIMITS.points }, major: { miles: 25, hours: 25, span: null, whole: true } }
export const policyOf = ({ equity }: Pick<Study, 'equity'>): EquityPolicy => equity ?? USUAL_POLICY
/** Changes the policy of a draft. Only one that is not the usual one is saved. */
export function setPolicy({ study }: { study: Study }, change: (policy: EquityPolicy) => void): void {
  study.equity ??= { limit: { ...USUAL_POLICY.limit }, major: { ...USUAL_POLICY.major } }
  change(study.equity)
  const { limit, major } = study.equity
  const isUsual = limit.kind === USUAL_POLICY.limit.kind && limit.value === USUAL_POLICY.limit.value && (Object.keys(USUAL_POLICY.major) as (keyof MajorChange)[]).every((rule) => major[rule] === USUAL_POLICY.major[rule])
  if (isUsual) delete study.equity
}
export const limitText = ({ kind, value }: EquityLimit): string => (kind === 'points' ? `${value} ${value === 1 ? 'point' : 'points'}` : `Ratio of ${value.toFixed(2)}`)
export const GROUP_NAMES: Record<EquityGroup, string> = { minority: 'Minority residents', lowIncome: 'Low-income residents' }
/** The share of a group among everyone of the answer, from 0 to 1, as exact as that of a hexagon. */
export const averageShare = ({ everyone, groups }: Pick<Equity, 'everyone' | 'groups'>, group: EquityGroup): number => (everyone.residents ? Number((groups[group].residents / everyone.residents).toFixed(3)) : 0)
/** Whether the map of an answer shows a hexagon. */
export const isShownFor = (output: Equity, only: EquityGroup | undefined): ((hexagon: Record<EquityGroup, number>) => boolean) => {
  if (!only) return () => true
  const least = averageShare(output, only)
  return (hexagon) => hexagon[only] >= least
}
export const LOW_INCOME: Record<Study['lowIncome'], string> = { poverty: 'In poverty', twicePoverty: 'Under twice poverty' }

export interface Change { status: Status; /** In percent. */ changes: Record<'miles' | 'hours' | 'span', number | null>; rules: MajorRule[] }
/** Several transit routes together. Their miles and trips add up, and their span is from the start of the first trip of any to the end of the last. */
export function runsTogether(all: readonly RouteRuns[]): RouteRuns | null {
  if (!all.length) return null
  const sum = (of: 'miles' | 'hours' | 'trips') => all.reduce((total, one) => total + one[of], 0)
  const timed = all.filter(({ span }) => span !== null)
  const isKnown = timed.length > 0 && timed.every(({ from }) => from !== undefined)
  const span = timed.length === 1 ? timed[0]!.span : isKnown ? Math.max(...timed.map(({ from, span: own }) => from! + own!)) - Math.min(...timed.map(({ from }) => from!)) : null
  return { miles: sum('miles'), hours: sum('hours'), trips: sum('trips'), span }
}
/** What changed about a transit route. Null for one that a network does not have. */
export function changeOf(before: RouteRuns | null, after: RouteRuns | null, major: MajorChange): Change {
  const figures = (one: RouteRuns) => [one.miles, one.hours, one.trips, one.span]
  const status = statusOf({ existing: before && '', proposed: after && '' }, before && after ? figures(before).map((value, i) => [value, figures(after)[i]!] as const) : [])
  const of = (id: 'miles' | 'hours' | 'span') => percentChange(before?.[id] ?? (before ? null : 0), after?.[id] ?? (after ? null : 0))
  const changes = { miles: of('miles'), hours: of('hours'), span: of('span') }
  return { status, changes, rules: rulesMet(status, changes, major) }
}
export const RULE_NAMES: Record<Exclude<MajorRule, 'whole'>, string> = { miles: 'Route miles', hours: 'Revenue hours', span: 'Span' }
/** Why a change is a major one, in words. Empty when it is not. */
export const majorText = ({ status, rules }: Change): string =>
  (rules.includes('whole') ? (status === 'new' ? 'New' : 'Discontinued') : rules.flatMap((rule) => (rule === 'whole' ? [] : RULE_NAMES[rule])).join(', '))
