// Moving between projects, and the questions that come up on the way.
import type { PackedFile } from '../project/projectFile.ts'
import type { Id, Project } from '../project/types.ts'
import { openCopy, openNew, openSaved, store, type Opened } from '../session.ts'
import { createStore, mapCommands, view } from '../view.ts'
import { warnings } from './warnings.ts'

/** Why a project did not open. */
export const reasons: Partial<Record<Opened, string>> = { elsewhere: warnings.inOtherTab, newer: warnings.newer, damaged: warnings.damaged, notProject: warnings.damaged }

/** A yes-or-no question, over everything else. */
export interface Question { title: string; action: string; onConfirm: () => void }
export const asking = createStore<{ question: Question | null }>({ question: null })
export const ask = (question: Question): void => asking.set({ question })

/** Another project shares no ids with this one. */
const forget = () => view.set({ selected: [], shapes: [], preview: null, renaming: null, hover: null, menu: null })

/** Opens a project, after asking when changes to the one open now cannot be saved. */
async function change(open: (options: { discard?: boolean }) => Promise<Opened>, options = {}): Promise<Opened> {
  const opened = await open(options)
  if (opened === 'opened') forget()
  else if (opened === 'notSaved') ask({ title: `${store.get().name} is not saved`, action: 'Discard', onConfirm: () => void change(open, { discard: true }) })
  return opened
}
export const createProject = (): Promise<Opened> => change((options) => openNew(undefined, options))
export const openProject = (id: Id): Promise<Opened> => change((options) => openSaved(id, options)).catch((): Opened => 'damaged')
export const openMade = (project: Project): Promise<Opened> => change((options) => openNew(project, options))
export async function openFromFile(project: Project, files: readonly PackedFile[]): Promise<void> {
  await change((options) => openCopy(project, files, options))
  const { features, order } = store.get()
  // The map looks at the features of a project it has not seen before. Without any, there may be layers.
  if (!Object.keys(features).length) mapCommands.send({ do: 'fit', ids: order })
}
