import { useMemo } from 'react'
import { baseMapFor, paperOf } from '../baseMaps.ts'
import { legendOf } from '../legend.ts'
import { useProject, useTheme, useView } from './hooks.ts'

export const Swatch = ({ color }: { color?: string }) => <span className="swatch" aria-hidden style={{ background: color }} />
/** About the color of the base map. */
export const usePaper = () => {
  const [chosen, theme] = [useView((current) => current.baseMap), useTheme()]
  return paperOf(baseMapFor(chosen, theme))
}

/** What the colors of the results and layers on the map mean. Nothing while none of them shows. */
export function Legend() {
  const project = useProject((current) => current)
  const paper = usePaper()
  const parts = useMemo(() => legendOf(project, paper), [project.results, project.layers, project.order, paper])
  if (!parts.length) return null
  return (
    <section className="legend float" aria-label="Legend">
      {parts.map(({ key, title, unit, rows }) => (
        <div key={key} className="legend-part">
          {title && <h2>{title}</h2>}
          {unit && <div className="legend-unit">{unit}</div>}
          {rows.map(({ label, color }) => (
            <div key={label} className="legend-row">
              <Swatch color={color} />
              <span className="num">{label}</span>
            </div>
          ))}
        </div>
      ))}
    </section>
  )
}
