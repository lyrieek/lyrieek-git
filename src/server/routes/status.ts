import fs from 'node:fs/promises'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { HttpError } from '../lib/errors.js'
import { runGit } from '../lib/git.js'
import { ok } from '../lib/http.js'
import { resolveSafe } from '../lib/paths.js'
import { inspectTextBuffer, readFileLastCommit } from '../lib/repo-meta.js'
import { resolveProject } from '../lib/settings.js'
import { readStatus } from '../lib/status.js'

const MAX_FILE_BYTES = 1024 * 1024

async function inspectWorkingFileStats(
  filePath: string,
): Promise<{ fileSize: number | null; lineCount: number | null; eol: 'LF' | 'CRLF' | 'Mixed' | null }> {
  const stat = await fs.stat(filePath).catch(() => null)
  if (!stat?.isFile()) return { fileSize: null, lineCount: null, eol: null }
  if (stat.size > MAX_FILE_BYTES) return { fileSize: stat.size, lineCount: null, eol: null }
  const buffer = await fs.readFile(filePath).catch(() => null)
  if (!buffer) return { fileSize: stat.size, lineCount: null, eol: null }
  return { fileSize: stat.size, ...inspectTextBuffer(buffer) }
}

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
      const stats = await inspectWorkingFileStats(absolute)
      return ok({ file: relative, diff: result.stdout, fileSize: stats.fileSize, lineCount: stats.lineCount, eol: stats.eol })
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
    const stats = inspectTextBuffer(buffer)
    return ok({
      path: path.relative(base, absolute),
      size: stat.size,
      fileSize: stat.size,
      content: buffer.toString('utf8'),
      lineCount: stats.lineCount,
      eol: stats.eol,
    })
  })

  server.get<{ Querystring: { project?: string; path: string; start?: string; end?: string; maxChars?: string } }>(
    '/api/diff/file-lines',
    async (request) => {
      const base = resolveProject(request.query.project).projectPath
      if (!request.query.path) throw new HttpError(400, 'path is required')
      const absolute = resolveSafe(base, request.query.path)
      const startRaw = request.query.start ? Math.trunc(Number(request.query.start)) : 1
      const start = Math.max(startRaw || 1, 1)
      const defaultEnd = start + 9
      const endRaw = request.query.end ? Math.trunc(Number(request.query.end)) : defaultEnd
      const end = Math.max(endRaw || defaultEnd, start)
      const charsRaw = request.query.maxChars ? Math.trunc(Number(request.query.maxChars)) : 500
      const maxChars = Math.min(Math.max(charsRaw || 500, 100), 100_005)

      const buffer = await fs.readFile(absolute).catch(() => null)
      if (!buffer || buffer.includes(0)) {
        return ok({ lines: [], totalLines: 0, eof: true })
      }
      const allLines = buffer.toString('utf8').split('\n')
      if (allLines.length > 0 && allLines.at(-1) === '') {
        allLines.pop()
      }
      const safeStart = Math.max(1, start)
      const safeEnd = Math.min(allLines.length, end)
      const lines = []
      for (let lineNo = safeStart; lineNo <= safeEnd; lineNo++) {
        const raw = (allLines[lineNo - 1] ?? '').replace(/\r$/u, '')
        const truncated = raw.length > maxChars
        lines.push({
          lineNumber: lineNo,
          text: truncated ? raw.slice(0, maxChars) : raw,
          truncated,
        })
      }
      return ok({
        lines,
        totalLines: allLines.length,
        eof: safeEnd >= allLines.length,
      })
    },
  )

  server.get<{ Querystring: { project?: string; path: string } }>('/api/diff/file-commit', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    if (!request.query.path) throw new HttpError(400, 'path is required')
    const absolute = resolveSafe(base, request.query.path)
    const relative = path.relative(base, absolute)
    return ok(await readFileLastCommit(base, relative))
  })

  server.post<{ Body: { project?: string; path: string; kind?: string } }>(
    '/api/file/delete',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            path: { type: 'string', minLength: 1 },
            kind: { type: 'string' },
          },
          required: ['path'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const absolute = resolveSafe(base, request.body.path)
      const relative = path.relative(base, absolute)
      if (!relative || relative === '.') {
        throw new HttpError(400, 'Cannot delete repository root')
      }
      if (request.body.kind === 'added') {
        await runGit(['rm', '-f', '--', relative], { cwd: base })
      } else {
        await fs.rm(absolute, { recursive: true, force: true })
      }
      return ok({ path: relative })
    },
  )
}
