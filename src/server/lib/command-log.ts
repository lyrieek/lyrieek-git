import fs from 'node:fs'
import path from 'node:path'
import { settingsHome } from './settings.js'

export interface CommandLogEntry {
  time: string
  command: string
  cwd: string
  exitCode: number
  durationMs: number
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
