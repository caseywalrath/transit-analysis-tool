import { Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ColorPanel } from './ColorPanel.tsx'
import type { ColorPanelProps } from './ColorPanel.tsx'
import { MIXED } from './mixed.ts'
import { Popover } from './Popover.tsx'
import { nextIndex } from './roving.ts'
import { Row } from './Row.tsx'

interface ColorButtonProps extends Omit<ColorPanelProps, 'used'> {
  label: string
  /** Asked when it opens, so that the choices stay put meanwhile. */
  used?: () => readonly string[]
  /** Otherwise a plus, for more than the choices beside it. */
  isFilled?: boolean
  chosen?: boolean
}
const MOST_USED = 20

/** A swatch that opens every color there is. */
export function ColorButton({ label, used, isFilled = true, chosen = false, value, ...panel }: ColorButtonProps) {
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState<{ at: DOMRect; used: readonly string[] } | null>(null)
  return (
    <>
      <button
        ref={button}
        type="button"
        className="c-swatch c-swatch-more"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        data-chosen={chosen || undefined}
        style={isFilled && value !== MIXED ? { background: value } : undefined}
        onClick={() => {
          button.current!.focus()
          setOpen(open ? null : { at: button.current!.getBoundingClientRect(), used: used?.().slice(0, MOST_USED) ?? [] })
        }}
      >
        {!isFilled && <Plus size={12} strokeWidth={2} aria-hidden />}
      </button>
      {open && (
        <Popover at={open.at} label={label} onClose={() => setOpen(null)}>
          <ColorPanel value={value} used={open.used} {...panel} />
        </Popover>
      )}
    </>
  )
}

interface ColorFieldProps extends Omit<ColorButtonProps, 'isFilled' | 'chosen'> {
  colors: readonly { value: string; label: string }[]
}

/** One of a few colors as swatches, or any other. */
export function ColorField({ label, colors, value, onChange, ...more }: ColorFieldProps) {
  const chosen = colors.findIndex((color) => color.value === value)
  const isOther = chosen < 0 && value !== MIXED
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
        <ColorButton label="All colors" value={value} isFilled={isOther} chosen={isOther} onChange={onChange} {...more} />
      </div>
      {value === MIXED && <span className="c-swatches-mixed">Mixed</span>}
    </Row>
  )
}
