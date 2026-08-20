import { createContext, use } from 'react'

export interface DailyHostRecord {
  download: number
  upload: number
  lastActive: number
  connectionCount: number
}

export interface DailyHostDisplay extends DailyHostRecord {
  host: string
}

export type DailyTrafficScope = 'total' | 'range' | 'day'

export interface DailyTrafficSelection {
  scope: DailyTrafficScope
  date?: string
  startDate?: string
  endDate?: string
}

export interface DailyTrafficStats {
  records: DailyHostDisplay[]
  totalDownload: number
  totalUpload: number
  matchedDates: string[]
  startDate: string | null
  endDate: string | null
}

export interface DailyTrafficContextType {
  records: DailyHostDisplay[]
  totalDownload: number
  totalUpload: number
  isLoading: boolean
  availableDates: string[]
  getStatsBySelection: (selection: DailyTrafficSelection) => DailyTrafficStats
  clearBySelection: (selection: DailyTrafficSelection) => void
  refresh: () => Promise<void>
  clear: () => void
}

export const DailyTrafficContext =
  createContext<DailyTrafficContextType | null>(null)

export const useDailyTrafficContext = () => {
  const context = use(DailyTrafficContext)
  if (!context) {
    throw new Error(
      'useDailyTrafficContext must be used within DailyTrafficProvider',
    )
  }
  return context
}
