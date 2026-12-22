import { useEffect, useRef, useState } from 'react'
import type { BranchInfo, RepoStatus } from '../../types'
import './branch-shared.css'
import './BranchChipPopover.css'

interface BranchChipPopoverProps {
  status: RepoStatus | null
  branches: BranchInfo | null
  busy: boolean
  onSwitchBranch: (name: string) => void
  onCreateBranch: (name: string, from?: string) => void
  onOpenBranchManager: () => void
}

function remoteToLocalName(remote: string): string {
  const slash = remote.indexOf('/')
  return slash === -1 ? remote : remote.slice(slash + 1)
}

export default function BranchChipPopover({ status, branches, busy, onSwitchBranch, onCreateBranch, onOpenBranchManager }: BranchChipPopoverProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function close(event: Event) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: Event) {
      if ((event as globalThis.KeyboardEvent).key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const currentBranch = status?.branch ?? null
  const label = currentBranch ?? (status?.oid ? `HEAD (${status.oid.slice(0, 7)})` : '—')
  const keyword = query.trim().toLowerCase()
  const localOthers = (branches?.all ?? []).filter((name) => name !== currentBranch && (!keyword || name.toLowerCase().includes(keyword)))
  const remotes = (branches?.remotes ?? []).filter((name) => !keyword || name.toLowerCase().includes(keyword))

  return (
    <div className="popover-root" ref={rootRef}>
      <button
        type="button"
        className="chip chip-btn"
        onClick={() => setOpen((value) => !value)}
        disabled={!status}
        title="查看本地其他分支与远程分支"
      >
        {label}
      </button>

      {open ? (
        <div className="popover popover-left">
          <div className="popover-head">
            <span>
              分支列表 <span className="section-count">{(branches?.all.length ?? 0) + (branches?.remotes?.length ?? 0)}</span>
            </span>
            <button
              type="button"
              className="mini branch-manager-btn"
              onClick={() => {
                setOpen(false)
                onOpenBranchManager()
              }}
            >
              管理面板
            </button>
          </div>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索分支…" aria-label="搜索分支" />
          <div className="popover-list">
            <div className="popover-group-title">
              本地其他分支 <span>{localOthers.length}</span>
            </div>
            {localOthers.length === 0 ? (
              <p className="empty">暂无其他本地分支</p>
            ) : (
              localOthers.map((name) => (
                <div key={`local-${name}`} className="popover-row">
                  <button
                    type="button"
                    className="popover-link"
                    disabled={busy}
                    onClick={() => {
                      setOpen(false)
                      onSwitchBranch(name)
                    }}
                    title={`切换到 ${name}`}
                  >
                    {name}
                  </button>
                </div>
              ))
            )}

            <div className="popover-group-title">
              远程分支 <span>{remotes.length}</span>
            </div>
            {remotes.length === 0 ? (
              <p className="empty">暂无远程分支</p>
            ) : (
              remotes.map((name) => {
                const localName = remoteToLocalName(name)
                const localExists = (branches?.all ?? []).includes(localName)
                return (
                  <div key={`remote-${name}`} className="popover-row">
                    <button
                      type="button"
                      className="popover-link"
                      disabled={busy || (localExists && localName === currentBranch)}
                      onClick={() => {
                        setOpen(false)
                        if (localExists) onSwitchBranch(localName)
                        else onCreateBranch(localName, name)
                      }}
                      title={localExists ? `本地已存在 ${localName}，点击切换` : `基于 ${name} 创建并切换到 ${localName}`}
                    >
                      {name}
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
