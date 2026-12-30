import { useEffect, useRef, useState, type ReactNode } from 'react'
import { buildExtensionFilter, type CommandTimeFilter } from '../sidebar-filters'
import type {
  BranchInfo,
  CommandLogEntry,
  CommitConfigKey,
  CommitEntry,
  CommitOptions,
  FileChange,
  ProjectMeta,
  RepoCommitDefaults,
  RepoIdentity,
  RepoInProgress,
  RepoStatus,
  StashEntry,
  Tab,
} from '../types'
import { useLogFilter } from '../use-log-filter'
import AuthorFilterModal from './AuthorFilterModal'
import BranchPanel, { type BranchPanelActions } from './branch/BranchPanel'
import ChangesPanel from './ChangesPanel'
import CommandLogPanel from './CommandLogPanel'
import CommitBox from './commit/CommitBox'
import LogPanel from './LogPanel'
import ResetBox from './ResetBox'
import SidebarFilterPopover from './SidebarFilterPopover'
import StashPanel from './StashPanel'
import './Sidebar.css'

export interface SidebarProps {
  project: string
  tab: Tab
  onTab: (tab: Tab) => void
  busy: boolean
  data: {
    status: RepoStatus | null
    branches: BranchInfo | null
    log: CommitEntry[]
    commands: CommandLogEntry[]
    stashes: StashEntry[]
    meta: ProjectMeta | null
    inProgress: RepoInProgress
  }
  selection: {
    path: string
    staged?: boolean
    commitHash: string
  }
  commit: {
    message: string
    signOff: boolean
    gpg: boolean
    gpgChecking?: boolean
    commitDefaults: RepoCommitDefaults | null
    identity: RepoIdentity | null
    commitOptions: CommitOptions
    promotingKey: CommitConfigKey | null
    onChangeMessage: (value: string) => void
    onSignOff: (value: boolean) => void
    onGpg: (value: boolean) => void
    onCommitOptions: (next: CommitOptions) => void
    onPromoteCommitSetting: (key: CommitConfigKey) => void
    onCommit: () => void
  }
  changesActions: {
    onSelect: (change: FileChange) => void
    onToggle: (change: FileChange) => void
    onStageAll: (paths: string[]) => void
    onUndo: () => void
    onHide: (path: string) => void
    onDiscardFiles: (changes: FileChange[]) => void
    onDeleteFile: (change: FileChange) => void
  }
  branchActions: BranchPanelActions
  logActions: {
    onSelectCommit: (entry: CommitEntry) => void
    onSwitchToCommit: (entry: CommitEntry) => void
    onCreateBranchFromCommit: (entry: CommitEntry) => void
    onCherryPick: (entry: CommitEntry) => void
    onRefreshLog?: () => void
  }
  extraActions: {
    onReset: (mode: 'soft' | 'mixed' | 'hard', ref: string, force: boolean) => void
    onStashPush: (message: string) => void
    onStashApply: (ref: string) => void
    onStashPop: (ref: string) => void
    onStashDrop: (ref: string) => void
  }
  onRerunCommand?: (entry: CommandLogEntry) => Promise<unknown>
}

const SEARCH_PLACEHOLDERS: Record<Tab, string> = {
  changes: '搜索改动文件…',
  branches: '搜索分支…',
  log: '搜索提交 (Hash / 信息 / 作者)…',
  commands: '搜索命令记录…',
}

const FILTER_TITLES: Partial<Record<Tab, string>> = {
  changes: '按扩展名筛选改动',
  log: '筛选历史提交',
  commands: '按时间筛选命令',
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
  actions,
}: {
  stashes: StashEntry[]
  busy: boolean
  status: RepoStatus | null
  actions: SidebarProps['extraActions']
}) {
  return (
    <div className="sidebar-extra">
      <details className="fold">
        <summary>
          重置 <span className="fold-hint">Reset</span>
        </summary>
        <ResetBox busy={busy} status={status} onReset={actions.onReset} />
      </details>
      <details className="fold">
        <summary>
          Stash <span className="fold-count">{stashes.length}</span>
        </summary>
        <StashPanel
          stashes={stashes}
          busy={busy}
          onPush={actions.onStashPush}
          onApply={actions.onStashApply}
          onPop={actions.onStashPop}
          onDrop={actions.onStashDrop}
        />
      </details>
    </div>
  )
}

function SidebarSearchBar({
  tab,
  searchQuery,
  onSearchChange,
  filterActive,
  filterOpen,
  onToggleFilter,
  onCloseFilter,
  popover,
}: {
  tab: Tab
  searchQuery: string
  onSearchChange: (value: string) => void
  filterActive: boolean
  filterOpen: boolean
  onToggleFilter: (anchor: { top: number; left: number } | null) => void
  onCloseFilter: () => void
  popover: ReactNode
}) {
  const filterRef = useRef<HTMLDivElement>(null)
  const filterTitle = FILTER_TITLES[tab]

  useEffect(() => {
    if (!filterOpen) return
    function close(event: Event) {
      if (!filterRef.current?.contains(event.target as Node)) onCloseFilter()
    }
    function onKey(event: Event) {
      if ((event as globalThis.KeyboardEvent).key === 'Escape') onCloseFilter()
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [filterOpen, onCloseFilter])

  return (
    <div className="sidebar-search">
      <div className="sidebar-search-box">
        <svg className="sidebar-search-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <input
          type="text"
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={SEARCH_PLACEHOLDERS[tab]}
          aria-label="搜索侧栏内容"
        />
        {filterTitle ? (
          <div className="sidebar-filter-root" ref={filterRef}>
            <button
              type="button"
              className={`sidebar-search-filter${filterActive ? ' active' : ''}`}
              onClick={(event) => {
                if (filterOpen) {
                  onToggleFilter(null)
                  return
                }
                const rect = event.currentTarget.getBoundingClientRect()
                onToggleFilter({ top: rect.bottom + 6, left: rect.left })
              }}
              title={filterTitle}
              aria-label={filterTitle}
            >
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2.5 3.5h11l-4.2 5v4l-2.6-1.3V8.5l-4.2-5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              </svg>
            </button>
            {popover}
          </div>
        ) : null}
        {searchQuery ? (
          <button type="button" className="sidebar-search-clear" onClick={() => onSearchChange('')} title="清空搜索" aria-label="清空搜索">
            ×
          </button>
        ) : null}
      </div>
    </div>
  )
}

export default function Sidebar({
  project,
  tab,
  onTab,
  busy,
  data,
  selection,
  commit,
  changesActions,
  branchActions,
  logActions,
  extraActions,
  onRerunCommand,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [filterAnchor, setFilterAnchor] = useState<{ top: number; left: number } | null>(null)
  const [selectedExtensions, setSelectedExtensions] = useState<string[]>([])
  const [commandTimeFilter, setCommandTimeFilter] = useState<CommandTimeFilter | null>(null)
  const [authorModalOpen, setAuthorModalOpen] = useState(false)

  const logFilter = useLogFilter({
    project,
    active: tab === 'log',
    log: data.log,
    onRefreshLog: logActions.onRefreshLog,
  })

  useEffect(() => {
    setFilterAnchor(null)
    setAuthorModalOpen(false)
  }, [tab, project])

  useEffect(() => {
    if (!data.status) return
    const validKeys = new Set(buildExtensionFilter(data.status.changes).options.map((opt) => opt.key))
    setSelectedExtensions((prev) => {
      const next = prev.filter((key) => validKeys.has(key))
      return next.length === prev.length ? prev : next
    })
  }, [data.status])

  const filterActive =
    (tab === 'changes' && selectedExtensions.length > 0) ||
    (tab === 'commands' && commandTimeFilter !== null) ||
    (tab === 'log' && logFilter.hasActiveFilter)

  const popover = filterAnchor ? (
    <SidebarFilterPopover
      tab={tab}
      anchorRect={filterAnchor}
      changes={data.status?.changes ?? []}
      logFilters={logFilter.logFilters}
      logFiltersLoading={logFilter.logFiltersLoading}
      selectedExtensions={selectedExtensions}
      selectedAuthors={logFilter.selectedAuthors}
      selectedGitmojis={logFilter.selectedGitmojis}
      commandTimeFilter={commandTimeFilter}
      historyFilter={logFilter.historyFilter}
      onChangeExtensions={setSelectedExtensions}
      onChangeAuthors={logFilter.setSelectedAuthors}
      onChangeGitmojis={logFilter.setSelectedGitmojis}
      onOpenAuthorSettings={() => {
        setFilterAnchor(null)
        setAuthorModalOpen(true)
      }}
      onSelectCommandTime={setCommandTimeFilter}
      onSelectHistoryFilter={logFilter.setHistoryFilter}
      onClose={() => setFilterAnchor(null)}
    />
  ) : null

  return (
    <aside className="sidebar">
      <nav className="tabs">
        {TAB_ITEMS.map((item) => (
          <button key={item.id} type="button" className={tab === item.id ? 'tab active' : 'tab'} onClick={() => onTab(item.id)}>
            {item.label}
          </button>
        ))}
      </nav>

      <SidebarSearchBar
        tab={tab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        filterActive={filterActive}
        filterOpen={filterAnchor !== null}
        onToggleFilter={setFilterAnchor}
        onCloseFilter={() => setFilterAnchor(null)}
        popover={popover}
      />

      <div className="panel-scroll">
        {tab === 'changes' ? (
          <ChangesPanel
            status={data.status}
            selectedPath={selection.path}
            selectedStaged={selection.staged}
            searchQuery={searchQuery}
            selectedExtensions={selectedExtensions}
            busy={busy}
            {...changesActions}
          />
        ) : null}
        {tab === 'branches' ? <BranchPanel branches={data.branches} searchQuery={searchQuery} busy={busy} {...branchActions} /> : null}
        {tab === 'log' ? (
          <LogPanel
            entries={logFilter.hasActiveFilter ? (logFilter.filteredLog ?? []) : data.log}
            selectedHash={selection.commitHash}
            currentOid={data.status?.oid ?? ''}
            isDetached={data.status !== null && data.status.branch === null}
            inProgress={data.inProgress}
            meta={data.meta}
            searchQuery={searchQuery}
            loading={logFilter.hasActiveFilter && logFilter.filteredLogLoading}
            busy={busy}
            onSelect={logActions.onSelectCommit}
            onSwitchToCommit={logActions.onSwitchToCommit}
            onCreateBranchFromCommit={logActions.onCreateBranchFromCommit}
            onCherryPick={logActions.onCherryPick}
          />
        ) : null}
        {tab === 'commands' ? (
          <CommandLogPanel entries={data.commands} searchQuery={searchQuery} timeFilter={commandTimeFilter} busy={busy} onRerun={onRerunCommand} />
        ) : null}
      </div>

      {tab === 'changes' ? <SidebarExtra stashes={data.stashes} busy={busy} status={data.status} actions={extraActions} /> : null}

      {tab === 'changes' ? (
        <CommitBox
          project={project}
          status={data.status}
          log={data.log}
          inProgress={data.inProgress}
          message={commit.message}
          busy={busy}
          signOff={commit.signOff}
          gpg={commit.gpg}
          gpgChecking={commit.gpgChecking}
          commitDefaults={commit.commitDefaults}
          identity={commit.identity}
          commitOptions={commit.commitOptions}
          promotingKey={commit.promotingKey}
          onChange={commit.onChangeMessage}
          onSignOff={commit.onSignOff}
          onGpg={commit.onGpg}
          onCommitOptions={commit.onCommitOptions}
          onPromoteCommitSetting={commit.onPromoteCommitSetting}
          onCommit={commit.onCommit}
        />
      ) : null}

      <AuthorFilterModal
        open={authorModalOpen}
        authors={logFilter.logFilters?.allAuthors ?? logFilter.logFilters?.authors ?? []}
        duplicateGroups={logFilter.logFilters?.duplicateGroups ?? []}
        authorAliases={logFilter.logFilters?.authorAliases ?? {}}
        loading={logFilter.logFiltersLoading}
        selected={logFilter.selectedAuthors}
        onChange={logFilter.setSelectedAuthors}
        onSaveAliases={logFilter.saveAuthorAliases}
        onClose={() => setAuthorModalOpen(false)}
      />
    </aside>
  )
}
