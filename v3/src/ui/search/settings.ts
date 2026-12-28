// Every section and field of Settings with its value now, for Search. A browser test holds this to what Settings has on screen.
import { oneDecimal } from '../../format.ts'
import { assumed, ASSUMPTIONS, GROUPS, offText, type AssumptionGroupId } from '../../project/assumptions.ts'
import { limitText, LOW_INCOME, policyOf } from '../../project/equity.ts'
import { yearsAhead } from '../../project/forecast.ts'
import { agencyOf } from '../../project/paratransit.ts'
import { SETTINGS, type SettingsId } from '../../project/settings.ts'
import { supportedSet } from '../../project/supportedSets.ts'
import type { Project } from '../../project/types.ts'
import { showNumber } from '../controls/number.ts'
import { assumedText, DAYS, HOURS, LEVELS, PARTIAL, RULES, ruleText } from '../details/words.ts'
import { timeLabel } from '../schedule/times.ts'

export interface SettingEntry {
  id: string
  section: SettingsId
  /** Its label, or the id of a class of transit routes. Null for the section itself. */
  field: string | null
  name: string
  /** Null where there is none to show. */
  value: string | null
  /** The field to go to instead, for one that does not show now. */
  leadsTo?: string
}
type Fields = readonly (readonly [label: string, value: string | null, leadsTo?: string])[]

const percent = (value: number) => `${showNumber(value)}%`
const labelOf = <T,>(options: readonly { value: T; label: string }[], chosen: T) => options.find(({ value }) => value === chosen)?.label ?? null

/** Several numbers as they are read, and one alone without the words around it. */
function groupFields(project: Project, id: AssumptionGroupId): Fields {
  const { study } = project
  return GROUPS[id].rows.map((row) => {
    if (id === 'supported') return [row.label, `${showNumber(assumed(study, row.ids[0]!))} households, ${showNumber(assumed(study, row.ids[1]!))} jobs`]
    if (row.ids.length > 1) return [row.label, assumedText(study, id, row)]
    const { unit } = ASSUMPTIONS[row.ids[0]!]
    return [row.label, offText(study, row.ids[0]!) ?? `${showNumber(assumed(study, row.ids[0]!))}${unit === '%' ? unit : unit ? ` ${unit}` : ''}`]
  })
}

function costFields({ study: { cost }, costing }: Project): Fields {
  // What the costing tool decides is only read here.
  const linked = costing?.cost
  const layover = typeof linked?.layoverPercent === 'number' ? linked.layoverPercent : cost.layover.percent
  return [
    ['Rate per hour', linked ? `$${linked.perHour.toFixed(2)}` : `$${showNumber(cost.perHour)}`],
    ...(linked ? [] : [['Rate covers', labelOf(HOURS, cost.hours)] as const]),
    // Its field is there only while the rate covers platform hours.
    cost.hours === 'platform' ? ['Deadhead', percent(oneDecimal(cost.deadheadPercent))] : ['Deadhead', null, 'Rate covers'],
    ['Layover', percent(oneDecimal(layover))],
    ['Spare ratio', percent(cost.sparePercent)],
    ...DAYS.map(({ day, label }) => [label, `${showNumber((linked ?? cost).days[day])} per year`] as const),
  ]
}

function fieldsOf(project: Project, id: SettingsId): Fields {
  const { study } = project
  switch (id) {
    case 'near': return [['Points', ruleText(study.near.point)], ['Bus stops', ruleText(study.near.bus)], ['Rail stations', ruleText(study.near.rail)]]
    case 'walking': return [['Speed', `${showNumber(study.walking.speedMph)} mph`], ['Major crossing', `${showNumber(study.walking.majorCrossingSec)} sec`], ['Minor crossing', `${showNumber(study.walking.minorCrossingSec)} sec`]]
    // The first one starts with the day.
    case 'dayParts': return study.dayParts.slice(1).map(({ name, from }) => [name, `From ${timeLabel(from)}`])
    case 'census': {
      const { level, year, partial } = study.census
      const ahead = yearsAhead(project)
      const { future } = study
      return [
        ['Areas', labelOf(LEVELS, level)], ['Year', String(year)], ['Apportion by', labelOf(PARTIAL, partial)],
        ...(ahead.length ? [['Forecast', ahead.find((one) => one.layerId === future?.layerId && one.year === future.year)?.label ?? 'None'] as const] : []),
      ]
    }
    case 'cost': return costFields(project)
    case 'standards': return (study.standards ?? []).map(({ name, every }) => [name, `Every ${every} min`])
    case 'equity': return [['Limit', limitText(policyOf(study).limit)], ['Low-income', LOW_INCOME[study.lowIncome]]]
    case 'major': {
      const { major } = policyOf(study)
      return [...RULES.map(({ rule, label }) => [label, major[rule] === null ? null : percent(major[rule])] as const), ['New or discontinued', major.whole ? 'Yes' : 'No']]
    }
    case 'paratransit': {
      const { trips, year, perRevenueHour, perHour, vehicles, miles } = { ...agencyOf(study), ...blankOnes(study) }
      const said = (value: number | null, before = '') => (value === null ? null : before + showNumber(value))
      return [['Trips per year', said(trips)], ['Year of trips', String(year)], ['Trips/rev hr', said(perRevenueHour)], ['Rate per hour', said(perHour, '$')], ['Peak vehicles', said(vehicles)], ['Distance in use', `${showNumber(miles)} mi`]]
    }
    case 'supported': {
      const { homes, jobs } = study.tenMinute ?? {}
      return [
        ['Values from', supportedSet(study)?.name ?? 'Your own'],
        ['Every 10 min', homes === undefined || jobs === undefined ? null : `${showNumber(homes)} households, ${showNumber(jobs)} jobs`], ...groupFields(project, id),
      ]
    }
    default: return groupFields(project, id)
  }
}
/** Those that an agency has not said stand for the whole country, which is no value of its own. */
const blankOnes = ({ paratransit }: Project['study']) => ({ perRevenueHour: paratransit?.perRevenueHour ?? null, perHour: paratransit?.perHour ?? null })

/** Each section, then its fields, in the order of Settings. */
export const settingsNow = (project: Project): SettingEntry[] =>
  (Object.keys(SETTINGS) as SettingsId[]).flatMap((section): SettingEntry[] => [
    { id: `setting.${section}`, section, field: null, name: SETTINGS[section].title, value: null },
    // The name of a class is the project's own, and two can share it, so its id stands for it.
    ...fieldsOf(project, section).map(([label, value, leadsTo], i): SettingEntry => {
      const field = section === 'standards' ? project.study.standards![i]!.id : label
      return { id: `setting.${section}.${field}`, section, field, name: label, value, ...(leadsTo && { leadsTo }) }
    }),
  ])
