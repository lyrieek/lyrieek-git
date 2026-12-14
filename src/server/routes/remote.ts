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

function registerRemoteCrudRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { project?: string } }>('/api/remote', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const result = await runGit(['remote', '-v'], { cwd: base })
    return ok(parseRemotes(result.stdout))
  })

  server.post<{ Body: { project?: string; name?: string; url: string } }>(
    '/api/remote/add',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            name: { type: 'string' },
            url: { type: 'string', minLength: 1 },
          },
          required: ['url'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const url = request.body.url.trim()
      if (!url) throw new HttpError(400, 'Remote URL is required')
      const name = assertRemote(request.body.name?.trim() || 'origin')
      await runGit(['remote', 'add', name, url], { cwd: base })
      const result = await runGit(['remote', '-v'], { cwd: base })
      return ok(parseRemotes(result.stdout))
    },
  )

  server.patch<{ Body: { project?: string; name: string; newName?: string; url: string } }>(
    '/api/remote',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            name: { type: 'string', minLength: 1 },
            newName: { type: 'string' },
            url: { type: 'string', minLength: 1 },
          },
          required: ['name', 'url'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const name = assertRemote(request.body.name)
      const url = request.body.url.trim()
      if (!url) throw new HttpError(400, 'Remote URL is required')
      let targetName = name
      const nextName = request.body.newName?.trim()
      if (nextName && nextName !== name) {
        targetName = assertRemote(nextName, 'newName')
        await runGit(['remote', 'rename', name, targetName], { cwd: base })
      }
      await runGit(['remote', 'set-url', targetName, url], { cwd: base })
      const result = await runGit(['remote', '-v'], { cwd: base })
      return ok(parseRemotes(result.stdout))
    },
  )

  server.delete<{ Body: { project?: string; name: string } }>(
    '/api/remote',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            name: { type: 'string', minLength: 1 },
          },
          required: ['name'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const name = assertRemote(request.body.name)
      await runGit(['remote', 'remove', name], { cwd: base })
      const result = await runGit(['remote', '-v'], { cwd: base })
      return ok(parseRemotes(result.stdout))
    },
  )
}

function registerRemoteSyncRoutes(server: FastifyInstance) {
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

export function registerRemoteRoutes(server: FastifyInstance) {
  registerRemoteCrudRoutes(server)
  registerRemoteSyncRoutes(server)
}
