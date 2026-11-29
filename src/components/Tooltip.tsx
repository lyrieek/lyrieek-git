import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface TooltipItem {
  title: string
  description?: ReactNode
  command?: string
}

interface TooltipProps {
  item: TooltipItem
  children: ReactNode
  side?: 'top' | 'bottom'
  className?: string
}

interface TooltipPosition {
  left: number
  top: number
  placement: 'top' | 'bottom'
}

const GAP = 8
const MARGIN = 8

export default function Tooltip({ item, children, side = 'top', className }: TooltipProps) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<TooltipPosition | null>(null)
  const triggerRef = useRef<HTMLSpanElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null)
      return
    }

    function update() {
      const trigger = triggerRef.current
      const panel = panelRef.current
      if (!trigger || !panel) return

      const anchor = trigger.getBoundingClientRect()
      const box = panel.getBoundingClientRect()
      let placement = side

      if (placement === 'top' && anchor.top - box.height - GAP < MARGIN) placement = 'bottom'
      else if (placement === 'bottom' && anchor.bottom + box.height + GAP > globalThis.innerHeight - MARGIN) placement = 'top'

      const maxLeft = globalThis.innerWidth - box.width - MARGIN
      const left = Math.min(Math.max(MARGIN, anchor.left + anchor.width / 2 - box.width / 2), Math.max(MARGIN, maxLeft))
      const top = placement === 'top' ? anchor.top - GAP - box.height : anchor.bottom + GAP

      setPosition({ left, top, placement })
    }

    update()
    globalThis.addEventListener('resize', update)
    globalThis.addEventListener('scroll', update, true)
    return () => {
      globalThis.removeEventListener('resize', update)
      globalThis.removeEventListener('scroll', update, true)
    }
  }, [open, side])

  useEffect(() => {
    if (!open) return
    function close(event: Event) {
      const target = event.target as Node
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false)
    }
    function onKey(event: Event) {
      if ((event as { key?: string }).key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <span
      ref={triggerRef}
      className={className ? `tooltip ${className}` : 'tooltip'}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open
        ? createPortal(
            <div
              ref={panelRef}
              className="tooltip-panel"
              role="tooltip"
              data-side={position?.placement ?? side}
              style={{
                left: position?.left ?? 0,
                top: position?.top ?? 0,
                visibility: position ? 'visible' : 'hidden',
              }}
            >
              <div className="tooltip-title">{item.title}</div>
              {item.description ? <div className="tooltip-description">{item.description}</div> : null}
              {item.command ? (
                <div className="tooltip-command">
                  <code>{item.command}</code>
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </span>
  )
}
