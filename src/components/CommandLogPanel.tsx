import { useEffect, useState } from 'react'
import type { CommandTimeFilter } from '../sidebar-filters'
import type { CommandLogEntry } from '../types'

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

function matchesTimeFilter(timeValue: string, filter: CommandTimeFilter | null, nowMs: number): boolean {
  if (!filter) return true
  const ts = Date.parse(timeValue)
  if (Number.isNaN(ts)) return false
  const diffMs = nowMs - ts
  if (filter === '3m') return diffMs <= 3 * 60_000
  if (filter === '3m-30m') return diffMs > 3 * 60_000 && diffMs <= 30 * 60_000
  return diffMs > 30 * 60_000
}

export default function CommandLogPanel({
  entries,
  searchQuery = '',
  timeFilter = null,
}: {
  entries: CommandLogEntry[]
  searchQuery?: string
  timeFilter?: CommandTimeFilter | null
}) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!timeFilter) return
    setNow(Date.now())
    const timer = globalThis.setInterval(() => setNow(Date.now()), 10_000)
    return () => globalThis.clearInterval(timer)
  }, [timeFilter])

  if (entries.length === 0) return <p className="empty">暂无命令记录</p>

  const query = searchQuery.trim().toLowerCase()
  const filtered = entries.filter((entry) => {
    if (!matchesTimeFilter(entry.time, timeFilter, now)) return false
    if (!query) return true
    return entry.command.toLowerCase().includes(query) || entry.cwd.toLowerCase().includes(query) || String(entry.exitCode).includes(query)
  })

  return (
    <div className="panel command-log">
      {filtered.length === 0 ? <p className="empty">无匹配命令</p> : null}
      {filtered.map((entry, index) => (
        <div key={`${entry.time}-${index}`} className="command">
          <div className="command-top">
            <code title={entry.command}>{entry.command}</code>
            <span className={entry.exitCode === 0 ? 'command-ok' : 'command-bad'}>{entry.exitCode}</span>
          </div>
          <div className="command-meta">
            {formatTime(entry.time)} · {entry.cwd} · {entry.durationMs}ms
          </div>
        </div>
      ))}
    </div>
  )
}
