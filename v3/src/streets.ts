// The legs that are waiting for streets, in the open project and in the drawing in progress.
import { wayBetween } from './data/streetRouting.ts'
import { followLegs, followProject } from './project/pendingLegs.ts'
import { store } from './session.ts'
import { view } from './view.ts'

export const streets = followLegs((from, to) => wayBetween(from, to), (status) => view.set({ streets: status }))
followProject(streets, store)
