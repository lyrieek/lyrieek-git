import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { GitmojiFormat } from '../../types'
import { useUiSettings } from '../../use-ui-settings'
import { FREQUENT_GITMOJI_CODES, GITMOJI_BY_CODE, filterGitmojis, readRecentGitmojis, recordRecentGitmoji, type GitmojiEntry } from './gitmoji'
import './GitmojiPickerPopover.css'

interface GitmojiPickerPopoverProps {
  anchorRef: React.RefObject<HTMLButtonElement | null>
  onSelect: (entry: GitmojiEntry, keepOpen: boolean) => void
  onClose: () => void
}

function GitmojiButton({
  entry,
  onHover,
  onPick,
}: {
  entry: GitmojiEntry
  onHover: (entry: GitmojiEntry | null) => void
  onPick: (entry: GitmojiEntry, keepOpen: boolean) => void
}) {
  return (
    <button
      type="button"
      className="gitmoji-item"
      title={`${entry.code} — ${entry.label}`}
      aria-label={`${entry.label} ${entry.code}`}
      onMouseEnter={() => onHover(entry)}
      onFocus={() => onHover(entry)}
      onMouseLeave={() => onHover(null)}
      onBlur={() => onHover(null)}
      onClick={(event) => onPick(entry, event.shiftKey)}
    >
      <span className="gitmoji-item-emoji">{entry.emoji}</span>
    </button>
  )
}

export default function GitmojiPickerPopover({ anchorRef, onSelect, onClose }: GitmojiPickerPopoverProps) {
  const { settings, updateSettings } = useUiSettings()
  const { format, insertPosition, autoPrefix } = settings.gitmoji

  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState<GitmojiEntry[]>(readRecentGitmojis)
  const [hovered, setHovered] = useState<GitmojiEntry | null>(null)

  const filtered = useMemo(() => filterGitmojis(query), [query])
  const frequent = useMemo(
    () => FREQUENT_GITMOJI_CODES.map((code) => GITMOJI_BY_CODE.get(code)).filter((entry): entry is GitmojiEntry => Boolean(entry)),
    [],
  )
  const showSections = query.trim() === ''
  const preview = hovered ?? filtered[0] ?? null

  useLayoutEffect(() => {
    function update() {
      const anchor = anchorRef.current
      const panel = panelRef.current
      if (!anchor || !panel) return
      const rect = anchor.getBoundingClientRect()
      const box = panel.getBoundingClientRect()
      const margin = 12
      const gap = 8
      const preferredLeft = rect.left
      const left = Math.min(Math.max(margin, preferredLeft), Math.max(margin, globalThis.innerWidth - box.width - margin))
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
  }, [anchorRef, query, recent.length])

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
    setRecent(recordRecentGitmoji(entry.code))
    onSelect(entry, keepOpen)
  }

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
          placeholder="搜索中文、短码或 feat / fix / refactor…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoFocus
        />
      </div>

      <div className="gitmoji-picker-body">
        {showSections && recent.length > 0 ? (
          <div className="gitmoji-section">
            <div className="gitmoji-section-title">最近使用</div>
            <div className="gitmoji-grid">
              {recent.map((entry) => (
                <GitmojiButton key={`recent-${entry.code}`} entry={entry} onHover={setHovered} onPick={handlePick} />
              ))}
            </div>
          </div>
        ) : null}

        {showSections ? (
          <div className="gitmoji-section">
            <div className="gitmoji-section-title">常用</div>
            <div className="gitmoji-grid">
              {frequent.map((entry) => (
                <GitmojiButton key={`freq-${entry.code}`} entry={entry} onHover={setHovered} onPick={handlePick} />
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
                <GitmojiButton key={entry.code} entry={entry} onHover={setHovered} onPick={handlePick} />
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="gitmoji-picker-preview">
        {preview ? (
          <>
            <span className="gitmoji-preview-emoji">{preview.emoji}</span>
            <div className="gitmoji-preview-text">
              <div className="gitmoji-preview-top">
                <strong className="gitmoji-preview-label">{preview.label}</strong>
                <code className="gitmoji-preview-code">{preview.code}</code>
                {autoPrefix && preview.prefix ? <span className="gitmoji-preview-prefix">{preview.prefix}:</span> : null}
              </div>
              <div className="gitmoji-preview-desc">{preview.description}</div>
            </div>
          </>
        ) : (
          <span className="gitmoji-preview-desc">悬停预览说明</span>
        )}
      </div>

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
