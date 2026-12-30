import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import * as api from '../../api'
import type {
  CommitConfigKey,
  CommitEntry,
  CommitOptions,
  GitConfigScope,
  RepoCommitDefaults,
  RepoCommitSetting,
  RepoIdentity,
  RepoInProgress,
  RepoStatus,
} from '../../types'
import { useUiSettings } from '../../use-ui-settings'
import { DEFAULT_COMMIT_OPTIONS } from '../../use-workspace-actions'
import Tooltip, { type TooltipItem } from '../Tooltip'
import CommitTemplatePopover from './CommitTemplatePopover'
import { applyGitmojiInsert, type GitmojiEntry } from './gitmoji'
import GitmojiPickerPopover from './GitmojiPickerPopover'
import './CommitBox.css'

interface CommitBoxProps {
  project: string
  status: RepoStatus | null
  log: CommitEntry[]
  inProgress: RepoInProgress
  message: string
  busy: boolean
  signOff: boolean
  gpg: boolean
  gpgChecking?: boolean
  commitDefaults: RepoCommitDefaults | null
  identity: RepoIdentity | null
  commitOptions: CommitOptions
  promotingKey: CommitConfigKey | null
  onChange: (value: string) => void
  onSignOff: (value: boolean) => void
  onGpg: (value: boolean) => void
  onCommitOptions: (next: CommitOptions) => void
  onPromoteCommitSetting: (key: CommitConfigKey) => void
  onCommit: () => void
}

function ChevronUpIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function SmileIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.9" />
      <path d="M8.5 14.5c1 1.4 2.2 2 3.5 2s2.5-.6 3.5-2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="9" cy="10" r="1.2" fill="currentColor" />
      <circle cx="15" cy="10" r="1.2" fill="currentColor" />
    </svg>
  )
}

function TemplateIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path
        d="M6 4.5h8.5L19 9v10.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5V6A1.5 1.5 0 0 1 6.5 4.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M8.5 12h7M8.5 15.5h5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function hasActiveCommitOptions(options: CommitOptions): boolean {
  return Boolean(
    options.authorName.trim() ||
    options.authorEmail.trim() ||
    options.authorDate.trim() ||
    options.committerDate.trim() ||
    options.allowEmpty ||
    options.amend ||
    options.noVerify,
  )
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatIsoNow(): string {
  const now = new Date()
  const offsetMin = -now.getTimezoneOffset()
  const sign = offsetMin >= 0 ? '+' : '-'
  const absMin = Math.abs(offsetMin)
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}T${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}${sign}${pad2(Math.floor(absMin / 60))}:${pad2(absMin % 60)}`
}

const SCOPE_LABELS: Record<Exclude<GitConfigScope, null>, string> = {
  local: '工作目录设置',
  worktree: '工作树设置',
  global: '继承全局设置',
  system: '继承系统设置',
}

function buildConfigTooltip(
  title: string,
  baseDescription: ReactNode,
  command: string,
  checked: boolean,
  setting: RepoCommitSetting | null | undefined,
  promoting: boolean,
  onPromote: () => void,
): TooltipItem {
  if (!setting) {
    return { title, description: baseDescription, command }
  }

  const enabledText = setting.enabled ? '已启用' : '未启用'
  const scopeText = setting.scope ? SCOPE_LABELS[setting.scope] : '未配置，默认未启用'
  const isLocalLike = setting.scope === 'local' || setting.scope === 'worktree'
  const hasDifferentGlobal = isLocalLike && setting.globalEnabled !== null && setting.globalEnabled !== setting.enabled
  const isManualOverride = checked !== setting.enabled

  return {
    title,
    description: (
      <>
        <div>{baseDescription}</div>
        <div className="tooltip-config-status">
          <div>
            当前默认：<strong>{setting.scope ? enabledText : '未配置'}</strong>（{scopeText}
            {hasDifferentGlobal ? `；全局为：${setting.globalEnabled ? '已启用' : '未启用'}` : ''}）
          </div>
          {isManualOverride ? (
            <div className="tooltip-config-override">本次会话已手动{checked ? '勾选' : '取消'}（仅影响本次提交，不改 Git 配置）</div>
          ) : null}
          {setting.scope === 'local' ? (
            <div className="tooltip-config-actions">
              <button type="button" className="tooltip-action-btn" disabled={promoting} onClick={onPromote}>
                {promoting ? '正在改为全局…' : hasDifferentGlobal ? '覆盖为全局' : '改为全局'}
              </button>
              <span className="tooltip-config-hint">
                {hasDifferentGlobal ? '将覆盖原全局设置并取消工作目录设置' : '写入全局设置并取消工作目录设置'}
              </span>
            </div>
          ) : null}
        </div>
      </>
    ),
    command,
  }
}

const IS_MAC = typeof navigator !== 'undefined' && /mac/iu.test(navigator.platform || navigator.userAgent)
const SUBMIT_SHORTCUT = IS_MAC ? '⌘+Enter' : 'Ctrl+Enter'

const commitItem: TooltipItem = {
  title: `提交（Commit · ${SUBMIT_SHORTCUT}）`,
  description: (
    <>
      将暂存区（index）中的改动生成一次提交。在输入框内按 <code>{SUBMIT_SHORTCUT}</code> 可快捷提交；提交信息通过 <code>git commit -F -</code>{' '}
      从标准输入读取，<strong>不会拼进命令行</strong>。
    </>
  ),
  command: 'git commit -F -',
}

function CommitOptionsPopover({
  anchorRef,
  status,
  identity,
  options,
  signOff,
  signOffItem,
  onSignOff,
  onChange,
  onClose,
}: {
  anchorRef: React.RefObject<HTMLDivElement | null>
  status: RepoStatus | null
  identity: RepoIdentity | null
  options: CommitOptions
  signOff: boolean
  signOffItem: TooltipItem
  onSignOff: (value: boolean) => void
  onChange: (next: CommitOptions) => void
  onClose: () => void
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const active = hasActiveCommitOptions(options)
  const hasHeadCommit = Boolean(status?.oid)
  const amendPushedWarning = Boolean(options.amend && status?.upstream && status.ahead === 0)

  function updateAuthorDate(nextDate: string) {
    const shouldSyncCommitter = options.committerDate === '' || options.committerDate === options.authorDate
    onChange({
      ...options,
      authorDate: nextDate,
      committerDate: shouldSyncCommitter ? nextDate : options.committerDate,
    })
  }

  useLayoutEffect(() => {
    function update() {
      const anchor = anchorRef.current
      const panel = panelRef.current
      if (!anchor || !panel) return
      const rect = anchor.getBoundingClientRect()
      const box = panel.getBoundingClientRect()
      const margin = 12
      const gap = 8
      const left = Math.min(Math.max(margin, rect.right + gap), Math.max(margin, globalThis.innerWidth - box.width - margin))
      const rawTop = rect.top - box.height - gap
      const top = Math.max(margin, rawTop)
      setPos({ left, top })
    }
    update()
    globalThis.addEventListener('resize', update)
    globalThis.addEventListener('scroll', update, true)
    return () => {
      globalThis.removeEventListener('resize', update)
      globalThis.removeEventListener('scroll', update, true)
    }
  }, [anchorRef])

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node
      const insideTooltip = target instanceof Element && Boolean(target.closest('.tooltip-panel'))
      if (!anchorRef.current?.contains(target) && !panelRef.current?.contains(target) && !insideTooltip) onClose()
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [anchorRef, onClose])

  return createPortal(
    <div
      ref={panelRef}
      className="popover commit-options-popover"
      role="dialog"
      aria-label="更多提交参数"
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        right: 'auto',
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      <div className="commit-options-head">
        <strong>更多提交参数</strong>
        <button type="button" className="commit-options-reset" disabled={!active} onClick={() => onChange(DEFAULT_COMMIT_OPTIONS)}>
          清空
        </button>
      </div>

      <div className="commit-options-fields">
        <label className="commit-option-field">
          <span className="commit-option-label">
            作者名称 <code>GIT_AUTHOR_NAME</code>
          </span>
          <input
            type="text"
            value={options.authorName}
            placeholder={identity?.name ? `默认: ${identity.name}` : '留空使用 Git 配置'}
            onChange={(event) => onChange({ ...options, authorName: event.target.value })}
          />
        </label>

        <label className="commit-option-field">
          <span className="commit-option-label">
            作者邮箱 <code>GIT_AUTHOR_EMAIL</code>
          </span>
          <input
            type="text"
            value={options.authorEmail}
            placeholder={identity?.email ? `默认: ${identity.email}` : '留空使用 Git 配置'}
            onChange={(event) => onChange({ ...options, authorEmail: event.target.value })}
          />
        </label>

        <div className="commit-option-field">
          <span className="commit-option-label">
            作者时间 <code>GIT_AUTHOR_DATE</code>
          </span>
          <div className="commit-option-input-row">
            <input
              type="text"
              value={options.authorDate}
              placeholder="如 2026-12-15T22:00:00+08:00"
              onChange={(event) => updateAuthorDate(event.target.value)}
            />
            <button type="button" className="commit-option-now" onClick={() => updateAuthorDate(formatIsoNow())}>
              此刻
            </button>
          </div>
        </div>

        <div className="commit-option-field">
          <span className="commit-option-label">
            提交时间 <code>GIT_COMMITTER_DATE</code>
          </span>
          <div className="commit-option-input-row">
            <input
              type="text"
              value={options.committerDate}
              placeholder="如 2026-12-15T22:00:00+08:00"
              onChange={(event) => onChange({ ...options, committerDate: event.target.value })}
            />
            <button type="button" className="commit-option-now" onClick={() => onChange({ ...options, committerDate: formatIsoNow() })}>
              此刻
            </button>
          </div>
        </div>
      </div>

      <div className="commit-options-checks">
        <Tooltip item={signOffItem}>
          <label className="check">
            <input type="checkbox" checked={signOff} onChange={(event) => onSignOff(event.target.checked)} />
            <span>署名确认 / 追加 Signed-off-by (-s)</span>
          </label>
        </Tooltip>
        <label className="check">
          <input type="checkbox" checked={options.allowEmpty} onChange={(event) => onChange({ ...options, allowEmpty: event.target.checked })} />
          <span>允许空提交 (--allow-empty)</span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={options.amend}
            disabled={!hasHeadCommit}
            onChange={(event) => onChange({ ...options, amend: event.target.checked })}
          />
          <span>修补上次提交 (--amend){hasHeadCommit ? '' : '（尚无提交）'}</span>
        </label>
        {amendPushedWarning ? (
          <div className="commit-amend-warning" role="alert">
            上次提交已推送至 <code>{status?.upstream}</code>，修补将改写历史，推送需使用 <code>--force-with-lease</code>。
          </div>
        ) : null}
        <label className="check">
          <input type="checkbox" checked={options.noVerify} onChange={(event) => onChange({ ...options, noVerify: event.target.checked })} />
          <span>跳过 Hooks (--no-verify)</span>
        </label>
      </div>

      <div className="commit-options-foot">提交成功后将自动重置以上临时参数</div>
    </div>,
    document.body,
  )
}

function CommitAmendBanner({
  status,
  busy,
  amendLoading,
  pushedWarning,
  onFillLastMessage,
  onExitAmend,
}: {
  status: RepoStatus | null
  busy: boolean
  amendLoading: boolean
  pushedWarning: boolean
  onFillLastMessage: () => void
  onExitAmend: () => void
}) {
  return (
    <div className={`commit-amend-banner${pushedWarning ? ' is-warning' : ''}`}>
      <div className="commit-amend-banner-head">
        <span className="commit-amend-badge">修补模式 --amend</span>
        <div className="commit-amend-banner-actions">
          {status?.oid ? (
            <button type="button" className="commit-amend-link" disabled={busy || amendLoading} onClick={onFillLastMessage}>
              {amendLoading ? '读取中…' : '填入上次信息'}
            </button>
          ) : null}
          <button type="button" className="commit-amend-link" disabled={busy} onClick={onExitAmend}>
            退出
          </button>
        </div>
      </div>
      {pushedWarning ? (
        <div className="commit-amend-banner-warn" role="alert">
          上次提交已推送至 <code>{status?.upstream}</code>，修补会改写历史，推送需用 <code>--force-with-lease</code>。
        </div>
      ) : null}
    </div>
  )
}

export default function CommitBox({
  project,
  status,
  log,
  inProgress,
  message,
  busy,
  signOff,
  gpg,
  gpgChecking = false,
  commitDefaults,
  identity,
  commitOptions,
  promotingKey,
  onChange,
  onSignOff,
  onGpg,
  onCommitOptions,
  onPromoteCommitSetting,
  onCommit,
}: CommitBoxProps) {
  const { settings } = useUiSettings()
  const [moreOpen, setMoreOpen] = useState(false)
  const [gitmojiOpen, setGitmojiOpen] = useState(false)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [amendLoading, setAmendLoading] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const pendingCaretRef = useRef<number | null>(null)
  const gitmojiBtnRef = useRef<HTMLButtonElement>(null)
  const templateBtnRef = useRef<HTMLButtonElement>(null)
  const groupRef = useRef<HTMLDivElement>(null)
  const amendFetchSeqRef = useRef(0)
  const hasExtraOptions = hasActiveCommitOptions(commitOptions) || signOff !== (commitDefaults?.signOff.enabled ?? false)
  const amendPushedWarning = Boolean(commitOptions.amend && status?.upstream && status.ahead === 0)

  const fillLastCommitMessage = useCallback(
    async (forceReplace: boolean) => {
      if (!project || !status?.oid) return
      const seq = amendFetchSeqRef.current + 1
      amendFetchSeqRef.current = seq
      setAmendLoading(true)
      try {
        const summary = await api.fetchCommitSummary(project, 'HEAD')
        if (amendFetchSeqRef.current !== seq) return
        const prevMessage = summary.commit.message.trimEnd()
        if (!prevMessage) return
        if (forceReplace || message.trim() === '') {
          onChange(prevMessage)
        }
      } catch {
        // 读取失败时保持当前输入，不阻塞用户手动编辑
      } finally {
        if (amendFetchSeqRef.current === seq) setAmendLoading(false)
      }
    },
    [message, onChange, project, status?.oid],
  )

  function handleCommitOptionsChange(next: CommitOptions) {
    const turningOnAmend = !commitOptions.amend && next.amend
    onCommitOptions(next)
    if (turningOnAmend) {
      fillLastCommitMessage(false)
    }
  }

  function handleSelectTemplate(text: string, append: boolean) {
    const next = append && message.trim() ? `${message.trimEnd()}\n${text}` : text
    onChange(next)
    setTemplateOpen(false)
    globalThis.requestAnimationFrame(() => {
      const target = textareaRef.current
      if (!target) return
      target.focus()
      target.setSelectionRange(next.length, next.length)
    })
  }

  function handleTextareaKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      if (!busy && message.trim() !== '') {
        onCommit()
      }
    }
  }

  function handleInsertGitmoji(entry: GitmojiEntry, keepOpen: boolean) {
    const el = textareaRef.current
    const start = pendingCaretRef.current ?? el?.selectionStart ?? message.length
    const end = pendingCaretRef.current ?? el?.selectionEnd ?? message.length
    const { next, caret } = applyGitmojiInsert(message, entry, {
      format: settings.gitmoji.format,
      insertPosition: settings.gitmoji.insertPosition,
      autoPrefix: settings.gitmoji.autoPrefix,
      selectionStart: start,
      selectionEnd: end,
    })
    onChange(next)
    if (keepOpen) {
      pendingCaretRef.current = caret
      return
    }
    pendingCaretRef.current = null
    setGitmojiOpen(false)
    globalThis.requestAnimationFrame(() => {
      const target = textareaRef.current
      if (!target) return
      target.focus()
      target.setSelectionRange(caret, caret)
    })
  }

  const signOffItem = buildConfigTooltip(
    '签名（Sign-off）',
    <>
      在提交信息末尾追加 <code>Signed-off-by:</code> 签名行，表示对该提交承担原创者证书（DCO）责任。
    </>,
    'git commit -s',
    signOff,
    commitDefaults?.signOff,
    promotingKey === 'commit.signoff',
    () => onPromoteCommitSetting('commit.signoff'),
  )

  const gpgItem = buildConfigTooltip(
    'GPG 签名',
    <>
      使用配置的 GPG 密钥对本次提交进行加密签名，远程仓库中将显示 <strong>Verified</strong> 标识。
    </>,
    'git commit -S',
    gpg,
    commitDefaults?.gpgSign,
    promotingKey === 'commit.gpgsign',
    () => onPromoteCommitSetting('commit.gpgsign'),
  )

  return (
    <div className="commit-box">
      {commitOptions.amend ? (
        <CommitAmendBanner
          status={status}
          busy={busy}
          amendLoading={amendLoading}
          pushedWarning={amendPushedWarning}
          onFillLastMessage={() => {
            fillLastCommitMessage(true)
          }}
          onExitAmend={() => onCommitOptions({ ...commitOptions, amend: false })}
        />
      ) : null}
      <textarea
        ref={textareaRef}
        value={message}
        onChange={(event) => {
          pendingCaretRef.current = null
          onChange(event.target.value)
        }}
        onKeyDown={handleTextareaKeyDown}
        onFocus={() => {
          pendingCaretRef.current = null
        }}
        onSelect={() => {
          pendingCaretRef.current = null
        }}
        placeholder={`提交信息… (${SUBMIT_SHORTCUT} 提交)`}
        rows={3}
      />
      <div className="commit-actions">
        <Tooltip item={gpgItem}>
          <label className="check">
            <input type="checkbox" checked={gpg} disabled={gpgChecking} onChange={(event) => onGpg(event.target.checked)} />
            <span>{gpgChecking ? 'GPG 检查中…' : 'GPG'}</span>
          </label>
        </Tooltip>
        <button
          ref={gitmojiBtnRef}
          type="button"
          className={`commit-gitmoji-btn${gitmojiOpen ? ' is-open' : ''}`}
          aria-expanded={gitmojiOpen}
          aria-label="插入 Gitmoji"
          title="插入 Gitmoji"
          onClick={() => {
            setTemplateOpen(false)
            setGitmojiOpen((prev) => !prev)
          }}
          disabled={busy}
        >
          <SmileIcon />
          <span>Gitmoji</span>
        </button>
        <button
          ref={templateBtnRef}
          type="button"
          className={`commit-gitmoji-btn${templateOpen ? ' is-open' : ''}`}
          aria-expanded={templateOpen}
          aria-label="提交信息模板与历史"
          title="常用模板与历史提交信息"
          onClick={() => {
            setGitmojiOpen(false)
            setTemplateOpen((prev) => !prev)
          }}
          disabled={busy}
        >
          <TemplateIcon />
          <span>模板</span>
        </button>
        <div className="commit-submit-group" ref={groupRef}>
          <Tooltip item={commitItem}>
            <button type="button" className="primary commit-submit-btn" onClick={onCommit} disabled={busy || message.trim() === ''}>
              {commitOptions.amend ? '修补提交' : '提交'}
            </button>
          </Tooltip>
          <button
            type="button"
            className={`commit-more-btn${hasExtraOptions ? ' is-active' : ''}${moreOpen ? ' is-open' : ''}`}
            aria-expanded={moreOpen}
            aria-label="更多提交参数"
            title="更多提交参数"
            onClick={() => setMoreOpen((prev) => !prev)}
            disabled={busy}
          >
            <ChevronUpIcon />
          </button>
        </div>
      </div>

      {gitmojiOpen ? (
        <GitmojiPickerPopover
          anchorRef={gitmojiBtnRef}
          project={project}
          changes={status?.changes ?? []}
          commitOptions={commitOptions}
          inProgress={inProgress}
          onSelect={handleInsertGitmoji}
          onClose={() => {
            pendingCaretRef.current = null
            setGitmojiOpen(false)
          }}
        />
      ) : null}

      {templateOpen ? (
        <CommitTemplatePopover
          anchorRef={templateBtnRef}
          log={log}
          currentMessage={message}
          onSelect={handleSelectTemplate}
          onClose={() => setTemplateOpen(false)}
        />
      ) : null}

      {moreOpen ? (
        <CommitOptionsPopover
          anchorRef={groupRef}
          status={status}
          identity={identity}
          options={commitOptions}
          signOff={signOff}
          signOffItem={signOffItem}
          onSignOff={onSignOff}
          onChange={handleCommitOptionsChange}
          onClose={() => setMoreOpen(false)}
        />
      ) : null}
    </div>
  )
}
