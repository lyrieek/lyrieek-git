import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './api'
import type { CommandLogEntry, CommitConfigKey, CommitOptions, DiffFileStats, FileChange, RepoStatus, RepoStatusExtras } from './types'
import { messageOf } from './use-repo-data'

export interface RemoteNotice {
  kind: 'success' | 'error'
  action: api.RemoteAction
  durationMs: number
  summary: string
}

export const DEFAULT_COMMIT_OPTIONS: CommitOptions = {
  authorName: '',
  authorEmail: '',
  authorDate: '',
  committerDate: '',
  allowEmpty: false,
  amend: false,
  noVerify: false,
}

function summarizeRemoteOutput(action: api.RemoteAction, result: api.RemoteActionResult): string {
  const lines = [result.stdout, result.stderr]
    .filter(Boolean)
    .join('\n')
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) {
    return action === 'fetch' ? '无新更新' : '已完成'
  }
  const clipped = lines.slice(0, 8)
  if (lines.length > 8) clipped.push(`…共 ${lines.length} 行输出`)
  const joined = clipped.join('\n')
  return joined.length > 500 ? `${joined.slice(0, 500)}…` : joined
}

interface UseWorkspaceActionsOptions {
  project: string
  repoExtras: RepoStatusExtras | null
  selected: FileChange | null
  setSelected: (change: FileChange | null) => void
  setSelectedCommitHash: (hash: string) => void
  setDiff: (diff: string) => void
  setDiffStats: (stats: DiffFileStats | null) => void
  setRaw: (raw: boolean) => void
  setDiffLoading: (loading: boolean) => void
  setBusy: (busy: boolean) => void
  setError: (error: string | null) => void
  refresh: (project: string, options?: { silent?: boolean }) => Promise<RepoStatus | null | undefined>
}

function useCommitDefaultsSync(project: string, repoExtras: RepoStatusExtras | null) {
  const [signOff, setSignOff] = useState(false)
  const [gpg, setGpg] = useState(false)
  const prevExtrasRef = useRef<RepoStatusExtras | null>(null)
  const lastDefaultsRef = useRef<{ project: string; gpgSign: boolean; signOff: boolean } | null>(null)

  useEffect(() => {
    if (!repoExtras || repoExtras === prevExtrasRef.current) return
    prevExtrasRef.current = repoExtras
    const gpgSign = repoExtras.commitDefaults.gpgSign.enabled
    const defaultSignOff = repoExtras.commitDefaults.signOff.enabled
    const prev = lastDefaultsRef.current
    if (!prev || prev.project !== project) {
      setGpg(gpgSign)
      setSignOff(defaultSignOff)
    } else {
      if (prev.gpgSign !== gpgSign) setGpg(gpgSign)
      if (prev.signOff !== defaultSignOff) setSignOff(defaultSignOff)
    }
    lastDefaultsRef.current = { project, gpgSign, signOff: defaultSignOff }
  }, [project, repoExtras])

  return { signOff, setSignOff, gpg, setGpg }
}

function useRemoteNoticeAction({
  project,
  force,
  setForce,
  setBusy,
  setError,
  refresh,
}: {
  project: string
  force: boolean
  setForce: (value: boolean) => void
  setBusy: (busy: boolean) => void
  setError: (error: string | null) => void
  refresh: (project: string, options?: { silent?: boolean }) => Promise<RepoStatus | null | undefined>
}) {
  const [remoteNotice, setRemoteNotice] = useState<RemoteNotice | null>(null)
  const noticeTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null)

  const clearRemoteNotice = useCallback(() => {
    if (noticeTimerRef.current !== null) {
      globalThis.clearTimeout(noticeTimerRef.current)
      noticeTimerRef.current = null
    }
    setRemoteNotice(null)
  }, [])

  useEffect(() => {
    clearRemoteNotice()
  }, [project, clearRemoteNotice])

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) globalThis.clearTimeout(noticeTimerRef.current)
    }
  }, [])

  async function runRemoteAction(action: api.RemoteAction) {
    clearRemoteNotice()
    setBusy(true)
    setError(null)
    const startedAt = performance.now()
    try {
      const result = await api.remoteAction(project, action, action === 'push' && force ? { force: true } : {})
      if (action === 'push' && force) setForce(false)
      setRemoteNotice({
        kind: 'success',
        action,
        durationMs: performance.now() - startedAt,
        summary: summarizeRemoteOutput(action, result),
      })
      noticeTimerRef.current = globalThis.setTimeout(() => {
        noticeTimerRef.current = null
        setRemoteNotice(null)
      }, 8000)
      await refresh(project)
    } catch (err) {
      setRemoteNotice({
        kind: 'error',
        action,
        durationMs: performance.now() - startedAt,
        summary: messageOf(err),
      })
    } finally {
      setBusy(false)
    }
  }

  return { remoteNotice, clearRemoteNotice, runRemoteAction }
}

export function useWorkspaceActions({
  project,
  repoExtras,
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
  const { signOff, setSignOff, gpg, setGpg } = useCommitDefaultsSync(project, repoExtras)
  const [commitOptions, setCommitOptions] = useState<CommitOptions>(DEFAULT_COMMIT_OPTIONS)
  const [force, setForce] = useState(false)
  const [promotingKey, setPromotingKey] = useState<CommitConfigKey | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FileChange | null>(null)
  const { remoteNotice, clearRemoteNotice, runRemoteAction } = useRemoteNoticeAction({
    project,
    force,
    setForce,
    setBusy,
    setError,
    refresh,
  })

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

  useEffect(() => {
    setCommitOptions(DEFAULT_COMMIT_OPTIONS)
  }, [project])

  function submitCommit() {
    const text = message.trim()
    if (!text) return
    run(async () => {
      await api.commitChanges(project, text, signOff, gpg, commitOptions)
      setMessage('')
      setCommitOptions(DEFAULT_COMMIT_OPTIONS)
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

  const promoteCommitSetting = useCallback(
    async (key: CommitConfigKey) => {
      if (!project || promotingKey) return
      setPromotingKey(key)
      setError(null)
      try {
        await api.promoteCommitConfigToGlobal(project, key)
        await refresh(project, { silent: true })
      } catch (err) {
        setError(messageOf(err))
      } finally {
        setPromotingKey(null)
      }
    },
    [project, promotingKey, refresh, setError],
  )

  return {
    message,
    setMessage,
    signOff,
    setSignOff,
    gpg,
    setGpg,
    commitOptions,
    setCommitOptions,
    force,
    setForce,
    promotingKey,
    promoteCommitSetting,
    remoteNotice,
    clearRemoteNotice,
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
    remote: runRemoteAction,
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
