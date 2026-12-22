import { runGit } from './git.js'
import { getGitmojiFrequencyStats, subjectMatchesGitmojis } from './gitmoji-stats.js'
import { assertRef } from './refs.js'
import { resolveAuthorAlias } from './settings.js'

const LOG_FORMAT = '%H%x00%h%x00%an%x00%aI%x00%s%x00%D%x1e'
const LOG_FILTER_FORMAT = '%an%x00%ae%x00%aI%x1e'
const OTHER_AUTHORS_KEY = '__other__'

interface AuthorStat {
  count: number
  emails: Set<string>
  ownEmails: Set<string>
  latestTs: number
  latestDate: string
  mergedFrom: Set<string>
  mergedDetails: Map<string, Set<string>>
}

function buildAuthorFilterSummary(statsMap: Map<string, AuthorStat>, maxVisibleAuthors = 10) {
  const safeMax = Math.min(Math.max(Math.trunc(maxVisibleAuthors) || 10, 3), 50)
  const sorted = [...statsMap.entries()].toSorted((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
  const allAuthors = sorted.map(([author, stat]) => {
    const emails = [...stat.emails].toSorted()
    const ownEmails = [...stat.ownEmails].toSorted()
    const mergedFrom = [...stat.mergedFrom].toSorted()
    const mergedDetails = [...stat.mergedDetails.entries()]
      .toSorted((a, b) => a[0].localeCompare(b[0]))
      .map(([name, detailEmails]) => ({
        name,
        emails: [...detailEmails].toSorted(),
      }))
    const item: {
      key: string
      label: string
      count: number
      title: string
      emails: string[]
      ownEmails?: string[]
      latestDate?: string
      latestTs?: number
      mergedFrom?: string[]
      mergedDetails?: { name: string; emails: string[] }[]
    } = {
      key: author,
      label: author,
      count: stat.count,
      title: `${author}（${stat.count} 次提交）`,
      emails,
    }
    if (ownEmails.length > 0) item.ownEmails = ownEmails
    if (stat.latestDate) item.latestDate = stat.latestDate
    if (stat.latestTs > 0) item.latestTs = stat.latestTs
    if (mergedFrom.length > 0) item.mergedFrom = mergedFrom
    if (mergedDetails.length > 0) item.mergedDetails = mergedDetails
    return item
  })

  const emailToAuthors = new Map<string, Set<string>>()
  for (const [author, stat] of statsMap.entries()) {
    for (const email of stat.emails) {
      let bucket = emailToAuthors.get(email)
      if (!bucket) {
        bucket = new Set()
        emailToAuthors.set(email, bucket)
      }
      bucket.add(author)
    }
  }

  const duplicateGroups = [...emailToAuthors.entries()]
    .filter(([, names]) => names.size > 1)
    .map(([email, names]) => {
      const members = [...names]
        .map((name) => {
          const stat = statsMap.get(name)!
          return {
            name,
            count: stat.count,
            latestDate: stat.latestDate,
            latestTs: stat.latestTs,
          }
        })
        .toSorted((a, b) => b.count - a.count || b.latestTs - a.latestTs || a.name.localeCompare(b.name))
      return { email, members }
    })
    .toSorted((a, b) => b.members.length - a.members.length || a.email.localeCompare(b.email))

  if (sorted.length <= safeMax) {
    return {
      authors: allAuthors,
      allAuthors,
      topAuthors: sorted.map(([author]) => author),
      duplicateGroups,
    }
  }

  const keepCount = Math.max(1, safeMax - 1)
  const topSlice = sorted.slice(0, keepCount)
  const rest = sorted.slice(keepCount)
  const restCount = rest.reduce((sum, [, stat]) => sum + stat.count, 0)
  return {
    authors: [
      ...allAuthors.slice(0, keepCount),
      {
        key: OTHER_AUTHORS_KEY,
        label: '其他人',
        count: restCount,
        title: `其他 ${rest.length} 位作者（${restCount} 次提交）`,
      },
    ],
    allAuthors,
    topAuthors: topSlice.map(([author]) => author),
    duplicateGroups,
  }
}

export interface LogFilterOptions {
  maxVisibleAuthors?: number
  gitmojiScanLimit?: number
  gitmojiTopCount?: number
}

export async function getLogFilterSummary(base: string, authorAliases: Record<string, string>, ref?: string, options: LogFilterOptions = {}) {
  const scanLimit = options.gitmojiScanLimit ?? 3000
  const topCount = options.gitmojiTopCount ?? 10
  const args = ['log', '--no-color', `--pretty=format:${LOG_FILTER_FORMAT}`]
  if (ref) args.push(assertRef(ref))

  const result = await runGit(args, {
    cwd: base,
    allowFailure: true,
  })
  if (result.exitCode !== 0) {
    return {
      total: 0,
      allToday: true,
      authors: [],
      allAuthors: [],
      topAuthors: [],
      years: [],
      quarterCounts: {},
      authorAliases,
      duplicateGroups: [],
      gitmojis: { scanned: 0, limit: scanLimit, top: [], items: [] },
    }
  }

  const authorStats = new Map<string, AuthorStat>()
  const quarterCounts: Record<string, number> = {}
  const todayStr = new Date().toDateString()
  let allToday = true
  let total = 0
  let minYear = Number.POSITIVE_INFINITY
  let maxYear = Number.NEGATIVE_INFINITY

  for (const record of result.stdout.split('\u001E')) {
    if (record.trim() === '') continue
    total += 1
    const [rawAuthor = '', rawEmail = '', rawDate = ''] = record.split('\0')
    const originalAuthor = rawAuthor.trim() || '未知作者'
    const canonicalAuthor = resolveAuthorAlias(originalAuthor, authorAliases)
    const email = rawEmail.trim().toLowerCase()
    const dateStr = rawDate.trim()
    const ts = Date.parse(dateStr)

    let stat = authorStats.get(canonicalAuthor)
    if (!stat) {
      stat = { count: 0, emails: new Set(), ownEmails: new Set(), latestTs: 0, latestDate: '', mergedFrom: new Set(), mergedDetails: new Map() }
      authorStats.set(canonicalAuthor, stat)
    }
    stat.count += 1
    if (email) stat.emails.add(email)
    if (originalAuthor === canonicalAuthor) {
      if (email) stat.ownEmails.add(email)
    } else {
      stat.mergedFrom.add(originalAuthor)
      let detailEmails = stat.mergedDetails.get(originalAuthor)
      if (!detailEmails) {
        detailEmails = new Set()
        stat.mergedDetails.set(originalAuthor, detailEmails)
      }
      if (email) detailEmails.add(email)
    }
    if (!Number.isNaN(ts) && ts >= stat.latestTs) {
      stat.latestTs = ts
      stat.latestDate = dateStr
    }

    if (Number.isNaN(ts)) continue
    const d = new Date(ts)
    if (d.toDateString() !== todayStr) allToday = false
    const year = d.getFullYear()
    const quarter = Math.floor(d.getMonth() / 3) + 1
    if (year < minYear) minYear = year
    if (year > maxYear) maxYear = year
    const key = `${year}-Q${quarter}`
    quarterCounts[key] = (quarterCounts[key] ?? 0) + 1
  }

  const years: number[] = []
  if (Number.isFinite(minYear) && Number.isFinite(maxYear)) {
    for (let y = minYear; y <= maxYear; y++) years.push(y)
  }

  const { authors, allAuthors, topAuthors, duplicateGroups } = buildAuthorFilterSummary(authorStats, options.maxVisibleAuthors)
  const gitmojis = await getGitmojiFrequencyStats(base, ref, scanLimit, topCount)
  return {
    total,
    allToday,
    authors,
    allAuthors,
    topAuthors,
    years,
    quarterCounts,
    authorAliases,
    duplicateGroups,
    gitmojis,
  }
}

export interface LogQueryOptions {
  size: number
  skip: number
  ref?: string
  since?: string
  until?: string
  selectedAuthors: string[]
  topAuthors: Set<string>
  selectedGitmojis: Set<string>
}

export async function queryLogEntries(base: string, authorAliases: Record<string, string>, options: LogQueryOptions) {
  const { size, skip, ref, since, until, selectedAuthors, topAuthors, selectedGitmojis } = options
  const hasPostFilter = selectedAuthors.length > 0 || selectedGitmojis.size > 0
  const args = ['log', '--no-color', `--pretty=format:${LOG_FORMAT}`]
  if (since) args.push(`--since=${since}`)
  if (until) args.push(`--until=${until}`)
  if (!hasPostFilter) {
    args.push('-n', String(size), `--skip=${skip}`)
  }
  if (ref) args.push(assertRef(ref))

  const result = await runGit(args, {
    cwd: base,
    allowFailure: true,
  })
  if (result.exitCode !== 0) return []

  let entries = result.stdout
    .split('\u001E')
    .filter((record) => record.trim() !== '')
    .map((record) => {
      const [rawHash, short, author, date, subject, refs] = record.split('\0')
      const rawName = author.trim() || '未知作者'
      const canonicalAuthor = resolveAuthorAlias(rawName, authorAliases)
      return { hash: rawHash.trim(), short: short.trim(), author: canonicalAuthor, date, subject, refs: refs ?? '' }
    })

  if (selectedAuthors.length > 0) {
    const includeOther = selectedAuthors.includes(OTHER_AUTHORS_KEY)
    entries = entries.filter((entry) => {
      if (selectedAuthors.includes(entry.author)) return true
      return includeOther && !topAuthors.has(entry.author)
    })
  }

  if (selectedGitmojis.size > 0) {
    entries = entries.filter((entry) => subjectMatchesGitmojis(entry.subject, selectedGitmojis))
  }

  if (hasPostFilter) {
    entries = entries.slice(skip, skip + size)
  }

  return entries
}
