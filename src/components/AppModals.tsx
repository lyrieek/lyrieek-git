import { useEffect, useState, type ReactNode } from 'react'
import type { CommitEntry, FileChange, RepoStatus } from '../types'
import type { PendingBranchSwitch } from '../use-branch-switch'
import './AppModals.css'

interface AppModalsProps {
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
  deleteTarget: FileChange | null
  onCloseDeleteTarget: () => void
  onConfirmDeleteFile: () => void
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

export default function AppModals({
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
  deleteTarget,
  onCloseDeleteTarget,
  onConfirmDeleteFile,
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
