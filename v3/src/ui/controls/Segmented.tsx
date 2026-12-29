import { useRef, type ComponentType, type KeyboardEvent } from 'react'
import { useSlide } from '../motion.ts'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { nextIndex } from './roving.ts'

export interface SegmentedProps<T extends string> {
  label: string
  /** With `iconOnly`, the label is the button's name and hover text instead of being drawn. `full` is that where the label is short. */
  options: readonly { value: T; label: string; full?: string; icon?: ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>; iconOnly?: boolean; /** Why it cannot be chosen now. */ disabled?: string | undefined }[]
  value: T | Mixed
  onChange: (value: T) => void
  /** Icons over their words, for the main choice of a panel. Or a strip as wide as the panel, for more choices than fit in a row. */
  look?: 'icons' | 'strip' | undefined
}

/** A few exclusive choices drawn as joined buttons. */
export function Segmented<T extends string>({ label, options, value, onChange, look }: SegmentedProps<T>) {
  const row = useRef<HTMLDivElement>(null)
  useSlide(row, '[aria-checked="true"]', value)
  // With nothing chosen the first button still has to be reachable by Tab.
  const stop = value === MIXED ? 0 : Math.max(0, options.findIndex((option) => option.value === value))
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll('button')]
    const now = buttons.indexOf(event.target as HTMLButtonElement)
    let next = nextIndex(event.key, now, options.length)
    if (next === null) return
    // Past one that cannot be chosen.
    for (let i = 0; i < options.length && options[next!]!.disabled; i++) next = nextIndex(event.key, next!, options.length)
    if (next === null || options[next]!.disabled) return
    event.preventDefault()
    buttons[next]!.focus()
    onChange(options[next]!.value)
  }
  return (
    <div ref={row} role="radiogroup" aria-label={label} className="c-segmented" data-look={look} onKeyDown={onKeyDown}>
      {options.map(({ value: option, label: name, full = name, icon: Icon, iconOnly, disabled }, index) => (
        <button key={option} type="button" role="radio" aria-checked={option === value} aria-label={iconOnly || full !== name ? full : undefined} title={disabled ?? (iconOnly || full !== name ? full : undefined)} aria-disabled={disabled ? true : undefined} tabIndex={index === stop ? 0 : -1} onClick={() => { if (!disabled) onChange(option) }}>
          {Icon && <Icon size={look === 'icons' ? 18 : 16} strokeWidth={1.75} aria-hidden />}
          {!iconOnly && name}
        </button>
      ))}
    </div>
  )
}
