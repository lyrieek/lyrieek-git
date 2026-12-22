import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import './DiffLineText.css'

const INITIAL_MAX_LINES = 3
const EXPAND_STEP_LINES = 10

interface DiffLineTextProps {
  text: string
  serverTruncated?: boolean
}

/**
 * Renders a single diff line with soft wrapping, clamped to 3 visual lines initially
 * and expandable by up to 10 lines per click when overflowed.
 */
export default function DiffLineText({ text, serverTruncated }: DiffLineTextProps) {
  const [visibleLines, setVisibleLines] = useState(INITIAL_MAX_LINES)
  const [isTruncated, setIsTruncated] = useState(false)
  const textRef = useRef<HTMLSpanElement | null>(null)

  useEffect(() => {
    setVisibleLines(INITIAL_MAX_LINES)
  }, [text])

  useLayoutEffect(() => {
    const el = textRef.current
    if (!el) return

    const measure = () => {
      if (el.clientHeight === 0) return
      setIsTruncated(el.scrollHeight > el.clientHeight + 1)
    }

    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [text, visibleLines])

  return (
    <span className="diff-text">
      <span ref={textRef} className="diff-text-clamped" style={{ '--diff-line-clamp': visibleLines } as CSSProperties}>
        {text === '' ? '\u00A0' : text}
      </span>
      {isTruncated || serverTruncated ? (
        <span className="diff-wrap-controls">
          {isTruncated ? (
            <>
              <span className="diff-wrap-badge">… 已省略（最多 {visibleLines} 行）</span>
              <button
                type="button"
                className="diff-wrap-expand-btn"
                title={`再展开最多 ${EXPAND_STEP_LINES} 行`}
                onClick={(event) => {
                  event.stopPropagation()
                  setVisibleLines((prev) => prev + EXPAND_STEP_LINES)
                }}
              >
                ▾ 展开 {EXPAND_STEP_LINES} 行
              </button>
            </>
          ) : null}
          {serverTruncated ? <span className="line-clip-badge"> …(截断至 500 字符)</span> : null}
        </span>
      ) : null}
    </span>
  )
}
