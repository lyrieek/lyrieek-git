import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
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
  panelClassName?: string
}

interface TooltipPosition {
  left: number
  top: number
  placement: 'top' | 'bottom'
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

      if (placement === 'top' && anchor.top - box.height - GAP < MARGIN) placement = 'bottom'
      else if (placement === 'bottom' && anchor.bottom + box.height + GAP > globalThis.innerHeight - MARGIN) placement = 'top'

      const maxLeft = globalThis.innerWidth - box.width - MARGIN
      const left = Math.min(Math.max(MARGIN, anchor.left + anchor.width / 2 - box.width / 2), Math.max(MARGIN, maxLeft))
      const rawTop = placement === 'top' ? anchor.top - GAP - box.height : anchor.bottom + GAP
      const maxTop = globalThis.innerHeight - box.height - MARGIN
      const top = Math.min(Math.max(MARGIN, rawTop), Math.max(MARGIN, maxTop))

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
      onBlur={closeImmediately}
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
