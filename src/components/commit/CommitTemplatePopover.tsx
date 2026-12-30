import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CommitEntry, CommitTemplate } from '../../types'
import { useUiSettings } from '../../use-ui-settings'
import './CommitTemplatePopover.css'

interface CommitTemplatePopoverProps {
  anchorRef: React.RefObject<HTMLButtonElement | null>
  log: CommitEntry[]
  currentMessage: string
  onSelect: (text: string, append: boolean) => void
  onClose: () => void
}

type PickerTab = 'templates' | 'history'

const BUILTIN_TEMPLATES: { id: string; name: string; content: string }[] = [
  { id: 'builtin-feat', name: 'feat — 新功能', content: 'feat: ' },
  { id: 'builtin-fix', name: 'fix — 修复缺陷', content: 'fix: ' },
  { id: 'builtin-refactor', name: 'refactor — 代码重构', content: 'refactor: ' },
  { id: 'builtin-docs', name: 'docs — 文档更新', content: 'docs: ' },
  { id: 'builtin-perf', name: 'perf — 性能优化', content: 'perf: ' },
  { id: 'builtin-test', name: 'test — 测试相关', content: 'test: ' },
  { id: 'builtin-style', name: 'style — 格式与样式', content: 'style: ' },
  { id: 'builtin-chore', name: 'chore — 构建与杂项', content: 'chore: ' },
  {
    id: 'builtin-detailed',
    name: '完整多行提交模板',
    content: 'feat(scope): 简明描述本次改动\n\n变更内容：\n- \n\n影响范围：\n- ',
  },
]

function createTemplateId(): string {
  return `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function formatPreview(text: string): string {
  return text.replaceAll(/\r?\n/gu, ' ↵ ')
}

function TemplateListContent({
  tab,
  customItems,
  builtinItems,
  historyItems,
  hasLog,
  saving,
  onSelect,
  onRemoveTemplate,
}: {
  tab: PickerTab
  customItems: CommitTemplate[]
  builtinItems: { id: string; name: string; content: string }[]
  historyItems: CommitEntry[]
  hasLog: boolean
  saving: boolean
  onSelect: (text: string, append: boolean) => void
  onRemoveTemplate: (id: string) => void
}) {
  if (tab === 'history') {
    if (historyItems.length === 0) {
      return <div className="commit-template-empty">{hasLog ? '无匹配历史记录' : '暂无历史提交'}</div>
    }
    return (
      <>
        {historyItems.map((entry) => (
          <button
            key={entry.hash}
            type="button"
            className="commit-template-item"
            onClick={(event) => onSelect(entry.subject, event.shiftKey)}
            title={`${entry.short} · ${entry.author}\n${entry.subject}`}
          >
            <span className="commit-template-item-name">{entry.subject}</span>
            <span className="commit-template-item-meta">
              <code>{entry.short}</code>
              <span>{entry.author}</span>
            </span>
          </button>
        ))}
      </>
    )
  }

  if (customItems.length === 0 && builtinItems.length === 0) {
    return <div className="commit-template-empty">无匹配模板</div>
  }

  return (
    <>
      {customItems.length > 0 ? (
        <div className="commit-template-group">
          <div className="commit-template-group-title">自定义模板</div>
          {customItems.map((item) => (
            <div key={item.id} className="commit-template-row">
              <button type="button" className="commit-template-item" onClick={(event) => onSelect(item.content, event.shiftKey)} title={item.content}>
                <span className="commit-template-item-name">{item.name}</span>
                <span className="commit-template-item-preview">{formatPreview(item.content)}</span>
              </button>
              <button
                type="button"
                className="commit-template-del"
                disabled={saving}
                title="删除模板"
                aria-label={`删除模板 ${item.name}`}
                onClick={() => onRemoveTemplate(item.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {builtinItems.length > 0 ? (
        <div className="commit-template-group">
          <div className="commit-template-group-title">内置模板</div>
          {builtinItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className="commit-template-item"
              onClick={(event) => onSelect(item.content, event.shiftKey)}
              title={item.content}
            >
              <span className="commit-template-item-name">{item.name}</span>
              <span className="commit-template-item-preview">{formatPreview(item.content)}</span>
            </button>
          ))}
        </div>
      ) : null}
    </>
  )
}

export default function CommitTemplatePopover({ anchorRef, log, currentMessage, onSelect, onClose }: CommitTemplatePopoverProps) {
  const { settings, saving, updateSettings } = useUiSettings()
  const [tab, setTab] = useState<PickerTab>('templates')
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newContent, setNewContent] = useState('')
  const panelRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  const customTemplates = settings.commitTemplates ?? []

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
      const rawTop = rect.top - box.height - gap
      const top = Math.max(margin, rawTop)
      setPos({ left, top })
    }
    update()
    globalThis.addEventListener('resize', update)
    globalThis.addEventListener('scroll', update, true)
    return () => {
      globalThis.removeEventListener('resize', update)
      globalThis.removeEventListener('scroll', update, true)
    }
  }, [anchorRef, tab, creating, customTemplates.length])

  useEffect(() => {
    searchRef.current?.focus()
  }, [])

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

  const normalizedQuery = query.trim().toLowerCase()

  const filteredCustom = useMemo(() => {
    if (!normalizedQuery) return customTemplates
    return customTemplates.filter((item) => item.name.toLowerCase().includes(normalizedQuery) || item.content.toLowerCase().includes(normalizedQuery))
  }, [customTemplates, normalizedQuery])

  const filteredBuiltin = useMemo(() => {
    if (!normalizedQuery) return BUILTIN_TEMPLATES
    return BUILTIN_TEMPLATES.filter(
      (item) => item.name.toLowerCase().includes(normalizedQuery) || item.content.toLowerCase().includes(normalizedQuery),
    )
  }, [normalizedQuery])

  const historyItems = useMemo(() => {
    const seen = new Set<string>()
    const list: CommitEntry[] = []
    for (const entry of log) {
      const subject = entry.subject.trim()
      if (!subject || seen.has(subject)) continue
      seen.add(subject)
      if (
        normalizedQuery &&
        !subject.toLowerCase().includes(normalizedQuery) &&
        !entry.short.toLowerCase().includes(normalizedQuery) &&
        !entry.author.toLowerCase().includes(normalizedQuery)
      ) {
        continue
      }
      list.push(entry)
      if (list.length >= 30) break
    }
    return list
  }, [log, normalizedQuery])

  function startCreateFromCurrent() {
    const trimmed = currentMessage.trim()
    const firstLine = trimmed.split(/\r?\n/u)[0]?.slice(0, 36) ?? ''
    setNewName(firstLine || '自定义模板')
    setNewContent(trimmed)
    setCreating(true)
    setTab('templates')
  }

  async function handleAddTemplate() {
    const name = newName.trim()
    const content = newContent
    if (!name || !content.trim()) return
    const next: CommitTemplate[] = [{ id: createTemplateId(), name: name.slice(0, 60), content: content.slice(0, 4000) }, ...customTemplates]
    await updateSettings({ commitTemplates: next })
    setNewName('')
    setNewContent('')
    setCreating(false)
  }

  async function handleRemoveTemplate(id: string) {
    const next = customTemplates.filter((item) => item.id !== id)
    await updateSettings({ commitTemplates: next })
  }

  return createPortal(
    <div
      ref={panelRef}
      className="popover commit-template-popover"
      role="dialog"
      aria-label="提交信息模板与历史"
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        right: 'auto',
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      <div className="commit-template-head">
        <div className="commit-template-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'templates'}
            className={`commit-template-tab${tab === 'templates' ? ' active' : ''}`}
            onClick={() => setTab('templates')}
          >
            常用模板
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            className={`commit-template-tab${tab === 'history' ? ' active' : ''}`}
            onClick={() => setTab('history')}
          >
            提交历史 ({Math.min(log.length, 30)})
          </button>
        </div>
        {tab === 'templates' ? (
          <button
            type="button"
            className="commit-template-add-btn"
            disabled={saving}
            onClick={() => {
              if (creating) {
                setCreating(false)
              } else if (currentMessage.trim()) {
                startCreateFromCurrent()
              } else {
                setNewName('')
                setNewContent('')
                setCreating(true)
              }
            }}
          >
            {creating ? '取消' : currentMessage.trim() ? '存当前为模板' : '+ 新建模板'}
          </button>
        ) : null}
      </div>

      <div className="commit-template-search">
        <input
          ref={searchRef}
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={tab === 'templates' ? '筛选模板…' : '搜索最近提交信息…'}
        />
      </div>

      {tab === 'templates' && creating ? (
        <div className="commit-template-form">
          <input
            type="text"
            value={newName}
            maxLength={60}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="模板名称（如：发布版本）"
          />
          <textarea
            rows={3}
            value={newContent}
            maxLength={4000}
            onChange={(event) => setNewContent(event.target.value)}
            placeholder="模板内容（支持多行）"
          />
          <div className="commit-template-form-actions">
            <button type="button" onClick={() => setCreating(false)}>
              取消
            </button>
            <button
              type="button"
              className="primary"
              disabled={saving || newName.trim() === '' || newContent.trim() === ''}
              onClick={handleAddTemplate}
            >
              保存模板
            </button>
          </div>
        </div>
      ) : null}

      <div className="commit-template-list">
        <TemplateListContent
          tab={tab}
          customItems={filteredCustom}
          builtinItems={filteredBuiltin}
          historyItems={historyItems}
          hasLog={log.length > 0}
          saving={saving}
          onSelect={onSelect}
          onRemoveTemplate={handleRemoveTemplate}
        />
      </div>

      <div className="commit-template-foot">点击直接填充，按住 Shift 点击可追加到末尾</div>
    </div>,
    document.body,
  )
}
