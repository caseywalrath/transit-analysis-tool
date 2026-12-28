// Who bears a change of the network, or how much runs near each group.
import { eachResident, judged } from '../../engines/serviceEquity.ts'
import { pairsGrouped, routeShown, titleOf, type RouteShown } from '../../feeds.ts'
import { percent, whole, signed } from '../../format.ts'
import { equityPairs } from '../../project/changes.ts'
import { changeOf, GROUP_NAMES, limitText, majorText, policyOf, runsTogether } from '../../project/equity.ts'
import type { Equity, EquityGroup, EquityResult, Project } from '../../project/types.ts'
import { view } from '../../view.ts'
import { Value } from '../details/Value.tsx'
import { Section } from '../controls/Section.tsx'
import { Badge } from '../list/Mark.tsx'
import { hexagonsTitle, useChosen } from './answers.tsx'
import { ComparedTable } from './ComparedTable.tsx'
import { byId, equityFigures } from './figures.ts'
import { numbersOf } from './resultTable.ts'

interface Props { project: Project; result: EquityResult; output: Equity }
const GROUPS = Object.keys(GROUP_NAMES) as EquityGroup[]
const points = (value: number) => value.toFixed(1)
const EACH = 'Weekly trips nearby'

/** Whether a group bears more than the policy allows, by both measures. */
function Bearing({ project, output, group }: Pick<Props, 'project' | 'output'> & { group: EquityGroup }) {
  const { everyone, groups } = output
  const { limit } = policyOf(project.study)
  const { share, over, each, ratio, isOver } = judged(everyone, groups[group])
  const isPast = isOver[limit.kind](limit.value)
  const shares: { label: string; value: number | null; off?: number | null }[] = [
    { label: 'Residents', value: share.residents }, { label: 'Existing trips', value: share.before },
    { label: 'Trips lost', value: share.lost, off: over.lost }, { label: 'Trips gained', value: share.gained, off: over.gained === null ? null : -over.gained },
  ]
  return (
    <Section title={GROUP_NAMES[group]} actions={<span className="verdict" data-over={isPast || undefined}>{byId(equityFigures(project, output))[group]!.sides[0]!.text}</span>}>
      <table className="figures">
        <thead><tr><td /><th scope="col">Share</th><th scope="col">Points</th></tr></thead>
        <tbody>
          {shares.filter(({ value }) => value !== null).map(({ label, value, off }) => (
            <tr key={label}><th scope="row">{label}</th><td className="num">{percent(value!)}</td><td className="num">{off == null ? '' : signed(off, points)}</td></tr>
          ))}
        </tbody>
      </table>
      <ComparedTable of={EACH} inPercent rows={[{ label: 'Group', ...each.group }, { label: 'Others', ...each.others }].map(({ label, before, after }) => ({ label, before, after, text: whole }))}>
        {ratio !== null && <tr><th scope="row" colSpan={3}>Ratio</th><td className="num">{ratio.toFixed(2)}</td></tr>}
      </ComparedTable>
    </Section>
  )
}

/** The rest are in the table. */
const MOST_CHANGES = 12
function MajorChanges({ project, result, output }: Props) {
  const { major } = policyOf(project.study)
  const changes = pairsGrouped(project, result.inputs.routes).flatMap(({ existing, proposed, group }): { key: string; route: RouteShown | null; name: string; text: string }[] => {
    if (group) {
      const [was, is] = [runsTogether(group.existing.flatMap((key) => output.before!.routes[key] ?? [])), runsTogether(group.proposed.flatMap((key) => output.routes[key] ?? []))]
      const text = was || is ? majorText(changeOf(was, is, major)) : ''
      return text ? [{ key: `group ${existing}`, route: null, name: `${numbersOf(project, group.existing)}, as a group`, text }] : []
    }
    const [before, after] = [(existing && output.before!.routes[existing]) || null, (proposed && output.routes[proposed]) || null]
    const text = before || after ? majorText(changeOf(before, after, major)) : ''
    const route = routeShown(project, proposed ?? existing!)
    return text && route ? [{ key: `${existing} ${proposed}`, route, name: route.name, text }] : []
  })
  if (!changes.length) return null
  return (
    <Section title="Major changes">
      <table className="figures ranked">
        <tbody>
          {changes.slice(0, MOST_CHANGES).map(({ key, route, name, text }) => (
            <tr key={key}><th scope="row"><span title={route ? titleOf(route) : name}>{route && <Badge route={route} />}<span>{name}</span></span></th><td>{text}</td></tr>
          ))}
        </tbody>
      </table>
      {changes.length > MOST_CHANGES && <button type="button" className="link" data-more={changes.length - MOST_CHANGES} onClick={() => view.set({ tableOpen: true, resultPart: 0 })}>All transit routes</button>}
    </Section>
  )
}

export function EquityAnswer({ project, result, output }: Props) {
  const { everyone, groups, before } = output
  const places = useChosen(result.id)
  const pairs = equityPairs(output)
  const chosen = places.flatMap((at) => pairs[at] ?? [])
  const residents = chosen.reduce((sum, one) => sum + one.residents, 0)
  const average = (of: (one: (typeof pairs)[number]) => number) => chosen.reduce((sum, one) => sum + one.residents * of(one), 0) / residents
  return (
    <>
      {before && <Section title="Service change screening">
        <Value label="Project limit">{limitText(policyOf(project.study).limit)}</Value>
        <table className="figures">
          <thead><tr><td>Weekly trips nearby</td><th scope="col">Group</th><th scope="col">Others</th></tr></thead>
          <tbody>{GROUPS.map(group => {
            const { each } = judged(everyone, groups[group])
            const change = (value: number | null) => value === null ? '—' : signed(value, percent)
            return <tr key={group}><th scope="row">{GROUP_NAMES[group]}</th><td className="num">{change(each.group.change)}</td><td className="num">{change(each.others.change)}</td></tr>
          })}</tbody>
        </table>
      </Section>}
      {residents > 0 && (
        <Section title={hexagonsTitle(chosen.length, places[0]!)}>
          <table className="figures">
            <tbody>
              <tr><th scope="row">Residents</th><td className="num">{whole(residents)}</td></tr>
              {GROUPS.map((group) => <tr key={group}><th scope="row">{GROUP_NAMES[group]}</th><td className="num">{percent(average((one) => one[group]) * 100)}</td></tr>)}
              {!before && <tr><th scope="row">Weekly trips</th><td className="num">{whole(average((one) => one.after))}</td></tr>}
            </tbody>
          </table>
          {before && <ComparedTable rows={[{ label: 'Weekly trips', before: average((one) => one.before), after: average((one) => one.after) }]} />}
        </Section>
      )}
      {before ? GROUPS.map((group) => <Bearing key={group} project={project} output={output} group={group} />) : (
        <div className="c-section">
          <table className="figures">
            <thead><tr><td>{EACH}</td><th scope="col">Group</th><th scope="col">Others</th><th scope="col">Ratio</th></tr></thead>
            <tbody>
              {GROUPS.map((group) => {
                const [each, ratio] = [eachResident(everyone, groups[group]), byId(equityFigures(project, output))[group]!.sides[0]!.text]
                return <tr key={group}><th scope="row">{GROUP_NAMES[group]}</th><td className="num">{whole(each.group)}</td><td className="num">{whole(each.others)}</td><td className="num">{ratio}</td></tr>
              })}
            </tbody>
          </table>
        </div>
      )}
      {before && <MajorChanges project={project} result={result} output={output} />}
    </>
  )
}
