import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { HttpError } from './errors.js'
import { runGit } from './git.js'

export interface FsRoot {
  label: string
  path: string
  kind: 'drive' | 'home'
}

export interface FsDirEntry {
  name: string
  path: string
  isGit: boolean
}

export interface FsDirsResult {
  path: string
  parent: string | null
  dirs: FsDirEntry[]
}

const SKIP_SCAN_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'target',
  '.venv',
  'venv',
  '__pycache__',
  '.next',
  '.turbo',
  '.cache',
  '$RECYCLE.BIN',
  'System Volume Information',
])

const SKIP_BROWSE_DIRS = new Set(['$RECYCLE.BIN', 'System Volume Information'])
const MAX_SCAN_VISITS = 2500
const MAX_SCAN_REPOS = 200

async function isDir(target: string): Promise<boolean> {
  const stat = await fs.stat(target).catch(() => null)
  return Boolean(stat?.isDirectory())
}

async function hasGitEntry(dir: string): Promise<boolean> {
  const gitPath = path.join(dir, '.git')
  const stat = await fs.stat(gitPath).catch(() => null)
  return stat !== null
}

async function isValidGitRepo(dir: string): Promise<boolean> {
  if (!(await hasGitEntry(dir))) return false
  const check = await runGit(['rev-parse', '--git-dir'], { cwd: dir, allowFailure: true, timeout: 5000 })
  return check.exitCode === 0
}

export async function listRoots(): Promise<FsRoot[]> {
  const home = os.homedir()
  if (process.platform !== 'win32') {
    const roots: FsRoot[] = [{ label: '/', path: '/', kind: 'drive' }]
    if (home && home !== '/') roots.push({ label: 'Home', path: home, kind: 'home' })
    return roots
  }

  const letters = Array.from({ length: 26 }, (_, idx) => `${String.fromCodePoint(65 + idx)}:\\`)
  const checks = await Promise.all(
    letters.map(async (drive): Promise<FsRoot | null> => ((await isDir(drive)) ? { label: drive.slice(0, 2), path: drive, kind: 'drive' } : null)),
  )
  const roots: FsRoot[] = checks.filter((item): item is FsRoot => item !== null)
  if (home) roots.push({ label: 'Home', path: home, kind: 'home' })
  return roots
}

export async function listDirs(targetPath?: string): Promise<FsDirsResult> {
  const resolved = path.resolve(targetPath?.trim() || os.homedir() || process.cwd())
  if (!(await isDir(resolved))) {
    throw new HttpError(400, `Not a directory: ${resolved}`)
  }

  const dirents = await fs.readdir(resolved, { withFileTypes: true }).catch(() => {
    throw new HttpError(403, `Cannot read directory: ${resolved}`)
  })

  const candidates = dirents.filter((dirent) => {
    if (SKIP_BROWSE_DIRS.has(dirent.name)) return false
    return dirent.isDirectory() || dirent.isSymbolicLink()
  })

  const collected = await Promise.all(
    candidates.map(async (dirent) => {
      const fullPath = path.join(resolved, dirent.name)
      if (dirent.isSymbolicLink() && !(await isDir(fullPath))) return null
      const isGit = await hasGitEntry(fullPath)
      return { name: dirent.name, path: fullPath, isGit }
    }),
  )

  const dirs = collected.filter((item): item is FsDirEntry => item !== null)
  dirs.sort((a, b) => a.name.localeCompare(b.name))

  const parentDir = path.dirname(resolved)
  return {
    path: resolved,
    parent: parentDir === resolved ? null : parentDir,
    dirs,
  }
}

export async function scanGitRepos(rootPath: string, maxDepth = 4): Promise<string[]> {
  const resolved = path.resolve(rootPath)
  if (!(await isDir(resolved))) {
    throw new HttpError(400, `Not a directory: ${resolved}`)
  }

  const depthLimit = Math.min(Math.max(maxDepth, 1), 8)
  const found: string[] = []
  const queue: { dir: string; depth: number }[] = [{ dir: resolved, depth: 0 }]
  let visited = 0

  while (queue.length > 0 && visited < MAX_SCAN_VISITS && found.length < MAX_SCAN_REPOS) {
    const current = queue.shift()
    if (!current) break
    visited++

    if (await isValidGitRepo(current.dir)) {
      found.push(current.dir)
      continue
    }

    if (current.depth >= depthLimit) continue
    const dirents = await fs.readdir(current.dir, { withFileTypes: true }).catch(() => [])
    for (const dirent of dirents) {
      if (!dirent.isDirectory() || SKIP_SCAN_DIRS.has(dirent.name)) continue
      queue.push({ dir: path.join(current.dir, dirent.name), depth: current.depth + 1 })
    }
  }

  return found
}
