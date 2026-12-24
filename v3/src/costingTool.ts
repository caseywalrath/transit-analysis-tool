// Passes transit routes to the costing tool (caseywalrath/transit-costing-tool). Both are published at one address, so they share this
// browser's storage: what is left here is read when the costing tool opens, and removed there once its import window closes. What a
// handoff holds is agreed in the costing tool's Decision 0098. Change it in both at once, with a new `version`.
import { dashed } from './format.ts'
import { newId } from './project/create.ts'
import { feedOut } from './project/gtfsOut.ts'
import type { Project, TransitRoute } from './project/types.ts'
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
}

/** The browser opened no tab. */
export class Blocked extends Error {
  constructor() { super('Blocked'); this.name = 'Blocked' }
}

const dateText = (date: Date) => dashed(`${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`)

export async function handoffOf(project: Project, routes: readonly TransitRoute[], now = new Date()): Promise<Handoff> {
  const agency = { name: project.name, url: '', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }
  const year = { start: dateText(now), end: dateText(new Date(now.getFullYear() + 1, now.getMonth(), now.getDate() - 1)) }
  const feed = await run('writeFile', { format: 'gtfs', feed: feedOut(project, routes, { ...agency, ...year }) })
  const { weekday, saturday, sunday } = project.study.cost.days
  return { version: 1, name: project.name, feed: await feed.arrayBuffer(), annualDays: { weekday: Math.round(weekday), saturday: Math.round(saturday), sunday: Math.round(sunday) } }
}

/** Call it right at a click: browsers open no tab later. */
export async function openInCosting(project: Project, routes: readonly TransitRoute[]): Promise<void> {
  // By name, so that the tab of the last time is used again. The costing tool can only be changed in one tab at a time.
  const tab = window.open('', 'transit-costing-tool')
  if (!tab) throw new Blocked()
  let isNew = false
  // Unreadable when that tab has since gone to another site.
  try { isNew = tab.location.href === 'about:blank' } catch { /* Not new. */ }
  try {
    const handoff = await handoffOf(project, routes)
    const id = newId()
    const before = await sent.keys(SENT)
    await sent.write([...before.map((key) => ({ store: SENT, key, remove: true as const })), { store: SENT, key: id, value: handoff }])
    tab.location.href = `${PAGE}#analysis=${id}`
    tab.focus()
  } catch (error) {
    if (isNew) tab.close()
    throw error
  }
}
