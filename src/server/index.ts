import fs from 'node:fs'
import path from 'node:path'
import Fastify, { type FastifyError } from 'fastify'
import FastifyVite from '@fastify/vite'
import { registerApiGit } from './api-git.js'
import { HttpError } from './lib/errors.js'
import { GitError } from './lib/git.js'
import { PathError } from './lib/paths.js'
import { registerBranchRoutes } from './routes/branch.js'
import { registerCommandLogRoutes } from './routes/command-log.js'
import { registerCommitRoutes } from './routes/commit.js'
import { registerLogRoutes } from './routes/log.js'
import { registerProjectRoutes } from './routes/project.js'
import { registerRemoteRoutes } from './routes/remote.js'
import { registerSshRoutes } from './routes/ssh.js'
import { registerStageRoutes } from './routes/stage.js'
import { registerStatusRoutes } from './routes/status.js'

const server = Fastify({ logger: true })
const isDev = process.argv.includes('--dev')
const execDir = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd()
const distWinConfig = path.join(execDir, 'vite.config.json')
const packaged = !isDev && fs.existsSync(distWinConfig)
const projectRoot = packaged ? execDir : path.resolve(import.meta.dirname, '../..')

server.setErrorHandler<FastifyError>((error, request, reply) => {
  if (error instanceof GitError) {
    request.log.warn({ command: error.command, exitCode: error.exitCode }, 'git command failed')
    return reply.code(400).send({ ok: false, error: error.toJSON() })
  }
  if (error instanceof PathError || error instanceof HttpError) {
    return reply.code(error.statusCode ?? 400).send({ ok: false, error: { message: error.message } })
  }
  request.log.error(error)
  const statusCode = typeof error.statusCode === 'number' ? error.statusCode : 500
  return reply.code(statusCode).send({ ok: false, error: { message: error.message } })
})

await server.register(FastifyVite, {
  root: projectRoot,
  distDir: packaged ? path.join(execDir, 'vite.config.json') : '',
  dev: isDev,
  spa: true,
})

registerApiGit(server)
registerProjectRoutes(server)
registerStatusRoutes(server)
registerStageRoutes(server)
registerBranchRoutes(server)
registerCommitRoutes(server)
registerLogRoutes(server)
registerRemoteRoutes(server)
registerSshRoutes(server)
registerCommandLogRoutes(server)

server.get('/', (_req, reply) => {
  return reply.html()
})

await server.vite.ready()
await server.listen({ port: 1576, host: '0.0.0.0' })

if (process.argv.includes('--quick-test')) {
  setTimeout(async () => {
    server.log.info('Quick test: shutting down')
    await server.close()
  }, 5000)
}
