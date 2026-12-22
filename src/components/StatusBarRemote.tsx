import { useEffect, useRef, useState } from 'react'
import * as api from '../api'
import type { RepoStatus } from '../types'
import { messageOf } from '../use-repo-data'
import { FetchIcon, forceItem, PullIcon, PushIcon } from './Toolbar'
import Tooltip from './Tooltip'
import './StatusBarRemote.css'

interface StatusBarRemoteProps {
  project: string
  status: RepoStatus
  remotes: api.RemoteInfo[]
  busy: boolean
  onFetch: () => void
  onPull: () => void
  onPush: () => void
  force: boolean
  onForce: (value: boolean) => void
  onRemoteAdded: () => void
}

const HTTP_RE = /^https?:\/\//iu
const SSH_RE = /^(?:ssh:\/\/|[A-Za-z0-9._-]+@[^:/\s]+:)/iu

function getRemoteProtocol(url: string): 'ssh' | 'http' | 'other' {
  const trimmed = url.trim()
  if (HTTP_RE.test(trimmed)) return 'http'
  if (SSH_RE.test(trimmed)) return 'ssh'
  return 'other'
}

function CloudIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="statusbar-remote-icon">
      <path
        d="M5.5 15.5h9.2a3.3 3.3 0 0 0 .5-6.56A4.8 4.8 0 0 0 6 7.5a3.7 3.7 0 0 0-.5 8Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="statusbar-remote-plus">
      <path d="M8 3.2v9.6M3.2 8h9.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function SshIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="remote-proto-icon ssh">
      <circle cx="7" cy="10" r="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 10h7M14.5 10v2.5M17 10v2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function HttpIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="remote-proto-icon http">
      <circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <ellipse cx="10" cy="10" rx="3.2" ry="6.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M3.8 10h12.4M5 6.8h10M5 13.2h10" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  )
}

function OtherProtocolIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="remote-proto-icon">
      <path
        d="M8.5 11.5 11.5 8.5M7 9l-1.5 1.5a2.8 2.8 0 0 0 4 4L11 13M13 11l1.5-1.5a2.8 2.8 0 0 0-4-4L9 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

function EditIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M11.6 2.6a1.4 1.4 0 0 1 2 2L5.8 12.4l-2.8.6.6-2.8 8-7.6Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

function RemoteProtocolIcon({ url }: { url: string }) {
  const proto = getRemoteProtocol(url)
  if (proto === 'ssh') return <SshIcon />
  if (proto === 'http') return <HttpIcon />
  return <OtherProtocolIcon />
}

function AddRemoteControl({ project, onRemoteAdded }: { project: string; onRemoteAdded: () => void }) {
  const [addOpen, setAddOpen] = useState(false)
  const [urlInput, setUrlInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!addOpen) return
    inputRef.current?.focus()
    function onOutside(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setAddOpen(false)
        setError(null)
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setAddOpen(false)
        setError(null)
      }
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [addOpen])

  async function handleSaveRemote() {
    const trimmed = urlInput.trim()
    if (!trimmed || !project) return
    setSaving(true)
    setError(null)
    try {
      await api.addRemote(project, trimmed)
      setUrlInput('')
      setAddOpen(false)
      onRemoteAdded()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="statusbar-remote" ref={rootRef}>
      <button
        type="button"
        className="chip muted statusbar-remote-trigger add-only"
        onClick={() => {
          setError(null)
          setAddOpen((prev) => !prev)
        }}
        aria-expanded={addOpen}
        title="添加远程仓库"
        aria-label="添加远程仓库"
      >
        <CloudIcon />
        <PlusIcon />
      </button>

      {addOpen ? (
        <div className="statusbar-remote-popover statusbar-remote-add-popover" role="dialog" aria-label="添加远程仓库">
          <form
            className="statusbar-remote-add-form"
            onSubmit={(event) => {
              event.preventDefault()
              handleSaveRemote()
            }}
          >
            <input
              ref={inputRef}
              value={urlInput}
              onChange={(event) => setUrlInput(event.target.value)}
              placeholder="请粘贴 URL"
              disabled={saving}
              aria-label="远程仓库 URL"
            />
            {error ? <div className="statusbar-remote-error">{error}</div> : null}
            <div className="statusbar-remote-add-actions">
              <button
                type="button"
                onClick={() => {
                  setAddOpen(false)
                  setUrlInput('')
                  setError(null)
                }}
                disabled={saving}
              >
                取消
              </button>
              <button type="submit" className="primary" disabled={saving || urlInput.trim() === ''}>
                {saving ? '保存中…' : '保存'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  )
}

function RemoteForm({
  initialName,
  initialUrl,
  namePlaceholder,
  saving,
  onSave,
  onCancel,
}: {
  initialName: string
  initialUrl: string
  namePlaceholder: string
  saving: boolean
  onSave: (name: string, url: string) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(initialName)
  const [url, setUrl] = useState(initialUrl)

  return (
    <form
      className="statusbar-remote-inline-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(name, url)
      }}
    >
      <div className="statusbar-remote-inline-fields">
        <input
          className="statusbar-remote-input-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={namePlaceholder}
          disabled={saving}
          aria-label="Remote 名称"
        />
        <input
          className="statusbar-remote-input-url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="请粘贴 URL"
          disabled={saving}
          autoFocus
          aria-label="Remote URL"
        />
      </div>
      <div className="statusbar-remote-add-actions">
        <button type="button" onClick={onCancel} disabled={saving}>
          取消
        </button>
        <button type="submit" className="primary" disabled={saving || name.trim() === '' || url.trim() === ''}>
          {saving ? '保存中…' : '保存'}
        </button>
      </div>
    </form>
  )
}

interface RemoteSyncActionsProps {
  disabled: boolean
  force: boolean
  onClosePopover: () => void
  onFetch: () => void
  onPull: () => void
  onPush: () => void
  onForce: (value: boolean) => void
}

function RemoteSyncActions({ disabled, force, onClosePopover, onFetch, onPull, onPush, onForce }: RemoteSyncActionsProps) {
  function trigger(action: () => void) {
    onClosePopover()
    action()
  }

  return (
    <div className="statusbar-remote-actions">
      <button type="button" className="statusbar-remote-btn statusbar-fetch-btn" onClick={() => trigger(onFetch)} disabled={disabled}>
        <FetchIcon />
        <span>Fetch</span>
      </button>
      <button type="button" className="statusbar-remote-btn" onClick={() => trigger(onPull)} disabled={disabled}>
        <PullIcon />
        <span>Pull</span>
      </button>
      <button type="button" className="statusbar-remote-btn" onClick={() => trigger(onPush)} disabled={disabled}>
        <PushIcon />
        <span>Push</span>
      </button>
      <Tooltip item={forceItem} side="top" className="force-tooltip">
        <label className="check force-check statusbar-force-check">
          <input type="checkbox" checked={force} onChange={(event) => onForce(event.target.checked)} />
          <strong>force</strong>
        </label>
      </Tooltip>
    </div>
  )
}

interface RemoteListSectionProps {
  remotes: api.RemoteInfo[]
  adding: boolean
  editingName: string | null
  saving: boolean
  error: string | null
  onToggleAdd: () => void
  onStartEdit: (name: string) => void
  onCancelForm: () => void
  onAdd: (name: string, url: string) => void
  onSaveEdit: (oldName: string, nextName: string, nextUrl: string) => void
  onRemove: (name: string) => void
}

function RemoteListSection({
  remotes,
  adding,
  editingName,
  saving,
  error,
  onToggleAdd,
  onStartEdit,
  onCancelForm,
  onAdd,
  onSaveEdit,
  onRemove,
}: RemoteListSectionProps) {
  const visibleRemotes = remotes.slice(0, 5)

  return (
    <>
      <div className="statusbar-remote-section-head">
        <span>远程仓库 ({remotes.length})</span>
        <button type="button" className="statusbar-remote-add-btn" onClick={onToggleAdd} disabled={saving}>
          {adding ? '收起' : '+ 添加'}
        </button>
      </div>

      {error ? <div className="statusbar-remote-error">{error}</div> : null}

      {adding ? (
        <RemoteForm
          initialName={remotes.some((r) => r.name === 'origin') ? 'upstream' : 'origin'}
          initialUrl=""
          namePlaceholder="名称"
          saving={saving}
          onSave={onAdd}
          onCancel={onCancelForm}
        />
      ) : null}

      <div className="statusbar-remote-list">
        {visibleRemotes.map((remote) => {
          const url = remote.fetchUrl || remote.pushUrl
          if (editingName === remote.name) {
            return (
              <RemoteForm
                key={remote.name}
                initialName={remote.name}
                initialUrl={url}
                namePlaceholder="名称"
                saving={saving}
                onSave={(nextName, nextUrl) => onSaveEdit(remote.name, nextName, nextUrl)}
                onCancel={onCancelForm}
              />
            )
          }
          return (
            <div key={remote.name} className="statusbar-remote-item" title={`${remote.name}: ${url}`}>
              <RemoteProtocolIcon url={url} />
              <span className="statusbar-remote-name">{remote.name}</span>
              <span className="statusbar-remote-url">{url}</span>
              <div className="statusbar-remote-row-actions">
                <button
                  type="button"
                  className="statusbar-remote-icon-btn"
                  onClick={() => onStartEdit(remote.name)}
                  disabled={saving}
                  title={`编辑 ${remote.name}`}
                  aria-label={`编辑 ${remote.name}`}
                >
                  <EditIcon />
                </button>
                <button
                  type="button"
                  className="statusbar-remote-icon-btn danger"
                  onClick={() => onRemove(remote.name)}
                  disabled={saving}
                  title={`删除 ${remote.name}`}
                  aria-label={`删除 ${remote.name}`}
                >
                  ✕
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

function RemoteSyncControl({
  project,
  status,
  remotes,
  busy,
  onFetch,
  onPull,
  onPush,
  force,
  onForce,
  onRemoteChanged,
}: {
  project: string
  status: RepoStatus
  remotes: api.RemoteInfo[]
  busy: boolean
  onFetch: () => void
  onPull: () => void
  onPush: () => void
  force: boolean
  onForce: (value: boolean) => void
  onRemoteChanged: () => void
}) {
  const [hoverOpen, setHoverOpen] = useState(false)
  const [editingName, setEditingName] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null)

  const pinned = editingName !== null || adding

  function cancelClose() {
    if (closeTimerRef.current !== null) {
      globalThis.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }

  function scheduleClose() {
    if (pinned) return
    cancelClose()
    closeTimerRef.current = globalThis.setTimeout(() => {
      setHoverOpen(false)
      setError(null)
      closeTimerRef.current = null
    }, 160)
  }

  useEffect(() => {
    return () => cancelClose()
  }, [])

  useEffect(() => {
    if (!pinned) return
    function onOutside(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setEditingName(null)
        setAdding(false)
        setError(null)
        setHoverOpen(false)
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setEditingName(null)
        setAdding(false)
        setError(null)
      }
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [pinned])

  async function runRemoteMutation(action: () => Promise<unknown>, onSuccess?: () => void) {
    setSaving(true)
    setError(null)
    try {
      await action()
      onSuccess?.()
      onRemoteChanged()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setSaving(false)
    }
  }

  function handleSaveEdit(oldName: string, nextName: string, nextUrl: string) {
    return runRemoteMutation(
      () => api.updateRemote(project, oldName, nextUrl.trim(), nextName.trim()),
      () => setEditingName(null),
    )
  }

  function handleAdd(name: string, url: string) {
    return runRemoteMutation(
      () => api.addRemote(project, url.trim(), name.trim()),
      () => setAdding(false),
    )
  }

  function handleRemove(name: string) {
    return runRemoteMutation(
      () => api.removeRemote(project, name),
      () => {
        if (editingName === name) setEditingName(null)
      },
    )
  }

  function cancelForm() {
    setAdding(false)
    setEditingName(null)
    setError(null)
  }

  return (
    <div
      className="statusbar-remote"
      ref={rootRef}
      onMouseEnter={() => {
        cancelClose()
        setHoverOpen(true)
      }}
      onMouseLeave={scheduleClose}
    >
      <button type="button" className="chip muted statusbar-remote-trigger" aria-expanded={hoverOpen}>
        <CloudIcon />
        <span>
          ↑{status.ahead} ↓{status.behind}
        </span>
      </button>

      {hoverOpen ? (
        <div className="statusbar-remote-popover" role="region" aria-label="远程仓库操作">
          <RemoteSyncActions
            disabled={busy || saving}
            force={force}
            onClosePopover={() => setHoverOpen(false)}
            onFetch={onFetch}
            onPull={onPull}
            onPush={onPush}
            onForce={onForce}
          />
          <RemoteListSection
            remotes={remotes}
            adding={adding}
            editingName={editingName}
            saving={saving}
            error={error}
            onToggleAdd={() => {
              setEditingName(null)
              setError(null)
              setAdding((prev) => !prev)
            }}
            onStartEdit={(name) => {
              setAdding(false)
              setError(null)
              setEditingName(name)
            }}
            onCancelForm={cancelForm}
            onAdd={handleAdd}
            onSaveEdit={handleSaveEdit}
            onRemove={handleRemove}
          />
        </div>
      ) : null}
    </div>
  )
}

export default function StatusBarRemote({
  project,
  status,
  remotes,
  busy,
  onFetch,
  onPull,
  onPush,
  force,
  onForce,
  onRemoteAdded,
}: StatusBarRemoteProps) {
  if (remotes.length === 0) {
    return <AddRemoteControl project={project} onRemoteAdded={onRemoteAdded} />
  }
  return (
    <RemoteSyncControl
      project={project}
      status={status}
      remotes={remotes}
      busy={busy}
      onFetch={onFetch}
      onPull={onPull}
      onPush={onPush}
      force={force}
      onForce={onForce}
      onRemoteChanged={onRemoteAdded}
    />
  )
}
