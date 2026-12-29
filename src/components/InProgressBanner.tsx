import type { RepoInProgress } from '../types'
import './InProgressBanner.css'

interface InProgressBannerProps {
  inProgress: RepoInProgress
  unmergedCount: number
  busy: boolean
  onMergeAbort: () => void
  onRebaseContinue: () => void
  onRebaseSkip: () => void
  onRebaseAbort: () => void
  onCherryPickContinue: () => void
  onCherryPickSkip: () => void
  onCherryPickAbort: () => void
}

const LABELS: Record<Exclude<RepoInProgress, null | 'BISECT'>, string> = {
  MERGE: '合并 (Merge)',
  REBASE: '变基 (Rebase)',
  'CHERRY-PICK': '遴选提交 (Cherry-pick)',
}

export default function InProgressBanner({
  inProgress,
  unmergedCount,
  busy,
  onMergeAbort,
  onRebaseContinue,
  onRebaseSkip,
  onRebaseAbort,
  onCherryPickContinue,
  onCherryPickSkip,
  onCherryPickAbort,
}: InProgressBannerProps) {
  if (inProgress !== 'MERGE' && inProgress !== 'REBASE' && inProgress !== 'CHERRY-PICK') return null

  const handleContinue = inProgress === 'REBASE' ? onRebaseContinue : onCherryPickContinue
  const handleSkip = inProgress === 'REBASE' ? onRebaseSkip : onCherryPickSkip
  const handleAbort = inProgress === 'MERGE' ? onMergeAbort : inProgress === 'REBASE' ? onRebaseAbort : onCherryPickAbort

  return (
    <div className="inprogress-banner" role="alert">
      <div className="inprogress-banner-info">
        <span className="inprogress-banner-title">当前正在进行 {LABELS[inProgress]}</span>
        {unmergedCount > 0 ? <span className="inprogress-conflict-badge">⚠ {unmergedCount} 个冲突文件</span> : null}
        <span className="inprogress-banner-hint">
          {unmergedCount > 0
            ? '请解决冲突并暂存后点击「继续」，也可选择「跳过」或「中止」'
            : inProgress === 'MERGE'
              ? '确认改动并提交，或中止此次合并'
              : '可继续当前操作、跳过当前提交或中止'}
        </span>
      </div>
      <div className="inprogress-banner-actions">
        {inProgress === 'MERGE' ? null : (
          <>
            <button type="button" className="inprogress-btn is-primary" onClick={handleContinue} disabled={busy} title="继续当前操作 (--continue)">
              继续
            </button>
            <button type="button" className="inprogress-btn" onClick={handleSkip} disabled={busy} title="跳过当前提交 (--skip)">
              跳过
            </button>
          </>
        )}
        <button type="button" className="inprogress-btn is-danger" onClick={handleAbort} disabled={busy} title="中止并恢复到操作前状态 (--abort)">
          中止
        </button>
      </div>
    </div>
  )
}
