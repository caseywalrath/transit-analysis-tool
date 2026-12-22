import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Schedule } from '../src/engines/schedule.ts'
import { MIXED } from '../src/ui/controls/mixed.ts'
import { mixSchedules } from '../src/ui/schedule/mix.ts'
import { frequencyLabel, hourLabel, parseTime, periodLabel, timeLabel } from '../src/ui/schedule/times.ts'

test('labels', () => {
  assert.equal(timeLabel(375), '6:15 AM')
  assert.equal(timeLabel(1500), '1:00 AM')
  assert.equal(timeLabel(720), '12:00 PM')
  assert.equal(timeLabel(1440), '12:00 AM')
  assert.equal(hourLabel(360), '6a')
  assert.equal(hourLabel(720), '12p')
  assert.equal(hourLabel(1620), '3a')
  assert.equal(frequencyLabel(15), '15 min')
  assert.equal(frequencyLabel(7.5), '7.5 min')
  assert.equal(periodLabel({ from: 360, to: 540, everyMin: 15 }), '6:00 AM to 9:00 AM, every 15 min')
})

test('without am or pm, the reading nearest the old time', () => {
  assert.equal(parseTime('6', 360), 360)
  assert.equal(parseTime('6', 1100), 1080)
  assert.equal(parseTime('6:30', 420), 390)
  assert.equal(parseTime('630', 1100), 1110)
  assert.equal(parseTime('12', 700), 720)
  assert.equal(parseTime('12', 1400), 1440)
  assert.equal(parseTime('1', 1440), 1500)
})

test('am, pm and the 24-hour clock', () => {
  assert.equal(parseTime('6a', 1200), 360)
  assert.equal(parseTime('6:30 pm', 300), 1110)
  assert.equal(parseTime(' 6:30PM ', 300), 1110)
  assert.equal(parseTime('6 a.m.', 1200), 360)
  assert.equal(parseTime('18:30', 300), 1110)
  assert.equal(parseTime('1830', 300), 1110)
  assert.equal(parseTime('1 am', 300), 1500)
  assert.equal(parseTime('0:30', 300), 1470)
  assert.equal(parseTime('12a', 300), 1440)
  // 3 a.m. both starts and ends the day.
  assert.equal(parseTime('3a', 300), 180)
  assert.equal(parseTime('3a', 1500), 1620)
})

test('unreadable text', () => {
  for (const text of ['', 'noon', '6:5', '6:75', '25', '13pm', '0am', '6 x', '-6']) assert.equal(parseTime(text, 360), null, text)
})

test('several schedules mix day by day, compared by value', () => {
  const one = (): Schedule => ({ weekday: [{ from: 360, to: 540, everyMin: 15 }], saturday: 'none', sunday: 'saturday' })
  assert.deepEqual(mixSchedules([one(), one()]), one())
  assert.deepEqual(mixSchedules([one()]), one())
  const other: Schedule = { ...one(), weekday: [{ from: 360, to: 540, everyMin: 20 }] }
  assert.deepEqual(mixSchedules([one(), other]), { ...one(), weekday: MIXED })
  assert.deepEqual(mixSchedules([one(), one(), { ...one(), saturday: [], sunday: 'none' }]), { ...one(), saturday: MIXED, sunday: MIXED })
})
