// Commingling: a zone and paratransit apart and on the same vehicles, what the difference comes to by how many paratransit hours are
// saved, and how riders fare.
import { DAY_NAMES, oneMile as size, threeDigits, whole } from '../../format.ts'
import { DAY_TYPES } from '../../engines/schedule.ts'
import type { Commingling, ComminglingResult } from '../../project/types.ts'
import { Section } from '../controls/Section.tsx'
import { Value } from '../details/Value.tsx'
import { ComparedTable, signed } from './ComparedTable.tsx'
import { breakEvenText, middleOf, SHARING_ROWS } from './comminglingRows.ts'

const minutes = (value: number) => `${whole(value)} min`
export function ComminglingAnswer({ result: { estimate }, output }: { result: ComminglingResult; output: Commingling }) {
  const { zone, days, inside, required, estimated } = output
  const day = DAY_TYPES.find((one) => days[one])
  const shown = day && days[day]
  return (
    <>
      {estimate && (
        <div className="c-section">
          <ComparedTable of="Per year" first="Separate" beside="Commingled" rows={SHARING_ROWS.map(({ id, label, text }) => ({ label, before: estimate.apart[id], after: middleOf(estimate)[id], text }))} />
          {estimate.breakEven !== null && <div className="more-values"><Value label="Break-even">{breakEvenText(estimate.breakEven)!}</Value></div>}
        </div>
      )}
      {estimate && estimate.breakEven !== null && (
        <Section title="Change in total cost">
          <table className="figures">
            <thead><tr><td>Paratransit hours saved</td><th scope="col">Per year</th></tr></thead>
            <tbody>{estimate.cases.map(({ saved, change }) => <tr key={saved}><th scope="row">{whole(100 * saved)}%</th><td className="num">{signed(change, (value) => `$${threeDigits(value)}`)}</td></tr>)}</tbody>
          </table>
        </Section>
      )}
      {shown && shown.apart.vehicles !== null && shown.shared.vehicles !== null && (
        <Section title={`Riders, ${DAY_NAMES[day].toLowerCase()}`}>
          <Value label="Average wait, separate">{minutes(shown.apart.averageWait)}</Value>
          <Value label="Average wait, commingled">{minutes(shown.shared.averageWait)}</Value>
          {shown.shared.averageRide !== undefined && <Value label="Average ADA ride">{minutes(shown.shared.averageRide)}</Value>}
          {shown.shared.longestRide !== undefined && <Value label="Longest ADA ride">{minutes(shown.shared.longestRide)}</Value>}
        </Section>
      )}
      <Section title="Zone">
        {shown && <Value label={`${DAY_NAMES[day]} zone trips`}>{threeDigits(shown.trips)}</Value>}
        {shown && <Value label={`${DAY_NAMES[day]} ADA trips`}>{threeDigits(shown.adaTrips)}</Value>}
        {estimated !== null && <Value label="Agency trips inside zone">{`${(100 * inside).toFixed(1)}%`}</Value>}
        <Value label="Inside ADA area">{`${whole(100 * required)}%`}</Value>
        <Value label="Square miles">{size(zone.sqMi)}</Value>
        {zone.residents.value !== null && <Value label="Residents">{threeDigits(zone.residents.value)}</Value>}
        {zone.jobs.value !== null && <Value label="Jobs">{threeDigits(zone.jobs.value)}</Value>}
      </Section>
    </>
  )
}
