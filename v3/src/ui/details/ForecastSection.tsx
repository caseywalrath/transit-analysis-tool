// Residents and jobs in future years: which columns of a layer hold them, and which year figures are for.
import { Plus, X } from 'lucide-react'
import type { FeatureCollection } from 'geojson'
import { useMemo } from 'react'
import { layerChanges, type Forecast } from '../../engines/forecast.ts'
import { signed, whole } from '../../format.ts'
import { renameYear, tidyFutures, yearsAhead } from '../../project/forecast.ts'
import type { ShapesLayer } from '../../project/routes.ts'
import type { FutureYear, Project, ShapesSource } from '../../project/types.ts'
import { store } from '../../session.ts'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { useProject } from '../hooks.ts'
import { layerColumns } from '../table/LayerTable.tsx'

const TODAY = ''
const keyOf = (one: FutureYear | null) => (one ? `${one.year} ${one.layerId}` : TODAY)
/** Nothing in a project without a forecast. */
export function ForecastField({ value, onChange }: { value: FutureYear | null; onChange: (value: FutureYear | null) => void }) {
  const offered = yearsAhead(useProject((project) => project))
  if (!offered.length) return null
  return (
    <SelectField
      label="Forecast" value={keyOf(value)}
      options={[{ value: TODAY, label: 'None' }, ...offered.map((one) => ({ value: keyOf(one), label: one.label }))]}
      onChange={(key) => { const one = offered.find((each) => keyOf(each) === key); onChange(one ? { layerId: one.layerId, year: one.year } : null) }}
    />
  )
}

const HOLDS = [{ value: 'totals', label: 'Totals' }, { value: 'changes', label: 'Changes' }] as const
export const EMPTY: Forecast = { changes: false, years: [2020, 2050].map((year) => ({ year })) }
/** The columns of each year. Without changes, the first year is what the others are compared with. */
export function ForecastSection({ layer, data }: { layer: ShapesLayer; data: FeatureCollection }) {
  const { id, source: { forecast = EMPTY, nameColumn } } = layer
  const columns = layerColumns(layer, data).filter((column) => column !== nameColumn)
  const options = [{ value: '', label: 'None' }, ...columns.map((column) => ({ value: column, label: column }))]
  const edit = (change: (forecast: Forecast, draft: Project) => void) => store.edit('Set forecast', (draft) => {
    const source = draft.layers[id]!.source as ShapesSource
    source.forecast ??= structuredClone(EMPTY)
    change(source.forecast, draft)
    if (!source.forecast.years.length) delete source.forecast
    tidyFutures(draft)
  })
  const choice = (at: number, kind: 'residents' | 'jobs', label: string) => (
    <SelectField
      hideLabel label={`${label} ${forecast.years[at]!.year}`} options={options} value={forecast.years[at]![kind] ?? ''}
      onChange={(column) => edit(({ years }) => { if (column) years[at]![kind] = column; else delete years[at]![kind] })}
    />
  )
  const changes = useMemo(() => layerChanges(forecast, data), [forecast, data])
  const last = forecast.years.at(-1)!.year
  return (
    <Section title="Forecast">
      <Row label="Columns hold">
        <Segmented label="Columns hold" options={[...HOLDS]} value={forecast.changes ? 'changes' : 'totals'} onChange={(value) => edit((own) => { own.changes = value === 'changes' })} />
      </Row>
      <table className="figures forecast">
        <thead><tr><th scope="col">Year</th><th scope="col">Residents</th><th scope="col">Jobs</th><td /></tr></thead>
        <tbody>
          {forecast.years.map(({ year }, at) => (
            <tr key={at}>
              <td>
                <NumberField
                  hideLabel plain label={`Year ${at + 1}`} min={2000} max={2100} step={1} decimals={0} value={year}
                  onChange={(value) => { if (value !== null) edit((own, draft) => { if (!own.years.some((one) => one.year === value)) renameYear(draft, id, at, value) }) }}
                />
              </td>
              <td>{choice(at, 'residents', 'Residents')}</td>
              <td>{choice(at, 'jobs', 'Jobs')}</td>
              <td><IconButton icon={X} label={`Remove ${year}`} onClick={() => edit(({ years }) => { years.splice(at, 1) })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {changes.length > 0 && (
        <table className="figures" aria-label="Forecast change">
          <thead><tr><th scope="col">Change</th><th scope="col">Residents</th><th scope="col">Jobs</th></tr></thead>
          <tbody>
            {changes.map(({ year, residents, jobs }) => (
              <tr key={year}>
                <th scope="row">{year}</th>
                <td>{residents === null ? '' : signed(residents, whole)}</td>
                <td>{jobs === null ? '' : signed(jobs, whole)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Button kind="quiet" icon={Plus} onClick={() => edit(({ years }) => { years.push({ year: Math.min(2100, last + 5) }) })}>Add year</Button>
    </Section>
  )
}
