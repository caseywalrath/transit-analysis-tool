// Passes transit routes to the costing tool (caseywalrath/transit-costing-tool). Both are published at one address, so they share this
// browser's storage: what is left here is read when the costing tool opens, and removed there once its import window closes. What a
// handoff holds is agreed in the costing tool's Decision 0098. Change it in both at once, with a new `version`.
import { linkState } from './costingLink.ts'
import { routeIdsOf } from './engines/gtfs/write.ts'
import { dashed } from './format.ts'
import { drawnMark } from './project/costingChanges.ts'
import { LINK_VERSION, type Named, type SentName, type SentSide } from './project/costingRecord.ts'
import { newId } from './project/create.ts'
import { feedOut } from './project/gtfsOut.ts'
import { sendChanges } from './project/linkStore.ts'
import type { NetworkName, Project, TransitRoute } from './project/types.ts'
import { openDatabase } from './storage.ts'
import { run } from './worker/run.ts'

const PAGE = '/transit-costing-tool/'
const SENT = 'sent'
const sent = openDatabase('costing', [SENT])

export interface Handoff {
  version: 1
  /** Of the project. */
  name: string
  /** A GTFS file, zipped. */
  feed: ArrayBuffer
  /** A feed only has dates, which cannot say how many days of each kind someone counts in a year. */
  annualDays: { weekday: number; saturday: number; sunday: number }
  /** For a link between the two projects, and which transit route of the feed is which here. Left out by a project that has a link. */
  analysis?: Named
  routes?: SentName[]
}

/** The browser opened no tab. */
export class Blocked extends Error {
  constructor() { super('Blocked'); this.name = 'Blocked' }
}

const dateText = (date: Date) => dashed(`${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`)
async function feedOf(project: Project, routes: readonly TransitRoute[], now: Date): Promise<ArrayBuffer> {
  const agency = { name: project.name, url: '', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }
  const year = { start: dateText(now), end: dateText(new Date(now.getFullYear() + 1, now.getMonth(), now.getDate() - 1)) }
  return (await run('writeFile', { format: 'gtfs', feed: feedOut(project, routes, { ...agency, ...year }) })).arrayBuffer()
}
function namesOf(project: Project, routes: readonly TransitRoute[]): SentName[] {
  const ids = routeIdsOf(routes)
  return routes.map((route, i) => ({ id: ids[i]!, from: route.id, mark: drawnMark(project, route), number: route.number, name: route.name }))
}

export async function handoffOf(project: Project, routes: readonly TransitRoute[], now = new Date()): Promise<Handoff> {
  const { weekday, saturday, sunday } = project.study.cost.days
  return {
    version: 1, name: project.name, feed: await feedOf(project, routes, now), annualDays: { weekday: Math.round(weekday), saturday: Math.round(saturday), sunday: Math.round(sunday) },
    ...(!linkState(project) && { analysis: { id: project.id, name: project.name }, routes: namesOf(project, routes) }),
  }
}

/** Opens the costing tool at what `prepare` has left for it. Call it right at a click: browsers open no tab later. */
async function open(prepare: () => Promise<string>): Promise<void> {
  // By name, so that the tab of the last time is used again. The costing tool can only be changed in one tab at a time.
  const tab = window.open('', 'transit-costing-tool')
  if (!tab) throw new Blocked()
  let isNew = false
  // Unreadable when that tab has since gone to another site.
  try { isNew = tab.location.href === 'about:blank' } catch { /* Not new. */ }
  try {
    tab.location.href = `${PAGE}#${await prepare()}`
    tab.focus()
  } catch (error) {
    if (isNew) tab.close()
    throw error
  }
}

/** Hands transit routes over as a project of their own. */
export const openInCosting = (project: Project, routes: readonly TransitRoute[]): Promise<void> => open(async () => {
  const handoff = await handoffOf(project, routes)
  const id = newId()
  const before = await sent.keys(SENT)
  await sent.write([...before.map((key) => ({ store: SENT, key, remove: true as const })), { store: SENT, key: id, value: handoff }])
  return `analysis=${id}`
})

/** Sends what was changed and drawn here to the pair that the project is linked with, for someone to go through there. */
export const sendToPair = (project: Project): Promise<void> => open(async () => {
  const { pair, changes } = linkState(project)!
  const sideOf = async (name: NetworkName): Promise<SentSide | null> => {
    const own = changes[name]
    if (!own || !(own.routes.length || own.drawn.length)) return null
    const drawn = own.drawn.map(({ from }) => project.transitRoutes[from]!)
    return { routes: own.routes, drawn: namesOf(project, drawn), feed: drawn.length ? await feedOf(project, drawn, new Date()) : null }
  }
  await sendChanges(pair.linkId, { version: LINK_VERSION, id: newId(), existing: await sideOf('existing'), proposed: await sideOf('proposed') })
  return `changes=${encodeURIComponent(pair.linkId)}`
})
