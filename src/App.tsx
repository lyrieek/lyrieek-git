import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import AppModals from './components/AppModals'
import BranchCompareModal from './components/branch/BranchCompareModal'
import BranchManagerModal from './components/branch/BranchManagerModal'
import { formatSpaceSummary } from './components/branch/BranchManagerParts'
import CommitDiffPane from './components/diff/CommitDiffPane'
import CommandPaletteModal from './components/command-palette/CommandPaletteModal'
import DiffPane from './components/diff/DiffPane'
import InProgressBanner from './components/InProgressBanner'
import ProjectPickerModal from './components/ProjectPickerModal'
import RepoStatsModal from './components/RepoStatsModal'
import SettingsModal from './components/SettingsModal'
import Sidebar from './components/Sidebar'
import StatusBar from './components/StatusBar'
import Toolbar from './components/Toolbar'
import type { CommitEntry, Project, ProjectMeta, Tab } from './types'
import { useAutoRefresh } from './use-auto-refresh'
import { useBranchSwitch } from './use-branch-switch'
import { useCommitSwitch } from './use-commit-switch'
import { useDiffSelection } from './use-diff-selection'
import { messageOf, useRepoData } from './use-repo-data'
import { useTheme } from './use-theme'
import { useWorkspaceActions, type RemoteNotice } from './use-workspace-actions'

function useOnlineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))

  useEffect(() => {
    const handleOnline = () => setOnline(true)
    const handleOffline = () => setOnline(false)
    globalThis.addEventListener('online', handleOnline)
    globalThis.addEventListener('offline', handleOffline)
    return () => {
      globalThis.removeEventListener('online', handleOnline)
      globalThis.removeEventListener('offline', handleOffline)
    }
  }, [])

  return online
}

function useProjectBootstrap(setError: (error: string | null) => void, onEmpty: () => void) {
  const [projects, setProjects] = useState<Project[]>([])
  const [project, setProject] = useState('')
  const [projectMeta, setProjectMeta] = useState<ProjectMeta | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .fetchProjects()
      .then((list) => {
        if (cancelled) return
        setProjects(list)
        const active = list.find((item) => item.selected) ?? list[0]
        if (active) setProject(active.name)
        else onEmpty()
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(messageOf(err))
      })
    return () => {
      cancelled = true
    }
  }, [setError, onEmpty])

  useEffect(() => {
    if (!project) {
      setProjectMeta(null)
      return
    }
    api
      .fetchProjectMeta(project)
      .then(setProjectMeta)
      .catch(() => setProjectMeta(null))
  }, [project])

  return { projects, setProjects, project, setProject, projectMeta }
}

interface BuildSidebarPropsInput {
  project: string
  tab: Tab
  onTab: (tab: Tab) => void
  repo: ReturnType<typeof useRepoData>
  projectMeta: ProjectMeta | null
  view: ReturnType<typeof useDiffSelection>
  actions: ReturnType<typeof useWorkspaceActions>
  commitSwitch: ReturnType<typeof useCommitSwitch>
  branchSwitch: ReturnType<typeof useBranchSwitch>
  branchUi: {
    onOpenCompare: (base?: string, head?: string) => void
    onOpenManager: () => void
    onCreateBranchFromCommit: (entry: CommitEntry) => void
    onCherryPick: (entry: CommitEntry) => void
  }
  onRefreshLog: () => void
}

function buildSidebarProps({
  project,
  tab,
  onTab,
  repo,
  projectMeta,
  view,
  actions,
  commitSwitch,
  branchSwitch,
  branchUi,
  onRefreshLog,
}: BuildSidebarPropsInput) {
  return {
    project,
    tab,
    onTab,
    busy: repo.busy,
    data: {
      status: repo.status,
      branches: repo.branches,
      log: repo.log,
      commands: repo.commands,
      stashes: repo.stashes,
      meta: projectMeta,
      inProgress: repo.repoExtras?.inProgress ?? null,
    },
    selection: {
      path: view.selected?.path ?? '',
      staged: view.selected?.staged ?? false,
      commitHash: view.selectedCommitHash,
    },
    commit: {
      message: actions.message,
      signOff: actions.signOff,
      gpg: actions.gpg,
      gpgChecking: actions.gpgChecking,
      commitDefaults: repo.repoExtras?.commitDefaults ?? null,
      identity: repo.repoExtras?.identity ?? null,
      commitOptions: actions.commitOptions,
      promotingKey: actions.promotingKey,
      onChangeMessage: actions.setMessage,
      onSignOff: actions.setSignOff,
      onGpg: actions.setGpg,
      onCommitOptions: actions.setCommitOptions,
      onPromoteCommitSetting: actions.promoteCommitSetting,
      onCommit: actions.submitCommit,
    },
    changesActions: {
      onSelect: actions.openDiff,
      onToggle: actions.toggleStage,
      onStageAll: actions.stageAll,
      onUndo: actions.undoStage,
      onHide: actions.hidePath,
      onDiscardFiles: actions.setDiscardTargets,
      onDeleteFile: actions.setDeleteTarget,
    },
    branchActions: {
      onSwitch: branchSwitch.requestSwitchBranch,
      onCreate: branchSwitch.requestCreateBranch,
      onRename: actions.renameBranch,
      onDelete: actions.deleteBranch,
      onMerge: actions.mergeBranch,
      onRebase: actions.rebaseBranch,
      onSetUpstream: actions.setBranchUpstream,
      onUnsetUpstream: actions.unsetBranchUpstream,
      onDeleteRemote: actions.deleteRemoteBranch,
      onSyncRemote: actions.syncRemoteBranch,
      onPullRemoteLocal: actions.pullRemoteBranchLocal,
      onFetchPrune: actions.fetchPrune,
      onCompare: branchUi.onOpenCompare,
      onOpenManager: branchUi.onOpenManager,
    },
    logActions: {
      onSelectCommit: (entry: CommitEntry) => view.setSelectedCommitHash(entry.hash),
      onSwitchToCommit: commitSwitch.requestSwitchToCommit,
      onCreateBranchFromCommit: branchUi.onCreateBranchFromCommit,
      onCherryPick: branchUi.onCherryPick,
      onRefreshLog,
    },
    extraActions: {
      onReset: actions.resetTo,
      onStashPush: actions.stashPush,
      onStashApply: actions.stashApply,
      onStashPop: actions.stashPop,
      onStashDrop: actions.stashDrop,
    },
    onRerunCommand: actions.rerunCommand,
  }
}

const REMOTE_ACTION_LABELS: Record<RemoteNotice['action'], string> = {
  fetch: '抓取',
  pull: '拉取',
  push: '推送',
}

function formatDuration(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(2)}s`
}

function isGitVersionBelow(version: string | null | undefined, minMajor: number, minMinor: number): boolean {
  if (!version) return false
  const match = /^(?<major>\d+)\.(?<minor>\d+)/u.exec(version)
  if (!match?.groups) return false
  const major = Number(match.groups.major)
  const minor = Number(match.groups.minor)
  return major < minMajor || (major === minMajor && minor < minMinor)
}

function GitVersionBanner({ version }: { version: string | null | undefined }) {
  if (!isGitVersionBelow(version, 2, 17)) return null
  return (
    <div className="git-version-banner" role="alert">
      当前 Git 版本为 <code>{version}</code>（低于 2.17），部分功能可能受限或行为异常，建议升级 Git。
    </div>
  )
}

function RemoteToast({ notice, onClear }: { notice: RemoteNotice | null; onClear: () => void }) {
  if (!notice) return null
  return (
    <div className={`remote-toast ${notice.kind === 'error' ? 'is-error' : 'is-success'}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
      <div className="remote-toast-head">
        <strong>
          {REMOTE_ACTION_LABELS[notice.action]}
          {notice.kind === 'error' ? '失败' : '完成'}
        </strong>
        <span className="remote-toast-duration">{formatDuration(notice.durationMs)}</span>
        <button type="button" className="remote-toast-close" onClick={onClear} aria-label="关闭通知">
          ×
        </button>
      </div>
      <div className="remote-toast-body">{notice.summary}</div>
    </div>
  )
}

function useBranchUiState() {
  const [branchManagerOpen, setBranchManagerOpen] = useState(false)
  const [busyToast, setBusyToast] = useState<string | null>(null)
  const [compareState, setCompareState] = useState<{ open: boolean; base?: string; head?: string }>({ open: false })
  const [branchFromCommit, setBranchFromCommit] = useState<CommitEntry | null>(null)
  const [cherryPickTarget, setCherryPickTarget] = useState<CommitEntry | null>(null)

  useEffect(() => {
    if (!busyToast) return
    const timer = globalThis.setTimeout(() => setBusyToast(null), 5000)
    return () => globalThis.clearTimeout(timer)
  }, [busyToast])

  return {
    branchManagerOpen,
    setBranchManagerOpen,
    busyToast,
    setBusyToast,
    compareState,
    setCompareState,
    branchFromCommit,
    setBranchFromCommit,
    cherryPickTarget,
    setCherryPickTarget,
  }
}

function WorkspaceToasts({
  remoteNotice,
  onClearRemoteNotice,
  busyToast,
  onClearBusyToast,
  branchDeleteNotice,
  onClearBranchDeleteNotice,
  error,
  onClearError,
}: {
  remoteNotice: RemoteNotice | null
  onClearRemoteNotice: () => void
  busyToast: string | null
  onClearBusyToast: () => void
  branchDeleteNotice: ReturnType<typeof useWorkspaceActions>['branchDeleteNotice']
  onClearBranchDeleteNotice: () => void
  error: string | null
  onClearError: () => void
}) {
  return (
    <>
      <RemoteToast notice={remoteNotice} onClear={onClearRemoteNotice} />

      {busyToast ? (
        <div className="remote-toast is-error" role="alert">
          <div className="remote-toast-head">
            <strong>请求过于频繁 (429)</strong>
            <button type="button" className="remote-toast-close" onClick={onClearBusyToast} aria-label="关闭通知">
              ×
            </button>
          </div>
          <div className="remote-toast-body">{busyToast}</div>
        </div>
      ) : null}

      {branchDeleteNotice ? (
        <div className="remote-toast is-success" role="status">
          <div className="remote-toast-head">
            <strong>已删除分支 {branchDeleteNotice.name}</strong>
            <button type="button" className="remote-toast-close" onClick={onClearBranchDeleteNotice} aria-label="关闭通知">
              ×
            </button>
          </div>
          <div className="remote-toast-body">{formatSpaceSummary(branchDeleteNotice)}</div>
        </div>
      ) : null}

      {error ? (
        <div className="error" onClick={onClearError} role="alert">
          {error}
        </div>
      ) : null}
    </>
  )
}

function WorkspaceModals({
  projects,
  setProjects,
  project,
  projectMeta,
  chooseProject,
  pickerOpen,
  setPickerOpen,
  settingsOpen,
  setSettingsOpen,
  statsOpen,
  setStatsOpen,
  branchUi,
  repo,
  view,
  actions,
  commitSwitch,
  branchSwitch,
  onRefreshAll,
}: {
  projects: Project[]
  setProjects: (next: Project[]) => void
  project: string
  projectMeta: ProjectMeta | null
  chooseProject: (name: string) => void
  pickerOpen: boolean
  setPickerOpen: (open: boolean) => void
  settingsOpen: boolean
  setSettingsOpen: (open: boolean) => void
  statsOpen: boolean
  setStatsOpen: (open: boolean) => void
  branchUi: ReturnType<typeof useBranchUiState>
  repo: ReturnType<typeof useRepoData>
  view: ReturnType<typeof useDiffSelection>
  actions: ReturnType<typeof useWorkspaceActions>
  commitSwitch: ReturnType<typeof useCommitSwitch>
  branchSwitch: ReturnType<typeof useBranchSwitch>
  onRefreshAll: (silent?: boolean) => void
}) {
  return (
    <>
      <ProjectPickerModal
        open={pickerOpen}
        projects={projects}
        activeProject={project}
        onClose={() => setPickerOpen(false)}
        onSelectProject={chooseProject}
        onProjectsChanged={(nextProjects, nextActive) => {
          setProjects(nextProjects)
          if (nextActive) chooseProject(nextActive)
        }}
      />

      <SettingsModal open={settingsOpen} project={project} platform={projectMeta?.platform} onClose={() => setSettingsOpen(false)} />

      <RepoStatsModal open={statsOpen} project={project} repoSize={repo.repoSize} onClose={() => setStatsOpen(false)} />

      <BranchCompareModal
        open={branchUi.compareState.open}
        project={project}
        branches={repo.branches}
        initialBase={branchUi.compareState.base}
        initialHead={branchUi.compareState.head}
        onClose={() => branchUi.setCompareState({ open: false })}
        onSelectCommit={(hash) => view.setSelectedCommitHash(hash)}
      />

      <BranchManagerModal
        open={branchUi.branchManagerOpen}
        project={project}
        busy={repo.busy}
        onClose={() => branchUi.setBranchManagerOpen(false)}
        onSwitchBranch={branchSwitch.requestSwitchBranch}
        onCreateBranch={branchSwitch.requestCreateBranch}
        onOpenCompare={(base, head) => branchUi.setCompareState({ open: true, base, head })}
        onSelectCommit={(hash) => view.setSelectedCommitHash(hash)}
        onMutated={() => onRefreshAll(true)}
        onNotifyBusy={(msg) => branchUi.setBusyToast(msg)}
      />

      <AppModals
        project={project}
        inProgress={repo.repoExtras?.inProgress ?? null}
        busy={repo.busy}
        stashPromptEntry={commitSwitch.stashPromptEntry}
        status={repo.status}
        hiddenCount={repo.hidden.length}
        onCloseStashPrompt={() => commitSwitch.setStashPromptEntry(null)}
        onConfirmSwitch={commitSwitch.confirmSwitchToCommit}
        branchPrompt={branchSwitch.branchPrompt}
        onCloseBranchPrompt={() => branchSwitch.setBranchPrompt(null)}
        onConfirmBranchSwitch={branchSwitch.confirmBranchSwitch}
        branchFromCommit={branchUi.branchFromCommit}
        onCloseBranchFromCommit={() => branchUi.setBranchFromCommit(null)}
        onConfirmBranchFromCommit={(name, from) => {
          branchUi.setBranchFromCommit(null)
          branchSwitch.requestCreateBranch(name, from)
        }}
        cherryPickTarget={branchUi.cherryPickTarget}
        onCloseCherryPick={() => branchUi.setCherryPickTarget(null)}
        onConfirmCherryPick={(options) => {
          branchUi.setCherryPickTarget(null)
          actions.cherryPickCommit(options)
        }}
        deleteTarget={actions.deleteTarget}
        onCloseDeleteTarget={() => actions.setDeleteTarget(null)}
        onConfirmDeleteFile={actions.confirmDeleteFile}
        discardTargets={actions.discardTargets}
        onCloseDiscardTargets={() => actions.setDiscardTargets(null)}
        onConfirmDiscardFiles={actions.confirmDiscardFiles}
        switchError={commitSwitch.switchError}
        onCloseSwitchError={() => commitSwitch.setSwitchError(null)}
      />
    </>
  )
}

function WorkspaceContent({
  sidebarProps,
  project,
  projectMeta,
  repo,
  view,
}: {
  sidebarProps: ReturnType<typeof buildSidebarProps>
  project: string
  projectMeta: ProjectMeta | null
  repo: ReturnType<typeof useRepoData>
  view: ReturnType<typeof useDiffSelection>
}) {
  return (
    <div className="workspace">
      <Sidebar {...sidebarProps} />
      <main className="main">
        {view.selectedCommitHash ? (
          <CommitDiffPane
            project={project}
            meta={projectMeta}
            commitHash={view.selectedCommitHash}
            onActiveFileStatsChange={view.setCommitStatusBar}
          />
        ) : (
          <DiffPane
            project={project}
            meta={projectMeta}
            refForWeb={repo.status?.branch ?? repo.status?.oid ?? 'HEAD'}
            file={view.selected?.path ?? ''}
            diff={view.diff}
            raw={view.raw}
            loading={view.diffLoading}
            onSelectLine={view.setSelectedLine}
          />
        )}
      </main>
    </div>
  )
}

function buildStatusBarProps({
  project,
  repo,
  view,
  actions,
  onRefreshAll,
  onOpenStats,
}: {
  project: string
  repo: ReturnType<typeof useRepoData>
  view: ReturnType<typeof useDiffSelection>
  actions: ReturnType<typeof useWorkspaceActions>
  onRefreshAll: (silent?: boolean) => void
  onOpenStats: () => void
}) {
  return {
    project,
    status: repo.status,
    remotes: repo.remotes,
    busy: repo.busy,
    stashCount: repo.stashes.length,
    repoSize: repo.repoSize,
    repoExtras: repo.repoExtras,
    showDiffStats: Boolean(view.rightStatus),
    diffStats: view.rightStatus?.diffStats ?? null,
    diffDelta: view.rightStatus?.diffDelta ?? null,
    selectedLine: view.rightStatus?.selectedLine ?? null,
    fileLastCommit: view.rightStatus?.fileLastCommit ?? null,
    onFetch: () => actions.remote('fetch'),
    onPull: () => actions.remote('pull'),
    onPush: () => actions.remote('push'),
    force: actions.force,
    onForce: actions.setForce,
    onRemoteAdded: () => onRefreshAll(false),
    onOpenStats,
  }
}

function App() {
  const [tab, setTab] = useState<Tab>('changes')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const branchUi = useBranchUiState()
  const [error, setError] = useState<string | null>(null)
  const { theme, toggleTheme } = useTheme()
  const online = useOnlineStatus()

  useEffect(() => {
    function onGlobalKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'p') {
        event.preventDefault()
        setPaletteOpen((prev) => !prev)
      }
    }
    globalThis.addEventListener('keydown', onGlobalKeyDown)
    return () => globalThis.removeEventListener('keydown', onGlobalKeyDown)
  }, [])

  const openPicker = useCallback(() => setPickerOpen(true), [])
  const { projects, setProjects, project, setProject, projectMeta } = useProjectBootstrap(setError, openPicker)
  const repo = useRepoData(project, setError)
  const view = useDiffSelection(project, repo.status)
  const commitSwitch = useCommitSwitch({
    project,
    status: repo.status,
    hiddenCount: repo.hidden.length,
    setBusy: repo.setBusy,
    setError,
    refresh: repo.refresh,
  })
  const branchSwitch = useBranchSwitch({
    project,
    status: repo.status,
    hiddenCount: repo.hidden.length,
    setBusy: repo.setBusy,
    setError,
    refresh: repo.refresh,
  })
  const actions = useWorkspaceActions({
    project,
    repoExtras: repo.repoExtras,
    selected: view.selected,
    setSelected: view.setSelected,
    setSelectedCommitHash: view.setSelectedCommitHash,
    setDiff: view.setDiff,
    setDiffStats: view.setDiffStats,
    setRaw: view.setRaw,
    setDiffLoading: view.setDiffLoading,
    setBusy: repo.setBusy,
    setError,
    refresh: repo.refresh,
  })

  const { reloadDiff } = actions
  const { refresh } = repo
  const { selected, selectedCommitHash } = view

  const refreshAll = useCallback(
    async (silent = false) => {
      if (!project) return
      const nextStatus = await refresh(project, { silent })
      if (!nextStatus || !selected || selectedCommitHash) return
      const nextChange = nextStatus.changes.find((change) => change.path === selected.path && change.staged === selected.staged)
      if (nextChange) await reloadDiff(nextChange, { silent })
    },
    [project, refresh, reloadDiff, selected, selectedCommitHash],
  )

  useAutoRefresh({
    enabled:
      Boolean(project) &&
      !repo.busy &&
      !repo.refreshing &&
      !pickerOpen &&
      !settingsOpen &&
      !statsOpen &&
      !paletteOpen &&
      !branchUi.compareState.open &&
      !branchUi.branchManagerOpen,
    onRefresh: () => refreshAll(true),
  })

  function chooseProject(name: string) {
    setProject(name)
    view.setSelectedCommitHash('')
    view.setSelected(null)
    api.selectProject(name).catch((err: unknown) => setError(messageOf(err)))
  }

  const sidebarProps = buildSidebarProps({
    project,
    tab,
    onTab: setTab,
    repo,
    projectMeta,
    view,
    actions,
    commitSwitch,
    branchSwitch,
    branchUi: {
      onOpenCompare: (base, head) => branchUi.setCompareState({ open: true, base, head }),
      onOpenManager: () => branchUi.setBranchManagerOpen(true),
      onCreateBranchFromCommit: (entry) => branchUi.setBranchFromCommit(entry),
      onCherryPick: (entry) => branchUi.setCherryPickTarget(entry),
    },
    onRefreshLog: () => {
      refreshAll(true)
    },
  })

  return (
    <div className="app">
      <Toolbar
        projects={projects}
        project={project}
        status={repo.status}
        branches={repo.branches}
        hidden={repo.hidden}
        busy={repo.busy}
        refreshing={repo.refreshing}
        onProject={chooseProject}
        onOpenProjectPicker={() => setPickerOpen(true)}
        onSwitchBranch={branchSwitch.requestSwitchBranch}
        onCreateBranch={branchSwitch.requestCreateBranch}
        onOpenBranchManager={() => branchUi.setBranchManagerOpen(true)}
        onRefresh={() => refreshAll(false)}
        onFetch={() => actions.remote('fetch')}
        onPull={() => actions.remote('pull')}
        onPush={() => actions.remote('push')}
        onUnhide={actions.unhidePath}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      {online ? null : (
        <div className="offline-banner" role="status">
          网络连接已断开，当前处于离线状态（远程抓取/拉取/推送暂不可用）
        </div>
      )}

      <GitVersionBanner version={repo.repoExtras?.gitVersion} />

      <InProgressBanner
        inProgress={repo.repoExtras?.inProgress ?? null}
        unmergedCount={repo.status?.changes.filter((change) => change.kind === 'unmerged').length ?? 0}
        busy={repo.busy}
        onMergeAbort={() => actions.mergeBranch('', { abort: true })}
        onRebaseContinue={() => actions.rebaseBranch('', { continue: true })}
        onRebaseSkip={() => actions.rebaseBranch('', { skip: true })}
        onRebaseAbort={() => actions.rebaseBranch('', { abort: true })}
        onCherryPickContinue={() => actions.cherryPickCommit({ continue: true })}
        onCherryPickSkip={() => actions.cherryPickCommit({ skip: true })}
        onCherryPickAbort={() => actions.cherryPickCommit({ abort: true })}
      />

      <WorkspaceToasts
        remoteNotice={actions.remoteNotice}
        onClearRemoteNotice={actions.clearRemoteNotice}
        busyToast={branchUi.busyToast}
        onClearBusyToast={() => branchUi.setBusyToast(null)}
        branchDeleteNotice={actions.branchDeleteNotice}
        onClearBranchDeleteNotice={actions.clearBranchDeleteNotice}
        error={error}
        onClearError={() => setError(null)}
      />

      <WorkspaceContent sidebarProps={sidebarProps} project={project} projectMeta={projectMeta} repo={repo} view={view} />

      <StatusBar {...buildStatusBarProps({ project, repo, view, actions, onRefreshAll: refreshAll, onOpenStats: () => setStatsOpen(true) })} />

      <WorkspaceModals
        projects={projects}
        setProjects={setProjects}
        project={project}
        projectMeta={projectMeta}
        chooseProject={chooseProject}
        pickerOpen={pickerOpen}
        setPickerOpen={setPickerOpen}
        settingsOpen={settingsOpen}
        setSettingsOpen={setSettingsOpen}
        statsOpen={statsOpen}
        setStatsOpen={setStatsOpen}
        branchUi={branchUi}
        repo={repo}
        view={view}
        actions={actions}
        commitSwitch={commitSwitch}
        branchSwitch={branchSwitch}
        onRefreshAll={refreshAll}
      />

      <CommandPaletteModal
        open={paletteOpen}
        project={project}
        log={repo.log}
        branches={repo.branches}
        remotes={repo.remotes}
        stashes={repo.stashes}
        onClose={() => setPaletteOpen(false)}
        onRefresh={() => refreshAll(true)}
      />
    </div>
  )
}

export default App
