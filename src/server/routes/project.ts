import fs from 'node:fs/promises'
import path from 'node:path'
import { execa } from 'execa'
import type { FastifyInstance } from 'fastify'
import { HttpError } from '../lib/errors.js'
import { listDirs, listRoots, scanGitRepos } from '../lib/fs-browse.js'
import { runGit } from '../lib/git.js'
import { ok } from '../lib/http.js'
import { resolveSafe } from '../lib/paths.js'
import { parseRemoteWebUrl } from '../lib/remote-web.js'
import { loadProjects, resolveProject, saveProjects, selectProject, type ProjectSetting } from '../lib/settings.js'
import { readStatus } from '../lib/status.js'

function normalizeProjectKey(target: string): string {
  const resolved = path.resolve(target)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function uniqueProjectName(repoPath: string, usedNames: Set<string>): string {
  const baseName = path.basename(repoPath) || repoPath
  if (!usedNames.has(baseName)) return baseName
  const parentName = path.basename(path.dirname(repoPath))
  const withParent = parentName ? `${parentName}/${baseName}` : baseName
  if (!usedNames.has(withParent)) return withParent
  let index = 2
  while (usedNames.has(`${baseName} (${index})`)) index++
  return `${baseName} (${index})`
}

async function openInFileManager(target: string, selectFile = false): Promise<void> {
  if (process.platform === 'win32') {
    const args = selectFile ? [`/select,${target}`] : [target]
    await execa('explorer.exe', args, { reject: false, timeout: 5000 })
    return
  }
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open'
  await execa(command, [target], { reject: false, timeout: 5000 })
}

function registerProjectCrudRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { project?: string } }>('/api/project/pwd', (request) => {
    return ok({ path: resolveProject(request.query.project).projectPath })
  })

  server.post<{ Body: { project: string } }>(
    '/api/project/select',
    {
      schema: {
        body: {
          type: 'object',
          properties: { project: { type: 'string', minLength: 1 } },
          required: ['project'],
          additionalProperties: false,
        },
      },
    },
    (request, reply) => {
      const project = selectProject(request.body.project)
      if (!project) {
        return reply.code(404).send({ ok: false, error: { message: `Unknown project: ${request.body.project}` } })
      }
      return ok(project)
    },
  )

  server.post<{ Body: { path: string; name?: string } }>(
    '/api/project/add',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            path: { type: 'string', minLength: 1 },
            name: { type: 'string' },
          },
          required: ['path'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const projectPath = path.resolve(request.body.path)
      const stat = await fs.stat(projectPath).catch(() => null)
      if (!stat?.isDirectory()) throw new HttpError(400, `Not a directory: ${projectPath}`)
      const check = await runGit(['rev-parse', '--git-dir'], { cwd: projectPath, allowFailure: true })
      if (check.exitCode !== 0) throw new HttpError(400, `Not a git repository: ${projectPath}`)

      const projects = loadProjects()
      const name = request.body.name?.trim() || path.basename(projectPath)
      if (projects.some((project) => project.name === name)) {
        throw new HttpError(409, `Project already exists: ${name}`)
      }
      const project: ProjectSetting = {
        name,
        projectPath,
        selected: projects.length === 0,
        tags: [],
        languages: [],
        lang: 'zh_CN',
        addedAt: new Date().toISOString(),
      }
      projects.push(project)
      saveProjects(projects)
      return ok(project)
    },
  )
}

function registerProjectFsRoutes(server: FastifyInstance) {
  server.get('/api/project/fs/roots', async () => {
    return ok(await listRoots())
  })

  server.get<{ Querystring: { path?: string } }>('/api/project/fs/dirs', async (request) => {
    return ok(await listDirs(request.query.path))
  })

  server.post<{ Body: { path: string; maxDepth?: number } }>(
    '/api/project/scan',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            path: { type: 'string', minLength: 1 },
            maxDepth: { type: 'integer', minimum: 1, maximum: 8 },
          },
          required: ['path'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const scannedPath = path.resolve(request.body.path)
      const repoPaths = await scanGitRepos(scannedPath, request.body.maxDepth)
      const projects = loadProjects()
      const existingPaths = new Set(projects.map((item) => normalizeProjectKey(item.projectPath)))
      const usedNames = new Set(projects.map((item) => item.name))
      const added: ProjectSetting[] = []
      let skippedCount = 0

      for (const repoPath of repoPaths) {
        const key = normalizeProjectKey(repoPath)
        if (existingPaths.has(key)) {
          skippedCount++
          continue
        }
        existingPaths.add(key)
        const name = uniqueProjectName(repoPath, usedNames)
        usedNames.add(name)
        const entry: ProjectSetting = {
          name,
          projectPath: repoPath,
          selected: projects.length === 0 && added.length === 0,
          tags: [],
          languages: [],
          lang: 'zh_CN',
          addedAt: new Date().toISOString(),
        }
        projects.push(entry)
        added.push(entry)
      }

      if (added.length > 0) saveProjects(projects)
      return ok({ scannedPath, added, skippedCount, projects })
    },
  )
}

function registerProjectManageRoutes(server: FastifyInstance) {
  server.delete<{ Body: { name: string } }>(
    '/api/project',
    {
      schema: {
        body: {
          type: 'object',
          properties: { name: { type: 'string', minLength: 1 } },
          required: ['name'],
          additionalProperties: false,
        },
      },
    },
    (request) => {
      const projects = loadProjects()
      const index = projects.findIndex((project) => project.name === request.body.name)
      if (index === -1) throw new HttpError(404, `Unknown project: ${request.body.name}`)
      if (projects.length <= 1) throw new HttpError(400, 'Cannot remove the last project')
      const [removed] = projects.splice(index, 1)
      if (removed.selected && projects.length > 0) projects[0].selected = true
      saveProjects(projects)
      return ok({
        removed: removed.name,
        selected: projects.find((project) => project.selected)?.name ?? null,
      })
    },
  )

  server.patch<{ Body: { name: string; tags?: string[]; languages?: string[]; lang?: string } }>(
    '/api/project',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            name: { type: 'string', minLength: 1 },
            tags: { type: 'array', items: { type: 'string' } },
            languages: { type: 'array', items: { type: 'string' } },
            lang: { type: 'string' },
          },
          required: ['name'],
          additionalProperties: false,
        },
      },
    },
    (request) => {
      const projects = loadProjects()
      const project = projects.find((item) => item.name === request.body.name)
      if (!project) throw new HttpError(404, `Unknown project: ${request.body.name}`)
      if (request.body.tags) project.tags = request.body.tags
      if (request.body.languages) project.languages = request.body.languages
      if (request.body.lang) project.lang = request.body.lang
      saveProjects(projects)
      return ok(project)
    },
  )

  server.get('/api/project/list', async () => {
    const projects = loadProjects()
    const data = await Promise.all(
      projects.map(async (project) => {
        const status = await readStatus(project.projectPath).catch(() => null)
        return Object.assign(project, { status })
      }),
    )
    return ok(data)
  })

  server.get<{ Querystring: { project?: string; path?: string } }>('/api/project/ls', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const target = resolveSafe(base, request.query.path ?? '.')
    const dirents = await fs.readdir(target, { withFileTypes: true })
    const collected = await Promise.all(
      dirents.map(async (dirent) => {
        const full = path.join(target, dirent.name)
        try {
          const stat = await fs.stat(full)
          const type = stat.isDirectory() ? ('dir' as const) : ('file' as const)
          return { name: dirent.name, type, size: type === 'dir' ? 0 : stat.size, mtime: stat.mtimeMs }
        } catch {
          return null
        }
      }),
    )
    const entries = collected.filter((entry) => entry !== null)
    entries.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    return ok({ path: path.relative(base, target) || '.', entries })
  })

  server.get<{ Querystring: { project?: string; path?: string; select?: string } }>('/api/project/explorer', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const target = resolveSafe(base, request.query.path ?? '.')
    const stat = await fs.stat(target).catch(() => null)
    const selectFile = request.query.select === '1' || Boolean(stat?.isFile())
    await openInFileManager(target, selectFile)
    return ok({ path: target })
  })

  server.get<{ Querystring: { project?: string } }>('/api/project/meta', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    let remoteWeb = null
    const originRes = await runGit(['remote', 'get-url', 'origin'], { cwd: base, allowFailure: true })
    if (originRes.exitCode === 0 && originRes.stdout.trim()) {
      remoteWeb = parseRemoteWebUrl(originRes.stdout)
    } else {
      const remotesRes = await runGit(['remote'], { cwd: base, allowFailure: true })
      const firstRemote = remotesRes.stdout.split('\n')[0]?.trim()
      if (firstRemote) {
        const firstUrl = await runGit(['remote', 'get-url', firstRemote], { cwd: base, allowFailure: true })
        if (firstUrl.exitCode === 0) remoteWeb = parseRemoteWebUrl(firstUrl.stdout)
      }
    }
    return ok({ projectPath: base, platform: process.platform, remoteWeb })
  })

  server.get<{ Querystring: { project?: string; global?: string } }>('/api/config', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const args = ['config', '-l']
    if (request.query.global) args.push('--global')
    const result = await runGit(args, { cwd: base })
    const data: Record<string, string> = {}
    for (const line of result.stdout.split('\n')) {
      if (!line) continue
      const separator = line.indexOf('=')
      if (separator === -1) continue
      data[line.slice(0, separator)] = line.slice(separator + 1)
    }
    return ok(data)
  })
}

export function registerProjectRoutes(server: FastifyInstance) {
  registerProjectCrudRoutes(server)
  registerProjectFsRoutes(server)
  registerProjectManageRoutes(server)
}
