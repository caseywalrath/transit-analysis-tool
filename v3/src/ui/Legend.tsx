import { X } from 'lucide-react'
import { createContext, useContext, useMemo } from 'react'
import { IconButton } from './controls/IconButton.tsx'
import { baseMapFor, isDarkPaper, paperOf } from '../baseMaps.ts'
import { corridors, mappedMoment } from '../corridors.ts'
import { legendOf } from '../legend.ts'
import { closeLegends, legendsOpen } from '../legendState.ts'
import { view } from '../view.ts'
import { FigureName } from './FigureName.tsx'
import { useFeeds, useMoment, useProject, useStore, useTheme, useView } from './hooks.ts'

/** Several colors are beside each other. */
export const Swatch = ({ color, colors = color ? [color] : [] }: { color?: string; colors?: string[] }) => {
  const stripes = colors.map((one, i) => `${one} ${(100 * i) / colors.length}% ${(100 * (i + 1)) / colors.length}%`)
  return <span className="swatch" aria-hidden style={{ background: colors.length > 1 ? `linear-gradient(90deg,${stripes.join()})` : colors[0] }} />
}
/** For what is drawn over another base map than the one on screen. */
export const Paper = createContext<string | null>(null)
/** About the color of the base map. */
/** Whether this is drawn for paper, where nothing can be clicked or scrolled. */
export const useIsPrinted = () => useContext(Paper) !== null
export const usePaper = () => {
  const [other, chosen, theme] = [useContext(Paper), useView((current) => current.baseMap), useTheme()]
  return other ?? paperOf(baseMapFor(chosen, theme))
}
/** Whether the palettes for dark ground are in use. */
export const useDark = () => isDarkPaper(usePaper())

/** What the colors of the results and layers on the map mean. Nothing while none of them shows. */
export function Legend() {
  const project = useProject((current) => current)
  const paper = usePaper()
  const { opened } = useFeeds()
  useMoment()
  useStore(corridors)
  useView(({ shapes }) => shapes)
  const moment = mappedMoment(project)
  const band = useView((current) => current.band)
  const network = useView((current) => current.network)
  const lead = useView((current) => current.legendOf)
  const parts = useMemo(() => legendOf(project, paper, network, moment, legendsOpen(project, lead)), [project.results, project.layers, project.features, project.transitRoutes, project.order, paper, opened, network, moment?.at, moment?.day, !!moment?.step, moment?.isCovered, moment?.result, lead])
  const presenting = useView((current) => current.presenting)
  if (!parts.length) return null
  return (
    <section className="legend float" aria-label="Legend">
      {parts.map(({ key, ids, title, unit, rows, isResult }) => (
        <div key={key} className="legend-part">
          {title && <h2>{title}</h2>}
          {ids.length > 0 && !presenting && <IconButton icon={X} label={title ? `Close legend of ${title}` : 'Close legend of layers'} onClick={() => closeLegends(ids)} />}
          {unit && <div className="legend-unit"><FigureName label={unit} /></div>}
          {rows.map(({ label, color, colors, isPlain }, at) => {
            const [swatch, text] = [<Swatch color={color} colors={colors} />, <span className="num">{label}</span>]
            if (!isResult || isPlain) return <div key={label} className="legend-row">{swatch}{text}</div>
            const isOnly = band?.id === key && band.at === at
            return <button key={at} type="button" className="legend-row" aria-pressed={isOnly} data-off={(band?.id === key && !isOnly) || undefined} onClick={() => view.set({ band: isOnly ? null : { id: key, at } })}>{swatch}{text}</button>
          })}
        </div>
      ))}
    </section>
  )
}
