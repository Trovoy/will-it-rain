import { AbortController, Notification, fetch, type RequestInit } from "scripting"
import type { Lang, Provider, SavedPlace, Settings, WeatherPayload, WeatherResult } from "./types"
import {
  getLastNotifyTime,
  hasCredentials,
  loadSettings,
  readCache,
  readLastGps,
  resolveLang,
  setLastNotifyTime,
  writeCache,
  writeLastGps,
} from "./storage"
import { UI_TEXT, isNight, verdict } from "./verdict"

const CAIYUN_API = "https://api.caiyunapp.com/v2.6"

const REFRESH_PLAN: Record<Provider, { urgent: number; normal: number; calm: number; night: number }> = {
  qweather: { urgent: 5, normal: 15, calm: 30, night: 60 },
  caiyun: { urgent: 15, normal: 30, calm: 60, night: 90 },
  apple: { urgent: 15, normal: 30, calm: 60, night: 90 },
}

const NOTIFY_CFG = { leadMinutes: 30, cooldownHours: 3, quietFrom: 23, quietTo: 7 }
const GPS_REUSE_MS = 15 * 60 * 1000 // 后台刷新 15 分钟内复用上次 GPS 坐标，省电提速
const GPS_FALLBACK_MS = 2 * 3600 * 1000 // 定位失败时最多降级复用 2 小时内的坐标

function withTimeout<T>(promise: Promise<T>, ms: number, label = "请求超时"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), Math.max(500, ms))
    promise.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      }
    )
  })
}

async function fetchJson(url: string, init: RequestInit | undefined, timeoutMs: number): Promise<{ status: number; json: any }> {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), Math.max(800, timeoutMs))
  try {
    const res = await fetch(url, { ...(init || {}), signal: ac.signal })
    const json = await res.json()
    return { status: res.status, json }
  } catch (e) {
    if (ac.signal.aborted) throw new Error(`网络超时（${Math.round(timeoutMs / 1000)} 秒）`)
    throw e
  } finally {
    clearTimeout(timer)
  }
}

export function localIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function wgs84ToGcj02(lng: number, lat: number): [number, number] {
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) return [lng, lat]
  const PI = Math.PI
  const a = 6378245.0
  const ee = 0.00669342162296594323
  const x = lng - 105.0
  const y = lat - 35.0
  let dLat = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  dLat += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0
  dLat += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0
  dLat += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0
  let dLng = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  dLng += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0
  dLng += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0
  dLng += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0
  const radLat = (lat / 180.0) * PI
  let magic = Math.sin(radLat)
  magic = 1 - ee * magic * magic
  const sqrtMagic = Math.sqrt(magic)
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * PI)
  dLng = (dLng * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * PI)
  return [lng + dLng, lat + dLat]
}

interface ResolvedLoc {
  key: string
  name: string
  lng?: number
  lat?: number
  geoLng?: number
  geoLat?: number
  countryCode?: string
  gps?: boolean
  level?: "city" | "district"
}

export function resolveLocation(st: Settings, lang: Lang, widgetParam?: string | null): ResolvedLoc {
  const param = (widgetParam || "").trim()
  const raw = param || st.activePlace || st.defaultPlace
  const choice = raw === "__gps__" ? "" : raw

  if (choice) {
    const parts = choice.split(/[,，\s]+/)
    if (parts.length >= 2 && !isNaN(+parts[0]) && !isNaN(+parts[1]) && parts[0] !== "" && parts[1] !== "") {
      return { key: `${+parts[0]},${+parts[1]}`, lng: +parts[0], lat: +parts[1], name: parts.slice(2).join(" ") }
    }
    const p = st.places.find((x) => x.name === choice)
    if (p) {
      const display = p.custom === false && p.names && p.names[lang] ? p.names[lang]! : p.name
      return {
        key: p.name,
        lng: p.lng,
        lat: p.lat,
        geoLng: p.wgsLng,
        geoLat: p.wgsLat,
        countryCode: p.countryCode,
        name: display,
        level: p.level || "district",
      }
    }
    // 若通过小组件 Parameter 显式指定了不存在的地点名，明确提示而非静默退回 GPS
    if (param) {
      throw new Error(lang === "en" ? `Saved place "${param}" not found. Add it in the app first.` : `未找到已保存地点“${param}”，请先在 App 里添加`)
    }
  }
  return { key: "gps", name: "", gps: true }
}

interface GeoInfo {
  name: string
  countryCode: string
  adminArea?: string
  country?: string
}

async function reverseGeocodeInfo(lat: number, lng: number, lang: Lang, level?: "city" | "district"): Promise<GeoInfo> {
  try {
    const place = await Location.reverseGeocode({
      latitude: lat,
      longitude: lng,
      locale: lang === "en" ? "en_US" : "zh_CN",
    })
    const p = Array.isArray(place) ? place[0] : place
    if (!p) return { name: "", countryCode: "" }
    const name =
      level === "city"
        ? p.locality || p.subAdministrativeArea || p.administrativeArea || p.subLocality || ""
        : p.subLocality || p.locality || p.name || ""
    return {
      name,
      countryCode: String(p.isoCountryCode || "").toUpperCase(),
      adminArea: String(p.administrativeArea || ""),
      country: String(p.country || ""),
    }
  } catch {
    return { name: "", countryCode: "" }
  }
}

const HMT_RE = /香港|澳门|澳門|台湾|臺灣|Hong Kong|Macau|Macao|Taiwan/i

/** 判断坐标是否位于中国大陆以外（优先用系统反查的 isoCountryCode 与港澳台行政区名，兜底用经纬度范围） */
export function isOutsideChinaMainland(lng: number, lat: number, countryCode?: string, adminArea?: string, country?: string): boolean {
  if (adminArea && HMT_RE.test(adminArea)) return true
  if (country && HMT_RE.test(country)) return true
  if (countryCode) return countryCode.toUpperCase() !== "CN"
  // 粗略排除常见港澳台矩形（香港/澳门 22.1~22.6N 113.5~114.5E，台湾 21.8~25.4N 119.9~122.1E）
  if (lat >= 22.1 && lat <= 22.6 && lng >= 113.5 && lng <= 114.5) return true
  if (lat >= 21.8 && lat <= 25.4 && lng >= 119.9 && lng <= 122.1) return true
  return lng < 73.5 || lng > 135.1 || lat < 18.1 || lat > 53.6
}

function toCelsius(u?: UnitTemperature): number {
  if (!u || typeof u.value !== "number") return 0
  const sym = String(u.symbol || "")
  if (/f|℉/i.test(sym)) return ((u.value - 32) * 5) / 9
  if (/k/i.test(sym)) return u.value - 273.15
  return u.value
}

function toMm(u?: UnitLength): number {
  if (!u || typeof u.value !== "number") return 0
  const sym = String(u.symbol || "").toLowerCase()
  if (sym.includes("km")) return u.value * 1e6
  if (sym.includes("in")) return u.value * 25.4
  if (sym.includes("cm")) return u.value * 10
  if (sym === "m") return u.value * 1000
  return u.value
}

function toMmPerHour(u?: UnitSpeed): number {
  if (!u || typeof u.value !== "number") return 0
  const sym = String(u.symbol || "").toLowerCase().replace(/\s+/g, "")
  if (sym.includes("mm")) return u.value
  if (sym.includes("in")) return u.value * 25.4
  if (sym.includes("cm")) return u.value * 10
  if (sym.includes("km") || sym.includes("kph")) return u.value * 1e6
  if (sym.includes("mph") || sym.includes("mi/h")) return u.value * 1609344
  if (sym === "m/s" || sym.includes("m/s")) return u.value * 3.6e6
  return u.value
}

function fallbackPrecipIntensity(skycon: string): number {
  if (/STORM_(RAIN|SNOW)/.test(skycon)) return 55
  if (/HEAVY_(RAIN|SNOW)/.test(skycon)) return 15
  if (/MODERATE_(RAIN|SNOW)/.test(skycon)) return 4
  if (/LIGHT_(RAIN|SNOW)/.test(skycon)) return 0.5
  return 0
}

function appleSkycon(condition: string, daylight: boolean): string {
  const c = String(condition || "")
  if (c === "clear" || c === "mostlyClear" || c === "hot" || c === "frigid") return daylight ? "CLEAR_DAY" : "CLEAR_NIGHT"
  if (c === "partlyCloudy" || c === "mostlyCloudy") return daylight ? "PARTLY_CLOUDY_DAY" : "PARTLY_CLOUDY_NIGHT"
  if (c === "cloudy") return "CLOUDY"
  if (c === "drizzle" || c === "sunShowers" || c === "freezingDrizzle") return "LIGHT_RAIN"
  if (c === "rain" || c === "freezingRain") return "MODERATE_RAIN"
  if (c === "heavyRain") return "HEAVY_RAIN"
  if (/thunderstorm|storm|hurricane|hail/i.test(c)) return "STORM_RAIN"
  if (c === "heavySnow" || c === "blizzard" || c === "blowingSnow") return "HEAVY_SNOW"
  if (c === "snow") return "MODERATE_SNOW"
  if (/snow|flurr|sleet|wintry/i.test(c)) return "LIGHT_SNOW"
  if (c === "haze" || c === "smoky") return "MODERATE_HAZE"
  if (c === "foggy") return "FOG"
  if (c === "blowingDust") return "DUST"
  if (c === "breezy" || c === "windy") return "WIND"
  return "CLOUDY"
}

function appleTs(ts?: number): Date | null {
  if (typeof ts !== "number" || isNaN(ts)) return null
  return new Date(ts < 1e12 ? ts * 1000 : ts)
}

async function fetchAppleWeather(loc: { lng: number; lat: number }, timeoutMs: number) {
  const pt = { latitude: loc.lat, longitude: loc.lng }
  const [cur, hourly, daily] = await withTimeout(
    Promise.all([
      Weather.requestCurrent(pt),
      Weather.requestHourlyForecast(pt),
      Weather.requestDailyForecast(pt).catch(() => null),
    ]),
    timeoutMs,
    "Apple 天气超时"
  )

  const hrs = (hourly?.forecast || []).slice(0, 24)
  const at = hrs.map((h, i) => localIso(appleTs(h.date) || new Date(Date.now() + i * 3600e3)))
  const d0 = daily?.forecast?.[0]
  const sr = appleTs(d0?.sun?.sunrise)
  const ss = appleTs(d0?.sun?.sunset)
  const astro =
    sr && ss
      ? { astro: [{ sunrise: { time: localIso(sr).slice(11, 16) }, sunset: { time: localIso(ss).slice(11, 16) } }] }
      : {}

  const curSky = appleSkycon(cur.condition, cur.isDaylight)
  const rawIntensity = toMmPerHour(cur.precipitationIntensity)
  const intensity = rawIntensity >= 0.08 ? rawIntensity : fallbackPrecipIntensity(curSky)
  const snowHint =
    /SNOW/.test(curSky) || hrs.slice(0, 6).some((h) => /snow|flurr|sleet|blizzard/i.test(String(h.condition || "")))

  const result: WeatherResult = {
    realtime: {
      temperature: toCelsius(cur.temperature),
      skycon: curSky,
      precipitation: { local: { status: "ok", intensity } },
    },
    hourly: {
      precipitation: hrs.map((h, i) => ({
        datetime: at[i],
        value: toMm(h.precipitationAmount),
        probability: Math.round((h.precipitationChance || 0) <= 1 ? (h.precipitationChance || 0) * 100 : h.precipitationChance || 0),
      })),
      skycon: hrs.map((h, i) => ({ datetime: at[i], value: appleSkycon(h.condition, h.isDaylight) })),
      temperature: hrs.map((h, i) => ({ datetime: at[i], value: toCelsius(h.temperature) })),
    },
    daily: astro,
    alert: { content: [] },
    snowHint,
    isNightNow: !cur.isDaylight,
  }

  return {
    status: "ok",
    server_time: Math.floor(Date.now() / 1000),
    result,
  }
}

async function fetchCaiyun(loc: { lng: number; lat: number }, token: string, lang: Lang, timeoutMs: number) {
  const url =
    `${CAIYUN_API}/${token}/${loc.lng.toFixed(4)},${loc.lat.toFixed(4)}/weather` +
    `?alert=true&dailysteps=1&hourlysteps=24&unit=metric:v2&lang=${lang === "en" ? "en_US" : "zh_CN"}`
  const { json: data } = await fetchJson(url, undefined, timeoutMs)
  if (data.status !== "ok" || !data.result) throw new Error(data.error || data.status || "彩云接口返回异常")
  return data
}

function qwSkycon(code: number | string | undefined, night: boolean): string {
  const c = parseInt(String(code ?? ""), 10)
  const n = night || (c >= 150 && c < 200)
  if (c === 100 || c === 150) return n ? "CLEAR_NIGHT" : "CLEAR_DAY"
  if ((c >= 101 && c <= 103) || (c >= 151 && c <= 153)) return n ? "PARTLY_CLOUDY_NIGHT" : "PARTLY_CLOUDY_DAY"
  if (c === 104) return "CLOUDY"
  if (c >= 300 && c < 400) {
    if ([306, 315].includes(c)) return "MODERATE_RAIN"
    if ([301, 307, 316, 351].includes(c)) return "HEAVY_RAIN"
    if ([302, 303, 304, 308, 310, 311, 312, 317, 318].includes(c)) return "STORM_RAIN"
    return "LIGHT_RAIN"
  }
  if (c >= 400 && c < 500) {
    if ([401, 408].includes(c)) return "MODERATE_SNOW"
    if ([402, 409].includes(c)) return "HEAVY_SNOW"
    if ([403, 410].includes(c)) return "STORM_SNOW"
    return "LIGHT_SNOW"
  }
  if ([502, 511].includes(c)) return "MODERATE_HAZE"
  if ([512, 513].includes(c)) return "HEAVY_HAZE"
  if (c === 504) return "DUST"
  if ([503, 507, 508].includes(c)) return "SAND"
  if (c >= 500 && c <= 515) return "FOG"
  return "CLOUDY"
}

async function fetchQWeather(
  loc: { lng: number; lat: number },
  st: Settings,
  lang: Lang,
  cache: WeatherPayload | null,
  timeoutMs: number
) {
  const host = st.qweatherHost.trim().replace(/^https?:\/\//, "").replace(/[\/?#].*$/, "")
  const key = st.qweatherKey.trim()
  const lat = loc.lat.toFixed(2)
  const lng = loc.lng.toFixed(2)
  const l = lang === "en" ? "en" : "zh"

  const get = async (path: string, optional = false) => {
    try {
      const { status, json } = await fetchJson(`https://${host}${path}`, { headers: { "X-QW-Api-Key": key } }, timeoutMs)
      if (status >= 400 || json?.error || (json?.code && json.code !== "200")) {
        if (optional) return null
        const err = json?.error
        throw new Error(err ? `${err.status || status} ${err.title || ""} ${err.detail || ""}`.trim() : `HTTP ${status}`)
      }
      return json
    } catch (e) {
      if (optional) return null
      throw e
    }
  }

  const today = localIso(new Date()).slice(0, 10)
  const astroCoord = `${loc.lat.toFixed(1)},${loc.lng.toFixed(1)}`
  const old = cache?.data
  const sameAstroArea = (() => {
    if (!old?.qwAstroCoord) return false
    const [oLat, oLng] = old.qwAstroCoord.split(",").map(Number)
    return !isNaN(oLat) && !isNaN(oLng) && Math.abs(oLat - loc.lat) < 1 && Math.abs(oLng - loc.lng) < 1
  })()
  const keepDaily = Boolean(old && old.qwAstroDate === today && sameAstroArea && old.result?.daily)

  const [cur, hourly, minutely, alerts, dailyRaw] = await Promise.all([
    get(`/weather/v1/current/${lat}/${lng}?lang=${l}`),
    get(`/weather/v1/hourly/${lat}/${lng}?hours=24&lang=${l}`),
    get(`/v7/minutely/5m?location=${lng},${lat}&lang=${l}`, true),
    get(`/weatheralert/v1/current/${lat}/${lng}?lang=${l}`, true),
    keepDaily ? null : get(`/weather/v1/daily/${lat}/${lng}?days=1&lang=${l}`, true),
  ])

  const d0 = dailyRaw?.days?.[0]
  const daily =
    keepDaily && old
      ? old.result.daily
      : d0?.astro?.sunrise && d0?.astro?.sunset
      ? {
          astro: [
            {
              sunrise: { time: localIso(new Date(d0.astro.sunrise)).slice(11, 16) },
              sunset: { time: localIso(new Date(d0.astro.sunset)).slice(11, 16) },
            },
          ],
        }
      : {}

  const num = (v: unknown) => {
    const n = parseFloat(String(v ?? ""))
    return isNaN(n) ? 0 : n
  }
  const amount = (p: { amount?: { value?: unknown } } | undefined) => num(p?.amount?.value)
  const hrs: any[] = hourly?.hours || []
  const at = hrs.map((h) => localIso(new Date(h.forecastTime)))
  const prob = (p: { probability?: unknown } | undefined) => {
    const v = num(p?.probability)
    return Math.round(v <= 1 ? v * 100 : v)
  }
  const astro = daily?.astro?.[0]
  const toMin = (s: string) => {
    const [hh, mm] = String(s).split(":").map(Number)
    return hh * 60 + (mm || 0)
  }
  const srMin = astro?.sunrise ? toMin(astro.sunrise.time) : 6 * 60
  const ssMin = astro?.sunset ? toMin(astro.sunset.time) : 18 * 60
  const nightHour = (iso: string) => {
    const m = parseInt(iso.slice(11, 13), 10) * 60 + parseInt(iso.slice(14, 16) || "0", 10)
    return m < srMin || m >= ssMin
  }

  let m2h: number[] | null = null
  let snowSoon = false
  const pts: any[] = Array.isArray(minutely?.minutely) ? minutely.minutely.slice(0, 24) : []
  if (pts.length) {
    m2h = []
    for (const p of pts) {
      const v = num(p.precip) * 12
      for (let k = 0; k < 5; k++) m2h.push(v)
      if (p.type === "snow" && num(p.precip) > 0) snowSoon = true
    }
  }

  const curSky = qwSkycon(cur?.condition?.code, isNight({ realtime: { temperature: 0, skycon: "" }, daily }))
  const rawCurPrecip = m2h ? m2h[0] : amount(cur?.precipitation)
  const curPrecip = m2h ? rawCurPrecip : rawCurPrecip >= 0.08 ? rawCurPrecip : fallbackPrecipIntensity(curSky)

  const result: WeatherResult = {
    realtime: {
      temperature: num(cur?.temperature?.value),
      skycon: curSky,
      precipitation: { local: { status: "ok", intensity: curPrecip } },
    },
    minutely: m2h ? { precipitation_2h: m2h } : undefined,
    hourly: {
      precipitation: hrs.map((h, i) => ({ datetime: at[i], value: amount(h.precipitation), probability: prob(h.precipitation) })),
      skycon: hrs.map((h, i) => ({ datetime: at[i], value: qwSkycon(h?.condition?.code, nightHour(at[i])) })),
      temperature: hrs.map((h, i) => ({ datetime: at[i], value: num(h?.temperature?.value) })),
    },
    daily,
    alert: {
      content: ((alerts?.alerts as any[]) || [])
        .filter((a) => !(a?.messageType?.code === "cancel"))
        .map((a) => ({ title: a.headline || a?.eventType?.name || "", description: a.description || a.instruction || "" })),
    },
    snowHint: snowSoon,
  }

  return {
    status: "ok",
    server_time: Math.floor(Date.now() / 1000),
    qwAstroDate: today,
    qwAstroCoord: astroCoord,
    result,
  }
}

export function refreshEvery(provider: Provider, r: WeatherResult, lang: Lang): number {
  const plan = REFRESH_PLAN[provider]
  const state = verdict(r, lang).state
  if (state === "raining" || state === "soon") return plan.urgent
  if (state === "likely" || state === "unlikely") return plan.normal
  return new Date().getHours() < 6 ? plan.night : plan.calm
}

/** 缓存期间按已过去分钟数滑动分钟级与逐小时数据（不补零，避免持续大雨被误判为停雨） */
export function projectResult(r: WeatherResult, fetchedAt: number): WeatherResult {
  if (!fetchedAt) return r
  const elapsedMin = Math.max(0, Math.floor((Date.now() - fetchedAt) / 60000))
  if (elapsedMin <= 0) return r
  let minutely = r.minutely
  if (minutely && Array.isArray(minutely.precipitation_2h) && minutely.precipitation_2h.length) {
    const rest = minutely.precipitation_2h.slice(elapsedMin)
    minutely = rest.length >= 30 ? { precipitation_2h: rest } : undefined
  }
  let hourly = r.hourly
  if (hourly && Array.isArray(hourly.temperature) && hourly.temperature.length) {
    const cutoff = Date.now() - 59 * 60000
    const keep = <T extends { datetime: string }>(arr: T[]) => {
      const idx = arr.findIndex((x) => {
        const t = Date.parse(x.datetime)
        return !isNaN(t) && t >= cutoff
      })
      return idx < 0 ? [] : idx > 0 ? arr.slice(idx) : arr
    }
    hourly = {
      temperature: keep(hourly.temperature),
      skycon: keep(hourly.skycon),
      precipitation: keep(hourly.precipitation),
    }
  }
  // 缓存超过 30 分钟且已无分钟级切片时，清空陈旧的实况降水，避免几小时前的雨强被当成“正在下雨”
  let realtime = r.realtime
  if (elapsedMin >= 30 && !minutely && realtime?.precipitation) {
    realtime = { ...realtime, precipitation: undefined }
  }
  return { ...r, realtime, minutely, hourly }
}

export async function loadWeather(options?: {
  force?: boolean
  widgetParam?: string | null
  budgetMs?: number
}): Promise<WeatherPayload> {
  const st = loadSettings()
  const lang = resolveLang(st)

  const loc = resolveLocation(st, lang, options?.widgetParam)
  // 没填和风/彩云密钥时自动降级用 Apple 天气（零配置开箱即用）
  const baseProvider: Provider = hasCredentials(st) ? st.provider : "apple"
  const cacheKey = `${baseProvider}|${loc.key}|${lang}`
  const cache = readCache(cacheKey)
  const age = cache?.fetchedAt ? Date.now() - cache.fetchedAt : Infinity
  const every = cache?.every || REFRESH_PLAN[baseProvider].normal

  if (age < (options?.force ? 3 : every * 60 - 60) * 1000 && cache) {
    return { ...cache, name: loc.name || cache.name }
  }
  // 若刚刚通过点击刷新失败（15 秒内），非强制重画直接返回离线缓存，避免双重定位/网络超时
  if (!options?.force && cache) {
    const lastFail = Storage.get<number>("rain_widget_refresh_fail_ts_v1") || 0
    if (lastFail && Date.now() - lastFail < 15000) {
      return { ...cache, name: loc.name || cache.name, offline: true }
    }
  }

  const deadline = Date.now() + (options?.budgetMs ?? 8500)
  const remain = () => Math.max(800, deadline - Date.now())

  if (loc.gps) {
    const lastGps = readLastGps()
    const gpsAge = lastGps ? Date.now() - lastGps.ts : Infinity
    if (!options?.force && lastGps && gpsAge < GPS_REUSE_MS) {
      loc.lng = lastGps.lng
      loc.lat = lastGps.lat
      loc.geoLng = lastGps.geoLng
      loc.geoLat = lastGps.geoLat
    } else {
      try {
        const pos = await withTimeout(
          Location.requestCurrent({ forceRequest: Boolean(options?.force) }),
          Math.min(remain(), 4500),
          "定位超时"
        )
        if (!pos) throw new Error("无法获取当前位置")
        const [lng, lat] = wgs84ToGcj02(pos.longitude, pos.latitude)
        loc.lng = lng
        loc.lat = lat
        loc.geoLat = pos.latitude
        loc.geoLng = pos.longitude
        writeLastGps({ lng, lat, geoLng: pos.longitude, geoLat: pos.latitude, ts: Date.now() })
      } catch (e) {
        if (lastGps && gpsAge < GPS_FALLBACK_MS) {
          loc.lng = lastGps.lng
          loc.lat = lastGps.lat
          loc.geoLng = lastGps.geoLng
          loc.geoLat = lastGps.geoLat
        } else if (cache) {
          return { ...cache, offline: true }
        } else {
          throw new Error(`定位失败：${e instanceof Error ? e.message : String(e)}`)
        }
      }
    }
  }

  try {
    const wgsCoord = { lng: loc.geoLng ?? loc.lng!, lat: loc.geoLat ?? loc.lat! }
    // 尽量省去不必要的串行反查：
    // 1. 已保存地点且已有 countryCode 时跳过反查；
    // 2. baseProvider 已是 apple 且已有地名时跳过反查；
    // 3. baseProvider 已是 apple 但缺地名（GPS 模式）时，反查与拉取 Apple 天气并行执行。
    const needGeo =
      baseProvider === "apple"
        ? !loc.name
        : !loc.countryCode || !loc.name

    let geoInfo: GeoInfo = { name: "", countryCode: loc.countryCode || "" }
    let data: WeatherPayload["data"]
    let usedProvider: Provider

    if (baseProvider === "apple") {
      usedProvider = "apple"
      if (needGeo) {
        const [g, d] = await Promise.all([
          withTimeout(reverseGeocodeInfo(wgsCoord.lat, wgsCoord.lng, lang, loc.level), Math.min(remain(), 2000), "").catch(
            () => ({ name: "", countryCode: "" })
          ),
          fetchAppleWeather(wgsCoord, remain()),
        ])
        geoInfo = g
        data = d
      } else {
        data = await fetchAppleWeather(wgsCoord, remain())
      }
    } else {
      if (needGeo) {
        geoInfo = await withTimeout(
          reverseGeocodeInfo(wgsCoord.lat, wgsCoord.lng, lang, loc.level),
          Math.min(remain(), 1800),
          ""
        ).catch(() => ({ name: "", countryCode: loc.countryCode || "" }))
      }
      const effectiveCountry = geoInfo.countryCode || loc.countryCode || ""
      const overseas = isOutsideChinaMainland(wgsCoord.lng, wgsCoord.lat, effectiveCountry, geoInfo.adminArea, geoInfo.country)
      const activeProvider: Provider = overseas ? "apple" : baseProvider

      if (activeProvider === "apple") {
        usedProvider = "apple"
        data = await fetchAppleWeather(wgsCoord, remain())
      } else {
        // 仅对中国大陆坐标使用 GCJ-02
        const [gcjLng, gcjLat] = loc.geoLng != null && loc.geoLat != null ? wgs84ToGcj02(wgsCoord.lng, wgsCoord.lat) : [loc.lng!, loc.lat!]
        const coord = { lng: gcjLng, lat: gcjLat }
        try {
          usedProvider = activeProvider
          data =
            activeProvider === "qweather"
              ? await fetchQWeather(coord, st, lang, cache, remain())
              : await fetchCaiyun(coord, st.caiyunToken.trim(), lang, remain())
        } catch (primaryErr) {
          // 国内主数据源异常（429/401/超时等）时，若剩余预算充足则自动兜底回退 Apple 天气
          if (remain() >= 1500) {
            try {
              usedProvider = "apple"
              data = await fetchAppleWeather(wgsCoord, remain())
            } catch {
              throw primaryErr
            }
          } else {
            throw primaryErr
          }
        }
      }
    }

    const adcodes = data.result?.alert?.adcodes
    const caiyunName = Array.isArray(adcodes) && adcodes.length ? adcodes[adcodes.length - 1].name : ""
    const name =
      loc.name ||
      (lang === "en" ? geoInfo.name || caiyunName : caiyunName || geoInfo.name) ||
      cache?.name ||
      UI_TEXT[lang].here

    const out: WeatherPayload = {
      data,
      name,
      fetchedAt: Date.now(),
      every: refreshEvery(usedProvider, data.result, lang),
    }
    writeCache(cacheKey, out)
    return out
  } catch (e) {
    if (cache) return { ...cache, offline: true }
    throw new Error(`获取天气失败：${e instanceof Error ? e.message : String(e)}`)
  }
}

/** 快下雨提醒 */
export async function maybeNotifyRain(payload: WeatherPayload, lang: Lang): Promise<void> {
  try {
    const st = loadSettings()
    if (!st.notify || !payload.fetchedAt || payload.offline) return
    const r = projectResult(payload.data.result, payload.fetchedAt)
    const info = verdict(r, lang)
    if (info.start == null || info.start <= 0 || info.start > NOTIFY_CFG.leadMinutes) return
    const h = new Date().getHours()
    const quiet =
      NOTIFY_CFG.quietFrom > NOTIFY_CFG.quietTo
        ? h >= NOTIFY_CFG.quietFrom || h < NOTIFY_CFG.quietTo
        : h >= NOTIFY_CFG.quietFrom && h < NOTIFY_CFG.quietTo
    if (quiet) return
    if (Date.now() - getLastNotifyTime() < NOTIFY_CFG.cooldownHours * 3600e3) return

    await Notification.schedule({
      title: UI_TEXT[lang].notifyTitle(info.snow),
      body: UI_TEXT[lang].notifyBody(payload.name, info.start, info.snow),
    })
    setLastNotifyTime(Date.now())
  } catch {
    // ignore notification errors inside widget
  }
}

/** OpenStreetMap 地点搜索 */
export async function searchPlaces(query: string, lang: Lang): Promise<SavedPlace[]> {
  const al = lang === "en" ? "en,zh-CN" : "zh-CN,en"
  const { json: list } = await fetchJson(
    `https://nominatim.openstreetmap.org/search?format=json&limit=8&namedetails=1&addressdetails=1&accept-language=${al}&q=${encodeURIComponent(query)}`,
    { headers: { "User-Agent": "WillItRain-Scripting/1.0 (https://github.com/Trovoy/will-it-rain)" } },
    8000
  )
  if (!Array.isArray(list)) return []
  return list.map((r) => {
    const rawLng = parseFloat(r.lon)
    const rawLat = parseFloat(r.lat)
    const cc = String(r.address?.country_code || "").toUpperCase()
    const adminArea = String(r.address?.state || r.address?.region || "")
    const country = String(r.address?.country || "")
    const overseas = isOutsideChinaMainland(rawLng, rawLat, cc, adminArea, country)
    const [lng, lat] = overseas ? [rawLng, rawLat] : wgs84ToGcj02(rawLng, rawLat)
    const nd = r.namedetails || {}
    const zh = nd["name:zh"] || nd["name:zh-Hans"] || nd["name:zh-CN"] || r.name || query
    const en = (nd["name:en"] || r.name || query).replace(/ (District|County|Subdistrict)$/, "")
    const level: "city" | "district" = /^(city|town|municipality|state|province|region|county)$/.test(r.addresstype || r.type || "")
      ? "city"
      : "district"
    return {
      name: lang === "en" ? en : zh,
      lng: +lng.toFixed(5),
      lat: +lat.toFixed(5),
      wgsLng: +rawLng.toFixed(5),
      wgsLat: +rawLat.toFixed(5),
      countryCode: cc || undefined,
      custom: false,
      level,
      names: { zh, en },
    }
  })
}

/** 校验和风或彩云密钥 */
export async function testCredentials(st: Settings): Promise<{ ok: boolean; message: string }> {
  try {
    if (st.provider === "apple") {
      await fetchAppleWeather({ lng: 139.7671, lat: 35.6812 }, 8000)
      return { ok: true, message: "Apple 天气可用（无需密钥）！" }
    }
    if (st.provider === "qweather") {
      const host = st.qweatherHost.trim().replace(/^https?:\/\//, "").replace(/[\/?#].*$/, "")
      const key = st.qweatherKey.trim()
      if (!host || !key) return { ok: false, message: "请填写完整的和风 API Host 和 API Key" }
      const res = await fetch(`https://${host}/weather/v1/current/39.92/116.41`, { headers: { "X-QW-Api-Key": key } })
      const json = await res.json()
      if (res.status < 400 && !json?.error && (json?.temperature || json?.condition)) {
        return { ok: true, message: "和风天气检测通过！" }
      }
      return { ok: false, message: json?.error?.detail || `检测失败（HTTP ${res.status}）` }
    } else {
      const token = st.caiyunToken.trim()
      if (!token) return { ok: false, message: "请填写彩云 Token" }
      const res = await fetch(`${CAIYUN_API}/${token}/116.41,39.92/realtime`)
      const json = await res.json()
      if (json?.status === "ok") return { ok: true, message: "彩云天气检测通过！" }
      return { ok: false, message: json?.error || "彩云 Token 无效" }
    }
  } catch (e) {
    return { ok: false, message: `网络请求失败：${e instanceof Error ? e.message : String(e)}` }
  }
}
