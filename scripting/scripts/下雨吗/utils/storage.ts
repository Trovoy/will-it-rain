import type { Lang, Settings, WeatherPayload } from "./types"

const SETTINGS_KEY = "rain_widget_settings_v1"
const CACHE_KEY = "rain_widget_cache_v1"
const NOTIFY_KEY = "rain_widget_notify_v1"
const GPS_KEY = "rain_widget_last_gps_v1"

const KC_CAIYUN = "rain_widget_caiyun_token"
const KC_QW_HOST = "rain_widget_qw_host"
const KC_QW_KEY = "rain_widget_qw_key"

export interface CachedGps {
  lng: number
  lat: number
  geoLng: number
  geoLat: number
  ts: number
}

function kcGet(key: string): string {
  try {
    return Keychain.get(key) || ""
  } catch {
    return ""
  }
}

function kcSet(key: string, val: string): void {
  try {
    if (val) Keychain.set(key, val)
    else Keychain.remove(key)
  } catch {
    // ignore keychain failure
  }
}

export const DEFAULT_SETTINGS: Settings = {
  provider: "qweather",
  caiyunToken: "",
  qweatherHost: "",
  qweatherKey: "",
  defaultPlace: "",
  activePlace: "",
  places: [],
  lang: "zh",
  notify: true,
  artLevel: "medium",
}

export function loadSettings(): Settings {
  try {
    const raw = Storage.get<Partial<Settings>>(SETTINGS_KEY) || {}
    // 敏感密钥优先从 Keychain 读取；若旧版本仍留在 Storage，则自动无感迁移到 Keychain 并清除明文
    let caiyunToken = kcGet(KC_CAIYUN)
    let qweatherHost = kcGet(KC_QW_HOST)
    let qweatherKey = kcGet(KC_QW_KEY)
    let needMigrate = false
    if (!caiyunToken && raw.caiyunToken) {
      caiyunToken = raw.caiyunToken
      kcSet(KC_CAIYUN, caiyunToken)
      needMigrate = true
    }
    if (!qweatherHost && raw.qweatherHost) {
      qweatherHost = raw.qweatherHost
      kcSet(KC_QW_HOST, qweatherHost)
      needMigrate = true
    }
    if (!qweatherKey && raw.qweatherKey) {
      qweatherKey = raw.qweatherKey
      kcSet(KC_QW_KEY, qweatherKey)
      needMigrate = true
    }
    const merged: Settings = {
      ...DEFAULT_SETTINGS,
      ...raw,
      caiyunToken,
      qweatherHost,
      qweatherKey,
      places: Array.isArray(raw.places) ? raw.places : [],
      provider: raw.provider === "caiyun" ? "caiyun" : raw.provider === "apple" ? "apple" : "qweather",
      artLevel:
        raw.artLevel === "off" || raw.artLevel === "soft" || raw.artLevel === "medium" || raw.artLevel === "bold"
          ? raw.artLevel
          : "medium",
    }
    if (needMigrate) saveSettings(merged)
    return merged
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(s: Settings): void {
  kcSet(KC_CAIYUN, s.caiyunToken.trim())
  kcSet(KC_QW_HOST, s.qweatherHost.trim())
  kcSet(KC_QW_KEY, s.qweatherKey.trim())
  // Storage 里不落盘明文密钥
  Storage.set(SETTINGS_KEY, {
    ...s,
    caiyunToken: "",
    qweatherHost: "",
    qweatherKey: "",
  })
}

export function readLastGps(): CachedGps | null {
  try {
    const g = Storage.get<CachedGps>(GPS_KEY)
    return g && typeof g.lat === "number" && typeof g.lng === "number" ? g : null
  } catch {
    return null
  }
}

export function writeLastGps(g: CachedGps): void {
  try {
    Storage.set(GPS_KEY, g)
  } catch {
    // ignore
  }
}

export function hasCredentials(s: Settings): boolean {
  if (s.provider === "apple") return true
  if (s.provider === "qweather") return Boolean(s.qweatherHost.trim() && s.qweatherKey.trim())
  return Boolean(s.caiyunToken.trim())
}

export function resolveLang(s?: Settings): Lang {
  const pref = (s || loadSettings()).lang
  if (pref === "en" || pref === "zh") return pref
  try {
    const code = String(
      (Array.isArray(Device.preferredLanguages) && Device.preferredLanguages[0]) ||
        Device.systemLanguageCode ||
        Device.systemLocale ||
        ""
    ).toLowerCase()
    if (code) return code.startsWith("zh") ? "zh" : "en"
  } catch {
    // ignore
  }
  return "zh"
}

type CacheMap = Record<string, WeatherPayload>

function readCacheMap(): CacheMap {
  try {
    const m = Storage.get<CacheMap>(CACHE_KEY)
    return m && typeof m === "object" ? m : {}
  } catch {
    return {}
  }
}

export function readCache(key: string): WeatherPayload | null {
  const m = readCacheMap()
  return m[key] || null
}

const MAX_CACHE_ENTRIES = 20

export function writeCache(key: string, payload: WeatherPayload): void {
  const m = readCacheMap()
  m[key] = payload
  const entries = Object.entries(m)
  if (entries.length > MAX_CACHE_ENTRIES) {
    entries.sort((a, b) => (b[1]?.fetchedAt || 0) - (a[1]?.fetchedAt || 0))
    const trimmed: CacheMap = {}
    for (const [k, v] of entries.slice(0, MAX_CACHE_ENTRIES)) trimmed[k] = v
    Storage.set(CACHE_KEY, trimmed)
    return
  }
  Storage.set(CACHE_KEY, m)
}

export function latestCache(): WeatherPayload | null {
  const vals = Object.values(readCacheMap()).filter((x) => x && x.fetchedAt && x.data)
  vals.sort((a, b) => b.fetchedAt - a.fetchedAt)
  return vals[0] || null
}

export function getLastNotifyTime(): number {
  return Storage.get<number>(NOTIFY_KEY) || 0
}

export function setLastNotifyTime(ts: number): void {
  Storage.set(NOTIFY_KEY, ts)
}
