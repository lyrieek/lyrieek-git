import type { RemoteBranchDetail, RemoteUpdateCheckItem } from '../../types'
import { formatRelativeTime, formatShortDateTime } from './branch-manager-format'
import { remoteToLocalName, splitRemoteRef } from './BranchPanelParts'
import './branch-shared.css'
import './BranchRemoteManagerTab.css'

function RemoteStatusBadge({ status }: { status?: RemoteUpdateCheckItem }) {
  if (!status) return null
  if (status.error) {
    return (
      <span className="bm-badge is-gone" title={status.error}>
        检测失败
      </span>
    )
  }
  if (status.deleted) return <span className="bm-badge is-gone">远端已删除</span>
  if (status.hasUpdate) return <span className="bm-badge is-update">远端有新提交</span>
  return <span className="bm-badge is-merged">已最新</span>
}

function TopRemoteCard({
  item,
  status,
  busy,
  onSyncRemote,
  onPullRemoteLocal,
}: {
  item: RemoteBranchDetail
  status?: RemoteUpdateCheckItem
  busy: boolean
  onSyncRemote: (remote: string, name: string) => void
  onPullRemoteLocal: (remote: string, name: string, localName?: string) => void
}) {
  const relative = formatRelativeTime(item.date)
  return (
    <div className={`bm-top-remote-card${status?.hasUpdate ? ' has-update' : ''}`}>
      <div className="bm-top-remote-title">
        <strong className="path" title={item.ref}>
          {item.ref}
        </strong>
        <RemoteStatusBadge status={status} />
      </div>
      <div className="bm-top-remote-subject" title={item.subject}>
        <code>{item.short}</code> {item.subject || '（无提交信息）'}
      </div>
      <div className="bm-top-remote-meta">
        <span>
          {item.author || '未知'} · {formatShortDateTime(item.date)}
          {relative ? ` (${relative})` : ''}
        </span>
      </div>
      <div className="bm-top-remote-actions">
        <button type="button" className="mini" disabled={busy} onClick={() => onSyncRemote(item.remote, item.branch)}>
          仅同步
        </button>
        <button
          type="button"
          className="mini branch-manager-btn"
          disabled={busy}
          onClick={() => onPullRemoteLocal(item.remote, item.branch, item.branch)}
        >
          拉取到本地
        </button>
      </div>
    </div>
  )
}

function RemoteBranchRow({
  item,
  localSet,
  current,
  status,
  busy,
  onSyncRemote,
  onPullRemoteLocal,
  onSwitch,
  onCreate,
}: {
  item: RemoteBranchDetail
  localSet: Set<string>
  current: string | null
  status?: RemoteUpdateCheckItem
  busy: boolean
  onSyncRemote: (remote: string, name: string) => void
  onPullRemoteLocal: (remote: string, name: string, localName?: string) => void
  onSwitch: (name: string) => void
  onCreate: (name: string, from?: string) => void
}) {
  const ref = item.ref
  const parts = splitRemoteRef(ref)
  const localName = remoteToLocalName(ref)
  const localExists = localSet.has(localName)
  const isCurrentLocal = localExists && localName === current
  const relative = formatRelativeTime(item.date)

  return (
    <div className="bm-remote-row">
      <div className="bm-remote-info-col">
        <div className="bm-remote-info">
          <strong className="path">{ref}</strong>
          {localExists ? (
            <span className={`bm-badge${isCurrentLocal ? ' is-default' : ''}`}>
              本地已有 {localName}
              {isCurrentLocal ? '（当前）' : ''}
            </span>
          ) : (
            <span className="bm-badge">仅远程</span>
          )}
          <RemoteStatusBadge status={status} />
        </div>
        {item.date ? (
          <div className="bm-remote-sub">
            <code>{item.short}</code>
            <span>{item.author || '未知'}</span>
            <span>·</span>
            <span>
              {formatShortDateTime(item.date)}
              {relative ? ` (${relative})` : ''}
            </span>
            {item.subject ? (
              <>
                <span>·</span>
                <span className="bm-remote-subject" title={item.subject}>
                  {item.subject}
                </span>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="bm-remote-actions">
        {parts ? (
          <>
            <button
              type="button"
              className="mini"
              disabled={busy}
              onClick={() => onSyncRemote(parts.remote, parts.branch)}
              title={`git fetch ${parts.remote} ${parts.branch}（不切换分支）`}
            >
              仅同步远程
            </button>
            <button
              type="button"
              className="mini branch-manager-btn"
              disabled={busy || isCurrentLocal}
              onClick={() => onPullRemoteLocal(parts.remote, parts.branch, localName)}
              title={isCurrentLocal ? '当前检出分支请直接拉取' : `git fetch ${parts.remote} ${parts.branch}:${localName}（不切换分支）`}
            >
              {localExists ? '快进到本地（不切换）' : '拉取到本地（不切换）'}
            </button>
          </>
        ) : null}
        <button
          type="button"
          className="mini"
          disabled={busy || isCurrentLocal}
          onClick={() => {
            if (localExists) onSwitch(localName)
            else onCreate(localName, ref)
          }}
        >
          {localExists ? '切换' : '检出并切换'}
        </button>
      </div>
    </div>
  )
}

export function BranchRemoteManagerTab({
  remoteDetails,
  localBranches,
  current,
  keyword,
  busy,
  checkingUpdates,
  lastCheckedAt,
  updateStatusMap,
  onCheckTopUpdates,
  onSyncRemote,
  onPullRemoteLocal,
  onSwitch,
  onCreate,
  onFetchPrune,
}: {
  remoteDetails: RemoteBranchDetail[]
  localBranches: string[]
  current: string | null
  keyword: string
  busy: boolean
  checkingUpdates: boolean
  lastCheckedAt: string | null
  updateStatusMap: Map<string, RemoteUpdateCheckItem>
  onCheckTopUpdates: (refs: string[]) => void
  onSyncRemote: (remote: string, name: string) => void
  onPullRemoteLocal: (remote: string, name: string, localName?: string) => void
  onSwitch: (name: string) => void
  onCreate: (name: string, from?: string) => void
  onFetchPrune: () => void
}) {
  const localSet = new Set(localBranches)
  const topNonLocal = remoteDetails.filter((item) => !localSet.has(item.branch)).slice(0, 5)
  const filtered = remoteDetails.filter(
    (item) =>
      !keyword ||
      item.ref.toLowerCase().includes(keyword) ||
      item.author.toLowerCase().includes(keyword) ||
      item.subject.toLowerCase().includes(keyword),
  )

  return (
    <div className="bm-remote-tab">
      <div className="bm-remote-head">
        <span className="bm-timeline-hint">本地直接读取 refs/remotes 缓存时间（零网络开销），可手动探测最近活跃 Top 5 非本地分支</span>
        <div className="bm-remote-actions">
          {topNonLocal.length > 0 ? (
            <button
              type="button"
              className="mini branch-manager-btn"
              disabled={busy || checkingUpdates}
              onClick={() => onCheckTopUpdates(topNonLocal.map((item) => item.ref))}
              title="按需执行 git ls-remote 检测这 5 个非本地分支远端是否有新提交（1 分钟最多 5 次 / 3 分钟最多 10 次）"
            >
              {checkingUpdates ? '检测中…' : `检测 Top ${topNonLocal.length} 远端更新`}
            </button>
          ) : null}
          <button type="button" className="mini" disabled={busy} onClick={onFetchPrune}>
            全部 Fetch --prune
          </button>
        </div>
      </div>

      {topNonLocal.length > 0 ? (
        <section className="bm-top-remotes">
          <div className="bm-top-remotes-head">
            <span className="bm-section-label">最近活跃的非本地远程分支 (Top {topNonLocal.length})</span>
            {lastCheckedAt ? <span className="bm-timeline-hint">上次检测：{formatShortDateTime(lastCheckedAt)}</span> : null}
          </div>
          <div className="bm-top-remotes-grid">
            {topNonLocal.map((item) => (
              <TopRemoteCard
                key={`top-${item.ref}`}
                item={item}
                status={updateStatusMap.get(item.ref)}
                busy={busy}
                onSyncRemote={onSyncRemote}
                onPullRemoteLocal={onPullRemoteLocal}
              />
            ))}
          </div>
        </section>
      ) : null}

      {filtered.length === 0 ? (
        <p className="empty">暂无匹配的远程分支</p>
      ) : (
        <div className="bm-remote-list">
          {filtered.map((item) => (
            <RemoteBranchRow
              key={item.ref}
              item={item}
              localSet={localSet}
              current={current}
              status={updateStatusMap.get(item.ref)}
              busy={busy}
              onSyncRemote={onSyncRemote}
              onPullRemoteLocal={onPullRemoteLocal}
              onSwitch={onSwitch}
              onCreate={onCreate}
            />
          ))}
        </div>
      )}
    </div>
  )
}
