import { useState } from 'react'
import Tooltip, { type TooltipItem } from './Tooltip'
import type { StashEntry } from '../types'
import './StashPanel.css'

interface StashPanelProps {
  stashes: StashEntry[]
  busy: boolean
  onPush: (message: string) => void
  onApply: (ref: string) => void
  onPop: (ref: string) => void
  onDrop: (ref: string) => void
}

export default function StashPanel({ stashes, busy, onPush, onApply, onPop, onDrop }: StashPanelProps) {
  const [message, setMessage] = useState('')
  const pushMessage = message.trim() || 'wip'

  return (
    <div className="panel">
      <div className="create-row">
        <input value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Stash message…" disabled={busy} />
        <Tooltip
          item={{
            title: '暂存（Stash）',
            description: (
              <>
                将当前工作区改动打包成 <strong>一次新的 stash</strong>，<em>不会清空工作区</em>。之后可用 <strong>Pop</strong> 或{' '}
                <strong>Apply</strong> 恢复。
              </>
            ),
            command: `git stash push -m ${JSON.stringify(pushMessage)}`,
          }}
        >
          <button type="button" className="primary" onClick={() => onPush(pushMessage)} disabled={busy}>
            Push
          </button>
        </Tooltip>
      </div>
      {stashes.length === 0 ? <p className="empty">暂无 stash</p> : null}
      {stashes.length > 0 ? (
        <div className="stash-list">
          {stashes.map((stash) => {
            const applyItem: TooltipItem = {
              title: '应用 Stash',
              description: (
                <>
                  将 stash <code>{stash.ref}</code> 中的改动应用到当前工作区，<strong>冲突时不会自动合并</strong>。
                </>
              ),
              command: `git stash apply ${stash.ref}`,
            }
            const popItem: TooltipItem = {
              title: '弹出 Stash',
              description: (
                <>
                  将 stash <code>{stash.ref}</code> 中的改动应用并<strong>删除该 stash</strong>，冲突时不会自动合并。
                </>
              ),
              command: `git stash pop ${stash.ref}`,
            }
            const dropItem: TooltipItem = {
              title: '删除 Stash',
              description: (
                <>
                  仅 <strong>删除本地 stash</strong>，不会恢复或修改工作区改动。
                </>
              ),
              command: `git stash drop ${stash.ref}`,
            }
            return (
              <div key={stash.ref} className="row">
                <div className="row-path" title={stash.message}>
                  <span className="path">{stash.message}</span>
                </div>
                <Tooltip item={applyItem}>
                  <button type="button" className="mini" onClick={() => onApply(stash.ref)} disabled={busy} title="Apply">
                    ↩
                  </button>
                </Tooltip>
                <Tooltip item={popItem}>
                  <button type="button" className="mini" onClick={() => onPop(stash.ref)} disabled={busy} title="Pop">
                    ⇪
                  </button>
                </Tooltip>
                <Tooltip item={dropItem}>
                  <button type="button" className="mini" onClick={() => onDrop(stash.ref)} disabled={busy} title="Drop">
                    ✕
                  </button>
                </Tooltip>
              </div>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
