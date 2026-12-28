// The printed pages. They are there, out of sight, only from asking for them until the print window closes.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { baseMapFor, paperOf } from '../../baseMaps.ts'
import { dollars, whole } from '../../format.ts'
import { legendOf, momentText, type LegendPart } from '../../legend.ts'
import { legendsNow } from '../../legendState.ts'
import { asAnswered } from '../../project/asAnswered.ts'
import type { Project, Result } from '../../project/types.ts'
import { titleOf } from '../../feeds.ts'
import { store } from '../../session.ts'
import { DAYS } from '../days.ts'
import { Value } from '../details/Value.tsx'
import { Dialog } from '../controls/Dialog.tsx'
import { Progress } from '../controls/Progress.tsx'
import { useResults } from '../hooks.ts'
import { Paper, Swatch } from '../Legend.tsx'
import { Badge } from '../list/Mark.tsx'
import { answerOf } from '../results/ResultDetails.tsx'
import { Bar, Hours } from '../schedule/bars.tsx'
import { timeLabel } from '../schedule/times.ts'
import { shownMoment } from '../../timeline.ts'
import { mappedMoment } from '../../corridors.ts'
import { view } from '../../view.ts'
import { warnings } from '../warnings.ts'
import { donePrinting, printing, stopPrinting, type Page } from './printing.ts'
import { adjustedFor, askedOf, sourcesOf, type Said } from './said.ts'
import type { Sheet } from './sheets.ts'

const Rows = ({ title, rows }: { title: string; rows: readonly Said[] }) => (rows.length ? (
  <p><b>{title}</b>{rows.map(([label, value]) => <span key={label}>{`${label} `}<i>{value}</i></span>)}</p>
) : null)
const Sources = ({ names }: { names: readonly string[] }) => (names.length ? <p><b>Sources</b>{names.map((name) => <span key={name}>{name}</span>)}</p> : null)

const Legend = ({ parts }: { parts: readonly LegendPart[] }) => parts.map(({ key, title, unit, rows }) => (
  <div key={key} className="legend-part">
    {title && <h2>{title}</h2>}
    {unit && <div className="legend-unit">{unit}</div>}
    {rows.map(({ label, color, colors }) => <div key={label} className="legend-row"><Swatch color={color} colors={colors} /><span className="num">{label}</span></div>)}
  </div>
))
const uniqueRows = (rows: readonly Said[]): Said[] => [...new Map(rows.map((row) => [row.join(), row])).values()]

/** One map with what is to say about it. Figures that do not fit beside the map follow on the next page. */
function MapPage({ project, picture, results }: { project: Project; picture: string; results: readonly Result[] }) {
  const { stale, kept } = useResults()
  const [only, ...others] = results
  const one = only && !others.length ? only : null
  const paper = paperOf(baseMapFor(view.get().baseMap, 'light'))
  const answer = one && <div className="answer"><Paper value={paper}>{answerOf(project, asAnswered(one))}</Paper></div>
  const [parts, setParts] = useState(() => legendOf(project, paper, view.get().network, mappedMoment(project), legendsNow(project)))
  const [moment] = useState(() => { const found = shownMoment(project); return found?.step && found.result.id === one?.id ? found : null })
  const [isLong, setIsLong] = useState(false)
  const side = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // Figures by class have its colors, so the legend would say the same twice.
    const named = new Set([...side.current!.querySelectorAll('.answer th:has(.swatch)')].map(({ textContent }) => textContent))
    const own = parts.find(({ key }) => key === one?.id)
    if (own?.rows.every(({ label }) => named.has(label))) return setParts(parts.filter((part) => part !== own))
    if (side.current!.scrollHeight > side.current!.clientHeight + 1) setIsLong(true)
  }, [parts])
  return (
    <>
      <section className="print-page print-map">
        <header>
          <div>
            {one && <div className="print-over">{project.name}</div>}
            <h1>{one?.name ?? project.name}{results.some(({ id }) => stale.has(id) || kept.has(id)) && <span className="print-old">{warnings.outOfDate}</span>}</h1>
          </div>
          <Today />
        </header>
        <div className="print-body">
          <img src={picture} alt="" />
          <div ref={side} className="print-side">
            <Legend parts={parts} />
            {!isLong && answer}
          </div>
        </div>
        <footer>
          {one && <Rows title="Method" rows={[...askedOf(project, one), ...(moment ? [['In service', momentText(moment)] as Said] : [])]} />}
          <Rows title="Adjusted" rows={uniqueRows(results.flatMap((result) => adjustedFor(project, result)))} />
          <Sources names={sourcesOf(project, results)} />
        </footer>
      </section>
      {isLong && <section className="print-page"><div className="print-over">{one!.name}</div><div className="print-more">{answer}</div></section>}
    </>
  )
}
const Today = () => <span className="print-date">{new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span>

function SheetPage({ project, sheet }: { project: Project; sheet: Sheet }) {
  const { days, figures, yearly, transfers, busiest, notes } = sheet
  const row = (label: string, cell: (day: Sheet['days']['weekday']) => string, year = '') => {
    const cells = DAYS.map(({ value }) => cell(days[value]))
    return [...cells, year].some(Boolean) && <tr key={label}><th scope="row">{label}</th>{[...cells, year].map((text, i) => <td key={i} className="num">{text}</td>)}</tr>
  }
  const hasYear = !!figures && figures.year.trips > 0
  return (
    <section className="print-page print-sheet">
      <header>
        <div>
          <div className="print-over">{project.name}</div>
          <h1><Badge route={sheet} /><span>{sheet.name || sheet.number}</span></h1>
          <div className="print-over">{sheet.about.join(' · ')}</div>
        </div>
        <Today />
      </header>
      <img src={sheet.picture} alt="" />
      <div className="sch-days">
        {DAYS.map(({ value, label }) => days[value].bands.length > 0 && <div key={value} className="sch-day"><span className="c-row-label">{label}</span><Bar bands={days[value].bands} /></div>)}
        <Hours />
      </div>
      <div className="print-two">
        <table className="figures">
          <thead><tr><td />{DAYS.map(({ value, label }) => <th key={value} scope="col">{label}</th>)}<th scope="col">Year</th></tr></thead>
          <tbody>
            {row('First trip', ({ span }) => (span ? timeLabel(Math.round(span[0])) : ''))}
            {row('Last trip', ({ span }) => (span ? timeLabel(Math.round(span[1])) : ''))}
            {row('Trips', ({ figures: own }) => (own ? whole(own.trips) : ''), hasYear ? whole(figures.year.trips) : '')}
            {row('Revenue hours', ({ figures: own }) => (own ? whole(own.hours) : ''), hasYear ? whole(figures.year.hours) : '')}
            {row('Vehicles', ({ figures: own }) => (own ? whole(own.vehicles) : ''))}
            {row('Cost', ({ figures: own }) => (own ? dollars(own.cost) : ''), hasYear ? dollars(figures.year.cost) : '')}
            {row('Riders', ({ riders }) => (riders === undefined ? '' : whole(riders)), yearly ? whole(yearly.riders) : '')}
            {row('Riders per hour', ({ riders, figures: own }) => (riders === undefined || !own?.hours ? '' : (riders / own.hours).toFixed(1)), yearly?.perHour ? yearly.perHour.toFixed(1) : '')}
          </tbody>
        </table>
        <div>{sheet.values.map(([label, value]) => <Value key={label} label={label}>{value}</Value>)}</div>
      </div>
      {transfers.length > 0 && <><h2>Transfers</h2><div className="print-badges">{transfers.map((route) => <span key={route.key}><Badge route={route} />{transfers.length <= 12 && route.name}</span>)}</div></>}
      {busiest.length > 0 && <><h2>Busiest stops</h2><div className="print-stops">{busiest.map(({ name, riders }, i) => <Value key={i} label={name}>{whole(riders)}</Value>)}</div></>}
      {notes && <><h2>Notes</h2><p className="print-notes">{notes}</p></>}
      <footer>
        <Rows title="Method" rows={sheet.method} />
        <Rows title="Adjusted" rows={sheet.adjusted} />
        <Sources names={sheet.sources} />
      </footer>
    </section>
  )
}

function Pages({ page }: { page: Page }): ReactNode {
  const holder = useRef<HTMLDivElement>(null)
  // As it was when it was asked for.
  const [project] = useState(store.get)
  useEffect(() => {
    let isGone = false
    const before = document.title
    const { results, sheets } = { results: [], sheets: [], ...page }
    // The name that a PDF is offered to be saved by.
    document.title = page.kind === 'sheets' ? (sheets.length === 1 ? titleOf(sheets[0]!) : `${project.name} transit routes`) : results.length === 1 ? `${project.name}, ${results[0]!.name}` : project.name
    void Promise.all([document.fonts.ready, ...[...holder.current!.querySelectorAll('img')].map((image) => image.decode().catch(() => {}))]).then(() => {
      if (isGone) return
      addEventListener('afterprint', donePrinting, { once: true })
      print()
    })
    return () => {
      isGone = true
      document.title = before
      removeEventListener('afterprint', donePrinting)
    }
  }, [])
  return (
    <div ref={holder} className="print" inert>
      <style>{`@page{size:${page.kind === 'map' ? 'landscape' : 'portrait'};margin:.5in}`}</style>
      {page.kind === 'map' ? <MapPage project={project} {...page} /> : page.sheets.map((sheet) => <SheetPage key={sheet.key} project={project} sheet={sheet} />)}
    </div>
  )
}
export function PrintHost() {
  const { work, page } = useSyncExternalStore(printing.subscribe, printing.get)
  return (
    <>
      {work && <Dialog title={work.title} onClose={stopPrinting}><Progress label={work.title} share={work.share} /></Dialog>}
      {page && createPortal(<Pages page={page} />, document.body)}
    </>
  )
}
