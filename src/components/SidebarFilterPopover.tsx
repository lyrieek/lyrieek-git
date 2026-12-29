import { Fragment, useMemo, type CSSProperties } from 'react'
import { buildExtensionFilter, type CommandTimeFilter, type HistoryFilter } from '../sidebar-filters'
import type { FileChange, LogFilterSummary, Tab } from '../types'
import { useUiSettings } from '../use-ui-settings'
import { AUTHOR_MERGED_TOOLTIP_PANEL_CLASS, buildMergedAuthorTooltip } from './author-tooltip'
import CheckboxList, { type CheckboxListItem } from './CheckboxList'
import { buildFilterCardGitmojis, buildGitmojiOrdering } from './commit/gitmoji-order'
import './SidebarFilterPopover.css'

const TIME_OPTIONS: { id: CommandTimeFilter; label: string }[] = [
  { id: '3m', label: '3分钟内' },
  { id: '3m-30m', label: '3分钟前到30分钟之间' },
  { id: '30m+', label: '30分钟前' },
]

const QUARTERS = [1, 2, 3, 4] as const

interface SidebarFilterPopoverProps {
  tab: Tab
  anchorRect: { top: number; left: number }
  zIndex?: number
  changes: FileChange[]
  logFilters: LogFilterSummary | null
  logFiltersLoading?: boolean
  selectedExtensions: string[]
  selectedAuthors: string[]
  selectedGitmojis: string[]
  commandTimeFilter: CommandTimeFilter | null
  historyFilter: HistoryFilter | null
  onChangeExtensions?: (value: string[]) => void
  onChangeAuthors: (value: string[]) => void
  onChangeGitmojis: (value: string[]) => void
  onOpenAuthorSettings?: () => void
  onSelectCommandTime?: (value: CommandTimeFilter | null) => void
  onSelectHistoryFilter: (value: HistoryFilter | null) => void
  onClose: () => void
}

function ExtensionFilterPopover({
  style,
  changes,
  selectedExtensions,
  onChangeExtensions,
  onClose,
}: {
  style: CSSProperties
  changes: FileChange[]
  selectedExtensions: string[]
  onChangeExtensions: (value: string[]) => void
  onClose: () => void
}) {
  const extensionFilter = useMemo(() => buildExtensionFilter(changes), [changes])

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

function HistoryTimelineCard({
  years,
  quarterCounts,
  historyFilter,
  onSelectHistoryFilter,
  onClose,
}: {
  years: number[]
  quarterCounts: Record<string, number>
  historyFilter: HistoryFilter | null
  onSelectHistoryFilter: (value: HistoryFilter | null) => void
  onClose: () => void
}) {
  return (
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
  )
}

function GitmojiFilterCard({
  logFilters,
  logFiltersLoading,
  selectedGitmojis,
  onChangeGitmojis,
}: {
  logFilters: LogFilterSummary | null
  logFiltersLoading: boolean
  selectedGitmojis: string[]
  onChangeGitmojis: (value: string[]) => void
}) {
  const { settings } = useUiSettings()
  const gitmojiGridCols = settings.historyFilter.gitmojiGridCols
  const stats = logFilters?.gitmojis ?? null
  const ordering = useMemo(() => buildGitmojiOrdering(stats), [stats])
  const entries = useMemo(() => buildFilterCardGitmojis(stats, selectedGitmojis), [stats, selectedGitmojis])
  const selectedSet = useMemo(() => new Set(selectedGitmojis), [selectedGitmojis])

  function toggle(code: string) {
    if (selectedSet.has(code)) {
      onChangeGitmojis(selectedGitmojis.filter((item) => item !== code))
    } else {
      onChangeGitmojis([...selectedGitmojis, code])
    }
  }

  return (
    <div className="sidebar-filter-card gitmoji-filter-card" style={{ width: Math.max(220, gitmojiGridCols * 48 + 24) }}>
      <div className="popover-head">
        <span>按 Gitmoji 筛选</span>
        {selectedGitmojis.length > 0 ? (
          <button type="button" className="popover-reset-btn" onClick={() => onChangeGitmojis([])}>
            清除筛选
          </button>
        ) : null}
      </div>
      {logFiltersLoading && !stats ? (
        <div className="gitmoji-filter-empty">正在统计提交…</div>
      ) : (
        <div className="gitmoji-filter-scroll">
          <div className="gitmoji-filter-grid" style={{ gridTemplateColumns: `repeat(${gitmojiGridCols}, minmax(0, 1fr))` }}>
            {entries.map((entry) => {
              const count = ordering.countMap.get(entry.code) ?? 0
              const active = selectedSet.has(entry.code)
              const isTop = ordering.topSet.has(entry.code)
              const title =
                count > 0 ? `${entry.code} — ${entry.label}（最近 ${stats?.scanned ?? 0} 条中 ${count} 次）` : `${entry.code} — ${entry.label}`
              return (
                <button
                  key={entry.code}
                  type="button"
                  className={`gitmoji-filter-tile${active ? ' active' : ''}${isTop ? ' is-top' : ''}`}
                  title={title}
                  aria-pressed={active}
                  onClick={() => toggle(entry.code)}
                >
                  <span className="gitmoji-filter-emoji">{entry.emoji}</span>
                  {count > 0 ? <span className="gitmoji-filter-count">{count}</span> : null}
                </button>
              )
            })}
          </div>
        </div>
      )}
      {stats && stats.scanned > 0 ? <div className="gitmoji-filter-foot">{`已按最近 ${stats.scanned} 条提交频率排序`}</div> : null}
    </div>
  )
}

function LogFilterPopover({
  style,
  isQuarterMode,
  logFilters,
  logFiltersLoading,
  selectedAuthors,
  selectedGitmojis,
  historyFilter,
  onChangeAuthors,
  onChangeGitmojis,
  onOpenAuthorSettings,
  onSelectHistoryFilter,
  onClose,
}: {
  style: CSSProperties
  isQuarterMode: boolean
  logFilters: LogFilterSummary | null
  logFiltersLoading: boolean
  selectedAuthors: string[]
  selectedGitmojis: string[]
  historyFilter: HistoryFilter | null
  onChangeAuthors: (value: string[]) => void
  onChangeGitmojis: (value: string[]) => void
  onOpenAuthorSettings?: () => void
  onSelectHistoryFilter: (value: HistoryFilter | null) => void
  onClose: () => void
}) {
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
        tooltipSide: 'left',
        tooltipPanelClassName: AUTHOR_MERGED_TOOLTIP_PANEL_CLASS,
      }
    })
  }, [logFilters, selectedAuthors])

  const activeTime = historyFilter?.kind === 'time' ? historyFilter.value : null

  return (
    <div className={`popover sidebar-filter-popover history-filter-popover${isQuarterMode ? ' has-timeline' : ''}`} style={style}>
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
              {onOpenAuthorSettings ? (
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
              ) : null}
            </div>
          </div>
          <CheckboxList
            items={authorItems}
            selected={selectedAuthors}
            onChange={onChangeAuthors}
            emptyText={logFiltersLoading ? '正在统计作者…' : '暂无提交作者'}
          />
        </div>

        <GitmojiFilterCard
          logFilters={logFilters}
          logFiltersLoading={logFiltersLoading}
          selectedGitmojis={selectedGitmojis}
          onChangeGitmojis={onChangeGitmojis}
        />

        <div className="sidebar-filter-card date-filter-card">
          {isQuarterMode ? (
            <HistoryTimelineCard
              years={logFilters?.years ?? []}
              quarterCounts={logFilters?.quarterCounts ?? {}}
              historyFilter={historyFilter}
              onSelectHistoryFilter={onSelectHistoryFilter}
              onClose={onClose}
            />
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

function CommandTimeFilterPopover({
  style,
  commandTimeFilter,
  onSelectCommandTime,
  onClose,
}: {
  style: CSSProperties
  commandTimeFilter: CommandTimeFilter | null
  onSelectCommandTime: (value: CommandTimeFilter | null) => void
  onClose: () => void
}) {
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

export default function SidebarFilterPopover(props: SidebarFilterPopoverProps) {
  const { tab, anchorRect, logFilters } = props
  const years = logFilters?.years ?? []
  const allToday = logFilters?.allToday ?? true
  const isHistoryQuarterMode = tab === 'log' && !allToday && years.length > 0
  const estimatedWidth = tab === 'log' ? (isHistoryQuarterMode ? 800 : 660) : 220
  const maxLeft = Math.max(8, globalThis.innerWidth - estimatedWidth)
  const style: CSSProperties = {
    top: Math.min(anchorRect.top, Math.max(8, globalThis.innerHeight - 360)),
    left: Math.min(anchorRect.left, maxLeft),
    ...(props.zIndex ? { zIndex: props.zIndex } : {}),
  }

  if (tab === 'changes') {
    return (
      <ExtensionFilterPopover
        style={style}
        changes={props.changes}
        selectedExtensions={props.selectedExtensions}
        onChangeExtensions={(value) => props.onChangeExtensions?.(value)}
        onClose={props.onClose}
      />
    )
  }

  if (tab === 'log') {
    return (
      <LogFilterPopover
        style={style}
        isQuarterMode={isHistoryQuarterMode}
        logFilters={logFilters}
        logFiltersLoading={props.logFiltersLoading ?? false}
        selectedAuthors={props.selectedAuthors}
        selectedGitmojis={props.selectedGitmojis}
        historyFilter={props.historyFilter}
        onChangeAuthors={props.onChangeAuthors}
        onChangeGitmojis={props.onChangeGitmojis}
        onOpenAuthorSettings={props.onOpenAuthorSettings}
        onSelectHistoryFilter={props.onSelectHistoryFilter}
        onClose={props.onClose}
      />
    )
  }

  return (
    <CommandTimeFilterPopover
      style={style}
      commandTimeFilter={props.commandTimeFilter}
      onSelectCommandTime={(value) => props.onSelectCommandTime?.(value)}
      onClose={props.onClose}
    />
  )
}
