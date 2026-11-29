import { Fragment, useMemo } from 'react'
import type { CommitEntry, Tab } from '../types'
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
  log: CommitEntry[]
  commandTimeFilter: CommandTimeFilter | null
  historyFilter: HistoryFilter | null
  onSelectCommandTime: (value: CommandTimeFilter | null) => void
  onSelectHistoryFilter: (value: HistoryFilter | null) => void
  onClose: () => void
}

function areAllCommitsToday(entries: CommitEntry[]): boolean {
  if (entries.length === 0) return true
  const todayStr = new Date().toDateString()
  for (const entry of entries) {
    const ts = Date.parse(entry.date)
    if (Number.isNaN(ts)) continue
    if (new Date(ts).toDateString() !== todayStr) return false
  }
  return true
}

function buildQuarterMatrix(entries: CommitEntry[]) {
  const counts = new Map<string, number>()
  let minYear = Number.POSITIVE_INFINITY
  let maxYear = Number.NEGATIVE_INFINITY

  for (const entry of entries) {
    const ts = Date.parse(entry.date)
    if (Number.isNaN(ts)) continue
    const d = new Date(ts)
    const year = d.getFullYear()
    const quarter = Math.floor(d.getMonth() / 3) + 1
    if (year < minYear) minYear = year
    if (year > maxYear) maxYear = year
    const key = `${year}-Q${quarter}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const years: number[] = []
  if (Number.isFinite(minYear) && Number.isFinite(maxYear)) {
    for (let y = minYear; y <= maxYear; y++) years.push(y)
  }
  return { years, counts }
}

export default function SidebarFilterPopover({
  tab,
  anchorRect,
  log,
  commandTimeFilter,
  historyFilter,
  onSelectCommandTime,
  onSelectHistoryFilter,
  onClose,
}: SidebarFilterPopoverProps) {
  const allToday = useMemo(() => areAllCommitsToday(log), [log])
  const matrix = useMemo(() => buildQuarterMatrix(log), [log])

  const isHistoryQuarterMode = tab === 'log' && !allToday && matrix.years.length > 0
  const maxLeft = Math.max(8, globalThis.innerWidth - (isHistoryQuarterMode ? 320 : 220))
  const style = {
    top: Math.min(anchorRect.top, Math.max(8, globalThis.innerHeight - 280)),
    left: Math.min(anchorRect.left, maxLeft),
  }

  if (isHistoryQuarterMode) {
    return (
      <div className="popover sidebar-filter-popover history-timeline-popover" style={style}>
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
          <div className="history-timeline-grid" style={{ gridTemplateColumns: `auto repeat(${matrix.years.length}, minmax(84px, 1fr))` }}>
            <div className="timeline-corner" />
            {matrix.years.map((year) => (
              <div key={`year-${year}`} className="timeline-year-head">
                <span className="timeline-dot" />
                <span>{year}</span>
              </div>
            ))}

            {QUARTERS.map((q) => (
              <Fragment key={`row-q${q}`}>
                <div className="timeline-quarter-label">{`Q${q}`}</div>
                {matrix.years.map((year) => {
                  const count = matrix.counts.get(`${year}-Q${q}`) ?? 0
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
      </div>
    )
  }

  const activeTime = tab === 'commands' ? commandTimeFilter : historyFilter?.kind === 'time' ? historyFilter.value : null

  return (
    <div className="popover sidebar-filter-popover" style={style}>
      <div className="popover-head">时间筛选</div>
      <div className="sidebar-filter-options">
        {TIME_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`sidebar-filter-option${activeTime === opt.id ? ' active' : ''}`}
            onClick={() => {
              if (tab === 'commands') {
                onSelectCommandTime(activeTime === opt.id ? null : opt.id)
              } else {
                onSelectHistoryFilter(activeTime === opt.id ? null : { kind: 'time', value: opt.id })
              }
              onClose()
            }}
          >
            <span>{opt.label}</span>
            {activeTime === opt.id ? <span>✓</span> : null}
          </button>
        ))}
      </div>
    </div>
  )
}
