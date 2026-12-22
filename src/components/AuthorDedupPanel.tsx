import { useEffect, useMemo, useRef, useState } from 'react'
import type { AuthorDuplicateGroup, AuthorDuplicateMember, LogFilterItem } from '../types'
import Tooltip from './Tooltip'
import './AuthorDedupPanel.css'

interface AuthorDedupPanelProps {
  authors: LogFilterItem[]
  duplicateGroups: AuthorDuplicateGroup[]
  authorAliases: Record<string, string>
  saving: boolean
  error: string | null
  onSaveAliases: (nextAliases: Record<string, string>) => Promise<void>
  onOpenManualMerge: () => void
}

interface ManualAuthorMergePanelProps {
  authors: LogFilterItem[]
  authorAliases: Record<string, string>
  saving: boolean
  error: string | null
  onSaveAliases: (nextAliases: Record<string, string>) => Promise<void>
  onBack: () => void
}

const MANUAL_ROW_HEIGHT = 44
const OVERSCAN = 6

function formatShortDate(iso?: string): string {
  if (!iso) return '未知时间'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function pickCanonicalMember(members: AuthorDuplicateMember[], strategy: 'latest' | 'most'): AuthorDuplicateMember {
  const sorted = [...members].toSorted((a, b) => {
    if (strategy === 'latest') {
      return b.latestTs - a.latestTs || b.count - a.count || a.name.localeCompare(b.name)
    }
    return b.count - a.count || b.latestTs - a.latestTs || a.name.localeCompare(b.name)
  })
  return sorted[0]
}

function buildUserEmailTooltip(name: string, emails: string[]) {
  return {
    title: `${name} 的邮箱`,
    description:
      emails.length > 0 ? (
        <div className="author-alias-email-tooltip">
          {emails.map((email) => (
            <div key={email}>{email}</div>
          ))}
        </div>
      ) : (
        <div className="author-alias-email-tooltip">无邮箱</div>
      ),
  }
}

interface DuplicateGroupsSectionProps {
  duplicateGroups: AuthorDuplicateGroup[]
  checkedByEmail: Record<string, string[]>
  saving: boolean
  onToggleMember: (email: string, name: string) => void
}

function DuplicateGroupsSection({ duplicateGroups, checkedByEmail, saving, onToggleMember }: DuplicateGroupsSectionProps) {
  if (duplicateGroups.length === 0) {
    return (
      <div className="author-dedup-empty">
        <p>未检测到使用相同邮箱的重复作者</p>
        <p className="author-dedup-hint">如果同一人使用了不同邮箱提交，可通过下方【手动合并用户】进行合并。</p>
      </div>
    )
  }

  return (
    <div className="author-dedup-section">
      <div className="author-dedup-section-head">
        <span>检测到 {duplicateGroups.length} 组重复邮箱作者</span>
        <span className="author-dedup-hint">勾选需要合并的作者，每组至少勾选 2 位</span>
      </div>
      <div className="author-dedup-groups">
        {duplicateGroups.map((group) => {
          const checkedNames = new Set(checkedByEmail[group.email])
          return (
            <div key={group.email} className="author-dedup-group">
              <div className="author-dedup-group-head">
                <code className="author-dedup-email">{group.email}</code>
                <span className="author-dedup-group-count">{group.members.length} 位作者</span>
              </div>
              <div className="author-dedup-members">
                {group.members.map((member) => {
                  const checked = checkedNames.has(member.name)
                  return (
                    <label key={`${group.email}:${member.name}`} className={`author-dedup-member${checked ? ' active' : ''}`}>
                      <span className="author-dedup-member-main">
                        <input type="checkbox" checked={checked} disabled={saving} onChange={() => onToggleMember(group.email, member.name)} />
                        <span className="author-dedup-member-name">{member.name}</span>
                      </span>
                      <span className="author-dedup-member-meta">
                        <span>{member.count} 次提交</span>
                        <span className="author-dedup-member-date">最新 {formatShortDate(member.latestDate)}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

interface SavedAliasListSectionProps {
  authors: LogFilterItem[]
  authorAliases: Record<string, string>
  saving: boolean
  onRemoveAlias: (sourceName: string) => void
  onClearAll: () => void
}

function SavedAliasListSection({ authors, authorAliases, saving, onRemoveAlias, onClearAll }: SavedAliasListSectionProps) {
  const aliasEntries = useMemo(
    () => Object.entries(authorAliases).toSorted((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])),
    [authorAliases],
  )

  const { mergedEmailsBySource, ownEmailsByTarget } = useMemo(() => {
    const sourceMap = new Map<string, string[]>()
    const targetMap = new Map<string, string[]>()
    for (const author of authors) {
      targetMap.set(author.key, author.ownEmails ?? author.emails ?? [])
      for (const detail of author.mergedDetails ?? []) {
        sourceMap.set(detail.name, detail.emails)
      }
    }
    return { mergedEmailsBySource: sourceMap, ownEmailsByTarget: targetMap }
  }, [authors])

  if (aliasEntries.length === 0) return null

  return (
    <div className="author-dedup-section">
      <div className="author-dedup-section-head">
        <span>已保存的合并规则（{aliasEntries.length} 条）</span>
        <button type="button" className="settings-mini-btn" disabled={saving} onClick={onClearAll}>
          全部撤销
        </button>
      </div>
      <div className="author-alias-list">
        {aliasEntries.map(([source, target]) => {
          const sourceEmails = mergedEmailsBySource.get(source) ?? []
          const targetEmails = ownEmailsByTarget.get(target) ?? []
          const emailsText = sourceEmails.join('、')
          return (
            <div key={source} className="author-alias-row">
              <span className="author-alias-mapping">
                <Tooltip
                  item={buildUserEmailTooltip(source, sourceEmails)}
                  side="bottom"
                  className="author-alias-user-tooltip"
                  panelClassName="author-merged-tooltip-panel"
                >
                  <span className="author-alias-source">{source}</span>
                </Tooltip>
                <span className="author-alias-arrow">→</span>
                <Tooltip
                  item={buildUserEmailTooltip(target, targetEmails)}
                  side="bottom"
                  className="author-alias-user-tooltip"
                  panelClassName="author-merged-tooltip-panel"
                >
                  <strong className="author-alias-target">{target}</strong>
                </Tooltip>
              </span>
              {sourceEmails.length > 0 ? (
                <Tooltip
                  item={buildUserEmailTooltip(source, sourceEmails)}
                  side="bottom"
                  className="author-alias-email-wrap"
                  panelClassName="author-merged-tooltip-panel"
                >
                  <span className="author-alias-emails">{emailsText}</span>
                </Tooltip>
              ) : (
                <span className="author-alias-emails author-alias-emails-empty">无邮箱</span>
              )}
              <button type="button" className="settings-mini-btn" disabled={saving} onClick={() => onRemoveAlias(source)}>
                撤销
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function AuthorDedupPanel({
  authors,
  duplicateGroups,
  authorAliases,
  saving,
  error,
  onSaveAliases,
  onOpenManualMerge,
}: AuthorDedupPanelProps) {
  const [checkedByEmail, setCheckedByEmail] = useState<Record<string, string[]>>({})

  useEffect(() => {
    const initial: Record<string, string[]> = {}
    for (const group of duplicateGroups) {
      initial[group.email] = group.members.map((member) => member.name)
    }
    setCheckedByEmail(initial)
  }, [duplicateGroups])

  const mergeableGroupCount = useMemo(() => {
    let count = 0
    for (const group of duplicateGroups) {
      const selected = checkedByEmail[group.email] ?? []
      if (selected.length >= 2) count += 1
    }
    return count
  }, [duplicateGroups, checkedByEmail])

  function toggleMember(email: string, name: string) {
    setCheckedByEmail((prev) => {
      const current = prev[email] ?? []
      const next = current.includes(name) ? current.filter((item) => item !== name) : [...current, name]
      return { ...prev, [email]: next }
    })
  }

  async function applyAutoMerge(strategy: 'latest' | 'most') {
    const nextAliases: Record<string, string> = { ...authorAliases }
    let changed = false
    for (const group of duplicateGroups) {
      const checkedNames = new Set(checkedByEmail[group.email])
      const activeMembers = group.members.filter((member) => checkedNames.has(member.name))
      if (activeMembers.length < 2) continue
      const target = pickCanonicalMember(activeMembers, strategy)
      for (const member of activeMembers) {
        if (member.name !== target.name) {
          nextAliases[member.name] = target.name
          changed = true
        }
      }
    }
    if (!changed) return
    await onSaveAliases(nextAliases)
  }

  async function removeAlias(sourceName: string) {
    const nextAliases = Object.fromEntries(Object.entries(authorAliases).filter(([key]) => key !== sourceName))
    await onSaveAliases(nextAliases)
  }

  async function clearAllAliases() {
    await onSaveAliases({})
  }

  return (
    <div className="author-dedup-container">
      <div className="author-dedup-scroll">
        {error ? <div className="author-dedup-error">{error}</div> : null}

        <DuplicateGroupsSection duplicateGroups={duplicateGroups} checkedByEmail={checkedByEmail} saving={saving} onToggleMember={toggleMember} />

        <SavedAliasListSection
          authors={authors}
          authorAliases={authorAliases}
          saving={saving}
          onRemoveAlias={removeAlias}
          onClearAll={clearAllAliases}
        />
      </div>

      <div className="author-modal-footer">
        <div className="author-modal-footer-left">
          <button type="button" className="author-footer-btn" disabled={saving} onClick={onOpenManualMerge}>
            手动合并用户
          </button>
        </div>
        {duplicateGroups.length > 0 ? (
          <div className="author-modal-footer-right">
            <button
              type="button"
              className="author-footer-btn primary-btn"
              disabled={saving || mergeableGroupCount === 0}
              onClick={() => {
                applyAutoMerge('latest')
              }}
            >
              以最新提交名为准
            </button>
            <button
              type="button"
              className="author-footer-btn primary-btn"
              disabled={saving || mergeableGroupCount === 0}
              onClick={() => {
                applyAutoMerge('most')
              }}
            >
              以最多提交次数为准
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

export function ManualAuthorMergePanel({ authors, authorAliases, saving, error, onSaveAliases, onBack }: ManualAuthorMergePanelProps) {
  const [keyword, setKeyword] = useState('')
  const [checkedNames, setCheckedNames] = useState<string[]>([])
  const [baseAuthor, setBaseAuthor] = useState<string>('')
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(400)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = listRef.current
    if (!node) return
    setViewportHeight(node.clientHeight || 400)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const nextHeight = entries[0]?.contentRect.height
      if (nextHeight && nextHeight > 0) setViewportHeight(nextHeight)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const filteredAuthors = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return authors
    return authors.filter(
      (item) => item.label.toLowerCase().includes(query) || (item.emails ?? []).some((email) => email.toLowerCase().includes(query)),
    )
  }, [authors, keyword])

  useEffect(() => {
    setScrollTop(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }, [keyword])

  const checkedSet = new Set(checkedNames)
  const totalHeight = filteredAuthors.length * MANUAL_ROW_HEIGHT
  const startIndex = Math.max(0, Math.floor(scrollTop / MANUAL_ROW_HEIGHT) - OVERSCAN)
  const visibleCount = Math.ceil(viewportHeight / MANUAL_ROW_HEIGHT) + OVERSCAN * 2
  const endIndex = Math.min(filteredAuthors.length, startIndex + visibleCount)
  const visibleItems = filteredAuthors.slice(startIndex, endIndex)

  function toggleChecked(name: string) {
    setCheckedNames((prev) => {
      if (prev.includes(name)) {
        const next = prev.filter((item) => item !== name)
        if (baseAuthor === name) setBaseAuthor(next[0] ?? '')
        return next
      }
      const next = [...prev, name]
      if (!baseAuthor) setBaseAuthor(name)
      return next
    })
  }

  function selectBase(name: string) {
    setBaseAuthor(name)
    setCheckedNames((prev) => (prev.includes(name) ? prev : [...prev, name]))
  }

  async function confirmMerge() {
    if (!baseAuthor || checkedNames.length < 2) return
    const nextAliases: Record<string, string> = { ...authorAliases }
    for (const name of checkedNames) {
      if (name !== baseAuthor) nextAliases[name] = baseAuthor
    }
    await onSaveAliases(nextAliases)
    setCheckedNames([])
    setBaseAuthor('')
    onBack()
  }

  const canConfirm = !saving && checkedNames.length >= 2 && Boolean(baseAuthor) && checkedSet.has(baseAuthor)

  return (
    <div className="author-dedup-container">
      {error ? <div className="author-dedup-error">{error}</div> : null}

      <div className="author-filter-toolbar">
        <input
          type="text"
          className="author-filter-search"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="搜索需要合并的作者名称或邮箱…"
          aria-label="搜索需要合并的作者"
          autoFocus
        />
        <span className="author-filter-meta">
          已勾选 {checkedNames.length} 位 · 基准：{baseAuthor || '未选择'}
        </span>
      </div>

      <div className="author-table-head author-manual-head">
        <span className="author-manual-col-check">合并</span>
        <span className="author-manual-col-radio">基准</span>
        <span className="author-table-col-name">人名</span>
        <span className="author-table-col-count">提交次数</span>
      </div>

      <div ref={listRef} className="author-virtual-list" onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
        {filteredAuthors.length === 0 ? (
          <p className="empty">未找到匹配的作者</p>
        ) : (
          <div className="author-virtual-spacer" style={{ height: `${totalHeight}px` }}>
            <div className="author-virtual-window" style={{ transform: `translateY(${startIndex * MANUAL_ROW_HEIGHT}px)` }}>
              {visibleItems.map((item) => {
                const checked = checkedSet.has(item.key)
                const isBase = baseAuthor === item.key
                return (
                  <div
                    key={item.key}
                    className={`author-virtual-row author-manual-row${checked ? ' active' : ''}`}
                    style={{ height: `${MANUAL_ROW_HEIGHT}px` }}
                    title={item.title}
                  >
                    <label className="author-manual-col-check" title="勾选参与合并">
                      <input type="checkbox" checked={checked} disabled={saving} onChange={() => toggleChecked(item.key)} />
                    </label>
                    <label className="author-manual-col-radio" title="设为基准作者">
                      <input type="radio" name="manual-merge-base-author" checked={isBase} disabled={saving} onChange={() => selectBase(item.key)} />
                    </label>
                    <button type="button" className="author-manual-name-btn" onClick={() => toggleChecked(item.key)}>
                      <span className="author-virtual-name">{item.label}</span>
                      {item.emails && item.emails.length > 0 ? <span className="author-virtual-sub">{item.emails[0]}</span> : null}
                    </button>
                    <span className="author-virtual-count">{item.count} 次</span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      <div className="author-modal-footer">
        <div className="author-modal-footer-left">
          <button type="button" className="author-footer-btn" disabled={saving} onClick={onBack}>
            返回去重
          </button>
        </div>
        <div className="author-modal-footer-right">
          <button
            type="button"
            className="author-footer-btn primary-btn"
            disabled={!canConfirm}
            onClick={() => {
              confirmMerge()
            }}
          >
            {saving ? '保存中…' : '确认合并'}
          </button>
        </div>
      </div>
    </div>
  )
}
