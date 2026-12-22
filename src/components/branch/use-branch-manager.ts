import { useCallback, useEffect, useState } from 'react'
import * as api from '../../api'
import type {
  BatchDeleteBranchesResponse,
  BranchMergeCheckResult,
  BranchOverlapDetail,
  BranchOverlapPair,
  BranchOverviewItem,
  BranchOverviewResult,
  RemoteUpdateCheckItem,
} from '../../types'
import { messageOf } from '../../use-repo-data'
import { formatSpaceSummary, type TimelineWindow } from './branch-manager-format'

export type ManagerTab = 'overview' | 'overlap' | 'remote'
export type BranchFilter = 'all' | 'merged' | 'unmerged' | 'gone'

function filterBranches(branches: BranchOverviewItem[], filter: BranchFilter, authorFilter: string, keyword: string) {
  return branches.filter((item) => {
    if (filter === 'merged' && !item.isMerged) return false
    if (filter === 'unmerged' && (item.isMerged || item.isDefault)) return false
    if (filter === 'gone' && !item.upstreamGone) return false
    if (authorFilter && !item.authors.some((a) => a.name === authorFilter)) return false
    if (!keyword) return true
    return (
      item.name.toLowerCase().includes(keyword) ||
      item.description.toLowerCase().includes(keyword) ||
      item.firstCommit.subject.toLowerCase().includes(keyword) ||
      item.lastCommit.subject.toLowerCase().includes(keyword) ||
      item.authors.some((a) => a.name.toLowerCase().includes(keyword))
    )
  })
}

function filterOverlaps(overlaps: BranchOverlapPair[], includeDefault: boolean, timelineSelected: string[], keyword: string) {
  return overlaps.filter((pair) => {
    if (!includeDefault && pair.isDefaultPair) return false
    if (timelineSelected.length === 1 && pair.branchA !== timelineSelected[0] && pair.branchB !== timelineSelected[0]) return false
    if (
      timelineSelected.length === 2 &&
      !(
        (pair.branchA === timelineSelected[0] && pair.branchB === timelineSelected[1]) ||
        (pair.branchA === timelineSelected[1] && pair.branchB === timelineSelected[0])
      )
    ) {
      return false
    }
    if (!keyword) return true
    return pair.branchA.toLowerCase().includes(keyword) || pair.branchB.toLowerCase().includes(keyword)
  })
}

function useBranchRemoteActions({
  project,
  baseBranch,
  setBatchBusy,
  setError,
  onMutated,
  onNotifyBusy,
  loadOverview,
}: {
  project: string
  baseBranch: string
  setBatchBusy: (busy: boolean) => void
  setError: (error: string | null) => void
  onMutated: () => void
  onNotifyBusy: (message: string) => void
  loadOverview: (customBase?: string) => Promise<void>
}) {
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null)
  const [updateStatusMap, setUpdateStatusMap] = useState<Map<string, RemoteUpdateCheckItem>>(() => new Map())

  function removeUpdateEntry(ref: string) {
    setUpdateStatusMap((prev) => {
      if (!prev.has(ref)) return prev
      const next = new Map(prev)
      next.delete(ref)
      return next
    })
  }

  async function runRemoteMutation(action: () => Promise<unknown>, afterSuccess: () => void) {
    setBatchBusy(true)
    setError(null)
    try {
      await action()
      afterSuccess()
      onMutated()
      await loadOverview(baseBranch)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBatchBusy(false)
    }
  }

  async function handleCheckTopUpdates(refs: string[]) {
    setCheckingUpdates(true)
    try {
      const res = await api.checkRemoteBranchUpdates(project, refs)
      setLastCheckedAt(res.checkedAt)
      setUpdateStatusMap((prev) => {
        const next = new Map(prev)
        for (const item of res.results) next.set(item.ref, item)
        return next
      })
    } catch (err) {
      if (err instanceof api.ApiHttpError && err.status === 429) onNotifyBusy(err.message)
      else setError(messageOf(err))
    } finally {
      setCheckingUpdates(false)
    }
  }

  return {
    checkingUpdates,
    lastCheckedAt,
    updateStatusMap,
    handleCheckTopUpdates,
    handleSyncRemoteBranch: (remote: string, name: string) =>
      runRemoteMutation(
        () => api.branchAction(project, 'sync-remote', { remote, name }),
        () => removeUpdateEntry(`${remote}/${name}`),
      ),
    handlePullRemoteToLocal: (remote: string, name: string, localName?: string) =>
      runRemoteMutation(
        () => api.branchAction(project, 'pull-remote-local', localName ? { remote, name, localName } : { remote, name }),
        () => removeUpdateEntry(`${remote}/${name}`),
      ),
    handleFetchPruneAll: () =>
      runRemoteMutation(
        () => api.remoteAction(project, 'fetch', { prune: true }),
        () => {
          setUpdateStatusMap(new Map())
          setLastCheckedAt(null)
        },
      ),
  }
}

function useBranchMutations({
  project,
  baseBranch,
  checkedNames,
  setCheckedNames,
  setBatchBusy,
  setError,
  setOverview,
  onMutated,
  loadOverview,
}: {
  project: string
  baseBranch: string
  checkedNames: string[]
  setCheckedNames: (names: string[]) => void
  setBatchBusy: (busy: boolean) => void
  setError: (error: string | null) => void
  setOverview: (updater: (prev: BranchOverviewResult | null) => BranchOverviewResult | null) => void
  onMutated: () => void
  loadOverview: (customBase?: string) => Promise<void>
}) {
  const [batchResult, setBatchResult] = useState<BatchDeleteBranchesResponse | null>(null)
  const [singleDeleteNotice, setSingleDeleteNotice] = useState<string | null>(null)

  async function handleBatchDelete(options: { force: boolean; deleteRemote: boolean }) {
    if (checkedNames.length === 0) return
    setBatchBusy(true)
    setError(null)
    setSingleDeleteNotice(null)
    try {
      setBatchResult(await api.batchDeleteBranches(project, checkedNames, options))
      setCheckedNames([])
      onMutated()
      await loadOverview(baseBranch)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBatchBusy(false)
    }
  }

  async function handleSingleDelete(name: string, doForce: boolean) {
    setBatchBusy(true)
    setError(null)
    setBatchResult(null)
    try {
      const res = await api.branchAction(project, 'delete', doForce ? { name, force: true } : { name })
      const report =
        typeof res.gitBytesBefore === 'number' && typeof res.gitBytesAfter === 'number' && typeof res.freedBytes === 'number'
          ? `已删除分支 ${name}：${formatSpaceSummary({ gitBytesBefore: res.gitBytesBefore, gitBytesAfter: res.gitBytesAfter, freedBytes: res.freedBytes })}`
          : `已删除分支 ${name}`
      setSingleDeleteNotice(report)
      onMutated()
      await loadOverview(baseBranch)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBatchBusy(false)
    }
  }

  async function handleSaveDescription(name: string, description: string) {
    try {
      await api.branchAction(project, 'set-description', { name, description })
      setOverview((prev) =>
        prev ? { ...prev, branches: prev.branches.map((b) => (b.name === name ? { ...b, description: description.trim() } : b)) } : prev,
      )
    } catch (err) {
      setError(messageOf(err))
    }
  }

  return {
    batchResult,
    setBatchResult,
    singleDeleteNotice,
    setSingleDeleteNotice,
    handleBatchDelete,
    handleSingleDelete,
    handleSaveDescription,
  }
}

export function useBranchManager({
  open,
  project,
  onClose,
  onMutated,
  onNotifyBusy,
}: {
  open: boolean
  project: string
  onClose: () => void
  onMutated: () => void
  onNotifyBusy: (message: string) => void
}) {
  const [tab, setTab] = useState<ManagerTab>('overview')
  const [filter, setFilter] = useState<BranchFilter>('all')
  const [authorFilter, setAuthorFilter] = useState('')
  const [baseBranch, setBaseBranch] = useState('')
  const [timeWindow, setTimeWindow] = useState<TimelineWindow>('all')
  const [query, setQuery] = useState('')
  const [includeDefaultOverlap, setIncludeDefaultOverlap] = useState(true)
  const [timelineSelected, setTimelineSelected] = useState<string[]>([])
  const [checkedNames, setCheckedNames] = useState<string[]>([])
  const [batchBusy, setBatchBusy] = useState(false)
  const [overview, setOverview] = useState<BranchOverviewResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activePair, setActivePair] = useState<BranchOverlapPair | null>(null)
  const [overlapDetail, setOverlapDetail] = useState<BranchOverlapDetail | null>(null)
  const [overlapLoading, setOverlapLoading] = useState(false)
  const [overlapError, setOverlapError] = useState<string | null>(null)
  const [mergeCheck, setMergeCheck] = useState<BranchMergeCheckResult | null>(null)
  const [mergeChecking, setMergeChecking] = useState(false)

  const loadOverview = useCallback(
    async (customBase?: string) => {
      if (!project) return
      setLoading(true)
      setError(null)
      try {
        const data = customBase ? await api.fetchBranchOverview(project, customBase) : await api.fetchBranchOverview(project)
        setOverview(data)
        setIncludeDefaultOverlap(!data.overlaps.some((item) => !item.isDefaultPair))
        setCheckedNames((prev) => prev.filter((name) => data.branches.some((b) => b.name === name && !b.current)))
      } catch (err) {
        setError(messageOf(err))
      } finally {
        setLoading(false)
      }
    },
    [project],
  )

  const mutations = useBranchMutations({
    project,
    baseBranch,
    checkedNames,
    setCheckedNames,
    setBatchBusy,
    setError,
    setOverview,
    onMutated,
    loadOverview,
  })
  const remoteActions = useBranchRemoteActions({ project, baseBranch, setBatchBusy, setError, onMutated, onNotifyBusy, loadOverview })
  const { setBatchResult, setSingleDeleteNotice } = mutations

  useEffect(() => {
    if (!open) return
    setActivePair(null)
    setOverlapDetail(null)
    setOverlapError(null)
    setMergeCheck(null)
    setTimelineSelected([])
    setCheckedNames([])
    setBatchResult(null)
    setSingleDeleteNotice(null)
    setBaseBranch('')
    setAuthorFilter('')
    setQuery('')
    loadOverview()
  }, [open, loadOverview, setBatchResult, setSingleDeleteNotice])

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  async function inspectPair(pair: BranchOverlapPair) {
    setActivePair(pair)
    setMergeCheck(null)
    setOverlapLoading(true)
    setOverlapError(null)
    try {
      setOverlapDetail(await api.fetchBranchOverlap(project, pair.branchA, pair.branchB, pair.overlapStart, pair.overlapEnd))
    } catch (err) {
      setOverlapDetail(null)
      setOverlapError(messageOf(err))
    } finally {
      setOverlapLoading(false)
    }
  }

  async function handleRunMergeCheck(branchA: string, branchB: string) {
    setMergeChecking(true)
    try {
      setMergeCheck(await api.checkBranchMerge(project, branchA, branchB))
    } catch (err) {
      setMergeCheck({ branchA, branchB, supported: false, canMerge: false, conflicts: [], message: messageOf(err) })
    } finally {
      setMergeChecking(false)
    }
  }

  function handleToggleTimelineBranch(name: string) {
    setTimelineSelected((prev) => {
      if (prev.includes(name)) return prev.filter((item) => item !== name)
      if (prev.length >= 2) return [prev[1], name]
      return [...prev, name]
    })
  }

  const keyword = query.trim().toLowerCase()
  const allBranches = overview?.branches ?? []
  const allAuthors = [...new Set(allBranches.flatMap((b) => b.authors.map((a) => a.name)))].toSorted((a, b) => a.localeCompare(b))
  const mergedNonCurrent = allBranches.filter((b) => b.isMerged && !b.current).map((b) => b.name)
  const goneNonCurrent = allBranches.filter((b) => b.upstreamGone && !b.current).map((b) => b.name)
  const filteredBranches = filterBranches(allBranches, filter, authorFilter, keyword)
  const visibleOverlaps = filterOverlaps(overview?.overlaps ?? [], includeDefaultOverlap, timelineSelected, keyword)

  return {
    tab,
    setTab,
    filter,
    setFilter,
    authorFilter,
    setAuthorFilter,
    baseBranch,
    setBaseBranch,
    timeWindow,
    setTimeWindow,
    query,
    setQuery,
    includeDefaultOverlap,
    setIncludeDefaultOverlap,
    timelineSelected,
    checkedNames,
    setCheckedNames,
    batchBusy,
    overview,
    loading,
    error,
    activePair,
    overlapDetail,
    overlapLoading,
    overlapError,
    mergeCheck,
    mergeChecking,
    keyword,
    allBranches,
    allAuthors,
    mergedNonCurrent,
    goneNonCurrent,
    filteredBranches,
    visibleOverlaps,
    loadOverview,
    inspectPair,
    handleRunMergeCheck,
    handleToggleTimelineBranch,
    ...mutations,
    ...remoteActions,
  }
}
