// A simulated day of a Microtransit result, along the bottom of the map: a button that plays it, the clock and how far the day is.
import { Play, Square } from 'lucide-react'
import { DAY_NAMES, timeLabel } from '../format.ts'
import { dayShown } from '../project/microtransit.ts'
import { resultHidden } from '../project/studyAreas.ts'
import type { MicrotransitResult } from '../project/types.ts'
import { endReplay, playDay, replay } from '../replay.ts'
import { IconButton } from './controls/IconButton.tsx'
import { useProject, useResults, useStore, useView } from './hooks.ts'
import { useHeight } from './useHeight.ts'
import { warnings } from './warnings.ts'

/** The result whose day can be played: the one that is selected and shows. An answer that is out of date has no trips of its own. */
export function usePlayable(): MicrotransitResult | null {
  const project = useProject((current) => current)
  const [selected, tool] = [useView((current) => current.selected), useView((current) => current.tool)]
  const { stale, kept } = useResults()
  const result = selected.length === 1 && tool === 'select' ? project.results[selected[0]!] : undefined
  if (result?.kind !== 'microtransit' || !result.output || resultHidden(project, result) || stale.has(result.id) || kept.has(result.id)) return null
  const day = dayShown(result.output)
  return result.output.zones.some(({ cases }) => cases[1]?.[day]?.trips && cases[1][day].vehicles) ? result : null
}
export function ReplayBar({ onHeight }: { onHeight: (height: number) => void }) {
  const project = useProject((current) => current)
  const result = usePlayable()!
  const { one, at, failed } = useStore(replay)
  const holder = useHeight(onHeight)
  const day = dayShown(result.output!)
  const name = `Simulated ${day === 'weekday' ? day : DAY_NAMES[day]}`
  const isOn = one?.id === result.id
  const span = isOn ? one.day : null
  const share = span && at !== null ? (at - span.from) / (span.to - span.from) : 0
  return (
    <section ref={holder} className="timeline float replay" aria-label={name}>
      <IconButton icon={isOn ? Square : Play} label={isOn ? 'Stop' : 'Play'} onClick={() => { if (isOn) endReplay(); else void playDay(project, result) }} />
      <span className="replay-name">{failed === result.id ? warnings.noReplay : name}</span>
      <div className="replay-track" aria-hidden aria-busy={(isOn && !span) || undefined}><span style={{ width: `${Math.min(1, share) * 100}%` }} /></div>
      <strong className="num">{isOn && at !== null ? timeLabel(at) : ''}</strong>
    </section>
  )
}
