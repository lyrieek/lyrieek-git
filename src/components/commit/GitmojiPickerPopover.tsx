import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import * as api from '../../api'
import type { CommitDiffSignals, CommitOptions, FileChange, GitmojiFormat, GitmojiFrequencyStats, RepoInProgress } from '../../types'
import { useUiSettings } from '../../use-ui-settings'
import { filterGitmojis, type GitmojiEntry } from './gitmoji'
import { buildGitmojiOrdering, sortEntriesByTopFirst } from './gitmoji-order'
import { recommendGitmojis, type GitmojiRecommendation } from './gitmoji-recommend'
import './GitmojiPickerPopover.css'

interface GitmojiPickerPopoverProps {
  anchorRef: React.RefObject<HTMLButtonElement | null>
  project: string
  changes: FileChange[]
  commitOptions: CommitOptions
  inProgress: RepoInProgress
  onSelect: (entry: GitmojiEntry, keepOpen: boolean) => void
  onClose: () => void
}

interface PreviewState {
  entry: GitmojiEntry
  reason?: string
}

function GitmojiTile({
  entry,
  reason,
  count,
  recommended,
  onHover,
  onPick,
}: {
  entry: GitmojiEntry
  reason?: string
  count?: number
  recommended?: boolean
  onHover: (state: PreviewState | null) => void
  onPick: (entry: GitmojiEntry, keepOpen: boolean) => void
}) {
  const titleParts = [`${entry.code} — ${entry.label}`]
  if (reason) titleParts.push(`（${reason}）`)
  if (count && count > 0) titleParts.push(`[${count} 次]`)
  return (
    <button
      type="button"
      className={`gitmoji-tile${recommended ? ' is-recommended' : ''}`}
      title={titleParts.join(' ')}
      aria-label={`${entry.label} ${entry.code}`}
      onMouseEnter={() => onHover({ entry, reason })}
      onFocus={() => onHover({ entry, reason })}
      onMouseLeave={() => onHover(null)}
      onBlur={() => onHover(null)}
      onClick={(event) => onPick(entry, event.shiftKey)}
    >
      {count && count > 0 ? <span className="gitmoji-tile-count">{count}</span> : null}
      <span className="gitmoji-tile-emoji">{entry.emoji}</span>
      <span className="gitmoji-tile-label">{entry.shortLabel}</span>
      {reason ? <span className="gitmoji-tile-reason">{reason}</span> : null}
    </button>
  )
}

function GitmojiPreviewBar({ preview, autoPrefix }: { preview: PreviewState | null; autoPrefix: boolean }) {
  if (!preview) {
    return (
      <div className="gitmoji-picker-preview">
        <span className="gitmoji-preview-desc">悬停任意图标预览中英文说明</span>
      </div>
    )
  }
  const { entry, reason } = preview
  return (
    <div className="gitmoji-picker-preview">
      <span className="gitmoji-preview-emoji">{entry.emoji}</span>
      <div className="gitmoji-preview-text">
        <div className="gitmoji-preview-top">
          <code className="gitmoji-preview-code">{entry.code}</code>
          <strong className="gitmoji-preview-label">{entry.label}</strong>
          {autoPrefix && entry.prefix ? <span className="gitmoji-preview-prefix">{entry.prefix}:</span> : null}
          {reason ? <span className="gitmoji-preview-reason">{reason}</span> : null}
        </div>
        <div className="gitmoji-preview-detail">{entry.detail}</div>
        <div className="gitmoji-preview-desc">{entry.description}</div>
      </div>
    </div>
  )
}

function usePickerSignals(project: string, statsScanLimit: number, topCount: number) {
  const [signals, setSignals] = useState<CommitDiffSignals | null>(null)
  const [stats, setStats] = useState<GitmojiFrequencyStats | null>(null)
  const [scanning, setScanning] = useState(false)

  useEffect(() => {
    if (!project) return
    let cancelled = false
    setScanning(true)
    Promise.all([api.fetchCommitDiffSignals(project).catch(() => null), api.fetchGitmojiStats(project).catch(() => null)])
      .then(([nextSignals, nextStats]) => {
        if (cancelled) return
        setSignals(nextSignals)
        setStats(nextStats)
      })
      .finally(() => {
        if (!cancelled) setScanning(false)
      })
    return () => {
      cancelled = true
    }
  }, [project, statsScanLimit, topCount])

  return { signals, stats, scanning }
}

function usePickerPosition(anchorRef: React.RefObject<HTMLButtonElement | null>, panelRef: React.RefObject<HTMLDivElement | null>, depsKey: string) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    function update() {
      const anchor = anchorRef.current
      const panel = panelRef.current
      if (!anchor || !panel) return
      const rect = anchor.getBoundingClientRect()
      const box = panel.getBoundingClientRect()
      const margin = 12
      const gap = 8
      const left = Math.min(Math.max(margin, rect.left), Math.max(margin, globalThis.innerWidth - box.width - margin))
      const topAbove = rect.top - box.height - gap
      const top = topAbove >= margin ? topAbove : Math.min(rect.bottom + gap, Math.max(margin, globalThis.innerHeight - box.height - margin))
      setPos({ left, top })
    }
    update()
    globalThis.addEventListener('resize', update)
    globalThis.addEventListener('scroll', update, true)
    return () => {
      globalThis.removeEventListener('resize', update)
      globalThis.removeEventListener('scroll', update, true)
    }
  }, [anchorRef, panelRef, depsKey])
  return pos
}

export default function GitmojiPickerPopover({
  anchorRef,
  project,
  changes,
  commitOptions,
  inProgress,
  onSelect,
  onClose,
}: GitmojiPickerPopoverProps) {
  const { settings, updateSettings } = useUiSettings()
  const { format, insertPosition, autoPrefix, statsScanLimit, topCount } = settings.gitmoji
  const { signals, stats, scanning } = usePickerSignals(project, statsScanLimit, topCount)

  const panelRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [hovered, setHovered] = useState<PreviewState | null>(null)

  const ordering = useMemo(() => buildGitmojiOrdering(stats), [stats])
  const filtered = useMemo(() => sortEntriesByTopFirst(filterGitmojis(query), ordering), [query, ordering])
  const frequent = ordering.frequentEntries
  const recommended = useMemo(() => recommendGitmojis({ changes, commitOptions, inProgress, signals }), [changes, commitOptions, inProgress, signals])
  const pos = usePickerPosition(anchorRef, panelRef, `${query}:${recommended.items.length}`)
  const showSections = query.trim() === ''
  const preview: PreviewState | null =
    hovered ?? (showSections && recommended.items[0] ? recommended.items[0] : filtered[0] ? { entry: filtered[0] } : null)

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node
      if (!anchorRef.current?.contains(target) && !panelRef.current?.contains(target)) onClose()
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [anchorRef, onClose])

  function handleFormatChange(next: GitmojiFormat) {
    updateSettings({ gitmoji: { format: next } })
  }

  function handlePick(entry: GitmojiEntry, keepOpen: boolean) {
    onSelect(entry, keepOpen)
  }

  const recommendTitle = recommended.isFallback
    ? '推荐（未命中特定特征，展示精选常用）'
    : signals?.scope === 'staged'
      ? '推荐（基于暂存区改动、Diff 与提交参数）'
      : '推荐（基于当前改动、Diff 与提交参数）'
  const hintText = `${insertPosition === 'start' ? '插入开头' : '光标处'}${autoPrefix ? ' · 自动前缀' : ''} · Shift+点击连插`

  return createPortal(
    <div
      ref={panelRef}
      className="popover gitmoji-picker-popover"
      role="dialog"
      aria-label="选择 Gitmoji"
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        right: 'auto',
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      <div className="gitmoji-picker-search-row">
        <input
          type="search"
          className="gitmoji-picker-search"
          placeholder="搜索中文说明、英文短名、短码（如 :x:）或 feat / fix / refactor…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoFocus
        />
      </div>

      <div className="gitmoji-picker-body">
        {showSections ? (
          <div className="gitmoji-section">
            <div className="gitmoji-section-title">
              <span>{recommendTitle}</span>
              {scanning ? <span className="gitmoji-section-status">分析 Diff 中…</span> : null}
            </div>
            <div className="gitmoji-grid gitmoji-grid-recommend">
              {recommended.items.map((item: GitmojiRecommendation) => (
                <GitmojiTile
                  key={`rec-${item.entry.code}`}
                  entry={item.entry}
                  reason={item.reason}
                  recommended={!recommended.isFallback}
                  onHover={setHovered}
                  onPick={handlePick}
                />
              ))}
            </div>
          </div>
        ) : null}

        {showSections ? (
          <div className="gitmoji-section">
            <div className="gitmoji-section-title">
              <span>
                {ordering.hasRepoStats
                  ? `常用（最近 ${stats?.scanned ?? 0} 条高频 Top ${ordering.topCodes.length} 置顶）`
                  : `常用 (${frequent.length})`}
              </span>
            </div>
            <div className="gitmoji-grid">
              {frequent.map((entry) => (
                <GitmojiTile
                  key={`freq-${entry.code}`}
                  entry={entry}
                  count={ordering.countMap.get(entry.code)}
                  onHover={setHovered}
                  onPick={handlePick}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div className="gitmoji-section">
          <div className="gitmoji-section-title">{showSections ? `全部 (${filtered.length})` : `匹配结果 (${filtered.length})`}</div>
          {filtered.length === 0 ? (
            <div className="gitmoji-empty">没有匹配的 gitmoji</div>
          ) : (
            <div className="gitmoji-grid">
              {filtered.map((entry) => (
                <GitmojiTile key={entry.code} entry={entry} count={ordering.countMap.get(entry.code)} onHover={setHovered} onPick={handlePick} />
              ))}
            </div>
          )}
        </div>
      </div>

      <GitmojiPreviewBar preview={preview} autoPrefix={autoPrefix} />

      <div className="gitmoji-picker-foot">
        <div className="gitmoji-format-toggle" role="group" aria-label="插入格式">
          <button
            type="button"
            className={format === 'code' ? 'active' : ''}
            onClick={() => handleFormatChange('code')}
            title="插入短码，如 :sparkles:"
          >
            :短码:
          </button>
          <button
            type="button"
            className={format === 'emoji' ? 'active' : ''}
            onClick={() => handleFormatChange('emoji')}
            title="直接插入 Unicode 表情"
          >
            Emoji
          </button>
        </div>
        <span className="gitmoji-picker-hint">{hintText}</span>
      </div>
    </div>,
    document.body,
  )
}
