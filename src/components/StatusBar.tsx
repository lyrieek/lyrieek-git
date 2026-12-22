import { useState } from 'react'
import type { RemoteInfo } from '../api'
import type { DiffFileStats, FileLastCommit, RepoSize, RepoStatus, RepoStatusExtras } from '../types'
import StatusBarRemote from './StatusBarRemote'
import Tooltip from './Tooltip'
import './StatusBar.css'

interface DiffDelta {
  additions: number
  deletions: number
}

interface StatusBarProps {
  project: string
  status: RepoStatus | null
  remotes: RemoteInfo[]
  busy: boolean
  stashCount: number
  repoSize: RepoSize | null
  repoExtras: RepoStatusExtras | null
  showDiffStats: boolean
  diffStats: DiffFileStats | null
  diffDelta: DiffDelta | null
  selectedLine: number | null
  fileLastCommit: FileLastCommit | null
  onFetch: () => void
  onPull: () => void
  onPush: () => void
  force: boolean
  onForce: (value: boolean) => void
  onRemoteAdded: () => void
  onOpenStats: () => void
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex++
  }
  const fixed = value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)
  return `${fixed} ${units[unitIndex]}`
}

function formatEol(eol: DiffFileStats['eol']): string | null {
  if (eol === 'Mixed') return 'CRLF / LF'
  return eol
}

function formatRelativeTime(iso: string): string {
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return iso.slice(0, 10)
  const diffSec = Math.max(0, Math.floor((Date.now() - time) / 1000))
  if (diffSec < 60) return '刚刚'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} 分钟前`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} 小时前`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) return `${diffDay} 天前`
  return iso.slice(0, 10)
}

function formatExactTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString()
}

function RepoSizeItem({ repoSize, onOpenStats }: { repoSize: RepoSize; onOpenStats: () => void }) {
  return (
    <span className="statusbar-size-wrap">
      <Tooltip
        side="top"
        panelClassName="statusbar-size-panel"
        item={{
          title: `仓库总大小：${formatBytes(repoSize.totalBytes)}（以下四项之和）`,
          description: (
            <div className="statusbar-size-tooltip">
              <div className="statusbar-size-detail">.git 大小：{formatBytes(repoSize.gitBytes)}（Git 元数据与对象库）</div>
              <div className="statusbar-size-detail">跟踪文件大小：{formatBytes(repoSize.trackedBytes)}（已纳入索引，含假定不变文件）</div>
              <div className="statusbar-size-detail">未跟踪文件大小：{formatBytes(repoSize.untrackedBytes)}（未加入索引且未被忽略）</div>
              <div className="statusbar-size-detail">忽略文件大小：{formatBytes(repoSize.ignoredBytes)}（.gitignore 等忽略的文件）</div>
            </div>
          ),
        }}
      >
        <span className="statusbar-size">
          {formatBytes(repoSize.totalBytes)} ({formatBytes(repoSize.gitBytes)} + {formatBytes(repoSize.trackedBytes)} +{' '}
          {formatBytes(repoSize.untrackedBytes)} + {formatBytes(repoSize.ignoredBytes)})
        </span>
      </Tooltip>
      <button type="button" className="statusbar-btn statusbar-stats-btn" onClick={onOpenStats} title="统计已跟踪文件的行数与数量">
        统计
      </button>
    </span>
  )
}

function RepoIdentityItem({ extras }: { extras: RepoStatusExtras }) {
  const { identity } = extras
  const label = identity.name || identity.email
  if (!label) return null

  return (
    <Tooltip
      side="top"
      item={{
        title: '当前 Git 配置',
        description: (
          <div className="statusbar-size-tooltip">
            <div>user.name：{identity.name ?? '未设置'}</div>
            <div>user.email：{identity.email ?? '未设置'}</div>
            <div>core.autocrlf：{identity.autocrlf ?? '未设置'}</div>
          </div>
        ),
      }}
    >
      <span className="statusbar-item statusbar-interactive">{label}</span>
    </Tooltip>
  )
}

function StatusBarLeft({
  project,
  status,
  remotes,
  busy,
  stashCount,
  repoSize,
  repoExtras,
  onFetch,
  onPull,
  onPush,
  force,
  onForce,
  onRemoteAdded,
  onOpenStats,
}: {
  project: string
  status: RepoStatus | null
  remotes: RemoteInfo[]
  busy: boolean
  stashCount: number
  repoSize: RepoSize | null
  repoExtras: RepoStatusExtras | null
  onFetch: () => void
  onPull: () => void
  onPush: () => void
  force: boolean
  onForce: (value: boolean) => void
  onRemoteAdded: () => void
  onOpenStats: () => void
}) {
  const [copiedOid, setCopiedOid] = useState(false)

  const stagedCount = status ? status.changes.filter((c) => c.staged).length : 0
  const unstagedCount = status ? status.changes.filter((c) => !c.staged).length : 0
  const unmergedCount = status ? status.changes.filter((c) => c.kind === 'unmerged').length : 0
  const shortOid = status?.oid ? status.oid.slice(0, 7) : null

  function copyOid() {
    if (!status?.oid) return
    navigator.clipboard?.writeText(status.oid).then(() => {
      setCopiedOid(true)
      globalThis.setTimeout(() => setCopiedOid(false), 1500)
    })
  }

  return (
    <div className="statusbar-left">
      {status ? (
        <StatusBarRemote
          project={project}
          status={status}
          remotes={remotes}
          busy={busy}
          onFetch={onFetch}
          onPull={onPull}
          onPush={onPush}
          force={force}
          onForce={onForce}
          onRemoteAdded={onRemoteAdded}
        />
      ) : null}

      {status?.upstream ? <span className="statusbar-item">{status.upstream}</span> : null}

      {shortOid ? (
        <Tooltip side="top" item={{ title: copiedOid ? '已复制 HEAD' : `HEAD: ${status?.oid ?? ''}` }}>
          <button type="button" className="statusbar-btn" onClick={copyOid}>
            {copiedOid ? '已复制' : shortOid}
          </button>
        </Tooltip>
      ) : null}

      {repoExtras?.inProgress ? <span className="statusbar-badge warn">正在 {repoExtras.inProgress}</span> : null}

      {unmergedCount > 0 ? <span className="statusbar-badge danger">⚠ 冲突 {unmergedCount}</span> : null}

      {stagedCount > 0 || unstagedCount > 0 ? (
        <span className="statusbar-item">
          暂存 {stagedCount} · 变更 {unstagedCount}
        </span>
      ) : null}

      {stashCount > 0 ? <span className="statusbar-item">Stash: {stashCount}</span> : null}

      {repoSize ? <RepoSizeItem repoSize={repoSize} onOpenStats={onOpenStats} /> : null}

      {repoExtras?.lastFetchAt ? (
        <Tooltip side="top" item={{ title: '上次同步时间', description: formatExactTime(repoExtras.lastFetchAt) }}>
          <span className="statusbar-item statusbar-interactive">同步于 {formatRelativeTime(repoExtras.lastFetchAt)}</span>
        </Tooltip>
      ) : null}

      {repoExtras ? <RepoIdentityItem extras={repoExtras} /> : null}
    </div>
  )
}

function StatusBarRight({
  diffStats,
  diffDelta,
  selectedLine,
  fileLastCommit,
}: {
  diffStats: DiffFileStats | null
  diffDelta: DiffDelta | null
  selectedLine: number | null
  fileLastCommit: FileLastCommit | null
}) {
  const eolLabel = diffStats ? formatEol(diffStats.eol) : null
  const lineCount = diffStats ? diffStats.lineCount : null
  const fileSize = diffStats ? diffStats.fileSize : null

  if (!fileLastCommit && fileSize === null && !diffDelta && selectedLine === null && lineCount === null && eolLabel === null) {
    return null
  }

  return (
    <div className="statusbar-right">
      {fileLastCommit ? (
        <Tooltip
          side="top"
          item={{
            title: `${fileLastCommit.short} · ${fileLastCommit.author}`,
            description: (
              <div className="statusbar-size-tooltip">
                <div>{fileLastCommit.subject}</div>
                <div>{formatExactTime(fileLastCommit.date)}</div>
              </div>
            ),
          }}
        >
          <span className="statusbar-item statusbar-interactive">
            {fileLastCommit.author} · {formatRelativeTime(fileLastCommit.date)}
          </span>
        </Tooltip>
      ) : null}

      {fileSize === null ? null : <span className="statusbar-item">{formatBytes(fileSize)}</span>}

      {diffDelta ? (
        <span className="statusbar-item statusbar-delta">
          <span className="stat-add">+{diffDelta.additions}</span> <span className="stat-del">−{diffDelta.deletions}</span>
        </span>
      ) : null}

      {selectedLine === null ? null : <span className="statusbar-item">Ln {selectedLine}</span>}

      {lineCount === null ? null : <span className="statusbar-item">{lineCount} 行</span>}

      {eolLabel === null ? null : <span className="statusbar-item">{eolLabel}</span>}
    </div>
  )
}

export default function StatusBar({
  project,
  status,
  remotes,
  busy,
  stashCount,
  repoSize,
  repoExtras,
  showDiffStats,
  diffStats,
  diffDelta,
  selectedLine,
  fileLastCommit,
  onFetch,
  onPull,
  onPush,
  force,
  onForce,
  onRemoteAdded,
  onOpenStats,
}: StatusBarProps) {
  return (
    <footer className="statusbar">
      <StatusBarLeft
        project={project}
        status={status}
        remotes={remotes}
        busy={busy}
        stashCount={stashCount}
        repoSize={repoSize}
        repoExtras={repoExtras}
        onFetch={onFetch}
        onPull={onPull}
        onPush={onPush}
        force={force}
        onForce={onForce}
        onRemoteAdded={onRemoteAdded}
        onOpenStats={onOpenStats}
      />
      <div className="spacer" />
      {showDiffStats ? (
        <StatusBarRight diffStats={diffStats} diffDelta={diffDelta} selectedLine={selectedLine} fileLastCommit={fileLastCommit} />
      ) : null}
    </footer>
  )
}
