// Everything that runs in the background, by name.
import { countIn, findArea } from '../data/near.ts'
import { areaProfile, coverage, reach } from '../data/answers.ts'
import { openFiles } from '../data/openFile.ts'
import { writeFile } from '../data/writeFile.ts'

export const jobs = { openFiles, writeFile, findArea, countIn, areaProfile, coverage, reach }
export type Jobs = typeof jobs
