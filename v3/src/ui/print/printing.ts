import { resultHidden } from '../../project/studyAreas.ts'
// Pages for the browser's own print window, where a PDF is one of the printers.
import { sheetsOf, type Sheet } from './sheets.ts'
import { store } from '../../session.ts'
import type { Id, Project, Result } from '../../project/types.ts'
import { createStore, mapCommands, view } from '../../view.ts'

export type Page = { kind: 'map'; picture: string; results: readonly Result[] } | { kind: 'sheets'; sheets: readonly Sheet[] }
interface Printing {
  /** What is being made. `share` is null while its length is unknown. */
  work: { title: string; share: number | null } | null
  page: Page | null
  failed: boolean
}
export const printing = createStore<Printing>({ work: null, page: null, failed: false })
/** The place of the map on the page, in pixels of a printed page: 96 to an inch. */
export const MAP_PLACE = { width: 636, height: 560 }

let current: AbortController | null = null
export function stopPrinting(): void {
  current?.abort()
  current = null
  printing.set({ work: null })
}
async function make(title: string, work: (signal: AbortSignal) => Promise<Page>): Promise<void> {
  if (printing.get().work) return
  // A browser that never said that its print window closed.
  donePrinting()
  const { signal } = (current = new AbortController())
  printing.set({ work: { title, share: null }, failed: false })
  try {
    const page = await work(signal)
    if (!signal.aborted) printing.set({ page })
    else release(page)
  } catch (error) {
    if (signal.aborted) return
    console.warn(error)
    printing.set({ failed: true })
  } finally {
    if (!signal.aborted) printing.set({ work: null })
  }
}
const release = (page: Page) => { for (const address of page.kind === 'map' ? [page.picture] : page.sheets.map(({ picture }) => picture)) if (address) URL.revokeObjectURL(address) }
/** Once the print window has closed. */
export function donePrinting(): void {
  const { page } = printing.get()
  if (page) release(page)
  printing.set({ page: null })
}

/** The selected result, otherwise all that show on the map. */
export function resultsMeant(project: Project, selected: readonly Id[]): Result[] {
  const { results, order } = project
  const chosen = selected.flatMap((id) => (results[id]?.output ? [results[id]] : []))
  return chosen.length === 1 ? chosen : order.flatMap((id) => (results[id]?.output && !resultHidden(project, results[id]) ? [results[id]] : []))
}
export const printMap = (): Promise<void> => make('Print or PDF', async () => {
  const picture = await new Promise<Blob | null>((give) => mapCommands.send({ do: 'picture', place: MAP_PLACE, give }))
  if (!picture) throw new Error('No picture')
  return { kind: 'map', picture: URL.createObjectURL(picture), results: resultsMeant(store.get(), view.get().selected) }
})
export const printSheets = (keys: readonly string[]): Promise<void> => make('Route sheets', async (signal) => {
  const sheets = await sheetsOf(store.get(), keys, signal)
  if (!sheets.length && !signal.aborted) throw new Error('No transit routes')
  const pictures: string[] = sheets.map(() => '')
  // One that fails stops the rest as well.
  const drawing = new AbortController()
  await new Promise<void>((resolve, reject) => {
    let left = sheets.length
    signal.addEventListener('abort', () => { drawing.abort(); resolve() })
    if (!left || signal.aborted) return resolve()
    mapCommands.send({
      do: 'routeMaps', routes: sheets.map(({ alone }) => alone), signal: drawing.signal,
      give: (at, picture) => {
        if (!picture) {
          drawing.abort()
          for (const address of pictures) if (address) URL.revokeObjectURL(address)
          return reject(new Error('No picture'))
        }
        pictures[at] = URL.createObjectURL(picture)
        left--
        printing.set({ work: { title: 'Route sheets', share: 1 - left / sheets.length } })
        if (!left) resolve()
      },
    })
  })
  return { kind: 'sheets', sheets: sheets.map((sheet, i) => ({ ...sheet, picture: pictures[i]! })) }
})
