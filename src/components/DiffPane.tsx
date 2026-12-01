import { useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent } from 'react'
import type { ProjectMeta } from '../types'
import DiffLineContextMenu, { type DiffContextTarget } from './DiffLineContextMenu'
import DiffLineText from './DiffLineText'

interface DiffPaneProps {
  project: string
  meta: ProjectMeta | null
  refForWeb: string
  file: string
  diff: string
  raw: boolean
  loading: boolean
}

interface RenderDiffRow {
  kind: 'meta' | 'hunk' | 'add' | 'del' | 'context'
  oldLine: number | null
  newLine: number | null
  sign: string
  text: string
  selectable: boolean
}

const HUNK_RE = /^@@ -(?<oldStart>\d+)(?:,(?<oldCount>\d+))? \+(?<newStart>\d+)(?:,(?<newCount>\d+))? @@/u

function parseDiffRows(diff: string, raw: boolean): RenderDiffRow[] {
  const lines = diff.split('\n')
  if (raw) {
    return lines.map((text, idx) => ({
      kind: 'add',
      oldLine: null,
      newLine: idx + 1,
      sign: '+',
      text,
      selectable: true,
    }))
  }

  const rows: RenderDiffRow[] = []
  let oldCursor = 0
  let newCursor = 0
  let inHunk = false

  for (const line of lines) {
    const match = HUNK_RE.exec(line)
    if (match?.groups) {
      oldCursor = Math.trunc(Number(match.groups.oldStart))
      newCursor = Math.trunc(Number(match.groups.newStart))
      inHunk = true
      rows.push({ kind: 'hunk', oldLine: null, newLine: null, sign: '', text: line, selectable: false })
      continue
    }

    if (!inHunk || line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ') || line.startsWith('index ')) {
      rows.push({ kind: 'meta', oldLine: null, newLine: null, sign: '', text: line, selectable: false })
      continue
    }

    if (line.startsWith(String.raw`\ No newline at end of file`)) {
      rows.push({ kind: 'meta', oldLine: null, newLine: null, sign: '', text: line, selectable: false })
      continue
    }

    const prefix = line[0]
    if (prefix === '+') {
      rows.push({ kind: 'add', oldLine: null, newLine: newCursor, sign: '+', text: line.slice(1), selectable: true })
      newCursor++
    } else if (prefix === '-') {
      rows.push({ kind: 'del', oldLine: oldCursor, newLine: null, sign: '-', text: line.slice(1), selectable: true })
      oldCursor++
    } else {
      const text = prefix === ' ' ? line.slice(1) : line
      rows.push({ kind: 'context', oldLine: oldCursor, newLine: newCursor, sign: ' ', text, selectable: true })
      oldCursor++
      newCursor++
    }
  }
  return rows
}

function rowClassName(row: RenderDiffRow, selected: boolean): string {
  const parts = ['diff-line']
  if (row.kind === 'add' || row.kind === 'del' || row.kind === 'hunk' || row.kind === 'meta') parts.push(row.kind)
  if (row.selectable) parts.push('selectable')
  if (selected) parts.push('selected')
  return parts.join(' ')
}

export default function DiffPane({ project, meta, refForWeb, file, diff, raw, loading }: DiffPaneProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [menuTarget, setMenuTarget] = useState<DiffContextTarget | null>(null)
  const [toast, setToast] = useState<{ kind: 'notice' | 'warn'; text: string } | null>(null)

  const rows = useMemo(() => (diff ? parseDiffRows(diff, raw) : []), [diff, raw])

  useEffect(() => {
    setSelectedIndex(null)
    setMenuTarget(null)
  }, [file, diff])

  useEffect(() => {
    if (!toast) return
    const timer = globalThis.setTimeout(() => setToast(null), 3500)
    return () => globalThis.clearTimeout(timer)
  }, [toast])

  function handleContextMenu(event: ReactMouseEvent<HTMLDivElement>, row: RenderDiffRow, index: number) {
    if (!row.selectable || !file) return
    event.preventDefault()
    setSelectedIndex(index)
    setMenuTarget({
      x: event.clientX,
      y: event.clientY,
      filePath: file,
      lineNumber: row.newLine ?? row.oldLine,
      text: row.text,
      refForWeb,
      disableRemoteOpen: raw,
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
        {diff === '' ? null : (
          <pre className="diff commit-diff-pre">
            {rows.map((row, index) => (
              <div
                key={index}
                className={rowClassName(row, selectedIndex === index)}
                onClick={() => {
                  if (row.selectable) setSelectedIndex(index)
                }}
                onContextMenu={(event) => handleContextMenu(event, row, index)}
              >
                {row.selectable ? (
                  <>
                    {raw ? null : <span className="diff-ln">{row.oldLine ?? ''}</span>}
                    <span className="diff-ln">{row.newLine ?? ''}</span>
                    <span className="diff-sign">{row.sign}</span>
                  </>
                ) : null}
                <DiffLineText text={row.text} />
              </div>
            ))}
          </pre>
        )}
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
