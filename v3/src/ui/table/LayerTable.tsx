import { useEffect, useMemo, useState } from 'react'
import type { Feature, FeatureCollection } from 'geojson'
import { knownData, layerData } from '../../layerData.ts'
import type { ShapesLayer } from '../../project/routes.ts'
import { Notice } from '../controls/Notice.tsx'
import { warnings } from '../warnings.ts'
import { DataTable, type Cell, type Column } from './DataTable.tsx'

/** A layer's shapes: undefined while they are read, null when the file is gone. */
export function useLayerData(layer: ShapesLayer): FeatureCollection | null | undefined {
  const [, redraw] = useState(0)
  useEffect(() => {
    let isShown = true
    void layerData(layer).catch(() => null).then(() => { if (isShown) redraw((n) => n + 1) })
    return () => { isShown = false }
  }, [layer.source.fileId])
  return knownData(layer)
}

export const cellOf = (value: unknown): Cell => (typeof value === 'number' || typeof value === 'string' ? value : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : null)

/** The columns of a layer, the one that names its shapes first. */
export function layerColumns({ source: { nameColumn } }: ShapesLayer, { features }: FeatureCollection): string[] {
  const all = new Set<string>(nameColumn === undefined ? [] : [nameColumn])
  for (const { properties } of features) for (const key of Object.keys(properties ?? {})) all.add(key)
  return [...all]
}

interface Line { id: string; shape: Feature }
interface LayerTableProps {
  layer: ShapesLayer
  shapes: readonly number[]
  isFiltering: boolean
  onSelect: (shapes: number[]) => void
  onRowMenu: (at: { x: number; y: number }, shapes: number[]) => void
  order: { current: { columns: Column<never>[]; rows: never[] } | null }
}

/** Every column a layer came with. */
export function LayerTable({ layer, shapes, isFiltering, onSelect, onRowMenu, order }: LayerTableProps) {
  const data = useLayerData(layer)
  const rows = useMemo(() => (data?.features ?? []).map((shape, i): Line => ({ id: String(i), shape })), [data])
  const columns = useMemo(() => (data ? layerColumns(layer, data) : []).map((key): Column<Line> => ({ id: key, label: key, value: ({ shape }) => cellOf(shape.properties?.[key]) })), [data, layer])
  // What the table before this one showed is not this layer's.
  if (!columns.length) order.current = null
  if (data === null) return <div className="c-section"><Notice kind="error" text={warnings.missingFile} /></div>
  if (!columns.length) return null
  return (
    <DataTable
      label={layer.name}
      isFiltering={isFiltering}
      columns={columns}
      rows={rows}
      rowId={({ id }) => id}
      selected={shapes.map(String)}
      onSelect={(ids) => onSelect(ids.map(Number))}
      onRowMenu={(at, ids) => onRowMenu(at, ids.map(Number))}
      order={order as never}
    />
  )
}
