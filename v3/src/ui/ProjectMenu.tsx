// What the project's name opens: its name, and every other project saved in this browser.
import { Ellipsis, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Card } from '../project/library.ts'
import type { Id } from '../project/types.ts'
import { deleteSaved, library, type Opened } from '../session.ts'
import { chooseFiles } from './add/adding.ts'
import { Button } from './controls/Button.tsx'
import { MenuButton } from './controls/Menu.tsx'
import { Popover } from './controls/Popover.tsx'
import { Section } from './controls/Section.tsx'
import { TextField } from './controls/TextField.tsx'
import { useField } from './details/useField.ts'
import { useProject } from './hooks.ts'
import { ask, createProject, openProject } from './projects.ts'
import { warnings } from './warnings.ts'

/** Why a project in the list did not open. */
const reasons: Partial<Record<Opened, string>> = { elsewhere: warnings.inOtherTab, newer: warnings.newer, damaged: warnings.damaged, notProject: warnings.damaged }

export function ProjectMenu({ at, onClose }: { at: DOMRect; onClose: () => void }) {
  const id = useProject((project) => project.id)
  const name = useField('Rename', [id], (project) => project.name, (draft, _, value, was) => {
    draft.name = value.trim() || was
  })
  const [cards, setCards] = useState<Card[]>([])
  const [notes, setNotes] = useState<Readonly<Record<Id, string>>>({})
  const top = useRef<HTMLDivElement>(null)
  const reload = () => library.cards().then(setCards, () => setCards([]))
  useEffect(() => {
    void reload()
  }, [])

  const open = async (other: Id) => {
    setNotes({})
    const reason = reasons[await openProject(other)]
    if (reason) setNotes({ [other]: reason })
  }
  // The one deletion that cannot be undone, so the only one that asks.
  const remove = (card: Pick<Card, 'id' | 'name'>) => ask({
    title: `Delete ${card.name}?`,
    action: 'Delete',
    async onConfirm() {
      const isDeleted = await deleteSaved(card.id).catch(() => false)
      setNotes(isDeleted ? {} : { [card.id]: warnings.inOtherTab })
      await reload()
      // The button this began with is gone.
      if (isDeleted) top.current?.querySelector('input')!.focus()
    },
  })
  const more = (card: Pick<Card, 'id' | 'name'>) => (
    <MenuButton iconOnly icon={Ellipsis} label={`More for ${card.name}`} items={[{ label: 'Delete', icon: Trash2, danger: true, onSelect: () => remove(card) }]} />
  )
  const others = cards.filter((card) => card.id !== id)
  const isSaved = others.length < cards.length

  return (
    <Popover at={at} label="Project" onClose={onClose}>
      <div ref={top} className="project">
        <TextField label="Name" hideLabel {...name} />
        {isSaved && more({ id, name: String(name.value) })}
      </div>
      <Section
        title="Projects"
        actions={
          <>
            <Button kind="quiet" onClick={() => void createProject()}>New</Button>
            <Button
              kind="quiet"
              onClick={() => {
                onClose()
                chooseFiles()
              }}
            >
              Open
            </Button>
          </>
        }
      >
        {others.length > 0 && (
          <ul className="projects">
            {others.map((card) => (
              <li key={card.id} className="project">
                <button type="button" className="row" onClick={() => void open(card.id)}>
                  <span className="row-name">{card.name}</span>
                  {notes[card.id] && <span className="project-note">{notes[card.id]}</span>}
                </button>
                {more(card)}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </Popover>
  )
}
