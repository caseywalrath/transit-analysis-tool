// Why a transit route or a segment has its rating: what its residents and jobs add up to, and where that stands in the network.
import type { CSSProperties } from 'react'
import { PER_JOB, RATINGS } from '../../engines/demand.ts'
import type { Ranks } from '../../engines/ranks.ts'
import { whole } from '../../format.ts'
import { Section } from '../controls/Section.tsx'
import { Value } from '../details/Value.tsx'
import { Swatch } from '../Legend.tsx'

export interface Rated { residents: number; jobs: number; acres?: number | undefined; density?: number | null | undefined; supports: number | null; ranks?: Ranks | undefined }
interface RatingPanelProps {
  title: string
  /** What to say beside the title, and under it. */
  length: string | null
  ends?: readonly [string, string]
  rated: Rated
  /** What each rating starts at, the highest first. */
  limits: readonly number[]
  colors: readonly string[]
  /** What it is ranked among. */
  among: 'routes' | 'route miles'
}

/** The highest rating goes on for half of what it starts at, unless there is more to show. */
const BEYOND = 1.5
const [RESIDENTS, JOBS] = ['var(--residents)', 'var(--jobs)']
const one = (value: number) => value.toFixed(1)
const ordinal = (value: number) => `${value}${value % 100 > 10 && value % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][value % 10] ?? 'th'}`

export function RatingPanel({ title, length, ends, rated, limits, colors, among }: RatingPanelProps) {
  const { residents, jobs, acres, density, supports, ranks } = rated
  const perAcre = acres && density != null && limits.length ? { residents: residents / acres, jobs: jobs / acres } : null
  return (
    <Section name="Chosen" title={title} actions={length && <span className="beside-title num">{length}</span>}>
      {ends && <p className="rating-ends"><span>{ends[0]}</span><span>{ends[1]}</span></p>}
      {supports !== null && (
        <div className="rating-head">
          <strong><Swatch color={colors[supports]} />{RATINGS[supports]}</strong>
          {density != null && <span><strong className="num">{one(density)}</strong> per acre</span>}
        </div>
      )}
      {perAcre && supports !== null && <RatingBar residents={perAcre.residents} jobs={PER_JOB * perAcre.jobs} supports={supports} limits={limits} colors={colors} />}
      {perAcre ? (
        <table className="figures">
          <thead><tr><td /><th scope="col">Total</th><th scope="col">Per acre</th><th scope="col">Counted</th></tr></thead>
          <tbody>
            <tr><th scope="row"><span><Swatch color={RESIDENTS} />Residents</span></th><td className="num">{whole(residents)}</td><td className="num">{one(perAcre.residents)}</td><td className="num">{one(perAcre.residents)}</td></tr>
            <tr><th scope="row"><span><Swatch color={JOBS} />{`Jobs (× ${PER_JOB})`}</span></th><td className="num">{whole(jobs)}</td><td className="num">{one(perAcre.jobs)}</td><td className="num">{one(PER_JOB * perAcre.jobs)}</td></tr>
          </tbody>
        </table>
      ) : <><Value label="Residents nearby">{whole(residents)}</Value><Value label="Jobs nearby">{whole(jobs)}</Value></>}
      {ranks && (
        <div className="ranks">
          <h4>{`Percentile of ${among}`}</h4>
          <Rank label="Combined" value={ranks.density} color="var(--ink)" />
          <Rank label="Residents" value={ranks.residents} color={RESIDENTS} />
          <Rank label="Jobs" value={ranks.jobs} color={JOBS} />
          <p aria-hidden><span>Lowest</span><span>Median</span><span>Highest</span></p>
        </div>
      )}
    </Section>
  )
}
/** Residents and jobs as the rating counts them, over the ratings that they pass. */
function RatingBar({ residents, jobs, supports, limits, colors }: { residents: number; jobs: number; supports: number; limits: readonly number[]; colors: readonly string[] }) {
  const most = Math.max(BEYOND * limits[0]!, 1.04 * (residents + jobs))
  const at = (value: number) => (100 * value) / most
  // From the lowest rating to the highest.
  const starts = [0, ...limits.toReversed()]
  const zones = starts.map((from, i) => ({ rating: starts.length - 1 - i, from: at(from), width: at((starts[i + 1] ?? most) - from) }))
  /** Those on the right stay when there is no room for all. */
  const shown = limits.filter((limit, i) => limits.slice(0, i).every((other) => at(other) - at(limit) > LABEL))
  return (
    <div className="rating-bar" role="img" aria-label={`${RATINGS[supports]}, ${one(residents + jobs)} per acre`}>
      <div className="rating-limits num">{shown.map((limit) => <span key={limit} style={{ left: `${at(limit)}%` }}>{String(limit)}</span>)}</div>
      <div className="rating-track">
        <i style={{ width: `${at(residents)}%`, background: RESIDENTS }} /><i style={{ width: `${at(jobs)}%`, background: JOBS }} />
        {limits.map((limit) => <b key={limit} style={{ left: `${at(limit)}%` }} />)}
      </div>
      <div className="rating-zones">{zones.map(({ rating, width }) => <i key={rating} style={{ width: `${width}%`, background: colors[rating] }} />)}</div>
      <div className="rating-names">{zones.map(({ rating, from, width }) => (rating === supports || width > RATINGS[rating]!.length * LETTER) && <span key={rating} data-own={rating === supports || undefined} style={{ left: `${from + width / 2}%` } as CSSProperties}>{RATINGS[rating]}</span>)}</div>
    </div>
  )
}
/** The width of a limit and of a letter, in percent of the bar. */
const [LABEL, LETTER] = [8, 1.9]
const Rank = ({ label, value, color }: { label: string; value: number; color: string }) => (
  <div className="rank"><span>{label}</span><span className="rank-track" aria-hidden><i style={{ left: `${value}%`, background: color }} /></span><strong className="num">{ordinal(value)}</strong></div>
)
