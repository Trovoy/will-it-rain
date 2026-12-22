export type Provider = "qweather" | "caiyun" | "apple"
export type LangPref = "zh" | "en" | "auto"
export type Lang = "zh" | "en"
export type ArtLevel = "off" | "soft" | "medium" | "bold"

export interface SavedPlace {
  name: string
  lng: number
  lat: number
  /** 原始 WGS-84 坐标（供 Apple WeatherKit 与反地理编码使用，避免境外被 GCJ-02 偏移） */
  wgsLng?: number
  wgsLat?: number
  /** ISO 国家/地区码（如 CN / HK / JP / US），持久化后避免小组件每次串行反查 */
  countryCode?: string
  custom?: boolean
  level?: "city" | "district"
  names?: { zh?: string; en?: string }
}

export interface Settings {
  provider: Provider
  caiyunToken: string
  qweatherHost: string
  qweatherKey: string
  defaultPlace: string
  /** 桌面小组件通过交互按钮切换的当前地点（空串表示跟随 defaultPlace / 当前位置） */
  activePlace: string
  places: SavedPlace[]
  lang: LangPref
  notify: boolean
  artLevel: ArtLevel
  /** 自定义浅色插画透明度 0~0.5（留空则按 artLevel 预设） */
  artOpacity?: number
}

export interface WeatherAlertItem {
  title: string
  description?: string
}

export interface HourlyPrecip {
  datetime: string
  value: number
  probability: number
}

export interface HourlyText {
  datetime: string
  value: string
}

export interface HourlyTemp {
  datetime: string
  value: number
}

export interface WeatherResult {
  realtime: {
    temperature: number
    skycon: string
    air_quality?: { aqi?: { chn?: number } }
    precipitation?: {
      local?: { status?: string; intensity?: number }
      nearest?: { status?: string; distance?: number; intensity?: number }
    }
  }
  minutely?: {
    precipitation_2h: number[]
  }
  hourly?: {
    precipitation: HourlyPrecip[]
    skycon: HourlyText[]
    temperature: HourlyTemp[]
  }
  daily?: {
    astro?: Array<{
      sunrise?: { time: string }
      sunset?: { time: string }
    }>
  }
  alert?: {
    content?: WeatherAlertItem[]
    adcodes?: Array<{ name: string }>
  }
  snowHint?: boolean
  /** 目标地点当前是否为夜间（优先由 Apple WeatherKit isDaylight 提供，避免跨时区昼夜颠倒） */
  isNightNow?: boolean
}

export interface WeatherPayload {
  data: {
    status: string
    server_time: number
    qwAstroDate?: string
    qwAstroCoord?: string
    result: WeatherResult
  }
  name: string
  fetchedAt: number
  every?: number
  offline?: boolean
}

export type VerdictState = "raining" | "soon" | "likely" | "unlikely" | "sky"

export interface VerdictInfo {
  state: VerdictState
  rainy: boolean
  snow: boolean
  icon: string
  title: string
  sub: string
  /** 分钟级预报：距开始下雨还有多少分钟（仅 soon 时有值） */
  start?: number
  /** 分钟级预报：距停雨还有多少分钟（仅 raining 且 2h 内停时有值） */
  stop?: number
}

export interface LiveActivityState {
  place: string
  title: string
  sub: string
  icon: string
  /** 倒计时开始时间戳（毫秒） */
  startTime: number
  /** 目标倒计时结束时间戳（毫秒），用于灵动岛原生倒计时 */
  targetTime: number
  /** "start" = 即将开始下，"stop" = 即将停雨 */
  mode: "start" | "stop"
  snow: boolean
  temp: number
  /** 未来 2 小时雨势迷你波形（10~20 个 0~1 采样点） */
  curve?: number[]
  /** 界面语言（默认 zh） */
  lang?: Lang
}
