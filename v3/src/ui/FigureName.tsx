// The name of a figure, with a warning on one that the census publishes only for larger areas than those in use.
import { TriangleAlert } from 'lucide-react'
import { isTractOnly } from '../engines/profile.ts'
import { useTooltip } from './controls/Tooltip.tsx'
import { useProject } from './hooks.ts'
import { TRACT_TIP } from './tips.ts'

/** `inButton` is inside something that is focused itself. */
export function FigureName({ label, inButton }: { label: string; inButton?: boolean }) {
  const isBlockGroups = useProject(({ study }) => study.census.level === 'blockGroup')
  if (!isBlockGroups || !isTractOnly(label)) return label
  return <>{label}<TractWarning inButton={inButton} /></>
}
/** In the head of a table, whose cells are focused themselves. */
export const figureName = (label: string) => <FigureName label={label} inButton />
function TractWarning({ inButton }: { inButton?: boolean | undefined }) {
  const tooltip = useTooltip(TRACT_TIP)
  return <span {...tooltip} role="img" aria-label={TRACT_TIP} className="caution" {...(!inButton && { tabIndex: 0 })}><TriangleAlert size={13} strokeWidth={2} aria-hidden /></span>
}
