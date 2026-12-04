import { runGit } from './git.js'

export type ChangeKind = 'modified' | 'typechange' | 'added' | 'deleted' | 'renamed' | 'copied' | 'unmerged' | 'untracked' | 'ignored'

export interface FileChange {
  path: string
  origPath?: string
  index: string
  worktree: string
  kind: ChangeKind
  staged: boolean
}

export interface RepoStatus {
  branch: string | null
  oid: string | null
  upstream: string | null
  ahead: number
  behind: number
  changes: FileChange[]
}

const CODE_KIND: Record<string, ChangeKind> = {
  A: 'added',
  C: 'copied',
  D: 'deleted',
  M: 'modified',
  R: 'renamed',
  T: 'typechange',
  U: 'unmerged',
}

function parseHeader(line: string): Partial<RepoStatus> {
  if (line.startsWith('# branch.oid ')) return { oid: line.slice('# branch.oid '.length) }
  if (line.startsWith('# branch.head ')) {
    const head = line.slice('# branch.head '.length)
    return { branch: head === '(detached)' ? null : head }
  }
  if (line.startsWith('# branch.upstream ')) return { upstream: line.slice('# branch.upstream '.length) }
  if (line.startsWith('# branch.ab ')) {
    const match = /^# branch\.ab \+(?<ahead>\d+) -(?<behind>\d+)$/u.exec(line)
    if (match?.groups) {
      return { ahead: Number(match.groups.ahead), behind: Number(match.groups.behind) }
    }
  }
  return {}
}

function splitOrdinaryOrRenamed(filePath: string, x: string, y: string, origPath?: string): FileChange[] {
  const items: FileChange[] = []
  if (x !== '.') {
    items.push({
      path: filePath,
      ...(origPath ? { origPath } : {}),
      index: x,
      worktree: '.',
      kind: CODE_KIND[x] ?? 'modified',
      staged: true,
    })
  }
  if (y !== '.') {
    items.push({
      path: filePath,
      index: '.',
      worktree: y,
      kind: CODE_KIND[y] ?? 'modified',
      staged: false,
    })
  }
  return items
}

function parseOrdinary(line: string): FileChange[] {
  const parts = line.split(' ')
  const xy = parts[1]
  return splitOrdinaryOrRenamed(parts.slice(8).join(' '), xy[0], xy[1])
}

function parseRenamed(line: string, origPath: string): FileChange[] {
  const parts = line.split(' ')
  const xy = parts[1]
  return splitOrdinaryOrRenamed(parts.slice(9).join(' '), xy[0], xy[1], origPath)
}

function parseUnmerged(line: string): FileChange {
  const parts = line.split(' ')
  const xy = parts[1]
  return {
    path: parts.slice(10).join(' '),
    index: xy[0],
    worktree: xy[1],
    kind: 'unmerged',
    staged: false,
  }
}

export async function readStatus(cwd: string): Promise<RepoStatus> {
  const result = await runGit(['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all'], { cwd })
  const fields = result.stdout.split('\0')
  const status: RepoStatus = { branch: null, oid: null, upstream: null, ahead: 0, behind: 0, changes: [] }

  for (let index = 0; index < fields.length; index += 1) {
    const line = fields[index]
    if (line === '') continue

    if (line.startsWith('# ')) {
      Object.assign(status, parseHeader(line))
      continue
    }
    if (line.startsWith('1 ')) {
      status.changes.push(...parseOrdinary(line))
      continue
    }
    if (line.startsWith('2 ')) {
      const origPath = fields[index + 1] ?? ''
      index += 1
      status.changes.push(...parseRenamed(line, origPath))
      continue
    }
    if (line.startsWith('u ')) {
      status.changes.push(parseUnmerged(line))
      continue
    }
    if (line.startsWith('? ')) {
      status.changes.push({ path: line.slice(2), index: '?', worktree: '?', kind: 'untracked', staged: false })
      continue
    }
    if (line.startsWith('! ')) {
      status.changes.push({ path: line.slice(2), index: '!', worktree: '!', kind: 'ignored', staged: false })
    }
  }

  return status
}
