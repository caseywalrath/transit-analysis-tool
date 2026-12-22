import type { KeyboardEvent } from 'react'
import { nextIndex } from './roving.ts'

interface TabsProps<T extends string> {
  label: string
  tabs: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}

/** Underlined tabs; the panel they switch is the caller's. */
export function Tabs<T extends string>({ label, tabs, value, onChange }: TabsProps<T>) {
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
    <div role="tablist" aria-label={label} className="c-tabs" onKeyDown={onKeyDown}>
      {tabs.map((tab) => (
        <button key={tab.value} type="button" role="tab" aria-selected={tab.value === value} tabIndex={tab.value === value ? 0 : -1} onClick={() => onChange(tab.value)}>
          {tab.label}
        </button>
      ))}
    </div>
  )
}
