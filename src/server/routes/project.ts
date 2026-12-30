import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execa } from 'execa'
import type { FastifyInstance } from 'fastify'
import { HttpError } from '../lib/errors.js'
import { listDirs, listRoots, scanGitRepos } from '../lib/fs-browse.js'
import { runGit } from '../lib/git.js'
import { listGitEnvEntries } from '../lib/git-env.js'
import { ok } from '../lib/http.js'
import { resolveSafe } from '../lib/paths.js'
import { findProjectIcon } from '../lib/project-icon.js'
import { parseRemoteWebUrl } from '../lib/remote-web.js'
import { promoteCommitConfigToGlobal, readRepoStatusExtras, type CommitConfigKey } from '../lib/repo-meta.js'
import { readRepoSize } from '../lib/repo-size.js'
import { readRepoStats } from '../lib/repo-stats.js'
import { loadProjects, resolveProject, saveProjects, selectProject, type ProjectSetting } from '../lib/settings.js'
import { loadUiSettings, uiSettingsFile, updateUiSettings, type UiSettingsPatch } from '../lib/ui-settings.js'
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
    const exists = selectFile ? Boolean(await fs.stat(target).catch(() => null)) : false
    const args = exists ? ['/select,', target] : [selectFile ? path.dirname(target) : target]
    await execa('explorer.exe', args, { reject: false, timeout: 5000, windowsHide: false })
    return
  }
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open'
  const dirTarget = selectFile ? path.dirname(target) : target
  await execa(command, [dirTarget], { reject: false, timeout: 5000 })
}

function parseGitConfigOutput(stdout: string): Record<string, string> {
  const data: Record<string, string> = {}
  for (const line of stdout.split('\n')) {
    if (!line) continue
    const separator = line.indexOf('=')
    if (separator === -1) continue
    data[line.slice(0, separator)] = line.slice(separator + 1)
  }
  return data
}

async function resolveConfigFilePath(base: string, scope: 'local' | 'global'): Promise<string> {
  if (scope === 'global') return path.join(os.homedir(), '.gitconfig')
  const res = await runGit(['rev-parse', '--git-path', 'config'], { cwd: base, allowFailure: true })
  const raw = res.exitCode === 0 ? res.stdout.trim() : ''
  return raw ? path.resolve(base, raw) : path.join(base, '.git', 'config')
}

function registerProjectCrudRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { project?: string } }>('/api/project/pwd', (request) => {
    return ok({ path: resolveProject(request.query.project).projectPath })
  })

  server.get<{ Querystring: { project?: string } }>('/api/project/size', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    return ok(await readRepoSize(base))
  })

  server.get<{ Querystring: { project?: string; trackedOnly?: string } }>('/api/project/stats', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const trackedOnly = request.query.trackedOnly !== 'false' && request.query.trackedOnly !== '0'
    return ok(await readRepoStats(base, { trackedOnly }))
  })

  server.get<{ Querystring: { project?: string } }>('/api/project/extras', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    return ok(await readRepoStatusExtras(base))
  })

  server.post<{ Body: { project?: string; key: CommitConfigKey } }>(
    '/api/project/config/promote-global',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            key: { type: 'string', enum: ['commit.gpgsign', 'commit.signoff'] },
          },
          required: ['key'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      await promoteCommitConfigToGlobal(base, request.body.key)
      return ok(await readRepoStatusExtras(base))
    },
  )

  server.get<{ Querystring: { project?: string } }>('/api/project/icon', async (request, reply) => {
    const base = resolveProject(request.query.project).projectPath
    const icon = await findProjectIcon(base)
    if (!icon) return reply.code(404).send()
    const content = await fs.readFile(icon.filePath)
    return reply.header('Content-Type', icon.contentType).header('Cache-Control', 'no-cache').send(content)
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
        const stat = await fs.stat(project.projectPath).catch(() => null)
        const exists = Boolean(stat?.isDirectory())
        if (!exists) return Object.assign(project, { exists, hasIcon: false, status: null })
        const [status, icon] = await Promise.all([readStatus(project.projectPath).catch(() => null), findProjectIcon(project.projectPath)])
        return Object.assign(project, { exists, hasIcon: Boolean(icon), status })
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
}

function registerGitConfigRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { project?: string; global?: string; scope?: string } }>('/api/config', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const args = ['config', '-l']
    if (request.query.scope === 'local') args.push('--local')
    else if (request.query.scope === 'global' || request.query.global) args.push('--global')
    const result = await runGit(args, { cwd: base, allowFailure: true })
    return ok(result.exitCode === 0 ? parseGitConfigOutput(result.stdout) : {})
  })

  server.get<{ Querystring: { project?: string } }>('/api/config/groups', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const [localRes, globalRes, localPath, globalPath] = await Promise.all([
      runGit(['config', '-l', '--local'], { cwd: base, allowFailure: true }),
      runGit(['config', '-l', '--global'], { cwd: base, allowFailure: true }),
      resolveConfigFilePath(base, 'local'),
      resolveConfigFilePath(base, 'global'),
    ])
    return ok({
      platform: process.platform,
      local: {
        path: localPath,
        entries: localRes.exitCode === 0 ? parseGitConfigOutput(localRes.stdout) : {},
      },
      global: {
        path: globalPath,
        entries: globalRes.exitCode === 0 ? parseGitConfigOutput(globalRes.stdout) : {},
      },
    })
  })

  server.get<{ Querystring: { project?: string; scope?: string } }>('/api/config/explorer', async (request) => {
    const scope = request.query.scope === 'global' ? 'global' : 'local'
    const base = resolveProject(request.query.project).projectPath
    const target = await resolveConfigFilePath(base, scope)
    await openInFileManager(target, true)
    return ok({ path: target })
  })

  server.post<{ Body: { project?: string; scope: 'local' | 'global'; key: string; value: string } }>(
    '/api/config/set',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            scope: { type: 'string', enum: ['local', 'global'] },
            key: { type: 'string', minLength: 1 },
            value: { type: 'string' },
          },
          required: ['scope', 'key', 'value'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const key = request.body.key.trim()
      if (!key) throw new HttpError(400, 'Config key is required')
      await runGit(['config', `--${request.body.scope}`, key, request.body.value], { cwd: base })
      return ok({ scope: request.body.scope, key, value: request.body.value })
    },
  )

  server.post<{ Body: { project?: string; scope: 'local' | 'global'; key: string } }>(
    '/api/config/unset',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            scope: { type: 'string', enum: ['local', 'global'] },
            key: { type: 'string', minLength: 1 },
          },
          required: ['scope', 'key'],
          additionalProperties: false,
        },
      },
    },
    async (request) => {
      const base = resolveProject(request.body.project).projectPath
      const key = request.body.key.trim()
      if (!key) throw new HttpError(400, 'Config key is required')
      await runGit(['config', `--${request.body.scope}`, '--unset', key], { cwd: base })
      return ok({ scope: request.body.scope, key })
    },
  )
}

function registerConfigEnvRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { project?: string } }>('/api/config/env', (request) => {
    const base = resolveProject(request.query.project).projectPath
    return ok({ items: listGitEnvEntries(base) })
  })

  server.post<{ Body: { key: string; value: string } }>(
    '/api/config/env/set',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            key: { type: 'string', minLength: 1 },
            value: { type: 'string' },
          },
          required: ['key', 'value'],
          additionalProperties: false,
        },
      },
    },
    (request) => {
      const key = request.body.key.trim()
      if (!/^[A-Z0-9_]+$/iu.test(key)) throw new HttpError(400, 'Invalid environment variable name')
      process.env[key] = request.body.value
      return ok({ key, value: request.body.value })
    },
  )

  server.post<{ Body: { key: string } }>(
    '/api/config/env/unset',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            key: { type: 'string', minLength: 1 },
          },
          required: ['key'],
          additionalProperties: false,
        },
      },
    },
    (request) => {
      const key = request.body.key.trim()
      if (!/^[A-Z0-9_]+$/iu.test(key)) throw new HttpError(400, 'Invalid environment variable name')
      Reflect.deleteProperty(process.env, key)
      return ok({ key })
    },
  )
}

function registerUiSettingsRoutes(server: FastifyInstance) {
  server.get('/api/settings/ui', () => {
    return ok({
      path: uiSettingsFile(),
      platform: process.platform,
      settings: loadUiSettings(),
    })
  })

  // 确保 settings.json 已生成后再在文件管理器中定位
  server.get('/api/settings/ui/explorer', async () => {
    const target = uiSettingsFile()
    loadUiSettings()
    await openInFileManager(target, true)
    return ok({ path: target })
  })

  // 局部更新界面偏好（Gitmoji 与历史筛选卡片参数），严格校验取值范围
  server.post<{ Body: UiSettingsPatch }>(
    '/api/settings/ui',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            gitmoji: {
              type: 'object',
              properties: {
                format: { type: 'string', enum: ['code', 'emoji'] },
                insertPosition: { type: 'string', enum: ['start', 'cursor'] },
                autoPrefix: { type: 'boolean' },
                tooltipMode: { type: 'string', enum: ['tooltip', 'title'] },
                statsScanLimit: { type: 'integer', minimum: 100, maximum: 20_000 },
                topCount: { type: 'integer', minimum: 3, maximum: 30 },
              },
              additionalProperties: false,
            },
            historyFilter: {
              type: 'object',
              properties: {
                topAuthorCount: { type: 'integer', minimum: 3, maximum: 50 },
                pageSize: { type: 'integer', minimum: 30, maximum: 500 },
                gitmojiGridCols: { type: 'integer', minimum: 3, maximum: 8 },
              },
              additionalProperties: false,
            },
            commitTemplates: {
              type: 'array',
              maxItems: 50,
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', minLength: 1, maxLength: 80 },
                  name: { type: 'string', minLength: 1, maxLength: 60 },
                  content: { type: 'string', minLength: 1, maxLength: 4000 },
                },
                required: ['id', 'name', 'content'],
                additionalProperties: false,
              },
            },
          },
          additionalProperties: false,
        },
      },
    },
    (request) => {
      const settings = updateUiSettings(request.body)
      return ok({
        path: uiSettingsFile(),
        platform: process.platform,
        settings,
      })
    },
  )
}

export function registerProjectRoutes(server: FastifyInstance) {
  registerProjectCrudRoutes(server)
  registerProjectFsRoutes(server)
  registerProjectManageRoutes(server)
  registerGitConfigRoutes(server)
  registerConfigEnvRoutes(server)
  registerUiSettingsRoutes(server)
}
