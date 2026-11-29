import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react'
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

interface FileDiffState {
  expanded: boolean
  loading: boolean
  error: string | null
  diff: CommitFileDiffResult | null
  eofReached: boolean
  expandingKey: string | null
}

const AUTO_EXPAND_COUNT = 10
const CONTEXT_STEP = 10

function hunkRangeTop(hunk: ParsedDiffHunk): number {
  return hunk.newStart
}

function hunkRangeBottom(hunk: ParsedDiffHunk): number {
  return hunk.newStart + Math.max(hunk.newCount, 0) - 1
}

function CommitFileBlock({
  commitHash,
  file,
  state,
  selectedLineKey,
  onToggle,
  onExpandContext,
  onSelectLine,
  onContextMenuLine,
}: {
  commitHash: string
  file: CommitFileSummary
  state: FileDiffState
  selectedLineKey: string | null
  onToggle: () => void
  onExpandContext: (hunkIndex: number, direction: 'up' | 'down') => void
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
                const prevBottom = hunkIdx > 0 ? hunkRangeBottom(diff.hunks[hunkIdx - 1]) : 0
                const topLine = hunkRangeTop(hunk)
                const bottomLine = hunkRangeBottom(hunk)
                const nextTop = hunkIdx < diff.hunks.length - 1 ? hunkRangeTop(diff.hunks[hunkIdx + 1]) : Number.POSITIVE_INFINITY
                const canUp = canExpandLines && topLine > prevBottom + 1
                const canDown = canExpandLines && (hunkIdx < diff.hunks.length - 1 ? bottomLine < nextTop - 1 : !state.eofReached)
                const upBusy = state.expandingKey === `${hunkIdx}-up`
                const downBusy = state.expandingKey === `${hunkIdx}-down`

                return (
                  <div key={`${commitHash}-${file.path}-${hunkIdx}`} className="commit-hunk">
                    {canUp ? (
                      <button
                        type="button"
                        className="context-expand-btn"
                        disabled={Boolean(state.expandingKey)}
                        onClick={() => onExpandContext(hunkIdx, 'up')}
                        title="向上展开 10 行上下文"
                      >
                        {upBusy ? '展开中…' : '↑ 向上展开 10 行'}
                      </button>
                    ) : null}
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
                    {canDown ? (
                      <button
                        type="button"
                        className="context-expand-btn"
                        disabled={Boolean(state.expandingKey)}
                        onClick={() => onExpandContext(hunkIdx, 'down')}
                        title="向下展开 10 行上下文"
                      >
                        {downBusy ? '展开中…' : '↓ 向下展开 10 行'}
                      </button>
                    ) : null}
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

export default function CommitDiffPane({ project, meta, commitHash }: CommitDiffPaneProps) {
  const [summary, setSummary] = useState<CommitSummaryResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fileStates, setFileStates] = useState<Record<string, FileDiffState>>({})
  const [selectedLineKey, setSelectedLineKey] = useState<string | null>(null)
  const [menuTarget, setMenuTarget] = useState<DiffContextTarget | null>(null)
  const [toast, setToast] = useState<{ kind: 'notice' | 'warn'; text: string } | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = globalThis.setTimeout(() => setToast(null), 3500)
    return () => globalThis.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!project || !commitHash) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setSummary(null)
    setFileStates({})
    setSelectedLineKey(null)
    setMenuTarget(null)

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
  }, [project, commitHash])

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

  async function expandContext(file: CommitFileSummary, hunkIndex: number, direction: 'up' | 'down') {
    const state = fileStates[file.path]
    if (!state?.diff) return
    const hunks = state.diff.hunks
    const hunk = hunks[hunkIndex]
    if (!hunk) return

    const prevBottom = hunkIndex > 0 ? hunkRangeBottom(hunks[hunkIndex - 1]) : 0
    const nextTop = hunkIndex < hunks.length - 1 ? hunkRangeTop(hunks[hunkIndex + 1]) : Number.POSITIVE_INFINITY
    const start = direction === 'up' ? Math.max(prevBottom + 1, hunkRangeTop(hunk) - CONTEXT_STEP) : hunkRangeBottom(hunk) + 1
    const end = direction === 'up' ? hunkRangeTop(hunk) - 1 : Math.min(nextTop - 1, hunkRangeBottom(hunk) + CONTEXT_STEP)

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
          ...prev,
          [file.path]: {
            ...cur,
            expandingKey: null,
            eofReached: direction === 'down' && hunkIndex === hunks.length - 1 ? res.eof : cur.eofReached,
            diff: { ...cur.diff, hunks: nextHunks },
          },
        }
      })
    } catch (err) {
      setFileStates((prev) => ({
        ...prev,
        [file.path]: { ...prev[file.path], expandingKey: null, error: messageOf(err) },
      }))
    }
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
          <>
            <div className="commit-detail-meta">
              <div>
                <strong>{summary.commit.author}</strong> &lt;{summary.commit.email}&gt; · {summary.commit.date.slice(0, 19).replace('T', ' ')}
              </div>
              <div className="commit-detail-hash">
                <code>{summary.commit.hash}</code>
                <span>共 {summary.totalFiles} 个改动文件</span>
              </div>
              {summary.commit.message.includes('\n') ? <pre className="commit-detail-msg">{summary.commit.message}</pre> : null}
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
                    onToggle={() => toggleFile(file)}
                    onExpandContext={(hunkIdx, dir) => expandContext(file, hunkIdx, dir)}
                    onSelectLine={setSelectedLineKey}
                    onContextMenuLine={(event, key, line) => {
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
                )
              })}
            </div>
          </>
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
