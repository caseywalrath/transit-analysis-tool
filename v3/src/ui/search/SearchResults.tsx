// What the search found, in groups, and what was used before while nothing is typed yet.
import { BusFront, Search, SquarePlus } from 'lucide-react'
import { Fragment, useState, type ReactNode } from 'react'
import type { Listed } from '../../data/catalog.ts'
import type { Place } from '../../data/placeSearch.ts'
import { whole } from '../../format.ts'
import { layerLook } from '../../project/looks.ts'
import { usedBy } from '../../project/items.ts'
import type { Project } from '../../project/types.ts'
import { Button } from '../controls/Button.tsx'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Mark } from '../list/Mark.tsx'
import { FigureName } from '../FigureName.tsx'
import { useResults } from '../hooks.ts'
import { warnings } from '../warnings.ts'
import type { AppEntry, ContentEntry, FigureEntry, FoundEntry, ItemEntry } from './entries.ts'

export type Looked = 'waiting' | 'failed' | 'none' | readonly Place[] | null
/** The feeds of agencies with the typed name. */
export type Agencies = 'waiting' | 'failed' | readonly Listed[] | null
/** The place whose outline is being fetched, or could not be. */
export type Outline = { place: Place; failed: boolean } | null
/** More than this wait for Show all. */
const FEW = 5

function ItemRow({ project, entry: { row, run } }: { project: Project; entry: ItemEntry }) {
  const numbers = (usedBy(project).get(row.id) ?? []).map((id) => project.transitRoutes[id]!.number).filter(Boolean)
  const name = row.item.name || ('number' in row.item && row.item.number)
  return (
    <button type="button" className="row found" title={name || undefined} onClick={run}>
      <Mark kind={row.kind} item={row.item} />
      <span className="row-name">{name}</span>
      {numbers.length > 0 && <span className="row-routes">{numbers.join(', ')}</span>}
    </button>
  )
}
function AppRow({ entry: { name, part, heading, value, icon: Icon, about, disabled, run } }: { entry: AppEntry }) {
  return (
    <button
      type="button" className="row found app-found" aria-disabled={disabled || undefined}
      // The whole row, since the panel is narrow. For an analysis, what it is for or what it needs.
      title={about ?? [part ? `${part}: ${name}` : name, value].filter(Boolean).join(', ')}
      onClick={disabled ? undefined : run}
    >
      <Icon className="mark" size={16} strokeWidth={1.75} aria-hidden />
      <span className="row-name">{name}</span>
      {(part ?? heading) && <span className="row-context"><span>{part ?? heading}</span></span>}
      {value && <span className="row-value num">{value}</span>}
    </button>
  )
}
/** Nothing here is cut: a number without its source can be misread. */
function FigureRow({ project, entry: { name, part, sides, from, run } }: { project: Project; entry: FigureEntry }) {
  const result = project.results[from.id]
  // Also while it is worked out again, since the old figure still shows.
  const { stale, kept } = useResults()
  const isOld = stale.has(from.id) || kept.has(from.id)
  return (
    <button type="button" className="row found figure-found" onClick={run}>
      {result && <Mark kind="result" item={result} />}
      <span className="figure-what">
        <span className="figure-line">
          <span className="figure-name"><span><FigureName label={name} inButton /></span>{part && <small>{part}</small>}</span>
          <span className="figure-sides num">{sides.map(({ name: side, text }) => <span key={side ?? ''}>{side && <small>{side}</small>}{text}</span>)}</span>
        </span>
        <span className="figure-from">{from.name}{isOld && <span className="row-dot" role="img" aria-label={warnings.outOfDate} title={warnings.outOfDate} />}</span>
      </span>
    </button>
  )
}
const StopMark = ({ color }: { color: string }) => (
  <svg className="mark mark-data" style={{ '--data': color } as React.CSSProperties} width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    <circle cx="8" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
)
const ContentRow = ({ entry: { name, part, count, layer, isStop, run } }: { entry: ContentEntry }) => (
  <button type="button" className="row found app-found" title={`${name}, ${part}`} onClick={run}>
    {isStop ? <StopMark color={layerLook(layer).color} /> : <Mark kind="layer" item={layer} />}
    <span className="row-name">{name}</span>
    <span className="row-context"><span>{part}</span></span>
    {count && <span className="row-value num" title="Shapes">{whole(count)}</span>}
  </button>
)
export function EntryRow({ project, entry }: { project: Project; entry: FoundEntry }) {
  if (entry.group === 'items') return <ItemRow project={project} entry={entry} />
  if (entry.group === 'contents') return <ContentRow entry={entry} />
  return entry.group === 'figures' ? <FigureRow project={project} entry={entry} /> : <AppRow entry={entry} />
}

/** Nothing without entries. Another text starts with it folded again. */
export function Group({ project, title, entries, total = entries.length, text = '', isLate }: { project: Project; title: string; entries: readonly FoundEntry[]; /** When there are more than those. */ total?: number; text?: string; /** Can come after the rest, so Enter in the field leaves it alone. */ isLate?: boolean }) {
  const [wholeFor, setWholeFor] = useState<string | null>(null)
  if (!entries.length) return null
  const isCut = wholeFor !== text && entries.length > FEW
  return (
    <section aria-label={title} data-late={isLate}>
      <h2 className="heading">{title}</h2>
      {(isCut ? entries.slice(0, FEW) : entries).map((entry) => <EntryRow key={entry.id} project={project} entry={entry} />)}
      {isCut && (
        <button
          type="button" className="row found show-all" aria-label={`Show all, ${title}`}
          onClick={({ currentTarget }) => {
            const before = currentTarget.previousElementSibling
            setWholeFor(text)
            // This button goes, and the first row that comes takes its place.
            requestAnimationFrame(() => (before?.nextElementSibling as HTMLElement | null)?.focus())
          }}
        >
          Show all
        </button>
      )}
      {!isCut && total > entries.length && <p className="shown-of num">{`${whole(entries.length)} of ${whole(total)}`}</p>}
    </section>
  )
}

interface PlacesProps { looked: Looked; outline: Outline; onLookUp: () => void; onGo: (place: Place) => void; onAddBoundary: (place: Place) => void }
/** Asked for only on request, since the service does not allow it while typing. */
export function Places({ looked, outline, onLookUp, onGo, onAddBoundary }: PlacesProps): ReactNode {
  if (looked === null) return (
    <button type="button" className="row found" onClick={onLookUp}>
      <Search className="mark" size={16} strokeWidth={1.75} aria-hidden />
      <span className="row-name">Search places</span>
    </button>
  )
  if (looked === 'waiting') return <Progress label="Searching" share={null} />
  if (looked === 'failed') return <Notice kind="error" text={warnings.searchFailed} action={{ label: 'Retry', onClick: onLookUp }} />
  if (looked === 'none') return <Notice kind="error" text={warnings.noPlaces} />
  return (
    <>
      <h2 className="heading">Places</h2>
      {looked.map((place) => (
        <Fragment key={`${place.name}|${place.context}`}>
          <button type="button" className="row found place" onClick={() => onGo(place)}>
            <span className="row-name">{place.name}</span>
            {place.context && <span className="row-context" title={place.context}>{place.context}</span>}
          </button>
          {place.boundary && (
            <div className="place-action">
              <Button kind="quiet" icon={SquarePlus} disabled={outline?.failed === false} onClick={() => onAddBoundary(place)}>
                Add boundary<span className="sr-only"> of {place.name}</span>
              </Button>
            </div>
          )}
          {outline?.place === place && (outline.failed ? <Notice kind="error" text={warnings.noBoundary} /> : <Progress label="Adding boundary" share={null} />)}
        </Fragment>
      ))}
    </>
  )
}

/** Those of the list of feeds, which is searched here. */
export function Agencies({ agencies, onChoose, onRetry }: { agencies: Agencies; onChoose: (one: Listed) => void; onRetry: () => void }): ReactNode {
  const [isWhole, setWhole] = useState(false)
  if (agencies === null || (typeof agencies !== 'string' && !agencies.length)) return null
  const shown = typeof agencies === 'string' ? [] : isWhole ? agencies : agencies.slice(0, FEW)
  return (
    <section aria-label="GTFS feeds" data-late>
      <h2 className="heading">GTFS feeds</h2>
      {agencies === 'waiting' && <Progress label="Loading" share={null} />}
      {agencies === 'failed' && <Notice kind="error" text={warnings.timetablesFailed} action={{ label: 'Retry', onClick: onRetry }} />}
      {shown.map((one) => (
        <button key={one.id} type="button" className="row found app-found" title={[one.agency, one.name].filter(Boolean).join(', ')} onClick={() => onChoose(one)}>
          <BusFront className="mark" size={16} strokeWidth={1.75} aria-hidden />
          <span className="row-name">{one.agency}</span>
          {one.name && <span className="row-context"><span>{one.name}</span></span>}
        </button>
      ))}
      {shown.length < agencies.length && typeof agencies !== 'string' && <button type="button" className="row found show-all" aria-label="Show all, GTFS feeds" onClick={() => setWhole(true)}>Show all</button>}
    </section>
  )
}
