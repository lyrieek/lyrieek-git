import type { GitmojiFormat, GitmojiInsertPosition } from '../../types'

export interface GitmojiEntry {
  emoji: string
  code: string
  label: string
  description: string
  keywords: string[]
  prefix?: string
}

export type CommitMessageSegment = { type: 'text'; value: string } | { type: 'gitmoji'; entry: GitmojiEntry; raw: string }

export const GITMOJI_LIST: readonly GitmojiEntry[] = [
  {
    emoji: '🎨',
    code: ':art:',
    label: '代码结构/格式',
    description: 'Improve structure / format of the code.',
    keywords: ['style', 'format', 'structure'],
    prefix: 'refactor',
  },
  { emoji: '⚡️', code: ':zap:', label: '性能优化', description: 'Improve performance.', keywords: ['perf', 'performance', 'speed'], prefix: 'perf' },
  {
    emoji: '🔥',
    code: ':fire:',
    label: '删除代码或文件',
    description: 'Remove code or files.',
    keywords: ['remove', 'delete', 'prune', 'clean'],
    prefix: 'chore',
  },
  { emoji: '🐛', code: ':bug:', label: '修复 Bug', description: 'Fix a bug.', keywords: ['fix', 'bug', 'bugfix'], prefix: 'fix' },
  { emoji: '🚑️', code: ':ambulance:', label: '紧急热修复', description: 'Critical hotfix.', keywords: ['hotfix', 'fix', 'critical'], prefix: 'fix' },
  { emoji: '✨', code: ':sparkles:', label: '新功能', description: 'Introduce new features.', keywords: ['feat', 'feature', 'new'], prefix: 'feat' },
  {
    emoji: '📝',
    code: ':memo:',
    label: '文档变更',
    description: 'Add or update documentation.',
    keywords: ['docs', 'doc', 'readme', 'documentation'],
    prefix: 'docs',
  },
  { emoji: '🚀', code: ':rocket:', label: '部署发布', description: 'Deploy stuff.', keywords: ['deploy', 'ship', 'release'] },
  {
    emoji: '💄',
    code: ':lipstick:',
    label: 'UI 与样式',
    description: 'Add or update the UI and style files.',
    keywords: ['ui', 'css', 'style', 'design'],
    prefix: 'style',
  },
  { emoji: '🎉', code: ':tada:', label: '项目初始化', description: 'Begin a project.', keywords: ['init', 'initial', 'begin'] },
  {
    emoji: '✅',
    code: ':white_check_mark:',
    label: '测试相关',
    description: 'Add, update, or pass tests.',
    keywords: ['test', 'tests', 'pass'],
    prefix: 'test',
  },
  {
    emoji: '🔒️',
    code: ':lock:',
    label: '安全与隐私修复',
    description: 'Fix security or privacy issues.',
    keywords: ['security', 'privacy', 'fix'],
    prefix: 'fix',
  },
  {
    emoji: '🔐',
    code: ':closed_lock_with_key:',
    label: '密钥/凭据管理',
    description: 'Add or update secrets.',
    keywords: ['secrets', 'key', 'env', 'auth'],
  },
  {
    emoji: '🔖',
    code: ':bookmark:',
    label: '版本/标签发布',
    description: 'Release / Version tags.',
    keywords: ['release', 'version', 'tag', 'bump'],
    prefix: 'chore',
  },
  {
    emoji: '🚨',
    code: ':rotating_light:',
    label: '修复 Lint/警告',
    description: 'Fix compiler / linter warnings.',
    keywords: ['lint', 'warning', 'oxlint', 'eslint'],
    prefix: 'fix',
  },
  { emoji: '🚧', code: ':construction:', label: '进行中 (WIP)', description: 'Work in progress.', keywords: ['wip', 'progress', 'draft'] },
  { emoji: '💚', code: ':green_heart:', label: '修复 CI 构建', description: 'Fix CI Build.', keywords: ['ci', 'fix', 'build'], prefix: 'ci' },
  {
    emoji: '⬇️',
    code: ':arrow_down:',
    label: '降级依赖',
    description: 'Downgrade dependencies.',
    keywords: ['deps', 'downgrade', 'chore'],
    prefix: 'build',
  },
  {
    emoji: '⬆️',
    code: ':arrow_up:',
    label: '升级依赖',
    description: 'Upgrade dependencies.',
    keywords: ['deps', 'upgrade', 'bump', 'chore'],
    prefix: 'build',
  },
  {
    emoji: '📌',
    code: ':pushpin:',
    label: '固定依赖版本',
    description: 'Pin dependencies to specific versions.',
    keywords: ['deps', 'pin', 'version'],
    prefix: 'build',
  },
  {
    emoji: '👷',
    code: ':construction_worker:',
    label: 'CI 构建系统',
    description: 'Add or update CI build system.',
    keywords: ['ci', 'workflow', 'pipeline', 'github'],
    prefix: 'ci',
  },
  {
    emoji: '📈',
    code: ':chart_with_upwards_trend:',
    label: '埋点与统计',
    description: 'Add or update analytics or track code.',
    keywords: ['analytics', 'track', 'metrics'],
  },
  { emoji: '♻️', code: ':recycle:', label: '代码重构', description: 'Refactor code.', keywords: ['refactor', 'clean'], prefix: 'refactor' },
  {
    emoji: '➕',
    code: ':heavy_plus_sign:',
    label: '添加依赖',
    description: 'Add a dependency.',
    keywords: ['deps', 'add', 'install'],
    prefix: 'build',
  },
  {
    emoji: '➖',
    code: ':heavy_minus_sign:',
    label: '移除依赖',
    description: 'Remove a dependency.',
    keywords: ['deps', 'remove', 'uninstall'],
    prefix: 'build',
  },
  {
    emoji: '🔧',
    code: ':wrench:',
    label: '修改配置文件',
    description: 'Add or update configuration files.',
    keywords: ['config', 'chore', 'settings'],
    prefix: 'chore',
  },
  {
    emoji: '🔨',
    code: ':hammer:',
    label: '开发脚本/工具',
    description: 'Add or update development scripts.',
    keywords: ['build', 'script', 'tooling', 'chore'],
    prefix: 'build',
  },
  {
    emoji: '🌐',
    code: ':globe_with_meridians:',
    label: '国际化/本地化',
    description: 'Internationalization and localization.',
    keywords: ['i18n', 'l10n', 'locale', 'translate'],
  },
  { emoji: '✏️', code: ':pencil2:', label: '修正拼写错误', description: 'Fix typos.', keywords: ['typo', 'fix', 'spelling'], prefix: 'fix' },
  {
    emoji: '💩',
    code: ':poop:',
    label: '待改进的临时代码',
    description: 'Write bad code that needs to be improved.',
    keywords: ['hack', 'temp', 'todo'],
  },
  { emoji: '⏪️', code: ':rewind:', label: '回滚变更', description: 'Revert changes.', keywords: ['revert', 'rollback', 'undo'], prefix: 'revert' },
  { emoji: '🔀', code: ':twisted_rightwards_arrows:', label: '合并分支', description: 'Merge branches.', keywords: ['merge', 'branch'] },
  {
    emoji: '📦️',
    code: ':package:',
    label: '编译产物/打包',
    description: 'Add or update compiled files or packages.',
    keywords: ['build', 'package', 'dist', 'bundle'],
    prefix: 'build',
  },
  {
    emoji: '👽️',
    code: ':alien:',
    label: '适配外部 API',
    description: 'Update code due to external API changes.',
    keywords: ['api', 'external', 'compat'],
  },
  {
    emoji: '🚚',
    code: ':truck:',
    label: '移动/重命名文件',
    description: 'Move or rename resources.',
    keywords: ['move', 'rename', 'file', 'path'],
    prefix: 'chore',
  },
  {
    emoji: '📄',
    code: ':page_facing_up:',
    label: '许可证变更',
    description: 'Add or update license.',
    keywords: ['license', 'legal'],
    prefix: 'chore',
  },
  { emoji: '💥', code: ':boom:', label: '破坏性变更', description: 'Introduce breaking changes.', keywords: ['breaking', 'major'] },
  {
    emoji: '🍱',
    code: ':bento:',
    label: '静态资源变更',
    description: 'Add or update assets.',
    keywords: ['assets', 'image', 'icon', 'media'],
    prefix: 'chore',
  },
  { emoji: '♿️', code: ':wheelchair:', label: '无障碍访问', description: 'Improve accessibility.', keywords: ['a11y', 'accessibility', 'aria'] },
  {
    emoji: '💡',
    code: ':bulb:',
    label: '源码注释',
    description: 'Add or update comments in source code.',
    keywords: ['comment', 'docs', 'note'],
    prefix: 'docs',
  },
  { emoji: '🍻', code: ':beers:', label: '随性代码', description: 'Write code drunkenly.', keywords: ['fun', 'drunk'] },
  {
    emoji: '💬',
    code: ':speech_balloon:',
    label: '更新文案/提示',
    description: 'Add or update text and literals.',
    keywords: ['text', 'copy', 'i18n', 'wording'],
  },
  {
    emoji: '🗃️',
    code: ':card_file_box:',
    label: '数据库相关变更',
    description: 'Perform database related changes.',
    keywords: ['db', 'database', 'sql', 'migration'],
  },
  { emoji: '🔊', code: ':loud_sound:', label: '添加/更新日志', description: 'Add or update logs.', keywords: ['log', 'logging', 'debug'] },
  { emoji: '🔇', code: ':mute:', label: '移除日志', description: 'Remove logs.', keywords: ['log', 'remove', 'quiet'] },
  {
    emoji: '👥',
    code: ':busts_in_silhouette:',
    label: '贡献者信息',
    description: 'Add or update contributor(s).',
    keywords: ['contributor', 'author', 'docs'],
    prefix: 'docs',
  },
  {
    emoji: '🚸',
    code: ':children_crossing:',
    label: '改善用户体验',
    description: 'Improve user experience / usability.',
    keywords: ['ux', 'usability', 'ui'],
  },
  {
    emoji: '🏗️',
    code: ':building_construction:',
    label: '架构调整',
    description: 'Make architectural changes.',
    keywords: ['arch', 'architecture', 'refactor'],
    prefix: 'refactor',
  },
  {
    emoji: '📱',
    code: ':iphone:',
    label: '响应式/移动端适配',
    description: 'Work on responsive design.',
    keywords: ['mobile', 'responsive', 'layout'],
    prefix: 'style',
  },
  { emoji: '🤡', code: ':clown_face:', label: 'Mock 数据', description: 'Mock things.', keywords: ['mock', 'stub', 'test'], prefix: 'test' },
  { emoji: '🥚', code: ':egg:', label: '彩蛋', description: 'Add or update an easter egg.', keywords: ['egg', 'fun'] },
  {
    emoji: '🙈',
    code: ':see_no_evil:',
    label: '更新 .gitignore',
    description: 'Add or update a .gitignore file.',
    keywords: ['gitignore', 'ignore', 'git'],
    prefix: 'chore',
  },
  { emoji: '📸', code: ':camera_flash:', label: '测试快照', description: 'Add or update snapshots.', keywords: ['snapshot', 'test'], prefix: 'test' },
  { emoji: '⚗️', code: ':alembic:', label: '实验性改动', description: 'Perform experiments.', keywords: ['experiment', 'poc', 'try'] },
  { emoji: '🔍️', code: ':mag:', label: 'SEO 优化', description: 'Improve SEO.', keywords: ['seo', 'search'] },
  { emoji: '🏷️', code: ':label:', label: '类型定义变更', description: 'Add or update types.', keywords: ['types', 'ts', 'typescript', 'type'] },
  { emoji: '🌱', code: ':seedling:', label: '种子数据', description: 'Add or update seed files.', keywords: ['seed', 'data'] },
  {
    emoji: '🚩',
    code: ':triangular_flag_on_post:',
    label: '特性开关',
    description: 'Add, update, or remove feature flags.',
    keywords: ['flag', 'feature', 'toggle'],
  },
  { emoji: '🥅', code: ':goal_net:', label: '捕获异常/错误', description: 'Catch errors.', keywords: ['error', 'catch', 'exception'], prefix: 'fix' },
  {
    emoji: '💫',
    code: ':dizzy:',
    label: '动画与过渡',
    description: 'Add or update animations and transitions.',
    keywords: ['animation', 'transition', 'motion'],
    prefix: 'style',
  },
  {
    emoji: '🗑️',
    code: ':wastebasket:',
    label: '废弃代码清理',
    description: 'Deprecate code that needs to be cleaned up.',
    keywords: ['deprecate', 'cleanup', 'remove'],
    prefix: 'chore',
  },
  {
    emoji: '🛂',
    code: ':passport_control:',
    label: '权限/授权相关',
    description: 'Work on code related to authorization, roles and permissions.',
    keywords: ['auth', 'role', 'permission'],
  },
  {
    emoji: '🩹',
    code: ':adhesive_bandage:',
    label: '简单小修复',
    description: 'Simple fix for a non-critical issue.',
    keywords: ['fix', 'patch', 'minor'],
    prefix: 'fix',
  },
  {
    emoji: '🧐',
    code: ':monocle_face:',
    label: '数据探索/排查',
    description: 'Data exploration / inspection.',
    keywords: ['inspect', 'data', 'explore'],
  },
  { emoji: '⚰️', code: ':coffin:', label: '删除死代码', description: 'Remove dead code.', keywords: ['dead', 'remove', 'cleanup'], prefix: 'chore' },
  { emoji: '🧪', code: ':test_tube:', label: '添加失败测试', description: 'Add a failing test.', keywords: ['test', 'tdd'], prefix: 'test' },
  { emoji: '👔', code: ':necktie:', label: '业务逻辑变更', description: 'Add or update business logic.', keywords: ['business', 'logic', 'rule'] },
  { emoji: '🩺', code: ':stethoscope:', label: '健康检查', description: 'Add or update healthcheck.', keywords: ['health', 'check', 'monitor'] },
  {
    emoji: '🧱',
    code: ':bricks:',
    label: '基础设施变更',
    description: 'Infrastructure related changes.',
    keywords: ['infra', 'devops', 'docker'],
    prefix: 'build',
  },
  {
    emoji: '🧑‍💻',
    code: ':technologist:',
    label: '开发体验 (DX)',
    description: 'Improve developer experience.',
    keywords: ['dx', 'dev', 'experience'],
    prefix: 'chore',
  },
  {
    emoji: '💸',
    code: ':money_with_wings:',
    label: '赞助/费用相关',
    description: 'Add sponsorships or money related infrastructure.',
    keywords: ['sponsor', 'billing', 'money'],
  },
  {
    emoji: '🧵',
    code: ':thread:',
    label: '多线程/并发',
    description: 'Add or update code related to multithreading or concurrency.',
    keywords: ['thread', 'concurrency', 'async'],
  },
  {
    emoji: '🦺',
    code: ':safety_vest:',
    label: '参数校验',
    description: 'Add or update code related to validation.',
    keywords: ['validation', 'schema', 'check'],
  },
  { emoji: '✈️', code: ':airplane:', label: '离线支持', description: 'Improve offline support.', keywords: ['offline', 'pwa', 'cache'] },
]

export const FREQUENT_GITMOJI_CODES: readonly string[] = [
  ':sparkles:',
  ':bug:',
  ':recycle:',
  ':truck:',
  ':lipstick:',
  ':memo:',
  ':zap:',
  ':white_check_mark:',
  ':wrench:',
  ':construction:',
  ':bookmark:',
  ':fire:',
  ':heavy_plus_sign:',
  ':heavy_minus_sign:',
  ':arrow_up:',
  ':construction_worker:',
]

export const GITMOJI_BY_CODE: ReadonlyMap<string, GitmojiEntry> = new Map(GITMOJI_LIST.map((entry) => [entry.code, entry]))

const SHORTCODE_PATTERN = /:[a-z0-9_+-]+:/giu
const KNOWN_EMOJI_SET: ReadonlySet<string> = new Set(GITMOJI_LIST.map((entry) => entry.emoji))
const CONVENTIONAL_PREFIX_PATTERN = /^[a-z]+(?:\([^)\r\n]*\))?!?:/iu

const RECENT_STORAGE_KEY = 'lyrieek-git-gitmoji-recent'
const MAX_RECENT_ITEMS = 8

export function parseCommitMessageSegments(text: string): CommitMessageSegment[] {
  if (!text.includes(':')) return [{ type: 'text', value: text }]

  const segments: CommitMessageSegment[] = []
  let lastIndex = 0
  SHORTCODE_PATTERN.lastIndex = 0

  for (const match of text.matchAll(SHORTCODE_PATTERN)) {
    const index = match.index ?? 0
    const raw = match[0]
    const entry = GITMOJI_BY_CODE.get(raw.toLowerCase())
    if (!entry) continue

    if (index > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, index) })
    }
    segments.push({ type: 'gitmoji', entry, raw })
    lastIndex = index + raw.length
  }

  if (segments.length === 0) return [{ type: 'text', value: text }]
  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) })
  }
  return segments
}

export function filterGitmojis(query: string): GitmojiEntry[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return [...GITMOJI_LIST]
  const stripped = normalized.replaceAll(':', '')

  return GITMOJI_LIST.filter((entry) => {
    if (entry.emoji.includes(normalized)) return true
    if (entry.code.toLowerCase().includes(normalized)) return true
    if (stripped && entry.code.toLowerCase().includes(stripped)) return true
    if (entry.label.toLowerCase().includes(normalized)) return true
    if (entry.description.toLowerCase().includes(normalized)) return true
    return entry.keywords.some((kw) => kw.includes(normalized) || (stripped ? kw.includes(stripped) : false))
  })
}

export function readRecentGitmojis(): GitmojiEntry[] {
  try {
    const raw = globalThis.localStorage?.getItem(RECENT_STORAGE_KEY)
    if (!raw) return []
    const codes = JSON.parse(raw) as unknown
    if (!Array.isArray(codes)) return []
    const items: GitmojiEntry[] = []
    for (const code of codes) {
      if (typeof code !== 'string') continue
      const entry = GITMOJI_BY_CODE.get(code)
      if (entry && !items.includes(entry)) items.push(entry)
    }
    return items.slice(0, MAX_RECENT_ITEMS)
  } catch {
    return []
  }
}

export function recordRecentGitmoji(code: string): GitmojiEntry[] {
  const entry = GITMOJI_BY_CODE.get(code)
  if (!entry) return readRecentGitmojis()
  const existing = readRecentGitmojis().map((item) => item.code)
  const next = [code, ...existing.filter((item) => item !== code)].slice(0, MAX_RECENT_ITEMS)
  try {
    globalThis.localStorage?.setItem(RECENT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore storage errors
  }
  return next.map((item) => GITMOJI_BY_CODE.get(item)).filter((item): item is GitmojiEntry => Boolean(item))
}

export function formatGitmojiToken(entry: GitmojiEntry, format: GitmojiFormat): string {
  return format === 'emoji' ? entry.emoji : entry.code
}

function leadingGitmojiEnd(firstLine: string): number {
  let index = 0
  while (index < firstLine.length) {
    while (index < firstLine.length && (firstLine[index] === ' ' || firstLine[index] === '\t')) {
      index++
    }
    const rest = firstLine.slice(index)
    const codeMatch = /^:[a-z0-9_+-]+:/iu.exec(rest)
    if (codeMatch && GITMOJI_BY_CODE.has(codeMatch[0].toLowerCase())) {
      index += codeMatch[0].length
      continue
    }
    let matchedEmoji = ''
    for (const emoji of KNOWN_EMOJI_SET) {
      if (rest.startsWith(emoji) && emoji.length > matchedEmoji.length) {
        matchedEmoji = emoji
      }
    }
    if (matchedEmoji) {
      index += matchedEmoji.length
      continue
    }
    break
  }
  return index
}

function hasConventionalPrefix(line: string): boolean {
  const afterEmojis = line.slice(leadingGitmojiEnd(line)).trimStart()
  return CONVENTIONAL_PREFIX_PATTERN.test(afterEmojis)
}

export interface ApplyGitmojiOptions {
  format: GitmojiFormat
  insertPosition: GitmojiInsertPosition
  autoPrefix: boolean
  selectionStart: number
  selectionEnd: number
}

export function applyGitmojiInsert(message: string, entry: GitmojiEntry, options: ApplyGitmojiOptions): { next: string; caret: number } {
  const token = formatGitmojiToken(entry, options.format)
  const shouldAddPrefix = options.autoPrefix && Boolean(entry.prefix)

  if (options.insertPosition === 'start') {
    const needTrailingSpace = message.length === 0 || !/^\s/u.test(message)
    const prefixBlock = `${token}${needTrailingSpace ? ' ' : ''}`
    let next = `${prefixBlock}${message}`
    let caret = prefixBlock.length

    if (shouldAddPrefix && entry.prefix) {
      const nlIdx = next.indexOf('\n')
      const firstLine = nlIdx === -1 ? next : next.slice(0, nlIdx)
      if (!hasConventionalPrefix(firstLine)) {
        const insertAt = leadingGitmojiEnd(firstLine)
        const head = next.slice(0, insertAt)
        const tail = next.slice(insertAt)
        const leadSpace = head.length > 0 && !/\s$/u.test(head) ? ' ' : ''
        const trailSpace = tail.length === 0 || !/^\s/u.test(tail) ? ' ' : ''
        const injected = `${leadSpace}${entry.prefix}:${trailSpace}`
        next = `${head}${injected}${tail}`
        caret = head.length + injected.length
      }
    }

    return { next, caret }
  }

  const before = message.slice(0, options.selectionStart)
  const after = message.slice(options.selectionEnd)
  const needLeadingSpace = before.length > 0 && !/\s$/u.test(before)
  const firstLineBefore = message.split(/\r?\n/u)[0] ?? ''
  const addInlinePrefix = shouldAddPrefix && Boolean(entry.prefix) && !hasConventionalPrefix(firstLineBefore)
  const prefixText = addInlinePrefix && entry.prefix ? ` ${entry.prefix}:` : ''
  const needTrailingSpace = after.length === 0 || !/^\s/u.test(after)
  const insertion = `${needLeadingSpace ? ' ' : ''}${token}${prefixText}${needTrailingSpace ? ' ' : ''}`
  return {
    next: `${before}${insertion}${after}`,
    caret: before.length + insertion.length,
  }
}
