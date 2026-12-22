import { Ellipsis, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Card } from '../../project/library.ts'
import type { Id } from '../../project/types.ts'
import { library, openNew, openSaved } from '../../session.ts'
import { view } from '../../view.ts'
import { Button } from '../controls/Button.tsx'
import { Dialog } from '../controls/Dialog.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { MenuButton } from '../controls/Menu.tsx'
import { Section } from '../controls/Section.tsx'
import { TextField } from '../controls/TextField.tsx'
import { useProject } from '../hooks.ts'
import { useField } from './useField.ts'

/** Another project shares no ids with this one. */
const forget = () => view.set({ selected: [], renaming: null, hover: null, menu: null })

/** The open project, and the others saved in this browser. */
export function ProjectPanel() {
  const id = useProject((project) => project.id)
  const name = useField('Rename', [id], (project) => project.name, (draft, _, value, was) => {
    draft.name = value.trim() || was
  })
  const [cards, setCards] = useState<Card[]>([])
  const [doomed, setDoomed] = useState<Card | null>(null)
  const [busy, setBusy] = useState<ReadonlySet<Id>>(new Set())
  const reload = () => library.cards().then(setCards, () => setCards([]))
  useEffect(() => {
    void reload()
  }, [id])

  const open = async (other: Id) => {
    if (await openSaved(other)) return forget()
    setBusy(new Set([...busy, other]))
    await reload()
  }
  // The one deletion that cannot be undone, so the only one that asks.
  const remove = async (other: Id) => {
    setDoomed(null)
    await library.remove(other)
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
        {others.length > 0 && (
          <Section title="Projects">
            <ul>
              {others.map((card) => (
                <li key={card.id} className="project">
                  <button
                    type="button"
                    className="row"
                    aria-disabled={busy.has(card.id) || undefined}
                    title={busy.has(card.id) ? 'Open in another tab' : undefined}
                    onClick={() => void open(card.id)}
                  >
                    <span className="row-name">{card.name}</span>
                  </button>
                  <MenuButton iconOnly icon={Ellipsis} label={`More for ${card.name}`} items={[{ label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDoomed(card) }]} />
                </li>
              ))}
            </ul>
          </Section>
        )}
        <div className="c-section">
          <Button onClick={() => void openNew().then(forget)}>New project</Button>
        </div>
      </div>
      {doomed && (
        <Dialog
          title={`Delete ${doomed.name}?`}
          onClose={() => setDoomed(null)}
          actions={
            <>
              <Button onClick={() => setDoomed(null)}>Cancel</Button>
              <Button kind="danger" onClick={() => void remove(doomed.id)}>Delete</Button>
            </>
          }
        >
          {null}
        </Dialog>
      )}
    </>
  )
}
