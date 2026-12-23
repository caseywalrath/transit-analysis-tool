import { Check } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Listed } from '../../data/catalog.ts'
import { SOURCES } from '../../sources.ts'
import { isCanceled } from '../../worker/client.ts'
import { run } from '../../worker/run.ts'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { useProject, useView } from '../hooks.ts'
import { dateText, isPast, warnings } from '../warnings.ts'
import { SourceLink } from './SourceLink.tsx'
import { addTimetable, ends, wantEnd } from './timetables.ts'

function Timetable({ one, isHere }: { one: Listed; isHere: boolean }) {
  const end = useSyncExternalStore(ends.subscribe, () => ends.get()[one.id])
  const row = useRef<HTMLButtonElement>(null)
  // Only once it can be seen: a whole country has thousands.
  useEffect(() => {
    const watch = new IntersectionObserver((seen) => { if (seen.some(({ isIntersecting }) => isIntersecting)) { watch.disconnect(); wantEnd(one) } })
    watch.observe(row.current!)
    return () => watch.disconnect()
  }, [one])
  return (
    <button ref={row} type="button" className="timetable" disabled={isHere} onClick={() => void addTimetable(one)}>
      <span className="timetable-name">{one.agency}</span>
      {one.name && <span>{one.name}</span>}
      {end && <span data-past={isPast(end) || undefined}>{`${isPast(end) ? 'Ended' : 'Ends'} ${dateText(end)}`}</span>}
      {isHere && <Check size={14} strokeWidth={2} aria-label="Added" />}
    </button>
  )
}

/** The timetables of the agencies around what the map shows. */
export function TimetablesPanel() {
  const box = useView((current) => current.box)
  const layers = useProject((project) => project.layers)
  const [found, setFound] = useState<Listed[] | null | undefined>(undefined)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let isCurrent = true
    void run('timetablesNear', { box }, { slot: 'timetablesNear' }).then((next) => { if (isCurrent) setFound(next) }, (error: unknown) => { if (isCurrent && !isCanceled(error)) setFound(null) })
    return () => { isCurrent = false }
  }, [box, tries])
  const here = new Set(Object.values(layers).flatMap(({ source }) => (source.kind === 'feed' && source.from ? [source.from.id] : [])))
  return (
    <>
      {found === undefined && <Progress label="Loading" share={null} />}
      {found === null && <div className="c-section"><Notice kind="error" text={warnings.timetablesFailed} action={{ label: 'Retry', onClick: () => { setFound(undefined); setTries(tries + 1) } }} /></div>}
      {found?.length === 0 && <div className="c-section"><Notice kind="warn" text={warnings.noTimetables} /></div>}
      {!!found?.length && <div className="c-section timetables">{found.map((one) => <Timetable key={one.id} one={one} isHere={here.has(one.id)} />)}</div>}
      {found && <div className="c-section add-last"><SourceLink {...SOURCES.mobilityDatabase} /></div>}
    </>
  )
}
