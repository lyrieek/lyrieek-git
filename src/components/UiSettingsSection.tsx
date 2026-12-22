import { useEffect, useState, type ReactNode } from 'react'
import type { GitmojiSettings, HistoryFilterSettings, UiSettingsPatch } from '../types'
import { useUiSettings } from '../use-ui-settings'
import CommitMessageText from './commit/CommitMessageText'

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

function SegmentedOption<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string; title?: string }[]
  disabled: boolean
  onChange: (next: T) => void
}) {
  return (
    <div className="settings-segmented" role="group" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={value === opt.value ? 'active' : ''}
          disabled={disabled}
          title={opt.title}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

function NumberSettingInput({
  value,
  min,
  max,
  step = 1,
  unit,
  disabled,
  ariaLabel,
  onCommit,
}: {
  value: number
  min: number
  max: number
  step?: number
  unit: string
  disabled: boolean
  ariaLabel: string
  onCommit: (next: number) => void
}) {
  const [draft, setDraft] = useState(String(value))

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  function commit() {
    const parsed = Number(draft.trim())
    if (!Number.isFinite(parsed)) {
      setDraft(String(value))
      return
    }
    const clamped = Math.min(Math.max(Math.trunc(parsed), min), max)
    setDraft(String(clamped))
    if (clamped !== value) onCommit(clamped)
  }

  return (
    <div className="settings-number-wrap">
      <input
        type="number"
        className="settings-number-input"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={draft}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commit()
            event.currentTarget.blur()
          }
          if (event.key === 'Escape') {
            setDraft(String(value))
            event.currentTarget.blur()
          }
        }}
      />
      <span className="settings-number-unit">{unit}</span>
    </div>
  )
}

function UiSettingRow({ settingKey, title, description, children }: { settingKey: string; title: string; description: string; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-env-key-wrap">
        <div className="settings-env-key-line">
          <span className="settings-ui-title">{title}</span>
          <code className="settings-ui-key">{settingKey}</code>
        </div>
        <span className="settings-env-desc" title={description}>
          {description}
        </span>
      </div>
      <div className="settings-ui-control-cell">{children}</div>
    </div>
  )
}

function GitmojiSettingsCard({
  gitmoji,
  settingsPath,
  openLabel,
  disabled,
  error,
  onOpenSettingsFile,
  onUpdate,
}: {
  gitmoji: GitmojiSettings
  settingsPath: string
  openLabel: string
  disabled: boolean
  error: string | null
  onOpenSettingsFile: () => void
  onUpdate: (patch: UiSettingsPatch) => void
}) {
  return (
    <section className="settings-group">
      <div className="settings-group-head">
        <div className="settings-group-title-wrap">
          <h3 className="settings-group-title">Gitmoji</h3>
          <span className="settings-group-path" title={settingsPath || 'settings.json'}>
            {settingsPath || 'settings.json'}
          </span>
        </div>
        <div className="settings-group-actions">
          <button
            type="button"
            className="settings-mini-btn"
            onClick={onOpenSettingsFile}
            disabled={disabled}
            title={settingsPath || 'settings.json'}
          >
            <FolderOpenIcon />
            <span>{openLabel}</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="settings-error" role="alert">
          {error}
        </div>
      ) : null}

      <div className="settings-table">
        <UiSettingRow settingKey="gitmoji.format" title="默认插入格式" description="控制选择器点击后写入提交信息的内容（默认 :短码:）">
          <SegmentedOption
            label="默认插入格式"
            value={gitmoji.format}
            disabled={disabled}
            options={[
              { value: 'code', label: ':短码:', title: '插入 :sparkles: 等短码' },
              { value: 'emoji', label: 'Emoji', title: '直接插入 Unicode 表情' },
            ]}
            onChange={(next) => onUpdate({ gitmoji: { format: next } })}
          />
        </UiSettingRow>

        <UiSettingRow
          settingKey="gitmoji.insertPosition"
          title="点击插入位置"
          description="默认插入第一行开头，仍支持连续添加多个 gitmoji；可改为插入光标处"
        >
          <SegmentedOption
            label="点击插入位置"
            value={gitmoji.insertPosition}
            disabled={disabled}
            options={[
              { value: 'start', label: '第一行开头', title: '固定前置到第一行开头' },
              { value: 'cursor', label: '光标位置', title: '插入到当前光标或选区位置' },
            ]}
            onChange={(next) => onUpdate({ gitmoji: { insertPosition: next } })}
          />
        </UiSettingRow>

        <UiSettingRow
          settingKey="gitmoji.tooltipMode"
          title="图标悬停提示"
          description="默认使用项目统一的 Tooltip 弹窗，可切换为浏览器原生 DOM title 提示"
        >
          <SegmentedOption
            label="图标悬停提示"
            value={gitmoji.tooltipMode}
            disabled={disabled}
            options={[
              { value: 'tooltip', label: 'Tooltip 弹窗', title: '使用项目通用 Tooltip 组件' },
              { value: 'title', label: '原生 title', title: '使用 DOM 原生 title 属性' },
            ]}
            onChange={(next) => onUpdate({ gitmoji: { tooltipMode: next } })}
          />
        </UiSettingRow>

        <UiSettingRow
          settingKey="gitmoji.autoPrefix"
          title="联动提交前缀"
          description="默认开启；插入有对应类型的 gitmoji 时自动补充如 feat: / fix: 前缀（已有前缀时不重复添加）"
        >
          <label className="settings-switch">
            <input
              type="checkbox"
              checked={gitmoji.autoPrefix}
              disabled={disabled}
              onChange={(event) => onUpdate({ gitmoji: { autoPrefix: event.target.checked } })}
            />
            <span>{gitmoji.autoPrefix ? '已开启' : '已关闭'}</span>
          </label>
        </UiSettingRow>

        <UiSettingRow
          settingKey="gitmoji.statsScanLimit"
          title="频率统计扫描条数"
          description="统计常用 Gitmoji 时扫描的最近提交数量（范围 100 – 20000，默认 3000）"
        >
          <NumberSettingInput
            ariaLabel="频率统计扫描条数"
            value={gitmoji.statsScanLimit}
            min={100}
            max={20_000}
            step={100}
            unit="条"
            disabled={disabled}
            onCommit={(next) => onUpdate({ gitmoji: { statsScanLimit: next } })}
          />
        </UiSettingRow>

        <UiSettingRow
          settingKey="gitmoji.topCount"
          title="高频置顶数量"
          description="按频率统计置顶到 Grid 前面的 Gitmoji 数量（范围 3 – 30，默认 10）"
        >
          <NumberSettingInput
            ariaLabel="高频置顶数量"
            value={gitmoji.topCount}
            min={3}
            max={30}
            unit="个"
            disabled={disabled}
            onCommit={(next) => onUpdate({ gitmoji: { topCount: next } })}
          />
        </UiSettingRow>

        <div className="settings-preview-row">
          <span className="settings-preview-label">效果预览（悬停图标查看提示）</span>
          <span className="settings-preview-sample">
            <CommitMessageText text=":sparkles: feat: 支持 gitmoji 界面设置" />
          </span>
        </div>
      </div>
    </section>
  )
}

function HistoryFilterSettingsCard({
  historyFilter,
  disabled,
  onUpdate,
}: {
  historyFilter: HistoryFilterSettings
  disabled: boolean
  onUpdate: (patch: UiSettingsPatch) => void
}) {
  return (
    <section className="settings-group">
      <div className="settings-group-head">
        <div className="settings-group-title-wrap">
          <h3 className="settings-group-title">历史筛选卡片</h3>
          <span className="settings-group-path">history-filter-cards</span>
        </div>
      </div>

      <div className="settings-table">
        <UiSettingRow
          settingKey="historyFilter.topAuthorCount"
          title="作者卡片显示数量"
          description="超过此数量时末尾折叠为“其他人”（范围 3 – 50，默认 10）"
        >
          <NumberSettingInput
            ariaLabel="作者卡片显示数量"
            value={historyFilter.topAuthorCount}
            min={3}
            max={50}
            unit="位"
            disabled={disabled}
            onCommit={(next) => onUpdate({ historyFilter: { topAuthorCount: next } })}
          />
        </UiSettingRow>

        <UiSettingRow
          settingKey="historyFilter.pageSize"
          title="筛选结果拉取上限"
          description="启用作者/Gitmoji/时间筛选时最多返回的提交条数（范围 30 – 500，默认 200）"
        >
          <NumberSettingInput
            ariaLabel="筛选结果拉取上限"
            value={historyFilter.pageSize}
            min={30}
            max={500}
            step={10}
            unit="条"
            disabled={disabled}
            onCommit={(next) => onUpdate({ historyFilter: { pageSize: next } })}
          />
        </UiSettingRow>

        <UiSettingRow
          settingKey="historyFilter.gitmojiGridCols"
          title="Gitmoji 筛选网格列数"
          description="历史筛选卡片中 Gitmoji Grid 的每行列数（范围 3 – 8，默认 5）"
        >
          <NumberSettingInput
            ariaLabel="Gitmoji 筛选网格列数"
            value={historyFilter.gitmojiGridCols}
            min={3}
            max={8}
            unit="列"
            disabled={disabled}
            onCommit={(next) => onUpdate({ historyFilter: { gitmojiGridCols: next } })}
          />
        </UiSettingRow>
      </div>
    </section>
  )
}

interface UiSettingsSectionProps {
  openLabel: string
  onOpenSettingsFile: () => void
}

export default function UiSettingsSection({ openLabel, onOpenSettingsFile }: UiSettingsSectionProps) {
  const { settings, settingsPath, loading, saving, error, updateSettings } = useUiSettings()
  const disabled = loading || saving

  return (
    <>
      <GitmojiSettingsCard
        gitmoji={settings.gitmoji}
        settingsPath={settingsPath}
        openLabel={openLabel}
        disabled={disabled}
        error={error}
        onOpenSettingsFile={onOpenSettingsFile}
        onUpdate={updateSettings}
      />
      <HistoryFilterSettingsCard historyFilter={settings.historyFilter} disabled={disabled} onUpdate={updateSettings} />
    </>
  )
}
