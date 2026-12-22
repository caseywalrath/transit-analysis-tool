// A development page showing every control in every state. Never published.
import { Ellipsis, Hand, MapPin, Pencil, Redo2, Spline, Trash2, Undo2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Schedule } from '../../engines/schedule.ts'
import { mixSchedules } from '../schedule/mix.ts'
import type { MixedSchedule } from '../schedule/mix.ts'
import { ScheduleField } from '../schedule/ScheduleField.tsx'
import { DataTable } from '../table/DataTable.tsx'
import type { Column } from '../table/DataTable.tsx'
import { Button } from './Button.tsx'
import { Dialog } from './Dialog.tsx'
import { IconButton } from './IconButton.tsx'
import { Menu, MenuButton } from './Menu.tsx'
import type { MenuItem } from './Menu.tsx'
import { MIXED } from './mixed.ts'
import type { Mixed } from './mixed.ts'
import { Notice } from './Notice.tsx'
import { NumberField } from './NumberField.tsx'
import { Popover } from './Popover.tsx'
import { Progress } from './Progress.tsx'
import { Row } from './Row.tsx'
import { Section } from './Section.tsx'
import { Segmented } from './Segmented.tsx'
import { SelectField } from './SelectField.tsx'
import { Slider } from './Slider.tsx'
import { Switch } from './Switch.tsx'
import { Tabs } from './Tabs.tsx'
import { TextField } from './TextField.tsx'
import { ToolButton } from './ToolButton.tsx'

const LONG = 'A very long name that has to wrap onto a second line somewhere'
const nothing = () => {}
type Day = 'weekday' | 'saturday' | 'sunday'
const DAYS: { value: Day; label: string }[] = [
  { value: 'weekday', label: 'Weekday' },
  { value: 'saturday', label: 'Saturday' },
  { value: 'sunday', label: 'Sunday' },
]
const ITEMS: MenuItem[] = [
  { heading: 'Feature' },
  { label: 'Rename', icon: Pencil, shortcut: 'F2', onSelect: nothing },
  { label: 'Show label', checked: true, onSelect: nothing },
  { label: 'Merge', disabled: true, onSelect: nothing },
  { label: LONG, onSelect: nothing },
  'line',
  { label: 'Delete', icon: Trash2, shortcut: 'Del', danger: true, onSelect: nothing },
]

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="column">
    <Section title={title}>{children}</Section>
  </div>
)

const Line = ({ children, focus }: { children: ReactNode; focus?: boolean }) => (
  <div className="line" data-focus={focus || undefined}>
    {children}
  </div>
)

function Buttons() {
  return (
    <Group title="Buttons">
      {(['main', 'plain', 'quiet', 'danger'] as const).map((kind) => (
        <Line key={kind}>
          <Button kind={kind} onClick={nothing}>
            Update
          </Button>
          <Button kind={kind} icon={Pencil} onClick={nothing}>
            Rename
          </Button>
          <Button kind={kind} disabled onClick={nothing}>
            Disabled
          </Button>
        </Line>
      ))}
      <Line focus>
        <Button onClick={nothing}>Focused</Button>
        <IconButton icon={Undo2} label="Undo" onClick={nothing} />
      </Line>
      <Line>
        <Button onClick={nothing}>{LONG}</Button>
      </Line>
      <Line>
        <IconButton icon={Undo2} label="Undo" shortcut="Ctrl+Z" onClick={nothing} />
        <IconButton icon={Redo2} label="Redo" disabled onClick={nothing} />
        <IconButton icon={Hand} label="Pan" pressed onClick={nothing} />
      </Line>
      <Line>
        <ToolButton icon={MapPin} label="Point" shortcut="P" onClick={nothing} />
        <ToolButton icon={Spline} label="Line" shortcut="L" pressed onClick={nothing} />
        <ToolButton icon={Pencil} label="Polygon" onClick={nothing} />
      </Line>
    </Group>
  )
}

function Fields() {
  const [name, setName] = useState('Colfax')
  const [speed, setSpeed] = useState<number | null>(12.5)
  const [cost, setCost] = useState<number | null>(1234.5)
  const [spells, setSpells] = useState<string[]>([])
  const log = (word: string) => () => setSpells((all) => [...all, word])
  const [mode, setMode] = useState<'bus' | 'rail' | Mixed>('bus')
  return (
    <Group title="Fields">
      <TextField label="Name" value={name} onChange={setName} />
      <TextField label="Mixed" value={MIXED} onChange={nothing} />
      <TextField label="Empty" value="" placeholder="Number" onChange={nothing} />
      <TextField label={LONG} value={LONG} onChange={nothing} />
      <TextField label="Notes" value={LONG} lines={3} onChange={nothing} />
      <TextField label="Hidden label" hideLabel value="No visible label" onChange={nothing} />
      <div data-testid="speed">
        <NumberField label="Speed" unit="mph" value={speed} min={1} max={60} step={0.5} onChange={setSpeed} onStart={log('start')} onEnd={log('end')} onCancel={log('cancel')} />
      </div>
      <output data-testid="spells" className="sr-only">
        {spells.join(' ')}
      </output>
      <NumberField label="Cost per hour" unit="$" value={cost} decimals={2} optional onChange={setCost} />
      <NumberField label="Mixed" unit="min" value={MIXED} onChange={nothing} />
      <div data-testid="invalid">
        <NumberField label="Invalid" unit="mi" value={1} max={5} onChange={nothing} />
      </div>
      <div data-focus>
        <TextField label="Focused" value="Focused" onChange={nothing} />
      </div>
      <SelectField
        label="Mode"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'bus', label: 'Bus' },
          { value: 'rail', label: 'Rail' },
        ]}
      />
      <SelectField label="Mixed" value={MIXED} onChange={nothing} options={DAYS} />
      <SelectField label="Long" value="a" onChange={nothing} options={[{ value: 'a', label: LONG }]} />
    </Group>
  )
}

function Choices() {
  const [day, setDay] = useState<Day>('weekday')
  const [on, setOn] = useState(true)
  const [miles, setMiles] = useState(0.5)
  return (
    <Group title="Choices">
      <Tabs label="Day" tabs={DAYS} value={day} onChange={setDay} />
      <Row label="Day">
        <Segmented label="Day" options={DAYS} value={day} onChange={setDay} />
      </Row>
      <Row label="Mixed">
        <Segmented label="Mixed day" options={DAYS} value={MIXED} onChange={nothing} />
      </Row>
      <Row label="With icons">
        <Segmented
          label="Kind"
          value="point"
          onChange={nothing}
          options={[
            { value: 'point', label: 'Point', icon: MapPin },
            { value: 'line', label: 'Line', icon: Spline },
          ]}
        />
      </Row>
      <Switch label="Study area" checked={on} onChange={setOn} />
      <Switch label="Off" checked={false} onChange={nothing} />
      <Switch label="Mixed" checked={MIXED} onChange={nothing} />
      <div data-focus>
        <Switch label="Focused" checked onChange={nothing} />
      </div>
      <Switch label={LONG} checked={false} onChange={nothing} />
      <Slider label="Near" value={miles} min={0.1} max={2} step={0.05} format={(value) => `${value.toFixed(2)} mi`} onChange={setMiles} />
      <Slider label="Mixed" value={MIXED} min={0} max={10} step={1} onChange={nothing} />
    </Group>
  )
}

function Floating() {
  const [popover, setPopover] = useState<DOMRect | null>(null)
  const [dialog, setDialog] = useState(false)
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  return (
    <Group title="Floating">
      <Line>
        <MenuButton label="Actions" items={ITEMS} />
        <MenuButton label="More" icon={Ellipsis} iconOnly items={ITEMS} />
        <Button ref={opener} onClick={() => setPopover(popover ? null : opener.current!.getBoundingClientRect())}>
          Popover
        </Button>
        <Button onClick={() => setDialog(true)}>Dialog</Button>
      </Line>
      <div
        className="context"
        data-testid="context"
        onContextMenu={(event) => {
          event.preventDefault()
          setPoint({ x: event.clientX, y: event.clientY })
        }}
      >
        Right-click here
      </div>
      {point && <Menu label="Context" items={ITEMS} at={point} onClose={() => setPoint(null)} />}
      {popover && (
        <Popover at={popover} label="Look" onClose={() => setPopover(null)}>
          <TextField label="Name" value="Colfax" onChange={nothing} />
          <Switch label="Label" checked onChange={nothing} />
        </Popover>
      )}
      {dialog && (
        <Dialog
          title="Add layer"
          onClose={() => setDialog(false)}
          actions={
            <>
              <Button onClick={() => setDialog(false)}>Cancel</Button>
              <Button kind="main" onClick={() => setDialog(false)}>
                Add
              </Button>
            </>
          }
        >
          <TextField label="Name" value="Jobs" onChange={nothing} />
        </Dialog>
      )}
    </Group>
  )
}

function Status() {
  return (
    <Group title="Status">
      <Line>
        <Progress label="Streets" share={0.4} onStop={nothing} />
      </Line>
      <Line>
        <Progress label="Census" share={null} />
      </Line>
      <Notice kind="warn" text="Out of date" action={{ label: 'Update', onClick: nothing }} />
      <Notice kind="warn" text={LONG} />
      <Notice kind="error" text="Streets did not load" action={{ label: 'Retry', onClick: nothing }} />
      <Notice kind="error" text={LONG} />
    </Group>
  )
}

type TableRow = { id: string; name: string; mode: string; speed: number | null; cost: number }
const MODES = [
  { value: 'bus', label: 'Bus' },
  { value: 'rail', label: 'Rail' },
]
const ROUTES: TableRow[] = ['Route 2', 'Route 10', 'Route 1', LONG, 'Route 15L'].map((name, index) => ({
  id: `r${index}`,
  name,
  mode: index === 3 ? 'rail' : 'bus',
  speed: index === 2 ? null : 12.5 + index,
  cost: 1234.5 * (index + 1),
}))
const MANY: TableRow[] = Array.from({ length: 50_000 }, (_, index) => ({ id: `m${index}`, name: `Route ${index + 1}`, mode: 'bus', speed: index % 40, cost: index }))

function Tables() {
  const [rows, setRows] = useState(ROUTES)
  const [selected, setSelected] = useState<string[]>([])
  const [calls, setCalls] = useState<string[]>([])
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [many, setMany] = useState(false)

  const write = (changes: { id: string; column: string; value: unknown }[]) =>
    setRows((all) => all.map((row) => changes.filter((change) => change.id === row.id).reduce((next, change) => ({ ...next, [change.column]: change.value }), row)))
  const edit = (column: string) => (targets: TableRow[], value: unknown) => {
    setCalls((all) => [...all, `${column}:${targets.map((row) => row.id).join(',')}`])
    write(targets.map(({ id }) => ({ id, column, value })))
  }
  const columns: Column<TableRow>[] = [
    { id: 'name', label: 'Name', value: (row) => row.name, width: 140, edit: { kind: 'text' }, onEdit: edit('name') },
    { id: 'mode', label: 'Mode', value: (row) => row.mode, width: 90, edit: { kind: 'choice', options: MODES }, onEdit: edit('mode') },
    { id: 'speed', label: 'Speed', value: (row) => row.speed, decimals: 1, width: 90, edit: { kind: 'number', min: 1, max: 60, optional: true }, onEdit: edit('speed') },
    { id: 'cost', label: 'Cost', value: (row) => row.cost, decimals: 2 },
  ]

  return (
    <div className="column">
      <Section title="Table">
        <div data-testid="table" style={{ height: 210 }}>
          <DataTable
            label="Transit routes"
            columns={columns}
            rows={many ? MANY : rows}
            rowId={(row) => row.id}
            selected={selected}
            onSelect={setSelected}
            onPaste={(changes) => {
              setCalls((all) => [...all, `paste:${changes.length}`])
              write(changes.map(({ row, column, value }) => ({ id: row.id, column: column.id, value })))
            }}
            onRowMenu={setMenu}
            total={many ? undefined : { name: 'Total', cost: rows.reduce((sum, row) => sum + row.cost, 0) }}
          />
        </div>
        <Switch label="50,000 rows" checked={many} onChange={setMany} />
        <output data-testid="calls" className="sr-only">
          {calls.join(' ')}
        </output>
        {menu && <Menu label="Row" items={ITEMS} at={menu} onClose={() => setMenu(null)} />}
      </Section>
    </div>
  )
}

const PEAKS: Schedule = {
  weekday: [
    { from: 300, to: 390, everyMin: 30 },
    { from: 390, to: 540, everyMin: 10 },
    { from: 540, to: 930, everyMin: 30 },
    { from: 930, to: 1110, everyMin: 15 },
    { from: 1200, to: 1440, everyMin: 60 },
  ],
  saturday: 'none',
  sunday: 'none',
}
const SHORT: Schedule = {
  weekday: [
    { from: 360, to: 720, everyMin: 30 },
    { from: 720, to: 735, everyMin: 7.5 },
    { from: 735, to: 1080, everyMin: 30 },
  ],
  saturday: [{ from: 480, to: 1200, everyMin: 20 }],
  sunday: 'saturday',
}
const BLANK: Schedule = { weekday: [], saturday: 'none', sunday: 'none' }

/** A schedule with a record of what the control reported. Ctrl+Z takes back the last change. */
function ScheduleDemo({ name, start }: { name: string; start: MixedSchedule }) {
  const [value, setValue] = useState(start)
  const [sent, setSent] = useState<Partial<Schedule>>({})
  const history = useRef<MixedSchedule[]>([])
  const [events, setEvents] = useState<string[]>([])
  const before = useRef(start)
  const log = (word: string) => setEvents((all) => [...all, word])
  const change = (next: Partial<Schedule>) => {
    history.current.push(value)
    setValue({ ...value, ...next })
    setSent(next)
    log('change')
  }
  return (
    <div
      data-testid={`schedule-${name}`}
      onKeyDown={(event) => {
        if (!event.ctrlKey || event.key !== 'z') return
        event.preventDefault()
        const last = history.current.pop()
        if (last) setValue(last)
      }}
    >
      <ScheduleField
        value={value}
        onChange={change}
        onStart={() => {
          before.current = value
          log('start')
        }}
        onEnd={() => log('end')}
        onCancel={() => {
          setValue(before.current)
          log('cancel')
        }}
      />
      <output data-part="value" className="sr-only">
        {JSON.stringify(value, (_, part: unknown) => (part === MIXED ? 'mixed' : part))}
      </output>
      <output data-part="sent" className="sr-only">
        {JSON.stringify(sent)}
      </output>
      <output data-part="events" className="sr-only">
        {events.join(' ')}
      </output>
    </div>
  )
}

function Schedules() {
  return (
    <>
      <Group title="Schedule">
        <ScheduleDemo name="peaks" start={PEAKS} />
      </Group>
      <Group title="Short period">
        <ScheduleDemo name="short" start={SHORT} />
      </Group>
      <Group title="Empty">
        <ScheduleDemo name="empty" start={BLANK} />
      </Group>
      <Group title="Mixed">
        <ScheduleDemo name="mixed" start={mixSchedules([PEAKS, { ...PEAKS, weekday: SHORT.weekday, sunday: 'saturday' }])} />
      </Group>
      <Group title="Mixed Saturday">
        <ScheduleDemo name="follows" start={mixSchedules([SHORT, { ...SHORT, saturday: 'none' }])} />
      </Group>
      <div className="column" style={{ width: 634 }}>
        <Section title="Wide">
          <ScheduleDemo name="wide" start={PEAKS} />
        </Section>
      </div>
    </>
  )
}

const half = (theme: 'light' | 'dark') => (
  <div className="half" data-theme={theme}>
    <Buttons />
    <Fields />
    <Choices />
    <Floating />
    <Status />
    <Tables />
    <Schedules />
  </div>
)

createRoot(document.getElementById('root')!).render(
  <>
    {half('light')}
    {half('dark')}
  </>,
)
