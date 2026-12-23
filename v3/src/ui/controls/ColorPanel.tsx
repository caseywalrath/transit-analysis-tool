import { useRef, useState } from 'react'
import { hexOf, partsOf, readColor } from '../../project/colors.ts'
import { useDraft } from './editing.ts'
import type { Editing } from './editing.ts'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { NumberField } from './NumberField.tsx'
import { stepGrid } from './roving.ts'
import { TextField } from './TextField.tsx'

/** From light to dark, for each hue in turn. */
const HUES: [string, string[]][] = [
  ['red', ['#ffc9c9', '#ff8787', '#fa5252', '#c92a2a', '#7d1a1a']],
  ['orange', ['#ffd8a8', '#ffa94d', '#fd7e14', '#d9480f', '#873009']],
  ['yellow', ['#ffec99', '#ffd43b', '#fab005', '#e67700', '#8f4a00']],
  ['green', ['#b2f2bb', '#69db7c', '#40c057', '#2b8a3e', '#1b5627']],
  ['teal', ['#96f2d7', '#38d9a9', '#12b886', '#087f5b', '#054f39']],
  ['cyan', ['#99e9f2', '#3bc9db', '#15aabf', '#0b7285', '#074753']],
  ['blue', ['#a5d8ff', '#4dabf7', '#228be6', '#1864ab', '#0f3e6a']],
  ['violet', ['#d0bfff', '#9775fa', '#7950f2', '#5f3dc4', '#3b267a']],
  ['pink', ['#fcc2d7', '#f783ac', '#e64980', '#a61e4d', '#671330']],
]
const TONES = ['Pale', 'Light', '', 'Deep', 'Dark']
const GRAYS = [['#ffffff', 'White'], ['#ced4da', 'Light gray'], ['#868e96', 'Gray'], ['#495057', 'Dark gray'], ['#000000', 'Black']] as const
const nameIn = (tone: string, hue: string) => { const name = tone ? `${tone} ${hue}` : hue; return name[0]!.toUpperCase() + name.slice(1) }
const ROWS = TONES.map((tone, row) => [...HUES.map(([hue, shades]) => ({ value: shades[row]!, label: nameIn(tone, hue) })), { value: GRAYS[row]![0], label: GRAYS[row]![1] }])

export interface ColorPanelProps extends Editing {
  value: string | Mixed
  onChange: (value: string) => void
  /** Colors to offer again. */
  used?: readonly string[]
}

/** Many colors to choose from, those already in use, and any other by its numbers. One visit is one spell of editing. */
export function ColorPanel({ value, onChange, used = [], ...editing }: ColorPanelProps) {
  const draft = useDraft(value, editing)
  const color = value === MIXED ? null : value
  const [stop, setStop] = useState(() => Math.max(0, ROWS.flat().findIndex((one) => one.value === value)))
  const before = useRef<string | null>(null)
  const choose = (next: string) => { if (next !== value) draft.change(() => onChange(next)) }
  /** Escape in one of the fields brings back the color from before it was typed in. */
  const typing: Editing = { onStart: () => { before.current = color }, onCancel: () => { if (before.current) choose(before.current) } }
  const parts = color ? partsOf(color) : null
  const swatch = (one: { value: string; label: string }, tabIndex?: number, onFocus?: () => void) => (
    <button
      key={one.label}
      type="button"
      role="radio"
      className="c-swatch"
      aria-label={one.label}
      title={one.label}
      aria-checked={one.value === value}
      tabIndex={tabIndex}
      onFocus={onFocus}
      style={{ background: one.value }}
      onClick={() => choose(one.value)}
    />
  )
  return (
    <div className="c-colors">
      <div
        role="radiogroup"
        aria-label="Colors"
        className="c-color-grid"
        onKeyDown={(event) => {
          if (!event.key.startsWith('Arrow')) return
          event.preventDefault()
          const buttons = [...event.currentTarget.querySelectorAll('button')]
          stepGrid(buttons, buttons.indexOf(event.target as HTMLButtonElement), event.key)?.focus()
        }}
      >
        {ROWS.flat().map((one, i) => swatch(one, i === stop ? 0 : -1, () => setStop(i)))}
      </div>
      {used.length > 0 && (
        <div role="radiogroup" aria-label="In use">
          <div className="c-menu-heading" aria-hidden>In use</div>
          <div className="c-color-grid">{used.map((one) => swatch({ value: one, label: one.toUpperCase() }))}</div>
        </div>
      )}
      <div className="c-color-exact">
        <label className="c-color-well" title="Any color" style={color ? { background: color } : undefined}>
          <input type="color" aria-label="Any color" value={color ?? '#000000'} onChange={(event) => choose(event.target.value)} />
        </label>
        <TextField label="Hex" hideLabel placeholder="Hex" value={color ? color.toUpperCase() : ''} onChange={(text) => { const read = readColor(text); if (read) choose(read) }} {...typing} />
        {['Red', 'Green', 'Blue'].map((label, i) => (
          <NumberField
            key={label}
            label={label}
            hideLabel
            placeholder={label[0]}
            min={0}
            max={255}
            decimals={0}
            value={parts ? parts[i]! : null}
            {...typing}
            onChange={(part) => { if (part !== null) choose(hexOf((parts ?? [0, 0, 0]).map((own, j) => (i === j ? part : own)))) }}
          />
        ))}
      </div>
    </div>
  )
}
