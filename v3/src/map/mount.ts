// The map. It draws the open project and reports what is clicked; panels never touch it directly.
import { AttributionControl, Map as LibreMap, ScaleControl, setWorkerUrl, type LngLatBoundsLike } from 'maplibre-gl'
import { markColor } from '../analyses/looks.ts'
import { baseMapFor, isDark, paperOf, refuseCarto } from '../baseMaps.ts'
import { parseImageId } from '../engines/pointIcons.ts'
import { boundsOf } from '../engines/paths.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import { iconCanvas } from '../iconArt.ts'
import { extentOf } from '../project/items.ts'
import { creditsOf, legendOf, sourceLine } from '../legend.ts'
import { legendsNow } from '../legendState.ts'
import { nearby, NOTHING, type Nearby } from '../nearby.ts'
import { nearOf } from '../project/near.ts'
import type { ProjectStore } from '../project/store.ts'
import { stopShown } from '../feeds.ts'
import { chosenCorridors, corridors, mappedMoment } from '../corridors.ts'
import { hasOwnAreas } from '../project/travelshed.ts'
import type { Feature, LngLat, Project } from '../project/types.ts'
import { endReplay, replay } from '../replay.ts'
import { creditOf, SOURCES } from '../sources.ts'
import { readValue, writeValue } from '../storage.ts'
import { theme } from '../theme.ts'
import { endTrip, followTrip, isTripTo, tripShown } from '../tripTo.ts'
import { shownMoment, timeline } from '../timeline.ts'
import { createStore, mapCommands, view } from '../view.ts'
import { answered, createFades } from './fades.ts'
import { createFlow } from './flow.ts'
import { arrowImage, MOVE_IMAGE, moveImage } from './arrow.ts'
import { DRAFT, LAYERS, raised, RESULT_LAYERS } from './layers.ts'
import { layerBounds, shapeGlow, showLayers } from './layerShapes.ts'
import { takePicture } from './picture.ts'
import { createReplay } from './replay.ts'
import { drawRouteMaps } from './routeMaps.ts'
import { buildChosen, buildGlow, buildCorridors, buildMoment, buildNear, buildOwnAreas, buildOwnGlow, buildPreview, buildScene, buildShapeGlow, buildTrip, type Drawn, type Scene } from './scene.ts'
import { createSources } from './sources.ts'
import { drawTool } from './tools/draw.ts'
import { editTool, xy, type MapTools } from './tools/edit.ts'

const EDGE = 48
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches
const DENVER: LngLat = [-104.9903, 39.7392]

export function mountMap(element: HTMLElement, store: ProjectStore): () => void {
  setWorkerUrl(new URL('dist/map-worker.js', document.baseURI).href)
  const map = new LibreMap({
    container: element,
    style: { version: 8, sources: {}, layers: [] },
    ...cameraOf(store.get()),
    attributionControl: false,
    ...(CALM && { fadeDuration: 0 }),
    // Browser tests draw a coarse map, since they run without a graphics card.
    ...(TESTING && window.mapPixelRatio && { pixelRatio: window.mapPixelRatio }),
    // Shift and drag selects a box.
    boxZoom: false,
    doubleClickZoom: false,
    locale: { 'Map.Title': 'Map' },
  })
  // Half the usual step, for finer zooming.
  map.scrollZoom.setWheelZoomRate(1 / 900)
  map.keyboard.disableRotation()
  map.addControl(new AttributionControl({ compact: true }), 'bottom-left')
  map.addControl(new ScaleControl({ maxWidth: 120, unit: 'imperial' }), 'bottom-left')
  map.setMissingStyleImageResolver((name) => {
    const arrow = arrowImage(name, 3)
    if (arrow) return void map.addImage(name, arrow, { pixelRatio: 3 })
    if (name === MOVE_IMAGE) return void map.addImage(name, moveImage(DRAFT, 3), { pixelRatio: 3 })
    const icon = parseImageId(name)
    if (!icon) return
    const canvas = iconCanvas(icon.id, icon.hex, 3)
    map.addImage(name, canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 3 })
  })

  const stops: (() => void)[] = []
  const fades = createFades(map)
  let flow: ReturnType<typeof createFlow> | null = null
  /** Draws the selected results over the others. */
  let drawOver = (_isStill?: boolean): void => {}
  map.once('load', () => {
    const send = createSources(map)
    for (const layer of LAYERS) map.addLayer(layer)
    flow = createFlow(map, send, CALM)
    let project: Project | null = null
    let scene: Scene | null = null
    let network = view.get().network
    let { dark } = ground.get()
    let glowing: Drawn[] = []
    /** The result under what is in service at the time that the timeline is at, and that stretch of the day. */
    let under: string | null = null
    let step: ReturnType<typeof stepNow> = null
    let frame = 0
    /** A Travelshed of which some places are chosen. */
    const ownNow = () => {
      const { selected: [id, ...others], shapes } = view.get()
      const result = id && !others.length && shapes.length ? store.get().results[id] : undefined
      return hasOwnAreas(result) ? { result, shapes } : null
    }
    /** The rows whose own areas the map shows, of a Travelshed or an ADA service area. */
    const ownRows = () => ownNow()?.shapes ?? (chosenCorridors() ? view.get().shapes : null)
    let ownShapes: readonly number[] | null = null
    const underNow = () => { const moment = shownMoment(store.get()); return moment?.step ? moment.result.id : ownNow()?.result.id ?? chosenCorridors()?.result.id ?? null }
    const stepNow = () => shownMoment(store.get())?.step ?? null
    const drawResults = () => {
      const moment = shownMoment(store.get())
      step = moment?.step ?? null
      const own = ownNow()
      ownShapes = ownRows()
      const made = chosenCorridors()
      send('results', made ? [...scene!.results, ...buildCorridors(project!, scene!, made)] : moment ? [...scene!.results, ...buildMoment(scene!, moment, dark)] : own ? [...scene!.results, ...buildOwnAreas(scene!, own.result, own.shapes, dark)] : scene!.results)
    }
    /** At most once for each frame, however quickly the time is dragged. */
    const drawMoment = () => {
      if (ownRows() !== ownShapes) drawResults()
      if (stepNow() !== step && !frame) frame = requestAnimationFrame(() => { frame = 0; if (stepNow() !== step) drawResults() })
    }
    stops.push(() => cancelAnimationFrame(frame))
    /** Pictures and Present have the same order without the fading, which is only there to work with. */
    let isStill = false
    let over = { chosen: null as readonly string[] | null, scene: null as Scene | null, ids: [] as string[], drawn: '' }
    drawOver = (is = isStill) => {
      isStill = is
      const { selected, presenting, legendOf: last } = view.get()
      const isChosen = selected.some((id) => project!.results[id])
      // Without a selection, the one whose legend still shows stays on top.
      const chosen = isChosen ? selected : last ?? []
      if (over.chosen !== chosen || over.scene !== scene) {
        const owners = new Set(scene!.results.map(({ properties }) => properties.owner))
        const ids = chosen.filter((id) => owners.has(id))
        over = { ...over, chosen, scene, ids: ids.length < owners.size ? ids : [] }
      }
      const isPlain = !isChosen || presenting || isStill
      const now = over.ids.length ? `${over.ids.join()} ${isPlain}` : ''
      if (now === over.drawn) return
      over.drawn = now
      for (const { id, layout, paint } of raised(over.ids, isPlain)) {
        if (layout) map.setLayoutProperty(id, layout.name as 'line-sort-key', layout.value)
        for (const { name, value } of paint) map.setPaintProperty(id, name as 'line-opacity', value)
      }
    }
    const drawGlow = () => {
      const { selected, hover, scope, shapes, presenting, hoverHit, pointed } = view.get()
      const choice = hoverHit ? [hoverHit.id] : selected
      const rows = hoverHit ? (hoverHit.shape === undefined ? [] : [hoverHit.shape]) : shapes
      const near = hoverHit || presenting || pointed?.shape === undefined ? null : buildChosen(scene!, pointed.id, [pointed.shape])
      flow!.show(near ?? (choice.length === 1 && rows.length ? buildChosen(scene!, choice[0]!, rows) : null))
      drawOver()
      if (presenting) return send('glow', [])
      const layer = choice.length === 1 ? project!.layers[choice[0]!] : undefined
      const own = hoverHit ? null : ownNow()
      const chosen = !rows.length || project!.results[choice[0]!]?.kind === 'adaArea' ? [] : own ? buildOwnGlow(scene!, own.result, rows) : layer ? shapeGlow(layer, rows, project!, network) : choice.length === 1 ? buildShapeGlow(scene!, choice[0]!, rows) : []
      glowing = [...buildGlow(project!, scene!, choice, hoverHit ? null : hover, hoverHit ? undefined : scope), ...chosen]
      send('glow', glowing)
    }
    let shownBand: ReturnType<typeof view.get>['band'] = null
    /** Leaves out all but one class of a result. */
    const drawBand = () => {
      const { band } = view.get()
      if (band === shownBand) return
      shownBand = band
      for (const { id, filter, any } of RESULT_LAYERS) map.setFilter(id, band ? ['all', any, ['case', ['==', ['get', 'owner'], band.id], ['==', ['get', 'at'], band.at], ['!', ['has', 'isAlone']]]] : filter)
    }
    let previewed: ReturnType<typeof view.get>['preview'] = null
    const drawPreview = () => {
      const { preview } = view.get()
      if (preview !== previewed) send('preview', buildPreview((previewed = preview) ?? []))
    }
    let near: { around: Nearby; first: Feature | undefined } | null = null
    const credit = () => creditSources(map, near?.first ? near.around : NOTHING, project!)
    const drawNear = () => {
      const around = nearby.get()
      // Any that can be seen speaks for the rest.
      const first = around.ids.map((id) => project!.features[id]).find((one) => one && !one.hidden)
      if (near?.around === around && near.first === first) return
      near = { around, first }
      credit()
      send('near', first ? buildNear(around, first) : [])
    }
    const drawProject = () => {
      if (store.get() === project && network === view.get().network && dark === ground.get().dark && under === underNow()) return drawMoment()
      under = underNow()
      dark = ground.get().dark
      network = view.get().network
      const first = CALM ? new Set() : answered(project, store.get())
      project = store.get()
      scene = buildScene(project, network, dark, under)
      if (first.size) fades.appear(scene.results.filter(({ properties }) => first.has(properties.owner)))
      drawResults()
      for (const name of ['polygons', 'lines', 'points', 'texts'] as const) send(name, scene[name])
      drawGlow()
      drawNear()
      credit()
    }
    drawProject()
    stops.push(createReplay(map, send, CALM, (owner) => ({ items: scene!.results.filter(({ properties }) => properties.owner === owner), color: markColor(dark) })))
    const drawTrip = () => {
      const { one } = tripShown.get()
      const trip = one?.found?.trip
      send('trip', one ? buildTrip(store.get(), one.id, one.spot, trip, trip ? stopShown(store.get(), trip.from)?.at ?? null : null, isTripTo(store.get(), one.id)) : [])
    }
    stops.push(tripShown.subscribe(drawTrip), followTrip())
    // Another project, another version of the result or another selection ends it.
    const keepsReplay = () => { const { one } = replay.get(); if (one && (view.get().presenting ? !store.get().results[one.id] : view.get().selected.join() !== one.id)) endReplay() }
    stops.push(view.subscribe(keepsReplay), store.subscribe(endReplay))
    stops.push(store.subscribe(drawProject), nearby.subscribe(drawNear), view.subscribe(drawGlow), view.subscribe(drawProject), timeline.subscribe(drawProject), corridors.subscribe(drawProject), view.subscribe(drawBand), view.subscribe(drawPreview), ground.subscribe(drawProject), showLayers(map, store, ground))
    const tools = { map, store, send, scene: () => scene!, clicked: '' }
    stops.push(editTool(tools), drawTool(tools), showSmallAreas(tools), mapCommands.receive((command) => {
      if (command.do === 'drawn' && !CALM) fades.pulse(glowing.filter(({ properties }) => properties.owner === command.id))
    }))
  })

  stops.push(followGround(), showBaseMap(map), keepCamera(map, store), followCommands(map, store, (is) => { if (is) { fades.finish(); endReplay(); endTrip() } flow?.hold(is); drawOver(is) }), panWithMiddleButton(map), followPanels(map), followPresenting(map))
  if (TESTING) Object.assign(window, { map })
  return () => {
    for (const stop of stops) stop()
    fades.finish()
    flow?.stop()
    map.remove()
  }
}

/** Names whose streets and figures show. The map reads it again whenever something is sent to it. */
function creditSources(map: LibreMap, { streetsFrom: walked, counts }: Nearby, project: Project): void {
  const { openStreetMap, overture, census } = SOURCES
  const shown = creditsOf(project)
  const streetsFrom = shown.streetsFrom === 'overture' ? shown.streetsFrom : walked ?? shown.streetsFrom
  const hasFigures = [...shown.residents, ...shown.jobs].length > 0 || (counts && (counts.residents.value !== null || counts.jobs.value !== null))
  // Apart from the others, so that the map leaves it out when the background names it too.
  map.getSource('glow')!.attribution = streetsFrom || shown.hasPlaces ? creditOf(openStreetMap) : ''
  map.getSource('near')!.attribution = [streetsFrom === 'overture' && overture, hasFigures && census].flatMap((one) => (one ? creditOf(one) : [])).join(' ')
}

/** While a picture for paper is taken. Paper is light in either theme. */
const forPaper = createStore({ is: false })
const baseMapNow = () => baseMapFor(view.get().baseMap, forPaper.get().is ? 'light' : theme.get().theme)
/** Whether the base map is dark, which decides the palettes of what lies over it. */
const ground = createStore({ dark: false })
function followGround(): () => void {
  const look = () => ground.set({ dark: isDark(baseMapNow()) })
  look()
  const stops = [view, theme, forPaper].map(({ subscribe }) => subscribe(look))
  return () => { for (const stop of stops) stop() }
}
/** The background, from the choice in the view or else the theme. */
function showBaseMap(map: LibreMap): () => void {
  let shown = ''
  const show = () => {
    const base = baseMapNow()
    if (!map.style || base.tiles[0] === shown) return
    shown = base.tiles[0]!
    if (map.getLayer('base')) map.removeLayer('base')
    if (map.getSource('base')) map.removeSource('base')
    map.addSource('base', { type: 'raster', tiles: base.tiles, tileSize: 256, maxzoom: base.maxZoom, attribution: base.attribution })
    map.addLayer({ id: 'base', type: 'raster', source: 'base', paint: { 'raster-fade-duration': CALM ? 0 : 150 } }, map.getLayersOrder()[0])
  }
  map.once('load', show)
  // Without a listener the library prints every failed tile.
  map.on('error', ({ error }) => {
    const status = (error as Error & { status?: number; url?: string }).status
    if ((status === 401 || status === 403) && refuseCarto((error as Error & { url?: string }).url ?? '')) show()
    else if (status === undefined && !/fetch|abort|image/i.test(error.message)) console.error(error)
  })
  const stops = [view.subscribe(() => { if (map.loaded() || shown) show() }), theme.subscribe(() => { if (shown) show() }), forPaper.subscribe(() => { if (shown) show() })]
  return () => { for (const stop of stops) stop() }
}

type Camera = { center: LngLat; zoom: number; bearing?: number; pitch?: number }
/** Where a project was last looked at in this browser, else around everything in it, else Denver. */
function cameraOf(project: Project): Camera | { bounds: LngLatBoundsLike; fitBoundsOptions: { padding: number; maxZoom: number } } {
  try {
    const { center, zoom, bearing = 0, pitch = 0 } = JSON.parse(readValue(`camera:${project.id}`) ?? '') as Camera
    if ([...center, zoom, bearing, pitch].every(Number.isFinite)) return { center, zoom, bearing, pitch }
  } catch { /* None was kept. */ }
  const bounds = extentOf(project, Object.keys(project.features))
  return bounds ? { bounds, fitBoundsOptions: { padding: EDGE, maxZoom: 16 } } : { center: DENVER, zoom: 10 }
}
/** With north up, whichever way the map is turned. */
const pixelOf = (map: LibreMap): LngLat => {
  const lng = 360 / (512 * 2 ** map.getZoom())
  return [lng, lng * Math.cos((map.getCenter().lat * Math.PI) / 180)]
}
/** With north up, around what no panel lies over. */
function boxOf(map: LibreMap): Box {
  const { covered: { right, bottom } } = view.get()
  const { clientWidth, clientHeight } = map.getContainer()
  const [wide, high] = [Math.max(1, clientWidth - right), Math.max(1, clientHeight - bottom)]
  const corners = [[0, 0], [wide, 0], [0, high], [wide, high]].map((at) => map.unproject(at as [number, number]))
  const [lngs, lats] = [corners.map(({ lng }) => lng), corners.map(({ lat }) => lat)]
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)]
}
function keepCamera(map: LibreMap, { get, subscribe }: ProjectStore): () => void {
  let last = get()
  const keep = () => {
    const { lng, lat } = map.getCenter()
    view.set({ center: [lng, lat], pixel: pixelOf(map), box: boxOf(map) })
    writeValue(`camera:${last.id}`, JSON.stringify({ center: [lng, lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() }))
  }
  const turn = () => view.set({ bearing: map.getBearing(), pitch: map.getPitch() })
  const { lng, lat } = map.getCenter()
  let chosen = readValue(`baseMap:${last.id}`) ?? ''
  let { covered } = view.get()
  view.set({ center: [lng, lat], pixel: pixelOf(map), box: boxOf(map), baseMap: chosen })
  turn()
  map.on('moveend', keep)
  map.on('rotate', turn)
  map.on('pitch', turn)
  const stops = [
    subscribe(() => {
      const next = get()
      const [isOther, sameThings] = [next.id !== last.id, next.features === last.features]
      last = next
      if (!isOther) return
      // The same project under a new id, because another tab saved over it.
      if (sameThings && Object.keys(next.features).length) return keep()
      chosen = readValue(`baseMap:${next.id}`) ?? ''
      view.set({ baseMap: chosen })
      const camera = cameraOf(next)
      if ('bounds' in camera) map.jumpTo({ bearing: 0, pitch: 0 }).fitBounds(camera.bounds, { ...camera.fitBoundsOptions, animate: false })
      else map.jumpTo(camera)
    }),
    view.subscribe(() => {
      if (view.get().covered === covered) return
      covered = view.get().covered
      view.set({ box: boxOf(map) })
    }),
    view.subscribe(() => {
      const { baseMap } = view.get()
      if (baseMap === chosen) return
      chosen = baseMap
      writeValue(`baseMap:${last.id}`, baseMap)
    }),
  ]
  return () => { for (const stop of stops) stop() }
}

/** Moves these into the part of the map that nothing covers. */
function goTo(map: LibreMap, bounds: [LngLat, LngLat], maxZoom: number): void {
  // What was just selected opens its details by the next frame.
  requestAnimationFrame(() => {
    const { right, bottom } = view.get().covered
    map.fitBounds(bounds, { padding: { top: EDGE, left: EDGE, right: right + EDGE, bottom: bottom + EDGE }, maxZoom, bearing: map.getBearing(), duration: 600 })
  })
}

/** Narrower than this, the area around a point is lost behind it. */
const TOO_SMALL = 40
/** Moves the map in when the area around a point is new and too small to see. Not when the point was clicked where it is, on the map. */
function showSmallAreas(tools: MapTools): () => void {
  const { map, store } = tools
  let seen = ''
  const check = () => {
    // While points are being placed, the next one may belong anywhere.
    if (view.get().tool !== 'select') return
    const { ids: [id, ...more], parts } = nearby.get()
    if (!id) seen = ''
    // The view changes before what is near the new selection does.
    if (!id || more.length || !parts?.length || view.get().selected[0] !== id) return
    const now = JSON.stringify([id, nearOf(store.get(), id)])
    if (now === seen) return
    seen = now
    const wasClicked = tools.clicked === id
    tools.clicked = ''
    const bounds = boundsOf(parts.flatMap(([outer]) => outer!))!
    const [[west, south], [east, north]] = bounds.map(xy(map)) as [[number, number], [number, number]]
    if (!wasClicked && Math.max(east - west, south - north) < TOO_SMALL) goTo(map, bounds, 14)
  }
  const stops = [nearby.subscribe(check), view.subscribe(check)]
  return () => { for (const stop of stops) stop() }
}

function followCommands(map: LibreMap, { get }: ProjectStore, /** Before a picture is taken, and after it. */ holdStill: (is: boolean) => void): () => void {
  const zoom = (by: number) => {
    const { right, bottom } = view.get().covered
    const { clientWidth, clientHeight } = map.getContainer()
    map.zoomTo(map.getZoom() + by, { around: map.unproject([(clientWidth - right) / 2, (clientHeight - bottom) / 2]), duration: 200 })
  }
  return mapCommands.receive((command) => {
    switch (command.do) {
      case 'zoomIn': zoom(1); break
      case 'zoomOut': zoom(-1); break
      case 'north': map.easeTo({ bearing: 0, pitch: 0, duration: 300 }); break
      case 'fit': {
        const layers = command.ids.flatMap((id) => get().layers[id] ?? [])
        const { selected, shapes } = view.get()
        const drawn = extentOf(get(), command.ids)
        const go = (all: ([LngLat, LngLat] | null)[]) => {
          const bounds = boundsOf(all.flatMap((one) => one ?? []))
          if (bounds) goTo(map, bounds, 16)
        }
        if (layers.length) void Promise.all(layers.map((layer) => layerBounds(layer, layer.id === selected[0] ? shapes : []))).then((found) => go([drawn, ...found]))
        else go([drawn])
        break
      }
      case 'picture': {
        const { place, give } = command
        holdStill(true)
        const holder = map.getContainer()
        const legend = place ? [] : legendOf(get(), paperOf(baseMapFor(view.get().baseMap, theme.get().theme)), view.get().network, mappedMoment(), legendsNow())
        if (place) {
          forPaper.set({ is: true })
          holder.style.colorScheme = 'light'
        }
        void takePicture(map, { legend, ...(place ? { place, look: holder } : { sources: sourceLine(get()) }) }).catch(() => null).then((picture) => {
          forPaper.set({ is: false })
          holdStill(false)
          holder.style.colorScheme = ''
          give(picture)
        })
        break
      }
      case 'routeMaps': void drawRouteMaps(command); break
      case 'goTo': goTo(map, command.bounds ?? [command.at, command.at], command.bounds ? 18 : command.zoom ?? 14)
    }
  })
}

/** Lifts the scale and credits above the table. */
function followPanels(map: LibreMap): () => void {
  const lift = () => map.getContainer().style.setProperty('--covered-bottom', `${view.get().covered.bottom}px`)
  // The table of a project that was already open is there before the map.
  lift()
  return view.subscribe(lift)
}

/** What is in the middle of the part that shows stays there when the panels go, and when they come back. */
function followPresenting(map: LibreMap): () => void {
  let { presenting, covered } = view.get()
  const middle = ({ right, bottom }: typeof covered): [number, number] => [(map.getContainer().clientWidth - right) / 2, (map.getContainer().clientHeight - bottom) / 2]
  return view.subscribe(() => {
    if (view.get().presenting === presenting) return covered = view.get().covered
    presenting = view.get().presenting
    const at = map.unproject(middle(covered))
    // By then the panels have changed and the map is as large as it will be.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      map.resize()
      const [now, goal] = [map.project(at), middle(view.get().covered)]
      map.panBy([now.x - goal[0], now.y - goal[1]], { animate: false })
    }))
  })
}

/** Dragging with the middle button moves the map, whatever tool is active. */
function panWithMiddleButton(map: LibreMap): () => void {
  const canvas = map.getCanvasContainer()
  const down = (event: PointerEvent) => {
    if (event.button !== 1) return
    event.preventDefault()
    canvas.setPointerCapture(event.pointerId)
    let [x, y] = [event.clientX, event.clientY]
    const move = (next: PointerEvent) => {
      map.panBy([x - next.clientX, y - next.clientY], { animate: false })
      ;[x, y] = [next.clientX, next.clientY]
    }
    const end = () => {
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', end)
      canvas.removeEventListener('pointercancel', end)
    }
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', end)
    canvas.addEventListener('pointercancel', end)
  }
  // The browser's own middle-button scrolling starts on mousedown.
  const stopScrolling = (event: MouseEvent) => { if (event.button === 1) event.preventDefault() }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('mousedown', stopScrolling)
  return () => {
    canvas.removeEventListener('pointerdown', down)
    canvas.removeEventListener('mousedown', stopScrolling)
  }
}
