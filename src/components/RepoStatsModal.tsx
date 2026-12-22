import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as api from '../api'
import type { RepoSize, RepoStats, RepoStatsBreakdownItem } from '../types'
import { messageOf } from '../use-repo-data'
import { formatBytes } from './StatusBar'
import './RepoStatsModal.css'

interface RepoStatsModalProps {
  open: boolean
  project: string
  repoSize: RepoSize | null
  onClose: () => void
}

type SortKey = 'lines' | 'files' | 'bytes'

const EXTENSION_LIMIT = 12
const DIRECTORY_LIMIT = 8
const LINE_COMPOSITION_LIMIT = 7
const LINE_COMPOSITION_COLORS = ['#7c3aed', '#0e95b3', '#f59e0b', '#10b981', '#ec4899', '#6366f1', '#f97316']

function formatNumber(value: number): string {
  return value.toLocaleString('zh-CN')
}

function formatPercent(part: number, total: number): string {
  if (total <= 0) return '—'
  return `${((part / total) * 100).toFixed(1)}%`
}

function formatGeneratedAt(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('zh-CN')
}

function CardIcon({ children }: { children: ReactNode }) {
  return (
    <span className="repo-stats-card-icon" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        width="17"
        height="17"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    </span>
  )
}

function BreakdownBar({ value, max }: { value: number; max: number }) {
  const width = max > 0 ? Math.max(value > 0 ? 2 : 0, (value / max) * 100) : 0
  return (
    <span className="repo-stats-bar" aria-hidden="true">
      <span className="repo-stats-bar-fill" style={{ width: `${width}%` }} />
    </span>
  )
}

function BreakdownList({
  items,
  limit,
  metric,
  total,
  formatValue,
  expanded,
  onToggleExpanded,
}: {
  items: RepoStatsBreakdownItem[]
  limit: number
  metric: SortKey
  total: number
  formatValue: (value: number) => string
  expanded: boolean
  onToggleExpanded: () => void
}) {
  const visible = expanded ? items : items.slice(0, limit)
  let max = 0
  for (const item of visible) {
    if (item[metric] > max) max = item[metric]
  }

  if (visible.length === 0) return <div className="repo-stats-empty">暂无数据</div>

  return (
    <>
      <div className="repo-stats-rows">
        {visible.map((item) => (
          <div key={item.key} className="repo-stats-row">
            <code className="repo-stats-row-key" title={item.key}>
              {item.key}
            </code>
            <BreakdownBar value={item[metric]} max={max} />
            <span className="repo-stats-row-values">
              <strong>{formatValue(item[metric])}</strong>
              <span className="repo-stats-row-sub">
                {item.lines > 0 ? `${formatNumber(item.lines)} 行 · ` : ''}
                {formatNumber(item.files)} 文件 · {formatBytes(item.bytes)} · {formatPercent(item[metric], total)}
              </span>
            </span>
          </div>
        ))}
      </div>
      {items.length > limit ? (
        <button type="button" className="repo-stats-expand-btn" onClick={onToggleExpanded}>
          {expanded ? '收起' : `展开全部 ${formatNumber(items.length)} 项`}
        </button>
      ) : null}
    </>
  )
}

function SummaryCards({ data, repoSize }: { data: RepoStats; repoSize: RepoSize | null }) {
  const avgLines = data.textFiles > 0 ? Math.round(data.totalLines / data.textFiles) : 0
  return (
    <div className="repo-stats-cards">
      <div className="repo-stats-card">
        <CardIcon>
          <path d="M6 2h9l5 5v15H6z" />
          <path d="M14 2v6h6" />
        </CardIcon>
        <div className="repo-stats-card-text">
          <span className="repo-stats-card-label">跟踪文件</span>
          <strong className="repo-stats-card-value">{formatNumber(data.totalFiles)}</strong>
          <span className="repo-stats-card-sub">
            文本 {formatNumber(data.textFiles)} · 二进制 {formatNumber(data.binaryFiles)}
            {data.missingFiles > 0 ? ` · 缺失 ${formatNumber(data.missingFiles)}` : ''}
          </span>
        </div>
      </div>
      <div className="repo-stats-card">
        <CardIcon>
          <path d="M4 6h16M4 12h16M4 18h10" />
        </CardIcon>
        <div className="repo-stats-card-text">
          <span className="repo-stats-card-label">总行数</span>
          <strong className="repo-stats-card-value">{formatNumber(data.totalLines)}</strong>
          <span className="repo-stats-card-sub">文本文件平均 {formatNumber(avgLines)} 行/文件</span>
        </div>
      </div>
      <div className="repo-stats-card">
        <CardIcon>
          <ellipse cx="12" cy="5.5" rx="8" ry="3" />
          <path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13" />
          <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
        </CardIcon>
        <div className="repo-stats-card-text">
          <span className="repo-stats-card-label">跟踪文件大小</span>
          <strong className="repo-stats-card-value">{formatBytes(data.totalBytes)}</strong>
          <span className="repo-stats-card-sub">
            {repoSize ? `占仓库总量 ${formatPercent(data.totalBytes, repoSize.totalBytes)}` : '仅统计已跟踪文件'}
          </span>
        </div>
      </div>
      <div className="repo-stats-card">
        <CardIcon>
          <rect x="3" y="3" width="8" height="8" rx="1.5" />
          <rect x="13" y="3" width="8" height="8" rx="1.5" />
          <rect x="3" y="13" width="8" height="8" rx="1.5" />
          <rect x="13" y="13" width="8" height="8" rx="1.5" />
        </CardIcon>
        <div className="repo-stats-card-text">
          <span className="repo-stats-card-label">扩展名种类</span>
          <strong className="repo-stats-card-value">{formatNumber(data.extensions.length)}</strong>
          <span className="repo-stats-card-sub">分布在 {formatNumber(data.directories.length)} 个顶层目录</span>
        </div>
      </div>
    </div>
  )
}

function VolumeSection({ repoSize }: { repoSize: RepoSize | null }) {
  const [hiddenLabels, setHiddenLabels] = useState<string[]>([])
  if (!repoSize || repoSize.totalBytes <= 0) return null
  const segments = [
    { label: '.git', bytes: repoSize.gitBytes, className: 'seg-git' },
    { label: '跟踪文件', bytes: repoSize.trackedBytes, className: 'seg-tracked' },
    { label: '未跟踪', bytes: repoSize.untrackedBytes, className: 'seg-untracked' },
    { label: '忽略文件', bytes: repoSize.ignoredBytes, className: 'seg-ignored' },
  ]
  const visibleSegments = segments.filter((segment) => !hiddenLabels.includes(segment.label))
  let visibleTotal = 0
  for (const segment of visibleSegments) visibleTotal += segment.bytes

  function toggleLabel(label: string) {
    setHiddenLabels((prev) => (prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]))
  }

  return (
    <section className="repo-stats-section">
      <div className="repo-stats-section-head">
        <h3 className="repo-stats-section-title">仓库体积构成</h3>
        {hiddenLabels.length > 0 ? <span className="repo-stats-muted">已按可见项计算 · 点击标签可恢复</span> : null}
      </div>
      <div
        className="repo-stats-volume-bar"
        role="img"
        aria-label={
          hiddenLabels.length > 0
            ? `当前显示 ${formatBytes(visibleTotal)}（仓库总大小 ${formatBytes(repoSize.totalBytes)}）`
            : `仓库总大小 ${formatBytes(repoSize.totalBytes)}`
        }
      >
        {visibleSegments.map((segment) => (
          <span
            key={segment.label}
            className={`repo-stats-volume-seg ${segment.className}`}
            style={{ width: `${visibleTotal > 0 ? (segment.bytes / visibleTotal) * 100 : 0}%` }}
            title={`${segment.label}：${formatBytes(segment.bytes)}`}
          />
        ))}
      </div>
      <div className="repo-stats-volume-legend">
        {segments.map((segment) => {
          const isHidden = hiddenLabels.includes(segment.label)
          return (
            <button
              key={segment.label}
              type="button"
              className={isHidden ? 'repo-stats-volume-item is-off' : 'repo-stats-volume-item'}
              aria-pressed={!isHidden}
              title={isHidden ? '点击恢复在构成条中显示' : '点击从构成条中隐藏'}
              onClick={() => toggleLabel(segment.label)}
            >
              <span className={`repo-stats-volume-dot ${segment.className}`} aria-hidden="true" />
              <span>{segment.label}</span>
              <strong>{formatBytes(segment.bytes)}</strong>
              <span className="repo-stats-muted">{formatPercent(segment.bytes, isHidden ? repoSize.totalBytes : visibleTotal)}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function LineCompositionSection({ data }: { data: RepoStats }) {
  const [hiddenIds, setHiddenIds] = useState<string[]>([])

  const withLines = data.extensions.filter((item) => item.lines > 0)
  const segments = withLines.slice(0, LINE_COMPOSITION_LIMIT).map((item, index) => ({
    id: item.key,
    label: item.key,
    lines: item.lines,
    color: LINE_COMPOSITION_COLORS[index % LINE_COMPOSITION_COLORS.length] ?? '#94a3b8',
  }))
  const rest = withLines.slice(LINE_COMPOSITION_LIMIT)
  if (rest.length > 0) {
    let otherLines = 0
    for (const item of rest) otherLines += item.lines
    segments.push({ id: '__other__', label: `其他 · ${rest.length} 种`, lines: otherLines, color: '#94a3b8' })
  }

  function toggleId(id: string) {
    setHiddenIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  if (segments.length === 0) {
    return (
      <section className="repo-stats-section">
        <h3 className="repo-stats-section-title">跟踪代码行数构成</h3>
        <p className="repo-stats-lines-empty">暂无可统计的行数（已跟踪文件均为二进制或空文件）</p>
      </section>
    )
  }

  const visibleSegments = segments.filter((segment) => !hiddenIds.includes(segment.id))
  let visibleTotal = 0
  for (const segment of visibleSegments) visibleTotal += segment.lines

  return (
    <section className="repo-stats-section">
      <div className="repo-stats-section-head">
        <h3 className="repo-stats-section-title">跟踪代码行数构成</h3>
        {hiddenIds.length > 0 ? <span className="repo-stats-muted">已按可见项计算 · 点击标签可恢复</span> : null}
      </div>
      <div
        className="repo-stats-volume-bar"
        role="img"
        aria-label={
          hiddenIds.length > 0
            ? `当前显示 ${formatNumber(visibleTotal)} 行（总行数 ${formatNumber(data.totalLines)}）`
            : `总行数 ${formatNumber(data.totalLines)}`
        }
      >
        {visibleSegments.map((segment) => (
          <span
            key={segment.id}
            className="repo-stats-volume-seg"
            style={{ width: `${visibleTotal > 0 ? (segment.lines / visibleTotal) * 100 : 0}%`, backgroundColor: segment.color }}
            title={`${segment.label}：${formatNumber(segment.lines)} 行`}
          />
        ))}
      </div>
      <div className="repo-stats-volume-legend">
        {segments.map((segment) => {
          const isHidden = hiddenIds.includes(segment.id)
          return (
            <button
              key={segment.id}
              type="button"
              className={isHidden ? 'repo-stats-volume-item is-off' : 'repo-stats-volume-item'}
              aria-pressed={!isHidden}
              title={isHidden ? '点击恢复在构成条中显示' : '点击从构成条中隐藏'}
              onClick={() => toggleId(segment.id)}
            >
              <span className="repo-stats-volume-dot" style={{ backgroundColor: segment.color }} aria-hidden="true" />
              <span>{segment.label}</span>
              <strong>{formatNumber(segment.lines)} 行</strong>
              <span className="repo-stats-muted">{formatPercent(segment.lines, isHidden ? data.totalLines : visibleTotal)}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function ExtensionSection({
  items,
  sortKey,
  onSortChange,
  trackedOnly,
  extLoading,
  onTrackedOnlyChange,
  expanded,
  onToggleExpanded,
}: {
  items: RepoStatsBreakdownItem[]
  sortKey: SortKey
  onSortChange: (key: SortKey) => void
  trackedOnly: boolean
  extLoading: boolean
  onTrackedOnlyChange: (checked: boolean) => void
  expanded: boolean
  onToggleExpanded: () => void
}) {
  const visibleItems = items.filter((item) => item.lines > 0)
  let metricTotal = 0
  for (const item of visibleItems) metricTotal += item[sortKey]
  const metricFormat = sortKey === 'bytes' ? formatBytes : formatNumber
  const tabs: { key: SortKey; label: string }[] = [
    { key: 'lines', label: '行数' },
    { key: 'files', label: '文件数' },
    { key: 'bytes', label: '大小' },
  ]
  return (
    <section className="repo-stats-section">
      <div className="repo-stats-section-head">
        <h3 className="repo-stats-section-title">按扩展名</h3>
        <div className="repo-stats-section-controls">
          <label className="check repo-stats-check">
            <input type="checkbox" checked={trackedOnly} disabled={extLoading} onChange={(event) => onTrackedOnlyChange(event.target.checked)} />
            <span>仅已跟踪文件</span>
          </label>
          <div className="modal-tabs repo-stats-sort" role="tablist" aria-label="排序方式">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={sortKey === tab.key}
                className={sortKey === tab.key ? 'active' : ''}
                onClick={() => onSortChange(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <BreakdownList
        items={visibleItems}
        limit={EXTENSION_LIMIT}
        metric={sortKey}
        total={metricTotal}
        formatValue={metricFormat}
        expanded={expanded}
        onToggleExpanded={onToggleExpanded}
      />
    </section>
  )
}

function LargestFilesSection({ files }: { files: RepoStats['largestFiles'] }) {
  if (files.length === 0) return null
  let max = 0
  for (const file of files) {
    if (file.bytes > max) max = file.bytes
  }
  return (
    <section className="repo-stats-section">
      <h3 className="repo-stats-section-title">最大文件 Top {files.length}</h3>
      <div className="repo-stats-rows">
        {files.map((file, index) => (
          <div key={file.path} className="repo-stats-largest-row">
            <span className="repo-stats-rank">{index + 1}</span>
            <div className="repo-stats-largest-main">
              <code className="repo-stats-largest-path" title={file.path}>
                {file.path}
              </code>
              <BreakdownBar value={file.bytes} max={max} />
            </div>
            <span className="repo-stats-row-values">
              <strong>{formatBytes(file.bytes)}</strong>
              <span className="repo-stats-row-sub">{file.lines === null ? '二进制' : `${formatNumber(file.lines)} 行`}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function RepoStatsModal({ open, project, repoSize, onClose }: RepoStatsModalProps) {
  const [data, setData] = useState<RepoStats | null>(null)
  const [allExtensions, setAllExtensions] = useState<RepoStatsBreakdownItem[] | null>(null)
  const [trackedOnly, setTrackedOnly] = useState(true)
  const [extLoading, setExtLoading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<SortKey>('lines')
  const [extExpanded, setExtExpanded] = useState(false)
  const [dirExpanded, setDirExpanded] = useState(false)
  const requestIdRef = useRef(0)
  const extRequestIdRef = useRef(0)
  const trackedOnlyRef = useRef(trackedOnly)
  trackedOnlyRef.current = trackedOnly

  const loadAllExtensions = useCallback(async () => {
    if (!project) return
    const extRequestId = ++extRequestIdRef.current
    setExtLoading(true)
    try {
      const result = await api.fetchRepoStats(project, false)
      if (extRequestIdRef.current === extRequestId) setAllExtensions(result.extensions)
    } catch {
      if (extRequestIdRef.current === extRequestId) setTrackedOnly(true)
    } finally {
      if (extRequestIdRef.current === extRequestId) setExtLoading(false)
    }
  }, [project])

  const load = useCallback(async () => {
    if (!project) return
    const requestId = ++requestIdRef.current
    extRequestIdRef.current++
    setLoading(true)
    setError(null)
    setAllExtensions(null)
    try {
      const result = await api.fetchRepoStats(project, true)
      if (requestIdRef.current === requestId) {
        setData(result)
        if (!trackedOnlyRef.current) loadAllExtensions()
      }
    } catch (err) {
      if (requestIdRef.current === requestId) setError(messageOf(err))
    } finally {
      if (requestIdRef.current === requestId) setLoading(false)
    }
  }, [project, loadAllExtensions])

  const handleTrackedOnlyChange = useCallback(
    (checked: boolean) => {
      setTrackedOnly(checked)
      if (!checked && !allExtensions) {
        loadAllExtensions()
      }
    },
    [allExtensions, loadAllExtensions],
  )

  useEffect(() => {
    if (!open) return
    setExtExpanded(false)
    setDirExpanded(false)
    load()
  }, [open, load])

  useEffect(() => {
    if (!open) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    globalThis.addEventListener('keydown', handleKeyDown)
    return () => globalThis.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  const sortedExtensions = useMemo(() => {
    const source = trackedOnly ? data?.extensions : (allExtensions ?? data?.extensions)
    if (!source) return []
    return source.toSorted((a, b) => {
      if (b[sortKey] !== a[sortKey]) return b[sortKey] - a[sortKey]
      if (b.lines !== a.lines) return b.lines - a.lines
      return b.bytes - a.bytes
    })
  }, [data, allExtensions, trackedOnly, sortKey])

  if (!open) return null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel repo-stats-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="仓库统计"
        aria-busy={loading}
      >
        <div className="modal-head">
          <span className="modal-title">仓库统计</span>
          <span className="repo-stats-project" title={project}>
            {project}
          </span>
          <div className="settings-head-actions">
            <button type="button" className="settings-mini-btn" onClick={() => load()} disabled={loading || !project}>
              {loading ? '统计中…' : '重新统计'}
            </button>
            <button type="button" className="settings-mini-btn" onClick={onClose}>
              关闭
            </button>
          </div>
        </div>

        <div className="repo-stats-body">
          {loading && !data ? (
            <div className="repo-stats-loading">
              <span className="repo-stats-spinner" aria-hidden="true" />
              <span>正在通过 git ls-files 统计已跟踪文件…</span>
            </div>
          ) : error && !data ? (
            <div className="repo-stats-error" role="alert">
              <p>统计失败：{error}</p>
              <button type="button" className="primary-btn settings-mini-btn" onClick={() => load()}>
                重新统计
              </button>
            </div>
          ) : data ? (
            <div className={loading ? 'repo-stats-content is-refreshing' : 'repo-stats-content'}>
              {data.totalFiles === 0 ? (
                <div className="repo-stats-empty repo-stats-empty-lg">
                  暂无已跟踪文件
                  <span>将文件加入 Git 跟踪（git add）后即可统计行数与数量</span>
                </div>
              ) : (
                <>
                  <SummaryCards data={data} repoSize={repoSize} />

                  <VolumeSection repoSize={repoSize} />

                  <LineCompositionSection key={data.generatedAt} data={data} />

                  <ExtensionSection
                    items={sortedExtensions}
                    sortKey={sortKey}
                    onSortChange={setSortKey}
                    trackedOnly={trackedOnly}
                    extLoading={extLoading}
                    onTrackedOnlyChange={handleTrackedOnlyChange}
                    expanded={extExpanded}
                    onToggleExpanded={() => setExtExpanded((prev) => !prev)}
                  />

                  <section className="repo-stats-section">
                    <h3 className="repo-stats-section-title">按顶层目录</h3>
                    <BreakdownList
                      items={data.directories}
                      limit={DIRECTORY_LIMIT}
                      metric="lines"
                      total={data.totalLines}
                      formatValue={formatNumber}
                      expanded={dirExpanded}
                      onToggleExpanded={() => setDirExpanded((prev) => !prev)}
                    />
                  </section>

                  <LargestFilesSection files={data.largestFiles} />

                  <p className="repo-stats-footnote">
                    基于 <code>git ls-files --cached</code> 统计 · 二进制文件不计入行数
                    {data.missingFiles > 0 ? ` · ${formatNumber(data.missingFiles)} 个已删除/缺失文件未计入大小与行数` : ''} · 生成于{' '}
                    {formatGeneratedAt(data.generatedAt)}
                  </p>
                </>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
