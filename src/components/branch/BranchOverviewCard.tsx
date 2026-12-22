import { useState } from 'react'
import type { BranchCommitRef, BranchOverviewItem } from '../../types'
import { formatDurationSpan, formatRelativeTime, formatShortDateTime } from './branch-manager-format'
import { formatBytes } from '../StatusBar'
import './branch-shared.css'
import './BranchOverviewCard.css'

function BranchCommitBox({ label, commit, onInspectCommit }: { label: string; commit: BranchCommitRef; onInspectCommit: (hash: string) => void }) {
  const relative = formatRelativeTime(commit.date)
  return (
    <div className="bm-commit-box">
      <div className="bm-commit-label">{label}</div>
      <div className="bm-commit-main">
        <button type="button" className="bm-hash-btn" onClick={() => onInspectCommit(commit.hash)} title="查看此提交改动">
          <code>{commit.short}</code>
        </button>
        <span className="bm-commit-subject" title={commit.subject}>
          {commit.subject || '（无提交信息）'}
        </span>
      </div>
      <div className="bm-commit-sub">
        <span className="bm-commit-author" title={commit.author || '未知'}>
          {commit.author || '未知'}
        </span>
        <span className="bm-commit-time">
          <span>{formatShortDateTime(commit.date)}</span>
          {relative ? <span>({relative})</span> : null}
        </span>
      </div>
    </div>
  )
}

function BranchCardHeader({
  item,
  defaultBranch,
  busy,
  checked,
  onToggleCheck,
  onToggleEditDesc,
  onSwitch,
  onCompare,
  onDelete,
}: {
  item: BranchOverviewItem
  defaultBranch: string | null
  busy: boolean
  checked: boolean
  onToggleCheck: (name: string) => void
  onToggleEditDesc: () => void
  onSwitch: (name: string) => void
  onCompare: (base: string, head: string) => void
  onDelete: (name: string, force: boolean) => void
}) {
  const canCompare = Boolean(defaultBranch && defaultBranch !== item.name)
  return (
    <div className="bm-card-head">
      <div className="bm-card-title-row">
        <span className="bm-card-name-wrap">
          {item.current ? null : (
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onToggleCheck(item.name)}
              aria-label={`选择分支 ${item.name}`}
              title="勾选用于批量清理"
            />
          )}
          <strong className="bm-card-name">{item.name}</strong>
        </span>
        {item.current ? <span className="tag">当前</span> : null}
        {item.isDefault ? <span className="bm-badge is-default">基准</span> : null}
        {item.isMerged ? <span className="bm-badge is-merged">已合并</span> : null}
        {item.upstream ? (
          <span className={`bm-badge${item.upstreamGone ? ' is-gone' : ''}`} title={`上游：${item.upstream}`}>
            {item.upstream}
            {item.upstreamGone ? ' [gone]' : ''}
          </span>
        ) : null}
        {item.ahead > 0 ? <span className="branch-meta-ab is-ahead">↑{item.ahead}</span> : null}
        {item.behind > 0 ? <span className="branch-meta-ab is-behind">↓{item.behind}</span> : null}
      </div>
      <div className="bm-card-actions">
        <button type="button" className="mini" disabled={busy} onClick={onToggleEditDesc} title="编辑 Git 分支备注（branch.<name>.description）">
          备注
        </button>
        {item.current ? null : (
          <button type="button" className="mini" disabled={busy} onClick={() => onSwitch(item.name)}>
            切换
          </button>
        )}
        {canCompare && defaultBranch ? (
          <button type="button" className="mini" onClick={() => onCompare(defaultBranch, item.name)}>
            对比
          </button>
        ) : null}
        {item.current ? null : (
          <button
            type="button"
            className="mini danger-mini"
            disabled={busy}
            onClick={() => onDelete(item.name, !item.isMerged)}
            title={item.isMerged ? '安全删除分支 (-d)' : '强制删除未合并分支 (-D)'}
          >
            {item.isMerged ? '删除' : '强删'}
          </button>
        )}
      </div>
    </div>
  )
}

function formatDiskEstimate(item: BranchOverviewItem): { title: string; label: string } {
  if (item.estimatedBytes === null) return { title: '暂无法快速估算', label: '—' }
  if (item.estimatedShared) {
    return {
      title: '基准分支包含仓库共享对象（当前 .git 总大小）',
      label: `~${formatBytes(item.estimatedBytes)} (含共享)`,
    }
  }
  return {
    title: '该分支独有对象的快速磁盘占用预估（相对基准分支）',
    label: `~${formatBytes(item.estimatedBytes)}`,
  }
}

export function BranchOverviewCard({
  item,
  defaultBranch,
  busy,
  highlighted,
  checked,
  onToggleCheck,
  onSwitch,
  onCompare,
  onDelete,
  onSaveDescription,
  onInspectCommit,
}: {
  item: BranchOverviewItem
  defaultBranch: string | null
  busy: boolean
  highlighted: boolean
  checked: boolean
  onToggleCheck: (name: string) => void
  onSwitch: (name: string) => void
  onCompare: (base: string, head: string) => void
  onDelete: (name: string, force: boolean) => void
  onSaveDescription: (name: string, description: string) => void
  onInspectCommit: (hash: string) => void
}) {
  const [editingDesc, setEditingDesc] = useState(false)
  const [descDraft, setDescDraft] = useState(item.description)
  const disk = formatDiskEstimate(item)

  function submitDesc() {
    onSaveDescription(item.name, descDraft)
    setEditingDesc(false)
  }

  return (
    <article className={`bm-card${item.current ? ' is-current' : ''}${highlighted ? ' is-highlighted' : ''}${checked ? ' is-checked' : ''}`}>
      <BranchCardHeader
        item={item}
        defaultBranch={defaultBranch}
        busy={busy}
        checked={checked}
        onToggleCheck={onToggleCheck}
        onToggleEditDesc={() => {
          setDescDraft(item.description)
          setEditingDesc((v) => !v)
        }}
        onSwitch={onSwitch}
        onCompare={onCompare}
        onDelete={onDelete}
      />

      {editingDesc ? (
        <div className="bm-desc-edit">
          <input
            value={descDraft}
            onChange={(e) => setDescDraft(e.target.value)}
            placeholder="输入分支用途备注（留空保存将清除）"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitDesc()
              if (e.key === 'Escape') setEditingDesc(false)
            }}
          />
          <button type="button" className="mini" onClick={submitDesc} disabled={busy}>
            保存
          </button>
          <button type="button" className="mini" onClick={() => setEditingDesc(false)}>
            取消
          </button>
        </div>
      ) : item.description ? (
        <div className="bm-desc-text" title="Git 分支备注">
          {item.description}
        </div>
      ) : null}

      <div className="bm-commit-grid">
        <BranchCommitBox label="新建提交（首个提交）" commit={item.firstCommit} onInspectCommit={onInspectCommit} />
        <BranchCommitBox label="最新提交（最后提交）" commit={item.lastCommit} onInspectCommit={onInspectCommit} />
      </div>

      <div className="bm-card-foot">
        <span className="bm-foot-item">
          跨越时间 <strong>{formatDurationSpan(item.spanMs)}</strong>
        </span>
        <span className="bm-foot-item">
          提交数 <strong>{item.commitCount}</strong>
        </span>
        <span className="bm-foot-item bm-disk-estimate" title={disk.title}>
          占用预估 <strong>{disk.label}</strong>
        </span>
        <div className="bm-authors">
          <span className="bm-authors-label">提交人</span>
          {item.authors.slice(0, 4).map((author) => (
            <span key={author.name} className="bm-author-chip">
              {author.name} <small>{author.count}</small>
            </span>
          ))}
          {item.authors.length > 4 ? <span className="bm-author-chip">+{item.authors.length - 4}</span> : null}
        </div>
      </div>
    </article>
  )
}
