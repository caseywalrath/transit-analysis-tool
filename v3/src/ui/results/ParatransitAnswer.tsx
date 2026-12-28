// Paratransit: who is in the area of today and in the one that is planned, and what its trips take today and would take in three cases.
import { NATIONAL } from '../../engines/paratransit.ts'
import { oneMile as size, percent } from '../../format.ts'
import { agencyOf } from '../../project/paratransit.ts'
import type { Paratransit, ParatransitResult, Project } from '../../project/types.ts'
import { FigureName } from '../FigureName.tsx'
import { Section } from '../controls/Section.tsx'
import { Value } from '../details/Value.tsx'
import { ComparedTable } from './ComparedTable.tsx'
import { paratransitFigures } from './figures.ts'
import { AREA_ROWS, casesNamed, perResident } from './paratransitRows.ts'

interface Props { result: ParatransitResult; output: Paratransit }
export const ParatransitAnswer = ({ project, ...props }: Props & { project: Project }) => (props.result.shows === 'demand' ? <Demand {...props} /> : <Cost project={project} {...props} />)

function Cost({ project, result, output }: Props & { project: Project }) {
  const { estimate } = result
  // Of an answer that is locked, those that it goes by.
  const each = perResident(output, estimate?.base.trips ?? agencyOf(project.study).trips)
  return (
    <>
      {estimate && (
        <div className="c-section">
          <table className="figures cases">
            <thead><tr><td>Per year</td><th scope="col">Existing</th>{casesNamed(estimate.cases).map(({ name }) => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>
              {paratransitFigures(result).map(({ id, label, sides }) => (
                <tr key={id}>
                  <th scope="row">{label}</th>
                  {sides.map(({ name, text }) => <td key={name} className="num">{text}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Section title="Trips per resident per year">
        {each !== null && <Value label="Existing">{each.toFixed(2)}</Value>}
        <Value label="U.S. middle half">{NATIONAL.perResident.map((one) => one.toFixed(2)).join(' to ')}</Value>
      </Section>
    </>
  )
}
function Demand({ output }: Props) {
  const { base, scenario, isSame, keepsRiders, servedSqMi, gained, lostHomes, lostJobs, byResidents } = output
  const known = AREA_ROWS.filter(({ of }) => of(base) !== null || of(scenario) !== null)
  const who = byResidents ? 'Residents' : 'Difficulty walking'
  return (
    <div className="c-section">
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
    </div>
  )
}
