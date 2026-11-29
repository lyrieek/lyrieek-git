import type { CommandLogEntry } from '../types'

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

export default function CommandLogPanel({ entries }: { entries: CommandLogEntry[] }) {
  if (entries.length === 0) return <p className="empty">暂无命令记录</p>

  return (
    <div className="panel command-log">
      {entries.map((entry, index) => (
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
