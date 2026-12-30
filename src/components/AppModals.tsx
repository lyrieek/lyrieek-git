import { useEffect, useState, type ReactNode } from 'react'
import * as api from '../api'
import type { CommitEntry, FileChange, RepoInProgress, RepoStatus } from '../types'
import type { PendingBranchSwitch } from '../use-branch-switch'
import './AppModals.css'

export interface CherryPickConfirmOptions {
  ref: string
  noCommit: boolean
  recordOrigin: boolean
  mainline?: number
}

interface AppModalsProps {
  project: string
  inProgress: RepoInProgress
  busy: boolean
  stashPromptEntry: CommitEntry | null
  status: RepoStatus | null
  hiddenCount: number
  onCloseStashPrompt: () => void
  onConfirmSwitch: (withStash: boolean) => void
  branchPrompt: PendingBranchSwitch | null
  onCloseBranchPrompt: () => void
  onConfirmBranchSwitch: (withStash: boolean) => void
  branchFromCommit: CommitEntry | null
  onCloseBranchFromCommit: () => void
  onConfirmBranchFromCommit: (name: string, from: string) => void
  cherryPickTarget: CommitEntry | null
  onCloseCherryPick: () => void
  onConfirmCherryPick: (options: CherryPickConfirmOptions) => void
  deleteTarget: FileChange | null
  onCloseDeleteTarget: () => void
  onConfirmDeleteFile: () => void
  discardTargets: FileChange[] | null
  onCloseDiscardTargets: () => void
  onConfirmDiscardFiles: (paths: string[]) => void
  switchError: { target: CommitEntry; actualOid: string; command: string } | null
  onCloseSwitchError: () => void
}

function StashSwitchConfirmModal({
  title,
  description,
  changeCount,
  hiddenCount,
  hiddenHint,
  promptText,
  onClose,
  onConfirm,
}: {
  title: string
  description: ReactNode
  changeCount: number
  hiddenCount: number
  hiddenHint: string
  promptText: string
  onClose: () => void
  onConfirm: (withStash: boolean) => void
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel confirm-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <span className="modal-title">{title}</span>
        </div>
        <div className="confirm-modal-body">
          <p>{description}</p>
          <ul className="confirm-modal-list">
            {changeCount > 0 ? <li>当前工作区有 {changeCount} 个未提交改动文件</li> : null}
            {hiddenCount > 0 ? <li>{hiddenHint}</li> : null}
          </ul>
          <p className="muted">{promptText}</p>
        </div>
        <div className="confirm-modal-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="button" onClick={() => onConfirm(false)}>
            直接切换
          </button>
          {changeCount > 0 ? (
            <button type="button" className="primary-btn" onClick={() => onConfirm(true)}>
              暂存 (Stash) 并切换
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function BranchFromCommitModal({
  commit,
  onClose,
  onConfirm,
}: {
  commit: CommitEntry
  onClose: () => void
  onConfirm: (name: string, from: string) => void
}) {
  const [newBranchName, setNewBranchName] = useState('')

  useEffect(() => {
    setNewBranchName('')
  }, [commit])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel confirm-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <span className="modal-title">从提交创建分支</span>
        </div>
        <div className="confirm-modal-body">
          <p>
            基于提交 <code>{commit.short}</code>（{commit.subject}）创建新分支：
          </p>
          <input
            className="modal-input"
            value={newBranchName}
            onChange={(event) => setNewBranchName(event.target.value)}
            placeholder="例如 feat/from-commit"
            autoFocus
            onKeyDown={(event) => {
              if (event.key === 'Enter' && newBranchName.trim()) {
                onConfirm(newBranchName.trim(), commit.hash)
              }
              if (event.key === 'Escape') onClose()
            }}
          />
        </div>
        <div className="confirm-modal-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="primary-btn"
            disabled={newBranchName.trim() === ''}
            onClick={() => onConfirm(newBranchName.trim(), commit.hash)}
          >
            创建并切换
          </button>
        </div>
      </div>
    </div>
  )
}

function CherryPickModal({
  project,
  commit,
  status,
  inProgress,
  busy,
  onClose,
  onConfirm,
}: {
  project: string
  commit: CommitEntry
  status: RepoStatus | null
  inProgress: RepoInProgress
  busy: boolean
  onClose: () => void
  onConfirm: (options: CherryPickConfirmOptions) => void
}) {
  const [noCommit, setNoCommit] = useState(false)
  const [recordOrigin, setRecordOrigin] = useState(false)
  const [mainline, setMainline] = useState(1)
  const [parents, setParents] = useState<string[]>([])
  const [totalFiles, setTotalFiles] = useState<number | null>(null)
  const [loadingSummary, setLoadingSummary] = useState(false)

  useEffect(() => {
    setNoCommit(false)
    setRecordOrigin(false)
    setMainline(1)
    setParents([])
    setTotalFiles(null)
    if (!project) return
    let cancelled = false
    setLoadingSummary(true)
    api
      .fetchCommitSummary(project, commit.hash)
      .then((res) => {
        if (cancelled) return
        setParents(res.commit.parents)
        setTotalFiles(res.totalFiles)
      })
      .catch(() => {
        if (!cancelled) {
          setParents([])
          setTotalFiles(null)
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSummary(false)
      })
    return () => {
      cancelled = true
    }
  }, [project, commit.hash])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const isMergeCommit = parents.length > 1
  const changeCount = status?.changes.length ?? 0
  const targetLabel = status?.branch || (status?.oid ? `游离 HEAD (${status.oid.slice(0, 7)})` : '当前 HEAD')
  const cmdParts = ['git', 'cherry-pick']
  if (noCommit) cmdParts.push('--no-commit')
  if (recordOrigin && !noCommit) cmdParts.push('-x')
  if (isMergeCommit) cmdParts.push('-m', String(mainline))
  cmdParts.push(commit.short)

  function handleSubmit() {
    if (busy || inProgress) return
    onConfirm({
      ref: commit.hash,
      noCommit,
      recordOrigin: !noCommit && recordOrigin,
      ...(isMergeCommit ? { mainline } : {}),
    })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel confirm-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <span className="modal-title">遴选提交 (Cherry-pick)</span>
        </div>
        <div className="confirm-modal-body">
          <p>
            将提交 <code>{commit.short}</code> 应用到当前 <code>{targetLabel}</code>：
          </p>
          <div className="cherry-pick-summary">
            <div className="cherry-pick-subject">{commit.subject}</div>
            <div className="cherry-pick-meta muted">
              {commit.author}
              {loadingSummary ? ' · 正在读取提交详情…' : totalFiles === null ? '' : ` · ${totalFiles} 个改动文件`}
              {isMergeCommit ? ` · 合并提交 (${parents.length} 个父提交)` : ''}
            </div>
          </div>

          {inProgress ? (
            <ul className="confirm-modal-list">
              <li>仓库正处于 {inProgress} 状态，请先完成或中止后再执行遴选</li>
            </ul>
          ) : null}

          {changeCount > 0 ? (
            <ul className="confirm-modal-list">
              <li>当前工作区有 {changeCount} 个未提交改动文件，若与目标提交重叠可能会导致遴选失败</li>
            </ul>
          ) : null}

          <div className="cherry-pick-options">
            {isMergeCommit ? (
              <label className="cherry-pick-mainline">
                <span>主线父提交 (-m)</span>
                <select value={mainline} onChange={(event) => setMainline(Number(event.target.value))}>
                  {parents.map((parentHash, idx) => (
                    <option key={parentHash} value={idx + 1}>
                      {idx + 1} — {parentHash.slice(0, 7)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <label className="cherry-pick-check">
              <input
                type="checkbox"
                checked={recordOrigin && !noCommit}
                disabled={noCommit}
                onChange={(event) => setRecordOrigin(event.target.checked)}
              />
              <span>
                记录来源提交信息 (<code>-x</code>)
              </span>
            </label>

            <label className="cherry-pick-check">
              <input type="checkbox" checked={noCommit} onChange={(event) => setNoCommit(event.target.checked)} />
              <span>
                仅应用改动到工作区/暂存区，不自动提交 (<code>--no-commit</code>)
              </span>
            </label>
          </div>

          <pre className="switch-error-cmd">{cmdParts.join(' ')}</pre>
        </div>
        <div className="confirm-modal-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="button" className="primary-btn" disabled={busy || Boolean(inProgress) || loadingSummary} onClick={handleSubmit}>
            执行 Cherry-pick
          </button>
        </div>
      </div>
    </div>
  )
}

function DiscardConfirmModal({
  targets,
  busy,
  onClose,
  onConfirm,
}: {
  targets: FileChange[]
  busy: boolean
  onClose: () => void
  onConfirm: (paths: string[]) => void
}) {
  const [checkedPaths, setCheckedPaths] = useState<string[]>(() => targets.map((item) => item.path))

  useEffect(() => {
    setCheckedPaths(targets.map((item) => item.path))
  }, [targets])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const isBatch = targets.length > 1
  const selectedSet = new Set(checkedPaths)
  const allSelected = checkedPaths.length === targets.length

  function togglePath(filePath: string) {
    setCheckedPaths((prev) => (prev.includes(filePath) ? prev.filter((item) => item !== filePath) : [...prev, filePath]))
  }

  function toggleAll() {
    setCheckedPaths(allSelected ? [] : targets.map((item) => item.path))
  }

  const previewPaths = checkedPaths.slice(0, 4)
  const cmdPreview =
    checkedPaths.length > 0
      ? `git restore --worktree -- ${previewPaths.join(' ')}${checkedPaths.length > 4 ? ` …(+${checkedPaths.length - 4})` : ''}`
      : 'git restore --worktree -- <未选择文件>'

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel confirm-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <span className="modal-title error-modal-title">{isBatch ? `确认放弃 ${targets.length} 个文件的改动` : '确认放弃工作区改动'}</span>
        </div>
        <div className="confirm-modal-body">
          {isBatch ? (
            <>
              <div className="discard-list-head">
                <span>选择要放弃未暂存改动的文件：</span>
                <button type="button" className="discard-toggle-all" onClick={toggleAll}>
                  {allSelected ? '取消全选' : '全选'}
                </button>
              </div>
              <div className="discard-file-list">
                {targets.map((change) => (
                  <label key={change.path} className="discard-file-item">
                    <input type="checkbox" checked={selectedSet.has(change.path)} onChange={() => togglePath(change.path)} />
                    <span className={`code kind-${change.kind}`}>{change.worktree === '.' ? ' ' : change.worktree}</span>
                    <span className="discard-file-path" title={change.path}>
                      {change.path}
                    </span>
                  </label>
                ))}
              </div>
            </>
          ) : (
            <p>
              确定要放弃工作区对 <code>{targets[0]?.path}</code> 的未暂存改动吗？
            </p>
          )}
          <ul className="confirm-modal-list">
            <li>该操作会用暂存区（或 HEAD）内容覆盖工作区文件</li>
            <li>未暂存的本地修改将永久丢失，无法通过 Git 找回</li>
          </ul>
          <pre className="switch-error-cmd">{cmdPreview}</pre>
        </div>
        <div className="confirm-modal-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="button" className="danger-btn" disabled={busy || checkedPaths.length === 0} onClick={() => onConfirm(checkedPaths)}>
            {isBatch ? `确认放弃 (${checkedPaths.length})` : '确认放弃'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function AppModals({
  project,
  inProgress,
  busy,
  stashPromptEntry,
  status,
  hiddenCount,
  onCloseStashPrompt,
  onConfirmSwitch,
  branchPrompt,
  onCloseBranchPrompt,
  onConfirmBranchSwitch,
  branchFromCommit,
  onCloseBranchFromCommit,
  onConfirmBranchFromCommit,
  cherryPickTarget,
  onCloseCherryPick,
  onConfirmCherryPick,
  deleteTarget,
  onCloseDeleteTarget,
  onConfirmDeleteFile,
  discardTargets,
  onCloseDiscardTargets,
  onConfirmDiscardFiles,
  switchError,
  onCloseSwitchError,
}: AppModalsProps) {
  const changeCount = status?.changes.length ?? 0

  return (
    <>
      {stashPromptEntry ? (
        <StashSwitchConfirmModal
          title="切换提交警告"
          description={
            <>
              即将切换到提交 <code>{stashPromptEntry.short}</code>（{stashPromptEntry.subject}）：
            </>
          }
          changeCount={changeCount}
          hiddenCount={hiddenCount}
          hiddenHint={`当前有 ${hiddenCount} 个隐藏（假定不变）文件，可能与目标提交产生冲突`}
          promptText="是否先将工作区改动暂存到 Stash 再切换？"
          onClose={onCloseStashPrompt}
          onConfirm={onConfirmSwitch}
        />
      ) : null}

      {branchPrompt ? (
        <StashSwitchConfirmModal
          title={branchPrompt.kind === 'create' ? '创建并切换分支警告' : '切换分支警告'}
          description={
            branchPrompt.kind === 'create' ? (
              <>
                即将基于 <code>{branchPrompt.from ?? 'HEAD'}</code> 创建并切换到分支 <code>{branchPrompt.name}</code>：
              </>
            ) : (
              <>
                即将切换到分支 <code>{branchPrompt.name}</code>：
              </>
            )
          }
          changeCount={changeCount}
          hiddenCount={hiddenCount}
          hiddenHint={`当前有 ${hiddenCount} 个隐藏（假定不变）文件，可能与目标分支产生冲突`}
          promptText="是否先将工作区改动暂存到 Stash 再继续？"
          onClose={onCloseBranchPrompt}
          onConfirm={onConfirmBranchSwitch}
        />
      ) : null}

      {branchFromCommit ? (
        <BranchFromCommitModal commit={branchFromCommit} onClose={onCloseBranchFromCommit} onConfirm={onConfirmBranchFromCommit} />
      ) : null}

      {cherryPickTarget ? (
        <CherryPickModal
          project={project}
          commit={cherryPickTarget}
          status={status}
          inProgress={inProgress}
          busy={busy}
          onClose={onCloseCherryPick}
          onConfirm={onConfirmCherryPick}
        />
      ) : null}

      {deleteTarget ? (
        <div className="modal-backdrop" onClick={onCloseDeleteTarget}>
          <div className="modal-panel confirm-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-head">
              <span className="modal-title error-modal-title">确认删除文件</span>
            </div>
            <div className="confirm-modal-body">
              <p>
                确定要从工作区删除 <code>{deleteTarget.path}</code> 吗？
              </p>
              {deleteTarget.kind === 'untracked' || deleteTarget.kind === 'ignored' ? (
                <p>该文件尚未纳入 Git 跟踪，删除后将无法通过 Git 恢复。</p>
              ) : null}
            </div>
            <div className="confirm-modal-actions">
              <button type="button" onClick={onCloseDeleteTarget}>
                取消
              </button>
              <button type="button" className="danger-btn" onClick={onConfirmDeleteFile}>
                确认删除
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {discardTargets && discardTargets.length > 0 ? (
        <DiscardConfirmModal targets={discardTargets} busy={busy} onClose={onCloseDiscardTargets} onConfirm={onConfirmDiscardFiles} />
      ) : null}

      {switchError ? (
        <div className="modal-backdrop" onClick={onCloseSwitchError}>
          <div className="modal-panel confirm-modal" onClick={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className="modal-head">
              <span className="modal-title error-modal-title">切换没有成功</span>
            </div>
            <div className="confirm-modal-body">
              <p>
                执行切换后查询 <code>status</code>，发现当前 HEAD（<code>{switchError.actualOid.slice(0, 7)}</code>）仍不是目标提交{' '}
                <code>{switchError.target.short}</code>。
              </p>
              <p>可能原因：</p>
              <ul className="confirm-modal-list">
                <li>当前仓库的 HEAD 已指向其他分支或未实际发生分离切换</li>
                <li>工作区存在未追踪、隐藏或假定不变文件导致切换未生效</li>
                <li>服务端仍运行旧构建或命令执行后仓库状态未变更</li>
                <li>仓库正处于 rebase / merge / cherry-pick 等特殊状态</li>
              </ul>
              <p>刚才执行的切换命令：</p>
              <pre className="switch-error-cmd">{switchError.command}</pre>
            </div>
            <div className="confirm-modal-actions">
              <button type="button" className="primary-btn" onClick={onCloseSwitchError}>
                知道了
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
