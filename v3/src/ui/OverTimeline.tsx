// The periods of an area profile over time, along the bottom of the map. The bars are the whole area's own figure. One handle chooses a period, and two what is compared.
import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { figureOf } from '../engines/profile.ts'
import { amount } from '../format.ts'
import { changeIn, figureShown, overOf, periodsShown, showPeriods, shownText, totalIn, type PeriodsShown } from '../project/overTime.ts'
import type { AreaProfileResult, Id, OverTime, Project } from '../project/types.ts'
import { resultHidden } from '../project/studyAreas.ts'
import { store } from '../session.ts'
import { view } from '../view.ts'
import { Segmented } from './controls/Segmented.tsx'
import { useProject, useResults, useView } from './hooks.ts'
import { marginText } from './Num.tsx'
import { stopPresenting } from './presenting.ts'
import { changeText } from './results/profileRows.ts'
import { useHeight } from './useHeight.ts'

interface OverShown { result: AreaProfileResult; over: OverTime; shown: PeriodsShown }
/** What the timeline is of. Null while it does not show, as while something is drawn. */
export function overShown(project: Project, selected: readonly Id[], tool: string): OverShown | null {
  const result = selected.length === 1 && tool === 'select' ? project.results[selected[0]!] : undefined
  if (result?.kind !== 'areaProfile' || resultHidden(project, result)) return null
  const over = overOf(result)
  const shown = over && periodsShown(result, over)
  return shown ? { result, over, shown } : null
}
export function useOver(): OverShown | null {
  const [project, selected, tool] = [useProject((current) => current), useView((current) => current.selected), useView((current) => current.tool)]
  return overShown(project, selected, tool)
}

const VIEWS = [{ value: 'level', label: 'Level' }, { value: 'change', label: 'Change' }] as const
type Handle = 'from' | 'to'
export function OverTimeline({ onHeight }: { onHeight: (height: number) => void }) {
  const { result, over, shown } = useOver()!
  const { stale } = useResults()
  const holder = useHeight(onHeight)
  const track = useRef<HTMLDivElement>(null)
  const held = useRef<Handle | null>(null)
  const { all, from, to, isChange } = shown
  const id = figureShown(result.shade)
  const { label, unit } = figureOf(id)
  const [first, last] = [all[from]!, all[to]!]
  const totals = all.map((period) => totalIn(over, id, period).value!)
  const most = Math.max(...totals) || 1
  const difference = changeIn(over, id, first, last)

  const go = (change: Partial<PeriodsShown>) => {
    // As the timeline is now, since several moves can come before it is drawn again.
    const own = store.get().results[result.id] as AreaProfileResult
    const now = periodsShown(own, over)!
    const next = { ...now, ...change }
    if (next.from === now.from && next.to === now.to && next.isChange === now.isChange) return
    store.edit('Set period', (draft) => showPeriods(draft.results[result.id] as AreaProfileResult, next))
  }
  const move = (handle: Handle, at: number) => go(handle === 'from' ? { from: Math.max(0, Math.min(at, to - 1)) } : { to: Math.min(all.length - 1, Math.max(at, isChange ? from + 1 : 0)) })
  const placeAt = (event: PointerEvent) => {
    const { left, width } = track.current!.getBoundingClientRect()
    return Math.min(all.length - 1, Math.max(0, Math.floor(((event.clientX - left) / width) * all.length)))
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button) return
    const at = placeAt(event)
    held.current = isChange && Math.abs(at - from) < Math.abs(at - to) ? 'from' : 'to'
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.querySelector<HTMLInputElement>(`[data-handle="${held.current}"]`)?.focus()
    store.beginGesture('Set period')
    move(held.current, at)
  }
  const release = () => {
    if (!held.current) return
    held.current = null
    store.endGesture()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    // The shortcuts of the app leave fields alone.
    if (event.key !== 'Escape') return
    if (view.get().presenting) stopPresenting()
    else (event.target as HTMLElement).blur()
  }
  const middle = (at: number) => `${(100 * (at + 0.5)) / all.length}%`
  const valueOf = (at: number) => amount(unit, totals[at]!)
  return (
    <section ref={holder} className="timeline float" aria-label="Timeline" data-stale={stale.has(result.id) || undefined}>
      <div className="timeline-head">
        {all.length > 1 && <Segmented<'level' | 'change'> label="Map" options={[...VIEWS]} value={isChange ? 'change' : 'level'} onChange={(next) => go({ isChange: next === 'change', ...(next === 'change' && to === 0 && { to: 1 }) })} />}
        <strong className="num">{shownText(shown)}</strong>
        <span className="timeline-figures num">
          <span>{label}</span>
          <span>{isChange ? `${valueOf(from)} to ${valueOf(to)}` : valueOf(to)}<small>{isChange ? difference && changeText(unit, totalIn(over, id, first).value!, difference) : marginText(totalIn(over, id, last).margin, (margin) => amount(unit, margin))}</small></span>
        </span>
      </div>
      <div ref={track} className="timeline-track timeline-periods" onPointerDown={onPointerDown} onPointerMove={(event) => { if (held.current) move(held.current, placeAt(event)) }} onPointerUp={release} onPointerCancel={release} onKeyDown={onKeyDown}>
        <div className="timeline-chart" aria-hidden>
          {isChange && <span className="timeline-between" style={{ left: middle(from), right: `calc(100% - ${middle(to)})` }} />}
          {all.map((period, at) => <span key={period.at} className="timeline-bar" data-on={at === to || (isChange && at === from) || undefined}><i style={{ height: `${(100 * totals[at]!) / most}%` }} /></span>)}
        </div>
        {(isChange ? ['from', 'to'] as const : ['to'] as const).map((handle) => {
          const at = shown[handle]
          return (
            <span key={handle}>
              <input type="range" data-handle={handle} min={0} max={all.length - 1} step={1} value={at} aria-label={isChange ? handle === 'from' ? 'First period' : 'Last period' : 'Period'} aria-valuetext={`${all[at]!.label}, ${valueOf(at)}`} onChange={({ target }) => move(handle, Number(target.value))} />
              <span className="timeline-grip" aria-hidden style={{ left: middle(at) }} />
            </span>
          )
        })}
      </div>
      <div className="timeline-years num" aria-hidden>{all.map(({ at, label: name }) => <span key={at}>{name}</span>)}</div>
    </section>
  )
}
