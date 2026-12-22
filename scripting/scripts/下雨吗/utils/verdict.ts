import type { Lang, VerdictInfo, WeatherResult } from "./types"

export const RULES = {
  hours: 6,
  soonKm: 5,
  unlikelyKm: 20,
  likelyProb: 50,
  unlikelyProb: 20,
}

export const MIN_T = { light: 0.08, moderate: 3.44, heavy: 11.33, storm: 51.3 }
export const HOUR_T = { light: 0.0606, moderate: 0.8989, heavy: 2.87, storm: 12.8638 }

interface MoodEntry {
  icon: string
  t: string[]
  s: string[]
  lateS?: string[]
}

const MOOD_ZH: {
  rain: { raining: MoodEntry[]; soon: MoodEntry; likely: MoodEntry; unlikely: MoodEntry }
  snow: { raining: MoodEntry[]; soon: MoodEntry; likely: MoodEntry; unlikely: MoodEntry }
  sky: Record<string, MoodEntry>
  skyDefault: MoodEntry
} = {
  rain: {
    raining: [
      { icon: "cloud.drizzle.fill", t: ["在下小雨啦", "滴滴答答~", "小雨淅沥沥"], s: ["带把伞吧", "别淋湿啦", "撑伞出门哦"] },
      { icon: "cloud.rain.fill", t: ["雨下大了", "哗啦啦~", "雨还挺大"], s: ["出门记得带伞", "别忘了伞!"] },
      { icon: "cloud.heavyrain.fill", t: ["雨好大!", "倾盆大雨!"], s: ["能不出门就别出门", "小心路滑"] },
      { icon: "cloud.bolt.rain.fill", t: ["暴雨来了!", "雨大得吓人"], s: ["待在室内吧", "注意安全"] },
    ],
    soon: { icon: "umbrella.fill", t: ["一会会下雨", "雨在路上了", "快下雨啦"], s: ["带把伞吧", "收衣服啦"] },
    likely: { icon: "cloud.sun.rain.fill", t: ["可能会下雨", "说不准要下雨", "天有点想哭"], s: ["带把伞以防万一"] },
    unlikely: { icon: "cloud.sun.fill", t: ["可能不会下雨", "应该不下雨吧", "大概不会下"], s: ["伞可带可不带"] },
  },
  snow: {
    raining: [
      { icon: "cloud.snow.fill", t: ["在下雪啦", "雪花飘飘~"], s: ["注意保暖", "多穿点哦"] },
      { icon: "cloud.snow.fill", t: ["雪下大了", "白茫茫一片"], s: ["路滑慢点走"] },
      { icon: "snowflake", t: ["雪好大!", "鹅毛大雪!"], s: ["能不出门就别出门"] },
      { icon: "snowflake", t: ["暴雪来了!"], s: ["待在室内吧"] },
    ],
    soon: { icon: "snowflake", t: ["快下雪啦", "雪在路上了"], s: ["多穿点哦"] },
    likely: { icon: "cloud.snow.fill", t: ["可能会下雪", "说不准要下雪"], s: ["注意保暖"] },
    unlikely: { icon: "cloud.sun.fill", t: ["应该不下雪吧", "大概不会下雪"], s: ["但还是很冷"] },
  },
  sky: {
    CLEAR_DAY: { icon: "sun.max.fill", t: ["晴天!", "大太阳~", "阳光正好"], s: ["放心出门吧", "适合晒被子", "出去走走吧"] },
    DUSK: { icon: "sun.max.fill", t: ["傍晚啦", "天快黑啦"], s: ["不下雨", "放心出门"] },
    CLEAR_NIGHT: { icon: "moon.stars.fill", t: ["晴朗的夜", "星星出来啦", "月色真好"], s: ["不下雨", "不用带伞"], lateS: ["不下雨", "早点休息哦"] },
    PARTLY_CLOUDY_DAY: { icon: "cloud.sun.fill", t: ["多云哦", "云朵飘飘", "半晴半云"], s: ["不下雨", "不用带伞"] },
    PARTLY_CLOUDY_NIGHT: { icon: "cloud.moon.fill", t: ["多云的夜", "云遮月"], s: ["不下雨", "不用带伞"], lateS: ["不下雨", "晚安~"] },
    CLOUDY: { icon: "cloud.fill", t: ["阴天呢", "灰蒙蒙的", "天阴阴的"], s: ["但不下雨", "暂时不下雨"] },
    LIGHT_HAZE: { icon: "sun.haze.fill", t: ["有点霾"], s: ["少在外面跑"] },
    MODERATE_HAZE: { icon: "sun.haze.fill", t: ["有雾霾", "空气不太好"], s: ["戴个口罩吧"] },
    HEAVY_HAZE: { icon: "sun.haze.fill", t: ["雾霾好重", "空气好差"], s: ["戴好口罩!"] },
    FOG: { icon: "cloud.fog.fill", t: ["起雾了", "雾蒙蒙的"], s: ["开车慢一点"] },
    DUST: { icon: "sun.dust.fill", t: ["有浮尘", "灰好大"], s: ["少出门哦"] },
    SAND: { icon: "sun.dust.fill", t: ["有沙尘", "沙尘来了"], s: ["关好窗户"] },
    WIND: { icon: "wind", t: ["风好大!", "呼呼呼~"], s: ["抓紧帽子"] },
  },
  skyDefault: { icon: "cloud.sun.fill", t: ["不下雨"], s: ["放心出门"] },
}

const MOOD_EN: typeof MOOD_ZH = {
  rain: {
    raining: [
      { icon: "cloud.drizzle.fill", t: ["Light rain"], s: ["Take an umbrella"] },
      { icon: "cloud.rain.fill", t: ["Raining"], s: ["Take an umbrella"] },
      { icon: "cloud.heavyrain.fill", t: ["Heavy rain"], s: ["Take an umbrella"] },
      { icon: "cloud.bolt.rain.fill", t: ["Rainstorm"], s: ["Stay indoors"] },
    ],
    soon: { icon: "umbrella.fill", t: ["Rain soon"], s: ["Within the hour"] },
    likely: { icon: "cloud.sun.rain.fill", t: ["Rain likely"], s: ["In the next few hours"] },
    unlikely: { icon: "cloud.sun.fill", t: ["Rain unlikely"], s: ["Low chance of rain"] },
  },
  snow: {
    raining: [
      { icon: "cloud.snow.fill", t: ["Light snow"], s: ["Dress warmly"] },
      { icon: "cloud.snow.fill", t: ["Snowing"], s: ["Dress warmly"] },
      { icon: "snowflake", t: ["Heavy snow"], s: ["Roads may be slippery"] },
      { icon: "snowflake", t: ["Snowstorm"], s: ["Stay indoors"] },
    ],
    soon: { icon: "snowflake", t: ["Snow soon"], s: ["Within the hour"] },
    likely: { icon: "cloud.snow.fill", t: ["Snow likely"], s: ["In the next few hours"] },
    unlikely: { icon: "cloud.sun.fill", t: ["Snow unlikely"], s: ["Low chance of snow"] },
  },
  sky: {
    CLEAR_DAY: { icon: "sun.max.fill", t: ["Sunny"], s: ["No rain expected"] },
    CLEAR_NIGHT: { icon: "moon.stars.fill", t: ["Clear"], s: ["No rain expected"] },
    PARTLY_CLOUDY_DAY: { icon: "cloud.sun.fill", t: ["Partly cloudy"], s: ["No rain expected"] },
    PARTLY_CLOUDY_NIGHT: { icon: "cloud.moon.fill", t: ["Partly cloudy"], s: ["No rain expected"] },
    CLOUDY: { icon: "cloud.fill", t: ["Cloudy"], s: ["No rain expected"] },
    LIGHT_HAZE: { icon: "sun.haze.fill", t: ["Light haze"], s: ["No rain expected"] },
    MODERATE_HAZE: { icon: "sun.haze.fill", t: ["Haze"], s: ["No rain expected"] },
    HEAVY_HAZE: { icon: "sun.haze.fill", t: ["Heavy haze"], s: ["No rain expected"] },
    FOG: { icon: "cloud.fog.fill", t: ["Fog"], s: ["No rain expected"] },
    DUST: { icon: "sun.dust.fill", t: ["Dust"], s: ["No rain expected"] },
    SAND: { icon: "sun.dust.fill", t: ["Sandstorm"], s: ["No rain expected"] },
    WIND: { icon: "wind", t: ["Windy"], s: ["No rain expected"] },
  },
  skyDefault: { icon: "cloud.sun.fill", t: ["No rain"], s: ["No rain expected"] },
}

const DATA_SUBS = {
  zh: {
    stopIn: "{n} 分钟后就停啦",
    noStop: "一时半会停不了",
    startIn: "大约 {n} 分钟后开始",
    laterIn: "大约 {t}后开始",
    nearby: "{d}外已经在下了",
    around: "{when}左右",
    chance: "下{w}概率 {p}%",
  },
  en: {
    stopIn: "Stops in {n} min",
    noStop: "Continuing for 2+ hours",
    startIn: "Starts in {n} min",
    laterIn: "Starts in about {t}",
    nearby: "{w} {d} away",
    around: "Around {when}",
    chance: "{p}% chance of {w}",
  },
}

export const UI_TEXT = {
  zh: {
    appName: "下雨吗？",
    now: "现在",
    in1h: "1 小时",
    in2h: "2 小时",
    offline: "离线",
    alert: "预警",
    here: "当前位置",
    demoPlace: "地点",
    staleSub: "数据较旧 · 点一下刷新",
    agoHours: (h: number) => `${h} 小时前`,
    agoDays: (d: number) => `${d} 天前`,
    notifyTitle: (snow: boolean) => (snow ? "快下雪啦" : "快下雨啦"),
    notifyBody: (place: string, m: number, snow: boolean) =>
      `${place}大约 ${m} 分钟后开始下${snow ? "雪" : "雨"}，记得带伞～`,
    noToken: "还没设置天气 API 密钥，请先打开 Scripting 运行“下雨吗”完成配置",
  },
  en: {
    appName: "Will it rain?",
    now: "Now",
    in1h: "1 h",
    in2h: "2 h",
    offline: "Offline",
    alert: "Weather alert",
    here: "Current location",
    demoPlace: "Place",
    staleSub: "Outdated · tap to refresh",
    agoHours: (h: number) => `${h}h ago`,
    agoDays: (d: number) => `${d}d ago`,
    notifyTitle: (snow: boolean) => (snow ? "Snow soon" : "Rain soon"),
    notifyBody: (place: string, m: number, snow: boolean) =>
      `${snow ? "Snow" : "Rain"} expected in about ${m} min at ${place}.`,
    noToken: "No weather API key yet. Open Scripting and run the script to set it up.",
  },
}

export const SKY_ICONS: Record<string, string> = {
  CLEAR_DAY: "sun.max.fill",
  CLEAR_NIGHT: "moon.stars.fill",
  PARTLY_CLOUDY_DAY: "cloud.sun.fill",
  PARTLY_CLOUDY_NIGHT: "cloud.moon.fill",
  CLOUDY: "cloud.fill",
  LIGHT_HAZE: "sun.haze.fill",
  MODERATE_HAZE: "sun.haze.fill",
  HEAVY_HAZE: "sun.haze.fill",
  LIGHT_RAIN: "cloud.drizzle.fill",
  MODERATE_RAIN: "cloud.rain.fill",
  HEAVY_RAIN: "cloud.heavyrain.fill",
  STORM_RAIN: "cloud.bolt.rain.fill",
  FOG: "cloud.fog.fill",
  LIGHT_SNOW: "cloud.snow.fill",
  MODERATE_SNOW: "cloud.snow.fill",
  HEAVY_SNOW: "snowflake",
  STORM_SNOW: "snowflake",
  DUST: "sun.dust.fill",
  SAND: "sun.dust.fill",
  WIND: "wind",
}

export function skyIcon(code?: string): string {
  return (code && SKY_ICONS[code]) || "cloud.fill"
}

export function astroBounds(r: WeatherResult): { sr: number; ss: number; nightStart: number } | null {
  const astro = r.daily && r.daily.astro && r.daily.astro[0]
  if (!astro || !astro.sunrise || !astro.sunset) return null
  const toMin = (s: string) => {
    const [h, m] = String(s).split(":").map(Number)
    return h * 60 + (m || 0)
  }
  const sr = toMin(astro.sunrise.time)
  const ss = toMin(astro.sunset.time)
  if (isNaN(sr) || isNaN(ss)) return null
  const nightStart = ss >= sr ? Math.max(ss + 30, 18 * 60) : (ss + 30) % (24 * 60)
  return { sr, ss, nightStart }
}

export function isNight(r: WeatherResult, demoNight?: boolean | null): boolean {
  if (demoNight != null) return demoNight
  if (typeof r.isNightNow === "boolean") return r.isNightNow
  const now = new Date()
  const cur = now.getHours() * 60 + now.getMinutes()
  const b = astroBounds(r)
  if (b) {
    // 处理跨时区导致日落时刻早于日出时刻（跨零点）的情形
    if (b.ss < b.sr) return cur >= b.nightStart && cur < b.sr
    return cur < b.sr || cur >= b.nightStart
  }
  return cur < 6 * 60 || cur >= 18 * 60
}

export function isDusk(r: WeatherResult, demoNight?: boolean | null): boolean {
  if (demoNight != null) return false
  if (typeof r.isNightNow === "boolean") return false
  const b = astroBounds(r)
  if (!b || b.ss < b.sr) return false
  const now = new Date()
  const cur = now.getHours() * 60 + now.getMinutes()
  return cur >= b.ss && cur < b.nightStart
}

export function isLateNight(): boolean {
  const h = new Date().getHours()
  return h >= 22 || h < 5
}

function nightIcon(icon: string, r: WeatherResult, demoNight?: boolean | null): string {
  const map: Record<string, string> = {
    "cloud.sun.rain.fill": "cloud.moon.rain.fill",
    "cloud.sun.fill": "cloud.moon.fill",
    "sun.max.fill": "moon.stars.fill",
    "sun.haze.fill": "moon.haze.fill",
  }
  return map[icon] && isNight(r, demoNight) ? map[icon] : icon
}

function levelOf(v: number, T: typeof MIN_T): number {
  if (!(v >= T.light)) return 0
  if (v < T.moderate) return 1
  if (v < T.heavy) return 2
  if (v < T.storm) return 3
  return 4
}

function fill(tpl: string, vars: Record<string, string | number>): string {
  const s = tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ""))
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function pick(arr: string[], salt: number): string {
  if (!arr.length) return ""
  const hour = Math.floor(Date.now() / 3600000)
  return arr[(hour + salt) % arr.length]
}

function fmtKm(d: number, lang: Lang): string {
  const unit = lang === "en" ? "km" : "公里"
  return d < 10 ? `${d.toFixed(1)} ${unit}` : `${Math.round(d)} ${unit}`
}

function fmtDuration(n: number, lang: Lang): string {
  const m = Math.round(n / 5) * 5
  const h = Math.floor(m / 60)
  const mm = m % 60
  if (lang === "en") return mm ? `${h} h ${mm} min` : `${h} h`
  return mm ? `${h} 小时 ${mm} 分` : `${h} 小时`
}

function whenShort(dt: string, lang: Lang): string {
  const h = parseInt(dt.slice(11, 13), 10)
  const h12 = h > 12 ? h - 12 : h
  if (lang === "en") return h === 0 ? "midnight" : h === 12 ? "noon" : `${h % 12} ${h < 12 ? "AM" : "PM"}`
  if (h === 0) return "午夜"
  if (h < 6) return `凌晨 ${h} 点`
  if (h < 11) return `上午 ${h} 点`
  if (h < 13) return "中午"
  if (h < 18) return `下午 ${h12} 点`
  return `晚上 ${h12} 点`
}

export function isSnow(r: WeatherResult): boolean {
  if (r.snowHint) return true
  const codes = [r.realtime && r.realtime.skycon]
  const hs = (r.hourly && r.hourly.skycon) || []
  for (let i = 0; i < Math.min(RULES.hours, hs.length); i++) codes.push(hs[i].value)
  return codes.some((c) => /SNOW/.test(c || ""))
}

export function verdict(r: WeatherResult, lang: Lang, demoNight?: boolean | null): VerdictInfo {
  const snow = isSnow(r)
  const en = lang === "en"
  const moods = en ? MOOD_EN : MOOD_ZH
  const w = en ? (snow ? "snow" : "rain") : snow ? "雪" : "雨"
  const book = snow ? moods.snow : moods.rain
  const ds = (key: keyof (typeof DATA_SUBS)["zh"], o: Record<string, string | number> = {}) =>
    fill(DATA_SUBS[lang][key], { w, ...o })

  const out = (
    state: VerdictInfo["state"],
    rainy: boolean,
    mood: MoodEntry,
    dataSub: string,
    extra?: Partial<VerdictInfo>
  ): VerdictInfo => ({
    state,
    rainy,
    snow,
    icon: nightIcon(mood.icon, r, demoNight),
    title: fill(pick(mood.t, 0), { w }),
    sub: dataSub || fill(pick(mood.lateS && isLateNight() ? mood.lateS : mood.s, 1), { w }),
    ...extra,
  })

  const minutely =
    r.minutely && Array.isArray(r.minutely.precipitation_2h) && r.minutely.precipitation_2h.length
      ? r.minutely.precipitation_2h
      : null
  const nowI = r.realtime?.precipitation?.local?.intensity || 0
  const near = r.realtime?.precipitation?.nearest
  const nearKm = near && near.status === "ok" && (near.intensity || 0) >= MIN_T.light ? near.distance ?? Infinity : Infinity
  const hp = (r.hourly?.precipitation || []).slice(0, RULES.hours)
  const wetHour = (h?: { value: number }) => Boolean(h && h.value >= HOUR_T.light)
  const prob = (h?: { probability: number }) => (h && h.probability) || 0

  // 1. 正在下
  const nowLevel = levelOf(minutely ? minutely[0] : nowI, MIN_T)
  if (nowLevel > 0) {
    let sub = ""
    let stop: number | undefined
    if (minutely) {
      const idx = minutely.findIndex((x) => x < MIN_T.light)
      if (idx < 0) sub = ds("noStop")
      else {
        stop = Math.max(1, idx)
        sub = ds("stopIn", { n: stop })
      }
    }
    return out("raining", true, book.raining[nowLevel - 1], sub, stop ? { stop } : undefined)
  }

  // 2. 一会会下
  if (minutely) {
    const start = minutely.findIndex((x) => x >= MIN_T.light)
    if (start >= 0 && start <= 60) {
      const mins = Math.max(start, 1)
      return out("soon", true, book.soon, ds("startIn", { n: mins }), { start: mins })
    }
    if (start > 60) return out("likely", true, book.likely, ds("laterIn", { t: fmtDuration(start, lang) }))
  }
  if (nearKm < RULES.soonKm) return out("soon", true, book.soon, ds("nearby", { d: fmtKm(nearKm, lang) }))
  if (!minutely && hp.slice(0, 2).some((h) => wetHour(h) && prob(h) >= RULES.likelyProb)) {
    return out("soon", true, book.soon, "")
  }

  // 3. 可能会下
  const win = hp.slice(minutely ? 2 : 0)
  const likely = win.find((h) => wetHour(h) || prob(h) >= RULES.likelyProb)
  if (likely) return out("likely", true, book.likely, ds("around", { when: whenShort(likely.datetime, lang) }))

  // 4. 可能不会下
  const maxP = Math.max(0, ...win.map(prob))
  if (maxP >= RULES.unlikelyProb) return out("unlikely", false, book.unlikely, ds("chance", { p: Math.round(maxP) }))
  if (nearKm < RULES.unlikelyKm) return out("unlikely", false, book.unlikely, ds("nearby", { d: fmtKm(nearKm, lang) }))

  // 5. 未来几小时都不下
  let code = (r.realtime && r.realtime.skycon) || ""
  code = isNight(r, demoNight) ? code.replace("_DAY", "_NIGHT") : code.replace("_NIGHT", "_DAY")
  const mood = !en && code === "CLEAR_DAY" && isDusk(r, demoNight) ? moods.sky.DUSK : moods.sky[code] || moods.skyDefault
  return out("sky", false, mood, "")
}

export function curveLevel(v: number): number {
  const T = [0, MIN_T.light, MIN_T.moderate, MIN_T.heavy, MIN_T.storm]
  if (v < MIN_T.light) return 0
  for (let i = 1; i < T.length - 1; i++) {
    if (v < T[i + 1]) return 0.3 + (0.7 * (i - 1 + (v - T[i]) / (T[i + 1] - T[i]))) / 3
  }
  return 1
}

/** 提取平滑后的采样点（0~1 高度），用于原生 SwiftUI 降水曲线；仅在绘图层补齐 120 分钟轴长，不影响停雨判断 */
export function rainCurveSamples(r: WeatherResult, bins = 24): number[] | null {
  const src = r.minutely && Array.isArray(r.minutely.precipitation_2h) ? r.minutely.precipitation_2h.slice(0, 120) : null
  if (!src || src.length < 30 || !src.some((x) => x >= MIN_T.light)) return null
  const m = src.length < 120 ? src.concat(new Array(120 - src.length).fill(0)) : src
  const raw = m.map(curveLevel)
  const n = raw.length
  const R = 8
  const smooth = raw.map((_, i) => {
    let sum = 0
    let wsum = 0
    for (let j = i - R; j <= i + R; j++) {
      const v = raw[Math.min(n - 1, Math.max(0, j))]
      const wt = R + 1 - Math.abs(i - j)
      sum += v * wt
      wsum += wt
    }
    return sum / wsum
  })
  const out: number[] = []
  for (let i = 0; i < bins; i++) {
    const idx = Math.min(n - 1, Math.round((i / (bins - 1)) * (n - 1)))
    out.push(smooth[idx])
  }
  return out
}

export function hhmm(t: Date): string {
  return `${t.getHours()}:${String(t.getMinutes()).padStart(2, "0")}`
}
