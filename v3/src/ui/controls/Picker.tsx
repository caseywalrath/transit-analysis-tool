import { Check, ChevronDown, Minus } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Popover } from './Popover.tsx'
import { nextIndex } from './roving.ts'
import { Row } from './Row.tsx'

export interface PickerOption {
  id: string
  label: string
  mark?: ReactNode
  /** The ids of those it stands for. */
  members?: readonly string[]
  /** Listed under the one before that has members. */
  isMember?: boolean
}
interface PickerProps {
  label: string
  sections: { title: string; options: PickerOption[] }[]
  /** `'all'` stays all when more are added. Only with `withAll`. */
  chosen: readonly string[] | 'all'
  withAll?: boolean
  /** What `'all'` stands for, when that is not everything listed. */
  all?: readonly string[]
  /** The list is not whole yet. */
  disabled?: boolean
  onChange: (chosen: string[] | 'all') => void
}

/** Any number of things out of a list, by name. */
export function Picker({ label, sections, chosen, withAll, all: meant, disabled, onChange }: PickerProps) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<DOMRect | null>(null)
  const [stop, setStop] = useState(0)
  const single = sections.flatMap(({ options }) => options.filter(({ members }) => !members))
  const every = single.map((option) => option.id)
  const picked = new Set(chosen === 'all' ? meant ?? every : chosen)
  const listed = sections.flatMap(({ options }) => options)
  const wholes = listed.filter(({ members }) => members?.length && members.every((one) => picked.has(one)))
  const inWhole = new Set(wholes.flatMap(({ members }) => members!))
  const names = listed.filter((option) => wholes.includes(option) || (!option.members && picked.has(option.id) && !inWhole.has(option.id))).map((option) => option.label)
  const text = chosen === 'all' ? 'All' : names.join(', ') || 'None'

  const toggle = (ids: readonly string[]) => {
    const isOn = ids.every((one) => picked.has(one))
    // In the order of the list, so that the same choice is always the same.
    onChange(every.filter((one) => (ids.includes(one) ? !isOn : picked.has(one))))
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
    const index = all.indexOf(event.target as HTMLButtonElement)
    let next = nextIndex(event.key, index, all.length)
    if (next === null && event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const starts = (button: HTMLButtonElement) => button.dataset.label!.toLowerCase().startsWith(event.key.toLowerCase())
      const after = [...all.slice(index + 1), ...all.slice(0, index + 1)].find(starts)
      next = after ? all.indexOf(after) : index
    }
    if (next === null) return
    event.preventDefault()
    setStop(next)
    all[next]?.focus()
  }

  let place = 0
  const row = ({ label: name, mark, isMember }: Omit<PickerOption, 'id'>, checked: boolean | 'mixed', onClick: () => void) => {
    const own = place++
    return (
      <button key={own} type="button" role="checkbox" aria-checked={checked} tabIndex={own === stop ? 0 : -1} className="c-pick" data-label={name} data-member={isMember || undefined} onClick={() => { setStop(own); onClick() }}>
        <span className="c-pick-box" aria-hidden>{checked === 'mixed' ? <Minus size={12} strokeWidth={3} /> : checked && <Check size={12} strokeWidth={3} />}</span>
        {mark}
        <span className="c-pick-label">{name}</span>
      </button>
    )
  }
  return (
    <Row label={label} htmlFor={id}>
      <button
        ref={button}
        id={id}
        type="button"
        className="c-input c-picker"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={at !== null}
        title={text}
        onClick={() => {
          button.current!.focus()
          setStop(0)
          setAt(at ? null : button.current!.getBoundingClientRect())
        }}
      >
        <span>{text}</span>
        <ChevronDown size={14} strokeWidth={2} aria-hidden />
      </button>
      {at && (
        <Popover at={at} label={label} onClose={() => setAt(null)}>
          <div className="c-picks" onKeyDown={onKeyDown}>
            {withAll && row({ label: 'All' }, chosen === 'all' || (picked.size > 0 && 'mixed'), () => onChange(chosen === 'all' ? [] : 'all'))}
            {sections.map(({ title, options }) => (
              <div key={title} role="group" aria-label={title}>
                {(sections.length > 1) && <div className="c-menu-heading" aria-hidden>{title}</div>}
                {options.map((option) => {
                  const ids = option.members ?? [option.id]
                  const on = ids.filter((one) => picked.has(one)).length
                  return row(option, on === ids.length || (on > 0 && 'mixed'), () => toggle(ids))
                })}
              </div>
            ))}
          </div>
        </Popover>
      )}
    </Row>
  )
}
