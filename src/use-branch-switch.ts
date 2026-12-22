import { useState } from 'react'
import * as api from './api'
import type { RepoStatus } from './types'
import { messageOf } from './use-repo-data'

export interface PendingBranchSwitch {
  kind: 'switch' | 'create'
  name: string
  from?: string
}

interface UseBranchSwitchOptions {
  project: string
  status: RepoStatus | null
  hiddenCount: number
  setBusy: (busy: boolean) => void
  setError: (error: string | null) => void
  refresh: (project: string) => Promise<RepoStatus | null | undefined>
}

export function useBranchSwitch({ project, status, hiddenCount, setBusy, setError, refresh }: UseBranchSwitchOptions) {
  const [branchPrompt, setBranchPrompt] = useState<PendingBranchSwitch | null>(null)

  async function execute(target: PendingBranchSwitch, withStash: boolean) {
    setBusy(true)
    setError(null)
    try {
      if (withStash && (status?.changes.length ?? 0) > 0) {
        await api.stashAction(project, 'push', { message: `切换至分支 ${target.name} 前暂存` })
      }
      if (target.kind === 'switch') {
        await api.branchAction(project, 'switch', { name: target.name })
      } else {
        await api.branchAction(project, 'create', target.from ? { name: target.name, from: target.from } : { name: target.name })
      }
      await refresh(project)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  function requestSwitchBranch(name: string) {
    const target: PendingBranchSwitch = { kind: 'switch', name }
    if ((status?.changes.length ?? 0) > 0 || hiddenCount > 0) {
      setBranchPrompt(target)
      return
    }
    execute(target, false)
  }

  function requestCreateBranch(name: string, from?: string) {
    const target: PendingBranchSwitch = from ? { kind: 'create', name, from } : { kind: 'create', name }
    if ((status?.changes.length ?? 0) > 0 || hiddenCount > 0) {
      setBranchPrompt(target)
      return
    }
    execute(target, false)
  }

  function confirmBranchSwitch(withStash: boolean) {
    const target = branchPrompt
    if (!target) return
    setBranchPrompt(null)
    execute(target, withStash)
  }

  return {
    branchPrompt,
    setBranchPrompt,
    requestSwitchBranch,
    requestCreateBranch,
    confirmBranchSwitch,
  }
}
