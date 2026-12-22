import { useState } from 'react'
import type { BranchDetail, RepoInProgress } from '../../types'

export function remoteToLocalName(remote: string): string {
  const slash = remote.indexOf('/')
  return slash === -1 ? remote : remote.slice(slash + 1)
}

export function splitRemoteRef(ref: string): { remote: string; branch: string } | null {
  const slash = ref.indexOf('/')
  if (slash === -1) return null
  return { remote: ref.slice(0, slash), branch: ref.slice(slash + 1) }
}

export function BranchInProgressBanner({
  inProgress,
  busy,
  onMergeAbort,
  onRebaseAbort,
  onRebaseContinue,
}: {
  inProgress: RepoInProgress
  busy: boolean
  onMergeAbort: () => void
  onRebaseAbort: () => void
  onRebaseContinue: () => void
}) {
  if (inProgress !== 'MERGE' && inProgress !== 'REBASE') return null
  return (
    <div className="branch-inprogress-banner" role="alert">
      <span>当前正在进行 {inProgress === 'MERGE' ? '合并 (Merge)' : '变基 (Rebase)'}</span>
      <div className="branch-inprogress-actions">
        {inProgress === 'REBASE' ? (
          <button type="button" className="mini" onClick={onRebaseContinue} disabled={busy}>
            继续
          </button>
        ) : null}
        <button type="button" className="mini danger-mini" onClick={inProgress === 'MERGE' ? onMergeAbort : onRebaseAbort} disabled={busy}>
          中止
        </button>
      </div>
    </div>
  )
}

export function BranchLocalMeta({ detail }: { detail: BranchDetail }) {
  const hasBadges = detail.upstream || detail.isMerged || detail.commitShort
  if (!hasBadges) return null
  return (
    <div className="branch-meta">
      {detail.upstream ? (
        <span className={`branch-meta-chip${detail.upstreamGone ? ' is-gone' : ''}`} title={`上游分支：${detail.upstream}`}>
          {detail.upstream}
          {detail.upstreamGone ? ' [gone]' : ''}
        </span>
      ) : null}
      {detail.ahead > 0 ? (
        <span className="branch-meta-ab is-ahead" title={`领先上游 ${detail.ahead} 个提交`}>
          ↑{detail.ahead}
        </span>
      ) : null}
      {detail.behind > 0 ? (
        <span className="branch-meta-ab is-behind" title={`落后上游 ${detail.behind} 个提交`}>
          ↓{detail.behind}
        </span>
      ) : null}
      {detail.isMerged ? <span className="branch-meta-chip is-merged">已合并</span> : null}
      {detail.commitShort ? (
        <span className="branch-meta-commit" title={`${detail.commitShort} · ${detail.commitSubject}`}>
          {detail.commitShort}
        </span>
      ) : null}
    </div>
  )
}

export function BranchActionTray({
  name,
  isCurrent,
  currentUpstream,
  remoteBranches,
  busy,
  onMerge,
  onRebase,
  onSetUpstream,
  onUnsetUpstream,
  onClose,
}: {
  name: string
  isCurrent: boolean
  currentUpstream: string | null
  remoteBranches: string[]
  busy: boolean
  onMerge: (name: string, options: { noFf?: boolean; squash?: boolean }) => void
  onRebase: (name: string) => void
  onSetUpstream: (name: string, upstream: string) => void
  onUnsetUpstream: (name: string) => void
  onClose: () => void
}) {
  const [noFf, setNoFf] = useState(false)
  const [squash, setSquash] = useState(false)
  const [upstreamTarget, setUpstreamTarget] = useState(currentUpstream ?? remoteBranches[0] ?? '')

  return (
    <div className="branch-action-tray">
      {isCurrent ? null : (
        <div className="branch-tray-group">
          <div className="branch-tray-label">集成到当前分支</div>
          <div className="branch-tray-row">
            <label className="branch-tray-check">
              <input type="checkbox" checked={noFf} onChange={(e) => setNoFf(e.target.checked)} />
              --no-ff
            </label>
            <label className="branch-tray-check">
              <input type="checkbox" checked={squash} onChange={(e) => setSquash(e.target.checked)} />
              --squash
            </label>
          </div>
          <div className="branch-tray-row">
            <button
              type="button"
              className="mini"
              disabled={busy}
              onClick={() => {
                onMerge(name, { noFf, squash })
                onClose()
              }}
              title={`将 ${name} 合并到当前分支`}
            >
              合并到当前分支
            </button>
            <button
              type="button"
              className="mini"
              disabled={busy}
              onClick={() => {
                onRebase(name)
                onClose()
              }}
              title={`将当前分支变基到 ${name}`}
            >
              变基到 {name}
            </button>
          </div>
        </div>
      )}

      {remoteBranches.length > 0 ? (
        <div className="branch-tray-group">
          <div className="branch-tray-label">上游跟踪分支</div>
          <div className="branch-tray-row branch-upstream-row">
            <select value={upstreamTarget} onChange={(e) => setUpstreamTarget(e.target.value)} disabled={busy} aria-label="上游远程分支">
              {remoteBranches.map((remote) => (
                <option key={remote} value={remote}>
                  {remote}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="mini"
              disabled={busy || !upstreamTarget}
              onClick={() => {
                onSetUpstream(name, upstreamTarget)
                onClose()
              }}
            >
              设上游
            </button>
            {currentUpstream ? (
              <button
                type="button"
                className="mini danger-mini"
                disabled={busy}
                onClick={() => {
                  onUnsetUpstream(name)
                  onClose()
                }}
              >
                取消
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function BranchCreateBox({
  draft,
  createFrom,
  localBranches,
  remoteBranches,
  busy,
  onDraftChange,
  onFromChange,
  onSubmit,
}: {
  draft: string
  createFrom: string
  localBranches: string[]
  remoteBranches: string[]
  busy: boolean
  onDraftChange: (value: string) => void
  onFromChange: (value: string) => void
  onSubmit: () => void
}) {
  return (
    <div className="branch-create-box">
      <div className="create-row">
        <input
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          placeholder="新分支名"
          onKeyDown={(event) => {
            if (event.key === 'Enter') onSubmit()
          }}
        />
        <button type="button" onClick={onSubmit} disabled={busy || draft.trim() === ''}>
          创建
        </button>
      </div>
      <div className="branch-from-row">
        <label htmlFor="branch-create-from">基于</label>
        <select id="branch-create-from" value={createFrom} onChange={(event) => onFromChange(event.target.value)} disabled={busy}>
          <option value="">当前 HEAD</option>
          {localBranches.length > 0 ? (
            <optgroup label="本地分支">
              {localBranches.map((name) => (
                <option key={`from-local-${name}`} value={name}>
                  {name}
                </option>
              ))}
            </optgroup>
          ) : null}
          {remoteBranches.length > 0 ? (
            <optgroup label="远程分支">
              {remoteBranches.map((name) => (
                <option key={`from-remote-${name}`} value={name}>
                  {name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </div>
    </div>
  )
}

export function BranchRemoteSection({
  remoteBranches,
  filteredRemotes,
  localBranches,
  current,
  query,
  busy,
  onSwitch,
  onCreate,
  onPrefill,
  onSyncRemote,
  onPullRemoteLocal,
  onDeleteRemote,
  onFetchPrune,
}: {
  remoteBranches: string[]
  filteredRemotes: string[]
  localBranches: string[]
  current: string | null
  query: string
  busy: boolean
  onSwitch: (name: string) => void
  onCreate: (name: string, from?: string) => void
  onPrefill: (remote: string) => void
  onSyncRemote: (remote: string, name: string) => void
  onPullRemoteLocal: (remote: string, name: string, localName?: string) => void
  onDeleteRemote: (remote: string, name: string) => void
  onFetchPrune: () => void
}) {
  const [confirmRemote, setConfirmRemote] = useState<string | null>(null)
  if (remoteBranches.length === 0) return null
  return (
    <>
      <div className="section-title branch-remote-title">
        <span>
          远程分支 <span className="section-count">{query ? `${filteredRemotes.length}/${remoteBranches.length}` : remoteBranches.length}</span>
        </span>
        <button type="button" className="mini" onClick={onFetchPrune} disabled={busy} title="执行 git fetch --prune 清理已失效远程引用">
          清理引用
        </button>
      </div>
      <div className="branch-list">
        {filteredRemotes.map((name) => {
          const localName = remoteToLocalName(name)
          const localExists = localBranches.includes(localName)
          const isCurrentLocal = localExists && localName === current
          const parts = splitRemoteRef(name)
          const isConfirming = confirmRemote === name
          return (
            <div key={`remote-${name}`} className={`branch-row-group${isConfirming ? ' is-open' : ''}`}>
              <div className="row">
                <button
                  type="button"
                  className="row-path"
                  onClick={() => {
                    if (localExists) onSwitch(localName)
                    else onCreate(localName, name)
                  }}
                  disabled={busy || isCurrentLocal}
                  title={localExists ? `本地已存在 ${localName}，点击切换` : `基于 ${name} 创建并切换到 ${localName}`}
                >
                  <span className="path">{name}</span>
                </button>
                <div className="branch-row-actions">
                  {parts ? (
                    <>
                      <button
                        type="button"
                        className="mini"
                        onClick={() => onSyncRemote(parts.remote, parts.branch)}
                        disabled={busy}
                        title={`仅同步远程引用 ${name}（git fetch ${parts.remote} ${parts.branch}，不切换分支）`}
                        aria-label={`同步远程分支 ${name}`}
                      >
                        ↻
                      </button>
                      <button
                        type="button"
                        className="mini"
                        onClick={() => onPullRemoteLocal(parts.remote, parts.branch, localName)}
                        disabled={busy || isCurrentLocal}
                        title={
                          isCurrentLocal
                            ? `${localName} 是当前分支，请使用顶部「拉取」`
                            : localExists
                              ? `将 ${name} 快进更新到本地 ${localName}（不切换当前分支）`
                              : `拉取 ${name} 为本地分支 ${localName}（不切换当前分支）`
                        }
                        aria-label={`拉取 ${name} 到本地（不切换）`}
                      >
                        ↓
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    className="mini"
                    onClick={() => onPrefill(name)}
                    disabled={busy}
                    title="以此分支为起点创建新分支"
                    aria-label={`基于 ${name} 创建新分支`}
                  >
                    +
                  </button>
                  {parts ? (
                    <button
                      type="button"
                      className="mini"
                      onClick={() => setConfirmRemote(isConfirming ? null : name)}
                      disabled={busy}
                      title="删除远程分支"
                      aria-label={`删除远程分支 ${name}`}
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              </div>
              {isConfirming && parts ? (
                <div className="branch-delete-confirm">
                  <span className="branch-delete-hint">删除远程 {name}？</span>
                  <button
                    type="button"
                    className="mini danger-mini"
                    disabled={busy}
                    onClick={() => {
                      onDeleteRemote(parts.remote, parts.branch)
                      setConfirmRemote(null)
                    }}
                  >
                    确认删除
                  </button>
                  <button type="button" className="mini" onClick={() => setConfirmRemote(null)}>
                    取消
                  </button>
                </div>
              ) : null}
            </div>
          )
        })}
        {filteredRemotes.length === 0 ? <p className="empty">无匹配远程分支</p> : null}
      </div>
    </>
  )
}
