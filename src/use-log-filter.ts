import { useEffect, useState } from 'react'
import * as api from './api'
import { buildTimeBounds, type HistoryFilter } from './sidebar-filters'
import type { CommitEntry, LogFilterSummary } from './types'
import { useUiSettings } from './use-ui-settings'

interface UseLogFilterOptions {
  project: string
  active: boolean
  log: CommitEntry[]
  onRefreshLog?: () => void
}

export function useLogFilter({ project, active, log, onRefreshLog }: UseLogFilterOptions) {
  const { settings } = useUiSettings()
  const { statsScanLimit, topCount } = settings.gitmoji
  const { topAuthorCount, pageSize } = settings.historyFilter
  const [selectedAuthors, setSelectedAuthors] = useState<string[]>([])
  const [selectedGitmojis, setSelectedGitmojis] = useState<string[]>([])
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter | null>(null)
  const [logFilters, setLogFilters] = useState<LogFilterSummary | null>(null)
  const [logFiltersLoading, setLogFiltersLoading] = useState(false)
  const [filteredLog, setFilteredLog] = useState<CommitEntry[] | null>(null)
  const [filteredLogLoading, setFilteredLogLoading] = useState(false)

  // 切换项目时重置全部筛选条件与缓存结果
  useEffect(() => {
    setSelectedAuthors([])
    setSelectedGitmojis([])
    setHistoryFilter(null)
    setLogFilters(null)
    setFilteredLog(null)
  }, [project])

  // 拉取作者、季度与 Gitmoji 频率汇总；界面设置中的扫描/展示数量变动时也会重新统计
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
  }, [active, project, log, statsScanLimit, topCount, topAuthorCount])

  const hasActiveFilter = historyFilter !== null || selectedAuthors.length > 0 || selectedGitmojis.length > 0

  // 任意筛选条件激活时按最新配置（如 pageSize）重新查询提交列表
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
        size: pageSize,
        since: bounds.since,
        until: bounds.until,
        authors: selectedAuthors,
        topAuthors: logFilters?.topAuthors,
        gitmojis: selectedGitmojis,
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
  }, [active, project, hasActiveFilter, historyFilter, selectedAuthors, selectedGitmojis, logFilters, pageSize])

  // 保存作者合并别名并同步映射当前已选中的作者列表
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
    selectedGitmojis,
    setSelectedGitmojis,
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
