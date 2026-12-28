// Every layer on the map, bottom to top. The only place that decides order.
import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl'
import { ARROW_PX, MOVE_IMAGE } from './arrow.ts'
import type { SourceName } from './scene.ts'

const get = (name: string): ExpressionSpecification => ['get', name]
const kindIs = (...kinds: string[]): ExpressionSpecification => ['in', get('kind'), ['literal', kinds]]
const DASHES: ExpressionSpecification = ['match', get('dash'), 'dashed', ['literal', [2.5, 1.8]], 'dotted', ['literal', [0.1, 2.2]], ['literal', [1, 0]]]
const GLOW = '#2f9bff'
/** What is drawn on top of the map to work with. The map is light in either theme. */
export const DRAFT = '#1477d4'
const MEASURED = '#1a202c'
const CLOSED = '#c0392b'
const REACHED = '#8793a5'
/** A drawing that was just finished glows a little more for a moment, and a new answer fades in (fades.ts). */
const glowOpacity: ExpressionSpecification = ['+', ['case', get('strong'), 0.5, 0.25], ['*', 0.45, ['coalesce', ['feature-state', 'pulse'], 0]]]
const seen = (opacity: ExpressionSpecification | number): ExpressionSpecification => ['*', opacity, ['coalesce', ['feature-state', 'seen'], 1]]
/** Of what steps back, beside what is chosen. */
const FADED = 0.3
/** The same for a line that steps back while another one is chosen (flow.ts). */
const lineSeen = (opacity: ExpressionSpecification | number): ExpressionSpecification => ['*', seen(opacity), ['case', ['boolean', ['feature-state', 'back'], false], FADED, 1]]
const lineShape = { 'line-cap': ['match', get('dash'), 'dashed', 'butt', 'round'] as ExpressionSpecification, 'line-join': 'round' as const }

/** The map draws no larger letters. */
const LARGEST = 255
/** Of a text that goes with the map, twice as large for each zoom. The map only works out sizes at the zooms named here, and what is between them. */
const TEXT_SIZE = ['interpolate', ['exponential', 2], ['zoom'], ...Array.from({ length: 25 }, (_, zoom) =>
  [zoom, ['case', ['has', 'atZoom'], ['min', LARGEST, ['*', get('size'), ['^', 2, ['-', zoom, get('atZoom')]]]], get('size')]]).flat()] as unknown as ExpressionSpecification

const from = (source: SourceName) => ({ source })
const isArea: ExpressionSpecification = ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]]
/** Without what only shows by itself. */
const SHOWN_AREA: ExpressionSpecification = ['all', isArea, ['!', ['has', 'isAlone']]]
const isLine: ExpressionSpecification = ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]]
export const SOURCES: readonly SourceName[] = ['results', 'flow', 'replay', 'near', 'polygons', 'lines', 'points', 'texts', 'glow', 'trip', 'preview', 'draft', 'handles']
export const LAYERS: LayerSpecification[] = [
  { id: 'result-fill', type: 'fill', ...from('results'), filter: SHOWN_AREA, layout: { 'fill-sort-key': get('sort') }, paint: { 'fill-color': get('color'), 'fill-opacity': seen(get('fill')), 'fill-antialias': false } },
  { id: 'result-edge', type: 'line', ...from('results'), filter: SHOWN_AREA, layout: { 'line-sort-key': get('sort'), 'line-join': 'round' }, paint: { 'line-color': get('edge'), 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['case', ['<', get('width'), 1], 0, get('width')], 12, get('width')], 'line-opacity': seen(0.8) } },
  { id: 'near-area', type: 'fill', ...from('near'), filter: kindIs('area'), paint: { 'fill-color': get('color'), 'fill-opacity': 0.12 } },
  { id: 'near-street', type: 'line', ...from('near'), filter: kindIs('street'), minzoom: 12, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': REACHED, 'line-width': 1.5, 'line-opacity': 0.7 } },
  { id: 'near-edge', type: 'line', ...from('near'), filter: kindIs('area'), layout: { 'line-join': 'round' }, paint: { 'line-color': get('color'), 'line-width': 1.5, 'line-opacity': 0.8 } },
  { id: 'near-closed', type: 'line', ...from('near'), filter: kindIs('closed'), minzoom: 12, paint: { 'line-color': CLOSED, 'line-width': 3, 'line-dasharray': [1.5, 1] } },
  { id: 'polygon-fill', type: 'fill', ...from('polygons'), layout: { 'fill-sort-key': get('sort') }, paint: { 'fill-color': get('color'), 'fill-opacity': get('fill') } },
  { id: 'polygon-edge', type: 'line', ...from('polygons'), layout: { 'line-sort-key': get('sort'), ...lineShape }, paint: { 'line-color': get('color'), 'line-width': get('width'), 'line-opacity': get('opacity'), 'line-dasharray': DASHES } },
  { id: 'glow-line', type: 'line', ...from('glow'), filter: ['!=', ['geometry-type'], 'Point'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': GLOW, 'line-width': ['+', get('width'), 9], 'line-opacity': glowOpacity } },
  { id: 'route-casing', type: 'line', ...from('lines'), filter: kindIs('transitRoute'), layout: { 'line-sort-key': get('sort'), 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['+', get('width'), 2.5], 'line-opacity': get('opacity') } },
  { id: 'line', type: 'line', ...from('lines'), layout: { 'line-sort-key': get('sort'), ...lineShape }, paint: { 'line-color': get('color'), 'line-width': get('width'), 'line-opacity': get('opacity'), 'line-dasharray': DASHES } },
  { id: 'result-casing', type: 'line', ...from('results'), filter: isLine, layout: { 'line-sort-key': get('sort'), 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1f2937', 'line-width': ['+', get('width'), 1.5], 'line-opacity': lineSeen(['*', get('fill'), 0.7]) } },
  { id: 'result-line', type: 'line', ...from('results'), filter: isLine, layout: { 'line-sort-key': get('sort'), 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': get('color'), 'line-width': get('width'), 'line-opacity': lineSeen(get('fill')) } },
  // flow.ts gives it its dashes.
  { id: 'flow', type: 'line', ...from('flow'), layout: { 'line-join': 'round' }, paint: { 'line-width': get('width'), 'line-gradient': ['step', ['line-progress'], 'rgba(255,255,255,0)', 1, 'rgba(255,255,255,0)'] } },
  { id: 'result-direction', type: 'symbol', ...from('results'), filter: kindIs('direction'), layout: { 'symbol-sort-key': get('sort'), 'icon-image': get('icon'), 'icon-size': ['/', get('size'), ARROW_PX], 'icon-rotate': get('turn'), 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }, paint: { 'icon-opacity': lineSeen(1) } },
  // replay.ts moves them, and fades them with the opacities that it has for them.
  { id: 'replay-line', type: 'line', ...from('replay'), filter: isLine, layout: { 'line-cap': 'round' }, paint: { 'line-color': get('color'), 'line-width': 1.75, 'line-opacity': get('fill'), 'line-opacity-transition': { duration: 0 } } },
  { id: 'replay-dot', type: 'circle', ...from('replay'), filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4, 'circle-color': get('color'), 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 } },
  { id: 'glow-point', type: 'circle', ...from('glow'), filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': ['+', ['/', get('size'), 2], 6], 'circle-color': GLOW, 'circle-opacity': glowOpacity } },
  { id: 'stop', type: 'circle', ...from('points'), filter: kindIs('stop'), layout: { 'circle-sort-key': get('sort') }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, ['*', get('size'), 0.22], 14, ['/', get('size'), 2]], 'circle-color': '#ffffff', 'circle-stroke-color': get('color'), 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 14, 2], 'circle-opacity': get('opacity'), 'circle-stroke-opacity': get('opacity') } },
  { id: 'dot', type: 'circle', ...from('points'), filter: kindIs('dot'), layout: { 'circle-sort-key': get('sort') }, paint: { 'circle-radius': ['/', get('size'), 2], 'circle-color': get('color'), 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2, 'circle-opacity': get('opacity'), 'circle-stroke-opacity': get('opacity') } },
  { id: 'result-dot', type: 'circle', ...from('results'), filter: ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'kind']]], layout: { 'circle-sort-key': get('sort') }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['*', get('size'), 0.2], 14, ['/', get('size'), 2]], 'circle-color': get('color'), 'circle-opacity': seen(get('fill')), 'circle-stroke-color': '#1f2937', 'circle-stroke-opacity': seen(['*', get('fill'), 0.7]), 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 0.3, 14, 1] } },
  { id: 'result-place', type: 'circle', ...from('results'), filter: kindIs('place'), paint: { 'circle-radius': 4, 'circle-color': '#1f2937', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5, 'circle-opacity': seen(1), 'circle-stroke-opacity': seen(1) } },
  { id: 'result-name', type: 'symbol', ...from('results'), filter: kindIs('place'), layout: { 'symbol-sort-key': ['-', 0, get('sort')], 'text-field': get('name'), 'text-font': ['Inter'], 'text-size': 13, 'text-anchor': 'top', 'text-offset': [0, 0.55] }, paint: { 'text-color': '#1a202c', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8, 'text-opacity': seen(1) } },
  { id: 'result-amount', type: 'symbol', ...from('results'), filter: kindIs('amount'), layout: { 'symbol-sort-key': ['-', 0, get('sort')], 'text-field': get('text'), 'text-font': ['Inter'], 'text-size': 12 }, paint: { 'text-color': '#1a202c', 'text-halo-color': '#ffffff', 'text-halo-width': 2, 'text-opacity': seen(['case', ['boolean', ['feature-state', 'back'], false], 0, 1]) } },
  { id: 'flow-said', type: 'symbol', ...from('flow'), filter: kindIs('said'), layout: { 'text-field': get('text'), 'text-font': ['Inter'], 'text-size': 13, 'text-anchor': get('anchor'), 'text-justify': 'auto', 'text-offset': ['match', get('anchor'), 'top', ['literal', [0, 0.9]], ['literal', [0.9, 0]]], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#1a202c', 'text-halo-color': '#ffffff', 'text-halo-width': 2.5 } },
  // The trip to a spot in a Travelshed.
  { id: 'trip-casing', type: 'line', ...from('trip'), filter: kindIs('ride'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 7 } },
  { id: 'trip-ride', type: 'line', ...from('trip'), filter: kindIs('ride'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': get('color'), 'line-width': 4 } },
  { id: 'trip-walk-casing', type: 'line', ...from('trip'), filter: kindIs('walk'), layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 5, 'line-opacity': 0.85 } },
  { id: 'trip-walk', type: 'line', ...from('trip'), filter: kindIs('walk'), paint: { 'line-color': MEASURED, 'line-width': 2.5, 'line-dasharray': [1.5, 1] } },
  { id: 'trip-spot', type: 'circle', ...from('trip'), filter: kindIs('spot'), paint: { 'circle-radius': 6, 'circle-color': MEASURED, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } },
  { id: 'icon', type: 'symbol', ...from('points'), filter: kindIs('icon'), layout: { 'symbol-sort-key': get('sort'), 'icon-image': get('icon'), 'icon-size': ['/', get('size'), 12], 'icon-anchor': get('anchor'), 'icon-allow-overlap': true, 'icon-ignore-placement': true }, paint: { 'icon-opacity': get('opacity') } },
  { id: 'text', type: 'symbol', ...from('texts'), layout: { 'symbol-sort-key': get('sort'), 'text-field': get('text'), 'text-font': ['Inter'], 'text-size': TEXT_SIZE, 'text-max-width': 1000, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': get('color'), 'text-halo-color': '#ffffff', 'text-halo-width': 1.6, 'text-opacity': get('opacity') } },
  { id: 'preview-area', type: 'fill', ...from('preview'), filter: kindIs('polygon'), paint: { 'fill-color': DRAFT, 'fill-opacity': 0.12 } },
  { id: 'preview-line', type: 'line', ...from('preview'), filter: kindIs('polygon', 'line'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': DRAFT, 'line-width': 2 } },
  { id: 'preview-point', type: 'circle', ...from('preview'), filter: kindIs('point'), paint: { 'circle-radius': 4, 'circle-color': DRAFT, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 } },
  { id: 'draft-area', type: 'fill', ...from('draft'), filter: kindIs('area'), paint: { 'fill-color': DRAFT, 'fill-opacity': 0.12 } },
  { id: 'draft-line', type: 'line', ...from('draft'), filter: kindIs('line'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': DRAFT, 'line-width': 3 } },
  // What is measured is nothing that stays, so it looks like no line that does: dark dashes with a tick at each corner.
  { id: 'measure-under', type: 'line', ...from('draft'), filter: kindIs('measured'), paint: { 'line-color': '#ffffff', 'line-opacity': 0.85, 'line-width': 5 } },
  { id: 'measure-line', type: 'line', ...from('draft'), filter: kindIs('measured'), paint: { 'line-color': MEASURED, 'line-width': 2, 'line-dasharray': [3, 2] } },
  { id: 'measure-tick', type: 'symbol', ...from('draft'), filter: kindIs('tick'), layout: { 'text-field': '|', 'text-font': ['Inter'], 'text-size': 18, 'text-rotate': get('turn'), 'text-rotation-alignment': 'map', 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': MEASURED, 'text-halo-color': '#ffffff', 'text-halo-width': 2 } },
  { id: 'draft-next', type: 'line', ...from('draft'), filter: kindIs('next'), paint: { 'line-color': DRAFT, 'line-width': 2, 'line-dasharray': [2, 2] } },
  { id: 'draft-corner', type: 'circle', ...from('draft'), filter: kindIs('corner'), paint: { 'circle-radius': 4, 'circle-color': '#ffffff', 'circle-stroke-color': DRAFT, 'circle-stroke-width': 2 } },
  { id: 'draft-length', type: 'symbol', ...from('draft'), filter: kindIs('length'), layout: { 'symbol-placement': 'line-center', 'text-field': get('text'), 'text-font': ['Inter'], 'text-size': 12, 'text-offset': [0, -0.8] }, paint: { 'text-color': '#1a202c', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } },
  { id: 'draft-label', type: 'symbol', ...from('draft'), filter: kindIs('label'), layout: { 'text-field': get('text'), 'text-font': ['Inter'], 'text-size': 13, 'text-anchor': 'left', 'text-offset': [1, 0], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#1a202c', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } },
  { id: 'handle-ghost', type: 'circle', ...from('handles'), filter: kindIs('ghost'), paint: { 'circle-radius': 4.5, 'circle-color': '#ffffff', 'circle-opacity': 0.75, 'circle-stroke-color': DRAFT, 'circle-stroke-width': 1.5, 'circle-stroke-opacity': 0.75 } },
  { id: 'handle-middle', type: 'circle', ...from('handles'), filter: kindIs('middle'), paint: { 'circle-radius': 3, 'circle-color': '#ffffff', 'circle-stroke-color': DRAFT, 'circle-stroke-width': 1, 'circle-stroke-opacity': 0.7 } },
  { id: 'handle-move', type: 'symbol', ...from('handles'), filter: kindIs('move'), layout: { 'icon-image': MOVE_IMAGE, 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
  { id: 'handle', type: 'circle', ...from('handles'), filter: kindIs('handle', 'active'), paint: { 'circle-radius': 5, 'circle-color': ['match', get('kind'), 'active', DRAFT, '#ffffff'], 'circle-stroke-color': ['match', get('kind'), 'active', '#ffffff', DRAFT], 'circle-stroke-width': 2 } },
]
/** Where lines lead to, which belongs to no class. */
const PLACES = ['result-place', 'result-name', 'result-amount']
/** Those that show a result, with what each is without a chosen class, and `any` with what only shows as one. */
export const RESULT_LAYERS = LAYERS.flatMap((layer) => { if (!('source' in layer) || layer.source !== 'results' || PLACES.includes(layer.id)) return []; const filter = layer.filter as ExpressionSpecification; return [{ id: layer.id, filter, any: filter === SHOWN_AREA ? isArea : filter }] })
/** What puts one result over another in each of its layers, and how opaque it is there. */
const LOOKS = LAYERS.flatMap((layer) => {
  if (!('source' in layer) || layer.source !== 'results') return []
  const { id, type } = layer
  const [layout, paint] = [layer.layout ?? {}, layer.paint ?? {}] as Record<string, ExpressionSpecification>[]
  const order = `${type}-sort-key`
  return [{ id, order: layout![order] && !PLACES.includes(id) ? { name: order, usual: layout![order] } : null, opacities: Object.entries(paint!).filter(([name]) => name.endsWith('-opacity')) }]
})
/** Of the results behind a selected one: less than a line that steps back, since the many short
 * ones of a whole network add up where they meet. Their dark edges go. */
const BEHIND = 0.12
/** Above any place in the list. */
const TOP = 1e5
/** The layers while these results are selected: they lie over the others, which fade unless `isPlain`. */
export const raised = (ids: readonly string[], isPlain: boolean) => LOOKS.map(({ id, order, opacities }) => {
  const isOne: ExpressionSpecification = ['in', get('owner'), ['literal', [...ids]]]
  const [isRaised, isFading] = [ids.length > 0, ids.length > 0 && !isPlain]
  return {
    id,
    layout: order && { name: order.name, value: isRaised ? ['+', order.usual, ['case', isOne, TOP, 0]] as ExpressionSpecification : order.usual },
    paint: opacities.map(([name, usual]) => ({ name, value: isFading ? ['*', usual, ['case', isOne, 1, id === 'result-casing' ? 0 : BEHIND]] as ExpressionSpecification : usual })),
  }
})
/** What a click can land on, first choice first. */
export const HIT_LAYERS: readonly string[] = ['icon', 'dot', 'stop', 'text', 'result-place', 'result-line', 'line', 'polygon-edge', 'polygon-fill', 'result-dot', 'result-fill']
/** Streets around the selected points, which only a right-click can land on. */
export const STREET_LAYERS: readonly string[] = ['near-closed', 'near-street']
