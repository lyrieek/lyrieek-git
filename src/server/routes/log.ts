import type { FastifyInstance } from 'fastify'
import { runGit } from '../lib/git.js'
import { getGitmojiFrequencyStats } from '../lib/gitmoji-stats.js'
import { ok } from '../lib/http.js'
import { getLogFilterSummary, queryLogEntries } from '../lib/log.js'
import { resolveProject, updateProjectAuthorAliases } from '../lib/settings.js'
import { loadUiSettings } from '../lib/ui-settings.js'

function parseStringArrayQuery(raw?: string): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === 'string')
  } catch {
    return []
  }
  return []
}

export function registerLogRoutes(server: FastifyInstance) {
  server.get<{ Querystring: { project?: string; ref?: string } }>('/api/log/gitmoji-stats', async (request) => {
    const projectSetting = resolveProject(request.query.project)
    const uiSettings = loadUiSettings()
    const stats = await getGitmojiFrequencyStats(
      projectSetting.projectPath,
      request.query.ref,
      uiSettings.gitmoji.statsScanLimit,
      uiSettings.gitmoji.topCount,
    )
    return ok(stats)
  })

  server.get<{ Querystring: { project?: string; ref?: string } }>('/api/log/filters', async (request) => {
    const projectSetting = resolveProject(request.query.project)
    const uiSettings = loadUiSettings()
    const summary = await getLogFilterSummary(projectSetting.projectPath, projectSetting.authorAliases ?? {}, request.query.ref, {
      maxVisibleAuthors: uiSettings.historyFilter.topAuthorCount,
      gitmojiScanLimit: uiSettings.gitmoji.statsScanLimit,
      gitmojiTopCount: uiSettings.gitmoji.topCount,
    })
    return ok(summary)
  })

  server.put<{ Body: { project?: string; aliases: Record<string, string> } }>(
    '/api/log/author-aliases',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            project: { type: 'string' },
            aliases: {
              type: 'object',
              additionalProperties: { type: 'string' },
            },
          },
          required: ['aliases'],
          additionalProperties: false,
        },
      },
    },
    (request) => {
      const saved = updateProjectAuthorAliases(request.body.project, request.body.aliases)
      return ok({ authorAliases: saved })
    },
  )

  server.get<{
    Querystring: {
      project?: string
      size?: string
      skip?: string
      ref?: string
      since?: string
      until?: string
      authors?: string
      topAuthors?: string
      gitmojis?: string
    }
  }>('/api/log', async (request) => {
    const projectSetting = resolveProject(request.query.project)
    const size = Math.min(Math.max(Number(request.query.size) || 30, 1), 500)
    const skip = Math.max(Number(request.query.skip) || 0, 0)
    const selectedAuthors = parseStringArrayQuery(request.query.authors)
    const topAuthors = new Set(parseStringArrayQuery(request.query.topAuthors))
    const selectedGitmojis = new Set(parseStringArrayQuery(request.query.gitmojis).map((code) => code.toLowerCase()))
    const entries = await queryLogEntries(projectSetting.projectPath, projectSetting.authorAliases ?? {}, {
      size,
      skip,
      ref: request.query.ref,
      since: request.query.since,
      until: request.query.until,
      selectedAuthors,
      topAuthors,
      selectedGitmojis,
    })
    return ok(entries)
  })

  server.get<{ Querystring: { project?: string; max?: string } }>('/api/graph', async (request) => {
    const base = resolveProject(request.query.project).projectPath
    const max = Math.min(Math.max(Number(request.query.max) || 100, 1), 500)
    const result = await runGit(['log', '--graph', '--oneline', '--decorate', '--all', '--no-color', '-n', String(max)], {
      cwd: base,
      allowFailure: true,
    })
    return ok({ graph: result.exitCode === 0 ? result.stdout : '' })
  })
}
