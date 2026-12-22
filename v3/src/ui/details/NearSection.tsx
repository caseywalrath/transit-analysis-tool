// How far counts as near, and what is that close to a site.
import { areaSqMi } from '../../engines/areas.ts'
import type { Figure } from '../../data/near.ts'
import { squareMiles, whole } from '../../format.ts'
import { retryNearby } from '../../nearby.ts'
import { amountOf, measureOf, MOST, nearOf, remeasured, ruleOf, setNear, type Measure } from '../../project/near.ts'
import type { Id, Project } from '../../project/types.ts'
import { MIXED } from '../controls/mixed.ts'
import { Notice } from '../controls/Notice.tsx'
import { NumberField } from '../controls/NumberField.tsx'
import { Progress } from '../controls/Progress.tsx'
import { Row } from '../controls/Row.tsx'
import { Section } from '../controls/Section.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { useNearby } from '../hooks.ts'
import { nearProblems } from '../warnings.ts'
import { useField } from './useField.ts'
import { Value } from './Value.tsx'

const MEASURES: { value: Measure; label: string }[] = [
  { value: 'straight', label: 'mi straight' },
  { value: 'streets', label: 'mi walking' },
  { value: 'minutes', label: 'min walking' },
]

/** The distance of some sites, or the project's when given the project's own id. */
export function NearRow({ ids, label }: { ids: readonly Id[]; label: string }) {
  const own = (project: Project, id: Id) => (id === project.id ? null : id)
  const amount = useField<number | null>('Set distance', ids, (project, id) => amountOf(nearOf(project, own(project, id))), (draft, id, value) => {
    if (value !== null) setNear(draft, own(draft, id), ruleOf(measureOf(nearOf(draft, own(draft, id))), value))
  })
  const measure = useField<Measure>('Set distance', ids, (project, id) => measureOf(nearOf(project, own(project, id))), (draft, id, value) => {
    setNear(draft, own(draft, id), remeasured(nearOf(draft, own(draft, id)), value, draft.study.walking.speedMph))
  })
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

const Count = ({ label, figure, isWaiting }: { label: string; figure: Figure | undefined; isWaiting: boolean }) =>
  (isWaiting || (figure && figure.value !== null) ? <Value label={label}>{typeof figure?.value === 'number' ? whole(figure.value) : ''}</Value> : null)

/** The figures of the selected site. */
export function NearSection({ id }: { id: Id }) {
  const around = useNearby()
  const { parts, counts, problem, isWaiting } = around.id === id ? around : { parts: null, counts: null, problem: null, isWaiting: false }
  // Without an area there is nothing to count. The rows are there from the start, so that nothing moves when figures arrive.
  const isCounting = counts === null && problem !== 'failed'
  return (
    <Section title="Near">
      <NearRow ids={[id]} label="Within" />
      <Count label="Residents" figure={counts?.residents} isWaiting={isCounting} />
      <Count label="Jobs" figure={counts?.jobs} isWaiting={isCounting} />
      {(parts || isCounting) && <Value label="Area">{parts ? squareMiles(areaSqMi(parts)) : ''}</Value>}
      {isWaiting && <Progress label="Loading" share={null} />}
      {nearProblems(problem, counts).map(({ text, canRetry }) => <Notice key={text} kind="warn" text={text} {...(canRetry && { action: { label: 'Retry', onClick: retryNearby } })} />)}
    </Section>
  )
}
