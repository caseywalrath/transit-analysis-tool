// What a GTFS feed must say besides the transit routes: whose it is and when it applies.
import { useId, useState } from 'react'
import { openedFeed } from '../feeds.ts'
import { dashed } from '../format.ts'
import { canRun } from '../project/gtfsOut.ts'
import { feedsIn } from '../project/routes.ts'
import type { FeedDetails, Project, TransitRoute } from '../project/types.ts'
import { store } from '../session.ts'
import { Button } from './controls/Button.tsx'
import { SidePanel } from './SidePanel.tsx'
import { Notice } from './controls/Notice.tsx'
import { Row } from './controls/Row.tsx'
import { SelectField } from './controls/SelectField.tsx'
import { TextField } from './controls/TextField.tsx'
import { useAllFeeds, useProject } from './hooks.ts'
import { routeNames, warnings } from './warnings.ts'

const dayText = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const here = () => Intl.DateTimeFormat().resolvedOptions().timeZone
/** Those of the last export, else of a feed that is open. */
function detailsFor(project: Project): FeedDetails {
  if (project.feedDetails) return project.feedDetails
  const feed = feedsIn(project).map((layer) => openedFeed(layer)).find((one) => one?.agency)
  const now = new Date()
  return {
    name: feed?.agency?.name ?? '', url: feed?.agency?.url ?? '', timezone: feed?.agency?.timezone || here(),
    start: feed?.range ? dashed(feed.range.start) : dayText(now), end: feed?.range ? dashed(feed.range.end) : dayText(new Date(now.getFullYear() + 1, now.getMonth(), now.getDate() - 1)),
  }
}
const isAddress = (text: string) => { try { return /^https?:$/.test(new URL(text).protocol) } catch { return false } }
/** "example.org" is what people type. */
const addressOf = (text: string) => (text.trim() && !/^\w+:/.test(text.trim()) ? `https://${text.trim()}` : text.trim())

export function GtfsDialog({ routes, onSave, onClose }: { routes: readonly TransitRoute[]; onSave: (details: FeedDetails, routes: readonly TransitRoute[]) => void; onClose: () => void }) {
  const project = useProject((current) => current)
  useAllFeeds()
  const [changed, setChanged] = useState<Partial<FeedDetails>>({})
  const id = useId()
  const details = { ...detailsFor(project), ...changed }
  const given = { ...details, name: details.name.trim(), url: addressOf(details.url) }
  const set = (key: keyof FeedDetails) => (value: string) => setChanged((now) => ({ ...now, [key]: value }))
  const running = routes.filter((route) => canRun(project, route))
  const idle = routes.filter((route) => !running.includes(route))
  const zones = [...new Set([details.timezone, ...Intl.supportedValuesOf('timeZone')])]
  const isReady = running.length > 0 && given.name && isAddress(given.url) && given.start && given.end && given.start <= given.end
  const save = () => {
    store.derive((draft) => { draft.feedDetails = given })
    onSave(given, running)
    onClose()
  }
  const date = (key: 'start' | 'end', label: string) => (
    <Row label={label} htmlFor={`${id}-${key}`}>
      <input id={`${id}-${key}`} type="date" className="c-input num" value={details[key]} {...(key === 'end' && { min: details.start })} onChange={({ target }) => set(key)(target.value)} />
    </Row>
  )
  return (
    <SidePanel title="GTFS" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="main" disabled={!isReady} onClick={save}>Save</Button></>}>
      {idle.length > 0 && <Notice kind="warn" text={warnings.cannotRun(routeNames(idle))} />}
      <TextField label="Agency" value={details.name} onChange={set('name')} />
      <TextField label="Website" value={details.url} onChange={set('url')} />
      <SelectField label="Time zone" options={zones.map((value) => ({ value, label: value.replaceAll('_', ' ') }))} value={details.timezone} onChange={set('timezone')} />
      {date('start', 'Start')}
      {date('end', 'End')}
    </SidePanel>
  )
}
