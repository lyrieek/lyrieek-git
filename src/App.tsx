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
  const [stashPromptEntry, setStashPromptEntry] = useState<CommitEntry | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FileChange | null>(null)
  const [switchError, setSwitchError] = useState<{ target: CommitEntry; actualOid: string; command: string } | null>(null)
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

  function stageAll(paths: string[]) {
    if (paths.length === 0) return
    run(() => api.stagePaths(project, paths))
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

  function confirmDeleteFile() {
    const target = deleteTarget
    if (!target) return
    setDeleteTarget(null)
    run(async () => {
      await api.deleteFile(project, target.path, target.kind)
      if (selected?.path === target.path) {
        setSelected(null)
        setDiff('')
        setRaw(false)
      }
    })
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

  async function executeSwitchToCommit(target: CommitEntry, withStash: boolean) {
    setBusy(true)
    setError(null)
    const targetHash = target.hash.trim()
    const command = `git switch --detach ${targetHash}`
    try {
      if (withStash && (status?.changes.length ?? 0) > 0) {
        await api.stashAction(project, 'push', { message: `切换至 ${target.short} 前暂存` })
      }
      await api.branchAction(project, 'detach', { name: targetHash })
      const nextStatus = await refresh(project)
      if (!nextStatus || nextStatus.oid !== targetHash) {
        setSwitchError({
          target,
          actualOid: nextStatus?.oid ?? '未知',
          command,
        })
      }
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  function requestSwitchToCommit(entry: CommitEntry) {
    const hasWorkspaceChanges = (status?.changes.length ?? 0) > 0
    const hasHiddenFiles = hidden.length > 0
    if (hasWorkspaceChanges || hasHiddenFiles) {
      setStashPromptEntry(entry)
      return
    }
    executeSwitchToCommit(entry, false)
  }

  function confirmSwitchToCommit(withStash: boolean) {
    const target = stashPromptEntry
    if (!target) return
    setStashPromptEntry(null)
    executeSwitchToCommit(target, withStash)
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
        onProject={chooseProject}
        onOpenProjectPicker={() => setPickerOpen(true)}
        onSwitchBranch={switchBranch}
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
          meta={projectMeta}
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
          onSwitchToCommit={requestSwitchToCommit}
          onToggle={toggleStage}
          onStageAll={stageAll}
          onUndo={undoStage}
          onHide={hidePath}
          onDeleteFile={setDeleteTarget}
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

      {stashPromptEntry ? (
        <div className="modal-backdrop" onClick={() => setStashPromptEntry(null)}>
          <div className="modal-panel confirm-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-head">
              <span className="modal-title">切换提交警告</span>
            </div>
            <div className="confirm-modal-body">
              <p>
                即将切换到提交 <code>{stashPromptEntry.short}</code>（{stashPromptEntry.subject}）：
              </p>
              <ul className="confirm-modal-list">
                {(status?.changes.length ?? 0) > 0 ? <li>当前工作区有 {status?.changes.length} 个未提交改动文件</li> : null}
                {hidden.length > 0 ? <li>当前有 {hidden.length} 个隐藏（假定不变）文件，可能与目标提交产生冲突</li> : null}
              </ul>
              <p className="muted">是否先将工作区改动暂存到 Stash 再切换？</p>
            </div>
            <div className="confirm-modal-actions">
              <button type="button" onClick={() => setStashPromptEntry(null)}>
                取消
              </button>
              <button type="button" onClick={() => confirmSwitchToCommit(false)}>
                直接切换
              </button>
              {(status?.changes.length ?? 0) > 0 ? (
                <button type="button" className="primary-btn" onClick={() => confirmSwitchToCommit(true)}>
                  暂存 (Stash) 并切换
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {deleteTarget ? (
        <div className="modal-backdrop" onClick={() => setDeleteTarget(null)}>
          <div className="modal-panel confirm-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-head">
              <span className="modal-title error-modal-title">确认删除文件</span>
            </div>
            <div className="confirm-modal-body">
              <p>
                确定要从工作区删除 <code>{deleteTarget.path}</code> 吗？
              </p>
              {deleteTarget.kind === 'untracked' || deleteTarget.kind === 'ignored' ? (
                <p>该文件尚未纳入 Git 跟踪，删除后将无法通过 Git 恢复。</p>
              ) : null}
            </div>
            <div className="confirm-modal-actions">
              <button type="button" onClick={() => setDeleteTarget(null)}>
                取消
              </button>
              <button type="button" className="danger-btn" onClick={confirmDeleteFile}>
                确认删除
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {switchError ? (
        <div className="modal-backdrop" onClick={() => setSwitchError(null)}>
          <div className="modal-panel confirm-modal" onClick={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className="modal-head">
              <span className="modal-title error-modal-title">切换没有成功</span>
            </div>
            <div className="confirm-modal-body">
              <p>
                执行切换后查询 <code>status</code>，发现当前 HEAD（<code>{switchError.actualOid.slice(0, 7)}</code>）仍不是目标提交{' '}
                <code>{switchError.target.short}</code>。
              </p>
              <p>可能原因：</p>
              <ul className="confirm-modal-list">
                <li>当前仓库的 HEAD 已指向其他分支或未实际发生分离切换</li>
                <li>工作区存在未追踪、隐藏或假定不变文件导致切换未生效</li>
                <li>服务端仍运行旧构建或命令执行后仓库状态未变更</li>
                <li>仓库正处于 rebase / merge / cherry-pick 等特殊状态</li>
              </ul>
              <p>刚才执行的切换命令：</p>
              <pre className="switch-error-cmd">{switchError.command}</pre>
            </div>
            <div className="confirm-modal-actions">
              <button type="button" className="primary-btn" onClick={() => setSwitchError(null)}>
                知道了
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export default App
