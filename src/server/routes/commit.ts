import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { getCommitFileDiff, getCommitSummary, getFileContextLines } from '../lib/commit-diff.js'
import { HttpError } from '../lib/errors.js'
import { runGit } from '../lib/git.js'
import { clearSingleUseGitEnv } from '../lib/git-env.js'
import { ok } from '../lib/http.js'
import { resolveSafe } from '../lib/paths.js'
import { assertRef } from '../lib/refs.js'
import { readCommitFileStats } from '../lib/repo-meta.js'
import { resolveAuthorAlias, resolveProject, updateProjectAuthorAliases } from '../lib/settings.js'

const COMMIT_TIMEOUT = 120_000
const MAX_SHOW_BYTES = 1024 * 1024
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

function parseStringArrayQuery(raw?: string): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === 'string')
  } catch {
    return []
  }
  return []
}

function buildAuthorFilterSummary(statsMap: Map<string, AuthorStat>) {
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

  if (sorted.length <= 10) {
    return {
      authors: allAuthors,
      allAuthors,
      topAuthors: sorted.map(([author]) => author),
      duplicateGroups,
    }
  }

  const topNine = sorted.slice(0, 9)
  const rest = sorted.slice(9)
  const restCount = rest.reduce((sum, [, stat]) => sum + stat.count, 0)
  return {
    authors: [
      ...allAuthors.slice(0, 9),
      {
        key: OTHER_AUTHORS_KEY,
        label: '其他人',
        count: restCount,
        title: `其他 ${rest.length} 位作者（${restCount} 次提交）`,
      },
    ],
    allAuthors,
    topAuthors: topNine.map(([author]) => author),
    duplicateGroups,
  }
}

export function registerCommitRoutes(server: FastifyInstance) {
  server.post<{ Body: { project?: string; message: string; date?: string; gpg?: boolean; signOff?: boolean; allowEmpty?: boolean } }>(
    '/api/commit',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            message: { type: 'string', minLength: 1 },
            date: { type: 'string' },
            gpg: { type: 'boolean' },
            signOff: { type: 'boolean' },
            allowEmpty: { type: 'boolean' },
          },
          required: ['message'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const { message, date, gpg, signOff, allowEmpty } = request.body
      if (!message.trim()) throw new HttpError(400, 'Commit message is required')

      const args = ['-c', `commit.gpgsign=${gpg ? 'true' : 'false'}`, 'commit', '-F', '-']
      if (signOff) args.push('-s')
      if (allowEmpty) args.push('--allow-empty')

      const env = date ? { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : process.env

      const result = await runGit(args, { cwd: base, input: message, env, timeout: COMMIT_TIMEOUT })
      clearSingleUseGitEnv()
      return ok({ stdout: result.stdout })
    },
  )

  server.get<{ Querystring: { project?: string; ref?: string } }>('/api/log/filters', async (request) => {
    const projectSetting = resolveProject(request.query.project)
    const base = projectSetting.projectPath
    const authorAliases = projectSetting.authorAliases ?? {}
    const args = ['log', '--no-color', `--pretty=format:${LOG_FILTER_FORMAT}`]
    if (request.query.ref) args.push(assertRef(request.query.ref))

    const result = await runGit(args, {
      cwd: base,
      allowFailure: true,
    })
    if (result.exitCode !== 0) {
      return ok({
        total: 0,
        allToday: true,
        authors: [],
        allAuthors: [],
        topAuthors: [],
        years: [],
        quarterCounts: {},
        authorAliases,
        duplicateGroups: [],
      })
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

    const { authors, allAuthors, topAuthors, duplicateGroups } = buildAuthorFilterSummary(authorStats)
    return ok({
      total,
      allToday,
      authors,
      allAuthors,
      topAuthors,
      years,
      quarterCounts,
      authorAliases,
      duplicateGroups,
    })
  })

  server.put<{ Body: { project?: string; aliases: Record<string, string> } }>(
    '/api/log/author-aliases',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            aliases: {
              type: 'object',
              additionalProperties: { type: 'string' },
            },
          },
          required: ['aliases'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const saved = updateProjectAuthorAliases(request.body.project, request.body.aliases)
      return ok({ authorAliases: saved })
    },
  )

  server.get<{
    Querystring: {
      project?: string
      size?: string
      skip?: string
      ref?: string
      since?: string
      until?: string
      authors?: string
      topAuthors?: string
    }
  }>('/api/log', async (request) => {
    const projectSetting = resolveProject(request.query.project)
    const base = projectSetting.projectPath
    const authorAliases = projectSetting.authorAliases ?? {}
    const size = Math.min(Math.max(Number(request.query.size) || 30, 1), 200)
    const skip = Math.max(Number(request.query.skip) || 0, 0)
    const selectedAuthors = parseStringArrayQuery(request.query.authors)
    const topAuthors = new Set(parseStringArrayQuery(request.query.topAuthors))

    const args = ['log', '--no-color', `--pretty=format:${LOG_FORMAT}`]
    if (request.query.since) args.push(`--since=${request.query.since}`)
    if (request.query.until) args.push(`--until=${request.query.until}`)
    if (selectedAuthors.length === 0) {
      args.push('-n', String(size), `--skip=${skip}`)
    }
    if (request.query.ref) args.push(assertRef(request.query.ref))

    const result = await runGit(args, {
      cwd: base,
      allowFailure: true,
    })
    if (result.exitCode !== 0) return ok([])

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
        const author = entry.author
        if (selectedAuthors.includes(author)) return true
        return includeOther && !topAuthors.has(author)
      })
      entries = entries.slice(skip, skip + size)
    }

    return ok(entries)
  })

  server.get<{ Querystring: { project?: string; max?: string } }>('/api/graph', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const max = Math.min(Math.max(Number(request.query.max) || 100, 1), 500)
    const result = await runGit(['log', '--graph', '--oneline', '--decorate', '--all', '--no-color', '-n', String(max)], {
      cwd: base,
      allowFailure: true,
    })
    return ok({ graph: result.exitCode === 0 ? result.stdout : '' })
  })

  server.get<{ Querystring: { project?: string; ref: string; path?: string } }>('/api/show', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const ref = assertRef(request.query.ref)
    let spec = ref
    let relative: string | null = null
    if (request.query.path) {
      const absolute = resolveSafe(base, request.query.path)
      relative = path.relative(base, absolute).split(path.sep).join('/')
      spec = `${ref}:${relative}`
    }
    const result = await runGit(['show', '--no-color', spec], { cwd: base })
    if (Buffer.byteLength(result.stdout, 'utf8') > MAX_SHOW_BYTES) {
      throw new HttpError(413, `Output is larger than ${MAX_SHOW_BYTES} bytes`)
    }
    return ok({ ref, path: relative, content: result.stdout })
  })

  server.get<{ Querystring: { project?: string; ref: string } }>('/api/commit/summary', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const ref = assertRef(request.query.ref)
    return ok(await getCommitSummary(base, ref))
  })

  server.get<{ Querystring: { project?: string; ref: string; path: string; origPath?: string } }>('/api/commit/file-diff', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const ref = assertRef(request.query.ref)
    if (!request.query.path) throw new HttpError(400, 'path is required')
    const rel = path.relative(base, resolveSafe(base, request.query.path)).split(path.sep).join('/')
    if (request.query.origPath) {
      const origRel = path.relative(base, resolveSafe(base, request.query.origPath)).split(path.sep).join('/')
      return ok(await getCommitFileDiff(base, ref, rel, origRel))
    }
    return ok(await getCommitFileDiff(base, ref, rel))
  })

  server.get<{ Querystring: { project?: string; ref: string; path: string; start?: string; end?: string; maxChars?: string } }>(
    '/api/commit/file-lines',
    async (request) => {
      const base = resolveProject(request.query.project).projectPath
      const ref = assertRef(request.query.ref)
      if (!request.query.path) throw new HttpError(400, 'path is required')
      const rel = path.relative(base, resolveSafe(base, request.query.path)).split(path.sep).join('/')
      const startRaw = request.query.start ? Math.trunc(Number(request.query.start)) : 1
      const start = Math.max(startRaw || 1, 1)
      const defaultEnd = start + 9
      const endRaw = request.query.end ? Math.trunc(Number(request.query.end)) : defaultEnd
      const end = Math.max(endRaw || defaultEnd, start)
      const charsRaw = request.query.maxChars ? Math.trunc(Number(request.query.maxChars)) : 500
      const maxChars = Math.min(Math.max(charsRaw || 500, 100), 100_005)
      return ok(await getFileContextLines(base, ref, rel, start, end, maxChars))
    },
  )

  server.get<{ Querystring: { project?: string; ref: string; path: string } }>('/api/commit/file-stats', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const ref = assertRef(request.query.ref)
    if (!request.query.path) throw new HttpError(400, 'path is required')
    const rel = path.relative(base, resolveSafe(base, request.query.path)).split(path.sep).join('/')
    return ok(await readCommitFileStats(base, ref, rel))
  })

  server.post<{ Body: { project?: string; mode: 'soft' | 'mixed' | 'hard'; ref: string } }>(
    '/api/reset',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            mode: { type: 'string', enum: ['soft', 'mixed', 'hard'] },
            ref: { type: 'string', minLength: 1 },
          },
          required: ['mode', 'ref'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const ref = assertRef(request.body.ref)
      const result = await runGit(['reset', `--${request.body.mode}`, ref], { cwd: base })
      return ok({ mode: request.body.mode, ref, stdout: result.stdout })
    },
  )
}
