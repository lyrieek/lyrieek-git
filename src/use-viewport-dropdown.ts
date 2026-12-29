import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react'

export interface UseViewportDropdownOptions {
  open: boolean
  triggerRef: RefObject<HTMLElement | null>
  /** 距离视口底部的留白（px），默认 30 */
  bottomOffset?: number
  /** 弹层与触发器之间的间距（px），默认 4 */
  gap?: number
  /** 最小可用高度（px），默认 160 */
  minHeight?: number
  /** 弹层 z-index，默认 200 */
  zIndex?: number
  /** 忽略来自这些容器内部的 scroll 事件，避免列表自身滚动触发重算 */
  ignoreScrollRef?: RefObject<HTMLElement | null>
}

export interface ViewportDropdownPosition {
  style: CSSProperties
  maxHeight: number
}

function measure(trigger: HTMLElement, bottomOffset: number, gap: number, minHeight: number, zIndex: number): ViewportDropdownPosition {
  const rect = trigger.getBoundingClientRect()
  const vw = globalThis.innerWidth
  const vh = globalThis.innerHeight
  const top = Math.round(rect.bottom + gap)
  const width = Math.round(Math.min(rect.width, Math.max(200, vw - 16)))
  const left = Math.round(Math.max(8, Math.min(rect.left, vw - width - 8)))
  const available = Math.floor(vh - top - bottomOffset)
  const maxHeight = Math.max(minHeight, available)
  return {
    maxHeight,
    style: {
      position: 'fixed',
      top,
      left,
      width,
      maxHeight,
      zIndex,
    },
  }
}

export function useViewportDropdown({
  open,
  triggerRef,
  bottomOffset = 30,
  gap = 4,
  minHeight = 160,
  zIndex = 200,
  ignoreScrollRef,
}: UseViewportDropdownOptions): ViewportDropdownPosition | null {
  const [position, setPosition] = useState<ViewportDropdownPosition | null>(null)

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null)
      return
    }
    const update = () => {
      const trigger = triggerRef.current
      if (!trigger) return
      setPosition(measure(trigger, bottomOffset, gap, minHeight, zIndex))
    }
    update()

    const onScroll = (event: Event) => {
      const target = event.target as Node | null
      if (target && ignoreScrollRef?.current?.contains(target)) return
      update()
    }

    globalThis.addEventListener('resize', update)
    globalThis.addEventListener('scroll', onScroll, true)
    return () => {
      globalThis.removeEventListener('resize', update)
      globalThis.removeEventListener('scroll', onScroll, true)
    }
  }, [open, triggerRef, bottomOffset, gap, minHeight, zIndex, ignoreScrollRef])

  return position
}
