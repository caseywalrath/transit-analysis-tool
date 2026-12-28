import { useView } from '../hooks.ts'
import { Swatch, useIsPrinted } from '../Legend.tsx'
import type { Id } from '../../project/types.ts'
import { view } from '../../view.ts'

interface ClassNameProps {
  id: Id
  /** Its place among the classes on the map. Null for a row that is not one of them. */
  at: number | null
  color: string | undefined
  label: string
  /** Of figures that the map is not colored by now: colors it by them. */
  onShade?: (() => void) | undefined
}

/** A class beside its figures. A click shows only it on the map, like the same row of the legend. */
export function ClassName({ id, at, color, label, onShade }: ClassNameProps) {
  const band = useView((current) => current.band)
  const name = <>{!onShade && <Swatch color={color} />}{label}</>
  if (useIsPrinted() || at === null) return <span>{name}</span>
  const isFiltered = !onShade && band?.id === id
  const isOnly = isFiltered && band.at === at
  return (
    <button
      type="button" className="class-name" aria-pressed={isOnly} data-off={(isFiltered && !isOnly) || undefined}
      onClick={() => { onShade?.(); view.set({ band: isOnly ? null : { id, at } }) }}
    >
      {name}
    </button>
  )
}
