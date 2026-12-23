// Timetables from the public catalog.
import type { Listed } from '../../data/catalog.ts'
import { createStore } from '../../view.ts'
import { run } from '../../worker/run.ts'
import { addDownload } from './adding.ts'

/** The last day of each timetable that was looked at, by its id in the catalog. Null when that is not known. */
export const ends = createStore<Record<string, string | null>>({})
const asked = new Set<string>()
export function wantEnd({ id, url }: Listed): void {
  if (asked.has(id)) return
  asked.add(id)
  run('timetableEnd', { url }).then((end) => ends.set({ [id]: end }), () => { asked.delete(id) })
}
export const addTimetable = ({ id, agency, url, license }: Listed): Promise<void> => addDownload(agency, { id, ...(license && { license }) }, () => run('downloadTimetable', { url }, { slot: 'openFiles' }))
