import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from '../api'
import type { ConfigGroup, ConfigGroupsResult, ConfigScope, GitEnvEntry } from '../types'
import { messageOf } from '../use-repo-data'
import { useUiSettings } from '../use-ui-settings'
import SshGpgSettingsSection from './SshGpgSettingsSection'
import UiSettingsSection from './UiSettingsSection'
import './SettingsModal.css'

type SettingsTab = 'config' | 'env' | 'ssh' | 'ui'

interface SettingsModalProps {
  open: boolean
  project: string
  platform?: string
  onClose: () => void
}

function getFileManagerLabel(platform?: string): string {
  if (platform === 'win32') return '在 Explorer 中打开'
  if (platform === 'darwin') return '在 Finder 中打开'
  return '在文件管理器中打开'
}

function FolderOpenIcon() {
  return (
    <svg viewBox="0 0 20 20" width="13" height="13" aria-hidden="true">
      <path
        d="M2.5 5.5A1.5 1.5 0 0 1 4 4h3.4l1.5 1.6H16a1.5 1.5 0 0 1 1.5 1.5v7.4A1.5 1.5 0 0 1 16 16H4a1.5 1.5 0 0 1-1.5-1.5v-9Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  )
}

interface ConfigGroupSectionProps {
  title: string
  scope: ConfigScope
  group: ConfigGroup
  filter: string
  openLabel: string
  busy: boolean
  onOpenInExplorer: (scope: ConfigScope) => void
  onSaveEntry: (scope: ConfigScope, key: string, value: string) => Promise<void>
  onDeleteEntry: (scope: ConfigScope, key: string) => Promise<void>
}

function ConfigGroupSection({ title, scope, group, filter, openLabel, busy, onOpenInExplorer, onSaveEntry, onDeleteEntry }: ConfigGroupSectionProps) {
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editingValue, setEditingValue] = useState('')
  const [adding, setAdding] = useState(false)
  const [newKey, setNewKey] = useState('')
  const [newValue, setNewValue] = useState('')

  const entries = useMemo(() => {
    const keyword = filter.trim().toLowerCase()
    const list = Object.entries(group.entries)
    if (!keyword) return list
    return list.filter(([key, value]) => key.toLowerCase().includes(keyword) || value.toLowerCase().includes(keyword))
  }, [group.entries, filter])

  const totalCount = Object.keys(group.entries).length

  async function handleCommitEdit(key: string) {
    await onSaveEntry(scope, key, editingValue)
    setEditingKey(null)
  }

  async function handleCommitAdd() {
    const trimmedKey = newKey.trim()
    if (!trimmedKey) return
    await onSaveEntry(scope, trimmedKey, newValue)
    setNewKey('')
    setNewValue('')
    setAdding(false)
  }

  return (
    <section className="settings-group">
      <div className="settings-group-head">
        <div className="settings-group-title-wrap">
          <h3 className="settings-group-title">{title}</h3>
          <span className="settings-group-count">{totalCount}</span>
          <span className="settings-group-path" title={group.path}>
            {group.path}
          </span>
        </div>
        <div className="settings-group-actions">
          <button
            type="button"
            className="settings-mini-btn"
            onClick={() => {
              setAdding((prev) => !prev)
              setEditingKey(null)
            }}
            disabled={busy}
            title={`在${title}中新增参数`}
          >
            {adding ? '取消新增' : '+ 新增'}
          </button>
          <button type="button" className="settings-mini-btn" onClick={() => onOpenInExplorer(scope)} disabled={busy} title={group.path}>
            <FolderOpenIcon />
            <span>{openLabel}</span>
          </button>
        </div>
      </div>

      {adding ? (
        <div className="settings-add-row">
          <input
            type="text"
            className="settings-input"
            placeholder="参数名，如 user.name"
            value={newKey}
            onChange={(event) => setNewKey(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleCommitAdd()
              if (event.key === 'Escape') setAdding(false)
            }}
            disabled={busy}
            autoFocus
          />
          <input
            type="text"
            className="settings-input"
            placeholder="参数值"
            value={newValue}
            onChange={(event) => setNewValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleCommitAdd()
              if (event.key === 'Escape') setAdding(false)
            }}
            disabled={busy}
          />
          <button type="button" className="primary-btn settings-mini-btn" onClick={handleCommitAdd} disabled={busy || !newKey.trim()}>
            保存
          </button>
        </div>
      ) : null}

      {entries.length === 0 ? (
        <div className="settings-empty">{totalCount === 0 ? '暂无配置参数' : '没有匹配的参数'}</div>
      ) : (
        <div className="settings-table">
          {entries.map(([key, value]) => {
            const isEditing = editingKey === key
            return (
              <div key={key} className="settings-row">
                <code className="settings-key" title={key}>
                  {key}
                </code>
                {isEditing ? (
                  <div className="settings-edit-cell">
                    <input
                      type="text"
                      className="settings-input"
                      value={editingValue}
                      onChange={(event) => setEditingValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') handleCommitEdit(key)
                        if (event.key === 'Escape') setEditingKey(null)
                      }}
                      disabled={busy}
                      autoFocus
                    />
                    <button type="button" className="primary-btn settings-mini-btn" onClick={() => handleCommitEdit(key)} disabled={busy}>
                      保存
                    </button>
                    <button type="button" className="settings-mini-btn" onClick={() => setEditingKey(null)} disabled={busy}>
                      取消
                    </button>
                  </div>
                ) : (
                  <div className="settings-value-cell">
                    <code className="settings-value" title={value}>
                      {value || '""'}
                    </code>
                    <div className="settings-row-actions">
                      <button
                        type="button"
                        className="settings-mini-btn"
                        onClick={() => {
                          setEditingKey(key)
                          setEditingValue(value)
                          setAdding(false)
                        }}
                        disabled={busy}
                      >
                        编辑
                      </button>
                      <button type="button" className="settings-mini-btn danger" onClick={() => onDeleteEntry(scope, key)} disabled={busy}>
                        删除
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

function EnvVarSection({
  items,
  filter,
  busy,
  onSetEnv,
  onUnsetEnv,
}: {
  items: GitEnvEntry[]
  filter: string
  busy: boolean
  onSetEnv: (key: string, value: string) => Promise<void>
  onUnsetEnv: (key: string) => Promise<void>
}) {
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editingValue, setEditingValue] = useState('')
  const [adding, setAdding] = useState(false)
  const [newKey, setNewKey] = useState('')
  const [newValue, setNewValue] = useState('')

  const filtered = useMemo(() => {
    const keyword = filter.trim().toLowerCase()
    if (!keyword) return items
    return items.filter(
      (item) =>
        item.key.toLowerCase().includes(keyword) || item.value.toLowerCase().includes(keyword) || item.description.toLowerCase().includes(keyword),
    )
  }, [items, filter])

  const setCount = useMemo(() => items.filter((item) => item.isSet).length, [items])

  async function handleCommitEdit(key: string) {
    await onSetEnv(key, editingValue)
    setEditingKey(null)
  }

  async function handleCommitAdd() {
    const trimmedKey = newKey.trim()
    if (!trimmedKey) return
    await onSetEnv(trimmedKey, newValue)
    setNewKey('')
    setNewValue('')
    setAdding(false)
  }

  return (
    <section className="settings-group">
      <div className="settings-group-head">
        <div className="settings-group-title-wrap">
          <h3 className="settings-group-title">Git 环境变量</h3>
          <span className="settings-group-count" title="已显式设置的环境变量数量">
            {setCount} / {items.length}
          </span>
          <span className="settings-group-path">灰色斜体为默认值，黑色加粗为已显式设置值（仅作用于当前服务进程）</span>
        </div>
        <div className="settings-group-actions">
          <button
            type="button"
            className="settings-mini-btn"
            onClick={() => {
              setAdding((prev) => !prev)
              setEditingKey(null)
            }}
            disabled={busy}
          >
            {adding ? '取消新增' : '+ 新增'}
          </button>
        </div>
      </div>

      {adding ? (
        <div className="settings-add-row">
          <input
            type="text"
            className="settings-input"
            placeholder="变量名，如 GIT_TRACE"
            value={newKey}
            onChange={(event) => setNewKey(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleCommitAdd()
              if (event.key === 'Escape') setAdding(false)
            }}
            disabled={busy}
            autoFocus
          />
          <input
            type="text"
            className="settings-input"
            placeholder="变量值"
            value={newValue}
            onChange={(event) => setNewValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleCommitAdd()
              if (event.key === 'Escape') setAdding(false)
            }}
            disabled={busy}
          />
          <button type="button" className="primary-btn settings-mini-btn" onClick={handleCommitAdd} disabled={busy || !newKey.trim()}>
            保存
          </button>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <div className="settings-empty">没有匹配的环境变量</div>
      ) : (
        <div className="settings-table">
          {filtered.map((item) => {
            const isEditing = editingKey === item.key
            return (
              <div key={item.key} className="settings-row">
                <div className="settings-env-key-wrap">
                  <div className="settings-env-key-line">
                    <code className="settings-key" title={item.key}>
                      {item.key}
                    </code>
                    {item.singleUse ? (
                      <span className="settings-single-use-badge" title="提交一次后将自动清除该环境变量">
                        单次生效 · 提交后清除
                      </span>
                    ) : null}
                  </div>
                  {item.description ? (
                    <span className="settings-env-desc" title={item.description}>
                      {item.description}
                    </span>
                  ) : null}
                </div>
                {isEditing ? (
                  <div className="settings-edit-cell">
                    <input
                      type="text"
                      className="settings-input"
                      value={editingValue}
                      onChange={(event) => setEditingValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') handleCommitEdit(item.key)
                        if (event.key === 'Escape') setEditingKey(null)
                      }}
                      disabled={busy}
                      autoFocus
                    />
                    <button type="button" className="primary-btn settings-mini-btn" onClick={() => handleCommitEdit(item.key)} disabled={busy}>
                      保存
                    </button>
                    <button type="button" className="settings-mini-btn" onClick={() => setEditingKey(null)} disabled={busy}>
                      取消
                    </button>
                  </div>
                ) : (
                  <div className="settings-value-cell">
                    <code
                      className={item.isSet ? 'settings-value settings-env-set' : 'settings-value settings-env-default'}
                      title={item.isSet ? `已设置: ${item.value}` : `默认值: ${item.defaultValue}`}
                    >
                      {item.value || '""'}
                    </code>
                    <div className="settings-row-actions">
                      <button
                        type="button"
                        className="settings-mini-btn"
                        onClick={() => {
                          setEditingKey(item.key)
                          setEditingValue(item.isSet ? item.value : '')
                          setAdding(false)
                        }}
                        disabled={busy}
                      >
                        {item.isSet ? '编辑' : '设置'}
                      </button>
                      {item.isSet ? (
                        <button type="button" className="settings-mini-btn danger" onClick={() => onUnsetEnv(item.key)} disabled={busy}>
                          重置
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

function SettingsModalBody({
  tab,
  project,
  platform,
  loading,
  data,
  envItems,
  filter,
  openLabel,
  busy,
  onOpenUiSettings,
  onOpenInExplorer,
  onSaveEntry,
  onDeleteEntry,
  onRunBusy,
}: {
  tab: SettingsTab
  project: string
  platform?: string
  loading: boolean
  data: ConfigGroupsResult | null
  envItems: GitEnvEntry[] | null
  filter: string
  openLabel: string
  busy: boolean
  onOpenUiSettings: () => void
  onOpenInExplorer: (scope: ConfigScope) => void
  onSaveEntry: (scope: ConfigScope, key: string, value: string) => Promise<void>
  onDeleteEntry: (scope: ConfigScope, key: string) => Promise<void>
  onRunBusy: (action: () => Promise<unknown>) => Promise<void>
}) {
  if (tab === 'ui') {
    return <UiSettingsSection openLabel={openLabel} onOpenSettingsFile={onOpenUiSettings} />
  }
  if (tab === 'ssh') {
    return <SshGpgSettingsSection project={project} platform={platform} />
  }
  if (tab === 'config') {
    if (loading && !data) return <div className="settings-empty">正在读取 Git 配置…</div>
    if (!data) return null
    return (
      <>
        <ConfigGroupSection
          title="工作目录参数"
          scope="local"
          group={data.local}
          filter={filter}
          openLabel={openLabel}
          busy={busy}
          onOpenInExplorer={onOpenInExplorer}
          onSaveEntry={onSaveEntry}
          onDeleteEntry={onDeleteEntry}
        />
        <ConfigGroupSection
          title="全局参数"
          scope="global"
          group={data.global}
          filter={filter}
          openLabel={openLabel}
          busy={busy}
          onOpenInExplorer={onOpenInExplorer}
          onSaveEntry={onSaveEntry}
          onDeleteEntry={onDeleteEntry}
        />
      </>
    )
  }
  if (loading && !envItems) return <div className="settings-empty">正在读取环境变量…</div>
  if (!envItems) return null
  return (
    <EnvVarSection
      items={envItems}
      filter={filter}
      busy={busy}
      onSetEnv={(key, value) => onRunBusy(() => api.setGitEnv(key, value))}
      onUnsetEnv={(key) => onRunBusy(() => api.unsetGitEnv(key))}
    />
  )
}

export default function SettingsModal({ open, project, platform, onClose }: SettingsModalProps) {
  const { reload: reloadUiSettings } = useUiSettings()
  const [tab, setTab] = useState<SettingsTab>('config')
  const [data, setData] = useState<ConfigGroupsResult | null>(null)
  const [envItems, setEnvItems] = useState<GitEnvEntry[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('')
  const [error, setError] = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    if (!project) return
    setLoading(true)
    setError(null)
    try {
      const [configRes, envRes] = await Promise.all([api.fetchConfigGroups(project), api.fetchGitEnv(project), reloadUiSettings()])
      setData(configRes)
      setEnvItems(envRes.items)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setLoading(false)
    }
  }, [project, reloadUiSettings])

  useEffect(() => {
    if (!open) return
    setFilter('')
    loadAll()
  }, [open, loadAll])

  useEffect(() => {
    if (!open) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    globalThis.addEventListener('keydown', handleKeyDown)
    return () => globalThis.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  const effectivePlatform = data?.platform ?? platform
  const openLabel = getFileManagerLabel(effectivePlatform)

  async function handleOpenInExplorer(scope: ConfigScope) {
    if (!project) return
    setError(null)
    try {
      await api.openConfigInExplorer(project, scope)
    } catch (err) {
      setError(messageOf(err))
    }
  }

  async function handleOpenUiSettings() {
    setError(null)
    try {
      await api.openUiSettingsInExplorer()
    } catch (err) {
      setError(messageOf(err))
    }
  }

  async function runBusyAction(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await loadAll()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  function handleSaveEntry(scope: ConfigScope, key: string, value: string) {
    return project ? runBusyAction(() => api.setGitConfig(project, scope, key, value)) : Promise.resolve()
  }

  function handleDeleteEntry(scope: ConfigScope, key: string) {
    return project ? runBusyAction(() => api.unsetGitConfig(project, scope, key)) : Promise.resolve()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel settings-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Git 参数设置"
      >
        <div className="modal-head">
          <span className="modal-title">参数设置</span>
          <div className="modal-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'config'}
              className={tab === 'config' ? 'active' : ''}
              onClick={() => setTab('config')}
            >
              配置
            </button>
            <button type="button" role="tab" aria-selected={tab === 'env'} className={tab === 'env' ? 'active' : ''} onClick={() => setTab('env')}>
              环境变量
            </button>
            <button type="button" role="tab" aria-selected={tab === 'ssh'} className={tab === 'ssh' ? 'active' : ''} onClick={() => setTab('ssh')}>
              SSH / GPG
            </button>
            <button type="button" role="tab" aria-selected={tab === 'ui'} className={tab === 'ui' ? 'active' : ''} onClick={() => setTab('ui')}>
              界面设置
            </button>
          </div>
          <div className="settings-head-actions">
            <button type="button" className="settings-mini-btn" onClick={loadAll} disabled={loading || busy}>
              {loading ? '刷新中…' : '刷新'}
            </button>
            <button type="button" className="settings-mini-btn" onClick={onClose}>
              关闭
            </button>
          </div>
        </div>

        {tab === 'ui' || tab === 'ssh' ? null : (
          <div className="settings-filter-bar">
            <input
              type="search"
              className="settings-search"
              placeholder={tab === 'config' ? '搜索配置项名称或值…' : '搜索环境变量名、值或说明…'}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
            {filter ? (
              <button type="button" className="settings-mini-btn" onClick={() => setFilter('')}>
                清空
              </button>
            ) : null}
          </div>
        )}

        {error ? (
          <div className="settings-error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="settings-modal-body">
          <SettingsModalBody
            tab={tab}
            project={project}
            platform={effectivePlatform}
            loading={loading}
            data={data}
            envItems={envItems}
            filter={filter}
            openLabel={openLabel}
            busy={busy}
            onOpenUiSettings={handleOpenUiSettings}
            onOpenInExplorer={handleOpenInExplorer}
            onSaveEntry={handleSaveEntry}
            onDeleteEntry={handleDeleteEntry}
            onRunBusy={runBusyAction}
          />
        </div>
      </div>
    </div>
  )
}
