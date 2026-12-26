import { ChevronRight } from 'lucide-react'
import { createContext, useContext, useMemo, useRef, useState } from 'react'
import { Strip } from './controls/RampField.tsx'
import { baseMapFor, isDarkPaper, paperOf } from '../baseMaps.ts'
import { legendOf } from '../legend.ts'
import { view } from '../view.ts'
import { FigureName } from './FigureName.tsx'
import { useFeeds, useMoment, useProject, useTheme, useView } from './hooks.ts'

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
/** Whether the palettes for dark ground are in use. */
export const useDark = () => isDarkPaper(usePaper())

/** What the colors of the results and layers on the map mean. Nothing while none of them shows. */
export function Legend() {
  const project = useProject((current) => current)
  const paper = usePaper()
  const { opened } = useFeeds()
  const moment = useMoment()
  const band = useView((current) => current.band)
  const network = useView((current) => current.network)
  const parts = useMemo(() => legendOf(project, paper, network, moment), [project.results, project.layers, project.transitRoutes, project.order, paper, opened, network, moment?.at, moment?.day, !!moment?.step, moment?.result])
  const presenting = useView((current) => current.presenting)
  const selected = useView((current) => current.selected)
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({})
  const lead = useRef('')
  // Those with a title fold away when there are several, all but the one that is or was last selected.
  const titled = parts.flatMap(({ key, title }) => (title ? [key] : []))
  lead.current = titled.find((key) => selected.includes(key)) ?? (titled.includes(lead.current) ? lead.current : titled[0] ?? '')
  const folds = titled.length > 1 && !presenting
  if (!parts.length) return null
  return (
    <section className="legend float" aria-label="Legend">
      {parts.map(({ key, title, unit, rows, isResult }) => { const isOpen = !folds || !title || (toggled[key] ?? key === lead.current); return (
        <div key={key} className="legend-part">
          {title && <h2>{!folds ? title : (
            <button type="button" className="legend-fold" aria-expanded={isOpen} onClick={() => setToggled({ ...toggled, [key]: !isOpen })}>
              <ChevronRight size={12} strokeWidth={2} aria-hidden />
              <span>{title}</span>
              {!isOpen && <Strip colors={rows.flatMap(({ color, colors = color ? [color] : [] }) => colors)} />}
            </button>
          )}</h2>}
          {isOpen && unit && <div className="legend-unit"><FigureName label={unit} /></div>}
          {isOpen && rows.map(({ label, color, colors, isPlain }, at) => {
            const [swatch, text] = [<Swatch color={color} colors={colors} />, <span className="num">{label}</span>]
            if (!isResult || isPlain) return <div key={label} className="legend-row">{swatch}{text}</div>
            const isOnly = band?.id === key && band.at === at
            return <button key={at} type="button" className="legend-row" aria-pressed={isOnly} data-off={(band?.id === key && !isOnly) || undefined} onClick={() => view.set({ band: isOnly ? null : { id: key, at } })}>{swatch}{text}</button>
          })}
        </div>
      ) })}
    </section>
  )
}
