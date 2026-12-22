// What Hide and Show do to some things. The menu, the H key and the eyes in the list all go by this, so a label never
// says one thing and does another.
import { itemOf, membersOf } from '../project/items.ts'
import type { Id, Project } from '../project/types.ts'

export const groupIdOf = (project: Project, id: Id): Id | undefined => (project.features[id] ?? project.transitRoutes[id])?.groupId

/** The group whose members are exactly these, if there is one. */
export function groupOf(project: Project, ids: readonly Id[]): Id | null {
  const groupId = ids[0] === undefined ? undefined : groupIdOf(project, ids[0])
  if (!groupId) return null
  const members = membersOf(project, groupId)
  const chosen = new Set(ids)
  return members.length === chosen.size && members.every((id) => chosen.has(id)) ? groupId : null
}

/**
 * `hidden` says that none of these can be seen, by their own flag or their group's, so the action is Show. `targets`
 * are what to set: for Show, everything that hides them; for Hide, a whole group as the group.
 */
export function visibility(project: Project, ids: readonly Id[]): { hidden: boolean; targets: Id[] } {
  const things = ids.flatMap((id) => (project.groups[id] ? membersOf(project, id) : [id]))
  const groups = things.flatMap((id) => groupIdOf(project, id) ?? [])
  const hidden = things.every((id) => itemOf(project, id)?.hidden || project.groups[groupIdOf(project, id) ?? '']?.hidden)
  if (hidden) return { hidden, targets: [...new Set([...things, ...groups])] }
  if (ids.length === 1 && project.groups[ids[0]!]) return { hidden, targets: [...ids] }
  const whole = things.length > 1 ? groupOf(project, things) : null
  return { hidden, targets: whole ? [whole] : things }
}
