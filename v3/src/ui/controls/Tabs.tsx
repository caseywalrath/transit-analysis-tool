import { useEffect, useRef, type KeyboardEvent } from 'react'
import { useSlide } from '../motion.ts'
import { nextIndex } from './roving.ts'

interface TabsProps<T extends string> {
  label: string
  tabs: { value: T; label: string }[]
  /** Null when the panel is closed. */
  value: T | null
  onChange: (value: T) => void
}

/** Underlined tabs; the panel they switch is the caller's. */
export function Tabs<T extends string>({ label, tabs, value, onChange }: TabsProps<T>) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // In braces: some browsers return a promise, which React would take for a cleanup.
    row.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [value])
  useSlide(row, '[aria-selected="true"]', value)
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Up and Down are left to scroll the panel under a horizontal tab row.
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') return
    const buttons = [...event.currentTarget.querySelectorAll('button')]
    const next = nextIndex(event.key, buttons.indexOf(event.target as HTMLButtonElement), tabs.length)
    if (next === null) return
    event.preventDefault()
    buttons[next]!.focus()
    onChange(tabs[next]!.value)
  }
  return (
    <div ref={row} role="tablist" aria-label={label} className="c-tabs" onKeyDown={onKeyDown}>
      {tabs.map((tab, i) => (
        <button key={tab.value} type="button" role="tab" aria-selected={tab.value === value} tabIndex={tab.value === value || (value === null && !i) ? 0 : -1} onClick={() => onChange(tab.value)}>
          <span title={tab.label.length > 28 ? tab.label : undefined}>{tab.label}</span>
        </button>
      ))}
    </div>
  )
}
