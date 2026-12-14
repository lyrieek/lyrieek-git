import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import type { BranchInfo, CommandLogEntry, CommitEntry, RepoSize, RepoStatus, RepoStatusExtras, StashEntry } from './types'

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function useRepoData(project: string, setError: (error: string | null) => void) {
  const [status, setStatus] = useState<RepoStatus | null>(null)
  const [branches, setBranches] = useState<BranchInfo | null>(null)
  const [log, setLog] = useState<CommitEntry[]>([])
  const [commands, setCommands] = useState<CommandLogEntry[]>([])
  const [hidden, setHidden] = useState<string[]>([])
  const [stashes, setStashes] = useState<StashEntry[]>([])
  const [remotes, setRemotes] = useState<api.RemoteInfo[]>([])
  const [repoSize, setRepoSize] = useState<RepoSize | null>(null)
  const [repoExtras, setRepoExtras] = useState<RepoStatusExtras | null>(null)
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const refresh = useCallback(
    async (name: string, options?: { silent?: boolean }) => {
      if (!name) return null
      const silent = options?.silent ?? false
      setRefreshing(true)
      if (!silent) setBusy(true)
      setError(null)
      try {
        const [nextStatus, nextBranches, nextLog, nextHidden, nextCommands, nextStashes, nextRemotes] = await Promise.all([
          api.fetchStatus(name),
          api.fetchBranches(name),
          api.fetchLog(name),
          api.fetchHidden(name),
          api.fetchCommandLog(200),
          api.fetchStashes(name),
          api.fetchRemotes(name).catch(() => []),
        ])
        setStatus(nextStatus)
        setBranches(nextBranches)
        setLog(nextLog)
        setHidden(nextHidden)
        setCommands(nextCommands)
        setStashes(nextStashes)
        setRemotes(nextRemotes)
        api
          .fetchRepoSize(name)
          .then(setRepoSize)
          .catch(() => setRepoSize(null))
        api
          .fetchRepoExtras(name)
          .then(setRepoExtras)
          .catch(() => setRepoExtras(null))
        return nextStatus
      } catch (err) {
        setError(messageOf(err))
        return null
      } finally {
        setRefreshing(false)
        if (!silent) setBusy(false)
      }
    },
    [setError],
  )

  useEffect(() => {
    setRepoSize(null)
    setRepoExtras(null)
    setRemotes([])
    if (project) refresh(project)
  }, [project, refresh])

  return { status, branches, log, commands, hidden, stashes, remotes, repoSize, repoExtras, busy, refreshing, setBusy, refresh }
}
