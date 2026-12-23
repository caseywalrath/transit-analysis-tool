// Everything that runs in the background, by name.
import { countIn, findArea } from '../data/near.ts'
import { areaProfile, coverage, reach } from '../data/answers.ts'
import { cost } from '../data/costs.ts'
import { copyRoute, feedFigures, readFeed } from '../data/feeds.ts'
import { openFiles } from '../data/openFile.ts'
import { stops } from '../data/stops.ts'
import { writeFile } from '../data/writeFile.ts'

export const jobs = { openFiles, readFeed, feedFigures, copyRoute, writeFile, findArea, countIn, areaProfile, coverage, reach, cost, stops }
export type Jobs = typeof jobs
