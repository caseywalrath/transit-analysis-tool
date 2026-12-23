import { DAY_END, DAY_START, tripsIn } from '../../engines/schedule.ts'
import type { Band } from '../../engines/schedule.ts'

const DAY = 1440

const parts = (minutes: number) => {
  const hours = Math.floor(minutes / 60) % 24
  return { hour: hours % 12 || 12, minute: String(minutes % 60).padStart(2, '0'), pm: hours >= 12 }
}

/** "6:15 AM". */
export const timeLabel = (minutes: number) => {
  const { hour, minute, pm } = parts(minutes)
  return `${hour}:${minute} ${pm ? 'PM' : 'AM'}`
}

/** "6a", for the marks under the bar. */
export const hourLabel = (minutes: number) => {
  const { hour, pm } = parts(minutes)
  return `${hour}${pm ? 'p' : 'a'}`
}

export const frequencyLabel = (everyMin: number) => `${everyMin} min`

/** A period's accessible name. */
export const periodLabel = ({ from, to, everyMin }: Band) => tripsIn({ from, to, everyMin }) === 1 ? timeLabel(from) : `${timeLabel(from)} to ${timeLabel(to)}, every ${frequencyLabel(everyMin)}`

const TIME = /^(\d{1,2})(?::?(\d{2}))?\s*(?:([ap])\.?(?:m\.?)?)?$/i

/** Typed text as a time of the schedule's day, or null. Where it could mean more than one time, the one nearest `near`. */
export function parseTime(text: string, near: number): number | null {
  const match = TIME.exec(text.trim())
  if (!match) return null
  const [, hourText, minuteText = '0', half] = match
  const hour = Number(hourText)
  const minute = Number(minuteText)
  if (minute > 59 || hour > 24 || (half && (hour < 1 || hour > 12))) return null
  let hours = [hour]
  if (half) hours = [(hour % 12) + (half.toLowerCase() === 'p' ? 12 : 0)]
  else if (hour >= 1 && hour <= 12) hours = [hour % 12, (hour % 12) + 12]
  const readings = hours
    .flatMap((h) => [h * 60 + minute, h * 60 + minute + DAY])
    .filter((time) => time >= DAY_START && time <= DAY_END)
  return readings.length ? readings.reduce((best, time) => (Math.abs(time - near) < Math.abs(best - near) ? time : best)) : null
}
