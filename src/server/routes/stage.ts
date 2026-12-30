import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { HttpError } from '../lib/errors.js'
import { runGit } from '../lib/git.js'
import { ok } from '../lib/http.js'
import { resolveSafe } from '../lib/paths.js'
import { resolveProject } from '../lib/settings.js'

const STASH_REF = /^stash@\{\d+\}$/u
const STASH_ACTIONS = new Set(['push', 'apply', 'pop', 'drop'])

const pathsBody = {
  type: 'object',
  properties: {
    project: { type: 'string' },
    paths: { type: 'array', items: { type: 'string', minLength: 1 } },
  },
  additionalProperties: false,
}

function toRelativePaths(base: string, paths: string[]): string[] {
  return paths.map((item) => {
    const absolute = resolveSafe(base, item)
    return path.relative(base, absolute) || '.'
  })
}

export function registerStageRoutes(server: FastifyInstance) {
  server.post<{ Body: { project?: string; paths?: string[] } }>('/api/stage/add', { schema: { body: pathsBody } }, async (request) => {
    const base = resolveProject(request.body.project).projectPath
    const paths = toRelativePaths(base, request.body.paths ?? [])
    const args = paths.length > 0 ? ['add', '--', ...paths] : ['add', '-A']
    await runGit(args, { cwd: base })
    return ok({ paths })
  })

  server.post<{ Body: { project?: string; paths: string[] } }>(
    '/api/stage/unstage',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            paths: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 },
          },
          required: ['paths'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const paths = toRelativePaths(base, request.body.paths)
      await runGit(['reset', '-q', 'HEAD', '--', ...paths], { cwd: base })
      return ok({ paths })
    },
  )

  server.post<{ Body: { project?: string; paths: string[] } }>(
    '/api/stage/discard',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            paths: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 },
          },
          required: ['paths'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const paths = toRelativePaths(base, request.body.paths)
      await runGit(['restore', '--worktree', '--', ...paths], { cwd: base })
      return ok({ paths })
    },
  )

  server.post<{ Body: { project?: string } }>('/api/stage/undo', async (request) => {
    const base = resolveProject(request.body?.project).projectPath
    await runGit(['reset', 'HEAD'], { cwd: base })
    return ok({ undone: true })
  })

  server.get<{ Querystring: { project?: string } }>('/api/stage/hidden', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const result = await runGit(['ls-files', '-v'], { cwd: base })
    const paths = result.stdout
      .split('\n')
      .filter((line) => line.startsWith('h '))
      .map((line) => line.slice(2))
    return ok(paths)
  })

  server.post<{ Body: { project?: string; path: string } }>(
    '/api/stage/hide',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            path: { type: 'string', minLength: 1 },
          },
          required: ['path'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const [relative] = toRelativePaths(base, [request.body.path])
      await runGit(['update-index', '--assume-unchanged', '--', relative], { cwd: base })
      return ok({ path: relative })
    },
  )

  server.post<{ Body: { project?: string; path: string } }>(
    '/api/stage/unhide',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            path: { type: 'string', minLength: 1 },
          },
          required: ['path'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const [relative] = toRelativePaths(base, [request.body.path])
      await runGit(['update-index', '--no-assume-unchanged', '--', relative], { cwd: base })
      return ok({ path: relative })
    },
  )

  server.get<{ Querystring: { project?: string } }>('/api/stash', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const result = await runGit(['stash', 'list', '--format=%gd%x00%gs'], { cwd: base })
    const entries = result.stdout
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => {
        const [ref, message] = line.split('\0')
        return { ref, message: message ?? '' }
      })
    return ok(entries)
  })

  server.post<{ Body: { project?: string; action: string; ref?: string; message?: string } }>(
    '/api/stash',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            action: { type: 'string', enum: ['push', 'apply', 'pop', 'drop'] },
            ref: { type: 'string' },
            message: { type: 'string' },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const { action, ref, message } = request.body
      if (!STASH_ACTIONS.has(action)) throw new HttpError(400, `Unknown stash action: ${action}`)
      const args = ['stash', action]
      if (action === 'push') {
        if (message) args.push('-m', message)
      } else {
        if (!ref || !STASH_REF.test(ref)) throw new HttpError(400, 'Invalid stash ref')
        args.push(ref)
      }
      await runGit(args, { cwd: base })
      return ok({ action })
    },
  )
}
