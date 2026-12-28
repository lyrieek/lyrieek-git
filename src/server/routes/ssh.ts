import fs from 'node:fs'
import type { FastifyInstance } from 'fastify'
import { checkGpgSigning, listGpgKeys } from '../lib/gpg.js'
import { runGit } from '../lib/git.js'
import { ok } from '../lib/http.js'
import { resolveProject } from '../lib/settings.js'
import {
  ensureAgent,
  keyDir,
  listAvailableSshKeys,
  loadSshState,
  parseSshKeys,
  resolveKeyPath,
  saveSshState,
  sshAdd,
  testGithubSsh,
} from '../lib/ssh.js'

export function registerSshRoutes(server: FastifyInstance) {
  server.get('/api/ssh/agent', async () => {
    const { env, started } = await ensureAgent()
    const state = loadSshState()
    const add = await sshAdd(state.keyPath ? [state.keyPath] : [], env)
    const list = await sshAdd(['-l'], env)
    const loaded = list.exitCode === 0
    return ok({
      started,
      agent: state.agent ?? null,
      keyPath: state.keyPath ?? null,
      added: add.exitCode === 0,
      addMessage: add.exitCode === 0 ? '' : add.stderr.trim(),
      loaded,
      keys: parseSshKeys(list.stdout),
      message: loaded || list.exitCode === 1 ? '' : list.stderr.trim(),
    })
  })

  server.post('/api/ssh/test', async () => {
    const { env } = await ensureAgent()
    const result = await sshAdd(['-l'], env)
    const loaded = result.exitCode === 0
    return ok({
      loaded,
      keys: parseSshKeys(result.stdout),
      message: loaded || result.exitCode === 1 ? '' : result.stderr.trim(),
    })
  })

  server.post('/api/ssh/test-github', async () => {
    return ok(await testGithubSsh())
  })

  server.get('/api/ssh/key', () => {
    const state = loadSshState()
    return ok({
      path: state.keyPath ?? null,
      exists: state.keyPath ? fs.existsSync(state.keyPath) : false,
      keyDir: keyDir(),
      availableKeys: listAvailableSshKeys(),
    })
  })

  server.post<{ Body: { path: string | null } }>(
    '/api/ssh/key',
    {
      schema: {
        body: {
          type: 'object',
          properties: { path: { type: ['string', 'null'] } },
          required: ['path'],
          additionalProperties: false,
        },
      },
    },
    (request) => {
      const state = loadSshState()
      if (request.body.path === null || request.body.path.trim() === '') {
        const next = state.agent ? { agent: state.agent } : {}
        saveSshState(next)
        return ok({ path: null })
      }
      const resolved = resolveKeyPath(request.body.path)
      saveSshState({ ...state, keyPath: resolved })
      return ok({ path: resolved })
    },
  )

  server.get<{ Querystring: { project?: string } }>('/api/gpg/check', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    return ok(await checkGpgSigning(base))
  })

  server.get<{ Querystring: { project?: string } }>('/api/gpg/keys', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const [gpg, signing] = await Promise.all([listGpgKeys(), runGit(['config', '--get', 'user.signingkey'], { cwd: base, allowFailure: true })])
    return ok({
      ...gpg,
      signingKey: signing.exitCode === 0 ? signing.stdout.trim() || null : null,
    })
  })
}
