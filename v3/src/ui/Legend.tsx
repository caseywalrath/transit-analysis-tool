import { createContext, useContext, useMemo } from 'react'
import { baseMapFor, paperOf } from '../baseMaps.ts'
import { legendOf } from '../legend.ts'
import { view } from '../view.ts'
import { useFeeds, useProject, useTheme, useView } from './hooks.ts'

/** Several colors are beside each other. */
export const Swatch = ({ color, colors = color ? [color] : [] }: { color?: string; colors?: string[] }) => {
  const stripes = colors.map((one, i) => `${one} ${(100 * i) / colors.length}% ${(100 * (i + 1)) / colors.length}%`)
  return <span className="swatch" aria-hidden style={{ background: colors.length > 1 ? `linear-gradient(90deg,${stripes.join()})` : colors[0] }} />
}
/** For what is drawn over another base map than the one on screen. */
export const Paper = createContext<string | null>(null)
/** About the color of the base map. */
export const usePaper = () => {
  const [other, chosen, theme] = [useContext(Paper), useView((current) => current.baseMap), useTheme()]
  return other ?? paperOf(baseMapFor(chosen, theme))
}

/** What the colors of the results and layers on the map mean. Nothing while none of them shows. */
export function Legend() {
  const project = useProject((current) => current)
  const paper = usePaper()
  const { opened } = useFeeds()
  const band = useView((current) => current.band)
  const network = useView((current) => current.network)
  const parts = useMemo(() => legendOf(project, paper, network), [project.results, project.layers, project.transitRoutes, project.order, paper, opened, network])
  if (!parts.length) return null
  return (
    <section className="legend float" aria-label="Legend">
      {parts.map(({ key, title, unit, rows, isResult }) => (
        <div key={key} className="legend-part">
          {title && <h2>{title}</h2>}
          {unit && <div className="legend-unit">{unit}</div>}
          {rows.map(({ label, color, colors }, at) => {
            const [swatch, text] = [<Swatch color={color} colors={colors} />, <span className="num">{label}</span>]
            if (!isResult) return <div key={label} className="legend-row">{swatch}{text}</div>
            const isOnly = band?.id === key && band.at === at
            return <button key={label} type="button" className="legend-row" aria-pressed={isOnly} data-off={(band?.id === key && !isOnly) || undefined} onClick={() => view.set({ band: isOnly ? null : { id: key, at } })}>{swatch}{text}</button>
          })}
        </div>
      ))}
    </section>
  )
}
