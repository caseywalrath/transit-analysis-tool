// The open project's link with the costing tool: what waits there, telling it what is here, and the project that its address asks for.
import { produce } from 'immer'
import { library, store } from './session.ts'
import { readFeed } from './feeds.ts'
import { feedsWanted, namesOf, projectForPair, takenOf, takePublished, type Brought } from './project/costing.ts'
import { linkRows, LINK_VERSION, waits, type CostingLink, type LinkSideRows, type PublishedLink } from './project/costingRecord.ts'
import { newId } from './project/create.ts'
import { changeLink, clearUnlinked, copyPublished, onLinkChange, readLink, readPublished } from './project/linkStore.ts'
import type { CostingPair, FileRef, Id, NetworkName, Project } from './project/types.ts'
import { createStore } from './view.ts'

/** `linkId` is of the link that was read, which tells a link that is not on this computer from one that was not read yet. */
interface Known { linkId: Id | null; link: CostingLink | null; published: PublishedLink | null }
const NOTHING: Known = { linkId: null, link: null, published: null }
export const costingLink = createStore<Known>(NOTHING)

let looks = 0
/** Reads what the costing tool says now. */
export async function look(): Promise<void> {
  const linkId = store.get().costing?.linkId
  const turn = ++looks
  if (!linkId) return costingLink.set(NOTHING)
  const [link, published] = await Promise.all([readLink(linkId), readPublished(linkId)]).catch(() => [null, null] as const)
  if (turn === looks) costingLink.set({ linkId, link, published })
}

/** Both sides as the costing tool has them now, beside what is here. Null when it has nothing in this browser. */
export function rowsFor(pair: CostingPair, { linkId, link, published }: Known): LinkSideRows[] | null {
  if (linkId !== pair.linkId || !published) return null
  const side = (name: NetworkName) => pair[name] && (link?.[name] ?? namesOf(pair[name]))
  return linkRows({ existing: side('existing'), proposed: side('proposed'), taken: takenOf(pair) }, published)
}
export const somethingWaits = (sides: LinkSideRows[] | null): boolean => !!sides?.some(({ rows }) => rows.some(waits))

/** The last project that was told of, to notice when a link has gone from it. */
let told: { id: Id; name: string; pair: CostingPair | undefined } = { id: '', name: '', pair: undefined }
let telling = Promise.resolve()
/** A copy of a linked project gets a link of its own. Undo can bring back the one it had, which leads to the same one. */
const copies = new Map<string, Id>()
function tell(): void {
  const { id, name, costing: pair } = store.get()
  const before = told
  if (id === before.id && name === before.name && pair === before.pair) return
  told = { id, name, pair }
  if (pair?.linkId !== before.pair?.linkId) void look()
  telling = telling.then(async () => {
    const left = id === before.id && before.pair?.linkId !== pair?.linkId ? before.pair : undefined
    if (left) await changeLink(left.linkId, (current) => (current?.analysis?.id === id ? null : current))
    if (pair) await tellOf({ id, name, pair })
  }).catch((error: unknown) => console.warn(error))
}
async function tellOf({ id, name, pair }: { id: Id; name: string; pair: CostingPair }): Promise<void> {
  const { linkId } = pair
  const other = (await readLink(linkId))?.analysis?.id
  if (other && other !== id && (await library.cards()).some((card) => card.id === other && card.linkId === linkId)) {
    const key = `${id}/${linkId}`
    const own = copies.get(key) ?? newId()
    copies.set(key, own)
    await copyPublished(linkId, own)
    // Which is told in turn.
    if (store.get().id === id && store.get().costing?.linkId === linkId) store.derive((draft) => { draft.costing!.linkId = own })
    return
  }
  const side = (one: NetworkName, current: CostingLink | null) => pair[one] && (current?.[one] ?? namesOf(pair[one]))
  await changeLink(linkId, (current) => ({
    version: LINK_VERSION, ...current, analysis: { id, name }, costing: current?.costing ?? pair.project,
    existing: side('existing', current), proposed: side('proposed', current), taken: takenOf(pair),
  }))
}

/** Stores and reads the feeds that are not here yet. */
async function bring(link: CostingLink, published: PublishedLink, wanted: readonly NetworkName[]): Promise<Brought> {
  const brought: Brought = {}
  for (const name of wanted) {
    const data = published[name]!.feed!
    const file: FileRef = { id: newId(), name: `${link[name]!.scenario.name}.zip`, kind: 'gtfs', bytes: data.byteLength }
    await library.addFile(file.id, data)
    const feed = await readFeed(file.id)
    if (!feed) throw new Error('A feed from the costing tool could not be read')
    brought[name] = { file, dates: feed.busiest }
  }
  return brought
}

/** Takes what the costing tool has now, as one step to undo. */
export async function updateFromCosting(): Promise<void> {
  const { id, costing: pair } = store.get()
  if (!pair) return
  const [link, published] = [await readLink(pair.linkId), await readPublished(pair.linkId)]
  if (!link || !published) return look()
  const brought = await bring(link, published, feedsWanted(pair, link, published))
  const now = store.get()
  // Another project, or none of this link any more.
  if (now.id !== id || now.costing?.linkId !== pair.linkId) return
  store.edit('Update from costing tool', (draft) => takePublished(draft, pair.linkId, link, published, brought))
}

/** The saved project of a pair, or a new one for it. Null when the costing tool has nothing for it in this browser. */
export async function projectOf(linkId: Id): Promise<{ saved: Id } | { made: Project } | null> {
  const link = await readLink(linkId)
  const cards = await library.cards()
  const linked = cards.filter((card) => card.linkId === linkId)
  // A copy that was not opened yet still names the link of the other one.
  const own = linked.find((card) => card.id === link?.analysis?.id) ?? linked[0]
  if (own) return { saved: own.id }
  const published = await readPublished(linkId)
  if (!link || !published) return null
  const brought = await bring(link, published, feedsWanted(undefined, link, published))
  const open = store.get()
  const last = cards.find(({ costingId }) => costingId === link.costing.id)
  // One that cannot be read is no reason not to start another.
  const like = open.costing?.project.id === link.costing.id ? open : last && (await library.load(last.id).catch(() => null))?.project
  return { made: produce(projectForPair(like ?? null, link), (draft) => takePublished(draft, linkId, link, published, brought)) }
}

/** Keeps both apps in step for as long as the page is open, or until what it returns is called. */
export function followCosting(): () => void {
  const looks = () => { if (store.get().costing) void look() }
  const stops = [store.subscribe(tell), onLinkChange((id) => { if (id === store.get().costing?.linkId) void look() }), () => removeEventListener('focus', looks)]
  addEventListener('focus', looks)
  void clearUnlinked().catch(() => {})
  return () => { for (const stop of stops) stop() }
}
