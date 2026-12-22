import type { GitmojiFrequencyStats } from '../../types'
import { FREQUENT_GITMOJI_CODES, GITMOJI_BY_CODE, GITMOJI_LIST, type GitmojiEntry } from './gitmoji'

export interface GitmojiGridOrdering {
  countMap: Map<string, number>
  topCodes: string[]
  topSet: Set<string>
  frequentEntries: GitmojiEntry[]
  hasRepoStats: boolean
}

export function buildGitmojiOrdering(stats: GitmojiFrequencyStats | null | undefined): GitmojiGridOrdering {
  const countMap = new Map<string, number>()
  const topCodes: string[] = []
  const topSet = new Set<string>()

  if (stats) {
    for (const item of stats.items) {
      countMap.set(item.code, item.count)
    }
    for (const item of stats.top) {
      if (GITMOJI_BY_CODE.has(item.code) && !topSet.has(item.code)) {
        topCodes.push(item.code)
        topSet.add(item.code)
      }
    }
  }

  const hasRepoStats = topCodes.length > 0
  const frequentCodes: string[] = [...topCodes]
  const frequentSet = new Set(frequentCodes)
  for (const code of FREQUENT_GITMOJI_CODES) {
    if (!frequentSet.has(code) && GITMOJI_BY_CODE.has(code)) {
      frequentCodes.push(code)
      frequentSet.add(code)
    }
  }

  const frequentEntries = frequentCodes.map((code) => GITMOJI_BY_CODE.get(code)).filter((entry): entry is GitmojiEntry => Boolean(entry))

  return { countMap, topCodes, topSet, frequentEntries, hasRepoStats }
}

export function sortEntriesByTopFirst(entries: readonly GitmojiEntry[], ordering: GitmojiGridOrdering): GitmojiEntry[] {
  if (!ordering.hasRepoStats) return [...entries]
  const rankMap = new Map<string, number>()
  ordering.topCodes.forEach((code, idx) => rankMap.set(code, idx))

  const topItems: GitmojiEntry[] = []
  const restItems: GitmojiEntry[] = []
  for (const entry of entries) {
    if (rankMap.has(entry.code)) topItems.push(entry)
    else restItems.push(entry)
  }
  topItems.sort((a, b) => (rankMap.get(a.code) ?? 0) - (rankMap.get(b.code) ?? 0))
  return [...topItems, ...restItems]
}

export function buildFilterCardGitmojis(stats: GitmojiFrequencyStats | null | undefined, selectedCodes: string[]): GitmojiEntry[] {
  const ordering = buildGitmojiOrdering(stats)
  const seen = new Set<string>()
  const result: GitmojiEntry[] = []

  const pushCode = (code: string) => {
    const entry = GITMOJI_BY_CODE.get(code)
    if (entry && !seen.has(entry.code)) {
      seen.add(entry.code)
      result.push(entry)
    }
  }

  for (const code of ordering.topCodes) pushCode(code)
  if (stats) {
    for (const item of stats.items) pushCode(item.code)
  }
  for (const code of selectedCodes) pushCode(code)
  for (const code of FREQUENT_GITMOJI_CODES) pushCode(code)
  if (result.length === 0) {
    for (const entry of GITMOJI_LIST.slice(0, 18)) pushCode(entry.code)
  }
  return result
}
