import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as api from './api'
import type { UiSettings, UiSettingsPatch } from './types'
import { messageOf } from './use-repo-data'

export const DEFAULT_UI_SETTINGS: UiSettings = {
  gitmoji: {
    format: 'code',
    insertPosition: 'start',
    autoPrefix: true,
    tooltipMode: 'tooltip',
    statsScanLimit: 3000,
    topCount: 10,
  },
  historyFilter: {
    topAuthorCount: 10,
    pageSize: 200,
    gitmojiGridCols: 5,
  },
  commitTemplates: [],
}

interface UiSettingsContextValue {
  settings: UiSettings
  settingsPath: string
  platform: string
  loading: boolean
  saving: boolean
  error: string | null
  reload: () => Promise<void>
  updateSettings: (patch: UiSettingsPatch) => Promise<void>
}

const UiSettingsContext = createContext<UiSettingsContextValue>({
  settings: DEFAULT_UI_SETTINGS,
  settingsPath: '',
  platform: '',
  loading: false,
  saving: false,
  error: null,
  reload: () => Promise.resolve(),
  updateSettings: () => Promise.resolve(),
})

function mergeSettings(current: UiSettings, patch: UiSettingsPatch): UiSettings {
  return {
    gitmoji: patch.gitmoji ? { ...current.gitmoji, ...patch.gitmoji } : { ...current.gitmoji },
    historyFilter: patch.historyFilter ? { ...current.historyFilter, ...patch.historyFilter } : { ...current.historyFilter },
    commitTemplates: patch.commitTemplates
      ? patch.commitTemplates.map((item) => ({ ...item }))
      : current.commitTemplates.map((item) => ({ ...item })),
  }
}

export function UiSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UiSettings>(DEFAULT_UI_SETTINGS)
  const [settingsPath, setSettingsPath] = useState('')
  const [platform, setPlatform] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const settingsRef = useRef<UiSettings>(DEFAULT_UI_SETTINGS)
  settingsRef.current = settings

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.fetchUiSettings()
      setSettings(res.settings)
      setSettingsPath(res.path)
      setPlatform(res.platform)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  const updateSettings = useCallback(async (patch: UiSettingsPatch) => {
    const previous = settingsRef.current
    const optimistic = mergeSettings(previous, patch)
    setSettings(optimistic)
    setSaving(true)
    setError(null)
    try {
      const res = await api.updateUiSettings(patch)
      setSettings(res.settings)
      setSettingsPath(res.path)
      setPlatform(res.platform)
    } catch (err) {
      setSettings(previous)
      setError(messageOf(err))
    } finally {
      setSaving(false)
    }
  }, [])

  const value = useMemo<UiSettingsContextValue>(
    () => ({ settings, settingsPath, platform, loading, saving, error, reload, updateSettings }),
    [settings, settingsPath, platform, loading, saving, error, reload, updateSettings],
  )

  return <UiSettingsContext.Provider value={value}>{children}</UiSettingsContext.Provider>
}

export function useUiSettings(): UiSettingsContextValue {
  return useContext(UiSettingsContext)
}
