import type { GitmojiFormat, GitmojiInsertPosition } from '../../types'
import { GITMOJI_CATALOG_A, type GitmojiEntry } from './gitmoji-catalog-a'
import { GITMOJI_CATALOG_B } from './gitmoji-catalog-b'

export type { GitmojiEntry } from './gitmoji-catalog-a'

export type CommitMessageSegment = { type: 'text'; value: string } | { type: 'gitmoji'; entry: GitmojiEntry; raw: string }

export const GITMOJI_LIST: readonly GitmojiEntry[] = [...GITMOJI_CATALOG_A, ...GITMOJI_CATALOG_B]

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
  ':fire:',
  ':x:',
  ':construction:',
  ':bookmark:',
  ':heavy_plus_sign:',
  ':heavy_minus_sign:',
  ':arrow_up:',
  ':construction_worker:',
  ':loud_sound:',
]

export const GITMOJI_BY_CODE: ReadonlyMap<string, GitmojiEntry> = new Map(GITMOJI_LIST.map((entry) => [entry.code, entry]))

const SHORTCODE_PATTERN = /:[a-z0-9_+-]+:/giu
const KNOWN_EMOJI_SET: ReadonlySet<string> = new Set(GITMOJI_LIST.map((entry) => entry.emoji))
const CONVENTIONAL_PREFIX_PATTERN = /^[a-z]+(?:\([^)\r\n]*\))?!?:/iu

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
    if (entry.shortLabel.toLowerCase().includes(normalized)) return true
    if (entry.label.toLowerCase().includes(normalized)) return true
    if (entry.detail.toLowerCase().includes(normalized)) return true
    if (entry.description.toLowerCase().includes(normalized)) return true
    return entry.keywords.some((kw) => kw.includes(normalized) || (stripped ? kw.includes(stripped) : false))
  })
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
