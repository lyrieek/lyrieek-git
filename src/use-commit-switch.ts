import { useState } from 'react'
import * as api from './api'
import type { CommitEntry, RepoStatus } from './types'
import { messageOf } from './use-repo-data'

interface UseCommitSwitchOptions {
  project: string
  status: RepoStatus | null
  hiddenCount: number
  setBusy: (busy: boolean) => void
  setError: (error: string | null) => void
  refresh: (project: string) => Promise<RepoStatus | null | undefined>
}

export function useCommitSwitch({ project, status, hiddenCount, setBusy, setError, refresh }: UseCommitSwitchOptions) {
  const [stashPromptEntry, setStashPromptEntry] = useState<CommitEntry | null>(null)
  const [switchError, setSwitchError] = useState<{ target: CommitEntry; actualOid: string; command: string } | null>(null)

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
    if (hasWorkspaceChanges || hiddenCount > 0) {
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

  return {
    stashPromptEntry,
    setStashPromptEntry,
    switchError,
    setSwitchError,
    requestSwitchToCommit,
    confirmSwitchToCommit,
  }
}
