// The pair that both repositories test with, in the shared database of this page. Import it after fakeDb.ts and fakeWorker.ts.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { strToU8, zipSync } from 'fflate'
import { projectOf } from '../../src/costingLink.ts'
import type { CostingLink, PublishedLink } from '../../src/project/costingRecord.ts'
import type { Project } from '../../src/project/types.ts'
import { openDatabase } from '../../src/storage.ts'

Object.assign(globalThis, { window: globalThis, addEventListener: () => {}, removeEventListener: () => {}, sessionStorage: { getItem: () => null, setItem: () => {} }, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, length: 0 } })

export const { id: LINK, link: LINKED, published: PAIR } = JSON.parse(readFileSync(new URL('costing-link/pair.json', import.meta.url), 'utf8')) as { id: string; link: CostingLink; published: PublishedLink }
/** The file has each feed as its texts, so that it can be read. */
export const zipped = (feed: unknown) => { const data = zipSync(Object.fromEntries(Object.entries(feed as Record<string, string>).map(([name, text]) => [name, strToU8(text)]))); return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer }
export const withoutBlocks = (feed: unknown): Record<string, string> => {
  const { 'trips.txt': trips, ...rest } = feed as Record<string, string>
  const rows = trips!.trim().split('\n').map((row) => row.split(','))
  const at = rows[0]!.indexOf('block_id')
  return { ...rest, 'trips.txt': rows.map((row) => row.toSpliced(at, 1).join(',')).join('\n') }
}
export const published = (): PublishedLink => structuredClone({ ...PAIR, existing: { ...PAIR.existing!, feed: zipped(PAIR.existing!.feed) }, proposed: { ...PAIR.proposed!, feed: zipped(PAIR.proposed!.feed) } })
export const database = openDatabase('link', ['links', 'published', 'changes'])
export const put = (id: string, link: CostingLink, what: PublishedLink) => database.write([{ store: 'links', key: id, value: link }, { store: 'published', key: id, value: what }])
export const linkAt = (id: string) => database.get<CostingLink>('links', id)
/** Everything that follows a change has run. */
export const settled = () => new Promise((resolve) => { setTimeout(resolve, 30) })
export const made = async (id = LINK): Promise<Project> => { const found = await projectOf(id); assert.ok(found && 'made' in found); return found.made }
