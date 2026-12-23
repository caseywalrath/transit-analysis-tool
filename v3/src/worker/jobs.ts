// Everything that runs in the background, by name.
import { countIn, findArea } from '../data/near.ts'
import { areaProfile, coverage, reach } from '../data/answers.ts'
import { downloadTimetable, timetableEnd, timetablesNear } from '../data/catalog.ts'
import { cost } from '../data/costs.ts'
import { demand } from '../data/demand.ts'
import { equity } from '../data/equity.ts'
import { copyRoute, feedFigures, readFeed } from '../data/feeds.ts'
import { frequency } from '../data/frequency.ts'
import { openFiles } from '../data/openFile.ts'
import { findPlaces } from '../data/places.ts'
import { ridership } from '../data/ridership.ts'
import { routeScores } from '../data/routeScores.ts'
import { stops } from '../data/stops.ts'
import { times } from '../data/times.ts'
import { writeFile } from '../data/writeFile.ts'

export const jobs = { openFiles, readFeed, feedFigures, copyRoute, writeFile, findPlaces, timetablesNear, timetableEnd, downloadTimetable, findArea, countIn, areaProfile, coverage, reach, equity, demand, routeScores, times, frequency, cost, ridership, stops }
export type Jobs = typeof jobs
