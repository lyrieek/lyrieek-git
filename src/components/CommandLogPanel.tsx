import { useEffect, useState } from 'react'
import type { CommandTimeFilter } from '../sidebar-filters'
import type { CommandLogEntry } from '../types'
import Tooltip from './Tooltip'
import './CommandLogPanel.css'

type CommandIconName = 'terminal' | 'ok' | 'fail' | 'folder' | 'clock' | 'duration' | 'rerun' | 'copy' | 'check'

function CommandIcon({ name, className = 'command-icon' }: { name: CommandIconName; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === 'terminal' ? (
        <>
          <rect x="2" y="3" width="12" height="10" rx="2" />
          <path d="M5 6.5L7.2 8.2L5 10" />
          <path d="M8.5 10h2.5" />
        </>
      ) : null}
      {name === 'ok' ? (
        <>
          <circle cx="8" cy="8" r="6" />
          <path d="M5.5 8.2l1.8 1.8 3.4-3.8" />
        </>
      ) : null}
      {name === 'fail' ? (
        <>
          <circle cx="8" cy="8" r="6" />
          <path d="M5.8 5.8l4.4 4.4" />
          <path d="M10.2 5.8l-4.4 4.4" />
        </>
      ) : null}
      {name === 'folder' ? (
        <path d="M2.2 4.5A1.5 1.5 0 0 1 3.7 3h2.4l1.3 1.5h4.9A1.5 1.5 0 0 1 13.8 6v5.8a1.5 1.5 0 0 1-1.5 1.5H3.7a1.5 1.5 0 0 1-1.5-1.5V4.5Z" />
      ) : null}
      {name === 'clock' ? (
        <>
          <circle cx="8" cy="8" r="6" />
          <path d="M8 4.8V8l2.3 1.4" />
        </>
      ) : null}
      {name === 'duration' ? <path d="M8.8 2.2L4.2 8.8h3.4L7.2 13.8l4.6-6.6H8.4l.4-5Z" /> : null}
      {name === 'rerun' ? (
        <>
          <path d="M13 8a5 5 0 1 1-1.4-3.5" />
          <path d="M13 3.2v2.6h-2.6" />
        </>
      ) : null}
      {name === 'copy' ? (
        <>
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
          <path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
        </>
      ) : null}
      {name === 'check' ? <path d="M3.5 8.5l3 3 6-6.5" /> : null}
    </svg>
  )
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

function formatRelativeTime(value: string, nowMs: number): string {
  const ts = Date.parse(value)
  if (Number.isNaN(ts)) return ''
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (diffSec < 60) return '刚刚'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} 分钟前`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} 小时前`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) return `${diffDay} 天前`
  return ''
}

function formatDuration(durationMs: number): string {
  if (durationMs >= 1000) {
    return `${(durationMs / 1000).toFixed(durationMs >= 10_000 ? 1 : 2)} s (${durationMs} ms)`
  }
  return `${durationMs} ms`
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

function CommandDetailBody({
  entry,
  nowMs,
  busy,
  rerunning,
  onRerun,
}: {
  entry: CommandLogEntry
  nowMs: number
  busy: boolean
  rerunning: boolean
  onRerun?: ((entry: CommandLogEntry) => void) | null
}) {
  const [copied, setCopied] = useState(false)
  const isOk = entry.exitCode === 0
  const relativeTime = formatRelativeTime(entry.time, nowMs)

  function handleCopy() {
    navigator.clipboard
      ?.writeText(entry.command)
      .then(() => {
        setCopied(true)
        globalThis.setTimeout(() => setCopied(false), 1500)
      })
      .catch(() => setCopied(false))
  }

  return (
    <div className="command-detail">
      <div className="command-detail-header">
        <span className={`command-detail-status ${isOk ? 'ok' : 'bad'}`}>
          <CommandIcon name={isOk ? 'ok' : 'fail'} className="command-detail-status-icon" />
          <span>{isOk ? '命令执行成功' : '命令执行失败'}</span>
        </span>
        <span className={`command-detail-exit ${isOk ? 'ok' : 'bad'}`}>exit {entry.exitCode}</span>
      </div>

      <div className="command-detail-section">
        <div className="command-detail-section-head">
          <span className="command-detail-label">
            <CommandIcon name="terminal" />
            <span>完整命令</span>
          </span>
          <button type="button" className="command-detail-copy-btn" onClick={handleCopy}>
            <CommandIcon name={copied ? 'check' : 'copy'} />
            <span>{copied ? '已复制' : '复制'}</span>
          </button>
        </div>
        <pre className="command-detail-code">
          <code>{entry.command}</code>
        </pre>
      </div>

      <div className="command-detail-meta">
        <div className="command-detail-row">
          <span className="command-detail-key">
            <CommandIcon name="folder" />
            <span>工作目录</span>
          </span>
          <span className="command-detail-val mono">{entry.cwd}</span>
        </div>
        <div className="command-detail-row">
          <span className="command-detail-key">
            <CommandIcon name="clock" />
            <span>执行时间</span>
          </span>
          <span className="command-detail-val">
            {formatTime(entry.time)}
            {relativeTime ? <span className="command-detail-rel">{relativeTime}</span> : null}
          </span>
        </div>
        <div className="command-detail-row">
          <span className="command-detail-key">
            <CommandIcon name="duration" />
            <span>执行耗时</span>
          </span>
          <span className="command-detail-val mono">{formatDuration(entry.durationMs)}</span>
        </div>
      </div>

      {onRerun ? (
        <div className="command-detail-actions">
          <button type="button" className="command-rerun-btn" disabled={busy || rerunning} onClick={() => onRerun(entry)}>
            <CommandIcon name="rerun" className={rerunning ? 'command-icon spinning' : 'command-icon'} />
            <span>{rerunning ? '正在运行…' : '再运行一次'}</span>
          </button>
        </div>
      ) : null}
    </div>
  )
}

export default function CommandLogPanel({
  entries,
  searchQuery = '',
  timeFilter = null,
  busy = false,
  onRerun,
}: {
  entries: CommandLogEntry[]
  searchQuery?: string
  timeFilter?: CommandTimeFilter | null
  busy?: boolean
  onRerun?: (entry: CommandLogEntry) => Promise<unknown>
}) {
  const [now, setNow] = useState(() => Date.now())
  const [runningKey, setRunningKey] = useState<string | null>(null)

  useEffect(() => {
    setNow(Date.now())
    const timer = globalThis.setInterval(() => setNow(Date.now()), timeFilter ? 10_000 : 30_000)
    return () => globalThis.clearInterval(timer)
  }, [timeFilter])

  if (entries.length === 0) return <p className="empty">暂无命令记录</p>

  const query = searchQuery.trim().toLowerCase()
  const filtered = entries.filter((entry) => {
    if (!matchesTimeFilter(entry.time, timeFilter, now)) return false
    if (!query) return true
    return entry.command.toLowerCase().includes(query) || entry.cwd.toLowerCase().includes(query) || String(entry.exitCode).includes(query)
  })

  function handleRerun(key: string, entry: CommandLogEntry) {
    if (!onRerun || runningKey) return
    setRunningKey(key)
    onRerun(entry).finally(() => {
      setRunningKey((current) => (current === key ? null : current))
    })
  }

  return (
    <div className="panel command-log">
      {filtered.length === 0 ? <p className="empty">无匹配命令</p> : null}
      {filtered.map((entry, index) => {
        const key = `${entry.time}-${index}`
        const isOk = entry.exitCode === 0
        return (
          <Tooltip
            key={key}
            side="right"
            className="command-tooltip"
            panelClassName="command-detail-tooltip"
            item={{
              description: (
                <CommandDetailBody
                  entry={entry}
                  nowMs={now}
                  busy={busy}
                  rerunning={runningKey === key}
                  onRerun={onRerun ? (target) => handleRerun(key, target) : null}
                />
              ),
            }}
          >
            <div className="command">
              <div className="command-top">
                <CommandIcon name={isOk ? 'ok' : 'fail'} className={`command-status-icon ${isOk ? 'ok' : 'bad'}`} />
                <code>{entry.command}</code>
                <span className={isOk ? 'command-ok' : 'command-bad'}>{entry.exitCode}</span>
              </div>
              <div className="command-meta">
                {formatTime(entry.time)} · {entry.cwd} · {entry.durationMs}ms
              </div>
            </div>
          </Tooltip>
        )
      })}
    </div>
  )
}
