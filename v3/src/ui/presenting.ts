// Showing only the map, for a meeting.
import { view } from '../view.ts'
import { leaveDrawing } from './actions.ts'
import { stopAdding } from './add/adding.ts'

export function startPresenting(): void {
  leaveDrawing()
  stopAdding()
  view.set({ presenting: true, menu: null, hover: null, handle: null })
}
export const stopPresenting = (): void => view.set({ presenting: false })
