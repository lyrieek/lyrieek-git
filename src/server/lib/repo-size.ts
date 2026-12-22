import fs from 'node:fs/promises'
import path from 'node:path'
import { runGit } from './git.js'

export interface RepoSizeBreakdown {
  totalBytes: number
  gitBytes: number
  trackedBytes: number
  untrackedBytes: number
  ignoredBytes: number
}

const STAT_BATCH_SIZE = 64

async function sumDirBytes(dirPath: string): Promise<number> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true }).catch(() => null)
  if (!entries) return 0

  let total = 0
  const subdirs: Promise<number>[] = []
  const filePaths: string[] = []

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      subdirs.push(sumDirBytes(fullPath))
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      filePaths.push(fullPath)
    }
  }

  for (let i = 0; i < filePaths.length; i += STAT_BATCH_SIZE) {
    const batch = filePaths.slice(i, i + STAT_BATCH_SIZE)
    const stats = await Promise.all(batch.map((filePath) => fs.lstat(filePath).catch(() => null)))
    for (const stat of stats) {
      if (stat && (stat.isFile() || stat.isSymbolicLink())) {
        total += stat.size
      }
    }
  }

  const subTotals = await Promise.all(subdirs)
  for (const sub of subTotals) total += sub
  return total
}

async function sumGitListedBytes(base: string, args: string[]): Promise<number> {
  const result = await runGit(args, { cwd: base, allowFailure: true })
  if (result.exitCode !== 0 || !result.stdout) return 0

  const relPaths = result.stdout.split('\0').filter(Boolean)
  let total = 0
  for (let i = 0; i < relPaths.length; i += STAT_BATCH_SIZE) {
    const batch = relPaths.slice(i, i + STAT_BATCH_SIZE)
    const stats = await Promise.all(batch.map((rel) => fs.lstat(path.join(base, rel)).catch(() => null)))
    for (const stat of stats) {
      if (stat && (stat.isFile() || stat.isSymbolicLink())) {
        total += stat.size
      }
    }
  }
  return total
}

async function resolveGitDir(base: string): Promise<string> {
  const gitDirRes = await runGit(['rev-parse', '--git-dir'], { cwd: base, allowFailure: true })
  const rawGitDir = gitDirRes.exitCode === 0 ? gitDirRes.stdout.trim() : ''
  return rawGitDir ? path.resolve(base, rawGitDir) : path.join(base, '.git')
}

export async function readGitDirBytes(base: string): Promise<number> {
  const gitDir = await resolveGitDir(base)
  return sumDirBytes(gitDir)
}

export async function readRepoSize(base: string): Promise<RepoSizeBreakdown> {
  const gitDir = await resolveGitDir(base)

  const [gitBytes, trackedBytes, untrackedBytes, ignoredBytes] = await Promise.all([
    sumDirBytes(gitDir),
    sumGitListedBytes(base, ['ls-files', '-z']),
    sumGitListedBytes(base, ['ls-files', '--others', '--exclude-standard', '-z']),
    sumGitListedBytes(base, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z']),
  ])

  return {
    totalBytes: gitBytes + trackedBytes + untrackedBytes + ignoredBytes,
    gitBytes,
    trackedBytes,
    untrackedBytes,
    ignoredBytes,
  }
}
