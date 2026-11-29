import fs from 'node:fs/promises'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { runGit } from '../lib/git.js'
import { ok } from '../lib/http.js'
import { resolveSafe } from '../lib/paths.js'
import { resolveProject } from '../lib/settings.js'
import { readStatus } from '../lib/status.js'

const MAX_FILE_BYTES = 1024 * 1024

export function registerStatusRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { project?: string; path?: string } }>('/api/status', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const cwd = request.query.path ? resolveSafe(base, request.query.path) : base
    return ok(await readStatus(cwd))
  })

  server.post<{ Body: { project?: string; file: string; staged?: boolean } }>(
    '/api/diff',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            file: { type: 'string', minLength: 1 },
            staged: { type: 'boolean' },
          },
          required: ['file'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const absolute = resolveSafe(base, request.body.file)
      const relative = path.relative(base, absolute)
      const args = ['diff']
      if (request.body.staged) args.push('--cached')
      args.push('--', relative)
      const result = await runGit(args, { cwd: base })
      return ok({ file: relative, diff: result.stdout })
    },
  )

  server.get<{ Querystring: { project?: string; path: string } }>('/api/file', async (request, reply) => {
    const base = resolveProject(request.query.project).projectPath
    const absolute = resolveSafe(base, request.query.path)
    const stat = await fs.stat(absolute)
    if (!stat.isFile()) {
      return reply.code(400).send({ ok: false, error: { message: 'Not a regular file' } })
    }
    if (stat.size > MAX_FILE_BYTES) {
      return reply.code(413).send({ ok: false, error: { message: `File is larger than ${MAX_FILE_BYTES} bytes` } })
    }
    const buffer = await fs.readFile(absolute)
    if (buffer.includes(0)) {
      return reply.code(415).send({ ok: false, error: { message: 'Binary file' } })
    }
    return ok({ path: path.relative(base, absolute), size: stat.size, content: buffer.toString('utf8') })
  })
}
