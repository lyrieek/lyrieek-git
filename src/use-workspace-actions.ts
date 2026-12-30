import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './api'
import type {
  BranchSpaceReport,
  CommandLogEntry,
  CommitConfigKey,
  CommitOptions,
  DiffFileStats,
  FileChange,
  RepoStatus,
  RepoStatusExtras,
} from './types'
import { messageOf } from './use-repo-data'

export interface BranchDeleteNotice extends BranchSpaceReport {
  name: string
}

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

// 勾选 GPG 时校验本地是否存在可用签名程序与私钥；不可用则报错并自动取消勾选
function useGpgToggle(project: string, setGpg: (value: boolean) => void, setError: (error: string | null) => void) {
  const [gpgChecking, setGpgChecking] = useState(false)
  const checkSeqRef = useRef(0)

  useEffect(() => {
    checkSeqRef.current += 1
    setGpgChecking(false)
  }, [project])

  const toggleGpg = useCallback(
    async (checked: boolean) => {
      const seq = checkSeqRef.current + 1
      checkSeqRef.current = seq
      if (!checked) {
        setGpgChecking(false)
        setGpg(false)
        return
      }
      setGpg(true)
      setGpgChecking(true)
      setError(null)
      try {
        const result = await api.checkGpgAvailability(project)
        if (checkSeqRef.current !== seq) return
        if (!result.usable) {
          setGpg(false)
          setError(result.message || '未检测到可用的 GPG 签名密钥，已取消勾选 GPG')
        }
      } catch (err) {
        if (checkSeqRef.current !== seq) return
        setGpg(false)
        setError(`检查 GPG 可用性失败：${messageOf(err)}`)
      } finally {
        if (checkSeqRef.current === seq) setGpgChecking(false)
      }
    },
    [project, setError, setGpg],
  )

  return { gpgChecking, toggleGpg }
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

function createBranchActions(
  project: string,
  run: (action: () => Promise<unknown>) => Promise<void>,
  runAlwaysRefresh: (action: () => Promise<unknown>) => Promise<void>,
  setBranchDeleteNotice: (notice: BranchDeleteNotice | null) => void,
) {
  return {
    switchBranch: (name: string) => run(() => api.branchAction(project, 'switch', { name })),
    createBranch: (name: string, from?: string) => run(() => api.branchAction(project, 'create', from ? { name, from } : { name })),
    renameBranch: (from: string, to: string) => run(() => api.branchAction(project, 'rename', { from, to })),
    deleteBranch: (name: string, doForce = false) =>
      run(async () => {
        const res = await api.branchAction(project, 'delete', doForce ? { name, force: true } : { name })
        if (typeof res.gitBytesBefore === 'number' && typeof res.gitBytesAfter === 'number' && typeof res.freedBytes === 'number') {
          setBranchDeleteNotice({
            name,
            gitBytesBefore: res.gitBytesBefore,
            gitBytesAfter: res.gitBytesAfter,
            freedBytes: res.freedBytes,
          })
        }
      }),
    mergeBranch: (name: string, options: { noFf?: boolean; squash?: boolean; abort?: boolean } = {}) =>
      runAlwaysRefresh(() => {
        if (options.abort) return api.branchAction(project, 'merge', { abort: true })
        const payload: Record<string, string | boolean> = { name }
        if (options.noFf) payload.noFf = true
        if (options.squash) payload.squash = true
        return api.branchAction(project, 'merge', payload)
      }),
    rebaseBranch: (name: string, options: { abort?: boolean; continue?: boolean; skip?: boolean } = {}) =>
      runAlwaysRefresh(() => {
        if (options.abort) return api.branchAction(project, 'rebase', { abort: true })
        if (options.continue) return api.branchAction(project, 'rebase', { continue: true })
        if (options.skip) return api.branchAction(project, 'rebase', { skip: true })
        return api.branchAction(project, 'rebase', { name })
      }),
    cherryPickCommit: (payload: api.CherryPickPayload) => runAlwaysRefresh(() => api.cherryPickCommit(project, payload)),
    setBranchUpstream: (name: string, upstream: string) => run(() => api.branchAction(project, 'set-upstream', { name, upstream })),
    unsetBranchUpstream: (name: string) => run(() => api.branchAction(project, 'unset-upstream', { name })),
    deleteRemoteBranch: (remote: string, name: string) => run(() => api.branchAction(project, 'delete-remote', { remote, name })),
    syncRemoteBranch: (remote: string, name: string) => run(() => api.branchAction(project, 'sync-remote', { remote, name })),
    pullRemoteBranchLocal: (remote: string, name: string, localName?: string) =>
      run(() => api.branchAction(project, 'pull-remote-local', localName ? { remote, name, localName } : { remote, name })),
    setBranchDescription: (name: string, description: string) => run(() => api.branchAction(project, 'set-description', { name, description })),
  }
}

function createStashAndFileActions(project: string, run: (action: () => Promise<unknown>) => Promise<void>) {
  return {
    toggleStage: (change: FileChange) =>
      run(() => (change.staged ? api.unstagePaths(project, [change.path]) : api.stagePaths(project, [change.path]))),
    stageAll: (paths: string[]) => {
      if (paths.length > 0) run(() => api.stagePaths(project, paths))
    },
    undoStage: () => run(() => api.undoStage(project)),
    stashPush: (msg: string) => run(() => api.stashAction(project, 'push', { message: msg })),
    stashApply: (ref: string) => run(() => api.stashAction(project, 'apply', { ref })),
    stashPop: (ref: string) => run(() => api.stashAction(project, 'pop', { ref })),
    stashDrop: (ref: string) => run(() => api.stashAction(project, 'drop', { ref })),
    hidePath: (path: string) => run(() => api.hidePath(project, path)),
    unhidePath: (path: string) => run(() => api.unhidePath(project, path)),
    resetTo: (mode: 'soft' | 'mixed' | 'hard', ref: string, doForce: boolean) => run(() => api.resetTo(project, mode, ref, doForce)),
  }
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
  const { gpgChecking, toggleGpg } = useGpgToggle(project, setGpg, setError)
  const [deleteTarget, setDeleteTarget] = useState<FileChange | null>(null)
  const [discardTargets, setDiscardTargets] = useState<FileChange[] | null>(null)
  const [branchDeleteNotice, setBranchDeleteNotice] = useState<BranchDeleteNotice | null>(null)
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

  const runAlwaysRefresh = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true)
      setError(null)
      let failureMessage: string | null = null
      try {
        await action()
      } catch (err) {
        failureMessage = messageOf(err)
      } finally {
        await refresh(project)
        if (failureMessage) setError(failureMessage)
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
    setBranchDeleteNotice(null)
    setDiscardTargets(null)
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

  function confirmDiscardFiles(paths: string[]) {
    if (paths.length === 0) return
    setDiscardTargets(null)
    run(async () => {
      await api.discardPaths(project, paths)
      if (selected && !selected.staged && paths.includes(selected.path)) {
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
    setGpg: toggleGpg,
    gpgChecking,
    commitOptions,
    setCommitOptions,
    force,
    setForce,
    promotingKey,
    promoteCommitSetting,
    remoteNotice,
    clearRemoteNotice,
    branchDeleteNotice,
    clearBranchDeleteNotice: () => setBranchDeleteNotice(null),
    deleteTarget,
    setDeleteTarget,
    discardTargets,
    setDiscardTargets,
    openDiff,
    reloadDiff: loadDiff,
    ...createStashAndFileActions(project, run),
    submitCommit,
    ...createBranchActions(project, run, runAlwaysRefresh, setBranchDeleteNotice),
    fetchPrune: () => run(() => api.remoteAction(project, 'fetch', { prune: true })),
    remote: runRemoteAction,
    confirmDeleteFile,
    confirmDiscardFiles,
    rerunCommand: rerunCommandEntry,
  }
}
