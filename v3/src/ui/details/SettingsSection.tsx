import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { isAdjusted, resetSettings, SETTINGS, type SettingsId } from '../../project/settings.ts'
import { store } from '../../session.ts'
import { openSettings, view } from '../../view.ts'
import { Button } from '../controls/Button.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { TipsContext } from '../controls/tips.ts'
import { useProject, useView } from '../hooks.ts'
import { noteUse } from '../search/used.ts'
import { settingsTips } from '../tips.ts'

/** The row of a field by its label, or the group of a class of transit routes by its id, since two can share a name. */
const rowOf = (section: Element | null | undefined, field: string): Element | null | undefined =>
  [...(section?.querySelectorAll('.c-row-label') ?? [])].find((one) => one.textContent === field)?.closest('.c-row') ?? [...(section?.querySelectorAll<HTMLElement>('[data-field]') ?? [])].find((one) => one.dataset.field === field)

/** A section of Settings, folded until it is wanted. Reset is there only where something is not as usual, which shows what is. */
export function SettingsSection({ id, children }: { id: SettingsId; children: ReactNode }) {
  const isFolded = useView(({ settings }) => !settings.includes(id))
  const isAt = useView(({ settingsAt }) => settingsAt === id)
  const canReset = useProject((project) => isAdjusted(project, id))
  const ref = useRef<HTMLButtonElement>(null)
  const { title } = SETTINGS[id]
  useEffect(() => {
    if (!isAt) return
    const section = ref.current?.closest('section')
    const { settingsField } = view.get()
    const row = settingsField === null ? undefined : rowOf(section, settingsField)
    // The number itself comes before its slider. One that is only read has nothing to focus.
    const control = row?.querySelector<HTMLElement>('input[type="text"]') ?? row?.querySelector<HTMLElement>('select, button') ?? ref.current
    control?.focus({ preventScroll: true })
    if (control instanceof HTMLInputElement) control.select()
    section?.scrollIntoView({ block: 'nearest' })
    row?.scrollIntoView({ block: 'nearest' })
    view.set({ settingsAt: null, settingsField: null })
  }, [isAt])
  const toggle = () => {
    const { settings } = view.get()
    if (isFolded) noteUse(`setting.${id}`)
    view.set({ settings: isFolded ? [...settings, id] : settings.filter((one) => one !== id) })
  }
  return (
    <Section
      title={title}
      fold={{ isFolded, onToggle: toggle, ref }}
      actions={<>
        {!isFolded && <a className="link" href={`dist/settings.html#${id}`} target="_blank" rel="noopener" title="Opens in a new tab" aria-label={`Guide to ${title}`}>Guide</a>}
        {canReset && <Button kind="quiet" onClick={() => store.edit(`Reset ${title.toLowerCase()}`, (draft) => resetSettings(draft, id))}>Reset</Button>}
      </>}
    >
      <TipsContext.Provider value={settingsTips(id)}>{children}</TipsContext.Provider>
    </Section>
  )
}

/** A value from Settings where it matters. It leads to its section. */
export const SettingsRow = ({ label, section, children }: { label: string; section: SettingsId; children: string }) => (
  <Row label={label}><button type="button" className="link" onClick={() => { noteUse(`setting.${section}`); openSettings(section) }}>{children}</button></Row>
)
