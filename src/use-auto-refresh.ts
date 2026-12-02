import { useEffect, useRef } from 'react'

interface UseAutoRefreshOptions {
  enabled: boolean
  onRefresh: () => Promise<void> | void
  cooldownMs?: number
}

/**
 * Triggers a throttled refresh when the user returns to the browser tab or window.
 */
export function useAutoRefresh({ enabled, onRefresh, cooldownMs = 2000 }: UseAutoRefreshOptions) {
  const enabledRef = useRef(enabled)
  const onRefreshRef = useRef(onRefresh)
  const lastTriggeredAtRef = useRef(0)

  enabledRef.current = enabled
  onRefreshRef.current = onRefresh

  useEffect(() => {
    function trigger() {
      if (!enabledRef.current) return
      const now = Date.now()
      if (now - lastTriggeredAtRef.current < cooldownMs) return
      lastTriggeredAtRef.current = now
      onRefreshRef.current()
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') trigger()
    }

    window.addEventListener('focus', trigger)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('focus', trigger)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [cooldownMs])
}
