import { useEffect, useState } from 'react'
import * as api from '../../api'
import type { BranchCompareResult, BranchInfo } from '../../types'
import { messageOf } from '../../use-repo-data'
import './branch-shared.css'
import './BranchCompareModal.css'

interface BranchCompareModalProps {
  open: boolean
  project: string
  branches: BranchInfo | null
  initialBase?: string
  initialHead?: string
  onClose: () => void
  onSelectCommit?: (hash: string) => void
}

function BranchRefSelect({
  label,
  value,
  localBranches,
  remoteBranches,
  keyPrefix,
  onChange,
}: {
  label: string
  value: string
  localBranches: string[]
  remoteBranches: string[]
  keyPrefix: string
  onChange: (next: string) => void
}) {
  return (
    <label className="branch-compare-picker">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {localBranches.length > 0 ? (
          <optgroup label="本地分支">
            {localBranches.map((name) => (
              <option key={`${keyPrefix}-l-${name}`} value={name}>
                {name}
              </option>
            ))}
          </optgroup>
        ) : null}
        {remoteBranches.length > 0 ? (
          <optgroup label="远程分支">
            {remoteBranches.map((name) => (
              <option key={`${keyPrefix}-r-${name}`} value={name}>
                {name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
    </label>
  )
}

export default function BranchCompareModal({ open, project, branches, initialBase, initialHead, onClose, onSelectCommit }: BranchCompareModalProps) {
  const localBranches = branches?.all ?? []
  const remoteBranches = branches?.remotes ?? []
  const allRefs = [...localBranches, ...remoteBranches]

  const [base, setBase] = useState('')
  const [head, setHead] = useState('')
  const [result, setResult] = useState<BranchCompareResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const nextBase = initialBase || branches?.current || allRefs[0] || ''
    const nextHead = initialHead || allRefs.find((ref) => ref !== nextBase) || ''
    setBase(nextBase)
    setHead(nextHead)
    setResult(null)
    setError(null)
  }, [open, initialBase, initialHead, branches?.current])

  useEffect(() => {
    if (!open || !project || !base || !head || base === head) {
      setResult(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    api
      .compareBranches(project, base, head)
      .then((data) => {
        if (!cancelled) setResult(data)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(messageOf(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, project, base, head])

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel branch-compare-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <span className="modal-title">分支对比</span>
          <button type="button" className="mini bm-icon-btn" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <div className="branch-compare-controls">
          <BranchRefSelect
            label="基准 (base)"
            value={base}
            localBranches={localBranches}
            remoteBranches={remoteBranches}
            keyPrefix="cb"
            onChange={setBase}
          />
          <button
            type="button"
            className="mini"
            title="交换基准与目标分支"
            onClick={() => {
              const prevBase = base
              setBase(head)
              setHead(prevBase)
            }}
          >
            ⇄
          </button>
          <BranchRefSelect
            label="目标 (head)"
            value={head}
            localBranches={localBranches}
            remoteBranches={remoteBranches}
            keyPrefix="ch"
            onChange={setHead}
          />
        </div>

        <div className="branch-compare-body">
          {base === head ? <p className="empty">请选择两个不同的分支进行对比</p> : null}
          {loading ? <p className="empty">正在对比…</p> : null}
          {error ? <p className="branch-compare-error">{error}</p> : null}
          {!loading && !error && result ? (
            <>
              <div className="branch-compare-summary">
                <span>
                  <code>{result.head}</code> 相对 <code>{result.base}</code>
                </span>
                <span className="branch-meta-ab">领先 {result.ahead} 个提交</span>
                <span className="branch-meta-ab">落后 {result.behind} 个提交</span>
                <span className="branch-meta-ab">{result.files.length} 个变更文件</span>
              </div>

              <div className="branch-compare-grid">
                <section className="branch-compare-col">
                  <h4>提交差异 ({result.commits.length})</h4>
                  {result.commits.length === 0 ? (
                    <p className="empty">无独有提交</p>
                  ) : (
                    <div className="branch-compare-list">
                      {result.commits.map((commit) => (
                        <button
                          key={commit.hash}
                          type="button"
                          className="branch-compare-commit"
                          onClick={() => {
                            if (onSelectCommit) {
                              onSelectCommit(commit.hash)
                              onClose()
                            }
                          }}
                        >
                          <div className="commit-top">
                            <code>{commit.short}</code>
                            <span className="branch-compare-author">{commit.author}</span>
                          </div>
                          <div className="commit-subject">{commit.subject}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                <section className="branch-compare-col">
                  <h4>变更文件 ({result.files.length})</h4>
                  {result.files.length === 0 ? (
                    <p className="empty">无文件差异</p>
                  ) : (
                    <div className="branch-compare-list">
                      {result.files.map((file) => (
                        <div key={`${file.status}-${file.path}`} className="branch-compare-file">
                          <span className={`branch-file-status st-${file.status.toLowerCase()}`}>{file.status}</span>
                          <span className="path">{file.origPath ? `${file.origPath} → ${file.path}` : file.path}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
