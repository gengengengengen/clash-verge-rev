import { useMemo, useState } from 'react'

import type {
  DailyTrafficScope,
  DailyTrafficSelection,
} from '@/providers/daily-traffic-context'

export type RangeShortcut = 'week' | 'month' | 'custom'

const getDateKey = (date = new Date()) => {
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${mm}-${dd}`
}

const getMonthValue = (date = new Date()) => {
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${mm}`
}

const getIsoWeekStart = (date = new Date()) => {
  const start = new Date(date)
  start.setHours(0, 0, 0, 0)
  const day = start.getDay()
  start.setDate(start.getDate() + (day === 0 ? -6 : 1 - day))
  return start
}

const getWeekValue = (date = new Date()) => {
  const weekStart = getIsoWeekStart(date)
  const weekThursday = new Date(weekStart)
  weekThursday.setDate(weekStart.getDate() + 3)

  const firstThursday = new Date(weekThursday.getFullYear(), 0, 4)
  firstThursday.setHours(0, 0, 0, 0)
  const firstWeekStart = getIsoWeekStart(firstThursday)

  const weekNo =
    1 +
    Math.round(
      (weekStart.getTime() - firstWeekStart.getTime()) /
        (7 * 24 * 60 * 60 * 1000),
    )

  return `${weekThursday.getFullYear()}-W${String(weekNo).padStart(2, '0')}`
}

const getWeekRangeFromValue = (value: string) => {
  const match = /^(\d{4})-W(\d{2})$/.exec(value)
  if (!match) {
    return getWeekRangeFromValue(getWeekValue())
  }

  const year = Number(match[1])
  const week = Number(match[2])
  const firstThursday = new Date(year, 0, 4)
  firstThursday.setHours(0, 0, 0, 0)
  const firstWeekStart = getIsoWeekStart(firstThursday)

  const start = new Date(firstWeekStart)
  start.setDate(firstWeekStart.getDate() + (week - 1) * 7)

  const end = new Date(start)
  end.setDate(start.getDate() + 6)

  return {
    startDate: getDateKey(start),
    endDate: getDateKey(end),
  }
}

const getMonthRangeFromValue = (value: string) => {
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) {
    return getMonthRangeFromValue(getMonthValue())
  }

  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  const start = new Date(year, monthIndex, 1)
  start.setHours(0, 0, 0, 0)

  const end = new Date(year, monthIndex + 1, 0)
  end.setHours(0, 0, 0, 0)

  return {
    startDate: getDateKey(start),
    endDate: getDateKey(end),
  }
}

const shiftWeekValue = (value: string, offset: number) => {
  const range = getWeekRangeFromValue(value)
  const nextStart = new Date(`${range.startDate}T00:00:00`)
  nextStart.setDate(nextStart.getDate() + offset * 7)
  return getWeekValue(nextStart)
}

const shiftMonthValue = (value: string, offset: number) => {
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) {
    return shiftMonthValue(getMonthValue(), offset)
  }

  const date = new Date(Number(match[1]), Number(match[2]) - 1 + offset, 1)
  return getMonthValue(date)
}

export interface TrafficSelectionState {
  scope: DailyTrafficScope
  selection: DailyTrafficSelection
  selectedDate: string
  rangeShortcut: RangeShortcut
  selectedWeek: string
  selectedMonth: string
  rangeStartDate: string
  rangeEndDate: string
  rangeCoverageText: string | null
  handleScopeChange: (value: DailyTrafficScope | null) => void
  handleRangeShortcutChange: (value: RangeShortcut | null) => void
  setSelectedDate: (value: string) => void
  setSelectedWeek: (value: string) => void
  setSelectedMonth: (value: string) => void
  shiftWeek: (offset: number) => void
  shiftMonth: (offset: number) => void
  updateCustomRangeStart: (value: string) => void
  updateCustomRangeEnd: (value: string) => void
}

export const useTrafficSelection = (): TrafficSelectionState => {
  const [scope, setScope] = useState<DailyTrafficScope>('day')
  const [selectedDate, setSelectedDate] = useState(() => getDateKey())
  const [rangeShortcut, setRangeShortcut] = useState<RangeShortcut>('month')
  const [selectedWeek, setSelectedWeek] = useState(() => getWeekValue())
  const [selectedMonth, setSelectedMonth] = useState(() => getMonthValue())
  const initialMonthRange = useMemo(
    () => getMonthRangeFromValue(getMonthValue()),
    [],
  )
  const [rangeStartDate, setRangeStartDate] = useState(
    initialMonthRange.startDate,
  )
  const [rangeEndDate, setRangeEndDate] = useState(initialMonthRange.endDate)

  const derivedRange = useMemo(() => {
    if (rangeShortcut === 'week') {
      return getWeekRangeFromValue(selectedWeek)
    }

    if (rangeShortcut === 'month') {
      return getMonthRangeFromValue(selectedMonth)
    }

    return {
      startDate: rangeStartDate,
      endDate: rangeEndDate,
    }
  }, [rangeShortcut, selectedWeek, selectedMonth, rangeStartDate, rangeEndDate])

  const selection = useMemo(
    () => ({
      scope,
      date: selectedDate,
      startDate: derivedRange.startDate,
      endDate: derivedRange.endDate,
    }),
    [scope, selectedDate, derivedRange],
  )

  const handleRangeShortcutChange = (value: RangeShortcut | null) => {
    if (!value) return

    if (value === 'custom') {
      setRangeShortcut('custom')
      return
    }

    setRangeShortcut(value)
    if (value === 'week') {
      setSelectedWeek(getWeekValue())
      return
    }

    setSelectedMonth(getMonthValue())
  }

  const handleScopeChange = (value: DailyTrafficScope | null) => {
    if (!value) return

    setScope(value)
    if (value === 'range' && rangeShortcut !== 'custom') {
      handleRangeShortcutChange(rangeShortcut)
    }
  }

  return {
    scope,
    selection,
    selectedDate,
    rangeShortcut,
    selectedWeek,
    selectedMonth,
    rangeStartDate,
    rangeEndDate,
    rangeCoverageText:
      derivedRange.startDate && derivedRange.endDate
        ? `${derivedRange.startDate} ~ ${derivedRange.endDate}`
        : null,
    handleScopeChange,
    handleRangeShortcutChange,
    setSelectedDate,
    setSelectedWeek,
    setSelectedMonth,
    shiftWeek: (offset) =>
      setSelectedWeek((value) => shiftWeekValue(value, offset)),
    shiftMonth: (offset) =>
      setSelectedMonth((value) => shiftMonthValue(value, offset)),
    updateCustomRangeStart: (value) => {
      setRangeShortcut('custom')
      setRangeStartDate(value)
    },
    updateCustomRangeEnd: (value) => {
      setRangeShortcut('custom')
      setRangeEndDate(value)
    },
  }
}
