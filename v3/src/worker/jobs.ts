// Everything that runs in the background, by name.
import { adaArea, adaCorridors, adaTimes } from '../data/adaArea.ts'
import { countIn, findArea } from '../data/near.ts'
import { areaProfile, coverage, fetchAhead, reach } from '../data/answers.ts'
import { downloadTimetable, timetableEnd, timetablesNamed, timetablesNear } from '../data/catalog.ts'
import { commutes as flows } from '../data/connections.ts'
import { cost } from '../data/costs.ts'
import { demand } from '../data/demand.ts'
import { equity } from '../data/equity.ts'
import { copyRoute, feedFigures, feedTimetable, readFeed, releaseFeeds } from '../data/feeds.ts'
import { frequency } from '../data/frequency.ts'
import { openFiles } from '../data/openFile.ts'
import { commingling } from '../data/commingling.ts'
import { microtransit, simulatedDay } from '../data/microtransit.ts'
import { paratransit } from '../data/paratransit.ts'
import { findPlaces } from '../data/places.ts'
import { ridership } from '../data/ridership.ts'
import { routeReach } from '../data/routeReach.ts'
import { stopDetails, stops } from '../data/stops.ts'
import { times } from '../data/times.ts'
import { writeFile } from '../data/writeFile.ts'

export const jobs = { openFiles, readFeed, releaseFeeds, feedFigures, feedTimetable, copyRoute, writeFile, findPlaces, timetablesNear, timetablesNamed, timetableEnd, downloadTimetable, findArea, countIn, fetchAhead, flows, adaArea, adaTimes, adaCorridors, paratransit, microtransit, simulatedDay, commingling, areaProfile, coverage, reach, equity, demand, routeReach, times, frequency, cost, ridership, stops, stopDetails }
export type Jobs = typeof jobs
