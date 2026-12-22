import fs from 'node:fs'
import path from 'node:path'
import { settingsHome } from './settings.js'

export type GitmojiFormat = 'code' | 'emoji'
export type GitmojiInsertPosition = 'start' | 'cursor'
export type GitmojiTooltipMode = 'tooltip' | 'title'

export interface GitmojiSettings {
  format: GitmojiFormat
  insertPosition: GitmojiInsertPosition
  autoPrefix: boolean
  tooltipMode: GitmojiTooltipMode
}

export interface UiSettings {
  gitmoji: GitmojiSettings
}

export interface UiSettingsPatch {
  gitmoji?: Partial<GitmojiSettings>
}

export const DEFAULT_UI_SETTINGS: UiSettings = {
  gitmoji: {
    format: 'code',
    insertPosition: 'start',
    autoPrefix: false,
    tooltipMode: 'tooltip',
  },
}

export function uiSettingsFile(): string {
  return path.join(settingsHome(), 'settings.json')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeGitmojiSettings(raw: unknown, fallback: GitmojiSettings): GitmojiSettings {
  if (!isRecord(raw)) return { ...fallback }
  const format: GitmojiFormat = raw.format === 'emoji' ? 'emoji' : raw.format === 'code' ? 'code' : fallback.format
  const insertPosition: GitmojiInsertPosition =
    raw.insertPosition === 'cursor' ? 'cursor' : raw.insertPosition === 'start' ? 'start' : fallback.insertPosition
  const autoPrefix = typeof raw.autoPrefix === 'boolean' ? raw.autoPrefix : fallback.autoPrefix
  const tooltipMode: GitmojiTooltipMode = raw.tooltipMode === 'title' ? 'title' : raw.tooltipMode === 'tooltip' ? 'tooltip' : fallback.tooltipMode
  return { format, insertPosition, autoPrefix, tooltipMode }
}

export function normalizeUiSettings(raw: unknown, base: UiSettings = DEFAULT_UI_SETTINGS): UiSettings {
  if (!isRecord(raw)) {
    return { gitmoji: { ...base.gitmoji } }
  }
  return {
    gitmoji: normalizeGitmojiSettings(raw.gitmoji, base.gitmoji),
  }
}

export function saveUiSettings(settings: UiSettings): void {
  const file = uiSettingsFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
}

export function loadUiSettings(): UiSettings {
  const file = uiSettingsFile()
  if (!fs.existsSync(file)) {
    const defaults = normalizeUiSettings(DEFAULT_UI_SETTINGS)
    saveUiSettings(defaults)
    return defaults
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown
    return normalizeUiSettings(parsed, DEFAULT_UI_SETTINGS)
  } catch {
    return normalizeUiSettings(DEFAULT_UI_SETTINGS)
  }
}

export function updateUiSettings(patch: UiSettingsPatch): UiSettings {
  const current = loadUiSettings()
  const next = normalizeUiSettings(patch, current)
  saveUiSettings(next)
  return next
}
