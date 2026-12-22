// Where the figures near the selected points come from, and what they leave out. The only place besides exports that names the datasets.
import type { Figure } from '../data/near.ts'
import { whole } from '../format.ts'
import { SOURCES, type Source } from '../sources.ts'
import { view } from '../view.ts'
import { Dialog } from './controls/Dialog.tsx'
import { Row } from './controls/Row.tsx'
import { Section } from './controls/Section.tsx'
import { LEVELS, PARTIAL } from './details/StudySections.tsx'
import { Value } from './details/Value.tsx'
import { useNearby, useProject } from './hooks.ts'

const close = () => view.set({ sourcesOpen: false })
const Link = ({ name, link }: Source) => <a href={link} target="_blank" rel="noreferrer">{name}</a>
const labelOf = <T extends string>(options: readonly { value: T; label: string }[], value: T) => options.find((option) => option.value === value)!.label
const countOf = (figure: Figure | undefined, unit: string) => (figure && figure.value !== null && figure.areas ? `${whole(figure.areas)} ${figure.areas === 1 ? unit.replace(/s$/, '') : unit}` : unit)

export function SourcesDialog() {
  const { level, year, partial } = useProject((project) => project.study.census)
  const { counts, streetsFrom } = useNearby()
  const jobYears = counts?.jobs.value === null ? [] : counts?.jobs.years ?? []
  return (
    <Dialog title="Sources" onClose={close}>
      <div className="sources">
        <Section title="Residents">
          <Row label="Source"><Link {...SOURCES.residents} /></Row>
          <Value label="Years">{`${year - 4}–${year}`}</Value>
          <Value label="Areas">{countOf(counts?.residents, labelOf(LEVELS, level).toLowerCase())}</Value>
          <Row label="Partly inside">
            <button type="button" className="link" onClick={() => view.set({ sourcesOpen: false, settingsOpen: true })}>{labelOf(PARTIAL, partial)}</button>
          </Row>
          <Value label="Margin of error">90% confidence</Value>
        </Section>
        <Section title="Jobs">
          <Row label="Source"><Link {...SOURCES.jobs} /></Row>
          {jobYears.length > 0 && <Value label={jobYears.length > 1 ? 'Years' : 'Year'}>{jobYears.join(', ')}</Value>}
          <Value label="Areas">{countOf(counts?.jobs, 'blocks')}</Value>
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
