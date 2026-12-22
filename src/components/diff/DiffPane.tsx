import { useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent } from 'react'
import * as api from '../../api'
import type { ParsedDiffHunk, ParsedDiffLine, ProjectMeta } from '../../types'
import { messageOf } from '../../use-repo-data'
import {
  CONTEXT_STEP,
  HunkBottomBar,
  HunkTopBar,
  applyCollapsedToHunks,
  applyExpandedToHunks,
  computeHunkMeta,
  hunkRangeBottom,
  hunkRangeTop,
  type HunkExpandState,
} from './DiffHunkExpand'
import DiffLineContextMenu, { type DiffContextTarget } from './DiffLineContextMenu'
import DiffLineText from './DiffLineText'
import './DiffPane.css'

interface DiffPaneProps {
  project: string
  meta: ProjectMeta | null
  refForWeb: string
  file: string
  diff: string
  raw: boolean
  loading: boolean
  onSelectLine?: (lineNumber: number | null) => void
}

interface ParsedUnifiedDiff {
  metaLines: string[]
  hunks: ParsedDiffHunk[]
}

interface WorkingDiffExpandState extends HunkExpandState {
  hunks: ParsedDiffHunk[]
}

const HUNK_RE = /^@@ -(?<oldStart>\d+)(?:,(?<oldCount>\d+))? \+(?<newStart>\d+)(?:,(?<newCount>\d+))? @@/u

function parseUnifiedDiff(diff: string): ParsedUnifiedDiff {
  const lines = diff.split('\n')
  if (lines.length > 0 && lines.at(-1) === '') lines.pop()

  const metaLines: string[] = []
  const hunks: ParsedDiffHunk[] = []
  let currentHunk: ParsedDiffHunk | null = null
  let oldCursor = 0
  let newCursor = 0

  for (const line of lines) {
    const match = HUNK_RE.exec(line)
    if (match?.groups) {
      const oldStart = Math.trunc(Number(match.groups.oldStart))
      const oldCount = match.groups.oldCount ? Math.trunc(Number(match.groups.oldCount)) : 1
      const newStart = Math.trunc(Number(match.groups.newStart))
      const newCount = match.groups.newCount ? Math.trunc(Number(match.groups.newCount)) : 1
      oldCursor = oldStart
      newCursor = newStart
      const nextHunk: ParsedDiffHunk = { header: line, oldStart, oldCount, newStart, newCount, lines: [] }
      currentHunk = nextHunk
      hunks.push(nextHunk)
      continue
    }

    if (!currentHunk || line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ') || line.startsWith('index ')) {
      if (!currentHunk) metaLines.push(line)
      continue
    }

    if (line.startsWith(String.raw`\ No newline at end of file`)) continue

    const prefix = line[0]
    if (prefix === '+') {
      currentHunk.lines.push({ type: 'add', oldLine: null, newLine: newCursor, text: line.slice(1) })
      newCursor++
    } else if (prefix === '-') {
      currentHunk.lines.push({ type: 'del', oldLine: oldCursor, newLine: null, text: line.slice(1) })
      oldCursor++
    } else {
      const text = prefix === ' ' ? line.slice(1) : line
      currentHunk.lines.push({ type: 'context', oldLine: oldCursor, newLine: newCursor, text })
      oldCursor++
      newCursor++
    }
  }

  return { metaLines, hunks }
}

function createInitialExpandState(hunks: ParsedDiffHunk[]): WorkingDiffExpandState {
  return {
    hunks,
    eofReached: false,
    expandingKey: null,
    hunkExpanded: {},
  }
}

export default function DiffPane({ project, meta, refForWeb, file, diff, raw, loading, onSelectLine }: DiffPaneProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [menuTarget, setMenuTarget] = useState<DiffContextTarget | null>(null)
  const [toast, setToast] = useState<{ kind: 'notice' | 'warn'; text: string } | null>(null)

  const parsed = useMemo(() => (diff && !raw ? parseUnifiedDiff(diff) : { metaLines: [], hunks: [] }), [diff, raw])
  const rawLines = useMemo(() => (diff && raw ? diff.split('\n') : []), [diff, raw])
  const [expandState, setExpandState] = useState<WorkingDiffExpandState>(() => createInitialExpandState(parsed.hunks))

  useEffect(() => {
    setSelectedKey(null)
    setMenuTarget(null)
    setExpandState(createInitialExpandState(parsed.hunks))
    onSelectLine?.(null)
  }, [file, diff, raw, parsed.hunks, onSelectLine])

  useEffect(() => {
    if (!toast) return
    const timer = globalThis.setTimeout(() => setToast(null), 3500)
    return () => globalThis.clearTimeout(timer)
  }, [toast])

  function openLineMenu(event: ReactMouseEvent<HTMLDivElement>, key: string, lineNumber: number | null, text: string) {
    if (!file) return
    event.preventDefault()
    setSelectedKey(key)
    setMenuTarget({
      x: event.clientX,
      y: event.clientY,
      filePath: file,
      lineNumber,
      text,
      refForWeb,
      disableRemoteOpen: raw,
    })
  }

  async function expandContext(hunkIndex: number, direction: 'up' | 'down', customStep?: number) {
    if (!project || !file) return
    const hunks = expandState.hunks
    const hunk = hunks[hunkIndex]
    if (!hunk) return

    const step = customStep ?? CONTEXT_STEP
    const prevBottom = hunkIndex > 0 ? hunkRangeBottom(hunks[hunkIndex - 1]) : 0
    const nextTop = hunkIndex < hunks.length - 1 ? hunkRangeTop(hunks[hunkIndex + 1]) : Number.POSITIVE_INFINITY
    const start = direction === 'up' ? Math.max(prevBottom + 1, hunkRangeTop(hunk) - step) : hunkRangeBottom(hunk) + 1
    const end = direction === 'up' ? hunkRangeTop(hunk) - 1 : Math.min(nextTop - 1, hunkRangeBottom(hunk) + step)

    if (start > end) return
    const key = `${hunkIndex}-${direction}`
    setExpandState((prev) => ({ ...prev, expandingKey: key }))

    try {
      const res = await api.fetchWorkingFileLines(project, file, start, end)
      const added: ParsedDiffLine[] = res.lines.map((item) => ({
        type: 'context',
        oldLine: null,
        newLine: item.lineNumber,
        text: item.text,
        truncated: item.truncated,
      }))
      setExpandState((prev) => {
        const curHunk = prev.hunks[hunkIndex]
        if (!curHunk) return { ...prev, expandingKey: null }
        const applied = applyExpandedToHunks(prev, prev.hunks, hunkIndex, direction, start, curHunk.oldStart, added, res.totalLines, res.eof)
        return { ...applied.state, hunks: applied.hunks }
      })
    } catch (err) {
      setExpandState((prev) => ({ ...prev, expandingKey: null }))
      setToast({ kind: 'warn', text: `展开上下文失败：${messageOf(err)}` })
    }
  }

  function collapseContext(hunkIndex: number, direction: 'up' | 'down') {
    setExpandState((prev) => {
      const applied = applyCollapsedToHunks(prev, prev.hunks, hunkIndex, direction)
      if (!applied) return prev
      return { ...applied.state, hunks: applied.hunks }
    })
  }

  return (
    <section className="diff-pane">
      <div className="diff-head">
        <span className="diff-title">{file || '选择左侧文件查看改动'}</span>
        {toast ? <span className={`diff-toast ${toast.kind}`}>{toast.text}</span> : null}
        {loading ? <span className="muted">加载中…</span> : null}
      </div>
      <div className="diff-body">
        {file === '' ? <p className="empty">尚未选择文件</p> : null}
        {file !== '' && diff === '' && loading === false ? <p className="empty">{raw ? '(空文件)' : '没有差异'}</p> : null}

        {diff !== '' && raw ? (
          <pre className="diff commit-diff-pre">
            {rawLines.map((text, index) => {
              const key = `raw:${index}`
              return (
                <div
                  key={key}
                  className={`diff-line add selectable${selectedKey === key ? ' selected' : ''}`}
                  onClick={() => {
                    setSelectedKey(key)
                    onSelectLine?.(index + 1)
                  }}
                  onContextMenu={(event) => openLineMenu(event, key, index + 1, text)}
                >
                  <span className="diff-ln">{index + 1}</span>
                  <span className="diff-sign">+</span>
                  <DiffLineText text={text} />
                </div>
              )
            })}
          </pre>
        ) : null}

        {diff !== '' && !raw ? (
          <div className="commit-hunks">
            {parsed.metaLines.length > 0 ? (
              <pre className="diff commit-diff-pre">
                {parsed.metaLines.map((text, idx) => (
                  <div key={`meta-${idx}`} className="diff-line meta">
                    <DiffLineText text={text} />
                  </div>
                ))}
              </pre>
            ) : null}

            {expandState.hunks.map((hunk, hunkIdx) => {
              const hunkMeta = computeHunkMeta(expandState.hunks, hunkIdx, expandState, Boolean(project && file))
              const track = expandState.hunkExpanded?.[hunkIdx]
              const expandedUp = track?.up ?? 0
              const expandedDown = track?.down ?? 0

              return (
                <div key={`${file}-${hunkIdx}`} className="commit-hunk">
                  <HunkTopBar
                    hunkIdx={hunkIdx}
                    expandingKey={expandState.expandingKey}
                    meta={hunkMeta}
                    expandedUp={expandedUp}
                    onExpandContext={expandContext}
                    onCollapseContext={collapseContext}
                  />
                  <div className="diff-line hunk">{`@@ -${hunk.oldStart},${hunk.oldCount} +${hunk.newStart},${hunk.newCount} @@`}</div>
                  <pre className="diff commit-diff-pre">
                    {hunk.lines.map((line, lineIdx) => {
                      const key = `${hunkIdx}:${lineIdx}`
                      const kindClass = line.type === 'add' ? 'add' : line.type === 'del' ? 'del' : ''
                      return (
                        <div
                          key={key}
                          className={`diff-line selectable ${kindClass}${selectedKey === key ? ' selected' : ''}`}
                          onClick={() => {
                            setSelectedKey(key)
                            onSelectLine?.(line.newLine ?? line.oldLine)
                          }}
                          onContextMenu={(event) => openLineMenu(event, key, line.newLine ?? line.oldLine, line.text)}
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
                    expandingKey={expandState.expandingKey}
                    meta={hunkMeta}
                    expandedDown={expandedDown}
                    onExpandContext={expandContext}
                    onCollapseContext={collapseContext}
                  />
                </div>
              )
            })}
          </div>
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
