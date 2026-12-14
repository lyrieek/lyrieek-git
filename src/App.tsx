import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from './api'
import AppModals from './components/AppModals'
import CommitDiffPane, { type CommitStatusBarData } from './components/CommitDiffPane'
import DiffPane from './components/DiffPane'
import ProjectPickerModal from './components/ProjectPickerModal'
import RepoStatsModal from './components/RepoStatsModal'
import SettingsModal from './components/SettingsModal'
import Sidebar from './components/Sidebar'
import StatusBar from './components/StatusBar'
import Toolbar from './components/Toolbar'
import type { CommitEntry, DiffFileStats, FileChange, FileLastCommit, Project, ProjectMeta, Tab } from './types'
import { useAutoRefresh } from './use-auto-refresh'
import { useCommitSwitch } from './use-commit-switch'
import { messageOf, useRepoData } from './use-repo-data'
import { useTheme } from './use-theme'
import { useWorkspaceActions } from './use-workspace-actions'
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

function useProjectBootstrap(setError: (error: string | null) => void) {
  const [projects, setProjects] = useState<Project[]>([])
  const [project, setProject] = useState('')
  const [projectMeta, setProjectMeta] = useState<ProjectMeta | null>(null)

  useEffect(() => {
    api
      .fetchProjects()
      .then((list) => {
        setProjects(list)
        const active = list.find((item) => item.selected) ?? list[0]
        if (active) setProject(active.name)
      })
      .catch((err: unknown) => setError(messageOf(err)))
  }, [setError])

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

function computeDiffDelta(diff: string, raw: boolean): { additions: number; deletions: number } | null {
  if (!diff) return null
  if (raw) {
    const lines = diff.split('\n')
    if (lines.length > 0 && lines.at(-1) === '') lines.pop()
    return { additions: lines.length, deletions: 0 }
  }
  let additions = 0
  let deletions = 0
  let inHunk = false
  for (const line of diff.split('\n')) {
    if (line.startsWith('@@ ')) {
      inHunk = true
      continue
    }
    if (!inHunk) continue
    if (line.startsWith('+')) additions++
    else if (line.startsWith('-')) deletions++
  }
  return { additions, deletions }
}

function App() {
  const [selected, setSelected] = useState<FileChange | null>(null)
  const [selectedCommitHash, setSelectedCommitHash] = useState('')
  const [diff, setDiff] = useState('')
  const [diffStats, setDiffStats] = useState<DiffFileStats | null>(null)
  const [selectedLine, setSelectedLine] = useState<number | null>(null)
  const [fileLastCommit, setFileLastCommit] = useState<FileLastCommit | null>(null)
  const [commitStatusBar, setCommitStatusBar] = useState<CommitStatusBarData | null>(null)
  const [raw, setRaw] = useState(false)
  const [diffLoading, setDiffLoading] = useState(false)
  const [tab, setTab] = useState<Tab>('changes')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const { theme, toggleTheme } = useTheme()
  const online = useOnlineStatus()
  const [projectDraft, setProjectDraft] = useState('')
  const { status, branches, log, commands, hidden, stashes, remotes, repoSize, repoExtras, busy, refreshing, error, setError, setBusy, refresh } =
    useRepoData(projectDraft)
  const { projects, setProjects, project, setProject, projectMeta } = useProjectBootstrap(setError)

  useEffect(() => {
    setProjectDraft(project)
  }, [project])
  const commitSwitch = useCommitSwitch({ project, status, hiddenCount: hidden.length, setBusy, setError, refresh })
  const actions = useWorkspaceActions({
    project,
    selected,
    setSelected,
    setSelectedCommitHash,
    setDiff,
    setDiffStats,
    setRaw,
    setDiffLoading,
    setBusy,
    setError,
    refresh,
  })

  const { reloadDiff } = actions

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
    enabled: Boolean(project) && !busy && !refreshing && !pickerOpen && !settingsOpen && !statsOpen,
    onRefresh: () => refreshAll(true),
  })

  useEffect(() => {
    if (!selected) return
    const next = status?.changes.find((change) => change.path === selected.path && change.staged === selected.staged)
    if (!next) setSelected(null)
    else if (next !== selected) setSelected(next)
  }, [status, selected])

  useEffect(() => {
    if (!selected) {
      setDiff('')
      setDiffStats(null)
      setSelectedLine(null)
      setFileLastCommit(null)
      setRaw(false)
    }
  }, [selected])

  useEffect(() => {
    if (!project || !selected || selectedCommitHash || selected.kind === 'untracked') {
      setFileLastCommit(null)
      return
    }
    let cancelled = false
    api
      .fetchFileLastCommit(project, selected.path)
      .then((res) => {
        if (!cancelled) setFileLastCommit(res)
      })
      .catch(() => {
        if (!cancelled) setFileLastCommit(null)
      })
    return () => {
      cancelled = true
    }
  }, [project, selected, selectedCommitHash])

  const diffDelta = useMemo(() => computeDiffDelta(diff, raw), [diff, raw])

  useEffect(() => {
    if (!selectedCommitHash) setCommitStatusBar(null)
  }, [selectedCommitHash])

  const rightStatus = selectedCommitHash ? commitStatusBar : selected ? { diffStats, diffDelta, selectedLine, fileLastCommit } : null

  function chooseProject(name: string) {
    setProject(name)
    setSelectedCommitHash('')
    setSelected(null)
    api.selectProject(name).catch((err: unknown) => setError(messageOf(err)))
  }

  function selectCommit(entry: CommitEntry) {
    setSelectedCommitHash(entry.hash)
  }

  return (
    <div className="app">
      <Toolbar
        projects={projects}
        project={project}
        status={status}
        branches={branches}
        hidden={hidden}
        busy={busy}
        refreshing={refreshing}
        onProject={chooseProject}
        onOpenProjectPicker={() => setPickerOpen(true)}
        onSwitchBranch={actions.switchBranch}
        onRefresh={() => {
          refreshAll(false)
        }}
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

      {error ? (
        <div className="error" onClick={() => setError(null)} role="alert">
          {error}
        </div>
      ) : null}

      <div className="workspace">
        <Sidebar
          project={projectDraft}
          tab={tab}
          status={status}
          branches={branches}
          log={log}
          commands={commands}
          stashes={stashes}
          meta={projectMeta}
          selectedPath={selected?.path ?? ''}
          selectedStaged={selected?.staged ?? false}
          selectedCommitHash={selectedCommitHash}
          busy={busy}
          message={actions.message}
          signOff={actions.signOff}
          gpg={actions.gpg}
          force={actions.force}
          onTab={setTab}
          onSelect={actions.openDiff}
          onSelectCommit={selectCommit}
          onSwitchToCommit={commitSwitch.requestSwitchToCommit}
          onToggle={actions.toggleStage}
          onStageAll={actions.stageAll}
          onUndo={actions.undoStage}
          onHide={actions.hidePath}
          onDeleteFile={actions.setDeleteTarget}
          onSwitch={actions.switchBranch}
          onCreate={actions.createBranch}
          onDelete={actions.deleteBranch}
          onChangeMessage={actions.setMessage}
          onSignOff={actions.setSignOff}
          onGpg={actions.setGpg}
          onForce={actions.setForce}
          onCommit={actions.submitCommit}
          onStashPush={actions.stashPush}
          onStashApply={actions.stashApply}
          onStashPop={actions.stashPop}
          onStashDrop={actions.stashDrop}
          onReset={actions.resetTo}
          onRefreshLog={() => {
            refreshAll(true)
          }}
        />
        <main className="main">
          {selectedCommitHash ? (
            <CommitDiffPane project={project} meta={projectMeta} commitHash={selectedCommitHash} onActiveFileStatsChange={setCommitStatusBar} />
          ) : (
            <DiffPane
              project={project}
              meta={projectMeta}
              refForWeb={status?.branch ?? status?.oid ?? 'HEAD'}
              file={selected?.path ?? ''}
              diff={diff}
              raw={raw}
              loading={diffLoading}
              onSelectLine={setSelectedLine}
            />
          )}
        </main>
      </div>

      <StatusBar
        project={project}
        status={status}
        remotes={remotes}
        busy={busy}
        stashCount={stashes.length}
        repoSize={repoSize}
        repoExtras={repoExtras}
        showDiffStats={Boolean(rightStatus)}
        diffStats={rightStatus?.diffStats ?? null}
        diffDelta={rightStatus?.diffDelta ?? null}
        selectedLine={rightStatus?.selectedLine ?? null}
        fileLastCommit={rightStatus?.fileLastCommit ?? null}
        onFetch={() => actions.remote('fetch')}
        onPull={() => actions.remote('pull')}
        onPush={() => actions.remote('push')}
        onRemoteAdded={() => {
          refreshAll(false)
        }}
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

      <RepoStatsModal open={statsOpen} project={project} repoSize={repoSize} onClose={() => setStatsOpen(false)} />

      <AppModals
        stashPromptEntry={commitSwitch.stashPromptEntry}
        status={status}
        hiddenCount={hidden.length}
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
