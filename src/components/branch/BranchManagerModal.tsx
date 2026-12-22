import type { BranchOverlapPair, BranchOverviewItem, BranchOverviewResult } from '../../types'
import {
  BranchBatchCleanupBar,
  BranchOverlapDetailPane,
  BranchOverviewCard,
  BranchRemoteManagerTab,
  BranchTimelineChart,
  formatDurationSpan,
  formatShortDateTime,
} from './BranchManagerParts'
import { formatBytes } from '../StatusBar'
import { useBranchManager, type BranchFilter, type ManagerTab } from './use-branch-manager'
import './branch-shared.css'
import './BranchManagerModal.css'

interface BranchManagerModalProps {
  open: boolean
  project: string
  busy: boolean
  onClose: () => void
  onSwitchBranch: (name: string) => void
  onCreateBranch: (name: string, from?: string) => void
  onOpenCompare: (base: string, head: string) => void
  onSelectCommit: (hash: string) => void
  onMutated: () => void
  onNotifyBusy: (message: string) => void
}

function BranchManagerHeader({
  overview,
  allBranches,
  baseBranch,
  loading,
  onBaseChange,
  onRefresh,
  onClose,
}: {
  overview: BranchOverviewResult | null
  allBranches: BranchOverviewItem[]
  baseBranch: string
  loading: boolean
  onBaseChange: (nextBase: string) => void
  onRefresh: () => void
  onClose: () => void
}) {
  return (
    <div className="modal-head bm-modal-head">
      <div className="bm-head-left">
        <span className="modal-title">分支管理全景</span>
        {overview ? (
          <div className="bm-head-pills">
            <span className="bm-pill">本地 {overview.branches.length}</span>
            <span className="bm-pill">远程 {overview.remotes.length}</span>
            <span className="bm-pill">重合 {overview.overlaps.length}</span>
            <span className="bm-pill">.git {formatBytes(overview.gitBytes)}</span>
          </div>
        ) : null}
      </div>
      <div className="bm-head-right">
        {allBranches.length > 1 ? (
          <label className="bm-base-picker">
            <span>基准</span>
            <select value={baseBranch || overview?.defaultBranch || ''} onChange={(e) => onBaseChange(e.target.value)} disabled={loading}>
              {allBranches.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="button" className="mini" onClick={onRefresh} disabled={loading}>
          刷新
        </button>
        <button type="button" className="mini bm-icon-btn" onClick={onClose} aria-label="关闭">
          ×
        </button>
      </div>
    </div>
  )
}

function BranchManagerToolbar({
  tab,
  setTab,
  visibleOverlapsCount,
  remoteCount,
  query,
  setQuery,
  allAuthors,
  authorFilter,
  setAuthorFilter,
  filter,
  setFilter,
  includeDefaultOverlap,
  setIncludeDefaultOverlap,
}: {
  tab: ManagerTab
  setTab: (tab: ManagerTab) => void
  visibleOverlapsCount: number
  remoteCount: number
  query: string
  setQuery: (q: string) => void
  allAuthors: string[]
  authorFilter: string
  setAuthorFilter: (author: string) => void
  filter: BranchFilter
  setFilter: (filter: BranchFilter) => void
  includeDefaultOverlap: boolean
  setIncludeDefaultOverlap: (include: boolean) => void
}) {
  return (
    <div className="bm-toolbar">
      <div className="bm-tabs">
        <button type="button" className={`bm-tab${tab === 'overview' ? ' active' : ''}`} onClick={() => setTab('overview')}>
          分支总览与时间线
        </button>
        <button type="button" className={`bm-tab${tab === 'overlap' ? ' active' : ''}`} onClick={() => setTab('overlap')}>
          重合分析 ({visibleOverlapsCount})
        </button>
        <button type="button" className={`bm-tab${tab === 'remote' ? ' active' : ''}`} onClick={() => setTab('remote')}>
          远程同步 ({remoteCount})
        </button>
      </div>
      <input
        className="bm-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜索分支、备注、提交人或提交信息…"
        aria-label="搜索分支"
      />
      {tab === 'overview' ? (
        <>
          {allAuthors.length > 0 ? (
            <select className="bm-author-select" value={authorFilter} onChange={(e) => setAuthorFilter(e.target.value)} aria-label="按提交人筛选">
              <option value="">所有提交人</option>
              {allAuthors.map((author) => (
                <option key={author} value={author}>
                  {author}
                </option>
              ))}
            </select>
          ) : null}
          <div className="bm-filters">
            {(['all', 'merged', 'unmerged', 'gone'] as const).map((key) => (
              <button key={key} type="button" className={`mini${filter === key ? ' is-active' : ''}`} onClick={() => setFilter(key)}>
                {key === 'all' ? '全部' : key === 'merged' ? '已合并' : key === 'unmerged' ? '未合并' : '远程失效'}
              </button>
            ))}
          </div>
        </>
      ) : tab === 'overlap' ? (
        <label className="branch-tray-check">
          <input type="checkbox" checked={includeDefaultOverlap} onChange={(e) => setIncludeDefaultOverlap(e.target.checked)} />
          包含基准重合
        </label>
      ) : null}
    </div>
  )
}

function BranchOverlapSection({
  visibleOverlaps,
  activePair,
  overlapDetail,
  overlapLoading,
  overlapError,
  mergeCheck,
  mergeChecking,
  onInspectPair,
  onRunMergeCheck,
  onInspectCommit,
}: {
  visibleOverlaps: BranchOverlapPair[]
  activePair: BranchOverlapPair | null
  overlapDetail: ReturnType<typeof useBranchManager>['overlapDetail']
  overlapLoading: boolean
  overlapError: string | null
  mergeCheck: ReturnType<typeof useBranchManager>['mergeCheck']
  mergeChecking: boolean
  onInspectPair: (pair: BranchOverlapPair) => void
  onRunMergeCheck: (branchA: string, branchB: string) => void
  onInspectCommit: (hash: string) => void
}) {
  return (
    <div className="bm-overlap-layout">
      <aside className="bm-overlap-sidebar">
        {visibleOverlaps.length === 0 ? (
          <p className="empty">暂无符合条件的分支重合区间</p>
        ) : (
          visibleOverlaps.map((pair) => {
            const key = `${pair.branchA}__${pair.branchB}`
            const isActive = activePair?.branchA === pair.branchA && activePair?.branchB === pair.branchB
            return (
              <button key={key} type="button" className={`bm-overlap-item${isActive ? ' active' : ''}`} onClick={() => onInspectPair(pair)}>
                <div className="bm-overlap-item-names">
                  <span className="path">{pair.branchA}</span>
                  <span className="bm-overlap-cap">∩</span>
                  <span className="path">{pair.branchB}</span>
                </div>
                <div className="bm-overlap-item-meta">
                  <span>
                    {formatShortDateTime(pair.overlapStart)} → {formatShortDateTime(pair.overlapEnd)}
                  </span>
                  <span className="bm-overlap-dur">{formatDurationSpan(pair.durationMs)}</span>
                </div>
              </button>
            )
          })
        )}
      </aside>
      <BranchOverlapDetailPane
        pair={activePair}
        detail={overlapDetail}
        loading={overlapLoading}
        error={overlapError}
        mergeCheck={mergeCheck}
        mergeChecking={mergeChecking}
        onRunMergeCheck={onRunMergeCheck}
        onInspectCommit={onInspectCommit}
      />
    </div>
  )
}

export default function BranchManagerModal({
  open,
  project,
  busy,
  onClose,
  onSwitchBranch,
  onCreateBranch,
  onOpenCompare,
  onSelectCommit,
  onMutated,
  onNotifyBusy,
}: BranchManagerModalProps) {
  const mgr = useBranchManager({ open, project, onClose, onMutated, onNotifyBusy })

  if (!open) return null

  const { overview } = mgr
  const isBusy = busy || mgr.batchBusy

  function handleInspectCommit(hash: string) {
    onSelectCommit(hash)
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel bm-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="分支管理面板">
        <BranchManagerHeader
          overview={overview}
          allBranches={mgr.allBranches}
          baseBranch={mgr.baseBranch}
          loading={mgr.loading}
          onBaseChange={(nextBase) => {
            mgr.setBaseBranch(nextBase)
            mgr.loadOverview(nextBase)
          }}
          onRefresh={() => mgr.loadOverview(mgr.baseBranch)}
          onClose={onClose}
        />

        <BranchManagerToolbar
          tab={mgr.tab}
          setTab={mgr.setTab}
          visibleOverlapsCount={mgr.visibleOverlaps.length}
          remoteCount={overview?.remotes.length ?? 0}
          query={mgr.query}
          setQuery={mgr.setQuery}
          allAuthors={mgr.allAuthors}
          authorFilter={mgr.authorFilter}
          setAuthorFilter={mgr.setAuthorFilter}
          filter={mgr.filter}
          setFilter={mgr.setFilter}
          includeDefaultOverlap={mgr.includeDefaultOverlap}
          setIncludeDefaultOverlap={mgr.setIncludeDefaultOverlap}
        />

        <div className="bm-body">
          {mgr.loading ? <p className="empty">正在分析分支生命周期与重合区间…</p> : null}
          {mgr.error ? <p className="branch-compare-error">{mgr.error}</p> : null}

          {!mgr.loading && !mgr.error && overview && mgr.tab === 'overview' ? (
            <div className="bm-overview-stack">
              <BranchBatchCleanupBar
                selectedNames={mgr.checkedNames}
                mergedCount={mgr.mergedNonCurrent.length}
                goneCount={mgr.goneNonCurrent.length}
                busy={isBusy}
                batchResult={mgr.batchResult}
                singleDeleteNotice={mgr.singleDeleteNotice}
                onSelectMerged={() => mgr.setCheckedNames(mgr.mergedNonCurrent)}
                onSelectGone={() => mgr.setCheckedNames(mgr.goneNonCurrent)}
                onClearSelection={() => mgr.setCheckedNames([])}
                onExecuteBatchDelete={mgr.handleBatchDelete}
                onDismissResult={() => {
                  mgr.setBatchResult(null)
                  mgr.setSingleDeleteNotice(null)
                }}
              />
              <BranchTimelineChart
                branches={mgr.filteredBranches}
                timelineMin={overview.timelineMin}
                timelineMax={overview.timelineMax}
                timeWindow={mgr.timeWindow}
                onTimeWindowChange={mgr.setTimeWindow}
                selectedBranches={mgr.timelineSelected}
                onToggleBranch={mgr.handleToggleTimelineBranch}
                onInspectOverlapPair={(branchA, branchB, startTs, endTs) => {
                  mgr.setIncludeDefaultOverlap(true)
                  mgr.setTab('overlap')
                  mgr.inspectPair({
                    branchA,
                    branchB,
                    overlapStart: new Date(startTs).toISOString(),
                    overlapEnd: new Date(endTs).toISOString(),
                    durationMs: Math.max(0, endTs - startTs),
                    isDefaultPair: branchA === overview.defaultBranch || branchB === overview.defaultBranch,
                  })
                }}
              />
              {mgr.filteredBranches.length === 0 ? (
                <p className="empty">没有符合筛选条件的分支</p>
              ) : (
                <div className="bm-card-grid">
                  {mgr.filteredBranches.map((item) => (
                    <BranchOverviewCard
                      key={item.name}
                      item={item}
                      defaultBranch={overview.defaultBranch}
                      busy={isBusy}
                      highlighted={mgr.timelineSelected.includes(item.name)}
                      checked={mgr.checkedNames.includes(item.name)}
                      onToggleCheck={(name) =>
                        mgr.setCheckedNames((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]))
                      }
                      onSwitch={(name) => {
                        onSwitchBranch(name)
                        onClose()
                      }}
                      onCompare={(base, head) => {
                        onClose()
                        onOpenCompare(base, head)
                      }}
                      onDelete={mgr.handleSingleDelete}
                      onSaveDescription={mgr.handleSaveDescription}
                      onInspectCommit={handleInspectCommit}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {!mgr.loading && !mgr.error && overview && mgr.tab === 'overlap' ? (
            <BranchOverlapSection
              visibleOverlaps={mgr.visibleOverlaps}
              activePair={mgr.activePair}
              overlapDetail={mgr.overlapDetail}
              overlapLoading={mgr.overlapLoading}
              overlapError={mgr.overlapError}
              mergeCheck={mgr.mergeCheck}
              mergeChecking={mgr.mergeChecking}
              onInspectPair={mgr.inspectPair}
              onRunMergeCheck={mgr.handleRunMergeCheck}
              onInspectCommit={handleInspectCommit}
            />
          ) : null}

          {!mgr.loading && !mgr.error && overview && mgr.tab === 'remote' ? (
            <BranchRemoteManagerTab
              remoteDetails={overview.remoteDetails}
              localBranches={overview.branches.map((b) => b.name)}
              current={overview.current}
              keyword={mgr.keyword}
              busy={isBusy}
              checkingUpdates={mgr.checkingUpdates}
              lastCheckedAt={mgr.lastCheckedAt}
              updateStatusMap={mgr.updateStatusMap}
              onCheckTopUpdates={mgr.handleCheckTopUpdates}
              onSyncRemote={mgr.handleSyncRemoteBranch}
              onPullRemoteLocal={mgr.handlePullRemoteToLocal}
              onSwitch={(name) => {
                onSwitchBranch(name)
                onClose()
              }}
              onCreate={(name, from) => {
                onCreateBranch(name, from)
                onClose()
              }}
              onFetchPrune={mgr.handleFetchPruneAll}
            />
          ) : null}
        </div>
      </div>
    </div>
  )
}
