import type { FastifyInstance } from 'fastify'
import { readCommandLog } from '../lib/command-log.js'
import { ok } from '../lib/http.js'

export function registerCommandLogRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { limit?: string } }>('/api/command-log', (request) => {
    return ok(readCommandLog(Number(request.query.limit) || 200))
  })
}
