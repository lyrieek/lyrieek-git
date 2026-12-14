import { useEffect, useRef, useState } from 'react'
import * as api from '../api'
import AuthorFilterModal from './AuthorFilterModal'
import BranchPanel from './BranchPanel'
import ChangesPanel, { buildExtensionFilter } from './ChangesPanel'
import CommandLogPanel, { type CommandTimeFilter } from './CommandLogPanel'
import CommitBox from './CommitBox'
import LogPanel, { type HistoryFilter } from './LogPanel'
import ResetBox from './ResetBox'
import SidebarFilterPopover from './SidebarFilterPopover'
import StashPanel from './StashPanel'
import type { BranchInfo, CommandLogEntry, CommitEntry, FileChange, LogFilterSummary, ProjectMeta, RepoStatus, StashEntry, Tab } from '../types'

interface SidebarProps {
  project: string
  tab: Tab
  status: RepoStatus | null
  branches: BranchInfo | null
  log: CommitEntry[]
  commands: CommandLogEntry[]
  stashes: StashEntry[]
  meta: ProjectMeta | null
  selectedPath: string
  selectedStaged?: boolean
  selectedCommitHash: string
  busy: boolean
  message: string
  signOff: boolean
  gpg: boolean
  force: boolean
  onTab: (tab: Tab) => void
  onSelect: (change: FileChange) => void
  onSelectCommit: (entry: CommitEntry) => void
  onSwitchToCommit: (entry: CommitEntry) => void
  onToggle: (change: FileChange) => void
  onStageAll: (paths: string[]) => void
  onUndo: () => void
  onHide: (path: string) => void
  onDeleteFile: (change: FileChange) => void
  onSwitch: (name: string) => void
  onCreate: (name: string) => void
  onDelete: (name: string) => void
  onChangeMessage: (value: string) => void
  onSignOff: (value: boolean) => void
  onGpg: (value: boolean) => void
  onForce: (value: boolean) => void
  onCommit: () => void
  onStashPush: (message: string) => void
  onStashApply: (ref: string) => void
  onStashPop: (ref: string) => void
  onStashDrop: (ref: string) => void
  onReset: (mode: 'soft' | 'mixed' | 'hard', ref: string, force: boolean) => void
  onRefreshLog?: () => void
}

const SEARCH_PLACEHOLDERS: Record<Tab, string> = {
  changes: '搜索改动文件…',
  branches: '搜索分支…',
  log: '搜索提交 (Hash / 信息 / 作者)…',
  commands: '搜索命令记录…',
}

const TAB_ITEMS: { id: Tab; label: string }[] = [
  { id: 'changes', label: '改动' },
  { id: 'branches', label: '分支' },
  { id: 'log', label: '历史' },
  { id: 'commands', label: '命令' },
]

function SidebarExtra({
  stashes,
  busy,
  status,
  onReset,
  onStashPush,
  onStashApply,
  onStashPop,
  onStashDrop,
}: {
  stashes: StashEntry[]
  busy: boolean
  status: RepoStatus | null
  onReset: (mode: 'soft' | 'mixed' | 'hard', ref: string, force: boolean) => void
  onStashPush: (message: string) => void
  onStashApply: (ref: string) => void
  onStashPop: (ref: string) => void
  onStashDrop: (ref: string) => void
}) {
  return (
    <div className="sidebar-extra">
      <details className="fold">
        <summary>
          重置 <span className="fold-hint">Reset</span>
        </summary>
        <ResetBox busy={busy} status={status} onReset={onReset} />
      </details>
      <details className="fold">
        <summary>
          Stash <span className="fold-count">{stashes.length}</span>
        </summary>
        <StashPanel stashes={stashes} busy={busy} onPush={onStashPush} onApply={onStashApply} onPop={onStashPop} onDrop={onStashDrop} />
      </details>
    </div>
  )
}

function buildTimeBounds(filter: HistoryFilter | null): { since?: string; until?: string } {
  if (!filter) return {}
  if (filter.kind === 'time') {
    const now = Date.now()
    if (filter.value === '3m') return { since: new Date(now - 3 * 60_000).toISOString() }
    if (filter.value === '3m-30m') {
      return {
        since: new Date(now - 30 * 60_000).toISOString(),
        until: new Date(now - 3 * 60_000).toISOString(),
      }
    }
    return { until: new Date(now - 30 * 60_000).toISOString() }
  }
  const startMonth = (filter.quarter - 1) * 3
  return {
    since: new Date(filter.year, startMonth, 1, 0, 0, 0, 0).toISOString(),
    until: new Date(filter.year, startMonth + 3, 0, 23, 59, 59, 999).toISOString(),
  }
}

export default function Sidebar(props: SidebarProps) {
  const {
    project,
    tab,
    status,
    branches,
    log,
    commands,
    stashes,
    meta,
    selectedPath,
    selectedStaged,
    selectedCommitHash,
    busy,
    message,
    signOff,
    gpg,
    force,
  } = props
  const [searchQuery, setSearchQuery] = useState('')
  const [filterAnchor, setFilterAnchor] = useState<{ top: number; left: number } | null>(null)
  const [selectedExtensions, setSelectedExtensions] = useState<string[]>([])
  const [selectedAuthors, setSelectedAuthors] = useState<string[]>([])
  const [commandTimeFilter, setCommandTimeFilter] = useState<CommandTimeFilter | null>(null)
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter | null>(null)
  const [logFilters, setLogFilters] = useState<LogFilterSummary | null>(null)
  const [logFiltersLoading, setLogFiltersLoading] = useState(false)
  const [filteredLog, setFilteredLog] = useState<CommitEntry[] | null>(null)
  const [filteredLogLoading, setFilteredLogLoading] = useState(false)
  const [authorModalOpen, setAuthorModalOpen] = useState(false)
  const filterRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setFilterAnchor(null)
    setAuthorModalOpen(false)
  }, [tab])

  useEffect(() => {
    setSelectedAuthors([])
    setHistoryFilter(null)
    setLogFilters(null)
    setFilteredLog(null)
    setAuthorModalOpen(false)
  }, [project])

  useEffect(() => {
    if (!status) return
    const validKeys = new Set(buildExtensionFilter(status.changes).options.map((opt) => opt.key))
    setSelectedExtensions((prev) => {
      const next = prev.filter((key) => validKeys.has(key))
      return next.length === prev.length ? prev : next
    })
  }, [status])

  useEffect(() => {
    if (tab !== 'log' || !project) return
    let cancelled = false
    setLogFiltersLoading(true)
    api
      .fetchLogFilters(project)
      .then((summary) => {
        if (cancelled) return
        setLogFilters(summary)
        const validAuthors = new Set([...summary.authors, ...(summary.allAuthors ?? [])].map((item) => item.key))
        setSelectedAuthors((prev) => {
          const next = prev.filter((author) => validAuthors.has(author))
          return next.length === prev.length ? prev : next
        })
      })
      .catch(() => {
        if (!cancelled) setLogFilters(null)
      })
      .finally(() => {
        if (!cancelled) setLogFiltersLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tab, project, log])

  const hasActiveLogFilter = historyFilter !== null || selectedAuthors.length > 0

  async function handleSaveAuthorAliases(nextAliases: Record<string, string>) {
    if (!project) return
    await api.saveAuthorAliases(project, nextAliases)
    const summary = await api.fetchLogFilters(project)
    setLogFilters(summary)
    const validAuthors = new Set([...summary.authors, ...(summary.allAuthors ?? [])].map((item) => item.key))
    setSelectedAuthors((prev) => {
      const mapped = new Set<string>()
      for (const author of prev) {
        const target = nextAliases[author] ?? author
        if (validAuthors.has(target)) mapped.add(target)
      }
      return [...mapped]
    })
    props.onRefreshLog?.()
  }

  useEffect(() => {
    if (tab !== 'log' || !project || !hasActiveLogFilter) {
      setFilteredLog(null)
      setFilteredLogLoading(false)
      return
    }
    let cancelled = false
    setFilteredLogLoading(true)
    const bounds = buildTimeBounds(historyFilter)
    api
      .fetchLog(project, {
        size: 200,
        since: bounds.since,
        until: bounds.until,
        authors: selectedAuthors,
        topAuthors: logFilters?.topAuthors,
      })
      .then((entries) => {
        if (!cancelled) setFilteredLog(entries)
      })
      .catch(() => {
        if (!cancelled) setFilteredLog([])
      })
      .finally(() => {
        if (!cancelled) setFilteredLogLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tab, project, hasActiveLogFilter, historyFilter, selectedAuthors, logFilters])

  useEffect(() => {
    if (!filterAnchor) return
    function close(event: Event) {
      if (!filterRef.current?.contains(event.target as Node)) setFilterAnchor(null)
    }
    function onKey(event: Event) {
      if ((event as globalThis.KeyboardEvent).key === 'Escape') setFilterAnchor(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [filterAnchor])

  const showFilterIcon = tab === 'changes' || tab === 'log' || tab === 'commands'
  const filterActive =
    (tab === 'changes' && selectedExtensions.length > 0) ||
    (tab === 'commands' && commandTimeFilter !== null) ||
    (tab === 'log' && (historyFilter !== null || selectedAuthors.length > 0))
  const filterTitle = tab === 'changes' ? '按扩展名筛选改动' : tab === 'log' ? '筛选历史提交' : '按时间筛选命令'

  return (
    <aside className="sidebar">
      <nav className="tabs">
        {TAB_ITEMS.map((item) => (
          <button key={item.id} type="button" className={tab === item.id ? 'tab active' : 'tab'} onClick={() => props.onTab(item.id)}>
            {item.label}
          </button>
        ))}
      </nav>

      <div className="sidebar-search">
        <div className="sidebar-search-box">
          <svg className="sidebar-search-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={SEARCH_PLACEHOLDERS[tab]}
            aria-label="搜索侧栏内容"
          />
          {showFilterIcon ? (
            <div className="sidebar-filter-root" ref={filterRef}>
              <button
                type="button"
                className={`sidebar-search-filter${filterActive ? ' active' : ''}`}
                onClick={(event) => {
                  if (filterAnchor) {
                    setFilterAnchor(null)
                    return
                  }
                  const rect = event.currentTarget.getBoundingClientRect()
                  setFilterAnchor({ top: rect.bottom + 6, left: rect.left })
                }}
                title={filterTitle}
                aria-label={filterTitle}
              >
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M2.5 3.5h11l-4.2 5v4l-2.6-1.3V8.5l-4.2-5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                </svg>
              </button>
              {filterAnchor ? (
                <SidebarFilterPopover
                  tab={tab}
                  anchorRect={filterAnchor}
                  changes={status?.changes ?? []}
                  logFilters={logFilters}
                  logFiltersLoading={logFiltersLoading}
                  selectedExtensions={selectedExtensions}
                  selectedAuthors={selectedAuthors}
                  commandTimeFilter={commandTimeFilter}
                  historyFilter={historyFilter}
                  onChangeExtensions={setSelectedExtensions}
                  onChangeAuthors={setSelectedAuthors}
                  onOpenAuthorSettings={() => {
                    setFilterAnchor(null)
                    setAuthorModalOpen(true)
                  }}
                  onSelectCommandTime={setCommandTimeFilter}
                  onSelectHistoryFilter={setHistoryFilter}
                  onClose={() => setFilterAnchor(null)}
                />
              ) : null}
            </div>
          ) : null}
          {searchQuery ? (
            <button type="button" className="sidebar-search-clear" onClick={() => setSearchQuery('')} title="清空搜索" aria-label="清空搜索">
              ×
            </button>
          ) : null}
        </div>
      </div>

      <div className="panel-scroll">
        {tab === 'changes' ? (
          <ChangesPanel
            status={status}
            selectedPath={selectedPath}
            selectedStaged={selectedStaged}
            searchQuery={searchQuery}
            selectedExtensions={selectedExtensions}
            busy={busy}
            onSelect={props.onSelect}
            onToggle={props.onToggle}
            onStageAll={props.onStageAll}
            onUndo={props.onUndo}
            onHide={props.onHide}
            onDeleteFile={props.onDeleteFile}
          />
        ) : null}
        {tab === 'branches' ? (
          <BranchPanel
            branches={branches}
            searchQuery={searchQuery}
            busy={busy}
            onSwitch={props.onSwitch}
            onCreate={props.onCreate}
            onDelete={props.onDelete}
          />
        ) : null}
        {tab === 'log' ? (
          <LogPanel
            entries={hasActiveLogFilter ? (filteredLog ?? []) : log}
            selectedHash={selectedCommitHash}
            currentOid={status?.oid ?? ''}
            isDetached={status !== null && status.branch === null}
            meta={meta}
            searchQuery={searchQuery}
            loading={hasActiveLogFilter && filteredLogLoading}
            busy={busy}
            onSelect={props.onSelectCommit}
            onSwitchToCommit={props.onSwitchToCommit}
          />
        ) : null}
        {tab === 'commands' ? <CommandLogPanel entries={commands} searchQuery={searchQuery} timeFilter={commandTimeFilter} /> : null}
      </div>

      {tab === 'changes' ? (
        <SidebarExtra
          stashes={stashes}
          busy={busy}
          status={status}
          onReset={props.onReset}
          onStashPush={props.onStashPush}
          onStashApply={props.onStashApply}
          onStashPop={props.onStashPop}
          onStashDrop={props.onStashDrop}
        />
      ) : null}

      {tab === 'changes' ? (
        <CommitBox
          message={message}
          busy={busy}
          signOff={signOff}
          gpg={gpg}
          force={force}
          onChange={props.onChangeMessage}
          onSignOff={props.onSignOff}
          onGpg={props.onGpg}
          onForce={props.onForce}
          onCommit={props.onCommit}
        />
      ) : null}

      <AuthorFilterModal
        open={authorModalOpen}
        authors={logFilters?.allAuthors ?? logFilters?.authors ?? []}
        duplicateGroups={logFilters?.duplicateGroups ?? []}
        authorAliases={logFilters?.authorAliases ?? {}}
        loading={logFiltersLoading}
        selected={selectedAuthors}
        onChange={setSelectedAuthors}
        onSaveAliases={handleSaveAuthorAliases}
        onClose={() => setAuthorModalOpen(false)}
      />
    </aside>
  )
}
