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
import { settingsTips } from '../tips.ts'

/** A section of Settings, folded until it is wanted. Reset is there only where something is not as usual, which shows what is. */
export function SettingsSection({ id, children }: { id: SettingsId; children: ReactNode }) {
  const isFolded = useView(({ settings }) => !settings.includes(id))
  const isAt = useView(({ settingsAt }) => settingsAt === id)
  const canReset = useProject((project) => isAdjusted(project, id))
  const ref = useRef<HTMLButtonElement>(null)
  const { title } = SETTINGS[id]
  useEffect(() => {
    if (!isAt) return
    ref.current?.focus({ preventScroll: true })
    ref.current?.closest('section')?.scrollIntoView({ block: 'nearest' })
    view.set({ settingsAt: null })
  }, [isAt])
  const toggle = () => {
    const { settings } = view.get()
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
  <Row label={label}><button type="button" className="link" onClick={() => openSettings(section)}>{children}</button></Row>
)
