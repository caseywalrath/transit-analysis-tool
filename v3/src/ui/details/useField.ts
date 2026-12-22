import { useRef } from 'react'
import type { Id, Project } from '../../project/types.ts'
import { store } from '../../session.ts'
import { MIXED, type Mixed } from '../controls/mixed.ts'
import { useProject } from '../hooks.ts'

/**
 * Wires a control to one field of one or several things. Spread the result on the control.
 * `set` also gets the value from before the spell of typing, for fields that must not end up empty.
 */
export function useField<T>(label: string, ids: readonly Id[], get: (project: Project, id: Id) => T, set: (draft: Project, id: Id, value: T, was: T) => void) {
  const project = useProject((current) => current)
  const first = get(project, ids[0]!)
  const was = useRef(first)
  return {
    value: (ids.every((id) => Object.is(get(project, id), first)) ? first : MIXED) as T | Mixed,
    onChange: (value: T) => store.edit(label, (draft) => { for (const id of ids) set(draft, id, value, was.current) }),
    onStart: () => {
      was.current = first
      store.beginGesture(label)
    },
    onEnd: store.endGesture,
    onCancel: store.cancelGesture,
  }
}
