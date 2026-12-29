import { Check, ChevronDown, Minus } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Popover } from './Popover.tsx'
import { nextIndex } from './roving.ts'
import { Field } from './Row.tsx'
import { useTooltip } from './Tooltip.tsx'

export interface PickerOption {
  id: string
  label: string
  /** Tells apart those with the same name. */
  more?: string
  mark?: ReactNode
  /** The ids of those it stands for. */
  members?: readonly string[]
  /** Listed under the one before that has members. */
  isMember?: boolean
}
interface PickerProps {
  label: string
  hideLabel?: boolean | undefined
  sections: { title: string; options: PickerOption[] }[]
  /** `'all'` stays all when more are added. Only with `withAll`. */
  chosen: readonly string[] | 'all'
  withAll?: boolean
  /** What `'all'` stands for, when that is not everything listed. */
  all?: readonly string[]
  /** The list is not whole yet. */
  disabled?: boolean
  /** A button that adds to the list, in the same line. */
  beside?: ReactNode
  onChange: (chosen: string[] | 'all') => void
}

/** Lists longer than this can be searched. */
const MANY = 12
/** Of one section. A region has thousands of stops, which no one reads through. */
const MOST = 200

/** Any number of things out of a list, by name. */
export function Picker({ label, hideLabel, sections, chosen, withAll, all: meant, disabled, beside, onChange }: PickerProps) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<DOMRect | null>(null)
  const [stop, setStop] = useState(0)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [typed, setTyped] = useState('')
  /** Those chosen when it was opened come first in a list too long to show. */
  const [first, setFirst] = useState<ReadonlySet<string>>(new Set())
  const single = sections.flatMap(({ options }) => options.filter(({ members }) => !members))
  const every = single.map((option) => option.id)
  const picked = new Set(chosen === 'all' ? meant ?? every : chosen)
  const listed = sections.flatMap(({ options }) => options)
  const wholes = listed.filter(({ members }) => members?.length && members.every((one) => picked.has(one)))
  const inWhole = new Set(wholes.flatMap(({ members }) => members!))
  const names = listed.filter((option) => wholes.includes(option) || (!option.members && picked.has(option.id) && !inWhole.has(option.id))).map((option) => option.label)
  const text = chosen === 'all' ? 'All' : names.join(', ') || 'None'
  const canSearch = listed.length > MANY
  const words = canSearch ? typed.toLowerCase().split(/\s+/).filter(Boolean) : []
  const shown = sections.flatMap(({ title, options }) => {
    const found = options.filter(({ label: name, more = '' }) => { const own = `${name} ${more}`.toLowerCase(); return words.every((word) => own.includes(word)) })
    const inOrder = found.length > MOST ? [...found.filter((one) => first.has(one.id)), ...found.filter((one) => !first.has(one.id))] : found
    return found.length ? [{ title, options: inOrder.slice(0, MOST), left: Math.max(0, found.length - MOST) }] : []
  })

  /** All of them that a search found, also those that are left out of the list. */
  const found = new Set(words.length ? listed.filter(({ label: name, more = '' }) => { const own = `${name} ${more}`.toLowerCase(); return words.every((word) => own.includes(word)) }).flatMap(({ id: one, members }) => members ?? [one]) : every)
  const isAll = withAll && !words.length ? chosen === 'all' : every.every((one) => !found.has(one) || picked.has(one))
  const isMany = !words.length && !withAll && sections.some(({ options }) => options.length > MOST)
  const takeAll = () => (withAll && !words.length ? onChange('all') : onChange(every.filter((one) => found.has(one) || picked.has(one))))
  const takeNone = () => onChange(words.length ? every.filter((one) => !found.has(one) && picked.has(one)) : [])
  const manyTip = useTooltip(isMany ? 'This list is long. Search first, then select all that is found.' : undefined)

  const toggle = (ids: readonly string[]) => {
    const isOn = ids.every((one) => picked.has(one))
    // In the order of the list, so that the same choice is always the same.
    onChange(every.filter((one) => (ids.includes(one) ? !isOn : picked.has(one))))
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const isTyped = event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey
    // What is typed goes where the focus is by then.
    if (isTyped && search.current) return search.current.focus()
    const all = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
    const index = all.indexOf(event.target as HTMLButtonElement)
    let next = nextIndex(event.key, index, all.length)
    if (next === null && isTyped) {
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
  const row = ({ label: name, more, mark, isMember }: Omit<PickerOption, 'id'>, checked: boolean | 'mixed', onClick: () => void) => {
    const own = place++
    return (
      <button key={own} type="button" role="checkbox" aria-checked={checked} tabIndex={own === stop ? 0 : -1} data-focus={(own === 0 && !canSearch) || undefined} className="c-pick" data-label={name} data-member={isMember || undefined} onClick={() => { setStop(own); onClick() }}>
        <span className="c-pick-box" aria-hidden>{checked === 'mixed' ? <Minus size={12} strokeWidth={3} /> : checked && <Check size={12} strokeWidth={3} />}</span>
        {mark}
        <span className="c-pick-label">{name}</span>
        {more && <span className="c-pick-more">{more}</span>}
      </button>
    )
  }
  return (
    <Field label={label} htmlFor={id} hideLabel={!!hideLabel} beside={beside}>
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
          setTyped('')
          setFirst(picked)
          setAt(at ? null : button.current!.getBoundingClientRect())
        }}
      >
        <span>{text}</span>
        <ChevronDown size={14} strokeWidth={2} aria-hidden />
      </button>
      {at && (
        <Popover at={at} label={label} onClose={() => setAt(null)}>
          {canSearch && (
            <input
              ref={search} data-focus type="text" className="c-input c-pick-search" aria-label="Search" placeholder="Search" value={typed}
              onChange={({ target }) => { setTyped(target.value); setStop(0) }}
              onKeyDown={(event) => { if (event.key !== 'ArrowDown') return; event.preventDefault(); list.current!.querySelector<HTMLButtonElement>('button')?.focus() }}
            />
          )}
          {single.length > 1 && (
            <div className="c-pick-bar">
              <span {...manyTip}><button type="button" className="link" disabled={isAll || isMany || !found.size} onClick={takeAll}>Select all</button></span>
              <button type="button" className="link" disabled={![...found].some((one) => picked.has(one)) && !(chosen === 'all' && !words.length)} onClick={takeNone}>Select none</button>
            </div>
          )}
          <div ref={list} className="c-picks" onKeyDown={onKeyDown}>
            {withAll && !words.length && row({ label: 'All' }, chosen === 'all' || (picked.size > 0 && 'mixed'), () => onChange(chosen === 'all' ? [] : 'all'))}
            {shown.map(({ title, options, left }) => (
              <div key={title} role="group" aria-label={title}>
                {(sections.length > 1) && <div className="c-menu-heading" aria-hidden>{title}</div>}
                {options.map((option) => {
                  const ids = option.members ?? [option.id]
                  const on = ids.filter((one) => picked.has(one)).length
                  return row(option, on === ids.length || (on > 0 && 'mixed'), () => toggle(ids))
                })}
                {left > 0 && <div className="c-menu-heading">{left.toLocaleString('en-US')} more</div>}
              </div>
            ))}
          </div>
        </Popover>
      )}
    </Field>
  )
}
