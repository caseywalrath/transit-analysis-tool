// The database that this app and the costing tool share. Whichever comes first makes it. costingRecord.ts has what is in it.
import { openDatabase, PREFIX, type Write } from '../storage.ts'
import { costingLinkOf, publishedLinkOf, type CostingLink, type LinkChanges, type PublishedLink } from './costingRecord.ts'
import type { Id } from './types.ts'

const [LINKS, PUBLISHED, CHANGES] = ['links', 'published', 'changes'] as const
const STORES = [LINKS, PUBLISHED, CHANGES]
const CHANNEL = `${PREFIX}link`
const database = openDatabase('link', STORES)
/** Tells the other app, and other tabs. Nothing depends on it: both look again when they get the focus. */
function announce(id: Id): void {
  const channel = new BroadcastChannel(CHANNEL)
  channel.postMessage(id)
  channel.close()
}
/** Calls with the link that either app has written, until what it returns is called. */
export function onLinkChange(listener: (id: Id) => void): () => void {
  const channel = new BroadcastChannel(CHANNEL)
  channel.addEventListener('message', ({ data }: MessageEvent<Id>) => listener(data))
  return () => channel.close()
}

export const readLink = async (id: Id): Promise<CostingLink | null> => costingLinkOf(await database.get(LINKS, id))
export const readPublished = async (id: Id): Promise<PublishedLink | null> => publishedLinkOf(await database.get(PUBLISHED, id))
/** The link that names a project here, when the project does not name one. The costing tool makes such a link of what was handed to it. */
export async function findLink(projectId: Id): Promise<Id | null> {
  for (const id of await database.keys(LINKS)) if ((await readLink(id))?.analysis?.id === projectId) return id
  return null
}
/** For the costing tool, in place of what was sent before. */
export async function sendChanges(id: Id, changes: LinkChanges): Promise<void> {
  await database.write([{ store: CHANGES, key: id, value: changes }])
  announce(id)
}
/** Writes what `decide` makes of the link, which the other app may have changed since it was read. Null deletes it. */
export async function changeLink(id: Id, decide: (current: CostingLink | null) => CostingLink | null): Promise<void> {
  let isNew = false
  await database.change<unknown>(LINKS, id, (current): Write[] => {
    const known = costingLinkOf(current)
    // Written by a newer version of either app.
    if (current && !known) return []
    const next = decide(known)
    isNew = JSON.stringify(next) !== JSON.stringify(known)
    if (!isNew) return []
    return [next ? { store: LINKS, key: id, value: next } : { store: LINKS, key: id, remove: true }]
  })
  if (isNew) announce(id)
}
/** Another project here has the link, so this one gets a link of its own with the same in it. */
export async function copyPublished(from: Id, to: Id): Promise<void> {
  const published = await database.get(PUBLISHED, from)
  if (published) await database.write([{ store: PUBLISHED, key: to, value: published }])
}
/** With the project that had it. A copy of a project can still name the link of the other one. */
export async function deleteLink(id: Id, projectId: Id): Promise<void> {
  const owner = (await readLink(id))?.analysis
  if (owner && owner.id !== projectId) return
  await database.write(STORES.map((store) => ({ store, key: id, remove: true as const })))
  announce(id)
}
/** Undoing can bring back a link that is gone, so what was said about it goes later. */
export async function clearUnlinked(): Promise<void> {
  // Links last, since the costing tool may be making one.
  const kept = await Promise.all([PUBLISHED, CHANGES].map(async (store) => (await database.keys(store)).map((key) => ({ store, key }))))
  const known = new Set(await database.keys(LINKS))
  const left = kept.flat().filter(({ key }) => !known.has(key))
  if (left.length) await database.write(left.map((one) => ({ ...one, remove: true })))
}
