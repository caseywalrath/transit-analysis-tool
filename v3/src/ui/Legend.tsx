import { useMemo } from 'react'
import { baseMapFor, paperOf } from '../baseMaps.ts'
import { legendOf } from '../legend.ts'
import { useFeeds, useProject, useTheme, useView } from './hooks.ts'

/** Several colors are beside each other. */
export const Swatch = ({ color, colors = color ? [color] : [] }: { color?: string; colors?: string[] }) => {
  const stripes = colors.map((one, i) => `${one} ${(100 * i) / colors.length}% ${(100 * (i + 1)) / colors.length}%`)
  return <span className="swatch" aria-hidden style={{ background: colors.length > 1 ? `linear-gradient(90deg,${stripes.join()})` : colors[0] }} />
}
/** About the color of the base map. */
export const usePaper = () => {
  const [chosen, theme] = [useView((current) => current.baseMap), useTheme()]
  return paperOf(baseMapFor(chosen, theme))
}

/** What the colors of the results and layers on the map mean. Nothing while none of them shows. */
export function Legend() {
  const project = useProject((current) => current)
  const paper = usePaper()
  const { opened } = useFeeds()
  const parts = useMemo(() => legendOf(project, paper), [project.results, project.layers, project.order, paper, opened])
  if (!parts.length) return null
  return (
    <section className="legend float" aria-label="Legend">
      {parts.map(({ key, title, unit, rows }) => (
        <div key={key} className="legend-part">
          {title && <h2>{title}</h2>}
          {unit && <div className="legend-unit">{unit}</div>}
          {rows.map(({ label, color, colors }) => (
            <div key={label} className="legend-row">
              <Swatch color={color} colors={colors} />
              <span className="num">{label}</span>
            </div>
          ))}
        </div>
      ))}
    </section>
  )
}
