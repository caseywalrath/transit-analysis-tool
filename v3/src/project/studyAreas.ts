// Study areas are ordinary project polygons. A result owns its boundary, independently of the last area viewed.
import type { ComminglingResult, Id, Project, Result, PolygonFeature } from './types.ts'

export function isStudyArea(project: Project, id: Id): boolean {
  const feature = project.features[id]
  return feature?.type === 'polygon' && (feature.studyArea === true || project.study.areaId === id)
}
export const studyAreas = (project: Project): PolygonFeature[] =>
  project.order.flatMap(id => isStudyArea(project, id) ? [project.features[id] as PolygonFeature] : [])

export function boundaryOf(result: Result): Id | undefined {
  switch (result.kind) {
    case 'areaProfile': return result.inputs.ids.length === 1 ? result.inputs.ids[0] : undefined
    case 'microtransit': case 'commingling': return result.inputs.zones.length === 1 ? result.inputs.zones[0] : undefined
    case 'adaArea': case 'paratransit': case 'coverage': case 'frequency': return result.inputs.areaId
    case 'flows': return result.inputs.show === 'connections' ? result.inputs.between?.length === 1 ? result.inputs.between[0] : undefined : result.inputs.areaId
    case 'times': if (result.inputs.measure === 'between') return
    // Both maps can also use a buffer around places.
    case 'demand': return result.inputs.around ? undefined : result.inputs.areaId
  }
}
export function parentArea(project: Project, result: Result): Id | undefined {
  const id = boundaryOf(result)
  return id && isStudyArea(project, id) ? id : undefined
}
export function resultHidden(project: Project, result: Result): boolean {
  const id = parentArea(project, result)
  return !!result.hidden || !!(id && project.features[id]?.hidden)
}
export function setStudyArea(project: Project, id: Id, value: boolean): void {
  const feature = project.features[id]
  if (feature?.type !== 'polygon' || feature.locked) return
  const previous = project.features[project.study.areaId ?? '']
  if (previous?.type === 'polygon') previous.studyArea = true
  if (value) {
    feature.studyArea = true
    delete feature.groupId
    project.study.areaId = id
  } else {
    delete feature.studyArea
    delete feature.boundaryHidden
    if (project.study.areaId === id) {
      project.study.areaId = null
      project.study.areaId = studyAreas(project)[0]?.id ?? null
    }
  }
}

/** Trips that someone counted are those of the zone before. */
export function setZone({ inputs }: ComminglingResult, id: Id): void {
  if (inputs.zones[0] !== id) delete inputs.adaTrips
  inputs.zones = [id]
}
/** A move invalidates even a slow answer. A stale map of the old city must never appear under the new one. */
export function moveToArea(result: Result, id: Id): void {
  switch (result.kind) {
    case 'areaProfile': result.inputs.ids = [id]; break
    case 'microtransit': result.inputs.zones = [id]; break
    case 'commingling': setZone(result, id); break
    case 'adaArea': case 'paratransit': case 'coverage': case 'frequency': result.inputs.areaId = id; break
    case 'flows': if (result.inputs.show === 'connections') result.inputs.between = [id]; else result.inputs.areaId = id; break
    case 'times': case 'demand':
      delete result.inputs.around
      if (result.kind === 'demand') { delete result.inputs.buffers; delete result.inputs.separate }
      result.inputs.areaId = id
      break
    default: return
  }
  result.output = null
  result.inputsHash = ''
  delete result.said
}
