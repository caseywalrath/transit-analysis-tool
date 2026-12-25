// Every project saved in this browser, and the files they use.
import { openDatabase, type Write } from '../storage.ts'
import { isOlder, readProject } from './open.ts'
import type { Id, Project } from './types.ts'

/** What the project list shows, kept apart so listing does not load every project. */
export interface Card {
  id: Id
  name: string
  savedAt: number
  fileIds: Id[]
  /** Of its link with the costing tool, and of the project there. */
  linkId?: Id
  costingId?: string
}
/** `writer` is the page that saved it, to tell its own later copy from another tab's work. */
interface Saved { revision: number; project: Project; writer?: string }
/** Beside each file no project uses: when that was first noticed. */
const SINCE = 'since:'

/** Another tab saved this project since it was opened here. */
export class SavedElsewhere extends Error {
  constructor() { super('Saved elsewhere'); this.name = 'SavedElsewhere' }
}

const DAY_MS = 86_400_000

export interface Library {
  cards: () => Promise<Card[]>
  /** `older` is what was saved, when that was in an older format. */
  load: (id: Id) => Promise<{ project: Project; revision: number; writer?: string; older?: Project } | null>
  /** Saves over `revision`, the one last loaded or saved here (0 if never), and returns the new one. */
  save: (project: Project, revision: number, writer?: string) => Promise<number>
  remove: (id: Id) => Promise<void>
  addFile: (id: Id, data: Blob | ArrayBuffer) => Promise<void>
  readFile: (id: Id) => Promise<Blob | ArrayBuffer | null>
  /** Deletes files no saved project has used for a day. Until then undo can bring back what used them. */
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
      return saved ? { ...saved, project: readProject(saved.project), ...(isOlder(saved.project) && { older: saved.project }) } : null
    },
    async save(project, revision, writer) {
      let conflict = false
      await projects.change<Saved>('projects', project.id, (current): Write[] => {
        conflict = (current?.revision ?? 0) !== revision
        if (conflict) return []
        const card: Card = { id: project.id, name: project.name, savedAt: Date.now(), fileIds: Object.keys(project.files), ...(project.costing && { linkId: project.costing.linkId, costingId: project.costing.project.id }) }
        return [
          { store: 'projects', key: project.id, value: { revision: revision + 1, project, ...(writer && { writer }) } satisfies Saved },
          { store: 'cards', key: project.id, value: card },
        ]
      })
      if (conflict) throw new SavedElsewhere()
      return revision + 1
    },
    remove: (id) => projects.write([{ store: 'projects', key: id, remove: true }, { store: 'cards', key: id, remove: true }]),
    addFile: (id, data) => files.write([{ store: 'files', key: id, value: data }]),
    readFile: async (id) => await files.get<Blob | ArrayBuffer>('files', id) ?? null,
    async clearUnusedFiles() {
      const used = new Set((await cards()).flatMap(({ fileIds }) => fileIds))
      const keys = await files.keys('files')
      for (const id of keys.filter((key) => !key.startsWith(SINCE))) {
        const mark = { store: 'files', key: SINCE + id }
        const since = await files.get<number>('files', mark.key)
        if (used.has(id)) { if (since !== undefined) await files.write([{ ...mark, remove: true }]) }
        else if (since === undefined) await files.write([{ ...mark, value: Date.now() }])
        else if (Date.now() - since > DAY_MS) await files.write([{ store: 'files', key: id, remove: true }, { ...mark, remove: true }])
      }
    },
  }
}
