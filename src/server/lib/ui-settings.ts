import fs from 'node:fs'
import path from 'node:path'
import { settingsHome } from './settings.js'

/** Gitmoji 插入格式：短码（如 :sparkles:）或直接写入 Unicode 表情 */
export type GitmojiFormat = 'code' | 'emoji'
/** Gitmoji 插入位置：固定前置到第一行开头，或插入当前光标处 */
export type GitmojiInsertPosition = 'start' | 'cursor'
/** 图标悬停提示方式：项目统一 Tooltip 弹窗，或浏览器原生 title 属性 */
export type GitmojiTooltipMode = 'tooltip' | 'title'

/** Gitmoji 相关界面设置 */
export interface GitmojiSettings {
  format: GitmojiFormat
  insertPosition: GitmojiInsertPosition
  /** 是否自动联动 Conventional Commits 前缀（如 feat: / fix:） */
  autoPrefix: boolean
  tooltipMode: GitmojiTooltipMode
  /** 频率统计扫描的最近提交条数（范围 100 – 20000） */
  statsScanLimit: number
  /** 按频率置顶到 Grid 前面的 Gitmoji 数量（范围 3 – 30） */
  topCount: number
}

/** 历史筛选卡片（history-filter-cards）相关设置 */
export interface HistoryFilterSettings {
  /** 作者筛选卡片最多展示人数（超出折叠为“其他人”，范围 3 – 50） */
  topAuthorCount: number
  /** 启用筛选时拉取提交记录的数量上限（范围 30 – 500） */
  pageSize: number
  /** Gitmoji 筛选网格每行列数（范围 3 – 8） */
  gitmojiGridCols: number
}

/** 自定义提交信息模板 */
export interface CommitTemplate {
  id: string
  name: string
  content: string
}

/** 存储在 ~/.lyrieek-git/settings.json 的完整界面设置 */
export interface UiSettings {
  gitmoji: GitmojiSettings
  historyFilter: HistoryFilterSettings
  commitTemplates: CommitTemplate[]
}

/** 支持局部更新的设置补丁结构 */
export interface UiSettingsPatch {
  gitmoji?: Partial<GitmojiSettings>
  historyFilter?: Partial<HistoryFilterSettings>
  commitTemplates?: CommitTemplate[]
}

export const DEFAULT_UI_SETTINGS: UiSettings = {
  gitmoji: {
    format: 'code',
    insertPosition: 'start',
    autoPrefix: true,
    tooltipMode: 'tooltip',
    statsScanLimit: 3000,
    topCount: 10,
  },
  historyFilter: {
    topAuthorCount: 10,
    pageSize: 200,
    gitmojiGridCols: 5,
  },
  commitTemplates: [],
}

/** 返回 settings.json 绝对路径（与 projects.json 同目录） */
export function uiSettingsFile(): string {
  return path.join(settingsHome(), 'settings.json')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 将数值裁剪为合法整数；非有限数值时回退默认值 */
function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(Math.max(Math.trunc(value), min), max)
}

/** 校验并归一化 Gitmoji 配置项，缺失或非法字段回退到 fallback */
function normalizeGitmojiSettings(raw: unknown, fallback: GitmojiSettings): GitmojiSettings {
  if (!isRecord(raw)) return { ...fallback }
  const format: GitmojiFormat = raw.format === 'emoji' ? 'emoji' : raw.format === 'code' ? 'code' : fallback.format
  const insertPosition: GitmojiInsertPosition =
    raw.insertPosition === 'cursor' ? 'cursor' : raw.insertPosition === 'start' ? 'start' : fallback.insertPosition
  const autoPrefix = typeof raw.autoPrefix === 'boolean' ? raw.autoPrefix : fallback.autoPrefix
  const tooltipMode: GitmojiTooltipMode = raw.tooltipMode === 'title' ? 'title' : raw.tooltipMode === 'tooltip' ? 'tooltip' : fallback.tooltipMode
  const statsScanLimit = clampInt(raw.statsScanLimit, fallback.statsScanLimit, 100, 20_000)
  const topCount = clampInt(raw.topCount, fallback.topCount, 3, 30)
  return { format, insertPosition, autoPrefix, tooltipMode, statsScanLimit, topCount }
}

/** 校验并归一化历史筛选卡片配置项 */
function normalizeHistoryFilterSettings(raw: unknown, fallback: HistoryFilterSettings): HistoryFilterSettings {
  if (!isRecord(raw)) return { ...fallback }
  return {
    topAuthorCount: clampInt(raw.topAuthorCount, fallback.topAuthorCount, 3, 50),
    pageSize: clampInt(raw.pageSize, fallback.pageSize, 30, 500),
    gitmojiGridCols: clampInt(raw.gitmojiGridCols, fallback.gitmojiGridCols, 3, 8),
  }
}

/** 校验并归一化自定义提交模板列表 */
function normalizeCommitTemplates(raw: unknown, fallback: CommitTemplate[]): CommitTemplate[] {
  if (!Array.isArray(raw)) return fallback.map((item) => ({ ...item }))
  const result: CommitTemplate[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!isRecord(item)) continue
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 60) : ''
    const content = typeof item.content === 'string' ? item.content.slice(0, 4000) : ''
    if (!id || !name || !content.trim() || seen.has(id)) continue
    seen.add(id)
    result.push({ id, name, content })
    if (result.length >= 50) break
  }
  return result
}

/** 基于基准配置合并并归一化未知输入 */
export function normalizeUiSettings(raw: unknown, base: UiSettings = DEFAULT_UI_SETTINGS): UiSettings {
  if (!isRecord(raw)) {
    return {
      gitmoji: { ...base.gitmoji },
      historyFilter: { ...base.historyFilter },
      commitTemplates: base.commitTemplates.map((item) => ({ ...item })),
    }
  }
  return {
    gitmoji: normalizeGitmojiSettings(raw.gitmoji, base.gitmoji),
    historyFilter: normalizeHistoryFilterSettings(raw.historyFilter, base.historyFilter),
    commitTemplates: normalizeCommitTemplates(raw.commitTemplates, base.commitTemplates),
  }
}

/** 将界面设置写入 settings.json（自动创建父目录） */
export function saveUiSettings(settings: UiSettings): void {
  const file = uiSettingsFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
}

/** 读取 settings.json；文件不存在时写入默认配置，内容损坏时安全回退默认值 */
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

/** 局部更新界面设置并立即持久化到磁盘 */
export function updateUiSettings(patch: UiSettingsPatch): UiSettings {
  const current = loadUiSettings()
  const next = normalizeUiSettings(patch, current)
  saveUiSettings(next)
  return next
}
