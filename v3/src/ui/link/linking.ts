// Opening the pair that the costing tool's address asks for, updating it, and going to the costing tool.
import { linkState, look, projectOf, updateFromCosting } from '../../costingLink.ts'
import { Blocked, sendToPair } from '../../costingTool.ts'
import { isSettled } from '../../project/costingRecord.ts'
import type { CostingPair, Id, NetworkName, Project } from '../../project/types.ts'
import { store, type Opened } from '../../session.ts'
import { createStore, mapCommands, view } from '../../view.ts'
import { leaveDrawing } from '../actions.ts'
import { stopAdding } from '../add/adding.ts'
import { stopPresenting } from '../presenting.ts'
import { openMade, openProject, reasons } from '../projects.ts'
import { warnings } from '../warnings.ts'

/** `notOpened` is about another pair than the open project's. */
export interface Linking { step: 'idle' | 'opening' | 'notOpened' | 'updating' | 'notUpdated'; problem: string | null }
const IDLE: Linking = { step: 'idle', problem: null }
export const linking = createStore<Linking>(IDLE)

const isFull = (error: unknown) => error instanceof DOMException && error.name === 'QuotaExceededError'
const failed = (error: unknown): string => {
  console.error(error)
  return isFull(error) ? warnings.noRoom : warnings.linkFailed
}

/** Opens or closes the drawer. */
export function setLinkOpen(isOpen: boolean): void {
  if (linking.get().problem) linking.set(IDLE)
  if (isOpen) {
    // It shows only with Select, and leaving a tool may select what it drew, which closes it.
    leaveDrawing()
    stopAdding()
  }
  view.set({ linkOpen: isOpen, settingsOpen: false, menu: null })
}

const layersOf = ({ costing }: Project) => [costing?.existing, costing?.proposed].flatMap((side) => side?.layerId ?? [])
/** Whether something is missing there, or here. */
function isIncomplete(): boolean {
  const sides = linkState(store.get())?.sides
  return !sides || sides.some(({ problems, rows }) => problems.length > 0 || !rows.every(isSettled))
}
async function openIt(linkId: Id): Promise<string | null> {
  const found = await projectOf(linkId)
  if (!found) return warnings.notHere
  const opened: Opened = 'saved' in found ? await openProject(found.saved) : await openMade(found.made)
  if (opened !== 'opened') return reasons[opened] ?? null
  if ('made' in found) mapCommands.send({ do: 'fit', ids: layersOf(found.made) })
  return null
}
let opening = Promise.resolve()
/** One after another, since the second of two for the same pair is to find the project that the first has made. */
export const openPair = (linkId: Id): Promise<void> => opening = opening.then(() => openNext(linkId))
/** The drawer says how it goes, and stays when something is missing. */
async function openNext(linkId: Id): Promise<void> {
  stopPresenting()
  setLinkOpen(true)
  linking.set({ step: 'opening', problem: null })
  const problem = await openIt(linkId).catch(failed)
  await look()
  linking.set(problem ? { step: 'notOpened', problem } : IDLE)
  if (!problem && !isIncomplete()) view.set({ linkOpen: false })
}

export async function updatePair(): Promise<void> {
  linking.set({ step: 'updating', problem: null })
  const problem = await updateFromCosting().then(() => null, failed)
  linking.set(problem ? { step: 'notUpdated', problem } : IDLE)
}
/** Sends what differs here, and opens the costing tool on it. */
export async function sendPair(): Promise<void> {
  const problem = await sendToPair(store.get()).then(() => null, (error: unknown) => error instanceof Blocked ? warnings.tabBlocked : isFull(error) ? warnings.noRoom : (console.error(error), warnings.notSent))
  linking.set(problem ? { step: 'notUpdated', problem } : IDLE)
}

const ASKED = /^#costing=(.+)$/
/** Opens the pair in the address, now and whenever the costing tool sends another one to this tab. */
export function followAddress(): void {
  // The costing tool finds this tab by its name.
  window.name = 'transit-analysis-tool'
  const read = () => {
    const asked = ASKED.exec(location.hash)?.[1]
    if (!asked) return
    // A reload is not another visit.
    history.replaceState(null, '', location.pathname + location.search)
    void openPair(decodeURIComponent(asked))
  }
  addEventListener('hashchange', read)
  read()
}

const TAB = 'transit-costing-tool'
/** Opens the costing tool where something is dealt with. */
export function openCostingAt(tab: 'route' | 'blocking' | 'costing', pair: CostingPair, name: NetworkName, routeId?: string): void {
  const { scenario, tripProfile } = pair[name]!
  const place = new URLSearchParams({ open: tab, project: pair.project.id, scenario: scenario.id, profile: tripProfile.id, ...(routeId && { route: routeId }) })
  const opened = window.open(`/transit-costing-tool/#${place.toString()}`, TAB)
  opened?.focus()
  if (!opened) linking.set({ step: 'notUpdated', problem: warnings.tabBlocked })
}
