import { useEffect, useRef, useState } from 'react'

interface AssumeUnchangedProps {
  paths: string[]
  busy: boolean
  onUnhide: (path: string) => void
}

export default function AssumeUnchanged({ paths, busy, onUnhide }: AssumeUnchangedProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function close(event: Event) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: Event) {
      if ((event as globalThis.KeyboardEvent).key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  useEffect(() => {
    if (paths.length === 0) setOpen(false)
  }, [paths.length])

  const keyword = query.trim().toLowerCase()
  const filtered = keyword === '' ? paths : paths.filter((item) => item.toLowerCase().includes(keyword))

  return (
    <div className="popover-root" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        disabled={busy || paths.length === 0}
        title={paths.length === 0 ? '没有假定不变文件' : '查看假定不变文件'}
      >
        假定不变{paths.length > 0 ? ` (${paths.length})` : ''}
      </button>

      {open ? (
        <div className="popover">
          <div className="popover-head">
            假定不变 <span>{paths.length}</span>
          </div>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索路径…" aria-label="搜索假定不变文件" />
          <div className="popover-list">
            {filtered.length === 0 ? (
              <p className="empty">没有匹配项</p>
            ) : (
              filtered.map((item) => (
                <div key={item} className="popover-row">
                  <span className="path" title={item}>
                    {item}
                  </span>
                  <button type="button" className="mini" onClick={() => onUnhide(item)} disabled={busy} title="取消假定不变">
                    ×
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
