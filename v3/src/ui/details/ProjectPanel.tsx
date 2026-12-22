import { Ellipsis, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Card } from '../../project/library.ts'
import type { Id } from '../../project/types.ts'
import { deleteSaved, library, openNew, openSaved, type Opened } from '../../session.ts'
import { view } from '../../view.ts'
import { Button } from '../controls/Button.tsx'
import { Dialog } from '../controls/Dialog.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { MenuButton } from '../controls/Menu.tsx'
import { Section } from '../controls/Section.tsx'
import { TextField } from '../controls/TextField.tsx'
import { useProject } from '../hooks.ts'
import { warnings } from '../warnings.ts'
import { CostSection } from './CostSection.tsx'
import { useField } from './useField.ts'

/** Another project shares no ids with this one. */
const forget = () => view.set({ selected: [], renaming: null, hover: null, menu: null })

/** Why a project in the list did not open. */
const reasons: Partial<Record<Opened, string>> = { elsewhere: warnings.inOtherTab, newer: warnings.newer, damaged: warnings.damaged, notProject: warnings.damaged }

/** The open project, and the others saved in this browser. */
export function ProjectPanel() {
  const id = useProject((project) => project.id)
  const openName = useProject((project) => project.name)
  const name = useField('Rename', [id], (project) => project.name, (draft, _, value, was) => {
    draft.name = value.trim() || was
  })
  const [cards, setCards] = useState<Card[]>([])
  const [doomed, setDoomed] = useState<Card | null>(null)
  /** Opens what was asked for after all, giving up changes that cannot be saved. */
  const [discard, setDiscard] = useState<(() => void) | null>(null)
  const [notes, setNotes] = useState<Readonly<Record<Id, string>>>({})
  const reload = () => library.cards().then(setCards, () => setCards([]))
  useEffect(() => {
    void reload()
  }, [id])

  const open = async (other: Id, options = {}) => {
    setDiscard(null)
    setNotes({})
    const opened = await openSaved(other, options).catch((): Opened => 'damaged')
    if (opened === 'opened') return forget()
    if (opened === 'notSaved') return setDiscard(() => () => void open(other, { discard: true }))
    setNotes({ [other]: reasons[opened] ?? '' })
    await reload()
  }
  const create = async (options = {}) => {
    setDiscard(null)
    if (await openNew(undefined, options) === 'opened') forget()
    else setDiscard(() => () => void create({ discard: true }))
  }
  // The one deletion that cannot be undone, so the only one that asks.
  const remove = async (other: Id) => {
    setDoomed(null)
    const isDeleted = await deleteSaved(other).catch(() => false)
    setNotes(isDeleted ? {} : { [other]: warnings.inOtherTab })
    await reload()
  }
  const others = cards.filter((card) => card.id !== id)

  return (
    <>
      <div className="details-head">
        <h2>Project</h2>
        <IconButton icon={X} label="Close" onClick={() => view.set({ projectOpen: false })} />
      </div>
      <div className="details-body">
        <div className="c-section">
          <TextField label="Name" {...name} />
        </div>
        <CostSection />
        {others.length > 0 && (
          <Section title="Projects">
            <ul>
              {others.map((card) => (
                <li key={card.id} className="project">
                  <button type="button" className="row" onClick={() => void open(card.id)}>
                    <span className="row-name">{card.name}</span>
                    {notes[card.id] && <span className="project-note">{notes[card.id]}</span>}
                  </button>
                  <MenuButton iconOnly icon={Ellipsis} label={`More for ${card.name}`} items={[{ label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDoomed(card) }]} />
                </li>
              ))}
            </ul>
          </Section>
        )}
        <div className="c-section">
          <Button onClick={() => void create()}>New project</Button>
        </div>
      </div>
      {doomed && <Confirm title={`Delete ${doomed.name}?`} action="Delete" onConfirm={() => void remove(doomed.id)} onClose={() => setDoomed(null)} />}
      {discard && <Confirm title={`${openName} is not saved`} action="Discard" onConfirm={discard} onClose={() => setDiscard(null)} />}
    </>
  )
}

function Confirm({ title, action, onConfirm, onClose }: { title: string; action: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button kind="danger" onClick={onConfirm}>{action}</Button>
        </>
      }
    />
  )
}
