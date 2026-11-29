import type { FastifyInstance } from 'fastify'
import { HttpError } from '../lib/errors.js'
import { runGit } from '../lib/git.js'
import { ok } from '../lib/http.js'
import { assertBranch, assertRemote } from '../lib/refs.js'
import { resolveProject } from '../lib/settings.js'

const FETCH_TIMEOUT = 120_000
const PULL_TIMEOUT = 180_000
const PUSH_TIMEOUT = 180_000

interface RemoteEntry {
  name: string
  fetchUrl: string
  pushUrl: string
}

function parseRemotes(output: string): RemoteEntry[] {
  const remotes = new Map<string, RemoteEntry>()
  for (const line of output.split('\n')) {
    if (line === '') continue
    const match = /^(?<name>\S+)\t(?<url>.*) \((?<kind>fetch|push)\)$/u.exec(line)
    if (!match?.groups) continue
    const { name, url, kind } = match.groups
    const entry = remotes.get(name) ?? { name, fetchUrl: '', pushUrl: '' }
    if (kind === 'fetch') entry.fetchUrl = url
    else entry.pushUrl = url
    remotes.set(name, entry)
  }
  return [...remotes.values()]
}

export function registerRemoteRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { project?: string } }>('/api/remote', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const result = await runGit(['remote', '-v'], { cwd: base })
    return ok(parseRemotes(result.stdout))
  })

  server.post<{ Body: { project?: string; remote?: string; prune?: boolean } }>(
    '/api/remote/fetch',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            remote: { type: 'string' },
            prune: { type: 'boolean' },
          },
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body?.project).projectPath
      const args = ['fetch']
      if (request.body?.prune) args.push('--prune')
      if (request.body?.remote) args.push(assertRemote(request.body.remote))
      const result = await runGit(args, { cwd: base, timeout: FETCH_TIMEOUT })
      return ok({ stdout: result.stdout, stderr: result.stderr })
    },
  )

  server.post<{ Body: { project?: string; remote?: string; branch?: string; rebase?: boolean } }>(
    '/api/remote/pull',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            remote: { type: 'string' },
            branch: { type: 'string' },
            rebase: { type: 'boolean' },
          },
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body?.project).projectPath
      const { remote, branch, rebase } = request.body ?? {}
      if (branch && !remote) throw new HttpError(400, 'remote is required when branch is set')
      const args = ['pull']
      if (rebase) args.push('--rebase')
      if (remote) {
        args.push(assertRemote(remote))
        if (branch) args.push(assertBranch(branch, 'branch'))
      }
      const result = await runGit(args, { cwd: base, timeout: PULL_TIMEOUT })
      return ok({ stdout: result.stdout, stderr: result.stderr })
    },
  )

  server.post<{ Body: { project?: string; remote?: string; branch?: string; force?: boolean; setUpstream?: boolean } }>(
    '/api/remote/push',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            remote: { type: 'string' },
            branch: { type: 'string' },
            force: { type: 'boolean' },
            setUpstream: { type: 'boolean' },
          },
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body?.project).projectPath
      const { remote, branch, force, setUpstream } = request.body ?? {}
      if (branch && !remote) throw new HttpError(400, 'remote is required when branch is set')
      const args = ['push']
      if (force) args.push('--force-with-lease')
      if (setUpstream) args.push('-u')
      if (remote) {
        args.push(assertRemote(remote))
        if (branch) args.push(assertBranch(branch, 'branch'))
      }
      const result = await runGit(args, { cwd: base, timeout: PUSH_TIMEOUT })
      return ok({ stdout: result.stdout, stderr: result.stderr })
    },
  )
}
