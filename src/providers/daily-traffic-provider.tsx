import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MihomoWebSocket } from 'tauri-plugin-mihomo-api'

import { useMihomoWsSubscription } from '@/hooks/use-mihomo-ws-subscription'
import { loadDailyTraffic, saveDailyTraffic } from '@/services/cmds'

import {
  DailyHostDisplay,
  DailyHostRecord,
  DailyTrafficContext,
  DailyTrafficSelection,
  DailyTrafficStats,
} from './daily-traffic-context'

interface DailyTrafficDayData {
  hosts: Record<string, DailyHostRecord>
  totalDownload: number
  totalUpload: number
}

interface DailyTrafficStore {
  version: 2
  days: Record<string, DailyTrafficDayData>
}

interface LegacyDailyTrafficData extends DailyTrafficDayData {
  date: string
}

interface PrevEntry {
  download: number
  upload: number
}

const SAVE_INTERVAL_MS = 5_000
const GC_INTERVAL = 50
const LS_KEY = 'daily_traffic_backup'

const getDateKey = (date = new Date()) => {
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${mm}-${dd}`
}

const buildEmptyDayData = (): DailyTrafficDayData => ({
  hosts: {},
  totalDownload: 0,
  totalUpload: 0,
})

const isValidDateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)

const sortDateKeys = (dates: string[]) =>
  [...dates].sort((a, b) => a.localeCompare(b))

const toHostList = (hosts: Record<string, DailyHostRecord>) =>
  Object.entries(hosts)
    .map(([host, rec]) => ({ host, ...rec }))
    .sort((a, b) => b.download - a.download)

const getOrCreateDayData = (store: DailyTrafficStore, date: string) => {
  if (!store.days[date]) {
    store.days[date] = buildEmptyDayData()
  }
  return store.days[date]
}

const normalizeStore = (raw: unknown): DailyTrafficStore => {
  if (!raw || typeof raw !== 'object') {
    return { version: 2, days: {} }
  }

  const maybeStore = raw as Partial<DailyTrafficStore>
  if (maybeStore.days && typeof maybeStore.days === 'object') {
    const days = Object.fromEntries(
      Object.entries(maybeStore.days).filter(([date, value]) => {
        return isValidDateKey(date) && !!value && typeof value === 'object'
      }),
    ) as Record<string, DailyTrafficDayData>

    return {
      version: 2,
      days,
    }
  }

  const legacy = raw as Partial<LegacyDailyTrafficData>
  if (legacy.date && isValidDateKey(legacy.date)) {
    return {
      version: 2,
      days: {
        [legacy.date]: {
          hosts: legacy.hosts ?? {},
          totalDownload: legacy.totalDownload ?? 0,
          totalUpload: legacy.totalUpload ?? 0,
        },
      },
    }
  }

  return { version: 2, days: {} }
}

const getSelectionDates = (
  store: DailyTrafficStore,
  selection: DailyTrafficSelection,
) => {
  const allDates = sortDateKeys(Object.keys(store.days))

  if (selection.scope === 'total') {
    return allDates
  }

  if (selection.scope === 'day') {
    return selection.date && isValidDateKey(selection.date)
      ? [selection.date]
      : []
  }

  if (allDates.length === 0) {
    return []
  }

  const fallbackStart = allDates[0]
  const fallbackEnd = allDates[allDates.length - 1]
  const rawStart = selection.startDate || fallbackStart
  const rawEnd = selection.endDate || rawStart || fallbackEnd
  const start = rawStart <= rawEnd ? rawStart : rawEnd
  const end = rawStart <= rawEnd ? rawEnd : rawStart

  return allDates.filter((date) => date >= start && date <= end)
}

const buildStats = (
  store: DailyTrafficStore,
  selection: DailyTrafficSelection,
): DailyTrafficStats => {
  const matchedDates = getSelectionDates(store, selection)
  const aggregatedHosts: Record<string, DailyHostRecord> = {}
  let totalDownload = 0
  let totalUpload = 0

  for (const date of matchedDates) {
    const day = store.days[date]
    if (!day) continue

    totalDownload += day.totalDownload
    totalUpload += day.totalUpload

    for (const [host, record] of Object.entries(day.hosts)) {
      const current = aggregatedHosts[host]
      if (!current) {
        aggregatedHosts[host] = { ...record }
        continue
      }

      current.download += record.download
      current.upload += record.upload
      current.connectionCount += record.connectionCount
      current.lastActive = Math.max(current.lastActive, record.lastActive)
    }
  }

  return {
    records: toHostList(aggregatedHosts),
    totalDownload,
    totalUpload,
    matchedDates,
    startDate: matchedDates[0] ?? null,
    endDate: matchedDates[matchedDates.length - 1] ?? null,
  }
}

const getHost = (conn: IConnectionsItem): string => {
  return conn.metadata.host || conn.metadata.destinationIP || 'unknown'
}

const initWsData = { _dummy: true as const }

export const DailyTrafficProvider = ({
  children,
}: {
  children: React.ReactNode
}) => {
  const [records, setRecords] = useState<DailyHostDisplay[]>([])
  const [totalDownload, setTotalDownload] = useState(0)
  const [totalUpload, setTotalUpload] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [availableDates, setAvailableDates] = useState<string[]>([])

  const dataRef = useRef<DailyTrafficStore>({ version: 2, days: {} })
  const prevMapRef = useRef<Map<string, PrevEntry>>(new Map())
  const snapshotCountRef = useRef(0)
  const saveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const flushToState = useCallback(() => {
    const today = getDateKey()
    const todayData = dataRef.current.days[today] ?? buildEmptyDayData()
    setRecords(toHostList(todayData.hosts))
    setTotalDownload(todayData.totalDownload)
    setTotalUpload(todayData.totalUpload)
    setAvailableDates(sortDateKeys(Object.keys(dataRef.current.days)).reverse())
  }, [])

  const processSnapshot = useCallback((connections: IConnectionsItem[]) => {
    const dayData = getOrCreateDayData(dataRef.current, getDateKey())
    const prevMap = prevMapRef.current
    snapshotCountRef.current++

    const currentIds = new Set<string>()

    for (const conn of connections) {
      currentIds.add(conn.id)
      const prev = prevMap.get(conn.id)
      if (prev) {
        const deltaDown = Math.max(0, conn.download - prev.download)
        const deltaUp = Math.max(0, conn.upload - prev.upload)

        if (deltaDown > 0 || deltaUp > 0) {
          const host = getHost(conn)
          let rec = dayData.hosts[host]
          if (!rec) {
            rec = { download: 0, upload: 0, lastActive: 0, connectionCount: 0 }
            dayData.hosts[host] = rec
          }
          rec.download += deltaDown
          rec.upload += deltaUp
          rec.connectionCount++
          rec.lastActive = Date.now()
          dayData.totalDownload += deltaDown
          dayData.totalUpload += deltaUp
        }
      }
      prevMap.set(conn.id, { download: conn.download, upload: conn.upload })
    }

    // GC: cleanup closed connections from prevMap every 50 snapshots
    if (snapshotCountRef.current % GC_INTERVAL === 0) {
      for (const id of prevMap.keys()) {
        if (!currentIds.has(id)) {
          prevMap.delete(id)
        }
      }
    }
  }, [])

  const hydrateFromPersistence = useCallback(async () => {
    try {
      const saved = await loadDailyTraffic()
      if (saved) {
        dataRef.current = normalizeStore(JSON.parse(saved))
        return
      }
    } catch {
      // File load failed, try localStorage fallback
    }

    try {
      const ls = localStorage.getItem(LS_KEY)
      if (ls) {
        dataRef.current = normalizeStore(JSON.parse(ls))
        return
      }
    } catch {
      // localStorage fallback failed, use empty data
    }

    dataRef.current = { version: 2, days: {} }
  }, [])

  const storeToLocalStorage = (data: DailyTrafficStore) => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(data))
    } catch {
      /* quota exceeded, ignore */
    }
  }

  const persist = useCallback(async () => {
    try {
      await saveDailyTraffic(JSON.stringify(dataRef.current))
    } catch (e) {
      console.error('[daily-traffic] save to file failed:', e)
    }
    // Dual-write to localStorage as fallback (beforeunload is unreliable in Tauri WebView)
    storeToLocalStorage(dataRef.current)
  }, [])

  // Use useMihomoWsSubscription for WS lifecycle management (auto-reconnect + mount protection)
  const { refresh: refreshSubscription } = useMihomoWsSubscription({
    storageKey: 'daily_traffic_ws',
    buildSubscriptKey: (date) => `dailyTraffic-${date}`,
    fallbackData: initWsData,
    connect: () => MihomoWebSocket.connect_connections(),
    setupHandlers: () => ({
      handleMessage: (data) => {
        if (data.startsWith('Websocket error')) return
        try {
          const parsed = JSON.parse(data) as IConnections
          if (parsed.connections) {
            processSnapshot(parsed.connections)
          }
        } catch {
          /* skip malformed message */
        }
      },
    }),
  })

  useEffect(() => {
    const start = async () => {
      await hydrateFromPersistence()
      flushToState()
      setIsLoading(false)
    }

    start()

    // Synchronous backup on close
    const handleBeforeUnload = () => {
      storeToLocalStorage(dataRef.current)
    }
    window.addEventListener('beforeunload', handleBeforeUnload)

    saveTimerRef.current = setInterval(() => {
      persist()
      flushToState()
    }, SAVE_INTERVAL_MS)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      if (saveTimerRef.current) {
        clearInterval(saveTimerRef.current)
      }
      // Best-effort async save; beforeunload's localStorage is the reliable one
      persist()
    }
  }, [flushToState, hydrateFromPersistence, persist])

  const refresh = useCallback(async () => {
    flushToState()
    refreshSubscription()
  }, [flushToState, refreshSubscription])

  const getStatsBySelection = useCallback(
    (selection: DailyTrafficSelection) => {
      return buildStats(dataRef.current, selection)
    },
    [],
  )

  const clearBySelection = useCallback(
    (selection: DailyTrafficSelection) => {
      const matchedDates = getSelectionDates(dataRef.current, selection)
      for (const date of matchedDates) {
        delete dataRef.current.days[date]
      }
      flushToState()
      persist()
    },
    [flushToState, persist],
  )

  const clear = useCallback(() => {
    clearBySelection({ scope: 'day', date: getDateKey() })
  }, [clearBySelection])

  const value = useMemo(
    () => ({
      records,
      totalDownload,
      totalUpload,
      isLoading,
      availableDates,
      getStatsBySelection,
      clearBySelection,
      refresh,
      clear,
    }),
    [
      records,
      totalDownload,
      totalUpload,
      isLoading,
      availableDates,
      getStatsBySelection,
      clearBySelection,
      refresh,
      clear,
    ],
  )

  return <DailyTrafficContext value={value}>{children}</DailyTrafficContext>
}
