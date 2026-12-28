// The words of Commute Flows that its panel, its table and its setup share.
import { ArrowLeftRight, LogIn, LogOut } from 'lucide-react'
import type { FlowLines } from '../../project/types.ts'

/** Which commutes a result is about. */
export const SHOWN = [
  { value: 'home', label: 'Into', icon: LogIn }, { value: 'work', label: 'Out of', icon: LogOut }, { value: 'connections', label: 'Between', icon: ArrowLeftRight },
] as const
/** What is at the other end of the commutes, over the names of the places. */
export const ENDS = { home: 'Live in', work: 'Work in' } as const
/** What the width of an arrow stands for. */
export const LINES: Record<FlowLines, string> = { all: 'All commutes', with: 'With a transit trip', without: 'Without a transit trip' }
export const PAY_CHOICES = [{ value: 'all', label: 'All' }, { value: 'low', label: 'Up to $1,250' }] as const
