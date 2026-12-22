import type { ParsedDiffHunk, ParsedDiffLine } from '../../types'
import './DiffHunkExpand.css'

export const CONTEXT_STEP = 10

export interface HunkExpandTrack {
  up: number
  down: number
  origOldStart: number
}

export interface HunkExpandState {
  fileTotalLines?: number
  eofReached: boolean
  expandingKey: string | null
  hunkExpanded?: Record<number, HunkExpandTrack>
}

export function hunkRangeTop(hunk: ParsedDiffHunk): number {
  return hunk.newStart
}

export function hunkRangeBottom(hunk: ParsedDiffHunk): number {
  return hunk.newStart + Math.max(hunk.newCount, 0) - 1
}

export function computeHunkMeta(hunks: ParsedDiffHunk[], hunkIdx: number, state: HunkExpandState, canExpandLines: boolean) {
  const hunk = hunks[hunkIdx]
  const prevBottom = hunkIdx > 0 ? hunkRangeBottom(hunks[hunkIdx - 1]) : 0
  const topLine = hunkRangeTop(hunk)
  const bottomLine = hunkRangeBottom(hunk)
  const isLastHunk = hunkIdx === hunks.length - 1
  const nextTop = isLastHunk ? Number.POSITIVE_INFINITY : hunkRangeTop(hunks[hunkIdx + 1])
  const gapAbove = topLine - prevBottom - 1
  let gapBelow: number | null = null
  if (!isLastHunk) gapBelow = nextTop - bottomLine - 1
  else if (typeof state.fileTotalLines === 'number') gapBelow = Math.max(0, state.fileTotalLines - bottomLine)

  const isMiddleMergeAbove = hunkIdx > 0 && gapAbove > 0 && gapAbove < CONTEXT_STEP * 2
  const isMiddleMergeBelow = !isLastHunk && gapBelow !== null && gapBelow > 0 && gapBelow < CONTEXT_STEP * 2
  const canUp = canExpandLines && gapAbove > 0 && !isMiddleMergeAbove
  const canDown =
    canExpandLines && !isMiddleMergeBelow && (isLastHunk ? !state.eofReached && (gapBelow === null || gapBelow > 0) : (gapBelow ?? 0) > 0)

  return {
    gapAbove,
    isMiddleMergeAbove,
    canUp,
    canDown,
    upStep: Math.min(CONTEXT_STEP, gapAbove),
    downStep: gapBelow === null ? CONTEXT_STEP : Math.min(CONTEXT_STEP, gapBelow),
  }
}

export function applyExpandedToHunks<T extends HunkExpandState>(
  cur: T,
  hunks: ParsedDiffHunk[],
  hunkIndex: number,
  direction: 'up' | 'down',
  start: number,
  origOldStart: number,
  added: ParsedDiffLine[],
  totalLines: number,
  eof: boolean,
): { state: T; hunks: ParsedDiffHunk[] } {
  const nextHunks = hunks.map((item, idx) => {
    if (idx !== hunkIndex) return item
    if (direction === 'up') {
      return {
        ...item,
        oldStart: Math.max(1, item.oldStart - added.length),
        oldCount: item.oldCount + added.length,
        newStart: start,
        newCount: item.newCount + added.length,
        lines: [...added, ...item.lines],
      }
    }
    return {
      ...item,
      oldCount: item.oldCount + added.length,
      newCount: item.newCount + added.length,
      lines: [...item.lines, ...added],
    }
  })

  return {
    state: {
      ...cur,
      expandingKey: null,
      fileTotalLines: totalLines > 0 ? totalLines : cur.fileTotalLines,
      eofReached: direction === 'down' && hunkIndex === hunks.length - 1 ? eof : cur.eofReached,
      hunkExpanded: {
        ...cur.hunkExpanded,
        [hunkIndex]: {
          up: (cur.hunkExpanded?.[hunkIndex]?.up ?? 0) + (direction === 'up' ? added.length : 0),
          down: (cur.hunkExpanded?.[hunkIndex]?.down ?? 0) + (direction === 'down' ? added.length : 0),
          origOldStart: cur.hunkExpanded?.[hunkIndex]?.origOldStart ?? origOldStart,
        },
      },
    },
    hunks: nextHunks,
  }
}

export function applyCollapsedToHunks<T extends HunkExpandState>(
  cur: T,
  hunks: ParsedDiffHunk[],
  hunkIndex: number,
  direction: 'up' | 'down',
): { state: T; hunks: ParsedDiffHunk[] } | null {
  const track = cur.hunkExpanded?.[hunkIndex]
  if (!track) return null
  const count = direction === 'up' ? track.up : track.down
  if (count <= 0) return null

  const nextHunks = hunks.map((item, idx) => {
    if (idx !== hunkIndex) return item
    if (direction === 'up') {
      return {
        ...item,
        oldStart: track.origOldStart,
        oldCount: Math.max(0, item.oldCount - count),
        newStart: item.newStart + count,
        newCount: Math.max(0, item.newCount - count),
        lines: item.lines.slice(count),
      }
    }
    return {
      ...item,
      oldCount: Math.max(0, item.oldCount - count),
      newCount: Math.max(0, item.newCount - count),
      lines: item.lines.slice(0, item.lines.length - count),
    }
  })

  return {
    state: {
      ...cur,
      eofReached: direction === 'down' && hunkIndex === hunks.length - 1 ? false : cur.eofReached,
      hunkExpanded: {
        ...cur.hunkExpanded,
        [hunkIndex]: {
          ...track,
          up: direction === 'up' ? 0 : track.up,
          down: direction === 'down' ? 0 : track.down,
        },
      },
    },
    hunks: nextHunks,
  }
}

export function HunkTopBar({
  hunkIdx,
  expandingKey,
  meta,
  expandedUp,
  onExpandContext,
  onCollapseContext,
}: {
  hunkIdx: number
  expandingKey: string | null
  meta: ReturnType<typeof computeHunkMeta>
  expandedUp: number
  onExpandContext: (hunkIndex: number, direction: 'up' | 'down', step?: number) => void
  onCollapseContext: (hunkIndex: number, direction: 'up' | 'down') => void
}) {
  if (!meta.isMiddleMergeAbove && !meta.canUp && expandedUp <= 0) return null
  const middleBusy = hunkIdx > 0 && expandingKey === `${hunkIdx - 1}-down`
  const upBusy = expandingKey === `${hunkIdx}-up`
  const busy = Boolean(expandingKey)

  return (
    <div className="context-expand-row">
      {meta.isMiddleMergeAbove ? (
        <button
          type="button"
          className="context-expand-btn"
          disabled={busy}
          onClick={() => onExpandContext(hunkIdx - 1, 'down', meta.gapAbove)}
          title={`展开中间剩余 ${meta.gapAbove} 行上下文`}
        >
          {middleBusy ? '展开中…' : `↕ 展开中间 ${meta.gapAbove} 行`}
        </button>
      ) : meta.canUp ? (
        <button
          type="button"
          className="context-expand-btn"
          disabled={busy}
          onClick={() => onExpandContext(hunkIdx, 'up', meta.upStep)}
          title={`向上展开 ${meta.upStep} 行上下文`}
        >
          {upBusy ? '展开中…' : `↑ 向上展开 ${meta.upStep} 行`}
        </button>
      ) : null}
      {expandedUp > 0 ? (
        <button
          type="button"
          className="context-collapse-btn"
          disabled={busy}
          onClick={() => onCollapseContext(hunkIdx, 'up')}
          title={`收起向上展开的 ${expandedUp} 行`}
        >
          ↓ 收起 ({expandedUp})
        </button>
      ) : null}
    </div>
  )
}

export function HunkBottomBar({
  hunkIdx,
  expandingKey,
  meta,
  expandedDown,
  onExpandContext,
  onCollapseContext,
}: {
  hunkIdx: number
  expandingKey: string | null
  meta: ReturnType<typeof computeHunkMeta>
  expandedDown: number
  onExpandContext: (hunkIndex: number, direction: 'up' | 'down', step?: number) => void
  onCollapseContext: (hunkIndex: number, direction: 'up' | 'down') => void
}) {
  if (!meta.canDown && expandedDown <= 0) return null
  const downBusy = expandingKey === `${hunkIdx}-down`
  const busy = Boolean(expandingKey)

  return (
    <div className="context-expand-row">
      {meta.canDown ? (
        <button
          type="button"
          className="context-expand-btn"
          disabled={busy}
          onClick={() => onExpandContext(hunkIdx, 'down', meta.downStep)}
          title={`向下展开 ${meta.downStep} 行上下文`}
        >
          {downBusy ? '展开中…' : `↓ 向下展开 ${meta.downStep} 行`}
        </button>
      ) : null}
      {expandedDown > 0 ? (
        <button
          type="button"
          className="context-collapse-btn"
          disabled={busy}
          onClick={() => onCollapseContext(hunkIdx, 'down')}
          title={`收起向下展开的 ${expandedDown} 行`}
        >
          ↑ 收起 ({expandedDown})
        </button>
      ) : null}
    </div>
  )
}
