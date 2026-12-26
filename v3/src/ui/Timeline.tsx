// The area in service at every time of a day, along the bottom of the map. Dragging the handle moves the map, the legend and the panel.
import { useLayoutEffect, useMemo, useRef, type KeyboardEvent } from 'react'
import { peaksOf } from '../analyses/index.ts'
import type { AdaTimes } from '../data/adaArea.ts'
import { DAY_END, DAY_START, STEP } from '../engines/schedule.ts'
import { DAY_NAMES, oneMile, timeLabel, whole } from '../format.ts'
import { momentColors } from '../legend.ts'
import type { DayType } from '../project/types.ts'
import { retryTimeline, timeline } from '../timeline.ts'
import { view } from '../view.ts'
import { Notice } from './controls/Notice.tsx'
import { Progress } from './controls/Progress.tsx'
import { Segmented } from './controls/Segmented.tsx'
import { DAYS } from './days.ts'
import { useMoment, useProject, useResults, useStore } from './hooks.ts'
import { usePaper } from './Legend.tsx'
import { stopPresenting } from './presenting.ts'
import { signed } from './results/ComparedTable.tsx'
import { Hours, percent, span } from './schedule/bars.tsx'
import { problemText } from './warnings.ts'

/** The last time that has a stretch of its own. */
const LAST = DAY_END - STEP
const go = (at: number) => view.set({ moment: { ...view.get().moment, at: Math.min(LAST, Math.max(DAY_START, at)) } })
/** From when to when anything is in service. */
function serviceOf(times: AdaTimes | undefined): [number, number] {
  const steps = times?.steps.filter(({ now, before }) => now.routes || before?.routes) ?? []
  return steps.length ? [steps[0]!.from, steps.at(-1)!.to - STEP] : [DAY_START, LAST]
}

/** `onHeight` is told how much of the map it takes. */
export function Timeline({ onHeight }: { onHeight: (height: number) => void }) {
  const moment = useMoment()
  const { days, progress, problem } = useStore(timeline)
  const { stale } = useResults()
  const holder = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const measure = () => onHeight(holder.current!.offsetHeight)
    measure()
    const resized = new ResizeObserver(measure)
    resized.observe(holder.current!)
    return () => { resized.disconnect(); onHeight(0) }
  }, [])
  const { day, at, step } = moment!
  const times = days[day]
  const isCompared = !!moment!.result.output!.changed
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const [first, last] = serviceOf(times)
    const to = { PageUp: at + 60, PageDown: at - 60, Home: first, End: last }[event.key]
    if (to !== undefined) {
      event.preventDefault()
      go(to)
    } else if (event.key === 'Escape') {
      // The shortcuts of the app leave fields alone.
      if (view.get().presenting) stopPresenting()
      else event.currentTarget.blur()
    }
  }
  const area = step && `${oneMile(step.now.sqMi)} sq mi`
  return (
    <section ref={holder} className="timeline float" aria-label="Timeline" data-stale={stale.has(moment!.result.id) || undefined}>
      <div className="timeline-head">
        <Segmented<DayType> label="Day" options={DAYS} value={day} onChange={(next) => view.set({ moment: { day: next, at } })} />
        <strong className="num">{timeLabel(at)}</strong>
        {step && <span className="timeline-figures num">
          <span>{area}{step.before && <small>{signed(step.now.sqMi - step.before.sqMi, oneMile)}</small>}</span>
          <span>{`${whole(step.now.routes)} transit route${step.now.routes === 1 ? '' : 's'}`}{step.before && <small>{signed(step.now.routes - step.before.routes, whole)}</small>}</span>
        </span>}
      </div>
      <div className="timeline-track" aria-busy={(!times && !problem) || undefined}>
        <Chart day={day} times={times} isCompared={isCompared} />
        <input
          type="range" min={DAY_START} max={DAY_END} step={STEP} value={at} aria-label="Time of day" aria-valuetext={[DAY_NAMES[day], timeLabel(at), area].filter(Boolean).join(', ')}
          onChange={({ target }) => go(Number(target.value))} onKeyDown={onKeyDown}
        />
        <span className="timeline-grip" aria-hidden style={{ left: `${percent(at)}%` }} />
      </div>
      <Hours />
      {problem && !times ? <Notice kind="warn" text={problemText(problem)} action={{ label: 'Retry', onClick: retryTimeline }} /> : !times && <Progress label="Calculating" share={progress || null} />}
    </section>
  )
}

/** In units of the drawing, which is stretched to its place. The hours are in steps of 15 minutes. */
const HIGH = 100
/** The room above the peak extent, for the names of the peaks. */
const ROOM = 1.45
function Chart({ day, times, isCompared }: { day: DayType; times: AdaTimes | undefined; isCompared: boolean }) {
  const { days } = useStore(timeline)
  const { result } = useMoment()!
  const study = useProject((project) => project.study)
  const { now } = momentColors(result, usePaper())
  const { sqMi, changed } = result.output!
  const extent = changed ? changed.reduce((sum, one) => sum + one.sqMi, 0) : sqMi
  /** Kept, gained and lost lie on each other. Without two networks there is one. */
  const { paths, top } = useMemo(() => {
    const sizes = ({ changedSqMi, now: { sqMi: own } }: AdaTimes['steps'][number]) => (changedSqMi ? [changedSqMi[1]!, changedSqMi[0]!, changedSqMi[2]!] : [own])
    // All days have one scale. An evening can reach beyond the peak extent.
    const most = Math.max(extent * ROOM, ...Object.values(days).flatMap(({ steps }) => steps.map((step) => sizes(step).reduce((sum, size) => sum + size, 0) * 1.05)), 0.01)
    const y = (size: number) => (HIGH * (1 - size / most)).toFixed(2)
    const x = (minutes: number) => (minutes - DAY_START) / STEP
    const found = (times ? sizes(times.steps[0]!) : []).map((_, layer) => times!.steps.flatMap((step) => {
      const all = sizes(step)
      const under = all.slice(0, layer).reduce((sum, size) => sum + size, 0)
      return all[layer] ? [`M${x(step.from)} ${y(under)}V${y(under + all[layer])}H${x(step.to)}V${y(under)}Z`] : []
    }).join(''))
    return { paths: found, top: Number(y(extent)) }
  }, [times, days, extent])
  const colors = isCompared ? [now[1]!, now[0]!, now[2]!] : [now[0]!]
  const label = result.inputs.basis === 'all' ? 'All service hours' : 'Peak extent'
  return (
    <div className="timeline-chart" aria-hidden>
      {day === 'weekday' && peaksOf(study).map((peak) => <span key={peak.from} className="timeline-peak" style={span(peak)}>{study.dayParts.findLast((part) => part.from === peak.from)?.name}</span>)}
      <svg viewBox={`0 0 ${(DAY_END - DAY_START) / STEP} ${HIGH}`} preserveAspectRatio="none">
        {paths.map((path, i) => <path key={i} d={path} fill={colors[i]} />)}
      </svg>
      {extent > 0 && <span className="timeline-extent" style={{ top: `${top}%` }}>{label}</span>}
    </div>
  )
}
