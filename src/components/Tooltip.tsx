import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './Tooltip.css'

export interface TooltipItem {
  title?: ReactNode
  description?: ReactNode
  command?: string
}

interface TooltipProps {
  item: TooltipItem
  children: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  className?: string
  panelClassName?: string
}

interface TooltipPosition {
  left: number
  top: number
  placement: 'top' | 'bottom' | 'left' | 'right'
}

const GAP = 8
const MARGIN = 8
const CLOSE_DELAY_MS = 600

let activeCloser: (() => void) | null = null

export default function Tooltip({ item, children, side = 'top', className, panelClassName }: TooltipProps) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<TooltipPosition | null>(null)
  const triggerRef = useRef<HTMLSpanElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null)

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      globalThis.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const closeImmediately = useCallback(() => {
    clearCloseTimer()
    if (activeCloser === closeImmediately) activeCloser = null
    setOpen(false)
  }, [clearCloseTimer])

  const openTooltip = useCallback(() => {
    clearCloseTimer()
    if (activeCloser && activeCloser !== closeImmediately) {
      activeCloser()
    }
    activeCloser = closeImmediately
    setOpen(true)
  }, [clearCloseTimer, closeImmediately])

  const scheduleClose = useCallback(() => {
    clearCloseTimer()
    closeTimerRef.current = globalThis.setTimeout(() => {
      closeTimerRef.current = null
      closeImmediately()
    }, CLOSE_DELAY_MS)
  }, [clearCloseTimer, closeImmediately])

  useEffect(() => {
    return () => {
      clearCloseTimer()
      if (activeCloser === closeImmediately) activeCloser = null
    }
  }, [clearCloseTimer, closeImmediately])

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
      const maxLeft = Math.max(MARGIN, globalThis.innerWidth - box.width - MARGIN)
      const maxTop = Math.max(MARGIN, globalThis.innerHeight - box.height - MARGIN)

      let left = MARGIN
      let top = MARGIN

      if (placement === 'left' || placement === 'right') {
        if (placement === 'left' && anchor.left - box.width - GAP < MARGIN) placement = 'right'
        else if (placement === 'right' && anchor.right + box.width + GAP > globalThis.innerWidth - MARGIN) placement = 'left'

        const rawLeft = placement === 'left' ? anchor.left - GAP - box.width : anchor.right + GAP
        const rawTop = anchor.top + anchor.height / 2 - box.height / 2
        left = Math.min(Math.max(MARGIN, rawLeft), maxLeft)
        top = Math.min(Math.max(MARGIN, rawTop), maxTop)
      } else {
        if (placement === 'top' && anchor.top - box.height - GAP < MARGIN) placement = 'bottom'
        else if (placement === 'bottom' && anchor.bottom + box.height + GAP > globalThis.innerHeight - MARGIN) placement = 'top'

        const rawLeft = anchor.left + anchor.width / 2 - box.width / 2
        const rawTop = placement === 'top' ? anchor.top - GAP - box.height : anchor.bottom + GAP
        left = Math.min(Math.max(MARGIN, rawLeft), maxLeft)
        top = Math.min(Math.max(MARGIN, rawTop), maxTop)
      }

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
      if (!triggerRef.current?.contains(target) && !panelRef.current?.contains(target)) closeImmediately()
    }
    function onKey(event: Event) {
      if ((event as { key?: string }).key === 'Escape') closeImmediately()
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, closeImmediately])

  return (
    <span
      ref={triggerRef}
      className={className ? `tooltip ${className}` : 'tooltip'}
      onMouseEnter={openTooltip}
      onMouseLeave={scheduleClose}
      onFocus={openTooltip}
      onBlur={(event) => {
        if (panelRef.current?.contains(event.relatedTarget as Node | null)) return
        closeImmediately()
      }}
    >
      {children}
      {open
        ? createPortal(
            <div
              ref={panelRef}
              className={panelClassName ? `tooltip-panel ${panelClassName}` : 'tooltip-panel'}
              role="tooltip"
              data-side={position?.placement ?? side}
              onMouseEnter={openTooltip}
              onMouseLeave={scheduleClose}
              style={{
                left: position?.left ?? 0,
                top: position?.top ?? 0,
                visibility: position ? 'visible' : 'hidden',
              }}
            >
              {item.title ? <div className="tooltip-title">{item.title}</div> : null}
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
