import { useEffect, useState } from 'react'
import * as api from './api'
import { buildTimeBounds, type HistoryFilter } from './sidebar-filters'
import type { CommitEntry, LogFilterSummary } from './types'

interface UseLogFilterOptions {
  project: string
  active: boolean
  log: CommitEntry[]
  onRefreshLog?: () => void
}

export function useLogFilter({ project, active, log, onRefreshLog }: UseLogFilterOptions) {
  const [selectedAuthors, setSelectedAuthors] = useState<string[]>([])
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter | null>(null)
  const [logFilters, setLogFilters] = useState<LogFilterSummary | null>(null)
  const [logFiltersLoading, setLogFiltersLoading] = useState(false)
  const [filteredLog, setFilteredLog] = useState<CommitEntry[] | null>(null)
  const [filteredLogLoading, setFilteredLogLoading] = useState(false)

  useEffect(() => {
    setSelectedAuthors([])
    setHistoryFilter(null)
    setLogFilters(null)
    setFilteredLog(null)
  }, [project])

  useEffect(() => {
    if (!active || !project) return
    let cancelled = false
    setLogFiltersLoading(true)
    api
      .fetchLogFilters(project)
      .then((summary) => {
        if (cancelled) return
        setLogFilters(summary)
        const validAuthors = new Set([...summary.authors, ...(summary.allAuthors ?? [])].map((item) => item.key))
        setSelectedAuthors((prev) => {
          const next = prev.filter((author) => validAuthors.has(author))
          return next.length === prev.length ? prev : next
        })
      })
      .catch(() => {
        if (!cancelled) setLogFilters(null)
      })
      .finally(() => {
        if (!cancelled) setLogFiltersLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [active, project, log])

  const hasActiveFilter = historyFilter !== null || selectedAuthors.length > 0

  useEffect(() => {
    if (!active || !project || !hasActiveFilter) {
      setFilteredLog(null)
      setFilteredLogLoading(false)
      return
    }
    let cancelled = false
    setFilteredLogLoading(true)
    const bounds = buildTimeBounds(historyFilter)
    api
      .fetchLog(project, {
        size: 200,
        since: bounds.since,
        until: bounds.until,
        authors: selectedAuthors,
        topAuthors: logFilters?.topAuthors,
      })
      .then((entries) => {
        if (!cancelled) setFilteredLog(entries)
      })
      .catch(() => {
        if (!cancelled) setFilteredLog([])
      })
      .finally(() => {
        if (!cancelled) setFilteredLogLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [active, project, hasActiveFilter, historyFilter, selectedAuthors, logFilters])

  async function saveAuthorAliases(nextAliases: Record<string, string>) {
    if (!project) return
    await api.saveAuthorAliases(project, nextAliases)
    const summary = await api.fetchLogFilters(project)
    setLogFilters(summary)
    const validAuthors = new Set([...summary.authors, ...(summary.allAuthors ?? [])].map((item) => item.key))
    setSelectedAuthors((prev) => {
      const mapped = new Set<string>()
      for (const author of prev) {
        const target = nextAliases[author] ?? author
        if (validAuthors.has(target)) mapped.add(target)
      }
      return [...mapped]
    })
    onRefreshLog?.()
  }

  return {
    selectedAuthors,
    setSelectedAuthors,
    historyFilter,
    setHistoryFilter,
    logFilters,
    logFiltersLoading,
    filteredLog,
    filteredLogLoading,
    hasActiveFilter,
    saveAuthorAliases,
  }
}
