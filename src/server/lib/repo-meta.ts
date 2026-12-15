import fs from 'node:fs/promises'
import path from 'node:path'
import { execa } from 'execa'
import { HttpError } from './errors.js'
import { runGit } from './git.js'

export type RepoInProgress = 'MERGE' | 'REBASE' | 'CHERRY-PICK' | 'BISECT' | null
export type GitConfigScope = 'local' | 'worktree' | 'global' | 'system' | null
export type CommitConfigKey = 'commit.gpgsign' | 'commit.signoff'

export interface RepoIdentity {
  name: string | null
  email: string | null
  autocrlf: string | null
}

export interface RepoCommitSetting {
  enabled: boolean
  scope: GitConfigScope
  globalEnabled: boolean | null
}

export interface RepoCommitDefaults {
  gpgSign: RepoCommitSetting
  signOff: RepoCommitSetting
}

export interface RepoStatusExtras {
  inProgress: RepoInProgress
  lastFetchAt: string | null
  identity: RepoIdentity
  commitDefaults: RepoCommitDefaults
  gitVersion: string | null
}

export interface FileLastCommit {
  hash: string
  short: string
  author: string
  date: string
  subject: string
}

export type LineEndingKind = 'LF' | 'CRLF' | 'Mixed' | null

export interface TextFileStats {
  fileSize: number | null
  lineCount: number | null
  eol: LineEndingKind
}

const MAX_STATS_BYTES = 1024 * 1024

export function inspectTextBuffer(buffer: Buffer): { lineCount: number | null; eol: LineEndingKind } {
  if (buffer.includes(0)) return { lineCount: null, eol: null }
  const lines = buffer.toString('utf8').split('\n')
  if (lines.length > 0 && lines.at(-1) === '') lines.pop()

  let hasCrlf = false
  let hasLf = false
  for (let i = 0; i < buffer.length; i++) {
    if (buffer[i] === 10) {
      if (i > 0 && buffer[i - 1] === 13) hasCrlf = true
      else hasLf = true
      if (hasCrlf && hasLf) break
    }
  }
  const eol: LineEndingKind = hasCrlf && hasLf ? 'Mixed' : hasCrlf ? 'CRLF' : hasLf ? 'LF' : null
  return { lineCount: lines.length, eol }
}

export async function readCommitFileStats(cwd: string, ref: string, filePath: string): Promise<TextFileStats> {
  const spec = `${ref}:${filePath}`
  const sizeRes = await runGit(['cat-file', '-s', spec], { cwd, allowFailure: true })
  if (sizeRes.exitCode !== 0) return { fileSize: null, lineCount: null, eol: null }
  const fileSize = Math.trunc(Number(sizeRes.stdout.trim()))
  if (!Number.isFinite(fileSize) || fileSize < 0) return { fileSize: null, lineCount: null, eol: null }
  if (fileSize > MAX_STATS_BYTES) return { fileSize, lineCount: null, eol: null }

  const blobRes = await execa('git', ['cat-file', 'blob', spec], {
    cwd,
    reject: false,
    stripFinalNewline: false,
    windowsHide: true,
    encoding: 'buffer',
    maxBuffer: MAX_STATS_BYTES + 1024,
  }).catch(() => null)

  if (!blobRes || blobRes.exitCode !== 0 || !Buffer.isBuffer(blobRes.stdout)) {
    return { fileSize, lineCount: null, eol: null }
  }
  return { fileSize, ...inspectTextBuffer(blobRes.stdout) }
}

async function exists(target: string): Promise<boolean> {
  return Boolean(
    await fs.access(target).then(
      () => true,
      () => false,
    ),
  )
}

async function detectInProgress(gitDir: string): Promise<RepoInProgress> {
  const [hasRebaseMerge, hasRebaseApply, hasMerge, hasCherryPick, hasBisect] = await Promise.all([
    exists(path.join(gitDir, 'rebase-merge')),
    exists(path.join(gitDir, 'rebase-apply')),
    exists(path.join(gitDir, 'MERGE_HEAD')),
    exists(path.join(gitDir, 'CHERRY_PICK_HEAD')),
    exists(path.join(gitDir, 'BISECT_LOG')),
  ])
  if (hasRebaseMerge || hasRebaseApply) return 'REBASE'
  if (hasMerge) return 'MERGE'
  if (hasCherryPick) return 'CHERRY-PICK'
  if (hasBisect) return 'BISECT'
  return null
}

async function readLastFetchAt(gitDir: string): Promise<string | null> {
  const stat = await fs.stat(path.join(gitDir, 'FETCH_HEAD')).catch(() => null)
  if (!stat) return null
  return stat.mtime.toISOString()
}

async function readGitConfigValue(base: string, key: string): Promise<string | null> {
  const res = await runGit(['config', '--get', key], { cwd: base, allowFailure: true })
  const val = res.exitCode === 0 ? res.stdout.trim() : ''
  return val || null
}

function parseConfigScope(raw: string): GitConfigScope {
  if (raw === 'local' || raw === 'worktree' || raw === 'global' || raw === 'system') return raw
  return null
}

async function readGitConfigBoolSetting(base: string, key: CommitConfigKey): Promise<RepoCommitSetting> {
  const [effectiveRes, globalRes] = await Promise.all([
    runGit(['config', '--show-scope', '--bool', '--get', key], { cwd: base, allowFailure: true }),
    runGit(['config', '--global', '--bool', '--get', key], { cwd: base, allowFailure: true }),
  ])

  const globalEnabled = globalRes.exitCode === 0 ? globalRes.stdout.trim() === 'true' : null
  if (effectiveRes.exitCode !== 0) {
    return { enabled: false, scope: null, globalEnabled }
  }

  const [scopeRaw = '', valueRaw = ''] = effectiveRes.stdout.trim().split(/\s+/u)
  const scope = parseConfigScope(scopeRaw)
  if (!scope || (valueRaw !== 'true' && valueRaw !== 'false')) {
    return { enabled: false, scope: null, globalEnabled }
  }

  return {
    enabled: valueRaw === 'true',
    scope,
    globalEnabled,
  }
}

export async function promoteCommitConfigToGlobal(base: string, key: CommitConfigKey): Promise<void> {
  const localRes = await runGit(['config', '--local', '--bool', '--get', key], { cwd: base, allowFailure: true })
  if (localRes.exitCode !== 0) {
    throw new HttpError(400, `${key} is not set in local repository config`)
  }
  const value = localRes.stdout.trim() === 'true' ? 'true' : 'false'
  await runGit(['config', '--global', key, value], { cwd: base })
  await runGit(['config', '--local', '--unset', key], { cwd: base })
}

let cachedGitVersionPromise: Promise<string | null> | null = null

function readGitVersion(): Promise<string | null> {
  if (!cachedGitVersionPromise) {
    cachedGitVersionPromise = execa('git', ['--version'], { reject: false, windowsHide: true })
      .then((res) => {
        const raw = res.exitCode === 0 ? res.stdout.trim() : ''
        const match = /(?<version>\d+\.\d+(?:\.\d+)?)/u.exec(raw)
        return match?.groups?.version ?? null
      })
      .catch(() => null)
  }
  return cachedGitVersionPromise
}

export async function readRepoStatusExtras(base: string): Promise<RepoStatusExtras> {
  const gitDirRes = await runGit(['rev-parse', '--git-dir'], { cwd: base, allowFailure: true })
  const rawGitDir = gitDirRes.exitCode === 0 ? gitDirRes.stdout.trim() : ''
  const gitDir = rawGitDir ? path.resolve(base, rawGitDir) : path.join(base, '.git')

  const [inProgress, lastFetchAt, name, email, autocrlf, gpgSign, signOff, gitVersion] = await Promise.all([
    detectInProgress(gitDir),
    readLastFetchAt(gitDir),
    readGitConfigValue(base, 'user.name'),
    readGitConfigValue(base, 'user.email'),
    readGitConfigValue(base, 'core.autocrlf'),
    readGitConfigBoolSetting(base, 'commit.gpgsign'),
    readGitConfigBoolSetting(base, 'commit.signoff'),
    readGitVersion(),
  ])

  return {
    inProgress,
    lastFetchAt,
    identity: { name, email, autocrlf },
    commitDefaults: { gpgSign, signOff },
    gitVersion,
  }
}

export async function readFileLastCommit(base: string, relPath: string): Promise<FileLastCommit | null> {
  const res = await runGit(['log', '-n', '1', '--format=%H%x00%h%x00%an%x00%aI%x00%s', '--', relPath], {
    cwd: base,
    allowFailure: true,
  })
  if (res.exitCode !== 0 || !res.stdout.trim()) return null
  const [hash, short, author, date, subject] = res.stdout.trimEnd().split('\0')
  if (!hash || !short) return null
  return { hash, short, author: author ?? '', date: date ?? '', subject: subject ?? '' }
}
