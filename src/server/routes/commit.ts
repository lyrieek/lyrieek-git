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
import { resolveProject } from '../lib/settings.js'
import { readCommitDiffSignals } from '../lib/staged-signals.js'

const COMMIT_TIMEOUT = 120_000
const MAX_SHOW_BYTES = 1024 * 1024

interface CommitBody {
  project?: string
  message: string
  date?: string
  authorName?: string
  authorEmail?: string
  authorDate?: string
  committerDate?: string
  gpg?: boolean
  signOff?: boolean
  allowEmpty?: boolean
  amend?: boolean
  noVerify?: boolean
}

interface CherryPickBody {
  project?: string
  ref?: string
  noCommit?: boolean
  recordOrigin?: boolean
  mainline?: number
  abort?: boolean
  continue?: boolean
  skip?: boolean
}

export function registerCommitRoutes(server: FastifyInstance) {
  server.post<{ Body: CherryPickBody }>(
    '/api/commit/cherry-pick',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            ref: { type: 'string', minLength: 1 },
            noCommit: { type: 'boolean' },
            recordOrigin: { type: 'boolean' },
            mainline: { type: 'integer', minimum: 1 },
            abort: { type: 'boolean' },
            continue: { type: 'boolean' },
            skip: { type: 'boolean' },
          },
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const { ref, noCommit, recordOrigin, mainline, abort, continue: shouldContinue, skip } = request.body
      const modeCount = [abort, shouldContinue, skip].filter(Boolean).length
      if (modeCount > 1) {
        throw new HttpError(400, 'Cannot combine abort, continue, and skip')
      }
      if (abort) {
        const result = await runGit(['cherry-pick', '--abort'], { cwd: base, timeout: COMMIT_TIMEOUT })
        return ok({ action: 'abort', stdout: result.stdout, stderr: result.stderr })
      }
      if (shouldContinue) {
        const result = await runGit(['-c', 'core.editor=true', 'cherry-pick', '--continue'], {
          cwd: base,
          timeout: COMMIT_TIMEOUT,
          env: { ...process.env, GIT_EDITOR: 'true' },
        })
        return ok({ action: 'continue', stdout: result.stdout, stderr: result.stderr })
      }
      if (skip) {
        const result = await runGit(['cherry-pick', '--skip'], { cwd: base, timeout: COMMIT_TIMEOUT })
        return ok({ action: 'skip', stdout: result.stdout, stderr: result.stderr })
      }

      const targetRef = assertRef(ref, 'ref')
      const args = ['cherry-pick']
      if (noCommit) args.push('--no-commit')
      if (recordOrigin && !noCommit) args.push('-x')
      if (typeof mainline === 'number') {
        if (!Number.isInteger(mainline) || mainline < 1) {
          throw new HttpError(400, 'mainline must be a positive integer')
        }
        args.push('-m', String(mainline))
      }
      args.push(targetRef)
      const result = await runGit(args, { cwd: base, timeout: COMMIT_TIMEOUT })
      return ok({ action: 'apply', ref: targetRef, stdout: result.stdout, stderr: result.stderr })
    },
  )

  server.post<{ Body: CommitBody }>(
    '/api/commit',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            message: { type: 'string', minLength: 1 },
            date: { type: 'string' },
            authorName: { type: 'string' },
            authorEmail: { type: 'string' },
            authorDate: { type: 'string' },
            committerDate: { type: 'string' },
            gpg: { type: 'boolean' },
            signOff: { type: 'boolean' },
            allowEmpty: { type: 'boolean' },
            amend: { type: 'boolean' },
            noVerify: { type: 'boolean' },
          },
          required: ['message'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const { message, date, authorName, authorEmail, authorDate, committerDate, gpg, signOff, allowEmpty, amend, noVerify } = request.body
      if (!message.trim()) throw new HttpError(400, 'Commit message is required')

      const args = ['-c', `commit.gpgsign=${gpg ? 'true' : 'false'}`, 'commit', '-F', '-']
      if (signOff) args.push('-s')
      if (allowEmpty) args.push('--allow-empty')
      if (amend) args.push('--amend')
      if (noVerify) args.push('--no-verify')

      const extraEnv: Record<string, string> = {}
      const trimmedAuthorName = authorName?.trim()
      const trimmedAuthorEmail = authorEmail?.trim()
      const resolvedAuthorDate = authorDate?.trim() || date?.trim()
      const resolvedCommitterDate = committerDate?.trim() || date?.trim()
      if (trimmedAuthorName) extraEnv.GIT_AUTHOR_NAME = trimmedAuthorName
      if (trimmedAuthorEmail) extraEnv.GIT_AUTHOR_EMAIL = trimmedAuthorEmail
      if (resolvedAuthorDate) extraEnv.GIT_AUTHOR_DATE = resolvedAuthorDate
      if (resolvedCommitterDate) extraEnv.GIT_COMMITTER_DATE = resolvedCommitterDate

      const env = Object.keys(extraEnv).length > 0 ? { ...process.env, ...extraEnv } : process.env

      const result = await runGit(args, { cwd: base, input: message, env, timeout: COMMIT_TIMEOUT })
      clearSingleUseGitEnv()
      return ok({ stdout: result.stdout })
    },
  )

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

  server.get<{ Querystring: { project?: string } }>('/api/commit/staged-signals', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    return ok(await readCommitDiffSignals(base))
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
