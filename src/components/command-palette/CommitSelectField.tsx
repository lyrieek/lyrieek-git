import { useEffect, useMemo, useRef, useState } from 'react'
import type { CommitEntry } from '../../types'
import { useLogFilter } from '../../use-log-filter'
import { useViewportDropdown } from '../../use-viewport-dropdown'
import CommitMessageText from '../commit/CommitMessageText'
import SidebarFilterPopover from '../SidebarFilterPopover'
import './CommitSelectField.css'

interface CommitSelectFieldProps {
  project: string
  log: CommitEntry[]
  value: string
  placeholder?: string
  disabled?: boolean
  bottomOffset?: number
  onChange: (value: string) => void
  onPopupOpenChange?: (open: boolean) => void
}

function shortDate(value: string): string {
  return value.slice(0, 16).replace('T', ' ')
}

export default function CommitSelectField({
  project,
  log,
  value,
  placeholder = '选择或输入 Commit Hash / 引用…',
  disabled = false,
  bottomOffset = 30,
  onChange,
  onPopupOpenChange,
}: CommitSelectFieldProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [filterAnchor, setFilterAnchor] = useState<{ top: number; left: number } | null>(null)
  const [selectedCommitCache, setSelectedCommitCache] = useState<CommitEntry | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const filterRef = useRef<HTMLDivElement>(null)

  const dropdownPos = useViewportDropdown({
    open,
    triggerRef,
    bottomOffset,
    gap: 4,
    minHeight: 160,
    zIndex: 200,
    ignoreScrollRef: dropdownRef,
  })

  const logFilter = useLogFilter({
    project,
    active: open,
    log,
  })

  useEffect(() => {
    onPopupOpenChange?.(open || filterAnchor !== null)
  }, [open, filterAnchor, onPopupOpenChange])

  useEffect(() => {
    return () => {
      onPopupOpenChange?.(false)
    }
  }, [onPopupOpenChange])

  useEffect(() => {
    if (!open && !filterAnchor) return
    function onMouseDown(event: MouseEvent) {
      const target = event.target as Node
      if (filterAnchor && filterRef.current?.contains(target)) return
      if (rootRef.current?.contains(target)) return
      setFilterAnchor(null)
      setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (filterAnchor) {
        setFilterAnchor(null)
      } else {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open, filterAnchor])

  const sourceEntries = logFilter.hasActiveFilter ? (logFilter.filteredLog ?? []) : log

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return sourceEntries
    return sourceEntries.filter(
      (entry) =>
        entry.hash.toLowerCase().includes(q) ||
        entry.short.toLowerCase().includes(q) ||
        entry.subject.toLowerCase().includes(q) ||
        entry.author.toLowerCase().includes(q) ||
        entry.refs.toLowerCase().includes(q),
    )
  }, [sourceEntries, query])

  const selectedEntry = useMemo(() => {
    if (!value) return null
    if (selectedCommitCache?.hash === value) return selectedCommitCache
    return log.find((entry) => entry.hash === value) ?? sourceEntries.find((entry) => entry.hash === value) ?? null
  }, [value, selectedCommitCache, log, sourceEntries])

  const activeFilterCount =
    (logFilter.selectedAuthors.length > 0 ? 1 : 0) + (logFilter.selectedGitmojis.length > 0 ? 1 : 0) + (logFilter.historyFilter ? 1 : 0)

  const trimmedQuery = query.trim()
  const hasExactHash = trimmedQuery !== '' && sourceEntries.some((entry) => entry.hash === trimmedQuery || entry.short === trimmedQuery)

  function pickCommit(entry: CommitEntry) {
    setSelectedCommitCache(entry)
    onChange(entry.hash)
    setFilterAnchor(null)
    setOpen(false)
  }

  function pickRawRef(raw: string) {
    setSelectedCommitCache(null)
    onChange(raw)
    setFilterAnchor(null)
    setOpen(false)
  }

  function clearFilters() {
    logFilter.setSelectedAuthors([])
    logFilter.setSelectedGitmojis([])
    logFilter.setHistoryFilter(null)
  }

  return (
    <div className="commit-select-root" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`commit-select-trigger${open ? ' is-open' : ''}${value ? '' : ' is-empty'}`}
        disabled={disabled}
        onClick={() => {
          setOpen((prev) => {
            if (prev) setFilterAnchor(null)
            return !prev
          })
        }}
      >
        {selectedEntry ? (
          <span className="commit-select-value">
            <code>{selectedEntry.short}</code>
            <span className="commit-select-subject">
              <CommitMessageText text={selectedEntry.subject} />
            </span>
          </span>
        ) : value ? (
          <span className="commit-select-value">
            <code>{value}</code>
          </span>
        ) : (
          <span className="commit-select-placeholder">{placeholder}</span>
        )}
        <span className="commit-select-caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open && dropdownPos ? (
        <div ref={dropdownRef} className="commit-select-dropdown" style={dropdownPos.style}>
          <div className="commit-select-search-row">
            <input
              type="text"
              className="commit-select-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索 Hash / 信息 / 作者，或输入引用…"
              autoFocus
              onKeyDown={(event) => {
                if (event.key === 'Enter' && trimmedQuery) {
                  event.preventDefault()
                  if (filteredEntries.length === 1) pickCommit(filteredEntries[0])
                  else pickRawRef(trimmedQuery)
                }
              }}
            />

            <div className="commit-select-filter-anchor" ref={filterRef}>
              <button
                type="button"
                className={`commit-select-filter-btn${logFilter.hasActiveFilter ? ' active' : ''}`}
                title="复用历史筛选（作者 / Gitmoji / 时间）"
                aria-label="筛选提交历史"
                onClick={(event) => {
                  if (filterAnchor) {
                    setFilterAnchor(null)
                    return
                  }
                  const rect = event.currentTarget.getBoundingClientRect()
                  setFilterAnchor({ top: rect.bottom + 6, left: rect.left })
                }}
              >
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M2.5 3.5h11l-4.2 5v4l-2.6-1.3V8.5l-4.2-5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                </svg>
                {activeFilterCount > 0 ? <span className="commit-select-filter-badge">{activeFilterCount}</span> : null}
              </button>

              {filterAnchor ? (
                <SidebarFilterPopover
                  tab="log"
                  anchorRect={filterAnchor}
                  zIndex={220}
                  changes={[]}
                  logFilters={logFilter.logFilters}
                  logFiltersLoading={logFilter.logFiltersLoading}
                  selectedExtensions={[]}
                  selectedAuthors={logFilter.selectedAuthors}
                  selectedGitmojis={logFilter.selectedGitmojis}
                  commandTimeFilter={null}
                  historyFilter={logFilter.historyFilter}
                  onChangeAuthors={logFilter.setSelectedAuthors}
                  onChangeGitmojis={logFilter.setSelectedGitmojis}
                  onSelectHistoryFilter={logFilter.setHistoryFilter}
                  onClose={() => setFilterAnchor(null)}
                />
              ) : null}
            </div>
          </div>

          {logFilter.hasActiveFilter ? (
            <div className="commit-select-filter-summary">
              <span>
                已启用历史筛选
                {logFilter.selectedAuthors.length > 0 ? ` · 作者 ${logFilter.selectedAuthors.length}` : ''}
                {logFilter.selectedGitmojis.length > 0 ? ` · Gitmoji ${logFilter.selectedGitmojis.length}` : ''}
                {logFilter.historyFilter ? ' · 时间' : ''}
              </span>
              <button type="button" className="commit-select-clear-btn" onClick={clearFilters}>
                清除筛选
              </button>
            </div>
          ) : null}

          <div className="commit-select-list">
            {trimmedQuery && !hasExactHash ? (
              <button type="button" className="commit-select-raw-item" onClick={() => pickRawRef(trimmedQuery)}>
                直接使用引用 <code>{trimmedQuery}</code>
              </button>
            ) : null}

            {logFilter.hasActiveFilter && logFilter.filteredLogLoading ? (
              <div className="commit-select-empty">正在筛选提交…</div>
            ) : filteredEntries.length === 0 ? (
              <div className="commit-select-empty">无匹配提交</div>
            ) : (
              filteredEntries.map((entry) => (
                <button
                  key={entry.hash}
                  type="button"
                  className={`commit-select-item${entry.hash === value ? ' active' : ''}`}
                  onClick={() => pickCommit(entry)}
                >
                  <div className="commit-select-item-top">
                    <code>{entry.short}</code>
                    {entry.refs ? <span className="commit-select-refs">{entry.refs}</span> : null}
                    <span className="commit-select-item-date">{shortDate(entry.date)}</span>
                  </div>
                  <div className="commit-select-item-subject">
                    <CommitMessageText text={entry.subject} />
                  </div>
                  <div className="commit-select-item-author">{entry.author}</div>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
