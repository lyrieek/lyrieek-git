import { useCallback, useEffect, useState } from 'react'
import * as api from '../api'
import type { ConfigScope, GpgCheckResult, GpgKey, GpgKeysResult, SshAgentStatus, SshGithubTestResult, SshKey, SshKeyConfig } from '../types'
import { messageOf } from '../use-repo-data'

interface SshGpgSettingsSectionProps {
  project: string
  platform?: string
}

function getFileName(filePath: string): string {
  const parts = filePath.split(/[\\/]/u)
  return parts.at(-1) || filePath
}

function matchesSigningKey(key: GpgKey, signingKey: string | null): boolean {
  if (!signingKey) return false
  const normalized = signingKey.replace(/^0x/iu, '').replace(/!$/u, '').toUpperCase()
  const keyid = key.keyid.toUpperCase()
  const fpr = key.fingerprint.toUpperCase()
  return keyid === normalized || keyid.endsWith(normalized) || normalized.endsWith(keyid) || fpr === normalized || fpr.endsWith(normalized)
}

function formatUnixDate(ts: number | null): string | null {
  if (!ts) return null
  const date = new Date(ts * 1000)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString().slice(0, 10)
}

function SshKeyList({ keys }: { keys: SshKey[] }) {
  if (keys.length === 0) {
    return <div className="settings-empty">当前 ssh-agent 中没有已加载的密钥</div>
  }
  return (
    <div className="settings-table">
      {keys.map((key, index) => (
        <div key={`${key.fingerprint || key.comment}-${index}`} className="settings-row settings-ssh-key-row">
          <div className="settings-env-key-wrap">
            <div className="settings-env-key-line">
              <span className="settings-ui-title">{key.comment || '（无注释）'}</span>
              {key.type ? (
                <span className="settings-key-badge">
                  {key.type}
                  {key.bits ? ` · ${key.bits}` : ''}
                </span>
              ) : null}
            </div>
            {key.fingerprint ? (
              <code className="settings-ui-key" title={key.fingerprint}>
                {key.fingerprint}
              </code>
            ) : null}
          </div>
          <div className="settings-ui-control-cell">
            <span className="settings-status-pill ok">已加载</span>
          </div>
        </div>
      ))}
    </div>
  )
}

function SshAgentBadge({ loaded, keyCount }: { loaded: boolean | null; keyCount: number }) {
  if (loaded === null) return <span className="settings-status-pill muted">未检测</span>
  return (
    <span className={loaded ? 'settings-status-pill ok' : 'settings-status-pill warn'}>{loaded ? `已加载 ${keyCount} 个密钥` : '未加载密钥'}</span>
  )
}

function SshKeyPathRow({
  keyConfig,
  keyDraft,
  platform,
  busy,
  loading,
  onChangeDraft,
  onSaveKey,
}: {
  keyConfig: SshKeyConfig | null
  keyDraft: string
  platform?: string
  busy: boolean
  loading: boolean
  onChangeDraft: (next: string) => void
  onSaveKey: (targetPath: string | null) => void
}) {
  const keyDir = keyConfig?.keyDir || '~/.ssh'
  return (
    <>
      <div className="settings-row">
        <div className="settings-env-key-wrap">
          <div className="settings-env-key-line">
            <span className="settings-ui-title">默认私钥路径</span>
            <code className="settings-ui-key">ssh.json</code>
          </div>
          <span className="settings-env-desc">仅允许位于 {keyDir} 内的文件；保存后点击「启动 / 加载密钥」将自动调用 ssh-add</span>
        </div>
        <div className="settings-edit-cell">
          <input
            type="text"
            className="settings-input"
            placeholder={platform === 'win32' ? String.raw`例如 ~\.ssh\id_ed25519` : '例如 ~/.ssh/id_ed25519'}
            value={keyDraft}
            onChange={(event) => onChangeDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onSaveKey(keyDraft.trim() || null)
            }}
            disabled={busy || loading}
          />
          <button type="button" className="primary-btn settings-mini-btn" onClick={() => onSaveKey(keyDraft.trim() || null)} disabled={busy}>
            保存
          </button>
          {keyConfig?.path ? (
            <button type="button" className="settings-mini-btn danger" onClick={() => onSaveKey(null)} disabled={busy}>
              清除
            </button>
          ) : null}
        </div>
      </div>

      {keyConfig && keyConfig.availableKeys.length > 0 ? (
        <div className="settings-row">
          <div className="settings-env-key-wrap">
            <span className="settings-ui-title">发现的候选私钥</span>
            <span className="settings-env-desc">点击快速填入上方路径（已排除 .pub 与元数据文件）</span>
          </div>
          <div className="settings-ssh-chips">
            {keyConfig.availableKeys.map((filePath) => {
              const selected = keyDraft.trim() === filePath
              return (
                <button
                  key={filePath}
                  type="button"
                  className={selected ? 'settings-ssh-chip active' : 'settings-ssh-chip'}
                  title={filePath}
                  disabled={busy}
                  onClick={() => onChangeDraft(filePath)}
                >
                  {getFileName(filePath)}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </>
  )
}

function SshAgentRuntimeRow({ agent, platform }: { agent: SshAgentStatus | null; platform?: string }) {
  if (agent?.agent?.sock) {
    return (
      <div className="settings-row">
        <div className="settings-env-key-wrap">
          <span className="settings-ui-title">Agent Socket</span>
          {agent.agent.pid ? <code className="settings-ui-key">PID: {agent.agent.pid}</code> : null}
        </div>
        <code className="settings-value" title={agent.agent.sock}>
          {agent.agent.sock}
        </code>
      </div>
    )
  }
  if (platform === 'win32') {
    return (
      <div className="settings-row">
        <div className="settings-env-key-wrap">
          <span className="settings-ui-title">运行模式</span>
          <span className="settings-env-desc">Windows 使用系统 OpenSSH ssh-agent 服务，无 SSH_AUTH_SOCK</span>
        </div>
        <code className="settings-value settings-env-default">Windows ssh-agent service</code>
      </div>
    )
  }
  return null
}

function formatStartNotice(res: SshAgentStatus): string {
  const parts: string[] = []
  if (res.started) parts.push('已启动新的 ssh-agent')
  if (res.addMessage) parts.push(`加载密钥提示：${res.addMessage}`)
  else if (res.added) parts.push('已尝试加载私钥')
  if (res.message) parts.push(res.message)
  if (parts.length > 0) return parts.join('；')
  return res.loaded ? `当前已加载 ${res.keys.length} 个密钥` : 'ssh-agent 中暂无已加载密钥'
}

function SshSection({ platform }: { platform?: string }) {
  const [keyConfig, setKeyConfig] = useState<SshKeyConfig | null>(null)
  const [keyDraft, setKeyDraft] = useState('')
  const [agent, setAgent] = useState<SshAgentStatus | null>(null)
  const [testedKeys, setTestedKeys] = useState<SshKey[] | null>(null)
  const [testedLoaded, setTestedLoaded] = useState<boolean | null>(null)
  const [githubResult, setGithubResult] = useState<SshGithubTestResult | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)

  const loadKeyConfig = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const config = await api.fetchSshKey()
      setKeyConfig(config)
      setKeyDraft(config.path ?? '')
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadKeyConfig()
  }, [loadKeyConfig])

  async function handleCheckAgent() {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await api.testSshAgent()
      setTestedKeys(res.keys)
      setTestedLoaded(res.loaded)
      if (res.message) {
        setNotice(res.message)
      } else {
        setNotice(res.loaded ? `已检测到 ${res.keys.length} 个已加载密钥` : 'ssh-agent 正在运行，但尚未加载密钥')
      }
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleTestGithub() {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await api.testGithubSsh()
      setGithubResult(res)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleStartAndLoad() {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await api.fetchSshAgent()
      setAgent(res)
      setTestedKeys(res.keys)
      setTestedLoaded(res.loaded)
      setNotice(formatStartNotice(res))
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveKey(targetPath: string | null) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const saved = await api.saveSshKey(targetPath)
      const nextConfig = await api.fetchSshKey()
      setKeyConfig(nextConfig)
      setKeyDraft(saved.path ?? '')
      setNotice(saved.path ? `已保存默认私钥路径：${saved.path}` : '已清除默认私钥路径')
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const keys = testedKeys ?? agent?.keys ?? []
  const loaded = testedLoaded ?? agent?.loaded ?? null

  return (
    <section className="settings-group">
      <div className="settings-group-head">
        <div className="settings-group-title-wrap">
          <h3 className="settings-group-title">SSH Agent 与私钥</h3>
          <SshAgentBadge loaded={loaded} keyCount={keys.length} />
          <span className="settings-group-path" title={keyConfig?.keyDir || '~/.ssh'}>
            {keyConfig?.keyDir || '~/.ssh'}
          </span>
        </div>
        <div className="settings-group-actions">
          <button type="button" className="settings-mini-btn" onClick={handleCheckAgent} disabled={busy || loading}>
            {busy ? '检测中…' : '检测 Agent'}
          </button>
          <button type="button" className="settings-mini-btn" onClick={handleTestGithub} disabled={busy || loading}>
            测试 GitHub
          </button>
          <button type="button" className="primary-btn settings-mini-btn" onClick={handleStartAndLoad} disabled={busy || loading}>
            启动 / 加载密钥
          </button>
        </div>
      </div>

      {error ? (
        <div className="settings-error" role="alert">
          {error}
        </div>
      ) : null}

      {notice ? <div className="settings-notice">{notice}</div> : null}

      {githubResult ? (
        <div className={githubResult.connected ? 'settings-notice' : 'settings-notice warn'}>
          <strong>{githubResult.connected ? 'GitHub SSH 连接成功' : 'GitHub SSH 连接失败'}</strong>
          {githubResult.username ? `（${githubResult.username}）` : ''}：{githubResult.message}
        </div>
      ) : null}

      <div className="settings-table">
        <SshKeyPathRow
          keyConfig={keyConfig}
          keyDraft={keyDraft}
          platform={platform}
          busy={busy}
          loading={loading}
          onChangeDraft={setKeyDraft}
          onSaveKey={handleSaveKey}
        />
        <SshAgentRuntimeRow agent={agent} platform={platform} />
      </div>

      <div className="settings-subsection-head">已加载的密钥（ssh-add -l）</div>
      {loaded === null ? (
        <div className="settings-empty">点击「检测 Agent」或「启动 / 加载密钥」查看当前已加载的 SSH 密钥</div>
      ) : (
        <SshKeyList keys={keys} />
      )}

      <div className="settings-preview-row">
        <span className="settings-preview-label">
          说明：「检测 Agent」校验本地 ssh-agent 与密钥列表（ssh-add -l）；「测试 GitHub」执行 ssh -T git@github.com 验证远端握手。
        </span>
      </div>
    </section>
  )
}

function GpgScopeControls({
  scope,
  isSshFormat,
  busy,
  loading,
  onChangeScope,
  onToggleSshFormat,
}: {
  scope: ConfigScope
  isSshFormat: boolean
  busy: boolean
  loading: boolean
  onChangeScope: (next: ConfigScope) => void
  onToggleSshFormat: (enabled: boolean) => void
}) {
  return (
    <div className="settings-table">
      <div className="settings-row">
        <div className="settings-env-key-wrap">
          <span className="settings-ui-title">写入作用域</span>
          <span className="settings-env-desc">选择「设为签名密钥」「清除」及签名格式切换写入的配置层级</span>
        </div>
        <div className="settings-ui-control-cell">
          <div className="settings-segmented" role="group" aria-label="GPG 配置写入作用域">
            <button type="button" className={scope === 'local' ? 'active' : ''} disabled={busy} onClick={() => onChangeScope('local')}>
              当前仓库 (local)
            </button>
            <button type="button" className={scope === 'global' ? 'active' : ''} disabled={busy} onClick={() => onChangeScope('global')}>
              全局 (global)
            </button>
          </div>
        </div>
      </div>
      <div className="settings-row">
        <div className="settings-env-key-wrap">
          <div className="settings-env-key-line">
            <span className="settings-ui-title">使用 SSH 签名</span>
            <code className="settings-ui-key">gpg.format=ssh</code>
          </div>
          <span className="settings-env-desc">开启后 Git 使用 SSH 密钥进行提交签名（需配合对应的 user.signingkey）</span>
        </div>
        <div className="settings-ui-control-cell">
          <label className="settings-switch">
            <input type="checkbox" checked={isSshFormat} disabled={busy || loading} onChange={(event) => onToggleSshFormat(event.target.checked)} />
            <span>{isSshFormat ? 'ssh' : 'openpgp'}</span>
          </label>
        </div>
      </div>
    </div>
  )
}

function GpgKeyList({
  keysData,
  signingKey,
  loading,
  busy,
  onSelectKey,
}: {
  keysData: GpgKeysResult | null
  signingKey: string | null
  loading: boolean
  busy: boolean
  onSelectKey: (keyid: string) => void
}) {
  if (loading && !keysData) return <div className="settings-empty">正在读取本机 GPG 密钥…</div>
  if (!keysData || !keysData.available) return <div className="settings-empty">{keysData?.message || '未检测到可用的 GPG 环境'}</div>
  if (keysData.keys.length === 0) return <div className="settings-empty">未在本机检测到 GPG 公钥</div>
  return (
    <div className="settings-table">
      {keysData.keys.map((key) => {
        const active = matchesSigningKey(key, signingKey)
        const expires = formatUnixDate(key.expires)
        return (
          <div key={key.fingerprint || key.keyid} className="settings-row">
            <div className="settings-env-key-wrap">
              <div className="settings-env-key-line">
                <span className="settings-ui-title">{key.uid || '（无 UID）'}</span>
                <span className="settings-key-badge">
                  {key.algorithm}
                  {key.length !== null && key.length > 0 ? ` · ${key.length}` : ''}
                </span>
                {expires ? <span className="settings-ui-key">过期 {expires}</span> : null}
              </div>
              <code className="settings-ui-key" title={key.fingerprint || key.keyid}>
                {key.keyid}
                {key.fingerprint ? ` · ${key.fingerprint}` : ''}
              </code>
            </div>
            <div className="settings-ui-control-cell">
              {active ? (
                <span className="settings-status-pill ok">当前使用</span>
              ) : (
                <button type="button" className="settings-mini-btn" disabled={busy} onClick={() => onSelectKey(key.keyid)}>
                  设为签名密钥
                </button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function GpgSection({ project }: { project: string }) {
  const [scope, setScope] = useState<ConfigScope>('local')
  const [keysData, setKeysData] = useState<GpgKeysResult | null>(null)
  const [checkData, setCheckData] = useState<GpgCheckResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const loadGpg = useCallback(async () => {
    if (!project) return
    setLoading(true)
    setError(null)
    try {
      const [keys, check] = await Promise.all([api.fetchGpgKeys(project), api.checkGpgAvailability(project)])
      setKeysData(keys)
      setCheckData(check)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setLoading(false)
    }
  }, [project])

  useEffect(() => {
    loadGpg()
  }, [loadGpg])

  const scopeLabel = scope === 'global' ? '全局' : '当前仓库'

  async function handleSelectSigningKey(keyid: string) {
    if (!project) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await api.setGitConfig(project, scope, 'user.signingkey', keyid)
      setNotice(`已将${scopeLabel}（${scope}）user.signingkey 设为 ${keyid}`)
      await loadGpg()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleClearSigningKey() {
    if (!project) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await api.unsetGitConfig(project, scope, 'user.signingkey')
      setNotice(`已清除${scopeLabel}（${scope}）的 user.signingkey`)
      await loadGpg()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleToggleSshFormat(enabled: boolean) {
    if (!project) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      if (enabled) {
        await api.setGitConfig(project, scope, 'gpg.format', 'ssh')
        setNotice(`已将${scopeLabel}（${scope}）gpg.format 设为 ssh`)
      } else {
        await api.unsetGitConfig(project, scope, 'gpg.format')
        setNotice(`已清除${scopeLabel}（${scope}）的 gpg.format（恢复默认 openpgp）`)
      }
      await loadGpg()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const signingKey = keysData?.signingKey ?? checkData?.signingKey ?? null
  const isSshFormat = checkData?.format === 'ssh'

  return (
    <section className="settings-group">
      <div className="settings-group-head">
        <div className="settings-group-title-wrap">
          <h3 className="settings-group-title">GPG 签名密钥</h3>
          {checkData ? (
            <span className={checkData.usable ? 'settings-status-pill ok' : 'settings-status-pill warn'}>
              {checkData.usable ? '签名可用' : '不可用'}
            </span>
          ) : null}
          <span className="settings-group-path" title={signingKey ?? '未设置 user.signingkey'}>
            {signingKey ? `user.signingkey = ${signingKey}` : '未设置 user.signingkey'}
          </span>
        </div>
        <div className="settings-group-actions">
          {signingKey ? (
            <button type="button" className="settings-mini-btn danger" onClick={handleClearSigningKey} disabled={busy || loading}>
              清除签名密钥
            </button>
          ) : null}
          <button type="button" className="settings-mini-btn" onClick={loadGpg} disabled={busy || loading}>
            {loading ? '刷新中…' : '刷新'}
          </button>
        </div>
      </div>

      {error ? (
        <div className="settings-error" role="alert">
          {error}
        </div>
      ) : null}

      {notice ? <div className="settings-notice">{notice}</div> : null}

      {checkData?.message ? <div className="settings-notice warn">{checkData.message}</div> : null}

      <GpgScopeControls
        scope={scope}
        isSshFormat={isSshFormat}
        busy={busy}
        loading={loading}
        onChangeScope={setScope}
        onToggleSshFormat={handleToggleSshFormat}
      />

      <GpgKeyList keysData={keysData} signingKey={signingKey} loading={loading} busy={busy} onSelectKey={handleSelectSigningKey} />

      {checkData ? (
        <div className="settings-preview-row">
          <span className="settings-preview-label">
            当前格式：{checkData.format} · 检测到私钥数量：{checkData.secretKeyCount}
          </span>
          <span className="settings-preview-label">
            切换操作将写入{scopeLabel}（{scope}）配置
          </span>
        </div>
      ) : null}
    </section>
  )
}

export default function SshGpgSettingsSection({ project, platform }: SshGpgSettingsSectionProps) {
  return (
    <>
      <SshSection platform={platform} />
      <GpgSection project={project} />
    </>
  )
}
