import type { ReactNode } from 'react'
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

interface UiSettingsSectionProps {
  openLabel: string
  onOpenSettingsFile: () => void
}

export default function UiSettingsSection({ openLabel, onOpenSettingsFile }: UiSettingsSectionProps) {
  const { settings, settingsPath, loading, saving, error, updateSettings } = useUiSettings()
  const { format, insertPosition, autoPrefix, tooltipMode } = settings.gitmoji
  const disabled = loading || saving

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
            value={format}
            disabled={disabled}
            options={[
              { value: 'code', label: ':短码:', title: '插入 :sparkles: 等短码' },
              { value: 'emoji', label: 'Emoji', title: '直接插入 Unicode 表情' },
            ]}
            onChange={(next) => updateSettings({ gitmoji: { format: next } })}
          />
        </UiSettingRow>

        <UiSettingRow
          settingKey="gitmoji.insertPosition"
          title="点击插入位置"
          description="默认插入第一行开头，仍支持连续添加多个 gitmoji；可改为插入光标处"
        >
          <SegmentedOption
            label="点击插入位置"
            value={insertPosition}
            disabled={disabled}
            options={[
              { value: 'start', label: '第一行开头', title: '固定前置到第一行开头' },
              { value: 'cursor', label: '光标位置', title: '插入到当前光标或选区位置' },
            ]}
            onChange={(next) => updateSettings({ gitmoji: { insertPosition: next } })}
          />
        </UiSettingRow>

        <UiSettingRow
          settingKey="gitmoji.tooltipMode"
          title="图标悬停提示"
          description="默认使用项目统一的 Tooltip 弹窗，可切换为浏览器原生 DOM title 提示"
        >
          <SegmentedOption
            label="图标悬停提示"
            value={tooltipMode}
            disabled={disabled}
            options={[
              { value: 'tooltip', label: 'Tooltip 弹窗', title: '使用项目通用 Tooltip 组件' },
              { value: 'title', label: '原生 title', title: '使用 DOM 原生 title 属性' },
            ]}
            onChange={(next) => updateSettings({ gitmoji: { tooltipMode: next } })}
          />
        </UiSettingRow>

        <UiSettingRow
          settingKey="gitmoji.autoPrefix"
          title="联动提交前缀"
          description="默认关闭；开启后插入有对应类型的 gitmoji 时自动补充如 feat: / fix: 前缀（已有前缀时不重复添加）"
        >
          <label className="settings-switch">
            <input
              type="checkbox"
              checked={autoPrefix}
              disabled={disabled}
              onChange={(event) => updateSettings({ gitmoji: { autoPrefix: event.target.checked } })}
            />
            <span>{autoPrefix ? '已开启' : '已关闭'}</span>
          </label>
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
