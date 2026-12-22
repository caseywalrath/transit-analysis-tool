import { Plus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { useDraft } from './editing.ts'
import type { Editing } from './editing.ts'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { nextIndex } from './roving.ts'
import { Row } from './Row.tsx'

interface ColorFieldProps extends Editing {
  label: string
  colors: readonly { value: string; label: string }[]
  value: string | Mixed
  onChange: (value: string) => void
}

/** The last swatch: any color, from the browser's own picker. One visit to the picker is one spell of editing. */
function CustomColor({ value, chosen, onChange, ...editing }: Editing & { value: string | Mixed; chosen: boolean; onChange: (value: string) => void }) {
  const draft = useDraft(value, editing)
  const input = useRef<HTMLInputElement>(null)
  const finish = useRef(draft.finish)
  finish.current = draft.finish
  // React's onChange fires all through picking; only the element's own "change" says the picker closed.
  useEffect(() => {
    const element = input.current!
    const done = () => finish.current()
    element.addEventListener('change', done)
    return () => element.removeEventListener('change', done)
  }, [])
  const color = typeof draft.shown === 'string' ? draft.shown : ''
  return (
    <label className="c-swatch c-swatch-custom" title="Custom color" data-chosen={chosen || undefined} style={chosen ? { background: color } : undefined}>
      {!chosen && <Plus size={12} strokeWidth={2} aria-hidden />}
      <input ref={input} type="color" aria-label="Custom color" value={color || '#000000'} onChange={(event) => draft.change(() => onChange(event.target.value))} onBlur={draft.finish} />
    </label>
  )
}

/** One of a few colors as swatches, or any other. */
export function ColorField({ label, colors, value, onChange, ...editing }: ColorFieldProps) {
  const chosen = colors.findIndex((color) => color.value === value)
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll('button')]
    const next = nextIndex(event.key, buttons.indexOf(event.target as HTMLButtonElement), colors.length)
    if (next === null) return
    event.preventDefault()
    buttons[next]!.focus()
    onChange(colors[next]!.value)
  }
  return (
    <Row label={label}>
      <div className="c-swatches">
      <div role="radiogroup" aria-label={label} className="c-swatches" onKeyDown={onKeyDown}>
        {colors.map((color, index) => (
          <button
            key={color.value}
            type="button"
            role="radio"
            className="c-swatch"
            aria-label={color.label}
            title={color.label}
            aria-checked={index === chosen}
            // With none checked, the first swatch still has to be reachable by Tab.
            tabIndex={index === Math.max(chosen, 0) ? 0 : -1}
            style={{ background: color.value }}
            onClick={() => onChange(color.value)}
          />
        ))}
      </div>
      <CustomColor value={value} chosen={chosen < 0 && value !== MIXED} onChange={onChange} {...editing} />
      </div>
      {value === MIXED && <span className="c-swatches-mixed">Mixed</span>}
    </Row>
  )
}
