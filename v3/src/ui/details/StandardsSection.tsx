// What each class of transit routes should at least run on a weekday. The table of transit routes shows which fall short.
import { Plus, X } from 'lucide-react'
import type { Standard } from '../../engines/standards.ts'
import { addStandards, removeStandard } from '../../project/standards.ts'
import { store } from '../../session.ts'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { MenuButton } from '../controls/Menu.tsx'
import { Row } from '../controls/Row.tsx'
import { useTip } from '../controls/tips.ts'
import { useTooltip } from '../controls/Tooltip.tsx'
import { TextField } from '../controls/TextField.tsx'
import { useProject } from '../hooks.ts'
import { TimeField } from '../schedule/TimeField.tsx'
import { MODES } from './modes.ts'
import { SettingsSection } from './SettingsSection.tsx'

const Head = ({ label }: { label: string }) => {
  const tooltip = useTooltip(useTip(label))
  return <span className="standard-head" aria-hidden data-tip="" {...tooltip}>{label}</span>
}
/** All of them until some are chosen. */
function Modes({ modes, onChange }: { modes: readonly string[]; onChange: (modes: string[]) => void }) {
  const said = modes.length ? MODES.filter(({ value }) => modes.includes(value)).map(({ label }) => label).join(', ') : 'All modes'
  return (
    <Row label="Modes">
      <MenuButton label={said} items={[
        { label: 'All modes', checked: !modes.length, onSelect: () => onChange([]) }, 'line',
        ...MODES.map(({ value, label }) => ({ label, checked: modes.includes(value), onSelect: () => onChange(MODES.map((one) => one.value).filter((one) => modes.includes(one) !== (one === value))) })),
      ]} />
    </Row>
  )
}
const HEADS = ['Every (min)', 'From', 'Until', 'Riders/hour']
export function StandardsSection() {
  const standards = useProject((project) => project.study.standards) ?? []
  const edit = (id: string, change: (standard: Standard) => void) => store.edit('Set standard', ({ study }) => change(study.standards!.find((one) => one.id === id)!))
  return (
    <SettingsSection id="standards">
      {standards.map(({ id, name, every, from, to, perHour, modes }) => (
        <div key={id} role="group" aria-label={name} data-field={id} className="standard">
          <div className="standard-name">
            <TextField hideLabel label="Class" value={name} onChange={(value) => edit(id, (one) => { if (value.trim()) one.name = value })} />
            <IconButton icon={X} label={`Remove ${name}`} onClick={() => store.edit('Remove class', (draft) => removeStandard(draft, id))} />
          </div>
          {HEADS.map((head) => <Head key={head} label={head} />)}
          <NumberField hideLabel label="Every (min)" min={1} max={240} step={5} decimals={0} value={every} onChange={(value) => { if (value !== null) edit(id, (one) => { one.every = value }) }} />
          <TimeField hideLabel label="From" value={from} onChange={(value) => edit(id, (one) => { one.from = value; one.to = Math.max(one.to, value + 60) })} />
          <TimeField hideLabel label="Until" value={to} onChange={(value) => edit(id, (one) => { one.to = value; one.from = Math.max(0, Math.min(one.from, value - 60)) })} />
          <NumberField hideLabel label="Riders per revenue hour" min={0} max={500} step={1} decimals={0} optional value={perHour} onChange={(value) => edit(id, (one) => { one.perHour = value })} />
          <div className="standard-modes"><Modes modes={modes ?? []} onChange={(next) => edit(id, (one) => { if (next.length) one.modes = next; else delete one.modes })} /></div>
        </div>
      ))}
      <Button kind="quiet" icon={Plus} onClick={() => store.edit('Add standards', addStandards)}>{standards.length ? 'Add class' : 'Add standards'}</Button>
    </SettingsSection>
  )
}
