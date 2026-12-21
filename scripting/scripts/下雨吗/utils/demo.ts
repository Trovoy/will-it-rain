import type { Lang, WeatherPayload } from "./types"
import { localIso } from "./weather"
import { MIN_T, UI_TEXT } from "./verdict"

export interface DemoSpec {
  key: string
  label: string
  sky: string
  minutely?: (i: number) => number
  hourly?: Record<number, [number, number]>
  nearKm?: number
  snow?: boolean
  aqi?: number
  alert?: string
  alertDesc?: string
  offline?: boolean
}

export const DEMOS: DemoSpec[] = [
  { key: "clear", label: "晴 / 不下雨", sky: "CLEAR_DAY" },
  { key: "cloudy", label: "多云", sky: "PARTLY_CLOUDY_DAY" },
  { key: "soon", label: "快下雨（20 分钟后，越下越大）", sky: "CLOUDY", minutely: (i) => (i < 20 ? 0 : Math.min(0.3 + (i - 20) * 0.06, 6)) },
  { key: "raining", label: "正在下（50 分钟后停）", sky: "LIGHT_RAIN", minutely: (i) => (i < 50 ? 1.5 : 0) },
  { key: "heavy", label: "大雨一直下", sky: "HEAVY_RAIN", minutely: (i) => 14 + 6 * Math.sin(i / 15) },
  { key: "later", label: "1 小时 25 分后开始", sky: "CLOUDY", minutely: (i) => (i < 85 ? 0 : 1) },
  { key: "likely", label: "几小时后可能下（无分钟级）", sky: "CLOUDY", hourly: { 3: [60, 0.4] } },
  { key: "maybe", label: "概率不高（无分钟级）", sky: "CLOUDY", hourly: { 4: [30, 0] } },
  { key: "nearby", label: "附近 3 公里在下（彩云）", sky: "CLOUDY", nearKm: 3.2 },
  { key: "snow", label: "下雪（30 分钟后停）", sky: "LIGHT_SNOW", minutely: (i) => (i < 30 ? 0.8 : 0), snow: true },
  { key: "haze", label: "雾霾（带 AQI）", sky: "MODERATE_HAZE", aqi: 165 },
  { key: "wind", label: "大风", sky: "WIND" },
  {
    key: "alert",
    label: "有预警",
    sky: "CLOUDY",
    alert: "气象台发布大风蓝色预警[IV级/一般]",
    alertDesc: "预计未来 24 小时内本市大部地区将出现 6 级阵风 7～8 级偏北大风，请注意防范。",
  },
  { key: "offline", label: "离线（用旧数据）", sky: "CLOUDY", offline: true },
]

export function makeDemoPayload(key: string, lang: Lang, placeName?: string, demoNight?: boolean | null): WeatherPayload {
  const c = DEMOS.find((d) => d.key === key) || DEMOS[0]
  const now = new Date()
  const base = new Date(now)
  base.setMinutes(0, 0, 0)
  const iso = (d: Date) => localIso(d) + "+08:00"
  const m = c.minutely ? Array.from({ length: 120 }, (_, i) => Math.max(0, c.minutely!(i))) : undefined
  const wet = (m && m[0] >= MIN_T.light) || /RAIN|SNOW/.test(c.sky)

  const hours = Array.from({ length: 24 }, (_, i) => {
    const dt = iso(new Date(+base + i * 3600e3))
    const h = c.hourly && c.hourly[i]
    const rainHour = m && m.slice(Math.max(0, i * 60 - now.getMinutes()), (i + 1) * 60 - now.getMinutes()).some((x) => x >= MIN_T.light)
    return {
      dt,
      prob: h ? h[0] : rainHour ? 70 : 0,
      value: h ? h[1] : rainHour ? 1 : 0,
      sky: h && h[1] ? "LIGHT_RAIN" : rainHour ? (c.snow ? "LIGHT_SNOW" : "LIGHT_RAIN") : c.sky,
      temp: 9 - i * 0.3,
    }
  })

  const astro =
    demoNight === true
      ? { sunrise: { time: "23:59" }, sunset: { time: "00:00" } }
      : demoNight === false
        ? { sunrise: { time: "00:00" }, sunset: { time: "23:59" } }
        : { sunrise: { time: "06:50" }, sunset: { time: "17:00" } }

  return {
    data: {
      status: "ok",
      server_time: Math.floor(Date.now() / 1000),
      result: {
        realtime: {
          temperature: 9,
          skycon: c.sky,
          air_quality: c.aqi ? { aqi: { chn: c.aqi } } : undefined,
          precipitation: {
            local: { status: "ok", intensity: m ? m[0] : wet ? 1 : 0 },
            nearest: { status: "ok", distance: c.nearKm || 400, intensity: c.nearKm ? 1 : 0 },
          },
        },
        minutely: m ? { precipitation_2h: m } : undefined,
        hourly: {
          precipitation: hours.map((h) => ({ datetime: h.dt, value: h.value, probability: h.prob })),
          skycon: hours.map((h) => ({ datetime: h.dt, value: h.sky })),
          temperature: hours.map((h) => ({ datetime: h.dt, value: h.temp })),
        },
        daily: { astro: [astro] },
        alert: { content: c.alert ? [{ title: c.alert, description: c.alertDesc || "" }] : [] },
        snowHint: Boolean(c.snow),
      },
    },
    name: placeName || UI_TEXT[lang].demoPlace,
    fetchedAt: Date.now() - (c.offline ? 95 * 60000 : 3 * 60000),
    offline: Boolean(c.offline),
  }
}
