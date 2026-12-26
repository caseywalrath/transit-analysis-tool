import { BusFront, ChevronRight, CircleDollarSign, TicketCheck, Timer, type LucideIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { colorsOf, isDrawn } from '../../analyses/looks.ts'
import { iconCanvas } from '../../iconArt.ts'
import { inkOn } from '../../project/colors.ts'
import type { Item } from '../../project/items.ts'
import type { FeedRouteItem, PlaceItem, RowKind } from '../../project/list.ts'
import { featureLook, layerLook } from '../../project/looks.ts'
import { isPath } from '../../project/shape.ts'
import { useDark } from '../Legend.tsx'
import type { Feature, Layer, Result, TransitRoute } from '../../project/types.ts'

/** A transit route's number on its color, which one that is not here has not. */
export function Badge({ route: { number, color } }: { route: Pick<TransitRoute, 'number'> & { color: string | null } }) {
  return (
    <span className={color ? 'badge' : 'badge badge-plain'} style={color ? { background: color, color: inkOn(color) } : undefined}>
      {number || <BusFront size={12} strokeWidth={2} aria-hidden />}
    </span>
  )
}

function Icon({ icon, color }: { icon: string; color: string }) {
  const holder = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const canvas = iconCanvas(icon, color, devicePixelRatio)
    holder.current!.replaceChildren(canvas)
  }, [icon, color])
  return <span ref={holder} className="mark mark-icon" aria-hidden />
}

function Drawing({ feature }: { feature: Feature }) {
  const { color, dash, icon } = featureLook(feature)
  if (feature.type === 'point' && icon !== 'dot') return <Icon icon={icon} color={color} />
  const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeDasharray: dash === 'dashed' ? '4 3' : dash === 'dotted' ? '0.1 3.5' : undefined }
  return (
    <svg className="mark mark-data" style={{ '--data': color } as React.CSSProperties} width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      {feature.type === 'point' && !feature.role && <circle cx="8" cy="8" r="4" fill="currentColor" />}
      {feature.type === 'point' && feature.role === 'stop' && <circle cx="8" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" />}
      {isPath(feature) && <path d="M3 13 13 3" {...stroke} />}
      {feature.type === 'polygon' && <rect x="2.5" y="2.5" width="11" height="11" fill="currentColor" fillOpacity="0.4" stroke="currentColor" strokeWidth="1.5" />}
      {feature.type === 'text' && <path d="M4 4h8M8 4v9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  )
}

/** The kinds of shapes a layer has, one over the other. */
function LayerMark({ layer }: { layer: Layer }) {
  if (layer.source.kind === 'feed') {
    return (
      <svg className="mark" width="16" height="16" viewBox="0 0 16 16" aria-hidden>
        <path d="M3.5 12.5v-4a3 3 0 0 1 3-3h3a3 3 0 0 0 3-3" fill="none" stroke="currentColor" strokeWidth="2" />
        {[[3.5, 12.5], [12.5, 3.5]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2" fill="var(--surface)" stroke="currentColor" strokeWidth="1.5" />)}
      </svg>
    )
  }
  const { has } = layer.source
  return (
    <svg className="mark mark-data" style={{ '--data': layerLook(layer).color } as React.CSSProperties} width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      {has.includes('polygon') && <path d="M2.5 5.5 8 2.5l5.5 3v5l-5.5 3-5.5-3z" fill="currentColor" fillOpacity="0.4" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />}
      {has.includes('line') && !has.includes('polygon') && <path d="M2 11c4 0 3-6 6-6s2 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
      {has.includes('point') && has.length === 1 && [[4, 5], [11, 4], [8, 11]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2" fill="currentColor" />)}
    </svg>
  )
}

const PlaceMark = ({ place: { color, isLine } }: { place: PlaceItem }) => (
  <svg className="mark mark-data" style={{ '--data': color } as React.CSSProperties} width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    {isLine ? <path d="M2 11c4 0 3-6 6-6s2 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> : <circle cx="8" cy="8" r="3" fill="currentColor" />}
  </svg>
)

/** The palette of a result, if it has one. */
function ResultMark({ result, Plain = result.kind === 'times' ? Timer : result.kind === 'ridership' ? TicketCheck : CircleDollarSign }: { result: Result; Plain?: LucideIcon }) {
  const dark = useDark()
  return !isDrawn(result) ? <Plain className="mark" size={16} strokeWidth={1.75} aria-hidden /> : (
  <svg className="mark" width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    {colorsOf(result, 3, dark).map((color, i) => <rect key={i} x={2 + i * 4} y="3" width="4" height="10" fill={color} />)}
  </svg>
)
}

/** The small picture in front of a listed thing's name. What has rows under it has the arrow that opens it instead. */
export function Mark({ kind, item, folded }: { kind: RowKind; item: Item | FeedRouteItem | PlaceItem; folded?: boolean }) {
  if (kind === 'transitRoute' || kind === 'feedRoute') return <Badge route={item as TransitRoute | FeedRouteItem} />
  if (kind === 'place') return <PlaceMark place={item as PlaceItem} />
  if (kind === 'feature' && folded === undefined) return <Drawing feature={item as Feature} />
  if (kind === 'layer' && folded === undefined) return <LayerMark layer={item as Layer} />
  if (kind === 'result') return <ResultMark result={item as Result} />
  return (
    <span className="mark fold" data-fold={folded ? 'closed' : 'open'}>
      <ChevronRight size={14} strokeWidth={2} aria-hidden />
    </span>
  )
}
