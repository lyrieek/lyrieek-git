import { useState } from 'react'
import type { BranchInfo } from '../types'

interface BranchPanelProps {
  branches: BranchInfo | null
  searchQuery?: string
  busy: boolean
  onSwitch: (name: string) => void
  onCreate: (name: string) => void
  onDelete: (name: string) => void
}

export default function BranchPanel({ branches, searchQuery = '', busy, onSwitch, onCreate, onDelete }: BranchPanelProps) {
  const [draft, setDraft] = useState('')
  const query = searchQuery.trim().toLowerCase()
  const filteredBranches = branches?.all.filter((name) => !query || name.toLowerCase().includes(query)) ?? []

  function submit() {
    const name = draft.trim()
    if (!name) return
    onCreate(name)
    setDraft('')
  }

  return (
    <div className="panel">
      <div className="section-title">
        分支 <span>{query ? `${filteredBranches.length}/${branches?.all.length ?? 0}` : (branches?.all.length ?? 0)}</span>
      </div>
      <div className="branch-list">
        {filteredBranches.map((name) => (
          <div key={name} className={`row${name === branches?.current ? ' active' : ''}`}>
            <button type="button" className="row-path" onClick={() => onSwitch(name)} disabled={name === branches?.current || busy}>
              <span className="path">{name}</span>
            </button>
            {name === branches?.current ? (
              <span className="tag">当前</span>
            ) : (
              <button type="button" className="mini" onClick={() => onDelete(name)} disabled={busy} title="删除分支">
                ×
              </button>
            )}
          </div>
        ))}
        {branches && branches.all.length > 0 && filteredBranches.length === 0 ? <p className="empty">无匹配分支</p> : null}
      </div>
      <div className="create-row">
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="新分支名"
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit()
          }}
        />
        <button type="button" onClick={submit} disabled={busy || draft.trim() === ''}>
          创建
        </button>
      </div>
    </div>
  )
}
