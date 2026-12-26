import { createContext, useContext } from 'react'

/** What the labels around here mean, by label. Shown on hover, and read out with the control. */
export type Tips = Readonly<Record<string, string>>
export const TipsContext = createContext<Tips>({})
export const useTip = (label: string): string | undefined => useContext(TipsContext)[label]
