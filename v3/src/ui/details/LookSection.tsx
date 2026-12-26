import { isStudyArea } from '../../project/studyAreas.ts'
// How the selected things are drawn. Only what all of them have is shown.
import { useMemo, useRef, useState } from 'react'
import { get, GROUPS, list } from '../../engines/pointIcons.ts'
import { iconCanvas } from '../../iconArt.ts'
import { openedFeed } from '../../feeds.ts'
import { classCount, classesBy, colorBy, decimalsOf, DEFAULT_RAMP } from '../../project/colorBy.ts'
import { ROUTE_COLORS } from '../../project/colors.ts'
import { colorsIn, featureLook, layerLook, routeLook } from '../../project/looks.ts'
import { isShapes, type ShapesLayer } from '../../project/routes.ts'
import type { Classing, ColorBy, Feature, Id, Layer, Look, Project, TransitRoute } from '../../project/types.ts'
import { store } from '../../session.ts'
import { Button } from '../controls/Button.tsx'
import { ColorField } from '../controls/ColorField.tsx'
import { MIXED, type Mixed } from '../controls/mixed.ts'
import { NumberField } from '../controls/NumberField.tsx'
import { Popover } from '../controls/Popover.tsx'
import { stepGrid } from '../controls/roving.ts'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { Segmented } from '../controls/Segmented.tsx'
import { Switch } from '../controls/Switch.tsx'
import { Slider } from '../controls/Slider.tsx'
import { useTooltip } from '../controls/Tooltip.tsx'
import { useProject } from '../hooks.ts'
import { view } from '../../view.ts'
import { useDark } from '../Legend.tsx'
import { ClassRows, PaletteRows } from '../results/ResultLook.tsx'
import { layerColumns, useLayerData } from '../table/LayerTable.tsx'
import { useField } from './useField.ts'

type Ids = { ids: readonly Id[] }
type Thing = Feature | TransitRoute | Layer

const thingOf = (project: Project, id: Id): Thing | undefined => project.features[id] ?? project.transitRoutes[id] ?? project.layers[id]
const lookOf = (project: Project, id: Id) => {
  const [route, layer] = [project.transitRoutes[id], project.layers[id]]
  return route ? routeLook(route) : layer ? layerLook(layer) : featureLook(project.features[id]!, isStudyArea(project, id))
}
/** Sets one part of the look. Nothing left means no look at all, so that Reset is not offered. */
function setLook<K extends keyof Look>(draft: Project, id: Id, key: K, value: Look[K]): void {
  const thing = thingOf(draft, id) as { look?: Look } | undefined
  if (!thing) return
  const look: Look = { ...thing.look, [key]: value }
  if (value === undefined) delete look[key]
  if (Object.keys(look).length) thing.look = look
  else delete thing.look
}

function ColorRow({ ids }: Ids) {
  const { value, onChange, onStart, onEnd, onCancel } = useField<string>('Color', ids, (project, id) => lookOf(project, id).color, (draft, id, color) => {
    const route = draft.transitRoutes[id]
    if (route) route.color = color
    else setLook(draft, id, 'color', color)
  })
  return <ColorField label="Color" colors={ROUTE_COLORS} used={() => colorsIn(store.get())} value={value} onChange={onChange} onStart={onStart} onEnd={onEnd} onCancel={onCancel} />
}

const ONE = ''
/** One color, or one for each class of the values in a column. */
function ColorByRows({ layer }: { layer: ShapesLayer }) {
  const { id } = layer
  const data = useLayerData(layer)
  const columns = useMemo(() => (data ? layerColumns(layer, data).filter((column) => colorBy(column, data.features)) : []), [data])
  const by = layer.look?.by
  const dark = useDark()
  const set = (label: string, change: (by: ColorBy) => void) => store.edit(label, (draft) => change(draft.layers[id]!.look!.by!))
  if (!columns.length && !by) return <ColorRow ids={[id]} />
  const choose = (column: string) => store.edit('Color by', (draft) => {
    const own = draft.layers[id]!
    const { by: was, ...look } = own.look ?? {}
    const next = column === ONE ? null : colorBy(column, data!.features, was?.method === 'manual' ? {} : was)
    // Another column of numbers looks like the last.
    if (next) own.look = { ...look, by: { ...next, ...(next.numbers && was?.ramp && { ramp: was.ramp }), ...(next.numbers && was?.reverse && { reverse: true }) } }
    else if (Object.keys(look).length) own.look = look
    else delete own.look
  })
  const palette = (next: ColorBy) => { delete next.colors }
  /** Puts the values into classes again. */
  const classed = (label: string, change: Classing) => set(label, (next) => {
    const again = colorBy(next.column, data!.features, { method: next.method, count: next.count, ...change })
    if (!again) return
    if (classCount(again) !== classCount(next)) palette(next)
    Object.assign(next, again)
  })
  return (
    <>
      <SelectField label="Color by" value={by?.column ?? ONE} options={[{ value: ONE, label: 'One color' }, ...[...new Set([...(by ? [by.column] : []), ...columns])].map((column) => ({ value: column, label: column }))]} onChange={choose} />
      {by?.edges && data && (
        <ClassRows
          method={by.method} count={by.count} ends={by.edges.slice(1, -1)} decimals={decimalsOf(by.edges)}
          onMethod={(method) => (method === 'manual' ? set('Set method', (next) => { next.method = method }) : classed('Set method', { method }))} onCount={(count) => classed('Set classes', { count })}
          onEnds={(ends) => set('Set breaks', (next) => { Object.assign(next, { method: 'manual', edges: [next.edges![0], ...ends, next.edges!.at(-1)] }) })}
        />
      )}
      {!by ? <ColorRow ids={[id]} /> : (
        <PaletteRows
          classes={classesBy(by, dark).slice(0, classCount(by))} ramp={by.numbers ? by.ramp ?? DEFAULT_RAMP : undefined} reverse={!!by.reverse}
          onRamp={(ramp) => set('Palette', (next) => { palette(next); next.ramp = ramp })} onReverse={(reverse) => set('Reverse', (next) => { palette(next); next.reverse = reverse })}
          onColor={(at, color) => set('Color', (next) => { next.colors = classesBy(next, dark).slice(0, classCount(next)).map((one, i) => (i === at ? color : one.color)) })}
        />
      )}
    </>
  )
}

const COLUMNS = 8

function IconChoice({ id, label, color, chosen, first, onChoose }: { id: string; label: string; color: string; chosen: boolean; first: boolean; onChoose: () => void }) {
  const tooltip = useTooltip(label)
  return (
    <button {...tooltip} type="button" role="radio" className="icon-choice" aria-label={label} aria-checked={chosen} tabIndex={chosen || first ? 0 : -1} onClick={onChoose}>
      <IconPicture id={id} color={color} />
    </button>
  )
}
function IconPicture({ id, color }: { id: string; color: string }) {
  return (
    <span
      className="icon-picture"
      aria-hidden
      ref={(holder) => holder?.replaceChildren(iconCanvas(id, color, devicePixelRatio))}
    />
  )
}

function IconRow({ ids }: Ids) {
  const icon = useField<string>('Icon', ids, (project, id) => lookOf(project, id).icon, (draft, id, value) => setLook(draft, id, 'icon', value))
  const color = useProject((project) => lookOf(project, ids[0]!).color)
  const button = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<DOMRect | null>(null)
  const name = icon.value === MIXED ? 'Mixed' : get(icon.value).label
  return (
    <Row label="Icon">
      <button
        ref={button}
        type="button"
        className="icon-button"
        aria-label={`Icon: ${name}`}
        aria-haspopup="dialog"
        aria-expanded={at !== null}
        onClick={() => {
          button.current!.focus()
          setAt(at ? null : button.current!.getBoundingClientRect())
        }}
      >
        {icon.value === MIXED ? 'Mixed' : <IconPicture id={icon.value} color={color} />}
      </button>
      {at && (
        <Popover at={at} label="Icon" onClose={() => setAt(null)}>
          <div
            role="radiogroup"
            aria-label="Icon"
            className="icon-grid"
            style={{ '--columns': COLUMNS } as React.CSSProperties}
            onKeyDown={(event) => {
              if (!event.key.startsWith('Arrow')) return
              event.preventDefault()
              const buttons = [...event.currentTarget.querySelectorAll('button')]
              stepGrid(buttons, buttons.indexOf(event.target as HTMLButtonElement), event.key)?.focus()
            }}
          >
            {GROUPS.map((group, g) => (
              <div key={group.id} role="presentation">
                <div className="c-menu-heading" aria-hidden>{group.label}</div>
                <div role="presentation" className="icon-line">
                  {list(group.id).map((choice, i) => (
                    <IconChoice
                      key={choice.id}
                      id={choice.id}
                      label={choice.label}
                      color={color}
                      chosen={choice.id === icon.value}
                      first={icon.value === MIXED && g === 0 && i === 0}
                      onChoose={() => {
                        icon.onChange(choice.id)
                        setAt(null)
                      }}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Popover>
      )}
    </Row>
  )
}

const stroke = (dashes?: string) => () => (
  <svg width="32" height="16" viewBox="0 0 32 16" aria-hidden>
    <path d="M2 8h28" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={dashes} />
  </svg>
)
const DASHES = [
  { value: 'solid', label: 'Solid', icon: stroke(), iconOnly: true },
  { value: 'dashed', label: 'Dashed', icon: stroke('6 5'), iconOnly: true },
  { value: 'dotted', label: 'Dotted', icon: stroke('0.1 5.5'), iconOnly: true },
] as const

function DashRow({ ids }: Ids) {
  const dash = useField<(typeof DASHES)[number]['value']>(
    'Line style',
    ids,
    (project, id) => lookOf(project, id).dash ?? 'solid',
    (draft, id, value) => setLook(draft, id, 'dash', value === 'solid' ? undefined : value),
  )
  return (
    <Row label="Line">
      <Segmented label="Line" options={[...DASHES]} value={dash.value} onChange={dash.onChange} />
    </Row>
  )
}

interface NumberProps extends Ids {
  label: string
  field: 'size' | 'width' | 'opacity' | 'fill'
  min: number
  max: number
  step: number
  unit: string
  /** How many of the shown unit make one of the saved value. */
  scale?: number
}
function NumberRow({ ids, label, field, min, max, step, unit, scale = 1 }: NumberProps) {
  const number = useField<number>(label, ids, (project, id) => Math.round(lookOf(project, id)[field] * scale * 10) / 10, (draft, id, value) => setLook(draft, id, field, value / scale))
  const format = (value: number | Mixed) => (value === MIXED ? 'Mixed' : `${value}${unit}`)
  return <Slider label={label} min={min} max={max} step={step} format={format} {...number} />
}

/** Its frame on the map does the same by hand. */
function TextSizeRow({ ids }: Ids) {
  const size = useField<number | null>('Resize text', ids, (project, id) => lookOf(project, id).size, (draft, id, value) => { if (value !== null) setLook(draft, id, 'size', value) })
  return <NumberField label="Size" unit="px" min={6} max={96} step={1} decimals={0} {...size} />
}

/** The zoom of the map, from how much of it one pixel covers. */
const zoomNow = () => Math.log2(360 / (512 * view.get().pixel[0]))
function TextScaleRow({ ids }: Ids) {
  const scales = useProject((project) => ids.every((id) => lookOf(project, id).atZoom !== undefined))
  return <Switch label="Scale with map" checked={scales} onChange={(on) => store.edit('Scale with map', (draft) => { for (const id of ids) setLook(draft, id, 'atZoom', on ? Math.round(zoomNow() * 100) / 100 : undefined) })} />
}

const isText = (thing: Thing) => 'type' in thing && thing.type === 'text'
const holds = ({ source }: Layer): readonly string[] => (source.kind === 'feed' ? ['line'] : source.has)
const hasFill = (thing: Thing) => ('source' in thing ? holds(thing).includes('polygon') : 'type' in thing && thing.type === 'polygon')
const isLine = (thing: Thing) => ('source' in thing ? holds(thing).some((kind) => kind !== 'point') : !('type' in thing) || thing.type === 'line' || thing.type === 'route' || thing.type === 'polygon')
const hasSize = (thing: Thing) => ('source' in thing ? holds(thing).includes('point') : 'type' in thing && (thing.type === 'point' || thing.type === 'text'))

/** A feed's transit routes come with their colors, unless some have none. */
const takesColor = (thing: Thing) => !('source' in thing && thing.source.kind === 'feed') || !!openedFeed(thing)?.routes.some(({ color }) => !color)

/** Nothing for results and groups. */
export function LookSection({ ids }: Ids) {
  const project = useProject((current) => current)
  const things = ids.flatMap((id) => thingOf(project, id) ?? [])
  if (things.length !== ids.length) return null
  const all = (test: (thing: Thing) => boolean) => things.every(test)
  const changed = things.some((thing) => thing.look && Object.keys(thing.look).length)
  const lines = all(isLine)
  const [only] = ids
  const layer = ids.length === 1 ? project.layers[only!] : undefined
  return (
    <Section
      title="Appearance" collapsed={false}
      actions={changed && (
        <Button kind="quiet" onClick={() => store.edit('Reset look', (draft) => { for (const id of ids) delete thingOf(draft, id)?.look })}>
          Reset
        </Button>
      )}
    >
      {isShapes(layer) ? <ColorByRows layer={layer} /> : all(takesColor) && <ColorRow ids={ids} />}
      {all((thing) => 'type' in thing && thing.type === 'point' && thing.role !== 'stop') && <IconRow ids={ids} />}
      {all(isText) && <TextSizeRow ids={ids} />}
      {all(isText) && <TextScaleRow ids={ids} />}
      {all(hasSize) && !all(isText) && <NumberRow ids={ids} label="Size" field="size" min={3} max={40} step={1} unit=" px" />}
      {lines && <DashRow ids={ids} />}
      {lines && <NumberRow ids={ids} label="Width" field="width" min={1} max={12} step={0.5} unit=" px" />}
      {all(hasFill) && <NumberRow ids={ids} label="Fill" field="fill" min={0} max={100} step={5} unit="%" scale={100} />}
      <NumberRow ids={ids} label={all(hasFill) ? 'Border' : 'Opacity'} field="opacity" min={all(hasFill) ? 0 : 5} max={100} step={5} unit="%" scale={100} />
    </Section>
  )
}
