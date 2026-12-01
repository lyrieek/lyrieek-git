import { useCallback, useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react'
import * as api from '../api'
import type { CommitFileDiffResult, CommitFileSummary, CommitSummaryResult, ParsedDiffHunk, ParsedDiffLine, ProjectMeta } from '../types'
import { messageOf } from '../use-repo-data'
import DiffLineContextMenu, { type DiffContextTarget } from './DiffLineContextMenu'
import DiffLineText from './DiffLineText'

interface CommitDiffPaneProps {
  project: string
  meta: ProjectMeta | null
  commitHash: string
}

interface HunkExpandTrack {
  up: number
  down: number
  origOldStart: number
}

interface FileDiffState {
  expanded: boolean
  loading: boolean
  error: string | null
  diff: CommitFileDiffResult | null
  fileTotalLines?: number
  eofReached: boolean
  expandingKey: string | null
  hunkExpanded?: Record<number, HunkExpandTrack>
}

const AUTO_EXPAND_COUNT = 10
const CONTEXT_STEP = 10

function hunkRangeTop(hunk: ParsedDiffHunk): number {
  return hunk.newStart
}

function hunkRangeBottom(hunk: ParsedDiffHunk): number {
  return hunk.newStart + Math.max(hunk.newCount, 0) - 1
}

function computeHunkMeta(hunks: ParsedDiffHunk[], hunkIdx: number, state: FileDiffState, canExpandLines: boolean) {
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

const COMMIT_MSG_COLLAPSED_LINES = 2
const COMMIT_MSG_DEFAULT_LINES = 20
const COMMIT_MSG_MAX_LINES = 2000

function CommitDetailMessage({ message }: { message: string }) {
  const [mode, setMode] = useState<'collapsed' | 'default' | 'expanded'>('default')
  const lines = message.split(/\r?\n/u)
  const totalLines = lines.length

  const visibleLimit = mode === 'collapsed' ? COMMIT_MSG_COLLAPSED_LINES : mode === 'default' ? COMMIT_MSG_DEFAULT_LINES : COMMIT_MSG_MAX_LINES

  const shownLines = lines.slice(0, visibleLimit)
  const shownCount = shownLines.length
  const canExpand = mode === 'collapsed' ? totalLines > COMMIT_MSG_COLLAPSED_LINES : mode === 'default' && totalLines > COMMIT_MSG_DEFAULT_LINES
  const canCollapse = totalLines > COMMIT_MSG_COLLAPSED_LINES && mode !== 'collapsed'
  const hitMaxLimit = mode === 'expanded' && totalLines > COMMIT_MSG_MAX_LINES

  const expandTarget = mode === 'collapsed' ? Math.min(totalLines, COMMIT_MSG_DEFAULT_LINES) : Math.min(totalLines, COMMIT_MSG_MAX_LINES)
  const expandLabel =
    mode === 'collapsed'
      ? expandTarget === totalLines
        ? `↓ 展开全部 ${totalLines} 行`
        : `↓ 展开 (${expandTarget}/${totalLines} 行)`
      : totalLines > COMMIT_MSG_MAX_LINES
        ? `↓ 展开更多 (最多 ${COMMIT_MSG_MAX_LINES} 行，共 ${totalLines} 行)`
        : `↓ 展开全部 ${totalLines} 行 (剩余 ${totalLines - shownCount} 行)`

  return (
    <div className="commit-detail-msg-box">
      <pre className="commit-detail-msg">{shownLines.join('\n')}</pre>
      {canExpand || canCollapse || hitMaxLimit ? (
        <div className="context-expand-row commit-msg-expand-row">
          {canExpand ? (
            <button type="button" className="context-expand-btn" onClick={() => setMode(mode === 'collapsed' ? 'default' : 'expanded')}>
              {expandLabel}
            </button>
          ) : hitMaxLimit ? (
            <span className="commit-msg-limit-note">
              已展示前 {COMMIT_MSG_MAX_LINES} 行（共 {totalLines} 行，超出部分无法显示）
            </span>
          ) : null}
          {canCollapse ? (
            <button
              type="button"
              className="context-collapse-btn"
              onClick={() => setMode('collapsed')}
              title={`收起为前 ${COMMIT_MSG_COLLAPSED_LINES} 行`}
            >
              ↑ 收起 ({shownCount})
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function HunkTopBar({
  hunkIdx,
  state,
  meta,
  expandedUp,
  onExpandContext,
  onCollapseContext,
}: {
  hunkIdx: number
  state: FileDiffState
  meta: ReturnType<typeof computeHunkMeta>
  expandedUp: number
  onExpandContext: (hunkIndex: number, direction: 'up' | 'down', step?: number) => void
  onCollapseContext: (hunkIndex: number, direction: 'up' | 'down') => void
}) {
  if (!meta.isMiddleMergeAbove && !meta.canUp && expandedUp <= 0) return null
  const middleBusy = hunkIdx > 0 && state.expandingKey === `${hunkIdx - 1}-down`
  const upBusy = state.expandingKey === `${hunkIdx}-up`
  const busy = Boolean(state.expandingKey)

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

function HunkBottomBar({
  hunkIdx,
  state,
  meta,
  expandedDown,
  onExpandContext,
  onCollapseContext,
}: {
  hunkIdx: number
  state: FileDiffState
  meta: ReturnType<typeof computeHunkMeta>
  expandedDown: number
  onExpandContext: (hunkIndex: number, direction: 'up' | 'down', step?: number) => void
  onCollapseContext: (hunkIndex: number, direction: 'up' | 'down') => void
}) {
  if (!meta.canDown && expandedDown <= 0) return null
  const downBusy = state.expandingKey === `${hunkIdx}-down`
  const busy = Boolean(state.expandingKey)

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

function CommitFileBlock({
  commitHash,
  file,
  state,
  selectedLineKey,
  onToggle,
  onExpandContext,
  onCollapseContext,
  onSelectLine,
  onContextMenuLine,
}: {
  commitHash: string
  file: CommitFileSummary
  state: FileDiffState
  selectedLineKey: string | null
  onToggle: () => void
  onExpandContext: (hunkIndex: number, direction: 'up' | 'down', step?: number) => void
  onCollapseContext: (hunkIndex: number, direction: 'up' | 'down') => void
  onSelectLine: (key: string) => void
  onContextMenuLine: (event: ReactMouseEvent<HTMLDivElement>, key: string, line: ParsedDiffLine) => void
}) {
  const diff = state.diff
  const canExpandLines = file.status !== 'D'

  return (
    <div className="commit-file">
      <button type="button" className="commit-file-head" onClick={onToggle}>
        <span className="commit-file-arrow">{state.expanded ? '▾' : '▸'}</span>
        <span className={`code kind-${file.status}`}>{file.status}</span>
        <span className="commit-file-path">{file.origPath ? `${file.origPath} → ${file.path}` : file.path}</span>
        {file.binary ? (
          <span className="muted">binary</span>
        ) : (
          <span className="commit-file-stat">
            {file.additions === null ? null : <span className="stat-add">+{file.additions}</span>}
            {file.deletions === null ? null : <span className="stat-del">−{file.deletions}</span>}
          </span>
        )}
      </button>

      {state.expanded ? (
        <div className="commit-file-body">
          {state.loading ? <p className="empty">加载对比中…</p> : null}
          {state.error ? <div className="picker-error">{state.error}</div> : null}
          {diff && diff.binary ? <p className="empty">二进制文件，暂不支持文本对比</p> : null}
          {diff && !diff.binary && diff.hunks.length === 0 ? <p className="empty">无文本差异</p> : null}
          {diff && !diff.binary && diff.hunks.length > 0 ? (
            <div className="commit-hunks">
              {diff.hunks.map((hunk, hunkIdx) => {
                const hunkMeta = computeHunkMeta(diff.hunks, hunkIdx, state, canExpandLines)
                const track = state.hunkExpanded?.[hunkIdx]
                const expandedUp = track?.up ?? 0
                const expandedDown = track?.down ?? 0

                return (
                  <div key={`${commitHash}-${file.path}-${hunkIdx}`} className="commit-hunk">
                    <HunkTopBar
                      hunkIdx={hunkIdx}
                      state={state}
                      meta={hunkMeta}
                      expandedUp={expandedUp}
                      onExpandContext={onExpandContext}
                      onCollapseContext={onCollapseContext}
                    />
                    <div className="diff-line hunk">{`@@ -${hunk.oldStart},${hunk.oldCount} +${hunk.newStart},${hunk.newCount} @@`}</div>
                    <pre className="diff commit-diff-pre">
                      {hunk.lines.map((line, lineIdx) => {
                        const lineKey = `${file.path}:${hunkIdx}:${lineIdx}`
                        const isSelected = selectedLineKey === lineKey
                        const kindClass = line.type === 'add' ? 'add' : line.type === 'del' ? 'del' : ''
                        return (
                          <div
                            key={lineIdx}
                            className={`diff-line selectable ${kindClass}${isSelected ? ' selected' : ''}`}
                            onClick={() => onSelectLine(lineKey)}
                            onContextMenu={(event) => onContextMenuLine(event, lineKey, line)}
                          >
                            <span className="diff-ln">{line.oldLine ?? ''}</span>
                            <span className="diff-ln">{line.newLine ?? ''}</span>
                            <span className="diff-sign">{line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '}</span>
                            <DiffLineText text={line.text} serverTruncated={line.truncated} />
                          </div>
                        )
                      })}
                    </pre>
                    <HunkBottomBar
                      hunkIdx={hunkIdx}
                      state={state}
                      meta={hunkMeta}
                      expandedDown={expandedDown}
                      onExpandContext={onExpandContext}
                      onCollapseContext={onCollapseContext}
                    />
                  </div>
                )
              })}
              {diff.truncated ? <div className="commit-trunc-note">已达到单文件最多 1000 行对比限制，超出部分已省略</div> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function applyExpandedLines(
  cur: FileDiffState,
  hunkIndex: number,
  direction: 'up' | 'down',
  start: number,
  origOldStart: number,
  added: ParsedDiffLine[],
  totalLines: number,
  eof: boolean,
): FileDiffState {
  if (!cur.diff) return cur
  const nextHunks = cur.diff.hunks.map((item, idx) => {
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
    ...cur,
    expandingKey: null,
    fileTotalLines: totalLines > 0 ? totalLines : cur.fileTotalLines,
    eofReached: direction === 'down' && hunkIndex === cur.diff.hunks.length - 1 ? eof : cur.eofReached,
    hunkExpanded: {
      ...cur.hunkExpanded,
      [hunkIndex]: {
        up: (cur.hunkExpanded?.[hunkIndex]?.up ?? 0) + (direction === 'up' ? added.length : 0),
        down: (cur.hunkExpanded?.[hunkIndex]?.down ?? 0) + (direction === 'down' ? added.length : 0),
        origOldStart: cur.hunkExpanded?.[hunkIndex]?.origOldStart ?? origOldStart,
      },
    },
    diff: { ...cur.diff, hunks: nextHunks },
  }
}

function applyCollapsedLines(cur: FileDiffState, hunkIndex: number, direction: 'up' | 'down'): FileDiffState {
  const track = cur.hunkExpanded?.[hunkIndex]
  if (!cur.diff || !track) return cur
  const count = direction === 'up' ? track.up : track.down
  if (count <= 0) return cur

  const nextHunks = cur.diff.hunks.map((item, idx) => {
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
    ...cur,
    eofReached: direction === 'down' && hunkIndex === cur.diff.hunks.length - 1 ? false : cur.eofReached,
    hunkExpanded: {
      ...cur.hunkExpanded,
      [hunkIndex]: {
        ...track,
        up: direction === 'up' ? 0 : track.up,
        down: direction === 'down' ? 0 : track.down,
      },
    },
    diff: { ...cur.diff, hunks: nextHunks },
  }
}

function CommitSummaryBody({
  summary,
  commitHash,
  fileStates,
  selectedLineKey,
  onToggleFile,
  onExpandContext,
  onCollapseContext,
  onSelectLine,
  onContextMenuLine,
}: {
  summary: CommitSummaryResult
  commitHash: string
  fileStates: Record<string, FileDiffState>
  selectedLineKey: string | null
  onToggleFile: (file: CommitFileSummary) => void
  onExpandContext: (file: CommitFileSummary, hunkIdx: number, dir: 'up' | 'down', step?: number) => void
  onCollapseContext: (file: CommitFileSummary, hunkIdx: number, dir: 'up' | 'down') => void
  onSelectLine: (key: string) => void
  onContextMenuLine: (event: ReactMouseEvent<HTMLDivElement>, key: string, line: ParsedDiffLine, file: CommitFileSummary) => void
}) {
  return (
    <>
      <div className="commit-detail-meta">
        <div>
          <strong>{summary.commit.author}</strong> &lt;{summary.commit.email}&gt; · {summary.commit.date.slice(0, 19).replace('T', ' ')}
        </div>
        <div className="commit-detail-hash">
          <code>{summary.commit.hash}</code>
          <span>共 {summary.totalFiles} 个改动文件</span>
        </div>
        {summary.commit.message.includes('\n') ? <CommitDetailMessage key={commitHash} message={summary.commit.message} /> : null}
      </div>

      {summary.truncatedFiles ? (
        <div className="commit-trunc-note">改动文件超过 100 个，当前仅展示前 100 个（共 {summary.totalFiles} 个）</div>
      ) : null}

      <div className="commit-files-list">
        {summary.files.map((file) => {
          const state = fileStates[file.path] ?? {
            expanded: false,
            loading: false,
            error: null,
            diff: null,
            eofReached: false,
            expandingKey: null,
          }
          return (
            <CommitFileBlock
              key={file.path}
              commitHash={commitHash}
              file={file}
              state={state}
              selectedLineKey={selectedLineKey}
              onToggle={() => onToggleFile(file)}
              onExpandContext={(hunkIdx, dir, step) => onExpandContext(file, hunkIdx, dir, step)}
              onCollapseContext={(hunkIdx, dir) => onCollapseContext(file, hunkIdx, dir)}
              onSelectLine={onSelectLine}
              onContextMenuLine={(event, key, line) => onContextMenuLine(event, key, line, file)}
            />
          )
        })}
      </div>
    </>
  )
}

function useCommitDiffData(project: string, commitHash: string, onResetSelection: () => void) {
  const [summary, setSummary] = useState<CommitSummaryResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fileStates, setFileStates] = useState<Record<string, FileDiffState>>({})

  useEffect(() => {
    if (!project || !commitHash) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setSummary(null)
    setFileStates({})
    onResetSelection()

    api
      .fetchCommitSummary(project, commitHash)
      .then((res) => {
        if (cancelled) return
        setSummary(res)
        const initial: Record<string, FileDiffState> = {}
        res.files.forEach((file, idx) => {
          const autoOpen = idx < AUTO_EXPAND_COUNT
          initial[file.path] = {
            expanded: autoOpen,
            loading: autoOpen,
            error: null,
            diff: null,
            eofReached: false,
            expandingKey: null,
          }
        })
        setFileStates(initial)

        res.files.slice(0, AUTO_EXPAND_COUNT).forEach((file) => {
          api
            .fetchCommitFileDiff(project, commitHash, file.path, file.origPath)
            .then((diff) => {
              if (cancelled) return
              setFileStates((prev) => ({
                ...prev,
                [file.path]: { ...prev[file.path], loading: false, diff },
              }))
            })
            .catch((err: unknown) => {
              if (cancelled) return
              setFileStates((prev) => ({
                ...prev,
                [file.path]: { ...prev[file.path], loading: false, error: messageOf(err) },
              }))
            })
        })
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(messageOf(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [project, commitHash, onResetSelection])

  function toggleFile(file: CommitFileSummary) {
    const current = fileStates[file.path]
    if (!current) return
    const nextExpanded = !current.expanded
    const needLoad = nextExpanded && !current.diff && !current.loading

    setFileStates((prev) => ({
      ...prev,
      [file.path]: { ...prev[file.path], expanded: nextExpanded, loading: needLoad ? true : prev[file.path].loading },
    }))

    if (needLoad) {
      api
        .fetchCommitFileDiff(project, commitHash, file.path, file.origPath)
        .then((diff) => {
          setFileStates((prev) => ({
            ...prev,
            [file.path]: { ...prev[file.path], loading: false, diff },
          }))
        })
        .catch((err: unknown) => {
          setFileStates((prev) => ({
            ...prev,
            [file.path]: { ...prev[file.path], loading: false, error: messageOf(err) },
          }))
        })
    }
  }

  return { summary, loading, error, fileStates, setFileStates, toggleFile }
}

export default function CommitDiffPane({ project, meta, commitHash }: CommitDiffPaneProps) {
  const [selectedLineKey, setSelectedLineKey] = useState<string | null>(null)
  const [menuTarget, setMenuTarget] = useState<DiffContextTarget | null>(null)
  const [toast, setToast] = useState<{ kind: 'notice' | 'warn'; text: string } | null>(null)

  const resetSelection = useCallback(() => {
    setSelectedLineKey(null)
    setMenuTarget(null)
  }, [])

  const { summary, loading, error, fileStates, setFileStates, toggleFile } = useCommitDiffData(project, commitHash, resetSelection)

  useEffect(() => {
    if (!toast) return
    const timer = globalThis.setTimeout(() => setToast(null), 3500)
    return () => globalThis.clearTimeout(timer)
  }, [toast])

  async function expandContext(file: CommitFileSummary, hunkIndex: number, direction: 'up' | 'down', customStep?: number) {
    const state = fileStates[file.path]
    if (!state?.diff) return
    const hunks = state.diff.hunks
    const hunk = hunks[hunkIndex]
    if (!hunk) return

    const step = customStep ?? CONTEXT_STEP
    const prevBottom = hunkIndex > 0 ? hunkRangeBottom(hunks[hunkIndex - 1]) : 0
    const nextTop = hunkIndex < hunks.length - 1 ? hunkRangeTop(hunks[hunkIndex + 1]) : Number.POSITIVE_INFINITY
    const start = direction === 'up' ? Math.max(prevBottom + 1, hunkRangeTop(hunk) - step) : hunkRangeBottom(hunk) + 1
    const end = direction === 'up' ? hunkRangeTop(hunk) - 1 : Math.min(nextTop - 1, hunkRangeBottom(hunk) + step)

    if (start > end) return
    const key = `${hunkIndex}-${direction}`
    setFileStates((prev) => ({
      ...prev,
      [file.path]: { ...prev[file.path], expandingKey: key },
    }))

    try {
      const res = await api.fetchCommitFileLines(project, commitHash, file.path, start, end)
      const added: ParsedDiffLine[] = res.lines.map((item) => ({
        type: 'context',
        oldLine: null,
        newLine: item.lineNumber,
        text: item.text,
        truncated: item.truncated,
      }))
      setFileStates((prev) => {
        const cur = prev[file.path]
        if (!cur?.diff) return prev
        return {
          ...prev,
          [file.path]: applyExpandedLines(cur, hunkIndex, direction, start, hunk.oldStart, added, res.totalLines, res.eof),
        }
      })
    } catch (err) {
      setFileStates((prev) => ({
        ...prev,
        [file.path]: { ...prev[file.path], expandingKey: null, error: messageOf(err) },
      }))
    }
  }

  function collapseContext(file: CommitFileSummary, hunkIndex: number, direction: 'up' | 'down') {
    setFileStates((prev) => {
      const cur = prev[file.path]
      if (!cur?.diff) return prev
      return {
        ...prev,
        [file.path]: applyCollapsedLines(cur, hunkIndex, direction),
      }
    })
  }

  return (
    <section className="diff-pane">
      <div className="diff-head">
        <span className="diff-title">{summary ? `${summary.commit.short} · ${summary.commit.message.split('\n')[0]}` : commitHash}</span>
        {toast ? <span className={`diff-toast ${toast.kind}`}>{toast.text}</span> : null}
        {loading ? <span className="muted">加载中…</span> : null}
      </div>

      <div className="diff-body commit-diff-body">
        {error ? <div className="picker-error">{error}</div> : null}
        {summary ? (
          <CommitSummaryBody
            summary={summary}
            commitHash={commitHash}
            fileStates={fileStates}
            selectedLineKey={selectedLineKey}
            onToggleFile={toggleFile}
            onExpandContext={expandContext}
            onCollapseContext={collapseContext}
            onSelectLine={setSelectedLineKey}
            onContextMenuLine={(event, key, line, file) => {
              event.preventDefault()
              setSelectedLineKey(key)
              setMenuTarget({
                x: event.clientX,
                y: event.clientY,
                filePath: file.path,
                lineNumber: line.newLine ?? line.oldLine,
                text: line.text,
                truncated: line.truncated,
                refForWeb: commitHash,
                commitRef: file.status === 'D' ? '' : commitHash,
              })
            }}
          />
        ) : null}
      </div>

      <DiffLineContextMenu
        project={project}
        meta={meta}
        target={menuTarget}
        onClose={() => setMenuTarget(null)}
        onNotice={(text) => setToast({ kind: 'notice', text })}
        onWarn={(text) => setToast({ kind: 'warn', text })}
      />
    </section>
  )
}
