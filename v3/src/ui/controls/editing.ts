import { useEffect, useRef, useState } from 'react'

/** Marks the start and finish of one spell of typing or dragging, so a caller can make it one undo step. */
export interface Editing {
  onStart?: () => void
  onEnd?: () => void
  onCancel?: () => void
}

/**
 * The state behind an editable field. `typed` is the text being typed, which wins over outside changes. `shown` is
 * the value to display: normally the caller's, but the old one after Escape even if the caller restores nothing.
 */
export function useDraft<V>(value: V, { onStart, onEnd, onCancel }: Editing) {
  const [typed, setTyped] = useState<string | null>(null)
  const [held, setHeld] = useState<{ was: V; over: V } | null>(null)
  const editing = useRef(false)
  const before = useRef(value)
  const latestEnd = useRef(onEnd)

  // Once the caller's value moves on, the held one must never come back.
  if (held && !Object.is(held.over, value)) setHeld(null)
  const shown = held && Object.is(held.over, value) ? held.was : value

  const end = () => {
    if (!editing.current) return
    editing.current = false
    latestEnd.current?.()
  }
  useEffect(() => {
    latestEnd.current = onEnd
  })
  // A field removed in mid-edit never blurs.
  useEffect(() => end, [])

  return {
    typed,
    shown,
    setTyped,
    change(emit: () => void) {
      if (!editing.current) {
        editing.current = true
        before.current = shown
        onStart?.()
      }
      setHeld(null)
      emit()
    },
    finish() {
      end()
      setTyped(null)
    },
    /** Returns false when there was nothing to undo, so Escape can go on to close what holds the field. */
    escape(): boolean {
      setTyped(null)
      if (!editing.current) return typed !== null
      editing.current = false
      setHeld({ was: before.current, over: value })
      onCancel?.()
      return true
    },
  }
}
