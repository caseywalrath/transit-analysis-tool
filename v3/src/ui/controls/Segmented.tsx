import type { LucideIcon } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { nextIndex } from './roving.ts'

interface SegmentedProps<T extends string> {
  label: string
  options: { value: T; label: string; icon?: LucideIcon }[]
  value: T | Mixed
  onChange: (value: T) => void
}

/** A few exclusive choices drawn as joined buttons. */
export function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  // With nothing chosen the first button still has to be reachable by Tab.
  const stop = value === MIXED ? 0 : Math.max(0, options.findIndex((option) => option.value === value))
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll('button')]
    const next = nextIndex(event.key, buttons.indexOf(event.target as HTMLButtonElement), options.length)
    if (next === null) return
    event.preventDefault()
    buttons[next]!.focus()
    onChange(options[next]!.value)
  }
  return (
    <div role="radiogroup" aria-label={label} className="c-segmented" onKeyDown={onKeyDown}>
      {options.map(({ value: option, label: name, icon: Icon }, index) => (
        <button key={option} type="button" role="radio" aria-checked={option === value} tabIndex={index === stop ? 0 : -1} onClick={() => onChange(option)}>
          {Icon && <Icon size={16} strokeWidth={1.75} aria-hidden />}
          {name}
        </button>
      ))}
    </div>
  )
}
