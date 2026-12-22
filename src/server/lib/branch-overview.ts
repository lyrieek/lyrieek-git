import { HttpError } from './errors.js'
import { runGit } from './git.js'
import { assertRef } from './refs.js'
import { readGitDirBytes } from './repo-size.js'

const COMMIT_FORMAT = '%H%x00%h%x00%an%x00%aI%x00%s'
const OVERLAP_COMMIT_LIMIT = 100
const OVERLAP_FILE_LIMIT = 100
const DISK_ESTIMATE_TIMEOUT = 5000
const DISK_ESTIMATE_MAX_OBJECTS = 2000
const LS_REMOTE_TIMEOUT = 15_000
export const REMOTE_CHECK_MAX_REFS = 5
export const REMOTE_CHECK_LIMIT_1M = { windowMs: 60_000, max: 5 }
export const REMOTE_CHECK_LIMIT_3M = { windowMs: 3 * 60_000, max: 10 }

const remoteCheckHistory = new Map<string, number[]>()

function checkRemoteRateLimit(cwd: string, now: number): { retryAfterSec: number; message: string } | null {
  const history = (remoteCheckHistory.get(cwd) ?? []).filter((ts) => now - ts < REMOTE_CHECK_LIMIT_3M.windowMs)
  remoteCheckHistory.set(cwd, history)

  const recent1m = history.filter((ts) => now - ts < REMOTE_CHECK_LIMIT_1M.windowMs)
  if (recent1m.length >= REMOTE_CHECK_LIMIT_1M.max) {
    const oldest = recent1m[0]
    const retryAfterSec = Math.max(1, Math.ceil((REMOTE_CHECK_LIMIT_1M.windowMs - (now - oldest)) / 1000))
    return { retryAfterSec, message: `检测过于频繁（1 分钟内最多 ${REMOTE_CHECK_LIMIT_1M.max} 次），请在 ${retryAfterSec} 秒后再试` }
  }
  if (history.length >= REMOTE_CHECK_LIMIT_3M.max) {
    const oldest = history[0]
    const retryAfterSec = Math.max(1, Math.ceil((REMOTE_CHECK_LIMIT_3M.windowMs - (now - oldest)) / 1000))
    return { retryAfterSec, message: `检测过于频繁（3 分钟内最多 ${REMOTE_CHECK_LIMIT_3M.max} 次），请在 ${retryAfterSec} 秒后再试` }
  }
  return null
}

function recordRemoteCheck(cwd: string, now: number) {
  const history = (remoteCheckHistory.get(cwd) ?? []).filter((ts) => now - ts < REMOTE_CHECK_LIMIT_3M.windowMs)
  history.push(now)
  remoteCheckHistory.set(cwd, history)
}

export interface BranchCommitRef {
  hash: string
  short: string
  author: string
  date: string
  subject: string
}

export interface BranchAuthorStat {
  name: string
  count: number
}

export interface BranchOverviewItem {
  name: string
  current: boolean
  isDefault: boolean
  upstream: string | null
  upstreamGone: boolean
  ahead: number
  behind: number
  isMerged: boolean
  description: string
  commitCount: number
  estimatedBytes: number | null
  estimatedShared: boolean
  firstCommit: BranchCommitRef
  lastCommit: BranchCommitRef
  authors: BranchAuthorStat[]
  startTs: number
  endTs: number
  spanMs: number
}

export interface BranchOverlapPair {
  branchA: string
  branchB: string
  overlapStart: string
  overlapEnd: string
  durationMs: number
  isDefaultPair: boolean
}

export interface RemoteBranchDetail {
  ref: string
  remote: string
  branch: string
  hash: string
  short: string
  author: string
  date: string
  subject: string
  ts: number
}

export interface BranchOverviewResult {
  defaultBranch: string | null
  current: string | null
  remotes: string[]
  remoteDetails: RemoteBranchDetail[]
  gitBytes: number
  timelineMin: number
  timelineMax: number
  branches: BranchOverviewItem[]
  overlaps: BranchOverlapPair[]
}

export interface OverlapCommitItem extends BranchCommitRef {
  side: 'A' | 'B' | 'both'
  filesChanged: number
  insertions: number
  deletions: number
}

export interface OverlapFileItem {
  path: string
  insertions: number
  deletions: number
  commits: number
  sides: ('A' | 'B')[]
}

export interface BranchOverlapDetail {
  branchA: string
  branchB: string
  since: string
  until: string
  durationMs: number
  totalCommits: number
  branchACommits: number
  branchBCommits: number
  bothCommits: number
  totalFiles: number
  totalInsertions: number
  totalDeletions: number
  branchAStats: { commits: number; insertions: number; deletions: number }
  branchBStats: { commits: number; insertions: number; deletions: number }
  commits: OverlapCommitItem[]
  files: OverlapFileItem[]
}

function parseUpstreamTrack(track: string): { upstreamGone: boolean; ahead: number; behind: number } {
  if (!track) return { upstreamGone: false, ahead: 0, behind: 0 }
  const upstreamGone = track.includes('gone')
  const aheadMatch = /ahead (?<count>\d+)/u.exec(track)
  const behindMatch = /behind (?<count>\d+)/u.exec(track)
  return {
    upstreamGone,
    ahead: aheadMatch?.groups?.count ? Number(aheadMatch.groups.count) : 0,
    behind: behindMatch?.groups?.count ? Number(behindMatch.groups.count) : 0,
  }
}

function parseCommitLine(line: string): BranchCommitRef | null {
  const trimmed = line.trim()
  if (!trimmed) return null
  const [hash, short, author, date, ...subjectParts] = trimmed.split('\0')
  if (!hash) return null
  return {
    hash,
    short: short ?? hash.slice(0, 7),
    author: author ?? '',
    date: date ?? '',
    subject: subjectParts.join('\0'),
  }
}

function parseShortlog(stdout: string): BranchAuthorStat[] {
  const list: BranchAuthorStat[] = []
  for (const line of stdout.split('\n')) {
    const match = /^\s*(?<count>\d+)\t(?<name>.+)$/u.exec(line)
    if (match?.groups?.name) {
      list.push({ name: match.groups.name.trim(), count: Number(match.groups.count) })
    }
  }
  return list
}

async function detectDefaultBranch(cwd: string, localNames: string[], current: string | null): Promise<string | null> {
  const sym = await runGit(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], { cwd, allowFailure: true })
  if (sym.exitCode === 0) {
    const raw = sym.stdout.trim()
    const stripped = raw.startsWith('origin/') ? raw.slice('origin/'.length) : raw
    if (localNames.includes(stripped)) return stripped
  }
  if (localNames.includes('main')) return 'main'
  if (localNames.includes('master')) return 'master'
  return current ?? localNames[0] ?? null
}

async function fetchBranchLifecycle(
  cwd: string,
  name: string,
  defaultBranch: string | null,
  lastCommit: BranchCommitRef,
): Promise<{ firstCommit: BranchCommitRef; commitCount: number; authors: BranchAuthorStat[] }> {
  if (name === defaultBranch || !defaultBranch) {
    const [rootsRes, countRes, shortlogRes] = await Promise.all([
      runGit(['rev-list', '--max-parents=0', name], { cwd, allowFailure: true }),
      runGit(['rev-list', '--count', name], { cwd, allowFailure: true }),
      runGit(['shortlog', '-sn', name], { cwd, allowFailure: true }),
    ])
    const rootHash = rootsRes.stdout
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean)
    let firstCommit = lastCommit
    if (rootHash) {
      const showRes = await runGit(['show', '-s', `--format=${COMMIT_FORMAT}`, rootHash], { cwd, allowFailure: true })
      const parsed = parseCommitLine(showRes.stdout)
      if (parsed) firstCommit = parsed
    }
    const commitCount = Number(countRes.stdout.trim()) || 1
    const authors = parseShortlog(shortlogRes.stdout)
    return { firstCommit, commitCount, authors }
  }

  const range = `${defaultBranch}..${name}`
  const [revRes, shortlogRes] = await Promise.all([
    runGit(['rev-list', '--reverse', range], { cwd, allowFailure: true }),
    runGit(['shortlog', '-sn', range], { cwd, allowFailure: true }),
  ])
  const hashes =
    revRes.exitCode === 0
      ? revRes.stdout
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
      : []
  if (hashes.length === 0) {
    return {
      firstCommit: lastCommit,
      commitCount: 0,
      authors: lastCommit.author ? [{ name: lastCommit.author, count: 1 }] : [],
    }
  }
  const showRes = await runGit(['show', '-s', `--format=${COMMIT_FORMAT}`, hashes[0]], { cwd, allowFailure: true })
  const firstCommit = parseCommitLine(showRes.stdout) ?? lastCommit
  const authors = parseShortlog(shortlogRes.stdout)
  return { firstCommit, commitCount: hashes.length, authors }
}

function parseBranchDescriptions(stdout: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const entry of stdout.split('\0')) {
    if (!entry) continue
    const nl = entry.indexOf('\n')
    if (nl === -1) continue
    const key = entry.slice(0, nl)
    const value = entry.slice(nl + 1).trim()
    const match = /^branch\.(?<name>.+)\.description$/u.exec(key)
    if (match?.groups?.name && value) {
      map.set(match.groups.name, value)
    }
  }
  return map
}

async function estimateBranchDiskBytes(
  cwd: string,
  name: string,
  defaultBranch: string | null,
  commitCount: number,
  gitDirBytes: number,
): Promise<{ estimatedBytes: number | null; estimatedShared: boolean }> {
  if (name === defaultBranch || !defaultBranch) {
    return { estimatedBytes: gitDirBytes, estimatedShared: true }
  }
  if (commitCount <= 0) {
    return { estimatedBytes: 0, estimatedShared: false }
  }
  const range = `${defaultBranch}..${name}`
  const fastRes = await runGit(['rev-list', '--objects', '--disk-usage', range], {
    cwd,
    timeout: DISK_ESTIMATE_TIMEOUT,
    allowFailure: true,
  })
  if (fastRes.exitCode === 0) {
    const raw = fastRes.stdout.trim()
    if (/^\d+$/u.test(raw)) {
      return { estimatedBytes: Number(raw), estimatedShared: false }
    }
  }
  const listRes = await runGit(['rev-list', '--objects', '--no-object-names', range], {
    cwd,
    timeout: DISK_ESTIMATE_TIMEOUT,
    allowFailure: true,
  })
  if (listRes.exitCode !== 0) {
    return { estimatedBytes: null, estimatedShared: false }
  }
  const oids = listRes.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, DISK_ESTIMATE_MAX_OBJECTS)
  if (oids.length === 0) {
    return { estimatedBytes: 0, estimatedShared: false }
  }
  const sizeRes = await runGit(['cat-file', '--batch-check=%(objectsize:disk)'], {
    cwd,
    timeout: DISK_ESTIMATE_TIMEOUT,
    input: `${oids.join('\n')}\n`,
    allowFailure: true,
  })
  if (sizeRes.exitCode !== 0) {
    return { estimatedBytes: null, estimatedShared: false }
  }
  let total = 0
  for (const line of sizeRes.stdout.split('\n')) {
    const trimmed = line.trim()
    if (/^\d+$/u.test(trimmed)) total += Number(trimmed)
  }
  return { estimatedBytes: total, estimatedShared: false }
}

function parseRemoteDetails(stdout: string): RemoteBranchDetail[] {
  const list: RemoteBranchDetail[] = []
  for (const line of stdout.split('\n')) {
    if (!line) continue
    const [ref, hash, short, date, author, ...subjectParts] = line.split('\0')
    if (!ref || ref.endsWith('/HEAD')) continue
    const slash = ref.indexOf('/')
    if (slash === -1) continue
    const parsedTs = Date.parse(date ?? '')
    list.push({
      ref,
      remote: ref.slice(0, slash),
      branch: ref.slice(slash + 1),
      hash: hash ?? '',
      short: short ?? (hash ? hash.slice(0, 7) : ''),
      author: author ?? '',
      date: date ?? '',
      subject: subjectParts.join('\0'),
      ts: Number.isNaN(parsedTs) ? 0 : parsedTs,
    })
  }
  return list.toSorted((a, b) => b.ts - a.ts)
}

export async function getBranchOverview(cwd: string, requestedBase?: string): Promise<BranchOverviewResult> {
  const format =
    '%(HEAD)%00%(refname:short)%00%(upstream:short)%00%(upstream:track)%00%(objectname)%00%(objectname:short)%00%(authorname)%00%(authordate:iso-strict)%00%(subject)'
  const remoteFormat = '%(refname:short)%00%(objectname)%00%(objectname:short)%00%(committerdate:iso-strict)%00%(authorname)%00%(subject)'
  const [localRes, mergedRes, remoteRes, descRes, gitBytes] = await Promise.all([
    runGit(['for-each-ref', 'refs/heads', `--format=${format}`], { cwd }),
    runGit(['branch', '--merged', '--format=%(refname:short)'], { cwd, allowFailure: true }),
    runGit(['for-each-ref', 'refs/remotes', `--format=${remoteFormat}`], { cwd, allowFailure: true }),
    runGit(['config', '--null', '--get-regexp', String.raw`^branch\..*\.description$`], { cwd, allowFailure: true }),
    readGitDirBytes(cwd),
  ])

  const descriptions = descRes.exitCode === 0 ? parseBranchDescriptions(descRes.stdout) : new Map<string, string>()

  const mergedSet = new Set(
    mergedRes.exitCode === 0
      ? mergedRes.stdout
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
      : [],
  )
  const remoteDetails = remoteRes.exitCode === 0 ? parseRemoteDetails(remoteRes.stdout) : []
  const remotes = remoteDetails.map((item) => item.ref)

  const rawRows: {
    name: string
    current: boolean
    upstream: string | null
    upstreamGone: boolean
    ahead: number
    behind: number
    isMerged: boolean
    lastCommit: BranchCommitRef
  }[] = []
  let current: string | null = null

  for (const line of localRes.stdout.split('\n')) {
    if (!line) continue
    const [head, name, upstream, track, hash, short, author, date, ...subjectParts] = line.split('\0')
    if (!name) continue
    const isCurrent = head === '*'
    if (isCurrent) current = name
    const { upstreamGone, ahead, behind } = parseUpstreamTrack(track ?? '')
    rawRows.push({
      name,
      current: isCurrent,
      upstream: upstream || null,
      upstreamGone,
      ahead,
      behind,
      isMerged: isCurrent ? false : mergedSet.has(name),
      lastCommit: {
        hash: hash ?? '',
        short: short ?? '',
        author: author ?? '',
        date: date ?? '',
        subject: subjectParts.join('\0'),
      },
    })
  }

  const localNames = rawRows.map((r) => r.name)
  const defaultBranch = requestedBase && localNames.includes(requestedBase) ? requestedBase : await detectDefaultBranch(cwd, localNames, current)

  const items: BranchOverviewItem[] = await Promise.all(
    rawRows.map(async (row) => {
      const life = await fetchBranchLifecycle(cwd, row.name, defaultBranch, row.lastCommit)
      const disk = await estimateBranchDiskBytes(cwd, row.name, defaultBranch, life.commitCount, gitBytes)
      const firstTs = Date.parse(life.firstCommit.date)
      const lastTs = Date.parse(row.lastCommit.date)
      const safeFirst = Number.isNaN(firstTs) ? Date.now() : firstTs
      const safeLast = Number.isNaN(lastTs) ? safeFirst : lastTs
      const startTs = Math.min(safeFirst, safeLast)
      const endTs = Math.max(safeFirst, safeLast)
      return {
        name: row.name,
        current: row.current,
        isDefault: row.name === defaultBranch,
        upstream: row.upstream,
        upstreamGone: row.upstreamGone,
        ahead: row.ahead,
        behind: row.behind,
        isMerged: row.isMerged,
        description: descriptions.get(row.name) ?? '',
        commitCount: life.commitCount,
        estimatedBytes: disk.estimatedBytes,
        estimatedShared: disk.estimatedShared,
        firstCommit: life.firstCommit,
        lastCommit: row.lastCommit,
        authors: life.authors,
        startTs,
        endTs,
        spanMs: Math.max(0, endTs - startTs),
      }
    }),
  )

  items.sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1
    return b.endTs - a.endTs
  })

  const timelineMin = items.length > 0 ? Math.min(...items.map((item) => item.startTs)) : Date.now()
  const timelineMax = items.length > 0 ? Math.max(...items.map((item) => item.endTs)) : Date.now()

  const overlaps: BranchOverlapPair[] = []
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i]
      const b = items[j]
      const overlapStartTs = Math.max(a.startTs, b.startTs)
      const overlapEndTs = Math.min(a.endTs, b.endTs)
      if (overlapStartTs <= overlapEndTs) {
        overlaps.push({
          branchA: a.name,
          branchB: b.name,
          overlapStart: new Date(overlapStartTs).toISOString(),
          overlapEnd: new Date(overlapEndTs).toISOString(),
          durationMs: overlapEndTs - overlapStartTs,
          isDefaultPair: a.isDefault || b.isDefault,
        })
      }
    }
  }
  overlaps.sort((a, b) => {
    if (a.isDefaultPair !== b.isDefaultPair) return a.isDefaultPair ? 1 : -1
    return b.durationMs - a.durationMs
  })

  return { defaultBranch, current, remotes, remoteDetails, gitBytes, timelineMin, timelineMax, branches: items, overlaps }
}

interface ParsedNumstatCommit {
  commit: BranchCommitRef
  files: { path: string; insertions: number; deletions: number }[]
  insertions: number
  deletions: number
}

function parseNumstatLog(stdout: string): ParsedNumstatCommit[] {
  const result: ParsedNumstatCommit[] = []
  let active: ParsedNumstatCommit | null = null
  for (const line of stdout.split('\n')) {
    if (line.startsWith('COMMIT\0')) {
      const parsed = parseCommitLine(line.slice('COMMIT\0'.length))
      if (parsed) {
        active = { commit: parsed, files: [], insertions: 0, deletions: 0 }
        result.push(active)
      }
      continue
    }
    if (!active || !line.trim()) continue
    const parts = line.split('\t')
    if (parts.length < 3) continue
    const ins = parts[0] === '-' ? 0 : Number(parts[0]) || 0
    const del = parts[1] === '-' ? 0 : Number(parts[1]) || 0
    const filePath = parts.slice(2).join('\t')
    active.files.push({ path: filePath, insertions: ins, deletions: del })
    active.insertions += ins
    active.deletions += del
  }
  return result
}

function assertIsoDate(value: string | undefined, field: string): string {
  if (!value) throw new HttpError(400, `${field} is required`)
  const ts = Date.parse(value)
  if (Number.isNaN(ts)) throw new HttpError(400, `Invalid ${field}: ${value}`)
  return new Date(ts).toISOString()
}

export async function getBranchOverlapDetail(
  cwd: string,
  branchAInput: string | undefined,
  branchBInput: string | undefined,
  sinceInput: string | undefined,
  untilInput: string | undefined,
): Promise<BranchOverlapDetail> {
  const branchA = assertRef(branchAInput, 'branchA')
  const branchB = assertRef(branchBInput, 'branchB')
  const since = assertIsoDate(sinceInput, 'since')
  const until = assertIsoDate(untilInput, 'until')

  const commonArgs = [
    'log',
    `--since=${since}`,
    `--until=${until}`,
    '--numstat',
    `--format=COMMIT%x00${COMMIT_FORMAT}`,
    '-n',
    String(OVERLAP_COMMIT_LIMIT),
  ]
  const [resA, resB] = await Promise.all([
    runGit([...commonArgs, branchA], { cwd, allowFailure: true }),
    runGit([...commonArgs, branchB], { cwd, allowFailure: true }),
  ])

  const parsedA = resA.exitCode === 0 ? parseNumstatLog(resA.stdout) : []
  const parsedB = resB.exitCode === 0 ? parseNumstatLog(resB.stdout) : []

  const commitMap = new Map<string, OverlapCommitItem>()
  const fileMap = new Map<string, { insertions: number; deletions: number; commits: Set<string>; sides: Set<'A' | 'B'> }>()

  function ingest(list: ParsedNumstatCommit[], side: 'A' | 'B') {
    for (const entry of list) {
      const existing = commitMap.get(entry.commit.hash)
      if (existing) {
        if (existing.side !== side) existing.side = 'both'
      } else {
        commitMap.set(entry.commit.hash, {
          ...entry.commit,
          side,
          filesChanged: entry.files.length,
          insertions: entry.insertions,
          deletions: entry.deletions,
        })
      }
      for (const file of entry.files) {
        const prev = fileMap.get(file.path) ?? {
          insertions: 0,
          deletions: 0,
          commits: new Set<string>(),
          sides: new Set<'A' | 'B'>(),
        }
        prev.sides.add(side)
        if (!prev.commits.has(entry.commit.hash)) {
          prev.commits.add(entry.commit.hash)
          prev.insertions += file.insertions
          prev.deletions += file.deletions
        }
        fileMap.set(file.path, prev)
      }
    }
  }

  ingest(parsedA, 'A')
  ingest(parsedB, 'B')

  const commits = [...commitMap.values()].toSorted((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const files: OverlapFileItem[] = [...fileMap.entries()]
    .map(([path, info]) => ({
      path,
      insertions: info.insertions,
      deletions: info.deletions,
      commits: info.commits.size,
      sides: [...info.sides],
    }))
    .toSorted((a, b) => b.insertions + b.deletions - (a.insertions + a.deletions))
    .slice(0, OVERLAP_FILE_LIMIT)

  let branchACommits = 0
  let branchBCommits = 0
  let bothCommits = 0
  let totalInsertions = 0
  let totalDeletions = 0
  for (const c of commits) {
    if (c.side === 'A') branchACommits += 1
    else if (c.side === 'B') branchBCommits += 1
    else bothCommits += 1
    totalInsertions += c.insertions
    totalDeletions += c.deletions
  }

  const branchAStats = {
    commits: parsedA.length,
    insertions: parsedA.reduce((sum, item) => sum + item.insertions, 0),
    deletions: parsedA.reduce((sum, item) => sum + item.deletions, 0),
  }
  const branchBStats = {
    commits: parsedB.length,
    insertions: parsedB.reduce((sum, item) => sum + item.insertions, 0),
    deletions: parsedB.reduce((sum, item) => sum + item.deletions, 0),
  }

  return {
    branchA,
    branchB,
    since,
    until,
    durationMs: Math.max(0, Date.parse(until) - Date.parse(since)),
    totalCommits: commits.length,
    branchACommits,
    branchBCommits,
    bothCommits,
    totalFiles: fileMap.size,
    totalInsertions,
    totalDeletions,
    branchAStats,
    branchBStats,
    commits,
    files,
  }
}

export interface BranchMergeCheckResult {
  branchA: string
  branchB: string
  supported: boolean
  canMerge: boolean
  conflicts: string[]
  message?: string
}

export async function checkBranchMergeConflicts(
  cwd: string,
  branchAInput: string | undefined,
  branchBInput: string | undefined,
): Promise<BranchMergeCheckResult> {
  const branchA = assertRef(branchAInput, 'branchA')
  const branchB = assertRef(branchBInput, 'branchB')
  const res = await runGit(['merge-tree', '--write-tree', '--name-only', branchA, branchB], { cwd, allowFailure: true })
  if (res.exitCode === 0) {
    return { branchA, branchB, supported: true, canMerge: true, conflicts: [] }
  }
  const stderr = res.stderr.trim()
  if (stderr.includes('unknown option') || stderr.includes('usage: git merge-tree')) {
    return {
      branchA,
      branchB,
      supported: false,
      canMerge: false,
      conflicts: [],
      message: '当前 Git 版本不支持无副作用冲突预检（需要 Git 2.38+）',
    }
  }
  const lines = res.stdout.split('\n')
  const conflicts: string[] = []
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i].trim()
    if (!line) break
    conflicts.push(line)
  }
  return {
    branchA,
    branchB,
    supported: true,
    canMerge: false,
    conflicts,
    message: conflicts.length > 0 ? `检测到 ${conflicts.length} 个潜在冲突文件` : stderr || '合并将产生冲突',
  }
}

export interface RemoteUpdateCheckItem {
  ref: string
  localHash: string
  remoteHash: string | null
  hasUpdate: boolean
  deleted: boolean
  error?: string
}

export interface RemoteUpdateCheckResult {
  checkedAt: string
  results: RemoteUpdateCheckItem[]
}

export async function checkRemoteBranchUpdates(cwd: string, requestedRefs?: string[]): Promise<RemoteUpdateCheckResult> {
  const now = Date.now()
  const limited = checkRemoteRateLimit(cwd, now)
  if (limited) {
    throw new HttpError(429, limited.message)
  }

  const [localRes, remoteRes] = await Promise.all([
    runGit(['for-each-ref', 'refs/heads', '--format=%(refname:short)'], { cwd, allowFailure: true }),
    runGit(
      [
        'for-each-ref',
        'refs/remotes',
        '--format=%(refname:short)%00%(objectname)%00%(objectname:short)%00%(committerdate:iso-strict)%00%(authorname)%00%(subject)',
      ],
      {
        cwd,
        allowFailure: true,
      },
    ),
  ])
  const localSet = new Set(
    localRes.exitCode === 0
      ? localRes.stdout
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
      : [],
  )
  const remoteDetails = remoteRes.exitCode === 0 ? parseRemoteDetails(remoteRes.stdout) : []
  const detailMap = new Map(remoteDetails.map((item) => [item.ref, item]))

  const targets: RemoteBranchDetail[] = []
  if (requestedRefs && requestedRefs.length > 0) {
    for (const raw of requestedRefs.slice(0, REMOTE_CHECK_MAX_REFS)) {
      const ref = assertRef(raw, 'ref')
      const detail = detailMap.get(ref)
      if (detail) targets.push(detail)
    }
  } else {
    for (const detail of remoteDetails) {
      if (localSet.has(detail.branch)) continue
      targets.push(detail)
      if (targets.length >= REMOTE_CHECK_MAX_REFS) break
    }
  }

  if (targets.length === 0) {
    return { checkedAt: new Date(now).toISOString(), results: [] }
  }

  // Record request timestamp only when an actual network check runs
  recordRemoteCheck(cwd, now)

  const byRemote = new Map<string, RemoteBranchDetail[]>()
  for (const item of targets) {
    const group = byRemote.get(item.remote) ?? []
    group.push(item)
    byRemote.set(item.remote, group)
  }

  const results: RemoteUpdateCheckItem[] = []
  for (const [remote, group] of byRemote.entries()) {
    const heads = group.map((item) => `refs/heads/${item.branch}`)
    const lsRes = await runGit(['ls-remote', '--heads', remote, ...heads], {
      cwd,
      timeout: LS_REMOTE_TIMEOUT,
      allowFailure: true,
    })
    if (lsRes.exitCode !== 0) {
      const errMsg = lsRes.stderr.trim() || lsRes.stdout.trim() || '连接远程仓库失败'
      for (const item of group) {
        results.push({ ref: item.ref, localHash: item.hash, remoteHash: null, hasUpdate: false, deleted: false, error: errMsg })
      }
      continue
    }
    const remoteHashMap = new Map<string, string>()
    for (const line of lsRes.stdout.split('\n')) {
      const [sha, fullRef] = line.trim().split(/\s+/u)
      if (sha && fullRef?.startsWith('refs/heads/')) {
        remoteHashMap.set(fullRef.slice('refs/heads/'.length), sha)
      }
    }
    for (const item of group) {
      const remoteHash = remoteHashMap.get(item.branch) ?? null
      results.push({
        ref: item.ref,
        localHash: item.hash,
        remoteHash,
        hasUpdate: Boolean(remoteHash && remoteHash !== item.hash),
        deleted: remoteHash === null,
      })
    }
  }

  return { checkedAt: new Date(now).toISOString(), results }
}
