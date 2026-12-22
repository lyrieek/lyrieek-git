import type { LogFilterItem } from '../types'
import type { TooltipItem } from './Tooltip'
import './author-tooltip.css'

export const AUTHOR_MERGED_TOOLTIP_PANEL_CLASS = 'author-merged-tooltip-panel'

export function buildMergedAuthorTooltip(item: LogFilterItem): TooltipItem | null {
  const details = item.mergedDetails ?? []
  if (details.length === 0) return null
  return {
    title: `已合并至「${item.label}」（共 ${details.length} 个作者）`,
    description: (
      <div className="author-merged-tooltip-list">
        {details.map((detail) => (
          <div key={detail.name} className="author-merged-tooltip-item">
            <span className="author-merged-tooltip-name">{detail.name}</span>
            <span className="author-merged-tooltip-emails">{detail.emails.length > 0 ? detail.emails.join('、') : '无邮箱'}</span>
          </div>
        ))}
      </div>
    ),
  }
}
