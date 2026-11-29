import type { FastifyInstance } from 'fastify'

export function registerApiGit(server: FastifyInstance) {
  server.get('/api/health', () => ({ ok: true, name: 'lyrieek-git' }))
}
