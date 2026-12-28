// The name of a figure, with what it means where that is the project's own, and with a warning on one that the census publishes only for larger areas than those in use.
import { TriangleAlert } from 'lucide-react'
import { isTractOnly } from '../engines/profile.ts'
import { useTip } from './controls/tips.ts'
import { useTooltip } from './controls/Tooltip.tsx'
import { useProject } from './hooks.ts'
import { FIGURE_TIPS, TRACT_TIP } from './tips.ts'

/** `inButton` is inside something that is focused itself. */
export function FigureName({ label, inButton }: { label: string; inButton?: boolean }) {
  const own = useTip(label)
  const tip = FIGURE_TIPS[label] ?? own
  const tooltip = useTooltip(tip)
  const isBlockGroups = useProject(({ study }) => study.census.level === 'blockGroup')
  if (tip) return <span {...tooltip} data-tip="" {...(!inButton && { tabIndex: 0 })}>{label}</span>
  if (!isBlockGroups || !isTractOnly(label)) return label
  // It stays on the line of the last word.
  const at = label.lastIndexOf(' ') + 1
  return <>{label.slice(0, at)}<span className="with-caution">{label.slice(at)}<TractWarning inButton={inButton} /></span></>
}
/** In the head of a table, whose cells are focused themselves. */
export const figureName = (label: string) => <FigureName label={label} inButton />
function TractWarning({ inButton }: { inButton?: boolean | undefined }) {
  const tooltip = useTooltip(TRACT_TIP)
  return <span {...tooltip} role="img" aria-label={TRACT_TIP} className="caution" {...(!inButton && { tabIndex: 0 })}><TriangleAlert size={13} strokeWidth={2} aria-hidden /></span>
}
