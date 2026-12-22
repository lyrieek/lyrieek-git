import { useState } from 'react'
import type { BatchDeleteBranchesResponse, BranchMergeCheckResult, BranchOverlapDetail, BranchOverlapPair, BranchOverviewItem } from '../../types'
import { formatDurationSpan, formatShortDate, formatShortDateTime, formatSpaceSummary, type TimelineWindow } from './branch-manager-format'
import './branch-shared.css'
import './BranchManagerParts.css'

export {
  formatDurationSpan,
  formatRelativeTime,
  formatShortDate,
  formatShortDateTime,
  formatSpaceSummary,
  type TimelineWindow,
} from './branch-manager-format'
export { BranchOverviewCard } from './BranchOverviewCard'
export { BranchRemoteManagerTab } from './BranchRemoteManagerTab'

const WINDOW_MS: Record<Exclude<TimelineWindow, 'all'>, number> = {
  '7d': 7 * 86_400_000,
  '30d': 30 * 86_400_000,
  '90d': 90 * 86_400_000,
}

export function BranchTimelineChart({
  branches,
  timelineMin,
  timelineMax,
  timeWindow,
  onTimeWindowChange,
  selectedBranches,
  onToggleBranch,
  onInspectOverlapPair,
}: {
  branches: BranchOverviewItem[]
  timelineMin: number
  timelineMax: number
  timeWindow: TimelineWindow
  onTimeWindowChange: (next: TimelineWindow) => void
  selectedBranches: string[]
  onToggleBranch: (name: string) => void
  onInspectOverlapPair: (branchA: string, branchB: string, startTs: number, endTs: number) => void
}) {
  if (branches.length === 0) return null
  const viewMax = timelineMax
  const viewMin = timeWindow === 'all' ? timelineMin : Math.max(timelineMin, viewMax - WINDOW_MS[timeWindow])
  const range = Math.max(1, viewMax - viewMin)
  const midTs = viewMin + Math.floor(range / 2)

  let overlapBand: { branchA: string; branchB: string; startTs: number; endTs: number; leftPct: number; widthPct: number } | null = null
  if (selectedBranches.length === 2) {
    const first = branches.find((item) => item.name === selectedBranches[0])
    const second = branches.find((item) => item.name === selectedBranches[1])
    if (first && second) {
      const oStart = Math.max(first.startTs, second.startTs)
      const oEnd = Math.min(first.endTs, second.endTs)
      if (oStart <= oEnd) {
        const clampedStart = Math.max(viewMin, oStart)
        const clampedEnd = Math.min(viewMax, oEnd)
        const leftPct = Math.max(0, Math.min(99, ((clampedStart - viewMin) / range) * 100))
        const widthPct = Math.max(1, Math.min(100 - leftPct, ((clampedEnd - clampedStart) / range) * 100))
        overlapBand = { branchA: first.name, branchB: second.name, startTs: oStart, endTs: oEnd, leftPct, widthPct }
      }
    }
  }

  return (
    <section className="bm-timeline-card">
      <div className="bm-timeline-topbar">
        <div className="bm-timeline-title-group">
          <span className="bm-section-label">分支生命周期时间线</span>
          <span className="bm-timeline-hint">点击 2 条分支可高亮重合区间</span>
        </div>
        <div className="bm-timeline-controls">
          {overlapBand ? (
            <button
              type="button"
              className="mini branch-manager-btn"
              onClick={() => onInspectOverlapPair(overlapBand.branchA, overlapBand.branchB, overlapBand.startTs, overlapBand.endTs)}
            >
              查看重合详情 ({formatDurationSpan(overlapBand.endTs - overlapBand.startTs)})
            </button>
          ) : null}
          <div className="bm-zoom-group">
            {(['7d', '30d', '90d', 'all'] as const).map((key) => (
              <button key={key} type="button" className={`mini${timeWindow === key ? ' is-active' : ''}`} onClick={() => onTimeWindowChange(key)}>
                {key === '7d' ? '7天' : key === '30d' ? '30天' : key === '90d' ? '90天' : '全部'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="bm-timeline-head">
        <span />
        <div className="bm-timeline-axis">
          <span>{formatShortDate(viewMin)}</span>
          <span>{formatShortDate(midTs)}</span>
          <span>{formatShortDate(viewMax)}</span>
        </div>
        <span className="bm-timeline-span">跨越时长</span>
      </div>

      <div className="bm-timeline-rows">
        {branches.map((item) => {
          const visibleStart = Math.max(viewMin, item.startTs)
          const visibleEnd = Math.min(viewMax, item.endTs)
          const outOfRange = item.endTs < viewMin
          const leftPct = outOfRange ? 0 : ((visibleStart - viewMin) / range) * 100
          const widthPct = outOfRange ? 0 : ((visibleEnd - visibleStart) / range) * 100
          const isSelected = selectedBranches.includes(item.name)
          const tone = item.current ? 'is-current' : item.upstreamGone ? 'is-gone' : item.isMerged ? 'is-merged' : 'is-normal'
          return (
            <button
              key={item.name}
              type="button"
              className={`bm-timeline-row${isSelected ? ' is-selected' : ''}`}
              onClick={() => onToggleBranch(item.name)}
              title={`${item.name}：${formatShortDateTime(item.firstCommit.date)} → ${formatShortDateTime(item.lastCommit.date)}（跨越 ${formatDurationSpan(item.spanMs)}）`}
            >
              <span className="bm-timeline-name">
                <span className={`bm-dot ${tone}`} />
                <span className="path">{item.name}</span>
              </span>
              <span className="bm-timeline-track">
                {overlapBand && isSelected ? (
                  <span className="bm-timeline-overlap-band" style={{ left: `${overlapBand.leftPct}%`, width: `${overlapBand.widthPct}%` }} />
                ) : null}
                {outOfRange ? null : (
                  <span
                    className={`bm-timeline-bar ${tone}`}
                    style={{ left: `${Math.min(98, leftPct)}%`, width: `${Math.max(1.2, Math.min(100 - leftPct, widthPct))}%` }}
                  />
                )}
              </span>
              <span className="bm-timeline-span">{formatDurationSpan(item.spanMs)}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function BranchBatchCleanupBar({
  selectedNames,
  mergedCount,
  goneCount,
  busy,
  batchResult,
  singleDeleteNotice,
  onSelectMerged,
  onSelectGone,
  onClearSelection,
  onExecuteBatchDelete,
  onDismissResult,
}: {
  selectedNames: string[]
  mergedCount: number
  goneCount: number
  busy: boolean
  batchResult: BatchDeleteBranchesResponse | null
  singleDeleteNotice: string | null
  onSelectMerged: () => void
  onSelectGone: () => void
  onClearSelection: () => void
  onExecuteBatchDelete: (options: { force: boolean; deleteRemote: boolean }) => void
  onDismissResult: () => void
}) {
  const [force, setForce] = useState(false)
  const [deleteRemote, setDeleteRemote] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const okLocal = batchResult ? batchResult.results.filter((r) => r.localDeleted).length : 0
  const failLocal = batchResult ? batchResult.results.length - okLocal : 0
  const okRemote = batchResult ? batchResult.results.filter((r) => r.remoteDeleted === true).length : 0
  const failRemote = batchResult ? batchResult.results.filter((r) => r.remoteDeleted === false).length : 0

  return (
    <div className="bm-batch-wrap">
      <div className="bm-batch-bar">
        <div className="bm-batch-left">
          <span className="bm-section-label">批量清理</span>
          <button type="button" className="mini" onClick={onSelectMerged} disabled={mergedCount === 0 || busy}>
            全选已合并 ({mergedCount})
          </button>
          <button type="button" className="mini" onClick={onSelectGone} disabled={goneCount === 0 || busy}>
            全选远程失效 ({goneCount})
          </button>
          {selectedNames.length > 0 ? (
            <button
              type="button"
              className="mini"
              onClick={() => {
                setConfirming(false)
                onClearSelection()
              }}
            >
              清空选择 ({selectedNames.length})
            </button>
          ) : null}
        </div>

        {selectedNames.length > 0 ? (
          <div className="bm-batch-right">
            <label className="branch-tray-check" title="对应 git branch -D（删除未合并分支）">
              <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} disabled={busy} />
              强制删除 (-D)
            </label>
            <label
              className={`branch-tray-check${deleteRemote ? ' is-danger-check' : ''}`}
              title="危险操作：默认关闭，勾选后会同时删除对应上游远程分支"
            >
              <input type="checkbox" checked={deleteRemote} onChange={(e) => setDeleteRemote(e.target.checked)} disabled={busy} />
              同时删除远程分支
            </label>
            {confirming ? (
              <>
                <button
                  type="button"
                  className="mini danger-mini"
                  disabled={busy}
                  onClick={() => {
                    setConfirming(false)
                    onExecuteBatchDelete({ force, deleteRemote })
                    setDeleteRemote(false)
                  }}
                >
                  确认删除 {selectedNames.length} 个{deleteRemote ? '（含远程）' : ''}
                </button>
                <button type="button" className="mini" onClick={() => setConfirming(false)} disabled={busy}>
                  取消
                </button>
              </>
            ) : (
              <button type="button" className="mini danger-mini" disabled={busy} onClick={() => setConfirming(true)}>
                批量删除 ({selectedNames.length})
              </button>
            )}
          </div>
        ) : null}
      </div>

      {batchResult ? (
        <div className="bm-batch-result">
          <span>
            批量清理完成：本地成功 {okLocal} 个{failLocal > 0 ? `，失败 ${failLocal} 个` : ''}
            {okRemote + failRemote > 0 ? `；远程成功 ${okRemote} 个${failRemote > 0 ? `，失败 ${failRemote} 个` : ''}` : ''}
            {'；'}
            {formatSpaceSummary(batchResult)}
          </span>
          <button type="button" className="mini" onClick={onDismissResult}>
            知道了
          </button>
        </div>
      ) : singleDeleteNotice ? (
        <div className="bm-batch-result">
          <span>{singleDeleteNotice}</span>
          <button type="button" className="mini" onClick={onDismissResult}>
            知道了
          </button>
        </div>
      ) : null}
    </div>
  )
}

export function BranchOverlapDetailPane({
  pair,
  detail,
  loading,
  error,
  mergeCheck,
  mergeChecking,
  onRunMergeCheck,
  onInspectCommit,
}: {
  pair: BranchOverlapPair | null
  detail: BranchOverlapDetail | null
  loading: boolean
  error: string | null
  mergeCheck: BranchMergeCheckResult | null
  mergeChecking: boolean
  onRunMergeCheck: (branchA: string, branchB: string) => void
  onInspectCommit: (hash: string) => void
}) {
  if (!pair) {
    return (
      <div className="bm-overlap-empty">
        <p className="empty">点击左侧任意一组重合分支，查看重合时间内的所有提交与代码改动量</p>
      </div>
    )
  }

  return (
    <div className="bm-overlap-detail">
      <div className="bm-overlap-detail-head">
        <div>
          <div className="bm-overlap-pair-title">
            <code>{pair.branchA}</code>
            <span>∩</span>
            <code>{pair.branchB}</code>
          </div>
          <div className="bm-overlap-window">
            {formatShortDateTime(pair.overlapStart)} → {formatShortDateTime(pair.overlapEnd)}（重合 {formatDurationSpan(pair.durationMs)}）
          </div>
        </div>
        <button
          type="button"
          className="mini branch-manager-btn"
          disabled={mergeChecking}
          onClick={() => onRunMergeCheck(pair.branchA, pair.branchB)}
          title="使用 git merge-tree --write-tree 无副作用预检两分支是否存在合并冲突"
        >
          {mergeChecking ? '预检中…' : '预检合并冲突'}
        </button>
      </div>

      {mergeCheck ? (
        <div className={`bm-merge-check${mergeCheck.supported ? (mergeCheck.canMerge ? ' is-ok' : ' is-conflict') : ' is-unsupported'}`}>
          <div className="bm-merge-check-head">
            <strong>
              {mergeCheck.supported ? (mergeCheck.canMerge ? '无合并冲突，可安全合并' : mergeCheck.message || '检测到合并冲突') : '不支持冲突预检'}
            </strong>
            {!mergeCheck.supported && mergeCheck.message ? <span>{mergeCheck.message}</span> : null}
          </div>
          {mergeCheck.conflicts.length > 0 ? (
            <div className="bm-conflict-files">
              {mergeCheck.conflicts.map((filePath) => (
                <code key={filePath} className="bm-conflict-file">
                  {filePath}
                </code>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {loading ? <p className="empty">正在统计重合区间提交与改动量…</p> : null}
      {error ? <p className="branch-compare-error">{error}</p> : null}

      {!loading && !error && detail ? (
        <>
          <div className="bm-kpi-grid">
            <div className="bm-kpi">
              <span className="bm-kpi-label">区间提交数</span>
              <strong className="bm-kpi-value">{detail.totalCommits}</strong>
              <span className="bm-kpi-sub">
                A:{detail.branchACommits} · B:{detail.branchBCommits} · 共:{detail.bothCommits}
              </span>
            </div>
            <div className="bm-kpi">
              <span className="bm-kpi-label">涉及文件数</span>
              <strong className="bm-kpi-value">{detail.totalFiles}</strong>
              <span className="bm-kpi-sub">去重统计</span>
            </div>
            <div className="bm-kpi is-add">
              <span className="bm-kpi-label">新增行数</span>
              <strong className="bm-kpi-value">+{detail.totalInsertions}</strong>
              <span className="bm-kpi-sub">
                A:+{detail.branchAStats.insertions} · B:+{detail.branchBStats.insertions}
              </span>
            </div>
            <div className="bm-kpi is-del">
              <span className="bm-kpi-label">删除行数</span>
              <strong className="bm-kpi-value">-{detail.totalDeletions}</strong>
              <span className="bm-kpi-sub">
                A:-{detail.branchAStats.deletions} · B:-{detail.branchBStats.deletions}
              </span>
            </div>
          </div>

          <div className="bm-overlap-cols">
            <section className="bm-overlap-col">
              <h4>重合期内提交 ({detail.commits.length})</h4>
              {detail.commits.length === 0 ? (
                <p className="empty">该时间段内无提交记录</p>
              ) : (
                <div className="bm-overlap-list">
                  {detail.commits.map((commit) => (
                    <button
                      key={commit.hash}
                      type="button"
                      className="bm-overlap-commit"
                      onClick={() => onInspectCommit(commit.hash)}
                      title="点击在主面板查看该提交 diff"
                    >
                      <div className="bm-overlap-commit-top">
                        <span className={`bm-side-tag side-${commit.side.toLowerCase()}`}>
                          {commit.side === 'both' ? '共有' : commit.side === 'A' ? detail.branchA : detail.branchB}
                        </span>
                        <code>{commit.short}</code>
                        <span className="bm-overlap-commit-meta">
                          {commit.author} · {formatShortDateTime(commit.date)}
                        </span>
                      </div>
                      <div className="bm-overlap-commit-subject">{commit.subject}</div>
                      <div className="bm-overlap-commit-stats">
                        <span>{commit.filesChanged} 文件</span>
                        <span className="bm-stat-add">+{commit.insertions}</span>
                        <span className="bm-stat-del">-{commit.deletions}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="bm-overlap-col">
              <h4>变动文件与热点 ({detail.files.length})</h4>
              {detail.files.length === 0 ? (
                <p className="empty">无文件改动</p>
              ) : (
                <div className="bm-overlap-list">
                  {detail.files.map((file) => {
                    const isBoth = file.sides.length > 1
                    return (
                      <div key={file.path} className={`bm-overlap-file${isBoth ? ' is-hotspot' : ''}`}>
                        <div className="bm-overlap-file-top">
                          <span className="path" title={file.path}>
                            {file.path}
                          </span>
                          {isBoth ? <span className="bm-hotspot-tag">双分支共改</span> : null}
                        </div>
                        <div className="bm-overlap-file-meta">
                          <span>{file.commits} 次提交</span>
                          <span className="bm-stat-add">+{file.insertions}</span>
                          <span className="bm-stat-del">-{file.deletions}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  )
}
