// A project as one file: a ZIP of project.json and the files the project uses.
import { strFromU8, strToU8, zipSync } from 'fflate'
import { OpenError, readProject } from './open.ts'
import type { Id, Project } from './types.ts'

export interface PackedFile { id: Id; bytes: Uint8Array }

export function packProject(project: Project, files: readonly PackedFile[]): Uint8Array {
  return zipSync({ 'project.json': strToU8(JSON.stringify(project)), ...Object.fromEntries(files.map(({ id, bytes }) => [`files/${id}`, bytes])) })
}

/** Reads the contents of a ZIP, or returns null when it is not a project. */
export function unpackProject(entries: readonly { name: string; bytes: Uint8Array }[]): { project: Project; files: PackedFile[] } | null {
  const contents = new Map(entries.map(({ name, bytes }) => [name, bytes]))
  const saved = contents.get('project.json')
  if (!saved) return null
  let data: unknown
  try {
    data = JSON.parse(strFromU8(saved))
  } catch {
    throw new OpenError('damaged')
  }
  const project = readProject(data)
  // One may have been missing when the project was saved. What needs it says so.
  const files = Object.keys(project.files).flatMap((id) => {
    const bytes = contents.get(`files/${id}`)
    return bytes ? [{ id, bytes }] : []
  })
  return { project, files }
}
