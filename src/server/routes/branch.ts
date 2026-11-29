import type { FastifyInstance } from 'fastify'
import { HttpError } from '../lib/errors.js'
import { runGit } from '../lib/git.js'
import { ok } from '../lib/http.js'
import { assertBranch, assertRef } from '../lib/refs.js'
import { resolveProject } from '../lib/settings.js'

export function registerBranchRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { project?: string } }>('/api/branch', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const [localRes, remoteRes] = await Promise.all([
      runGit(['branch', '--format=%(HEAD)%00%(refname:short)'], { cwd: base }),
      runGit(['branch', '-r', '--format=%(refname:short)'], { cwd: base, allowFailure: true }),
    ])
    const all: string[] = []
    let current: string | null = null
    for (const line of localRes.stdout.split('\n')) {
      if (line === '') continue
      const [head, name] = line.split('\0')
      if (head === '*') current = name
      if (name) all.push(name)
    }
    const remotes =
      remoteRes.exitCode === 0
        ? remoteRes.stdout
            .split('\n')
            .map((line) => line.trim())
            .filter((name) => name !== '' && !name.endsWith('/HEAD'))
        : []
    return ok({ current, all, remotes })
  })

  server.post<{ Body: { project?: string; action: string; name?: string; from?: string; to?: string; force?: boolean } }>(
    '/api/branch',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            action: { type: 'string', enum: ['switch', 'create', 'rename', 'delete', 'detach'] },
            name: { type: 'string' },
            from: { type: 'string' },
            to: { type: 'string' },
            force: { type: 'boolean' },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const { action, name, from, to, force } = request.body

      switch (action) {
        case 'switch': {
          const target = assertBranch(name, 'name')
          await runGit(['switch', target], { cwd: base })
          break
        }
        case 'detach': {
          const target = assertRef(name, 'name')
          await runGit(['switch', '--detach', target], { cwd: base })
          break
        }
        case 'create': {
          const target = assertBranch(name, 'name')
          const args = ['switch', '-c', target]
          if (from) args.push(assertRef(from, 'from'))
          await runGit(args, { cwd: base })
          break
        }
        case 'rename': {
          const source = assertBranch(from, 'from')
          const target = assertBranch(to, 'to')
          await runGit(['branch', '-m', source, target], { cwd: base })
          break
        }
        case 'delete': {
          const target = assertBranch(name, 'name')
          await runGit(['branch', force ? '-D' : '-d', target], { cwd: base })
          break
        }
        default:
          throw new HttpError(400, `Unknown branch action: ${action}`)
      }

      return ok({ action })
    },
  )
}
