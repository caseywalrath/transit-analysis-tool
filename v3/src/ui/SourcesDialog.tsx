// Where the figures of the selected points or result come from, and what they leave out. The only place besides exports that names the datasets.
import type { Figure } from '../engines/people.ts'
import { whole } from '../format.ts'
import { SOURCES, type Source } from '../sources.ts'
import type { Result } from '../project/types.ts'
import { view } from '../view.ts'
import { Dialog } from './controls/Dialog.tsx'
import { showNumber } from './controls/number.ts'
import { Row } from './controls/Row.tsx'
import { Section } from './controls/Section.tsx'
import { LEVELS, PARTIAL } from './details/StudySections.tsx'
import { Value } from './details/Value.tsx'
import { useNearby, useProject, useView } from './hooks.ts'
import { countsOf } from './warnings.ts'

const close = () => view.set({ sourcesOpen: false })
const openSettings = () => view.set({ sourcesOpen: false, settingsOpen: true })
const Link = ({ name, link }: Source) => <a href={link} target="_blank" rel="noreferrer">{name}</a>
const labelOf = <T extends string>(options: readonly { value: T; label: string }[], value: T) => options.find((option) => option.value === value)!.label
const countOf = (figure: Figure | undefined, unit: string) => (figure && figure.value !== null && figure.areas ? `${whole(figure.areas)} ${figure.areas === 1 ? unit.replace(/s$/, '') : unit}` : unit)

/** How a result was worked out, as far as its own settings do not show it. */
function MethodSection({ result }: { result: Result }) {
  const { walking } = useProject((project) => project.study)
  const output = result.output!
  return (
    <Section title="Method">
      {result.kind === 'coverage' && (
        <>
          <Value label="Frequent">Best of the day, one direction</Value>
          <Value label="Counted once">Places near several transit routes</Value>
        </>
      )}
      {result.kind === 'areaProfile' && (
        <>
          <Value label="Percentages">Whole census areas</Value>
          <Value label="Income">Middle of all households inside</Value>
        </>
      )}
      {output.streetsFrom && (
        <Row label="Walking">
          <button type="button" className="link" onClick={openSettings}>{`${showNumber(walking.speedMph)} mph`}</button>
        </Row>
      )}
    </Section>
  )
}

export function SourcesDialog() {
  const project = useProject((current) => current)
  const { level, year, partial } = project.study.census
  const near = useNearby()
  const selected = useView((current) => current.selected)
  const result = project.results[selected[0] ?? '']
  const { counts, streetsFrom } = result ? { counts: countsOf(result), streetsFrom: result.output?.streetsFrom } : near
  const { residents, jobs } = counts ?? {}
  const jobYears = !jobs || jobs.value === null ? [] : jobs.years
  const margin = residents && residents.value !== null ? residents.margin : undefined
  return (
    <Dialog title={result ? 'Method' : 'Sources'} onClose={close}>
      <div className="sources">
        {result?.output && <MethodSection result={result} />}
        <Section title="Residents">
          <Row label="Source"><Link {...SOURCES.residents} /></Row>
          <Value label="Years">{`${year - 4}–${year}`}</Value>
          <Value label="Areas">{countOf(residents, labelOf(LEVELS, level).toLowerCase())}</Value>
          <Row label="Partly inside">
            <button type="button" className="link" onClick={openSettings}>{labelOf(PARTIAL, partial)}</button>
          </Row>
          <Value label="Margin of error">{margin ? `± ${whole(margin)}, 90% confidence` : '90% confidence'}</Value>
        </Section>
        <Section title="Jobs">
          <Row label="Source"><Link {...SOURCES.jobs} /></Row>
          {jobYears.length > 0 && <Value label={jobYears.length > 1 ? 'Years' : 'Year'}>{jobYears.join(', ')}</Value>}
          <Value label="Areas">{countOf(jobs, 'blocks')}</Value>
          <Value label="Leaves out">Self-employed, military, railroad</Value>
          <Value label="Place">Address the employer reports</Value>
        </Section>
        {streetsFrom && (
          <Section title="Streets">
            <Row label="Source"><Link {...SOURCES.openStreetMap} /></Row>
            {streetsFrom === 'overture' && <Row label="Published by"><Link {...SOURCES.overture} /></Row>}
          </Section>
        )}
      </div>
    </Dialog>
  )
}
