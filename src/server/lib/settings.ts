import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { HttpError } from './errors.js'

export interface ProjectSetting {
  name: string
  projectPath: string
  selected: boolean
  tags: string[]
  languages: string[]
  lang: string
  addedAt?: string
}

const DEFAULT_HOME = path.join(os.homedir(), '.lyrieek-git')

function homeDir(): string {
  return process.env.LYRIEEK_GIT_HOME ? path.resolve(process.env.LYRIEEK_GIT_HOME) : DEFAULT_HOME
}

export function settingsHome(): string {
  return homeDir()
}

function settingsFile(): string {
  return path.join(homeDir(), 'projects.json')
}

function defaultProjects(): ProjectSetting[] {
  const cwd = process.cwd()
  return [
    {
      name: path.basename(cwd) || 'lyrieek-git',
      projectPath: cwd,
      selected: true,
      tags: [],
      languages: ['react'],
      lang: 'zh_CN',
      addedAt: new Date().toISOString(),
    },
  ]
}

export function saveProjects(projects: ProjectSetting[]): void {
  const file = settingsFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(projects, null, 2)}\n`, 'utf8')
}

export function loadProjects(): ProjectSetting[] {
  const file = settingsFile()
  if (!fs.existsSync(file)) {
    const projects = defaultProjects()
    saveProjects(projects)
    return projects
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as ProjectSetting[]
    if (!Array.isArray(parsed) || parsed.length === 0) return defaultProjects()
    return parsed
  } catch {
    return defaultProjects()
  }
}

export function getActiveProject(): ProjectSetting {
  const projects = loadProjects()
  return projects.find((project) => project.selected) ?? projects[0]
}

export function resolveProject(name?: string): ProjectSetting {
  if (!name) return getActiveProject()
  const projects = loadProjects()
  const found = projects.find((project) => project.name === name)
  if (!found) throw new HttpError(404, `Unknown project: ${name}`)
  return found
}

export function selectProject(name: string): ProjectSetting | null {
  const projects = loadProjects()
  let found: ProjectSetting | null = null
  for (const project of projects) {
    project.selected = project.name === name
    if (project.selected) found = project
  }
  if (!found) return null
  saveProjects(projects)
  return found
}
