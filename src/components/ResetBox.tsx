import { useState } from 'react'
import Tooltip, { type TooltipItem } from './Tooltip'
import type { RepoStatus } from '../types'
import './ResetBox.css'

interface ResetBoxProps {
  busy: boolean
  status: RepoStatus | null
  onReset: (mode: 'soft' | 'mixed' | 'hard', ref: string, force: boolean) => void
}

type ResetMode = 'soft' | 'hard'

export default function ResetBox({ busy, status, onReset }: ResetBoxProps) {
  const [ref, setRef] = useState('HEAD')
  const [pendingMode, setPendingMode] = useState<ResetMode | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [force, setForce] = useState(false)

  const target = ref.trim() || 'HEAD'
  const ahead = status?.ahead ?? 0
  const hasRemote = status?.upstream !== null

  const softItem: TooltipItem = {
    title: '软回退（Soft Reset）',
    description: (
      <>
        将 HEAD 指向 <code>{target}</code>，<strong>只移动分支指针</strong>，<em>保留工作区改动</em>。这是常用的 <strong>软回退</strong>
        ：撤销提交但保留改动。
      </>
    ),
    command: `git reset --soft ${target}`,
  }
  const hardItem: TooltipItem = {
    title: '硬回退（Hard Reset）',
    description: (
      <>
        将 HEAD 指向 <code>{target}</code>，<strong>同时丢弃工作区改动</strong>并删除目标之后的提交，属于<strong>破坏性操作</strong>。
      </>
    ),
    command: `git reset --hard ${target}`,
  }

  const openConfirm = (mode: ResetMode) => {
    setPendingMode(mode)
    setForce(false)
    setConfirmOpen(true)
  }

  const executeReset = () => {
    if (pendingMode) {
      onReset(pendingMode, target, force)
    }
    setConfirmOpen(false)
    setPendingMode(null)
  }

  const aheadNote =
    ahead === 0 ? (
      <>
        <p>
          当前分支没有未推送的提交（<strong>ahead = 0</strong>），重置是安全的。
        </p>
        <p>
          即使重置后，提交记录仍保留在 <code>reflog</code> 中，可通过 <code>git reflog</code> 找回并 <code>merge</code> 回来。
        </p>
      </>
    ) : (
      <>
        <p>
          当前分支有 <strong>{ahead}</strong> 个未推送的提交（<strong>ahead &gt; 0</strong>）。
        </p>
        <p>
          重置会让这些提交脱离分支历史，<strong>若未推送到远程，它们可能难以找回</strong>。
        </p>
        <p>
          不过提交对象本身仍在 <code>reflog</code> 中一段时间，可通过 <code>git reflog</code> + <code>git merge</code> 尝试挽回。
        </p>
      </>
    )

  return (
    <div className="commit-box-reset">
      <div className="create-row">
        <input value={ref} onChange={(event) => setRef(event.target.value)} placeholder="HEAD" disabled={busy} />
        <Tooltip item={softItem}>
          <button type="button" onClick={() => openConfirm('soft')} disabled={busy}>
            软回退
          </button>
        </Tooltip>
        <Tooltip item={hardItem}>
          <button type="button" onClick={() => openConfirm('hard')} disabled={busy}>
            硬回退
          </button>
        </Tooltip>
      </div>

      {confirmOpen ? (
        <div className="reset-confirm">
          <div className="reset-confirm-head">{pendingMode === 'soft' ? '确认软回退' : '确认硬回退'}</div>
          <div className="reset-confirm-body">
            {hasRemote === false ? <p className="reset-note reset-note-safe">检测不到远程分支，本地操作，重置不会影响任何远程仓库。</p> : null}
            {aheadNote}
          </div>
          <div className="reset-confirm-foot">
            <label className="check force-check">
              <input type="checkbox" checked={force} onChange={(event) => setForce(event.target.checked)} disabled={busy} />
              <strong>-f 强制执行</strong>
              <span className="check-hint">（本次操作有效，执行后自动取消勾选）</span>
            </label>
            <div className="reset-actions">
              <button type="button" className="reset-cancel" onClick={() => setConfirmOpen(false)} disabled={busy}>
                取消
              </button>
              <button type="button" className="reset-ok" onClick={executeReset} disabled={busy}>
                {pendingMode === 'soft' ? '执行软回退' : '执行硬回退'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
