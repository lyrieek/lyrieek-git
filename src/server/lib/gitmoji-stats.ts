import { runGit } from './git.js'
import { assertRef } from './refs.js'

const DEFAULT_SCAN_LIMIT = 3000
const TOP_LIMIT = 10
const SHORTCODE_RE = /:[a-z0-9_+-]+:/giu

const EMOJI_TO_CODE_PAIRS: readonly [string, string][] = [
  ['✨', ':sparkles:'],
  ['🐛', ':bug:'],
  ['🚑', ':ambulance:'],
  ['🩹', ':adhesive_bandage:'],
  ['♻', ':recycle:'],
  ['🎨', ':art:'],
  ['⚡', ':zap:'],
  ['🔥', ':fire:'],
  ['❌', ':x:'],
  ['🚫', ':no_entry_sign:'],
  ['💄', ':lipstick:'],
  ['📝', ':memo:'],
  ['📖', ':book:'],
  ['🚀', ':rocket:'],
  ['🎉', ':tada:'],
  ['✅', ':white_check_mark:'],
  ['✔', ':heavy_check_mark:'],
  ['🧪', ':test_tube:'],
  ['📸', ':camera_flash:'],
  ['🤡', ':clown_face:'],
  ['🚚', ':truck:'],
  ['💥', ':boom:'],
  ['⚠', ':warning:'],
  ['🚨', ':rotating_light:'],
  ['🚧', ':construction:'],
  ['🔒', ':lock:'],
  ['🛡', ':shield:'],
  ['🔐', ':closed_lock_with_key:'],
  ['🛂', ':passport_control:'],
  ['🔖', ':bookmark:'],
  ['💚', ':green_heart:'],
  ['👷', ':construction_worker:'],
  ['🤖', ':robot:'],
  ['➕', ':heavy_plus_sign:'],
  ['➖', ':heavy_minus_sign:'],
  ['⬆', ':arrow_up:'],
  ['⬇', ':arrow_down:'],
  ['📌', ':pushpin:'],
  ['🔧', ':wrench:'],
  ['⚙', ':gear:'],
  ['🔨', ':hammer:'],
  ['🛠', ':hammer_and_wrench:'],
  ['📦', ':package:'],
  ['🌐', ':globe_with_meridians:'],
  ['💬', ':speech_balloon:'],
  ['✏', ':pencil2:'],
  ['⏪', ':rewind:'],
  ['🔀', ':twisted_rightwards_arrows:'],
  ['🔄', ':arrows_counterclockwise:'],
  ['🔊', ':loud_sound:'],
  ['🔇', ':mute:'],
  ['📈', ':chart_with_upwards_trend:'],
  ['⏱', ':stopwatch:'],
  ['👽', ':alien:'],
  ['🔗', ':link:'],
  ['📄', ':page_facing_up:'],
  ['🍱', ':bento:'],
  ['♿', ':wheelchair:'],
  ['💡', ':bulb:'],
  ['🗃', ':card_file_box:'],
  ['🌱', ':seedling:'],
  ['👥', ':busts_in_silhouette:'],
  ['🚸', ':children_crossing:'],
  ['🏗', ':building_construction:'],
  ['🧩', ':jigsaw:'],
  ['📱', ':iphone:'],
  ['🙈', ':see_no_evil:'],
  ['🧹', ':broom:'],
  ['🗑', ':wastebasket:'],
  ['⚰', ':coffin:'],
  ['⚗', ':alembic:'],
  ['🔍', ':mag:'],
  ['🔎', ':mag_right:'],
  ['🏷', ':label:'],
  ['🚩', ':triangular_flag_on_post:'],
  ['🥅', ':goal_net:'],
  ['💫', ':dizzy:'],
  ['🧐', ':monocle_face:'],
  ['👔', ':necktie:'],
  ['🩺', ':stethoscope:'],
  ['🧱', ':bricks:'],
  ['🧑‍💻', ':technologist:'],
  ['🧵', ':thread:'],
  ['🦺', ':safety_vest:'],
  ['✈', ':airplane:'],
  ['💸', ':money_with_wings:'],
  ['💩', ':poop:'],
  ['🍻', ':beers:'],
  ['🥚', ':egg:'],
]

const KNOWN_CODES: ReadonlySet<string> = new Set(EMOJI_TO_CODE_PAIRS.map(([, code]) => code))
const SORTED_EMOJI_PAIRS = EMOJI_TO_CODE_PAIRS.toSorted((a, b) => b[0].length - a[0].length)

export interface GitmojiCountItem {
  code: string
  count: number
}

export interface GitmojiFrequencyStats {
  scanned: number
  limit: number
  top: GitmojiCountItem[]
  items: GitmojiCountItem[]
}

function stripVariationSelectors(value: string): string {
  return value.replaceAll('\uFE0F', '')
}

export function extractSubjectGitmojis(subject: string): Set<string> {
  const found = new Set<string>()
  if (subject.includes(':')) {
    for (const match of subject.matchAll(SHORTCODE_RE)) {
      const code = match[0].toLowerCase()
      if (KNOWN_CODES.has(code)) found.add(code)
    }
  }
  const normalized = stripVariationSelectors(subject)
  for (const [emoji, code] of SORTED_EMOJI_PAIRS) {
    if (normalized.includes(emoji)) found.add(code)
  }
  return found
}

export function subjectMatchesGitmojis(subject: string, selectedCodes: ReadonlySet<string>): boolean {
  if (selectedCodes.size === 0) return true
  const found = extractSubjectGitmojis(subject)
  for (const code of selectedCodes) {
    if (found.has(code)) return true
  }
  return false
}

interface CacheEntry {
  headKey: string
  stats: GitmojiFrequencyStats
}

const statsCache = new Map<string, CacheEntry>()

async function readHeadOid(base: string, ref?: string): Promise<string> {
  const target = ref ? assertRef(ref) : 'HEAD'
  const res = await runGit(['rev-parse', '--verify', target], { cwd: base, allowFailure: true, timeout: 5000 })
  return res.exitCode === 0 ? res.stdout.trim() : ''
}

export async function getGitmojiFrequencyStats(
  base: string,
  ref?: string,
  limit = DEFAULT_SCAN_LIMIT,
  topLimit = TOP_LIMIT,
): Promise<GitmojiFrequencyStats> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || DEFAULT_SCAN_LIMIT, 100), 20_000)
  const safeTopLimit = Math.min(Math.max(Math.trunc(topLimit) || TOP_LIMIT, 3), 30)
  const cacheKey = `${base}|${ref ?? 'HEAD'}|${safeLimit}`
  const headOid = await readHeadOid(base, ref)
  if (!headOid) {
    return { scanned: 0, limit: safeLimit, top: [], items: [] }
  }

  const cached = statsCache.get(cacheKey)
  if (cached && cached.headKey === headOid) {
    return { ...cached.stats, top: cached.stats.items.slice(0, safeTopLimit) }
  }

  const args = ['log', '--no-color', '-n', String(safeLimit), '--pretty=format:%s']
  if (ref) args.push(assertRef(ref))
  const res = await runGit(args, { cwd: base, allowFailure: true, timeout: 15_000 })
  if (res.exitCode !== 0) {
    return { scanned: 0, limit: safeLimit, top: [], items: [] }
  }

  const counts = new Map<string, number>()
  let scanned = 0
  for (const line of res.stdout.split('\n')) {
    if (line === '') continue
    scanned++
    for (const code of extractSubjectGitmojis(line)) {
      counts.set(code, (counts.get(code) ?? 0) + 1)
    }
  }

  const items: GitmojiCountItem[] = [...counts.entries()]
    .map(([code, count]) => ({ code, count }))
    .toSorted((a, b) => b.count - a.count || a.code.localeCompare(b.code))
  const stats: GitmojiFrequencyStats = {
    scanned,
    limit: safeLimit,
    top: items.slice(0, safeTopLimit),
    items,
  }
  statsCache.set(cacheKey, { headKey: headOid, stats })
  return stats
}
