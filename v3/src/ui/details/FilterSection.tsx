// Which shapes of a layer show, by the values in its columns.
import { Plus, X } from 'lucide-react'
import { useMemo } from 'react'
import type { FeatureCollection } from 'geojson'
import { distinctValues, OPS, type FilterCondition, type OpId } from '../../engines/gpkgFilter.ts'
import type { ShapesLayer } from '../../project/routes.ts'
import { store } from '../../session.ts'
import { IconButton } from '../controls/IconButton.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { TextField } from '../controls/TextField.tsx'
import { layerColumns } from '../table/LayerTable.tsx'

const MOST_OFFERED = 100
const LABELS: Partial<Record<OpId, string>> = { gt: 'is over', gte: 'is at least', lt: 'is under', lte: 'is at most' }
interface ConditionProps {
  condition: FilterCondition
  columns: readonly string[]
  data: FeatureCollection
  onChange: (change: Partial<FilterCondition>) => void
  onRemove: () => void
}
function Condition({ condition: { field, op, value }, columns, data, onChange, onRemove }: ConditionProps) {
  const { needsValue, numeric } = OPS.find(({ id }) => id === op)!
  const offered = useMemo(() => (needsValue && !numeric && op !== 'in' ? distinctValues(data.features.map(({ properties }) => properties), field, MOST_OFFERED).values : []), [data, field, op])
  return (
    <div className="condition">
      <SelectField hideLabel label="Column" options={columns.map((column) => ({ value: column, label: column }))} value={field} onChange={(column) => onChange({ field: column })} />
      <SelectField hideLabel label="Comparison" options={OPS.map(({ id, label }) => ({ value: id, label: LABELS[id] ?? label }))} value={op} onChange={(id) => onChange({ op: id })} />
      <IconButton icon={X} label="Remove" onClick={onRemove} />
      {needsValue && (
        <TextField
          hideLabel label="Value" value={value} suggestions={offered} onChange={(text) => onChange({ value: text })}
          onStart={() => store.beginGesture('Filter')} onEnd={store.endGesture} onCancel={store.cancelGesture}
        />
      )}
    </div>
  )
}

export function FilterSection({ layer, data }: { layer: ShapesLayer; data: FeatureCollection }) {
  const columns = useMemo(() => layerColumns(layer, data), [layer.source, data])
  if (!columns.length) return null
  const conditions = layer.filter?.conditions ?? []
  const edit = (change: (conditions: FilterCondition[]) => void) => store.edit('Filter', (draft) => {
    const own = draft.layers[layer.id]!
    own.filter ??= { conditions: [] }
    change(own.filter.conditions)
    if (!own.filter.conditions.length) delete own.filter
  })
  return (
    <Section title="Filter" actions={<IconButton icon={Plus} label="Add filter" onClick={() => edit((all) => { all.push({ field: columns[0]!, op: 'eq', value: '' }) })} />}>
      {conditions.map((condition, i) => (
        <Condition key={i} condition={condition} columns={columns} data={data} onChange={(change) => edit((all) => { Object.assign(all[i]!, change) })} onRemove={() => edit((all) => { all.splice(i, 1) })} />
      ))}
    </Section>
  )
}
