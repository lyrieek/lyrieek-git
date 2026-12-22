import Tooltip, { type TooltipItem } from './Tooltip'
import './CheckboxList.css'

export interface CheckboxListItem {
  key: string
  label: string
  count?: number
  title?: string
  tooltip?: TooltipItem
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right'
  tooltipPanelClassName?: string
}

interface CheckboxListProps {
  items: CheckboxListItem[]
  selected: string[]
  onChange: (next: string[]) => void
  emptyText?: string
  className?: string
}

export default function CheckboxList({ items, selected, onChange, emptyText = '暂无可选项', className }: CheckboxListProps) {
  function toggle(key: string) {
    if (selected.includes(key)) {
      onChange(selected.filter((item) => item !== key))
    } else {
      onChange([...selected, key])
    }
  }

  if (items.length === 0) {
    return <p className="empty">{emptyText}</p>
  }

  return (
    <div className={className ? `sidebar-filter-options checkbox-list ${className}` : 'sidebar-filter-options checkbox-list'}>
      {items.map((item) => {
        const checked = selected.includes(item.key)
        const row = (
          <label
            key={item.key}
            className={`sidebar-filter-option checkbox-list-option${checked ? ' active' : ''}`}
            title={item.tooltip ? '' : item.title}
          >
            <span className="checkbox-list-main">
              <input type="checkbox" checked={checked} onChange={() => toggle(item.key)} />
              <span className="checkbox-list-label">{item.label}</span>
            </span>
            {typeof item.count === 'number' ? <span className="checkbox-list-count">{item.count}</span> : null}
          </label>
        )

        if (!item.tooltip) return row

        return (
          <Tooltip
            key={item.key}
            item={item.tooltip}
            side={item.tooltipSide ?? 'bottom'}
            className="checkbox-list-tooltip"
            panelClassName={item.tooltipPanelClassName}
          >
            {row}
          </Tooltip>
        )
      })}
    </div>
  )
}
