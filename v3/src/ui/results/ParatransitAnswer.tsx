// Paratransit: what it takes today, and what it would take in three cases. Below that, the service area that this comes from.
import { NATIONAL } from '../../engines/paratransit.ts'
import { figureOf } from '../../engines/profile.ts'
import { oneMile as size, percent, threeDigits } from '../../format.ts'
import { agencyOf } from '../../project/paratransit.ts'
import type { Paratransit, ParatransitArea, ParatransitResult, Project } from '../../project/types.ts'
import { FigureName } from '../FigureName.tsx'
import { Section } from '../controls/Section.tsx'
import { Value } from '../details/Value.tsx'
import { ComparedTable } from './ComparedTable.tsx'
import { casesNamed, PARATRANSIT_ROWS, perResident } from './paratransitRows.ts'

export function ParatransitAnswer({ project, result, output }: { project: Project; result: ParatransitResult; output: Paratransit }) {
  const { base, scenario, isSame, keepsRiders, servedSqMi, gained, lostHomes, lostJobs, byResidents } = output
  const { estimate } = result
  // Of an answer that is locked, those that it goes by.
  const each = perResident(output, estimate?.base.trips ?? agencyOf(project.study).trips)
  const cases = casesNamed(estimate?.cases ?? [])
  const rows: { label: string; of: (one: ParatransitArea) => number | null; text: (value: number) => string }[] = [
    { label: 'Square miles', of: ({ sqMi }) => sqMi, text: size },
    { label: 'Residents', of: ({ residents }) => residents.value, text: threeDigits },
    { label: figureOf('ambulatory').label, of: ({ walking }) => walking, text: threeDigits },
    { label: 'Jobs', of: ({ jobs }) => jobs.value, text: threeDigits },
  ]
  const known = rows.filter(({ of }) => of(base) !== null || of(scenario) !== null)
  const who = byResidents ? 'Residents' : 'Difficulty walking'
  return (
    <>
      {estimate && (
        <div className="c-section">
          <table className="figures cases">
            <thead><tr><td>Per year</td><th scope="col">Existing</th>{cases.map(({ name }) => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>
              {PARATRANSIT_ROWS.map(({ id, label, of, text }) => (
                <tr key={id}>
                  <th scope="row">{label}</th>
                  {[estimate.base, ...cases.map(({ one }) => one)].map((one, i) => { const value = of(one); return <td key={i} className="num">{value === null ? '' : text(value)}</td> })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Section title="Paratransit area">
        {isSame ? (
          <table className="figures">
            <thead><tr><td /><th scope="col">Existing</th></tr></thead>
            <tbody>{known.map(({ label, of, text }) => <tr key={label}><th scope="row"><FigureName label={label} /></th><td className="num">{text(of(base)!)}</td></tr>)}</tbody>
          </table>
        ) : <ComparedTable beside="Scenario" rows={known.map(({ label, of, text }) => ({ label, before: of(base), after: of(scenario), text }))} />}
        {!isSame && (
          <div className="more-values">
            {keepsRiders && <Value label="With current riders">{`${size(servedSqMi)} sq mi`}</Value>}
            <Value label={`${who} gained`}>{percent(100 * gained)}</Value>
            <Value label={`${who} lost`}>{percent(100 * lostHomes)}</Value>
            <Value label="Jobs lost">{percent(100 * lostJobs)}</Value>
          </div>
        )}
      </Section>
      <Section title="Trips per resident per year">
        {each !== null && <Value label="Existing">{each.toFixed(2)}</Value>}
        <Value label="U.S. middle half">{NATIONAL.perResident.map((one) => one.toFixed(2)).join(' to ')}</Value>
      </Section>
    </>
  )
}
