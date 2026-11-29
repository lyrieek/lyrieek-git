import { useEffect, useState } from 'react'
import type { CommitEntry } from '../types'

function shortDate(value: string): string {
  return value.slice(0, 19).replace('T', ' ')
}

function relativeTime(value: string, nowMs: number): string {
  const ts = Date.parse(value)
  if (Number.isNaN(ts)) return ''
  const diffSec = Math.floor((nowMs - ts) / 1000)
  if (diffSec < 0) return '未来'
  if (diffSec < 60) return '刚刚'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}分钟前`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour}小时前`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) return `${diffDay}天前`
  const diffMonth = Math.floor(diffDay / 30)
  if (diffMonth < 12) return `${diffMonth}个月前`
  const diffYear = Math.floor(diffDay / 365)
  return `${diffYear}年前`
}

interface LogPanelProps {
  entries: CommitEntry[]
  selectedHash: string
  onSelect: (entry: CommitEntry) => void
}

export default function LogPanel({ entries, selectedHash, onSelect }: LogPanelProps) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = globalThis.setInterval(() => setNow(Date.now()), 10_000)
    return () => globalThis.clearInterval(timer)
  }, [])

  if (entries.length === 0) return <p className="empty">暂无提交</p>

  return (
    <div className="panel log">
      {entries.map((entry) => {
        const rel = relativeTime(entry.date, now)
        return (
          <button
            key={entry.hash}
            type="button"
            className={`commit commit-btn${entry.hash === selectedHash ? ' active' : ''}`}
            onClick={() => onSelect(entry)}
          >
            <div className="commit-top">
              <code>{entry.short}</code>
              {entry.refs ? <span className="refs">{entry.refs}</span> : null}
            </div>
            <div className="commit-subject">{entry.subject}</div>
            <div className="commit-meta">
              {entry.author} · {shortDate(entry.date)}
              {rel ? ` (${rel})` : null}
            </div>
          </button>
        )
      })}
    </div>
  )
}
