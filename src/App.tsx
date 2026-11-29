import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import CommitDiffPane from './components/CommitDiffPane'
import DiffPane from './components/DiffPane'
import ProjectPickerModal from './components/ProjectPickerModal'
import Sidebar from './components/Sidebar'
import Toolbar from './components/Toolbar'
import type { CommitEntry, FileChange, Project, ProjectMeta, Tab } from './types'
import { messageOf, useRepoData } from './use-repo-data'
import { useTheme } from './use-theme'
import './App.css'

function App() {
  const [projects, setProjects] = useState<Project[]>([])
  const [project, setProject] = useState('')
  const [projectMeta, setProjectMeta] = useState<ProjectMeta | null>(null)
  const [selected, setSelected] = useState<FileChange | null>(null)
  const [selectedCommitHash, setSelectedCommitHash] = useState('')
  const [diff, setDiff] = useState('')
  const [raw, setRaw] = useState(false)
  const [diffLoading, setDiffLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [signOff, setSignOff] = useState(false)
  const [gpg, setGpg] = useState(false)
  const [force, setForce] = useState(false)
  const [tab, setTab] = useState<Tab>('changes')
  const [pickerOpen, setPickerOpen] = useState(false)
  const { theme, toggleTheme } = useTheme()
  const { status, branches, log, commands, hidden, stashes, busy, error, setError, setBusy, refresh } = useRepoData(project)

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

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true)
      setError(null)
      try {
        await action()
        await refresh(project)
      } catch (err) {
        setError(messageOf(err))
      } finally {
        setBusy(false)
      }
    },
    [project, refresh],
  )

  function openDiff(change: FileChange) {
    setSelectedCommitHash('')
    setSelected(change)
    setDiffLoading(true)
    setError(null)
    const load =
      change.kind === 'untracked'
        ? api.fetchFile(project, change.path).then((result) => {
            setRaw(true)
            setDiff(result.content)
          })
        : api.fetchDiff(project, change.path, change.staged).then((result) => {
            setRaw(false)
            setDiff(result.diff)
          })
    load
      .catch((err: unknown) => {
        setRaw(false)
        setDiff('')
        setError(messageOf(err))
      })
      .finally(() => setDiffLoading(false))
  }

  function toggleStage(change: FileChange) {
    run(() => (change.staged ? api.unstagePaths(project, [change.path]) : api.stagePaths(project, [change.path])))
  }

  function undoStage() {
    run(() => api.undoStage(project))
  }

  function submitCommit() {
    const text = message.trim()
    if (!text) return
    run(async () => {
      await api.commitChanges(project, text, signOff, gpg, force)
      setMessage('')
      setForce(false)
    })
  }

  function switchBranch(name: string) {
    run(() => api.branchAction(project, 'switch', { name }))
  }

  function createBranch(name: string) {
    run(() => api.branchAction(project, 'create', { name }))
  }

  function deleteBranch(name: string) {
    run(() => api.branchAction(project, 'delete', { name }))
  }

  function remote(action: api.RemoteAction) {
    run(() => api.remoteAction(project, action))
  }

  function stashPush(messageText: string) {
    run(() => api.stashAction(project, 'push', { message: messageText }))
  }

  function stashApply(ref: string) {
    run(() => api.stashAction(project, 'apply', { ref }))
  }

  function stashPop(ref: string) {
    run(() => api.stashAction(project, 'pop', { ref }))
  }

  function stashDrop(ref: string) {
    run(() => api.stashAction(project, 'drop', { ref }))
  }

  function hidePath(path: string) {
    run(() => api.hidePath(project, path))
  }

  function unhidePath(path: string) {
    run(() => api.unhidePath(project, path))
  }

  function resetTo(mode: 'soft' | 'mixed' | 'hard', ref: string, doForce: boolean) {
    run(() => api.resetTo(project, mode, ref, doForce))
  }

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
        hidden={hidden}
        busy={busy}
        onProject={chooseProject}
        onOpenProjectPicker={() => setPickerOpen(true)}
        onRefresh={() => {
          refresh(project)
        }}
        onFetch={() => remote('fetch')}
        onPull={() => remote('pull')}
        onPush={() => remote('push')}
        onUnhide={unhidePath}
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
          tab={tab}
          status={status}
          branches={branches}
          log={log}
          commands={commands}
          stashes={stashes}
          selectedPath={selected?.path ?? ''}
          selectedCommitHash={selectedCommitHash}
          busy={busy}
          message={message}
          signOff={signOff}
          gpg={gpg}
          force={force}
          onTab={setTab}
          onSelect={openDiff}
          onSelectCommit={selectCommit}
          onToggle={toggleStage}
          onUndo={undoStage}
          onHide={hidePath}
          onSwitch={switchBranch}
          onCreate={createBranch}
          onDelete={deleteBranch}
          onChangeMessage={setMessage}
          onSignOff={setSignOff}
          onGpg={setGpg}
          onForce={setForce}
          onCommit={submitCommit}
          onStashPush={stashPush}
          onStashApply={stashApply}
          onStashPop={stashPop}
          onStashDrop={stashDrop}
          onReset={resetTo}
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
    </div>
  )
}

export default App
