import fs from 'node:fs'
import type { FastifyInstance } from 'fastify'
import { parseGitCommandArgs, readCommandLog } from '../lib/command-log.js'
import { HttpError } from '../lib/errors.js'
import { runGit } from '../lib/git.js'
import { ok } from '../lib/http.js'

export function registerCommandLogRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { limit?: string } }>('/api/command-log', (request) => {
    return ok(readCommandLog(Number(request.query.limit) || 200))
  })

  server.post<{ Body: { command: string; cwd: string; args?: string[] } }>(
    '/api/command-log/rerun',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            command: { type: 'string', minLength: 1 },
            cwd: { type: 'string', minLength: 1 },
            args: { type: 'array', items: { type: 'string' } },
          },
          required: ['command', 'cwd'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const { command, cwd } = request.body
      const args = request.body.args && request.body.args.length > 0 ? request.body.args : parseGitCommandArgs(command)
      if (!args || args.length === 0) {
        throw new HttpError(400, '无法解析要重新运行的 Git 命令')
      }
      let stat: fs.Stats | null = null
      try {
        stat = fs.statSync(cwd)
      } catch {
        throw new HttpError(400, `工作目录不存在：${cwd}`)
      }
      if (!stat.isDirectory()) {
        throw new HttpError(400, `工作目录无效：${cwd}`)
      }
      const startedAt = Date.now()
      const result = await runGit(args, { cwd, allowFailure: true })
      return ok({
        command: result.command,
        cwd,
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
        durationMs: Date.now() - startedAt,
      })
    },
  )
}
