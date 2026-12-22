import { useState } from 'react'
import type { BranchDetail, BranchInfo, RepoInProgress } from '../../types'
import {
  BranchActionTray,
  BranchCreateBox,
  BranchInProgressBanner,
  BranchLocalMeta,
  BranchRemoteSection,
  remoteToLocalName,
} from './BranchPanelParts'
import './branch-shared.css'
import './BranchPanel.css'

export interface BranchPanelActions {
  onSwitch: (name: string) => void
  onCreate: (name: string, from?: string) => void
  onRename: (from: string, to: string) => void
  onDelete: (name: string, force?: boolean) => void
  onMerge: (name: string, options?: { noFf?: boolean; squash?: boolean; abort?: boolean }) => void
  onRebase: (name: string, options?: { abort?: boolean; continue?: boolean }) => void
  onSetUpstream: (name: string, upstream: string) => void
  onUnsetUpstream: (name: string) => void
  onDeleteRemote: (remote: string, name: string) => void
  onSyncRemote: (remote: string, name: string) => void
  onPullRemoteLocal: (remote: string, name: string, localName?: string) => void
  onFetchPrune: () => void
  onCompare: (base?: string, head?: string) => void
  onOpenManager: () => void
}

interface BranchPanelProps extends BranchPanelActions {
  branches: BranchInfo | null
  inProgress: RepoInProgress
  searchQuery?: string
  busy: boolean
}

interface BranchLocalRowProps {
  name: string
  isCurrent: boolean
  detail?: BranchDetail
  remoteBranches: string[]
  busy: boolean
  isRenaming: boolean
  renameDraft: string
  isDeleting: boolean
  forceDelete: boolean
  isExpanded: boolean
  onSwitch: (name: string) => void
  onStartRename: (name: string) => void
  onRenameDraftChange: (value: string) => void
  onSubmitRename: (from: string) => void
  onCancelRename: () => void
  onStartDelete: (name: string, defaultForce: boolean) => void
  onForceDeleteChange: (force: boolean) => void
  onConfirmDelete: (name: string, force: boolean) => void
  onCancelDelete: () => void
  onToggleExpand: (name: string) => void
  onCloseExpand: () => void
  onMerge: BranchPanelActions['onMerge']
  onRebase: BranchPanelActions['onRebase']
  onSetUpstream: BranchPanelActions['onSetUpstream']
  onUnsetUpstream: BranchPanelActions['onUnsetUpstream']
}

function BranchLocalRow({
  name,
  isCurrent,
  detail,
  remoteBranches,
  busy,
  isRenaming,
  renameDraft,
  isDeleting,
  forceDelete,
  isExpanded,
  onSwitch,
  onStartRename,
  onRenameDraftChange,
  onSubmitRename,
  onCancelRename,
  onStartDelete,
  onForceDeleteChange,
  onConfirmDelete,
  onCancelDelete,
  onToggleExpand,
  onCloseExpand,
  onMerge,
  onRebase,
  onSetUpstream,
  onUnsetUpstream,
}: BranchLocalRowProps) {
  if (isRenaming) {
    return (
      <div className="row branch-inline-edit">
        <input
          value={renameDraft}
          onChange={(event) => onRenameDraftChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onSubmitRename(name)
            if (event.key === 'Escape') onCancelRename()
          }}
          aria-label="新分支名称"
          autoFocus
        />
        <button
          type="button"
          className="mini"
          onClick={() => onSubmitRename(name)}
          disabled={busy || renameDraft.trim() === '' || renameDraft.trim() === name}
        >
          保存
        </button>
        <button type="button" className="mini" onClick={onCancelRename}>
          取消
        </button>
      </div>
    )
  }

  return (
    <div className={`branch-row-group${isCurrent ? ' is-current' : ''}${isExpanded || isDeleting ? ' is-open' : ''}`}>
      <div className={`row${isCurrent ? ' active' : ''}`}>
        <button type="button" className="row-path" onClick={() => onSwitch(name)} disabled={isCurrent || busy}>
          <span className="path">{name}</span>
        </button>
        {isCurrent ? <span className="tag">当前</span> : null}
        <div className="branch-row-actions">
          <button
            type="button"
            className={`mini${isExpanded ? ' is-active' : ''}`}
            onClick={() => onToggleExpand(name)}
            disabled={busy}
            title="更多分支操作（合并 / 变基 / 上游）"
            aria-label={`更多操作 ${name}`}
          >
            ⋯
          </button>
          <button
            type="button"
            className="mini"
            onClick={() => onStartRename(name)}
            disabled={busy}
            title="重命名分支"
            aria-label={`重命名分支 ${name}`}
          >
            ✎
          </button>
          {isCurrent ? null : (
            <button
              type="button"
              className="mini"
              onClick={() => onStartDelete(name, detail?.isMerged === false)}
              disabled={busy}
              title="删除分支"
              aria-label={`删除分支 ${name}`}
            >
              ×
            </button>
          )}
        </div>
      </div>
      {detail ? <BranchLocalMeta detail={detail} /> : null}
      {isExpanded ? (
        <BranchActionTray
          name={name}
          isCurrent={isCurrent}
          currentUpstream={detail?.upstream ?? null}
          remoteBranches={remoteBranches}
          busy={busy}
          onMerge={(target, opts) => onMerge(target, opts)}
          onRebase={(target) => onRebase(target)}
          onSetUpstream={onSetUpstream}
          onUnsetUpstream={onUnsetUpstream}
          onClose={onCloseExpand}
        />
      ) : null}
      {isDeleting ? (
        <div className="branch-delete-confirm">
          <label className="branch-force-check" title="对应 git branch -D（删除未合并分支）">
            <input type="checkbox" checked={forceDelete} onChange={(event) => onForceDeleteChange(event.target.checked)} />
            强制 (-D)
          </label>
          <button type="button" className="mini danger-mini" disabled={busy} onClick={() => onConfirmDelete(name, forceDelete)}>
            {forceDelete ? '强制删除' : '删除'}
          </button>
          <button type="button" className="mini" onClick={onCancelDelete}>
            取消
          </button>
        </div>
      ) : null}
    </div>
  )
}

export default function BranchPanel({
  branches,
  inProgress,
  searchQuery = '',
  busy,
  onSwitch,
  onCreate,
  onRename,
  onDelete,
  onMerge,
  onRebase,
  onSetUpstream,
  onUnsetUpstream,
  onDeleteRemote,
  onSyncRemote,
  onPullRemoteLocal,
  onFetchPrune,
  onCompare,
  onOpenManager,
}: BranchPanelProps) {
  const [draft, setDraft] = useState('')
  const [createFrom, setCreateFrom] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const [forceDelete, setForceDelete] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  const query = searchQuery.trim().toLowerCase()
  const localBranches = branches?.all ?? []
  const remoteBranches = branches?.remotes ?? []
  const detailsMap = new Map((branches?.details ?? []).map((item) => [item.name, item]))
  const filteredLocal = localBranches.filter((name) => !query || name.toLowerCase().includes(query))
  const filteredRemotes = remoteBranches.filter((name) => !query || name.toLowerCase().includes(query))

  function submitCreate() {
    const name = draft.trim()
    if (!name) return
    if (createFrom) onCreate(name, createFrom)
    else onCreate(name)
    setDraft('')
    setCreateFrom('')
  }

  function submitRename(from: string) {
    const to = renameDraft.trim()
    if (!to || to === from) {
      setRenaming(null)
      return
    }
    onRename(from, to)
    setRenaming(null)
  }

  function prefillFromRemote(remote: string) {
    setCreateFrom(remote)
    const suggested = remoteToLocalName(remote)
    if (!draft.trim()) setDraft(localBranches.includes(suggested) ? '' : suggested)
  }

  return (
    <div className="panel">
      <BranchInProgressBanner
        inProgress={inProgress}
        busy={busy}
        onMergeAbort={() => onMerge('', { abort: true })}
        onRebaseAbort={() => onRebase('', { abort: true })}
        onRebaseContinue={() => onRebase('', { continue: true })}
      />

      <div className="section-title branch-section-head">
        <span>
          本地分支 <span className="section-count">{query ? `${filteredLocal.length}/${localBranches.length}` : localBranches.length}</span>
        </span>
        <div className="branch-head-actions">
          <button type="button" className="mini branch-manager-btn" onClick={onOpenManager} title="打开分支全景管理面板（时间线、重合分析与元信息）">
            管理面板
          </button>
          <button
            type="button"
            className="mini"
            onClick={() =>
              onCompare(
                branches?.current ?? localBranches[0],
                localBranches.find((n) => n !== branches?.current),
              )
            }
            disabled={localBranches.length + remoteBranches.length < 2}
            title="对比两个分支之间的提交和文件差异"
          >
            对比
          </button>
        </div>
      </div>

      <div className="branch-list">
        {filteredLocal.map((name) => (
          <BranchLocalRow
            key={name}
            name={name}
            isCurrent={name === branches?.current}
            detail={detailsMap.get(name)}
            remoteBranches={remoteBranches}
            busy={busy}
            isRenaming={renaming === name}
            renameDraft={renameDraft}
            isDeleting={deleting === name}
            forceDelete={forceDelete}
            isExpanded={expanded === name}
            onSwitch={onSwitch}
            onStartRename={(target) => {
              setDeleting(null)
              setExpanded(null)
              setRenaming(target)
              setRenameDraft(target)
            }}
            onRenameDraftChange={setRenameDraft}
            onSubmitRename={submitRename}
            onCancelRename={() => setRenaming(null)}
            onStartDelete={(target, defaultForce) => {
              setRenaming(null)
              setExpanded(null)
              setDeleting(target)
              setForceDelete(defaultForce)
            }}
            onForceDeleteChange={setForceDelete}
            onConfirmDelete={(target, force) => {
              onDelete(target, force)
              setDeleting(null)
              setForceDelete(false)
            }}
            onCancelDelete={() => setDeleting(null)}
            onToggleExpand={(target) => {
              setDeleting(null)
              setRenaming(null)
              setExpanded(expanded === target ? null : target)
            }}
            onCloseExpand={() => setExpanded(null)}
            onMerge={onMerge}
            onRebase={onRebase}
            onSetUpstream={onSetUpstream}
            onUnsetUpstream={onUnsetUpstream}
          />
        ))}
        {localBranches.length > 0 && filteredLocal.length === 0 ? <p className="empty">无匹配本地分支</p> : null}
      </div>

      <BranchCreateBox
        draft={draft}
        createFrom={createFrom}
        localBranches={localBranches}
        remoteBranches={remoteBranches}
        busy={busy}
        onDraftChange={setDraft}
        onFromChange={setCreateFrom}
        onSubmit={submitCreate}
      />

      <BranchRemoteSection
        remoteBranches={remoteBranches}
        filteredRemotes={filteredRemotes}
        localBranches={localBranches}
        current={branches?.current ?? null}
        query={query}
        busy={busy}
        onSwitch={onSwitch}
        onCreate={onCreate}
        onPrefill={prefillFromRemote}
        onSyncRemote={onSyncRemote}
        onPullRemoteLocal={onPullRemoteLocal}
        onDeleteRemote={onDeleteRemote}
        onFetchPrune={onFetchPrune}
      />
    </div>
  )
}
