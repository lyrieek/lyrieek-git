import { useEffect, useMemo, useState } from 'react'
import * as api from './api'
import type { CommitStatusBarData } from './components/diff/CommitDiffPane'
import type { DiffFileStats, FileChange, FileLastCommit, RepoStatus } from './types'

function computeDiffDelta(diff: string, raw: boolean): { additions: number; deletions: number } | null {
  if (!diff) return null
  if (raw) {
    const lines = diff.split('\n')
    if (lines.length > 0 && lines.at(-1) === '') lines.pop()
    return { additions: lines.length, deletions: 0 }
  }
  let additions = 0
  let deletions = 0
  let inHunk = false
  for (const line of diff.split('\n')) {
    if (line.startsWith('@@ ')) {
      inHunk = true
      continue
    }
    if (!inHunk) continue
    if (line.startsWith('+')) additions++
    else if (line.startsWith('-')) deletions++
  }
  return { additions, deletions }
}

export function useDiffSelection(project: string, status: RepoStatus | null) {
  const [selected, setSelected] = useState<FileChange | null>(null)
  const [selectedCommitHash, setSelectedCommitHash] = useState('')
  const [diff, setDiff] = useState('')
  const [diffStats, setDiffStats] = useState<DiffFileStats | null>(null)
  const [selectedLine, setSelectedLine] = useState<number | null>(null)
  const [fileLastCommit, setFileLastCommit] = useState<FileLastCommit | null>(null)
  const [commitStatusBar, setCommitStatusBar] = useState<CommitStatusBarData | null>(null)
  const [raw, setRaw] = useState(false)
  const [diffLoading, setDiffLoading] = useState(false)

  useEffect(() => {
    if (!selected) return
    const next = status?.changes.find((change) => change.path === selected.path && change.staged === selected.staged)
    if (!next) setSelected(null)
    else if (next !== selected) setSelected(next)
  }, [status, selected])

  useEffect(() => {
    if (!selected) {
      setDiff('')
      setDiffStats(null)
      setSelectedLine(null)
      setFileLastCommit(null)
      setRaw(false)
    }
  }, [selected])

  useEffect(() => {
    if (!project || !selected || selectedCommitHash || selected.kind === 'untracked') {
      setFileLastCommit(null)
      return
    }
    let cancelled = false
    api
      .fetchFileLastCommit(project, selected.path)
      .then((res) => {
        if (!cancelled) setFileLastCommit(res)
      })
      .catch(() => {
        if (!cancelled) setFileLastCommit(null)
      })
    return () => {
      cancelled = true
    }
  }, [project, selected, selectedCommitHash])

  useEffect(() => {
    if (!selectedCommitHash) setCommitStatusBar(null)
  }, [selectedCommitHash])

  const diffDelta = useMemo(() => computeDiffDelta(diff, raw), [diff, raw])
  const rightStatus = selectedCommitHash ? commitStatusBar : selected ? { diffStats, diffDelta, selectedLine, fileLastCommit } : null

  return {
    selected,
    setSelected,
    selectedCommitHash,
    setSelectedCommitHash,
    diff,
    setDiff,
    diffStats,
    setDiffStats,
    selectedLine,
    setSelectedLine,
    commitStatusBar,
    setCommitStatusBar,
    raw,
    setRaw,
    diffLoading,
    setDiffLoading,
    rightStatus,
  }
}
