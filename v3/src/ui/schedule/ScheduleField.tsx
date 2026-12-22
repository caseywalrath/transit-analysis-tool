import { Ellipsis, Plus } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { addBand, DAY_END, DAY_START, DAY_TYPES, moveEdge, removeBand, setEvery, splitBand, STEP } from '../../engines/schedule.ts'
import type { Band, DayType, Schedule } from '../../engines/schedule.ts'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { MenuButton } from '../controls/Menu.tsx'
import type { MenuItem } from '../controls/Menu.tsx'
import { MIXED } from '../controls/mixed.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Popover } from '../controls/Popover.tsx'
import { nextIndex } from '../controls/roving.ts'
import { Field } from '../controls/Row.tsx'
import { Switch } from '../controls/Switch.tsx'
import { Tabs } from '../controls/Tabs.tsx'
import { useTooltip } from '../controls/Tooltip.tsx'
import type { Editing } from '../controls/editing.ts'
import type { MixedSchedule } from './mix.ts'
import { frequencyLabel, hourLabel, parseTime, periodLabel, timeLabel } from './times.ts'

const DAY_NAMES: Record<DayType, string> = { weekday: 'Weekday', saturday: 'Saturday', sunday: 'Sunday' }
const TABS = DAY_TYPES.map((value) => ({ value, label: DAY_NAMES[value] }))
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 180 + 1 }, (_, index) => DAY_START + index * 180)

// Pixels. A block narrower than NARROW gets a hit area wider than itself, and its edges reach less far into it.
const NARROW = 24
const EDGE = 5
const NARROW_EDGE = 4
const NARROW_REACH = 8
const DRAG_START = 3

const percent = (minutes: number) => (100 * (minutes - DAY_START)) / (DAY_END - DAY_START)
const span = ({ from, to }: Band) => ({ left: `${percent(from)}%`, width: `${percent(to) - percent(from)}%` })

type Edge = 'from' | 'to'
interface Hit {
  index: number
  /** What a drag from here would move. */
  edge: Edge | null
}

/** What is under `x` pixels along a bar `width` wide. */
function hitTest(bands: readonly Band[], x: number, width: number): Hit | null {
  const boxes = bands.map((band, index) => {
    const left = (percent(band.from) / 100) * width
    const right = (percent(band.to) / 100) * width
    return { index, left, right, middle: (left + right) / 2, narrow: right - left < NARROW }
  })
  const [small] = boxes
    .filter((box) => box.narrow && x >= Math.min(box.left - NARROW_EDGE, box.middle - NARROW_REACH) && x <= Math.max(box.right + NARROW_EDGE, box.middle + NARROW_REACH))
    .sort((a, b) => Math.abs(x - a.middle) - Math.abs(x - b.middle))
  if (small) {
    const from = x < small.middle && x <= small.left + NARROW_EDGE
    const to = x >= small.middle && x >= small.right - NARROW_EDGE
    return { index: small.index, edge: from ? 'from' : to ? 'to' : null }
  }
  const inside = boxes.find((box) => x >= box.left && x < box.right)
  const [near] = boxes
    .flatMap(({ index, left, right }) => [
      { index, edge: 'from' as const, away: Math.abs(x - left) },
      { index, edge: 'to' as const, away: Math.abs(x - right) },
    ])
    .filter(({ away }) => away <= EDGE)
    // Where two periods touch, the one under the pointer is the one a click opens.
    .sort((a, b) => a.away - b.away || Number(b.index === inside?.index) - Number(a.index === inside?.index))
  if (near && (!inside || near.index === inside.index)) return { index: near.index, edge: near.edge }
  if (near) return { index: inside!.index, edge: near.index < inside!.index ? 'from' : 'to' }
  return inside ? { index: inside.index, edge: null } : null
}

/** The longest stretch of the day without a period, if any is long enough for one. */
function freeTime(bands: readonly Band[]) {
  const starts = [DAY_START, ...bands.map((band) => band.to)]
  const gaps = starts.map((from, index) => ({ from, length: (bands[index]?.from ?? DAY_END) - from }))
  const longest = gaps.reduce((best, gap) => (gap.length > best.length ? gap : best))
  return longest.length >= STEP ? longest.from : null
}

const shade = (everyMin: number) => (everyMin <= 10 ? 3 : everyMin <= 15 ? 2 : everyMin <= 30 ? 1 : 0)
// Roughly what a character of the block's text takes, plus its margins.
const fits = (text: string, width: number) => width >= text.length * 7 + 6

interface BlockProps {
  band: Band
  width: number
  chosen: boolean
  disabled: boolean
  tabIndex: number
  onFocus: () => void
  onPress: () => void
  onKeyDown: (event: KeyboardEvent) => void
}

function Block({ band, width, chosen, disabled, tabIndex, onFocus, onPress, onKeyDown }: BlockProps) {
  const full = frequencyLabel(band.everyMin)
  const short = String(band.everyMin)
  const text = width < 22 ? '' : fits(full, width) ? full : fits(short, width) ? short : ''
  const name = periodLabel(band)
  const tooltip = useTooltip(text ? undefined : name)
  return (
    <button
      {...tooltip}
      type="button"
      className="sch-block"
      style={span(band)}
      data-step={shade(band.everyMin)}
      data-chosen={chosen || undefined}
      data-thin={width < 8 || undefined}
      aria-label={name}
      disabled={disabled}
      tabIndex={tabIndex}
      onFocus={(event) => {
        tooltip.onFocus(event)
        onFocus()
      }}
      // A pointer's press is read by the bar, which knows where on the block it landed.
      onClick={(event) => {
        if (event.detail === 0) onPress()
      }}
      onKeyDown={(event) => {
        tooltip.onKeyDown(event)
        onKeyDown(event)
      }}
    >
      {text}
    </button>
  )
}

/** A time typed as text. It takes effect on Enter or on leaving; unreadable text goes back to what it was. */
function TimeField({ label, value, onChange }: { label: string; value: number; onChange: (minutes: number) => void }) {
  const id = useId()
  const [typed, setTyped] = useState<string | null>(null)
  const pending = useRef<() => void>(() => {})
  const commit = () => {
    pending.current = () => {}
    if (typed === null) return
    setTyped(null)
    const minutes = parseTime(typed, value)
    if (minutes !== null && minutes !== value) onChange(minutes)
  }
  useLayoutEffect(() => {
    pending.current = commit
  })
  // A popover closed by a press elsewhere goes away before its field can blur.
  useEffect(() => () => pending.current(), [])
  return (
    <Field label={label} htmlFor={id}>
      <input
        id={id}
        className="c-input num"
        type="text"
        value={typed ?? timeLabel(value)}
        onChange={(event) => setTyped(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
          else if (event.key === 'Escape' && typed !== null) {
            event.preventDefault()
            event.stopPropagation()
            setTyped(null)
          }
        }}
      />
    </Field>
  )
}

interface PeriodFormProps extends Editing {
  band: Band
  onMove: (edge: Edge, minutes: number) => void
  onEvery: (everyMin: number) => void
  onSplit: () => void
  onDelete: () => void
}

function PeriodForm({ band, onMove, onEvery, onSplit, onDelete, ...editing }: PeriodFormProps) {
  const form = useRef<HTMLDivElement>(null)
  // After the popover has focused its first field, the one most often changed takes over.
  useEffect(() => {
    const every = form.current!.querySelector<HTMLInputElement>('input.c-number')!
    every.focus()
    every.select()
  }, [])
  return (
    <div ref={form}>
      <TimeField label="From" value={band.from} onChange={(minutes) => onMove('from', minutes)} />
      <TimeField label="To" value={band.to} onChange={(minutes) => onMove('to', minutes)} />
      <NumberField label="Every" unit="min" value={band.everyMin} min={1} max={240} onChange={(every) => onEvery(every!)} {...editing} />
      <div className="sch-actions">
        <Button kind="quiet" disabled={band.to - band.from < 2 * STEP} onClick={onSplit}>
          Split
        </Button>
        <Button kind="quiet" onClick={onDelete}>
          Delete
        </Button>
      </div>
    </div>
  )
}

/** The period whose popover is open. Its hours find it again when an undo has changed how many come before it. */
interface Chosen {
  id: number
  day: DayType
  index: number
  from: number
  to: number
}

interface ScheduleFieldProps extends Editing {
  value: MixedSchedule
  /** Only the days that changed, so each transit route keeps its own others. */
  onChange: (next: Partial<Schedule>) => void
}

/** When a transit route runs and how often, as periods on a bar for each kind of day. */
export function ScheduleField({ value, onChange, onStart, onEnd, onCancel }: ScheduleFieldProps) {
  const [day, setDay] = useState<DayType>('weekday')
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const [anchor, setAnchor] = useState<{ id: number; rect: DOMRect } | null>(null)
  const [active, setActive] = useState(0)
  const [hover, setHover] = useState<{ x: number; mouse: boolean } | null>(null)
  const [dragged, setDragged] = useState<{ index: number; edge: Edge } | null>(null)
  const [width, setWidth] = useState(0)
  const track = useRef<HTMLDivElement>(null)
  const press = useRef<{ x: number; hit: Hit | null; bands: Band[]; sent: string; moved: boolean; stopListening?: () => void } | null>(null)
  const choices = useRef(0)
  const latestEnd = useRef(onEnd)

  const follows = day === 'sunday' && value.sunday === 'saturday'
  const shown = follows ? value.saturday : value[day]
  const mixed = shown === MIXED
  const bands = Array.isArray(shown) ? shown : []
  const free = follows ? null : freeTime(bands)

  const overlaps = (band: Band) => chosen !== null && band.from < chosen.to && band.to > chosen.from
  const findOpen = () => (bands[chosen!.index] && overlaps(bands[chosen!.index]!) ? chosen!.index : bands.findIndex(overlaps))
  const openIndex = chosen?.day === day && !follows ? findOpen() : -1
  const open = openIndex < 0 ? null : bands[openIndex]!
  if (chosen && !open) setChosen(null)
  else if (chosen && open && (openIndex !== chosen.index || open.from !== chosen.from || open.to !== chosen.to)) {
    setChosen({ ...chosen, index: openIndex, from: open.from, to: open.to })
  }

  const blocks = () => track.current!.querySelectorAll<HTMLButtonElement>('.sch-block')
  const store = (target: DayType, next: Band[]) => onChange({ [target]: target !== 'weekday' && !next.length ? 'none' : next })
  const choose = (band: Band, index: number) => setChosen({ id: ++choices.current, day, index, from: band.from, to: band.to })
  const add = (at: number) => {
    const next = addBand(bands, at)
    const added = next.find((band) => !bands.includes(band))
    if (!added) return
    store(day, next)
    setActive(next.indexOf(added))
    choose(added, next.indexOf(added))
  }
  const toggle = (index: number) => (index === openIndex ? setChosen(null) : choose(bands[index]!, index))

  useLayoutEffect(() => {
    const element = track.current!
    const measure = () => setWidth(element.clientWidth)
    measure()
    const resized = new ResizeObserver(measure)
    resized.observe(element)
    return () => resized.disconnect()
  }, [])

  // The popover hangs under its block, wherever that has moved to.
  useLayoutEffect(() => {
    if (!chosen || openIndex < 0) return
    const block = blocks()[openIndex]!
    const rect = block.getBoundingClientRect()
    if (anchor?.id !== chosen.id) block.focus()
    else if (rect.x === anchor.rect.x && rect.y === anchor.rect.y && rect.width === anchor.rect.width) return
    setAnchor({ id: chosen.id, rect })
  })

  const release = () => {
    const current = press.current
    press.current = null
    current?.stopListening?.()
    setDragged(null)
    return current
  }
  useEffect(() => {
    latestEnd.current = onEnd
  })
  // A control removed in mid-drag gets no pointerup.
  useEffect(
    () => () => {
      if (release()?.moved) latestEnd.current?.()
    },
    [],
  )

  const along = (event: PointerEvent) => event.clientX - track.current!.getBoundingClientRect().left
  const timeAt = (x: number) => DAY_START + (x / width) * (DAY_END - DAY_START)

  const onPointerDown = (event: PointerEvent) => {
    if (follows || event.button !== 0 || !event.isPrimary) return
    const x = along(event)
    press.current = { x, hit: hitTest(bands, x, width), bands, sent: JSON.stringify(bands), moved: false }
    track.current!.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent) => {
    const x = along(event)
    setHover({ x, mouse: event.pointerType === 'mouse' })
    const current = press.current
    if (!current?.hit?.edge || (!current.moved && Math.abs(x - current.x) < DRAG_START)) return
    const { index, edge } = current.hit
    if (!current.moved) {
      current.moved = true
      const escape = (key: globalThis.KeyboardEvent) => {
        if (key.key !== 'Escape') return
        key.preventDefault()
        key.stopPropagation()
        release()
        onCancel?.()
      }
      // The window's capture phase, so the drag hears Escape before a popover does.
      window.addEventListener('keydown', escape, true)
      current.stopListening = () => window.removeEventListener('keydown', escape, true)
      setDragged({ index, edge })
      onStart?.()
    }
    // Counted from the periods as they were at the press, so a neighbor only pushed against is let go again.
    const next = moveEdge(current.bands, index, edge, current.bands[index]![edge] + timeAt(x) - timeAt(current.x))
    const sent = JSON.stringify(next)
    if (sent === current.sent) return
    current.sent = sent
    store(day, next)
  }
  const onPointerUp = (event: PointerEvent) => {
    const current = release()
    if (!current) return
    if (current.moved) return onEnd?.()
    if (event.type === 'pointercancel') return
    if (current.hit) {
      setActive(current.hit.index)
      toggle(current.hit.index)
    } else add(timeAt(current.x))
  }

  const onBlockKey = (index: number) => (event: KeyboardEvent) => {
    const { key, shiftKey, altKey, ctrlKey, metaKey } = event
    if (ctrlKey || metaKey) return
    const sideways = key === 'ArrowLeft' ? -STEP : key === 'ArrowRight' ? STEP : 0
    if ((shiftKey || altKey) && sideways) {
      const edge = shiftKey ? 'from' : 'to'
      store(day, moveEdge(bands, index, edge, bands[index]![edge] + sideways))
    } else if (key === 'Delete') {
      const next = blocks()[index + 1] ?? blocks()[index - 1] ?? track.current!
      next.focus()
      setActive(Math.max(0, Math.min(index, bands.length - 2)))
      store(day, removeBand(bands, index))
    } else {
      const next = nextIndex(key, index, bands.length)
      if (next === null) return
      blocks()[next]!.focus()
    }
    event.preventDefault()
    event.stopPropagation()
  }

  const menu: MenuItem[] = [
    ...DAY_TYPES.filter((target) => target !== day).map((target) => ({ label: `Copy to ${DAY_NAMES[target]}`, disabled: mixed, onSelect: () => store(target, bands) })),
    'line',
    { label: 'Clear', onSelect: () => store(day, []) },
  ]

  const hit = hover && !follows ? hitTest(bands, hover.x, width) : null
  const ghost = hover?.mouse && !hit && !follows && !dragged && !mixed ? addBand(bands, timeAt(hover.x)).find((band) => !bands.includes(band)) : undefined
  const tag = dragged && bands[dragged.index]?.[dragged.edge]
  const tabStop = Math.min(active, bands.length - 1)

  return (
    <div className="sch">
      <div className="sch-head">
        <Tabs label="Day" tabs={TABS} value={day} onChange={setDay} />
        <MenuButton iconOnly icon={Ellipsis} label="Schedule actions" items={menu} />
      </div>
      {day === 'sunday' && (
        <Switch
          label="Same as Saturday"
          checked={follows}
          // Saturdays that differ cannot be copied from here, so Sunday is left empty.
          onChange={(on) => onChange({ sunday: on ? 'saturday' : value.saturday === MIXED ? 'none' : value.saturday })}
        />
      )}
      <div className="sch-grid">
        <div className="sch-bar">
          <div
            ref={track}
            className="sch-track"
            role="group"
            aria-label="Periods"
            tabIndex={-1}
            data-follows={follows || undefined}
            data-over={dragged || hit?.edge ? 'edge' : hit || ghost ? 'period' : undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={() => setHover(null)}
          >
            {mixed && <span className="sch-mixed">Mixed</span>}
            {ghost && <span className="sch-ghost" style={span(ghost)} />}
            {bands.map((band, index) => (
              <Block
                key={index}
                band={band}
                width={((percent(band.to) - percent(band.from)) / 100) * width}
                chosen={index === openIndex}
                disabled={follows}
                tabIndex={index === tabStop ? 0 : -1}
                onFocus={() => setActive(index)}
                onPress={() => toggle(index)}
                onKeyDown={onBlockKey(index)}
              />
            ))}
          </div>
          {typeof tag === 'number' && (
            <span className="sch-tag num" style={{ left: `clamp(32px, ${percent(tag)}%, 100% - 32px)` }}>
              {timeLabel(tag)}
            </span>
          )}
        </div>
        <div className="sch-add">{free !== null && <IconButton icon={Plus} label="Add period" onClick={() => add(free)} />}</div>
        <div className="sch-hours" aria-hidden>
          {HOURS.map((time) => (
            <span key={time} style={{ left: `${percent(time)}%` }}>
              {hourLabel(time)}
            </span>
          ))}
        </div>
      </div>
      {open && chosen && anchor?.id === chosen.id && (
        <Popover key={chosen.id} at={anchor.rect} label="Period" onClose={() => setChosen((now) => (now?.id === anchor.id ? null : now))}>
          <PeriodForm
            band={open}
            onStart={onStart}
            onEnd={onEnd}
            onCancel={onCancel}
            onMove={(edge, minutes) => store(day, moveEdge(bands, openIndex, edge, minutes))}
            onEvery={(every) => store(day, setEvery(bands, openIndex, every))}
            onSplit={() => store(day, splitBand(bands, openIndex))}
            onDelete={() => {
              track.current!.focus()
              setChosen(null)
              store(day, removeBand(bands, openIndex))
            }}
          />
        </Popover>
      )}
    </div>
  )
}
