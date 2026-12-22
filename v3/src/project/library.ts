// Every project saved in this browser, and the files they use.
import { openDatabase, type Write } from '../storage.ts'
import { readProject } from './open.ts'
import type { Id, Project } from './types.ts'

/** What the project list shows, kept apart so listing does not load every project. */
export interface Card { id: Id; name: string; savedAt: number; fileIds: Id[] }
/** `writer` is the page that saved it, to tell its own later copy from another tab's work. */
interface Saved { revision: number; project: Project; writer?: string }
interface StoredFile { id: Id; addedAt: number; data: Blob | ArrayBuffer }

/** Another tab saved this project since it was opened here. */
export class SavedElsewhere extends Error {
  constructor() { super('Saved elsewhere'); this.name = 'SavedElsewhere' }
}

const DAY_MS = 86_400_000

export interface Library {
  cards: () => Promise<Card[]>
  load: (id: Id) => Promise<{ project: Project; revision: number; writer?: string } | null>
  /** Saves over `revision`, the one last loaded or saved here (0 if never), and returns the new one. */
  save: (project: Project, revision: number, writer?: string) => Promise<number>
  remove: (id: Id) => Promise<void>
  addFile: (id: Id, data: Blob | ArrayBuffer) => Promise<void>
  readFile: (id: Id) => Promise<Blob | ArrayBuffer | null>
  /** Deletes files no saved project uses. New files are kept for a day, since a tab may not have saved the project yet. */
  clearUnusedFiles: () => Promise<void>
}

export function openLibrary(): Library {
  const projects = openDatabase('projects', ['projects', 'cards'])
  const files = openDatabase('files', ['files'])
  const cards = async () => (await projects.all<Card>('cards')).sort((a, b) => b.savedAt - a.savedAt)

  return {
    cards,
    async load(id) {
      const saved = await projects.get<Saved>('projects', id)
      return saved ? { ...saved, project: readProject(saved.project) } : null
    },
    async save(project, revision, writer) {
      let conflict = false
      await projects.change<Saved>('projects', project.id, (current): Write[] => {
        conflict = (current?.revision ?? 0) !== revision
        if (conflict) return []
        const card: Card = { id: project.id, name: project.name, savedAt: Date.now(), fileIds: Object.keys(project.files) }
        return [
          { store: 'projects', key: project.id, value: { revision: revision + 1, project, ...(writer && { writer }) } satisfies Saved },
          { store: 'cards', key: project.id, value: card },
        ]
      })
      if (conflict) throw new SavedElsewhere()
      return revision + 1
    },
    remove: (id) => projects.write([{ store: 'projects', key: id, remove: true }, { store: 'cards', key: id, remove: true }]),
    addFile: (id, data) => files.write([{ store: 'files', key: id, value: { id, addedAt: Date.now(), data } satisfies StoredFile }]),
    readFile: async (id) => (await files.get<StoredFile>('files', id))?.data ?? null,
    async clearUnusedFiles() {
      const used = new Set((await cards()).flatMap(({ fileIds }) => fileIds))
      const unused = (await files.keys('files')).filter((id) => !used.has(id))
      for (const id of unused) {
        const file = await files.get<StoredFile>('files', id)
        if (file && Date.now() - file.addedAt > DAY_MS) await files.write([{ store: 'files', key: id, remove: true }])
      }
    },
  }
}
