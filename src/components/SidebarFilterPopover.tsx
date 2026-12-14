import { Fragment, useMemo } from 'react'
import type { FileChange, LogFilterSummary, Tab } from '../types'
import { AUTHOR_MERGED_TOOLTIP_PANEL_CLASS, buildMergedAuthorTooltip } from './AuthorFilterModal'
import { buildExtensionFilter } from './ChangesPanel'
import CheckboxList, { type CheckboxListItem } from './CheckboxList'
import type { CommandTimeFilter } from './CommandLogPanel'
import type { HistoryFilter } from './LogPanel'

const TIME_OPTIONS: { id: CommandTimeFilter; label: string }[] = [
  { id: '3m', label: '3分钟内' },
  { id: '3m-30m', label: '3分钟前到30分钟之间' },
  { id: '30m+', label: '30分钟前' },
]

const QUARTERS = [1, 2, 3, 4] as const

interface SidebarFilterPopoverProps {
  tab: Tab
  anchorRect: { top: number; left: number }
  changes: FileChange[]
  logFilters: LogFilterSummary | null
  logFiltersLoading?: boolean
  selectedExtensions: string[]
  selectedAuthors: string[]
  commandTimeFilter: CommandTimeFilter | null
  historyFilter: HistoryFilter | null
  onChangeExtensions: (value: string[]) => void
  onChangeAuthors: (value: string[]) => void
  onOpenAuthorSettings?: () => void
  onSelectCommandTime: (value: CommandTimeFilter | null) => void
  onSelectHistoryFilter: (value: HistoryFilter | null) => void
  onClose: () => void
}

export default function SidebarFilterPopover({
  tab,
  anchorRect,
  changes,
  logFilters,
  logFiltersLoading = false,
  selectedExtensions,
  selectedAuthors,
  commandTimeFilter,
  historyFilter,
  onChangeExtensions,
  onChangeAuthors,
  onOpenAuthorSettings,
  onSelectCommandTime,
  onSelectHistoryFilter,
  onClose,
}: SidebarFilterPopoverProps) {
  const extensionFilter = useMemo(() => buildExtensionFilter(changes), [changes])
  const authorItems = useMemo<CheckboxListItem[]>(() => {
    const base = logFilters?.authors ?? []
    const all = logFilters?.allAuthors ?? []
    let items = base
    if (selectedAuthors.length > 0 && all.length > 0) {
      const baseKeys = new Set(base.map((item) => item.key))
      const extraSelected = all.filter((item) => selectedAuthors.includes(item.key) && !baseKeys.has(item.key))
      if (extraSelected.length > 0) {
        const otherIndex = base.findIndex((item) => item.key === '__other__')
        items = otherIndex === -1 ? [...base, ...extraSelected] : [...base.slice(0, otherIndex), ...extraSelected, ...base.slice(otherIndex)]
      }
    }
    return items.map((item): CheckboxListItem => {
      const tooltip = buildMergedAuthorTooltip(item)
      if (!tooltip) return item
      return {
        key: item.key,
        label: item.label,
        count: item.count,
        title: item.title,
        tooltip,
        tooltipPanelClassName: AUTHOR_MERGED_TOOLTIP_PANEL_CLASS,
      }
    })
  }, [logFilters, selectedAuthors])

  const years = logFilters?.years ?? []
  const quarterCounts = logFilters?.quarterCounts ?? {}
  const allToday = logFilters?.allToday ?? true
  const isHistoryQuarterMode = tab === 'log' && !allToday && years.length > 0
  const estimatedWidth = tab === 'log' ? (isHistoryQuarterMode ? 560 : 430) : 220
  const maxLeft = Math.max(8, globalThis.innerWidth - estimatedWidth)
  const style = {
    top: Math.min(anchorRect.top, Math.max(8, globalThis.innerHeight - 360)),
    left: Math.min(anchorRect.left, maxLeft),
  }

  if (tab === 'changes') {
    return (
      <div className="popover sidebar-filter-popover extension-filter-popover" style={style}>
        <div className="popover-head">
          <span>按扩展名筛选</span>
          {selectedExtensions.length > 0 ? (
            <button
              type="button"
              className="popover-reset-btn"
              onClick={() => {
                onChangeExtensions([])
                onClose()
              }}
            >
              清除筛选
            </button>
          ) : null}
        </div>
        <CheckboxList
          items={extensionFilter.options}
          selected={selectedExtensions}
          onChange={onChangeExtensions}
          emptyText="暂无改动文件"
          className="extension-checkbox-list"
        />
      </div>
    )
  }

  if (tab === 'log') {
    const activeTime = historyFilter?.kind === 'time' ? historyFilter.value : null

    return (
      <div className={`popover sidebar-filter-popover history-filter-popover${isHistoryQuarterMode ? ' has-timeline' : ''}`} style={style}>
        <div className="history-filter-cards">
          <div className="sidebar-filter-card author-filter-card">
            <div className="popover-head">
              <span>按作者筛选</span>
              <div className="popover-head-actions">
                {selectedAuthors.length > 0 ? (
                  <button type="button" className="popover-reset-btn" onClick={() => onChangeAuthors([])}>
                    清除筛选
                  </button>
                ) : null}
                <button
                  type="button"
                  className="popover-icon-btn"
                  onClick={onOpenAuthorSettings}
                  title="查看并筛选全部作者"
                  aria-label="设置作者筛选"
                >
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                    <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    <path
                      d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </div>
            </div>
            <CheckboxList
              items={authorItems}
              selected={selectedAuthors}
              onChange={onChangeAuthors}
              emptyText={logFiltersLoading ? '正在统计作者…' : '暂无提交作者'}
            />
          </div>

          <div className="sidebar-filter-card date-filter-card">
            {isHistoryQuarterMode ? (
              <>
                <div className="popover-head">
                  <span>按季度筛选提交</span>
                  {historyFilter ? (
                    <button
                      type="button"
                      className="popover-reset-btn"
                      onClick={() => {
                        onSelectHistoryFilter(null)
                        onClose()
                      }}
                    >
                      清除筛选
                    </button>
                  ) : null}
                </div>
                <div className="history-timeline-scroll">
                  <div className="history-timeline-grid" style={{ gridTemplateColumns: `auto repeat(${years.length}, minmax(84px, 1fr))` }}>
                    <div className="timeline-corner" />
                    {years.map((year) => (
                      <div key={`year-${year}`} className="timeline-year-head">
                        <span className="timeline-dot" />
                        <span>{year}</span>
                      </div>
                    ))}

                    {QUARTERS.map((q) => (
                      <Fragment key={`row-q${q}`}>
                        <div className="timeline-quarter-label">{`Q${q}`}</div>
                        {years.map((year) => {
                          const count = quarterCounts[`${year}-Q${q}`] ?? 0
                          const active = historyFilter?.kind === 'quarter' && historyFilter.year === year && historyFilter.quarter === q
                          const disabled = count === 0
                          return (
                            <button
                              key={`${year}-Q${q}`}
                              type="button"
                              disabled={disabled}
                              className={`timeline-cell${disabled ? ' empty-cell' : ' has-commits'}${active ? ' active' : ''}`}
                              title={disabled ? `${year} Q${q} 无提交` : `${year} Q${q}（${count} 条提交）`}
                              onClick={() => {
                                onSelectHistoryFilter(active ? null : { kind: 'quarter', year, quarter: q })
                                onClose()
                              }}
                            >
                              {disabled ? '—' : `${count} 条`}
                            </button>
                          )
                        })}
                      </Fragment>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="popover-head">
                  <span>时间筛选</span>
                  {historyFilter ? (
                    <button
                      type="button"
                      className="popover-reset-btn"
                      onClick={() => {
                        onSelectHistoryFilter(null)
                        onClose()
                      }}
                    >
                      清除筛选
                    </button>
                  ) : null}
                </div>
                <div className="sidebar-filter-options">
                  {TIME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`sidebar-filter-option${activeTime === opt.id ? ' active' : ''}`}
                      onClick={() => {
                        onSelectHistoryFilter(activeTime === opt.id ? null : { kind: 'time', value: opt.id })
                        onClose()
                      }}
                    >
                      <span>{opt.label}</span>
                      {activeTime === opt.id ? <span>✓</span> : null}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="popover sidebar-filter-popover" style={style}>
      <div className="popover-head">时间筛选</div>
      <div className="sidebar-filter-options">
        {TIME_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`sidebar-filter-option${commandTimeFilter === opt.id ? ' active' : ''}`}
            onClick={() => {
              onSelectCommandTime(commandTimeFilter === opt.id ? null : opt.id)
              onClose()
            }}
          >
            <span>{opt.label}</span>
            {commandTimeFilter === opt.id ? <span>✓</span> : null}
          </button>
        ))}
      </div>
    </div>
  )
}
