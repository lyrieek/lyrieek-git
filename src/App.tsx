import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import AppModals from './components/AppModals'
import CommitDiffPane from './components/CommitDiffPane'
import DiffPane from './components/DiffPane'
import ProjectPickerModal from './components/ProjectPickerModal'
import RepoStatsModal from './components/RepoStatsModal'
import SettingsModal from './components/SettingsModal'
import Sidebar from './components/Sidebar'
import StatusBar from './components/StatusBar'
import Toolbar from './components/Toolbar'
import type { CommitEntry, Project, ProjectMeta, Tab } from './types'
import { useAutoRefresh } from './use-auto-refresh'
import { useCommitSwitch } from './use-commit-switch'
import { useDiffSelection } from './use-diff-selection'
import { messageOf, useRepoData } from './use-repo-data'
import { useTheme } from './use-theme'
import { useWorkspaceActions, type RemoteNotice } from './use-workspace-actions'
import './App.css'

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

function buildSidebarProps(
  project: string,
  tab: Tab,
  onTab: (tab: Tab) => void,
  repo: ReturnType<typeof useRepoData>,
  projectMeta: ProjectMeta | null,
  view: ReturnType<typeof useDiffSelection>,
  actions: ReturnType<typeof useWorkspaceActions>,
  commitSwitch: ReturnType<typeof useCommitSwitch>,
  onRefreshLog: () => void,
) {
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
      onDeleteFile: actions.setDeleteTarget,
    },
    branchActions: {
      onSwitch: actions.switchBranch,
      onCreate: actions.createBranch,
      onDelete: actions.deleteBranch,
    },
    logActions: {
      onSelectCommit: (entry: CommitEntry) => view.setSelectedCommitHash(entry.hash),
      onSwitchToCommit: commitSwitch.requestSwitchToCommit,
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

function App() {
  const [tab, setTab] = useState<Tab>('changes')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { theme, toggleTheme } = useTheme()
  const online = useOnlineStatus()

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
    enabled: Boolean(project) && !repo.busy && !repo.refreshing && !pickerOpen && !settingsOpen && !statsOpen,
    onRefresh: () => refreshAll(true),
  })

  function chooseProject(name: string) {
    setProject(name)
    view.setSelectedCommitHash('')
    view.setSelected(null)
    api.selectProject(name).catch((err: unknown) => setError(messageOf(err)))
  }

  const sidebarProps = buildSidebarProps(project, tab, setTab, repo, projectMeta, view, actions, commitSwitch, () => {
    refreshAll(true)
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
        onSwitchBranch={actions.switchBranch}
        onRefresh={() => refreshAll(false)}
        onFetch={() => actions.remote('fetch')}
        onPull={() => actions.remote('pull')}
        onPush={() => actions.remote('push')}
        onUnhide={actions.unhidePath}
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

      <RemoteToast notice={actions.remoteNotice} onClear={actions.clearRemoteNotice} />

      {error ? (
        <div className="error" onClick={() => setError(null)} role="alert">
          {error}
        </div>
      ) : null}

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

      <StatusBar
        project={project}
        status={repo.status}
        remotes={repo.remotes}
        busy={repo.busy}
        stashCount={repo.stashes.length}
        repoSize={repo.repoSize}
        repoExtras={repo.repoExtras}
        showDiffStats={Boolean(view.rightStatus)}
        diffStats={view.rightStatus?.diffStats ?? null}
        diffDelta={view.rightStatus?.diffDelta ?? null}
        selectedLine={view.rightStatus?.selectedLine ?? null}
        fileLastCommit={view.rightStatus?.fileLastCommit ?? null}
        onFetch={() => actions.remote('fetch')}
        onPull={() => actions.remote('pull')}
        onPush={() => actions.remote('push')}
        force={actions.force}
        onForce={actions.setForce}
        onRemoteAdded={() => refreshAll(false)}
        onOpenStats={() => setStatsOpen(true)}
      />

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

      <AppModals
        stashPromptEntry={commitSwitch.stashPromptEntry}
        status={repo.status}
        hiddenCount={repo.hidden.length}
        onCloseStashPrompt={() => commitSwitch.setStashPromptEntry(null)}
        onConfirmSwitch={commitSwitch.confirmSwitchToCommit}
        deleteTarget={actions.deleteTarget}
        onCloseDeleteTarget={() => actions.setDeleteTarget(null)}
        onConfirmDeleteFile={actions.confirmDeleteFile}
        switchError={commitSwitch.switchError}
        onCloseSwitchError={() => commitSwitch.setSwitchError(null)}
      />
    </div>
  )
}

export default App
