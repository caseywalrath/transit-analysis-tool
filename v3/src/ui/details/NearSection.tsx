// How far counts as near, and what is that close to a point.
import { areaSqMi } from '../../engines/areas.ts'
import type { Figure } from '../../data/near.ts'
import { squareMiles, whole } from '../../format.ts'
import { MOST_TOGETHER, retryNearby } from '../../nearby.ts'
import { amountOf, measureOf, MOST, nearOf, remeasured, ruleOf, setNear, type Measure, type NearKind } from '../../project/near.ts'
import type { Id, NearRule, Project } from '../../project/types.ts'
import { MIXED } from '../controls/mixed.ts'
import { Notice } from '../controls/Notice.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { useNearby, useProject } from '../hooks.ts'
import { nearProblems } from '../warnings.ts'
import { useField } from './useField.ts'
import { Value } from './Value.tsx'

const MEASURES: { value: Measure; label: string }[] = [
  { value: 'straight', label: 'mi straight' },
  { value: 'streets', label: 'mi walking' },
  { value: 'minutes', label: 'min walking' },
]

interface Rule { label: string; ids: readonly Id[]; get: (project: Project, id: Id) => NearRule; set: (draft: Project, id: Id, rule: NearRule) => void }
function RuleRow({ label, ids, get, set }: Rule) {
  const amount = useField<number | null>('Set distance', ids, (project, id) => amountOf(get(project, id)), (draft, id, value) => {
    if (value !== null) set(draft, id, ruleOf(measureOf(get(draft, id)), value))
  })
  const measure = useField<Measure>('Set distance', ids, (project, id) => measureOf(get(project, id)), (draft, id, value) => set(draft, id, remeasured(get(draft, id), value, draft.study.walking.speedMph)))
  const most = measure.value === MIXED ? Math.min(...Object.values(MOST)) : MOST[measure.value]
  const isTimed = measure.value === 'minutes'
  return (
    <Row label={label}>
      <div className="near-rule">
        <NumberField label={`${label} distance`} hideLabel min={isTimed ? 1 : 0.05} max={most} step={isTimed ? 1 : 0.05} decimals={isTimed ? 0 : 2} {...amount} />
        <SelectField label={`${label} measured`} hideLabel options={MEASURES} value={measure.value} onChange={measure.onChange} />
      </div>
    </Row>
  )
}

/** One of the study's distances. */
export function StudyNearRow({ kind, label }: { kind: NearKind; label: string }) {
  const id = useProject((project) => project.id)
  return <RuleRow label={label} ids={[id]} get={({ study }) => study.near[kind]} set={({ study }, _, rule) => { study.near[kind] = rule }} />
}

/** `margin` is its margin of error. */
const textOf = ({ value, margin }: { value: number; margin?: number }) => (margin && Math.round(margin) ? `${whole(value)} ± ${whole(margin)}` : whole(value))
const Count = ({ label, figure, isWaiting }: { label: string; figure: Figure | undefined; isWaiting: boolean }) =>
  (isWaiting || (figure && figure.value !== null) ? <Value label={label}>{figure && figure.value !== null ? textOf(figure) : ''}</Value> : null)

/** What is near the selected points, taken together. */
export function NearSection({ ids }: { ids: readonly Id[] }) {
  const around = useNearby()
  const within = <RuleRow label="Within" ids={ids} get={nearOf} set={setNear} />
  if (ids.length > MOST_TOGETHER) return <Section title="Near">{within}</Section>
  const { parts, counts, problem, isWaiting } = around.ids.join() === ids.join() ? around : { parts: null, counts: null, problem: null, isWaiting: false }
  // Without an area there is nothing to count. The rows are there from the start, so that nothing moves when figures arrive.
  const isCounting = counts === null && problem !== 'failed'
  return (
    <Section title="Near">
      {within}
      <Count label="Residents" figure={counts?.residents} isWaiting={isCounting} />
      <Count label="Jobs" figure={counts?.jobs} isWaiting={isCounting} />
      {(parts || isCounting) && <Value label="Area">{parts ? squareMiles(areaSqMi(parts)) : ''}</Value>}
      {isWaiting && <Progress label="Loading" share={null} />}
      {nearProblems(problem, counts).map(({ text, canRetry }) => <Notice key={text} kind="warn" text={text} {...(canRetry && { action: { label: 'Retry', onClick: retryNearby } })} />)}
    </Section>
  )
}
