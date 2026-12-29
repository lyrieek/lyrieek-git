import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { MenuIcon } from './ContextMenuIcons'
import CommitMessageText from './commit/CommitMessageText'
import type { CommitEntry, ProjectMeta, RepoInProgress } from '../types'
import './LogPanel.css'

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

function buildCommitRemoteUrl(meta: ProjectMeta, hash: string): string | null {
  if (!meta.remoteWeb) return null
  const encoded = encodeURIComponent(hash)
  if (meta.remoteWeb.provider === 'gitlab') {
    return `${meta.remoteWeb.baseUrl}/-/commit/${encoded}`
  }
  return `${meta.remoteWeb.baseUrl}/commit/${encoded}`
}

interface CommitMenuTarget {
  x: number
  y: number
  entry: CommitEntry
}

interface LogPanelProps {
  entries: CommitEntry[]
  selectedHash: string
  currentOid: string
  isDetached: boolean
  inProgress: RepoInProgress
  meta: ProjectMeta | null
  searchQuery?: string
  loading?: boolean
  busy: boolean
  onSelect: (entry: CommitEntry) => void
  onSwitchToCommit: (entry: CommitEntry) => void
  onCreateBranchFromCommit: (entry: CommitEntry) => void
  onCherryPick: (entry: CommitEntry) => void
}

export default function LogPanel({
  entries,
  selectedHash,
  currentOid,
  isDetached,
  inProgress,
  meta,
  searchQuery = '',
  loading = false,
  busy,
  onSelect,
  onSwitchToCommit,
  onCreateBranchFromCommit,
  onCherryPick,
}: LogPanelProps) {
  const [now, setNow] = useState(() => Date.now())
  const [menuTarget, setMenuTarget] = useState<CommitMenuTarget | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timer = globalThis.setInterval(() => setNow(Date.now()), 10_000)
    return () => globalThis.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!menuTarget) return
    function close(event: Event) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuTarget(null)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuTarget(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    globalThis.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
      globalThis.removeEventListener('scroll', close, true)
    }
  }, [menuTarget])

  if (loading && entries.length === 0) return <p className="empty">正在筛选提交…</p>
  if (entries.length === 0) return <p className="empty">暂无提交</p>

  const query = searchQuery.trim().toLowerCase()
  const filteredEntries = entries.filter((entry) => {
    if (!query) return true
    return (
      entry.hash.toLowerCase().includes(query) ||
      entry.short.toLowerCase().includes(query) ||
      entry.subject.toLowerCase().includes(query) ||
      entry.author.toLowerCase().includes(query) ||
      entry.refs.toLowerCase().includes(query)
    )
  })

  const firstIsNotHead = Boolean(currentOid) && entries[0].hash !== currentOid
  const remoteLabel = meta?.remoteWeb ? `在 ${meta.remoteWeb.label} 中打开` : '在 GitHub/GitLab 中打开'

  function handleContextMenu(event: ReactMouseEvent<HTMLButtonElement>, entry: CommitEntry) {
    event.preventDefault()
    onSelect(entry)
    setMenuTarget({ x: event.clientX, y: event.clientY, entry })
  }

  function handleOpenRemote() {
    if (!menuTarget || !meta?.remoteWeb) return
    const url = buildCommitRemoteUrl(meta, menuTarget.entry.hash)
    if (url) globalThis.open(url, '_blank', 'noopener,noreferrer')
    setMenuTarget(null)
  }

  function handleSwitch() {
    if (!menuTarget) return
    const targetEntry = menuTarget.entry
    setMenuTarget(null)
    onSwitchToCommit(targetEntry)
  }

  async function handleCopyHash(value: string) {
    if (!menuTarget) return
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      // ignore clipboard errors
    }
    setMenuTarget(null)
  }

  const menuLeft = menuTarget ? Math.min(menuTarget.x, Math.max(8, globalThis.innerWidth - 220)) : 0
  const menuTop = menuTarget ? Math.min(menuTarget.y, Math.max(8, globalThis.innerHeight - 190)) : 0
  const cherryPickBlockedReason = menuTarget
    ? inProgress
      ? `仓库当前正在进行 ${inProgress}，请先完成或中止`
      : menuTarget.entry.hash === currentOid
        ? '当前 HEAD 已指向此提交'
        : ''
    : ''

  return (
    <div className="panel log">
      {isDetached && currentOid ? (
        <div className="detached-head-banner" title="当前工作区处于游离 HEAD 状态">
          当前处于游离 HEAD ({currentOid.slice(0, 7)})
        </div>
      ) : null}

      {filteredEntries.length === 0 ? <p className="empty">无匹配提交</p> : null}

      {filteredEntries.map((entry, idx) => {
        const rel = relativeTime(entry.date, now)
        const showHeadBadge = (idx === 0 && !query && firstIsNotHead) || (entry.hash === currentOid && !entry.refs.includes('HEAD'))
        return (
          <button
            key={entry.hash}
            type="button"
            className={`commit commit-btn${entry.hash === selectedHash ? ' active' : ''}`}
            onClick={() => onSelect(entry)}
            onContextMenu={(event) => handleContextMenu(event, entry)}
          >
            <div className="commit-top">
              <code>{entry.short}</code>
              {showHeadBadge ? <span className="commit-head-badge">HEAD</span> : null}
              {entry.refs ? <span className="refs">{entry.refs}</span> : null}
            </div>
            <div className="commit-subject">
              <CommitMessageText text={entry.subject} />
            </div>
            <div className="commit-meta">
              {entry.author} · {shortDate(entry.date)}
              {rel ? ` (${rel})` : null}
            </div>
          </button>
        )
      })}

      {menuTarget ? (
        <div ref={menuRef} className="context-menu diff-context-menu" style={{ left: menuLeft, top: menuTop }} role="menu">
          <button type="button" role="menuitem" onClick={handleOpenRemote} disabled={!meta?.remoteWeb}>
            <MenuIcon name="external" />
            {remoteLabel}
          </button>
          <button type="button" role="menuitem" onClick={handleSwitch} disabled={busy}>
            <MenuIcon name="switch" />
            切换到此提交
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (!menuTarget) return
              const targetEntry = menuTarget.entry
              setMenuTarget(null)
              onCreateBranchFromCommit(targetEntry)
            }}
            disabled={busy}
          >
            <MenuIcon name="switch" />
            从此提交创建分支
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (!menuTarget) return
              const targetEntry = menuTarget.entry
              setMenuTarget(null)
              onCherryPick(targetEntry)
            }}
            disabled={busy || Boolean(cherryPickBlockedReason)}
            title={cherryPickBlockedReason || '将此提交的改动遴选应用到当前分支'}
          >
            <MenuIcon name="cherryPick" />
            遴选此提交 (Cherry-pick)
          </button>
          <button type="button" role="menuitem" onClick={() => handleCopyHash(menuTarget.entry.short)}>
            <MenuIcon name="copy" />
            复制短 Hash ({menuTarget.entry.short})
          </button>
          <button type="button" role="menuitem" onClick={() => handleCopyHash(menuTarget.entry.hash)}>
            <MenuIcon name="copy" />
            复制完整 Hash
          </button>
        </div>
      ) : null}
    </div>
  )
}
