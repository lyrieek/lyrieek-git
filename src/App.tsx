import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import AppModals from './components/AppModals'
import CommitDiffPane from './components/CommitDiffPane'
import DiffPane from './components/DiffPane'
import ProjectPickerModal from './components/ProjectPickerModal'
import SettingsModal from './components/SettingsModal'
import Sidebar from './components/Sidebar'
import Toolbar from './components/Toolbar'
import type { CommitEntry, FileChange, Project, ProjectMeta, Tab } from './types'
import { useAutoRefresh } from './use-auto-refresh'
import { useCommitSwitch } from './use-commit-switch'
import { messageOf, useRepoData } from './use-repo-data'
import { useTheme } from './use-theme'
import { useWorkspaceActions } from './use-workspace-actions'
import './App.css'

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

function App() {
  const [selected, setSelected] = useState<FileChange | null>(null)
  const [selectedCommitHash, setSelectedCommitHash] = useState('')
  const [diff, setDiff] = useState('')
  const [raw, setRaw] = useState(false)
  const [diffLoading, setDiffLoading] = useState(false)
  const [tab, setTab] = useState<Tab>('changes')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { theme, toggleTheme } = useTheme()
  const [projectDraft, setProjectDraft] = useState('')
  const { status, branches, log, commands, hidden, stashes, busy, refreshing, error, setError, setBusy, refresh } = useRepoData(projectDraft)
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
      const nextChange = nextStatus.changes.find((change) => change.path === selected.path)
      if (nextChange) await reloadDiff(nextChange, { silent })
    },
    [project, refresh, reloadDiff, selected, selectedCommitHash],
  )

  useAutoRefresh({ enabled: Boolean(project) && !busy && !refreshing && !pickerOpen && !settingsOpen, onRefresh: () => refreshAll(true) })

  useEffect(() => {
    if (!selected) return
    const next = status?.changes.find((change) => change.path === selected.path)
    if (!next) setSelected(null)
    else if (next !== selected) setSelected(next)
  }, [status, selected])

  useEffect(() => {
    if (!selected) {
      setDiff('')
      setRaw(false)
    }
  }, [selected])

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
        />
        <main className="main">
          {selectedCommitHash ? (
            <CommitDiffPane project={project} meta={projectMeta} commitHash={selectedCommitHash} />
          ) : (
            <DiffPane
              project={project}
              meta={projectMeta}
              refForWeb={status?.branch ?? status?.oid ?? 'HEAD'}
              file={selected?.path ?? ''}
              diff={diff}
              raw={raw}
              loading={diffLoading}
            />
          )}
        </main>
      </div>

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
