import type { FastifyInstance } from 'fastify'
import {
  checkBranchMergeConflicts,
  checkRemoteBranchUpdates,
  getBranchOverlapDetail,
  getBranchOverview,
  REMOTE_CHECK_MAX_REFS,
} from '../lib/branch-overview.js'
import { HttpError } from '../lib/errors.js'
import { runGit } from '../lib/git.js'
import { ok } from '../lib/http.js'
import { assertBranch, assertRef, assertRemote } from '../lib/refs.js'
import { readGitDirBytes } from '../lib/repo-size.js'
import { resolveProject } from '../lib/settings.js'

const FETCH_TIMEOUT = 120_000
const PUSH_TIMEOUT = 180_000
const COMPARE_COMMIT_LIMIT = 50

interface BranchDetail {
  name: string
  current: boolean
  upstream: string | null
  upstreamGone: boolean
  ahead: number
  behind: number
  commitShort: string
  commitDate: string
  commitSubject: string
  isMerged: boolean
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

function parseBranchList(stdout: string, mergedSet: Set<string>): { current: string | null; all: string[]; details: BranchDetail[] } {
  const all: string[] = []
  const details: BranchDetail[] = []
  let current: string | null = null
  for (const line of stdout.split('\n')) {
    if (line === '') continue
    const [head, name, upstream, track, commitShort, commitDate, ...subjectParts] = line.split('\0')
    if (!name) continue
    const isCurrent = head === '*'
    if (isCurrent) current = name
    all.push(name)
    const { upstreamGone, ahead, behind } = parseUpstreamTrack(track ?? '')
    details.push({
      name,
      current: isCurrent,
      upstream: upstream || null,
      upstreamGone,
      ahead,
      behind,
      commitShort: commitShort ?? '',
      commitDate: commitDate ?? '',
      commitSubject: subjectParts.join('\0'),
      isMerged: isCurrent ? false : mergedSet.has(name),
    })
  }
  return { current, all, details }
}

function parseCompareFiles(stdout: string) {
  const files: { status: string; path: string; origPath?: string }[] = []
  for (const line of stdout.split('\n')) {
    if (line === '') continue
    const parts = line.split('\t')
    const status = parts[0] ?? ''
    if (!status) continue
    if ((status.startsWith('R') || status.startsWith('C')) && parts.length >= 3) {
      files.push({ status: status.slice(0, 1), origPath: parts[1], path: parts[2] })
    } else if (parts[1]) {
      files.push({ status: status.slice(0, 1), path: parts[1] })
    }
  }
  return files
}

function parseCompareCommits(stdout: string) {
  const commits: { hash: string; short: string; author: string; date: string; subject: string }[] = []
  for (const line of stdout.split('\n')) {
    if (line === '') continue
    const [hash, short, author, date, ...subjectParts] = line.split('\0')
    if (!hash) continue
    commits.push({
      hash,
      short: short ?? hash.slice(0, 7),
      author: author ?? '',
      date: date ?? '',
      subject: subjectParts.join('\0'),
    })
  }
  return commits
}

interface BranchPostBody {
  project?: string
  action: string
  name?: string
  from?: string
  to?: string
  force?: boolean
  noFf?: boolean
  squash?: boolean
  abort?: boolean
  continue?: boolean
  skip?: boolean
  upstream?: string
  remote?: string
  localName?: string
  description?: string
}

async function pullRemoteBranchToLocal(cwd: string, remoteInput: string | undefined, remoteBranchInput: string | undefined, localNameInput?: string) {
  const remoteName = assertRemote(remoteInput, 'remote')
  const remoteBranch = assertBranch(remoteBranchInput, 'name')
  const targetLocal = assertBranch(localNameInput?.trim() || remoteBranch, 'localName')

  const headRes = await runGit(['symbolic-ref', '--short', 'HEAD'], { cwd, allowFailure: true })
  const currentBranch = headRes.exitCode === 0 ? headRes.stdout.trim() : ''
  if (currentBranch && currentBranch === targetLocal) {
    throw new HttpError(400, `本地分支 ${targetLocal} 是当前检出分支，请直接使用顶部「拉取 (Pull)」或先切换到其他分支`)
  }

  const existed = (await runGit(['show-ref', '--verify', '--quiet', `refs/heads/${targetLocal}`], { cwd, allowFailure: true })).exitCode === 0
  await runGit(['fetch', remoteName, `${remoteBranch}:${targetLocal}`], { cwd, timeout: FETCH_TIMEOUT })
  // Also keep remote-tracking ref in sync
  await runGit(['fetch', remoteName, remoteBranch], { cwd, timeout: FETCH_TIMEOUT, allowFailure: true })
  if (!existed) {
    await runGit(['branch', `--set-upstream-to=${remoteName}/${remoteBranch}`, targetLocal], { cwd, allowFailure: true })
  }
}

interface BatchDeleteResultItem {
  name: string
  localDeleted: boolean
  localError?: string
  remoteRef?: string
  remoteDeleted?: boolean
  remoteError?: string
}

async function batchDeleteBranches(cwd: string, names: string[], force: boolean, deleteRemote: boolean): Promise<BatchDeleteResultItem[]> {
  const headRes = await runGit(['symbolic-ref', '--short', 'HEAD'], { cwd, allowFailure: true })
  const currentBranch = headRes.exitCode === 0 ? headRes.stdout.trim() : ''
  const results: BatchDeleteResultItem[] = []

  for (const rawName of names) {
    const name = assertBranch(rawName, 'name')
    if (name === currentBranch) {
      results.push({ name, localDeleted: false, localError: '不能删除当前检出分支' })
      continue
    }

    let remoteRef = ''
    let remoteDeleted: boolean | null = null
    let remoteError = ''

    if (deleteRemote) {
      const upRes = await runGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', `${name}@{u}`], { cwd, allowFailure: true })
      const up = upRes.exitCode === 0 ? upRes.stdout.trim() : ''
      const slash = up.indexOf('/')
      if (up && slash !== -1) {
        remoteRef = up
        const remoteName = up.slice(0, slash)
        const remoteBranch = up.slice(slash + 1)
        const delRemote = await runGit(['push', remoteName, '--delete', remoteBranch], {
          cwd,
          timeout: PUSH_TIMEOUT,
          allowFailure: true,
        })
        if (delRemote.exitCode === 0) {
          remoteDeleted = true
        } else {
          remoteDeleted = false
          remoteError = delRemote.stderr.trim() || delRemote.stdout.trim() || '删除远程分支失败'
        }
      }
    }

    const delLocal = await runGit(['branch', force ? '-D' : '-d', name], { cwd, allowFailure: true })
    results.push({
      name,
      localDeleted: delLocal.exitCode === 0,
      ...(delLocal.exitCode === 0 ? {} : { localError: delLocal.stderr.trim() || delLocal.stdout.trim() || '删除本地分支失败' }),
      ...(remoteRef && remoteDeleted !== null ? { remoteRef, remoteDeleted, ...(remoteError ? { remoteError } : {}) } : {}),
    })
  }
  return results
}

interface BranchSpaceReport {
  gitBytesBefore: number
  gitBytesAfter: number
  freedBytes: number
}

async function executeBranchAction(base: string, body: BranchPostBody): Promise<BranchSpaceReport | null> {
  const { action, name, from, to, force, noFf, squash, abort, continue: shouldContinue, skip, upstream, remote } = body
  switch (action) {
    case 'switch': {
      await runGit(['switch', assertBranch(name, 'name')], { cwd: base })
      return null
    }
    case 'detach': {
      await runGit(['switch', '--detach', assertRef(name, 'name')], { cwd: base })
      return null
    }
    case 'create': {
      const args = ['switch', '-c', assertBranch(name, 'name')]
      if (from) args.push(assertRef(from, 'from'))
      await runGit(args, { cwd: base })
      return null
    }
    case 'rename': {
      await runGit(['branch', '-m', assertBranch(from, 'from'), assertBranch(to, 'to')], { cwd: base })
      return null
    }
    case 'delete': {
      const target = assertBranch(name, 'name')
      const gitBytesBefore = await readGitDirBytes(base)
      await runGit(['branch', force ? '-D' : '-d', target], { cwd: base })
      const gitBytesAfter = await readGitDirBytes(base)
      return {
        gitBytesBefore,
        gitBytesAfter,
        freedBytes: Math.max(0, gitBytesBefore - gitBytesAfter),
      }
    }
    case 'merge': {
      if (abort) {
        await runGit(['merge', '--abort'], { cwd: base })
        return null
      }
      const args = ['merge']
      if (noFf) args.push('--no-ff')
      if (squash) args.push('--squash')
      args.push(assertRef(name, 'name'))
      await runGit(args, { cwd: base })
      return null
    }
    case 'rebase': {
      if (abort) {
        await runGit(['rebase', '--abort'], { cwd: base })
        return null
      }
      if (shouldContinue) {
        await runGit(['-c', 'core.editor=true', 'rebase', '--continue'], {
          cwd: base,
          env: { ...process.env, GIT_EDITOR: 'true' },
        })
        return null
      }
      if (skip) {
        await runGit(['rebase', '--skip'], { cwd: base })
        return null
      }
      await runGit(['rebase', assertRef(name, 'name')], { cwd: base })
      return null
    }
    case 'set-upstream': {
      const branch = assertBranch(name, 'name')
      const targetUpstream = assertRef(upstream, 'upstream')
      await runGit(['branch', `--set-upstream-to=${targetUpstream}`, branch], { cwd: base })
      return null
    }
    case 'unset-upstream': {
      await runGit(['branch', '--unset-upstream', assertBranch(name, 'name')], { cwd: base })
      return null
    }
    case 'delete-remote': {
      const remoteName = assertRemote(remote, 'remote')
      const branch = assertBranch(name, 'name')
      await runGit(['push', remoteName, '--delete', branch], { cwd: base, timeout: PUSH_TIMEOUT })
      return null
    }
    case 'sync-remote': {
      const remoteName = assertRemote(remote, 'remote')
      const branch = assertBranch(name, 'name')
      await runGit(['fetch', remoteName, branch], { cwd: base, timeout: FETCH_TIMEOUT })
      return null
    }
    case 'pull-remote-local': {
      await pullRemoteBranchToLocal(base, remote, name, body.localName)
      return null
    }
    case 'set-description': {
      const branch = assertBranch(name, 'name')
      const text = (body.description ?? '').trim()
      if (text) {
        await runGit(['config', `branch.${branch}.description`, text], { cwd: base })
      } else {
        await runGit(['config', '--unset', `branch.${branch}.description`], { cwd: base, allowFailure: true })
      }
      return null
    }
    default:
      throw new HttpError(400, `Unknown branch action: ${action}`)
  }
}

export function registerBranchRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { project?: string } }>('/api/branch', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const format =
      '%(HEAD)%00%(refname:short)%00%(upstream:short)%00%(upstream:track)%00%(objectname:short)%00%(committerdate:iso-strict)%00%(subject)'
    const [localRes, mergedRes, remoteRes] = await Promise.all([
      runGit(['for-each-ref', 'refs/heads', `--format=${format}`], { cwd: base }),
      runGit(['branch', '--merged', '--format=%(refname:short)'], { cwd: base, allowFailure: true }),
      runGit(['branch', '-r', '--format=%(refname:short)'], { cwd: base, allowFailure: true }),
    ])
    const mergedSet = new Set(
      mergedRes.exitCode === 0
        ? mergedRes.stdout
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
        : [],
    )
    const { current, all, details } = parseBranchList(localRes.stdout, mergedSet)
    const remotes =
      remoteRes.exitCode === 0
        ? remoteRes.stdout
            .split('\n')
            .map((line) => line.trim())
            .filter((name) => name !== '' && !name.endsWith('/HEAD'))
        : []
    return ok({ current, all, remotes, details })
  })

  server.get<{ Querystring: { project?: string; base?: string } }>('/api/branch/overview', async (request) => {
    const cwd = resolveProject(request.query.project).projectPath
    const baseBranch = request.query.base ? assertBranch(request.query.base, 'base') : ''
    return ok(baseBranch ? await getBranchOverview(cwd, baseBranch) : await getBranchOverview(cwd))
  })

  server.get<{ Querystring: { project?: string; branchA?: string; branchB?: string; since?: string; until?: string } }>(
    '/api/branch/overlap',
    async (request) => {
      const cwd = resolveProject(request.query.project).projectPath
      const { branchA, branchB, since, until } = request.query
      return ok(await getBranchOverlapDetail(cwd, branchA, branchB, since, until))
    },
  )

  server.get<{ Querystring: { project?: string; branchA?: string; branchB?: string } }>('/api/branch/merge-check', async (request) => {
    const cwd = resolveProject(request.query.project).projectPath
    return ok(await checkBranchMergeConflicts(cwd, request.query.branchA, request.query.branchB))
  })

  server.post<{ Body: { project?: string; refs?: string[] } }>(
    '/api/branch/check-remote-updates',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            refs: { type: 'array', items: { type: 'string', minLength: 1 }, maxItems: REMOTE_CHECK_MAX_REFS },
          },
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      const cwd = resolveProject(request.body?.project).projectPath
      try {
        return ok(await checkRemoteBranchUpdates(cwd, request.body?.refs))
      } catch (err) {
        if (err instanceof HttpError && err.statusCode === 429) {
          const match = /(?<sec>\d+)\s*秒/u.exec(err.message)
          if (match?.groups?.sec) reply.header('Retry-After', match.groups.sec)
        }
        throw err
      }
    },
  )

  server.post<{ Body: { project?: string; names: string[]; force?: boolean; deleteRemote?: boolean } }>(
    '/api/branch/batch-delete',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            names: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 },
            force: { type: 'boolean' },
            deleteRemote: { type: 'boolean' },
          },
          required: ['names'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const cwd = resolveProject(request.body.project).projectPath
      const gitBytesBefore = await readGitDirBytes(cwd)
      const results = await batchDeleteBranches(cwd, request.body.names, Boolean(request.body.force), Boolean(request.body.deleteRemote))
      const gitBytesAfter = await readGitDirBytes(cwd)
      return ok({
        results,
        gitBytesBefore,
        gitBytesAfter,
        freedBytes: Math.max(0, gitBytesBefore - gitBytesAfter),
      })
    },
  )

  server.get<{ Querystring: { project?: string; base?: string; head?: string } }>('/api/branch/compare', async (request) => {
    const cwd = resolveProject(request.query.project).projectPath
    const baseRef = assertRef(request.query.base, 'base')
    const headRef = assertRef(request.query.head, 'head')
    const [countRes, logRes, diffRes] = await Promise.all([
      runGit(['rev-list', '--left-right', '--count', `${baseRef}...${headRef}`], { cwd }),
      runGit(['log', '-n', String(COMPARE_COMMIT_LIMIT), '--format=%H%x00%h%x00%an%x00%aI%x00%s', `${baseRef}..${headRef}`], { cwd }),
      runGit(['diff', '--name-status', `${baseRef}...${headRef}`], { cwd }),
    ])
    const [behindRaw, aheadRaw] = countRes.stdout.trim().split(/\s+/u)
    return ok({
      base: baseRef,
      head: headRef,
      behind: Number(behindRaw ?? 0) || 0,
      ahead: Number(aheadRaw ?? 0) || 0,
      commits: parseCompareCommits(logRes.stdout),
      files: parseCompareFiles(diffRes.stdout),
    })
  })

  server.post<{ Body: BranchPostBody }>(
    '/api/branch',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            action: {
              type: 'string',
              enum: [
                'switch',
                'create',
                'rename',
                'delete',
                'detach',
                'merge',
                'rebase',
                'set-upstream',
                'unset-upstream',
                'delete-remote',
                'sync-remote',
                'pull-remote-local',
                'set-description',
              ],
            },
            name: { type: 'string' },
            from: { type: 'string' },
            to: { type: 'string' },
            force: { type: 'boolean' },
            noFf: { type: 'boolean' },
            squash: { type: 'boolean' },
            abort: { type: 'boolean' },
            continue: { type: 'boolean' },
            skip: { type: 'boolean' },
            upstream: { type: 'string' },
            remote: { type: 'string' },
            localName: { type: 'string' },
            description: { type: 'string' },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const space = await executeBranchAction(base, request.body)
      return ok(space ? { action: request.body.action, ...space } : { action: request.body.action })
    },
  )
}
