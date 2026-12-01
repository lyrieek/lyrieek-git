import type { CommitEntry, FileChange, RepoStatus } from '../types'

interface AppModalsProps {
  stashPromptEntry: CommitEntry | null
  status: RepoStatus | null
  hiddenCount: number
  onCloseStashPrompt: () => void
  onConfirmSwitch: (withStash: boolean) => void
  deleteTarget: FileChange | null
  onCloseDeleteTarget: () => void
  onConfirmDeleteFile: () => void
  switchError: { target: CommitEntry; actualOid: string; command: string } | null
  onCloseSwitchError: () => void
}

export default function AppModals({
  stashPromptEntry,
  status,
  hiddenCount,
  onCloseStashPrompt,
  onConfirmSwitch,
  deleteTarget,
  onCloseDeleteTarget,
  onConfirmDeleteFile,
  switchError,
  onCloseSwitchError,
}: AppModalsProps) {
  return (
    <>
      {stashPromptEntry ? (
        <div className="modal-backdrop" onClick={onCloseStashPrompt}>
          <div className="modal-panel confirm-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-head">
              <span className="modal-title">切换提交警告</span>
            </div>
            <div className="confirm-modal-body">
              <p>
                即将切换到提交 <code>{stashPromptEntry.short}</code>（{stashPromptEntry.subject}）：
              </p>
              <ul className="confirm-modal-list">
                {(status?.changes.length ?? 0) > 0 ? <li>当前工作区有 {status?.changes.length} 个未提交改动文件</li> : null}
                {hiddenCount > 0 ? <li>当前有 {hiddenCount} 个隐藏（假定不变）文件，可能与目标提交产生冲突</li> : null}
              </ul>
              <p className="muted">是否先将工作区改动暂存到 Stash 再切换？</p>
            </div>
            <div className="confirm-modal-actions">
              <button type="button" onClick={onCloseStashPrompt}>
                取消
              </button>
              <button type="button" onClick={() => onConfirmSwitch(false)}>
                直接切换
              </button>
              {(status?.changes.length ?? 0) > 0 ? (
                <button type="button" className="primary-btn" onClick={() => onConfirmSwitch(true)}>
                  暂存 (Stash) 并切换
                </button>
              ) : null}
            </div>
          </div>
        </div>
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
