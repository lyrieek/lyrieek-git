import { useEffect, useMemo, useRef, useState } from 'react'
import type { AuthorDuplicateGroup, LogFilterItem } from '../types'
import { AuthorDedupPanel, ManualAuthorMergePanel } from './AuthorDedupPanel'
import Tooltip, { type TooltipItem } from './Tooltip'

export const AUTHOR_MERGED_TOOLTIP_PANEL_CLASS = 'author-merged-tooltip-panel'

export function buildMergedAuthorTooltip(item: LogFilterItem): TooltipItem | null {
  const details = item.mergedDetails ?? []
  if (details.length === 0) return null
  return {
    title: `已合并至「${item.label}」（共 ${details.length} 个作者）`,
    description: (
      <div className="author-merged-tooltip-list">
        {details.map((detail) => (
          <div key={detail.name} className="author-merged-tooltip-item">
            <span className="author-merged-tooltip-name">{detail.name}</span>
            <span className="author-merged-tooltip-emails">{detail.emails.length > 0 ? detail.emails.join('、') : '无邮箱'}</span>
          </div>
        ))}
      </div>
    ),
  }
}

interface AuthorFilterModalProps {
  open: boolean
  authors: LogFilterItem[]
  duplicateGroups: AuthorDuplicateGroup[]
  authorAliases: Record<string, string>
  loading?: boolean
  selected: string[]
  onChange: (next: string[]) => void
  onSaveAliases: (nextAliases: Record<string, string>) => Promise<void>
  onClose: () => void
}

type ModalMode = 'list' | 'dedup' | 'manual'
type SortKey = 'name' | 'count'
type SortDir = 'asc' | 'desc'

const ROW_HEIGHT = 44
const OVERSCAN = 6

export default function AuthorFilterModal({
  open,
  authors,
  duplicateGroups,
  authorAliases,
  loading = false,
  selected,
  onChange,
  onSaveAliases,
  onClose,
}: AuthorFilterModalProps) {
  const [mode, setMode] = useState<ModalMode>('list')
  const [keyword, setKeyword] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('count')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(440)
  const [savingAliases, setSavingAliases] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) {
      setMode('list')
      setKeyword('')
      setScrollTop(0)
      setSaveError(null)
      return
    }
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open || mode !== 'list') return
    const node = listRef.current
    if (!node) return
    setViewportHeight(node.clientHeight || 440)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const nextHeight = entries[0]?.contentRect.height
      if (nextHeight && nextHeight > 0) setViewportHeight(nextHeight)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [open, mode])

  const filteredAndSortedAuthors = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    const filtered = query
      ? authors.filter((item) => item.label.toLowerCase().includes(query) || (item.emails ?? []).some((email) => email.toLowerCase().includes(query)))
      : authors

    return [...filtered].toSorted((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1
      if (sortKey === 'name') {
        return a.label.localeCompare(b.label) * mul || b.count - a.count
      }
      return (a.count - b.count) * mul || a.label.localeCompare(b.label)
    })
  }, [authors, keyword, sortKey, sortDir])

  useEffect(() => {
    setScrollTop(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }, [keyword, sortKey, sortDir, mode])

  if (!open) return null

  const selectedSet = new Set(selected)
  const selectedAuthorCount = authors.reduce((count, item) => count + (selectedSet.has(item.key) ? 1 : 0), 0)

  const totalHeight = filteredAndSortedAuthors.length * ROW_HEIGHT
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2
  const endIndex = Math.min(filteredAndSortedAuthors.length, startIndex + visibleCount)
  const visibleItems = filteredAndSortedAuthors.slice(startIndex, endIndex)

  function toggleSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSortKey(nextKey)
    setSortDir(nextKey === 'count' ? 'desc' : 'asc')
  }

  function toggleAuthor(key: string) {
    if (selectedSet.has(key)) {
      onChange(selected.filter((item) => item !== key))
    } else {
      onChange([...selected, key])
    }
  }

  async function handleSaveAliases(nextAliases: Record<string, string>) {
    setSavingAliases(true)
    setSaveError(null)
    try {
      await onSaveAliases(nextAliases)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingAliases(false)
    }
  }

  const titleText = mode === 'list' ? '全部作者筛选' : mode === 'dedup' ? '作者去重' : '手动合并用户'

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel author-filter-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={titleText}
      >
        <div className="modal-head">
          <span className="modal-title">{titleText}</span>
          <span className="author-filter-badge">共 {authors.length} 人</span>
          <button
            type="button"
            className={`author-dedup-trigger${mode === 'list' ? '' : ' active'}`}
            onClick={() => {
              setSaveError(null)
              setMode((prev) => (prev === 'list' ? 'dedup' : 'list'))
            }}
          >
            {mode === 'list' ? '作者去重' : '返回作者列表'}
          </button>
          <div className="author-filter-head-actions">
            {mode === 'list' && selected.length > 0 ? (
              <button type="button" className="settings-mini-btn" onClick={() => onChange([])}>
                清除已选
              </button>
            ) : null}
            <button type="button" className="settings-mini-btn" onClick={onClose}>
              完成
            </button>
          </div>
        </div>

        {mode === 'dedup' ? (
          <AuthorDedupPanel
            authors={authors}
            duplicateGroups={duplicateGroups}
            authorAliases={authorAliases}
            saving={savingAliases}
            error={saveError}
            onSaveAliases={handleSaveAliases}
            onOpenManualMerge={() => {
              setSaveError(null)
              setMode('manual')
            }}
          />
        ) : mode === 'manual' ? (
          <ManualAuthorMergePanel
            authors={authors}
            authorAliases={authorAliases}
            saving={savingAliases}
            error={saveError}
            onSaveAliases={handleSaveAliases}
            onBack={() => {
              setSaveError(null)
              setMode('dedup')
            }}
          />
        ) : (
          <>
            <div className="author-filter-toolbar">
              <input
                type="text"
                className="author-filter-search"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索作者名称或邮箱…"
                aria-label="搜索作者名称或邮箱"
                autoFocus
              />
              <span className="author-filter-meta">
                {keyword.trim() ? `匹配 ${filteredAndSortedAuthors.length} / ${authors.length} 人` : `已选 ${selectedAuthorCount} 人`}
              </span>
            </div>

            <div className="author-table-head">
              <button
                type="button"
                className={`author-sort-btn author-table-col-name${sortKey === 'name' ? ' active' : ''}`}
                onClick={() => toggleSort('name')}
              >
                <span>人名</span>
                <span className="author-sort-indicator">{sortKey === 'name' ? (sortDir === 'asc' ? '↑' : '↓') : '⇅'}</span>
              </button>
              <button
                type="button"
                className={`author-sort-btn author-table-col-count${sortKey === 'count' ? ' active' : ''}`}
                onClick={() => toggleSort('count')}
              >
                <span>提交次数</span>
                <span className="author-sort-indicator">{sortKey === 'count' ? (sortDir === 'asc' ? '↑' : '↓') : '⇅'}</span>
              </button>
            </div>

            <div ref={listRef} className="author-virtual-list" onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
              {loading && authors.length === 0 ? (
                <p className="empty">正在统计作者…</p>
              ) : filteredAndSortedAuthors.length === 0 ? (
                <p className="empty">{authors.length === 0 ? '暂无提交作者' : '未找到匹配的作者'}</p>
              ) : (
                <div className="author-virtual-spacer" style={{ height: `${totalHeight}px` }}>
                  <div className="author-virtual-window" style={{ transform: `translateY(${startIndex * ROW_HEIGHT}px)` }}>
                    {visibleItems.map((item) => {
                      const checked = selectedSet.has(item.key)
                      const mergedTooltip = buildMergedAuthorTooltip(item)
                      const row = (
                        <label
                          key={item.key}
                          className={`author-virtual-row${checked ? ' active' : ''}`}
                          style={{ height: `${ROW_HEIGHT}px` }}
                          title={mergedTooltip ? '' : item.title}
                        >
                          <span className="author-virtual-main">
                            <input type="checkbox" checked={checked} onChange={() => toggleAuthor(item.key)} />
                            <span className="author-virtual-name">{item.label}</span>
                            {item.mergedFrom && item.mergedFrom.length > 0 ? (
                              <span className="author-merged-tag">合并 {item.mergedFrom.length} 别名</span>
                            ) : null}
                            {item.emails && item.emails.length > 0 ? <span className="author-virtual-sub">{item.emails[0]}</span> : null}
                          </span>
                          <span className="author-virtual-count">{item.count} 次提交</span>
                        </label>
                      )

                      if (!mergedTooltip) return row

                      return (
                        <Tooltip
                          key={item.key}
                          item={mergedTooltip}
                          side="bottom"
                          className="author-virtual-tooltip"
                          panelClassName={AUTHOR_MERGED_TOOLTIP_PANEL_CLASS}
                        >
                          {row}
                        </Tooltip>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
