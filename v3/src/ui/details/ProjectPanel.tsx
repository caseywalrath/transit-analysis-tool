import { Ellipsis, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Card } from '../../project/library.ts'
import type { Id } from '../../project/types.ts'
import { deleteSaved, library, type Opened } from '../../session.ts'
import { view } from '../../view.ts'
import { chooseFiles } from '../add/adding.ts'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { MenuButton } from '../controls/Menu.tsx'
import { Section } from '../controls/Section.tsx'
import { TextField } from '../controls/TextField.tsx'
import { useProject } from '../hooks.ts'
import { ask, createProject, openProject } from '../projects.ts'
import { warnings } from '../warnings.ts'
import { CostSection } from './CostSection.tsx'
import { StudySections } from './StudySections.tsx'
import { useField } from './useField.ts'

/** Why a project in the list did not open. */
const reasons: Partial<Record<Opened, string>> = { elsewhere: warnings.inOtherTab, newer: warnings.newer, damaged: warnings.damaged, notProject: warnings.damaged }

/** The open project, and every one saved in this browser. */
export function ProjectPanel() {
  const id = useProject((project) => project.id)
  const openName = useProject((project) => project.name)
  const name = useField('Rename', [id], (project) => project.name, (draft, _, value, was) => {
    draft.name = value.trim() || was
  })
  const [cards, setCards] = useState<Card[]>([])
  const [notes, setNotes] = useState<Readonly<Record<Id, string>>>({})
  const reload = () => library.cards().then(setCards, () => setCards([]))
  useEffect(() => {
    void reload()
  }, [id])

  const open = async (other: Id) => {
    setNotes({})
    const opened = await openProject(other)
    const reason = reasons[opened]
    if (reason) setNotes({ [other]: reason })
    await reload()
  }
  // The one deletion that cannot be undone, so the only one that asks.
  const remove = (card: Card) => ask({
    title: `Delete ${card.name}?`,
    action: 'Delete',
    async onConfirm() {
      const isDeleted = await deleteSaved(card.id).catch(() => false)
      setNotes(isDeleted ? {} : { [card.id]: warnings.inOtherTab })
      await reload()
    },
  })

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
        <StudySections />
        <CostSection />
        <Section
          title="Projects"
          actions={
            <>
              <Button kind="quiet" onClick={() => void createProject()}>New</Button>
              <Button kind="quiet" onClick={chooseFiles}>Open</Button>
            </>
          }
        >
          {cards.length > 0 && (
            <ul>
              {cards.map((saved) => (saved.id === id ? { ...saved, name: openName } : saved)).map((card) => (
                <li key={card.id} className="project">
                  <button type="button" className={card.id === id ? 'row row-selected' : 'row'} aria-current={card.id === id || undefined} onClick={() => void open(card.id)}>
                    <span className="row-name">{card.name}</span>
                    {notes[card.id] && <span className="project-note">{notes[card.id]}</span>}
                  </button>
                  <MenuButton iconOnly icon={Ellipsis} label={`More for ${card.name}`} items={[{ label: 'Delete', icon: Trash2, danger: true, onSelect: () => remove(card) }]} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  )
}
