// Everything that runs in the background, by name.
import { countIn, findWalkArea } from '../data/near.ts'
import { openFiles } from '../data/openFile.ts'
import { writeFile } from '../data/writeFile.ts'

export const jobs = { openFiles, writeFile, findWalkArea, countIn }
export type Jobs = typeof jobs
