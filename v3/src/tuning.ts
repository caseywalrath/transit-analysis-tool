// Takes the densities of the ratings from what a network runs at midday on a weekday, when someone asks for it.
import { middayOf, questionOf } from './analyses/index.ts'
import { tunedTo } from './engines/tuning.ts'
import { limitsOf } from './project/assumptions.ts'
import { chosenRoutes, hasTwoNetworks, networkMeant } from './project/routes.ts'
import { applyTuned } from './project/supportedSets.ts'
import type { Id, NetworkName, Project, RouteReach, RouteReachResult } from './project/types.ts'
import { store } from './session.ts'
import { createStore } from './view.ts'
import { isCanceled } from './worker/client.ts'
import { run } from './worker/run.ts'

/** The network of a project that is being read, or the one that could not be. */
export const tuning = createStore<{ of: Id | null; working: NetworkName | null; problem: NetworkName | null }>({ of: null, working: null, problem: null })
let stop: AbortController | null = null

/** The feed that all of it comes from, or the network. */
function nameOf(project: Project, network: NetworkName): string {
  const { drawn, feeds } = chosenRoutes(project, 'all', networkMeant(project, network))
  return !drawn.length && feeds.length === 1 ? project.layers[feeds[0]!.layerId]!.name : `${hasTwoNetworks(project) ? network : 'this'} network`
}
/** Longer than any route, so that only the ways without stops are apart. */
const WHOLE_MI = 10_000
/** All of it, wherever the study area is. */
function tuningQuestion(project: Project, network: NetworkName) {
  const inputs: RouteReachResult['inputs'] = { routes: 'all', ...(network === 'existing' && { network }), minutes: 45, day: 'weekday', time: middayOf(project.study), segments: { leastMi: WHOLE_MI } }
  return questionOf(project, { kind: 'routeReach', inputs } as RouteReachResult)
}
const runningIn = ({ routes }: RouteReach) => routes.map(({ density = 0, every, segments }) => {
  const all = segments?.all ?? []
  const milesOf = (some: typeof all) => some.reduce((sum, { from, to }) => sum + to - from, 0)
  return { density, every, gaps: milesOf(all.filter(({ supports }) => supports === null)) / Math.max(milesOf(all), 0.01) }
})

export function stopTuning(): void {
  stop?.abort()
  stop = null
  tuning.set({ working: null, problem: null })
}
export async function tuneTo(network: NetworkName): Promise<void> {
  stopTuning()
  const project = store.get()
  const question = tuningQuestion(project, network)
  if (!question) return
  const own = stop = new AbortController()
  tuning.set({ of: project.id, working: network })
  try {
    const answer = await run('routeReach', question as Parameters<typeof run<'routeReach'>>[1], { signal: own.signal })
    if (stop !== own) return
    const output = 'output' in answer ? answer.output : null
    const isCounted = output && output.counts.residents.value !== null && output.counts.jobs.value !== null
    if (isCounted && store.get().id === project.id) store.edit('Tune supported service', (draft) => applyTuned(draft, nameOf(project, network), tunedTo(runningIn(output), limitsOf(draft.study))))
    tuning.set({ working: null, problem: isCounted ? null : network })
  } catch (error) {
    if (stop !== own || isCanceled(error)) return
    tuning.set({ working: null, problem: network })
  }
}
