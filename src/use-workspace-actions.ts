import { useCallback, useState } from 'react'
import * as api from './api'
import type { CommandLogEntry, DiffFileStats, FileChange, RepoStatus } from './types'
import { messageOf } from './use-repo-data'

interface UseWorkspaceActionsOptions {
  project: string
  selected: FileChange | null
  setSelected: (change: FileChange | null) => void
  setSelectedCommitHash: (hash: string) => void
  setDiff: (diff: string) => void
  setDiffStats: (stats: DiffFileStats | null) => void
  setRaw: (raw: boolean) => void
  setDiffLoading: (loading: boolean) => void
  setBusy: (busy: boolean) => void
  setError: (error: string | null) => void
  refresh: (project: string) => Promise<RepoStatus | null | undefined>
}

export function useWorkspaceActions({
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
}: UseWorkspaceActionsOptions) {
  const [message, setMessage] = useState('')
  const [signOff, setSignOff] = useState(false)
  const [gpg, setGpg] = useState(false)
  const [force, setForce] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<FileChange | null>(null)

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
    [project, refresh, setBusy, setError],
  )

  const loadDiff = useCallback(
    async (change: FileChange, options?: { silent?: boolean }) => {
      const silent = options?.silent ?? false
      if (!silent) setDiffLoading(true)
      setError(null)
      try {
        if (change.kind === 'untracked') {
          const result = await api.fetchFile(project, change.path)
          setRaw(true)
          setDiff(result.content)
          setDiffStats({ fileSize: result.fileSize, lineCount: result.lineCount, eol: result.eol })
        } else {
          const result = await api.fetchDiff(project, change.path, change.staged)
          setRaw(false)
          setDiff(result.diff)
          setDiffStats({ fileSize: result.fileSize, lineCount: result.lineCount, eol: result.eol })
        }
      } catch (err: unknown) {
        if (!silent) {
          setRaw(false)
          setDiff('')
          setDiffStats(null)
        }
        setError(messageOf(err))
      } finally {
        if (!silent) setDiffLoading(false)
      }
    },
    [project, setDiff, setDiffLoading, setDiffStats, setError, setRaw],
  )

  function openDiff(change: FileChange) {
    setSelectedCommitHash('')
    setSelected(change)
    loadDiff(change)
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

  function confirmDeleteFile() {
    const target = deleteTarget
    if (!target) return
    setDeleteTarget(null)
    run(async () => {
      await api.deleteFile(project, target.path, target.kind)
      if (selected?.path === target.path) {
        setSelected(null)
        setDiff('')
        setDiffStats(null)
        setRaw(false)
      }
    })
  }

  async function rerunCommandEntry(entry: CommandLogEntry) {
    setBusy(true)
    setError(null)
    try {
      const result = await api.rerunCommand(entry)
      await refresh(project)
      if (result.exitCode !== 0) {
        setError(result.stderr.trim() || result.stdout.trim() || `命令退出码 ${result.exitCode}`)
      }
      return result
    } catch (err) {
      setError(messageOf(err))
      return null
    } finally {
      setBusy(false)
    }
  }

  return {
    message,
    setMessage,
    signOff,
    setSignOff,
    gpg,
    setGpg,
    force,
    setForce,
    deleteTarget,
    setDeleteTarget,
    openDiff,
    reloadDiff: loadDiff,
    toggleStage: (change: FileChange) =>
      run(() => (change.staged ? api.unstagePaths(project, [change.path]) : api.stagePaths(project, [change.path]))),
    stageAll: (paths: string[]) => {
      if (paths.length > 0) run(() => api.stagePaths(project, paths))
    },
    undoStage: () => run(() => api.undoStage(project)),
    submitCommit,
    switchBranch: (name: string) => run(() => api.branchAction(project, 'switch', { name })),
    createBranch: (name: string) => run(() => api.branchAction(project, 'create', { name })),
    deleteBranch: (name: string) => run(() => api.branchAction(project, 'delete', { name })),
    remote: (action: api.RemoteAction) => run(() => api.remoteAction(project, action)),
    stashPush: (msg: string) => run(() => api.stashAction(project, 'push', { message: msg })),
    stashApply: (ref: string) => run(() => api.stashAction(project, 'apply', { ref })),
    stashPop: (ref: string) => run(() => api.stashAction(project, 'pop', { ref })),
    stashDrop: (ref: string) => run(() => api.stashAction(project, 'drop', { ref })),
    hidePath: (path: string) => run(() => api.hidePath(project, path)),
    unhidePath: (path: string) => run(() => api.unhidePath(project, path)),
    resetTo: (mode: 'soft' | 'mixed' | 'hard', ref: string, doForce: boolean) => run(() => api.resetTo(project, mode, ref, doForce)),
    confirmDeleteFile,
    rerunCommand: rerunCommandEntry,
  }
}
