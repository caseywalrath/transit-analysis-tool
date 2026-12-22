// Everything that runs in the background, by name.
import { openFiles } from '../data/openFile.ts'
import { writeFile } from '../data/writeFile.ts'

export const jobs = { openFiles, writeFile }
export type Jobs = typeof jobs
