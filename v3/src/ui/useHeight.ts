import { useLayoutEffect, useRef } from 'react'

/** For something along the bottom of the map: `onHeight` is told how much of it it takes, and none once it is gone. */
export function useHeight(onHeight: (height: number) => void) {
  const holder = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const measure = () => onHeight(holder.current!.offsetHeight)
    measure()
    const resized = new ResizeObserver(measure)
    resized.observe(holder.current!)
    return () => { resized.disconnect(); onHeight(0) }
  }, [])
  return holder
}
