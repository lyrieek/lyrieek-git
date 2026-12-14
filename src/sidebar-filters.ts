import type { FileChange } from './types'

export type CommandTimeFilter = '3m' | '3m-30m' | '30m+'
export type HistoryFilter = { kind: 'time'; value: CommandTimeFilter } | { kind: 'quarter'; year: number; quarter: 1 | 2 | 3 | 4 }

export const OTHER_EXTENSIONS_KEY = '__other__'
const NO_EXTENSION_KEY = '__none__'

export interface ExtensionFilterOption {
  key: string
  label: string
  count: number
}

export function getFileExtensionKey(path: string): string {
  const normalized = path.replaceAll('\\', '/')
  const base = normalized.slice(normalized.lastIndexOf('/') + 1)
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return NO_EXTENSION_KEY
  return base.slice(dot).toLowerCase()
}

export function buildExtensionFilter(changes: FileChange[]): {
  options: ExtensionFilterOption[]
  topKeys: Set<string>
} {
  const counts = new Map<string, number>()
  for (const change of changes) {
    const ext = getFileExtensionKey(change.path)
    counts.set(ext, (counts.get(ext) ?? 0) + 1)
  }

  const sorted = [...counts.entries()].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))

  if (sorted.length <= 10) {
    return {
      options: sorted.map(([key, count]) => ({
        key,
        label: key === NO_EXTENSION_KEY ? '无扩展名' : key,
        count,
      })),
      topKeys: new Set(sorted.map(([key]) => key)),
    }
  }

  const topNine = sorted.slice(0, 9)
  const rest = sorted.slice(9)
  const restCount = rest.reduce((sum, [, count]) => sum + count, 0)
  return {
    options: [
      ...topNine.map(([key, count]) => ({
        key,
        label: key === NO_EXTENSION_KEY ? '无扩展名' : key,
        count,
      })),
      {
        key: OTHER_EXTENSIONS_KEY,
        label: '其他扩展名',
        count: restCount,
      },
    ],
    topKeys: new Set(topNine.map(([key]) => key)),
  }
}

export function buildTimeBounds(filter: HistoryFilter | null): { since?: string; until?: string } {
  if (!filter) return {}
  if (filter.kind === 'time') {
    const now = Date.now()
    if (filter.value === '3m') return { since: new Date(now - 3 * 60_000).toISOString() }
    if (filter.value === '3m-30m') {
      return {
        since: new Date(now - 30 * 60_000).toISOString(),
        until: new Date(now - 3 * 60_000).toISOString(),
      }
    }
    return { until: new Date(now - 30 * 60_000).toISOString() }
  }
  const startMonth = (filter.quarter - 1) * 3
  return {
    since: new Date(filter.year, startMonth, 1, 0, 0, 0, 0).toISOString(),
    until: new Date(filter.year, startMonth + 3, 0, 23, 59, 59, 999).toISOString(),
  }
}
