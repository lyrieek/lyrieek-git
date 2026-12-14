import fs from 'node:fs'
import path from 'node:path'
import { settingsHome } from './settings.js'

export interface CommandLogEntry {
  time: string
  command: string
  args?: string[]
  cwd: string
  exitCode: number
  durationMs: number
}

export function parseGitCommandArgs(command: string): string[] | null {
  const tokens: string[] = []
  let index = 0
  const len = command.length

  while (index < len) {
    while (index < len && /\s/u.test(command[index])) index += 1
    if (index >= len) break

    if (command[index] === '"') {
      let end = index + 1
      let escaped = false
      while (end < len) {
        const ch = command[end]
        if (escaped) {
          escaped = false
        } else if (ch === '\\') {
          escaped = true
        } else if (ch === '"') {
          break
        }
        end += 1
      }
      if (end >= len) return null
      const raw = command.slice(index, end + 1)
      try {
        tokens.push(JSON.parse(raw) as string)
      } catch {
        tokens.push(raw.slice(1, -1))
      }
      index = end + 1
    } else {
      let end = index
      while (end < len && !/\s/u.test(command[end])) end += 1
      tokens.push(command.slice(index, end))
      index = end
    }
  }

  if (tokens.length < 2 || tokens[0] !== 'git') return null
  return tokens.slice(1)
}

const MAX_ENTRIES = 1000
const COMPACT_EVERY = 200

let entries: CommandLogEntry[] | null = null
let appended = 0

function logFile(): string {
  return path.join(settingsHome(), 'commands.log')
}

function writeAll(list: CommandLogEntry[]): void {
  const file = logFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, list.map((entry) => JSON.stringify(entry)).join('\n') + (list.length > 0 ? '\n' : ''), 'utf8')
}

function load(): CommandLogEntry[] {
  if (entries) return entries
  const loaded: CommandLogEntry[] = []
  try {
    const text = fs.readFileSync(logFile(), 'utf8')
    for (const line of text.split('\n')) {
      if (line === '') continue
      try {
        const parsed = JSON.parse(line) as CommandLogEntry
        if (typeof parsed.time === 'string' && typeof parsed.command === 'string') loaded.push(parsed)
      } catch {
        // 跳过损坏的行，保留其余日志。
      }
    }
  } catch {
    // 日志文件还不存在。
  }
  entries = loaded.slice(-MAX_ENTRIES)
  if (loaded.length > MAX_ENTRIES) {
    try {
      writeAll(entries)
    } catch {
      // 压缩失败不影响本次读取。
    }
  }
  return entries
}

export function recordCommand(entry: CommandLogEntry): void {
  const list = load()
  list.push(entry)
  if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES)
  try {
    const file = logFile()
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.appendFileSync(file, `${JSON.stringify(entry)}\n`, 'utf8')
    appended += 1
    if (appended >= COMPACT_EVERY) {
      appended = 0
      writeAll(list)
    }
  } catch {
    // 日志写失败不应该影响 git 命令本身。
  }
}

export function readCommandLog(limit = 200): CommandLogEntry[] {
  const size = Math.min(Math.max(Number(limit) || 200, 1), MAX_ENTRIES)
  return load().slice(-size).toReversed()
}
