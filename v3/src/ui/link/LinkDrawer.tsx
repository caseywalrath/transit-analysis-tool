// What this project has of its two trip profiles in the costing tool, and what waits there. The costing tool has the same rows and words.
import { X } from 'lucide-react'
import { useState } from 'react'
import { costingLink, linkState, type LinkState } from '../../costingLink.ts'
import { openedFeed, routeShown } from '../../feeds.ts'
import { basisIn, hasBlocks, sideName } from '../../project/costing.ts'
import { isSettled, notFullyBlocked, type ChangeKind, type LinkBasis, type LinkCell, type LinkRow, type LinkSideRows, type SideProblem } from '../../project/costingRecord.ts'
import { isFeed, routeKey } from '../../project/routes.ts'
import type { CostingPair, Id, NetworkName } from '../../project/types.ts'
import { store } from '../../session.ts'
import { select } from '../../view.ts'
import { Button } from '../controls/Button.tsx'
import { IconButton } from '../controls/IconButton.tsx'
import { Notice } from '../controls/Notice.tsx'
import { Progress } from '../controls/Progress.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { useFeeds, useProject, useStore } from '../hooks.ts'
import { Badge } from '../list/Mark.tsx'
import { GAPS, warnings } from '../warnings.ts'
import { linking, openCostingAt, sendPair, setLinkOpen, updatePair } from './linking.ts'

const SIDES: Record<NetworkName, string> = { existing: 'Existing', proposed: 'Proposed' }
const CELLS: Record<Exclude<LinkCell, object>, string> = { same: '✓', none: '–', new: 'New', changed: 'Changed', removed: 'Removed', notThere: 'Not in costing tool', ...GAPS }
const CHANGES: Record<ChangeKind, string> = { line: 'Line changed', moved: 'Stops moved', renamed: 'Stops renamed', added: 'Stops added', gone: 'Stops removed' }
const PROBLEMS: Record<SideProblem, { text: string; tab?: 'route' | 'costing' }> = {
  removed: { text: 'Removed' }, locations: { text: CELLS.locations, tab: 'route' }, rate: { text: 'No rate', tab: 'costing' }, layover: { text: 'No layover share', tab: 'costing' }, invalid: { text: 'Costing not valid', tab: 'costing' },
}
const BASES: { value: LinkBasis; label: string }[] = [{ value: 'blocks', label: 'Blocks' }, { value: 'estimate', label: 'Estimate' }]
/** Longer lists start with what waits or is missing. */
const FEW = 12

const minutes = (value: number) => Math.round(value * 2) / 2
function Cell({ cell }: { cell: LinkCell }) {
  if (typeof cell === 'object') return <span className="waits">{`${minutes(cell.from)} → ${minutes(cell.to)} min`}</span>
  if (cell === 'same') return <span role="img" aria-label="Same">{CELLS.same}</span>
  return <span className={cell === 'none' ? undefined : cell === 'new' || cell === 'changed' ? 'waits' : 'warned'}>{CELLS[cell]}</span>
}

function RouteName({ row, layerId }: { row: LinkRow; layerId: Id | null }) {
  const project = useProject((current) => current)
  useFeeds()
  const drawn = project.transitRoutes[row.from ?? '']
  const layer = project.layers[layerId ?? '']
  const at = isFeed(layer) ? openedFeed(layer)?.routeAt.get(row.routeId) : undefined
  const name = row.name || row.number
  if (drawn) return <button type="button" className="link-name" onClick={() => select([drawn.id])}><Badge route={drawn} /><span>{drawn.name || drawn.number}</span></button>
  const shown = at === undefined ? null : routeShown(project, routeKey(layerId!, row.routeId))
  if (!shown) return <span className="link-name">{row.number && <Badge route={{ number: row.number, color: null }} />}<span>{name}</span></span>
  return <button type="button" className="link-name" onClick={() => select([layerId!], [at!])}><Badge route={shown} /><span>{name}</span></button>
}

function Side({ pair, side: { name, rows }, isHeaded, isAll }: { pair: CostingPair; side: LinkSideRows; isHeaded: boolean; isAll: boolean }) {
  const open = rows.filter((row) => !isSettled(row))
  const shown = isAll ? [...open, ...rows.filter(isSettled)] : open
  if (!shown.length) return null
  return (
    <tbody>
      {isHeaded && <tr className="link-side"><th scope="rowgroup" colSpan={4}>{SIDES[name]}</th></tr>}
      {shown.map((row) => (
        <tr key={row.routeId}>
          <th scope="row"><RouteName row={row} layerId={pair[name]?.layerId ?? null} /></th>
          <td className="link-line">{row.changes.map((kind) => <button key={kind} type="button" className="waits" onClick={() => select([row.from!])}>{CHANGES[kind]}</button>)}
            {row.changes.length > 0 && row.line === 'same' ? null : row.line === 'notThere' ? <button type="button" className="warned" onClick={() => select([row.from!])}>{CELLS.notThere}</button> : row.line === 'locations' ? <button type="button" className="warned" onClick={() => openCostingAt('route', pair, name, row.routeId)}>{CELLS.locations}</button> : <Cell cell={row.line} />}</td>
          <td><Cell cell={row.trips} /></td>
          <td><Cell cell={row.cost} /></td>
        </tr>
      ))}
    </tbody>
  )
}

function Pair({ link: { pair, isFirst, sides } }: { link: LinkState }) {
  const known = useStore(costingLink)
  const [isAll, setAll] = useState(false)
  const isMissing = known.linkId === pair.linkId && !sides
  const rows = sides?.flatMap((side) => side.rows) ?? []
  const isLong = rows.length > FEW && !isAll && rows.some(isSettled)
  const { published } = known
  const unblocked = sides && published && notFullyBlocked(pair, published)
  const setBasis = (value: LinkBasis) => store.edit('Set cost basis', ({ costing }) => {
    if (value === 'estimate') costing!.costFrom = 'estimate'
    else delete costing!.costFrom
  })
  return (
    <>
      <div className="c-section">
        {isMissing && <Notice kind="warn" text={warnings.notHere} />}
        <dl className="link-facts">
          {(['existing', 'proposed'] as const).map((name) => {
            const own = pair[name]
            const found = sides?.find((side) => side.name === name)
            return own && (
              <div key={name}>
                <dt>{SIDES[name]}</dt>
                <dd>
                  {isMissing ? sideName(own) : <button type="button" className="link" onClick={() => openCostingAt('route', pair, name)}>{sideName(found?.side ?? own)}</button>}
                  {found?.problems.map((problem) => {
                    const { text, tab } = PROBLEMS[problem]
                    return tab ? <button key={problem} type="button" className="warned" onClick={() => openCostingAt(tab, pair, name)}>{text}</button> : <span key={problem} className="warned">{text}</span>
                  })}
                </dd>
              </div>
            )
          })}
        </dl>
        {!isFirst && <SelectField label="Cost from" options={BASES.map((basis) => ({ ...basis, disabled: basis.value === 'blocks' && !hasBlocks(pair) }))} value={basisIn(pair)} onChange={setBasis} />}
        {unblocked && <button type="button" className="warned" onClick={() => openCostingAt('blocking', pair, unblocked)}>Not fully blocked</button>}
      </div>
      {rows.length > 0 && (
        <div className="c-section">
          {(!isLong || rows.some((row) => !isSettled(row))) && (
            <table className="figures link-table">
              <thead>
                <tr><td rowSpan={2} /><th scope="colgroup">Analysis</th><th scope="colgroup" colSpan={2}>Costing</th></tr>
                <tr><th scope="col">Line, stops</th><th scope="col">Trips</th><th scope="col">Cost</th></tr>
              </thead>
              {sides!.map((side) => <Side key={side.name} pair={pair} side={side} isHeaded={sides!.length > 1} isAll={!isLong} />)}
            </table>
          )}
          {isLong && <button type="button" className="link" onClick={() => setAll(true)}>All transit routes</button>}
        </div>
      )}
    </>
  )
}

export function LinkDrawer() {
  const link = linkState(useProject((project) => project), useStore(costingLink))
  const { step, problem } = useStore(linking)
  const isOther = step === 'opening' || step === 'notOpened'
  return (
    <>
      <div className="details-head">
        <h2>Costing link</h2>
        <IconButton icon={X} label="Close" onClick={() => setLinkOpen(false)} />
        {(step === 'opening' || step === 'updating') && <Progress label="Loading" share={null} />}
      </div>
      <div className="details-body">
        {problem && <div className="c-section"><Notice kind="error" text={problem} /></div>}
        {link && !isOther && <Pair key={link.pair.linkId} link={link} />}
      </div>
      {link && !isOther && (
        <div className="run-bar">
          <Button {...(link.canUpdate || !link.canSend ? { kind: 'main' as const } : {})} disabled={step === 'updating' || !link.canUpdate} onClick={() => void updatePair()}>Update</Button>
          {link.canSend && <Button {...(link.canUpdate ? {} : { kind: 'main' as const })} disabled={step === 'updating' || !link.sides} onClick={() => void sendPair()}>Send</Button>}
        </div>
      )}
    </>
  )
}
