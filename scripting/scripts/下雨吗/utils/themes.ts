import { gradient, type Color, type DynamicShapeStyle } from "scripting"
import type { ArtLevel, VerdictInfo, WeatherResult } from "./types"
import { isNight } from "./verdict"

export interface WidgetTheme {
  id: "rain" | "snow" | "sunny" | "cloudy" | "night" | "haze"
  bg: DynamicShapeStyle
  title: DynamicShapeStyle
  sub: DynamicShapeStyle
  faint: DynamicShapeStyle
  accent: DynamicShapeStyle
  art: DynamicShapeStyle
}

function makeBg(lightColors: Color[], darkColors: Color[]): DynamicShapeStyle {
  return {
    light: gradient("linear", { colors: lightColors, startPoint: "topLeading", endPoint: "bottomTrailing" }),
    dark: gradient("linear", { colors: darkColors, startPoint: "topLeading", endPoint: "bottomTrailing" }),
  }
}

export const THEMES: Record<WidgetTheme["id"], WidgetTheme> = {
  rain: {
    id: "rain",
    bg: makeBg(["#A9CBF5", "#CFE2FA", "#EDF4FD"], ["#1D3350", "#172538", "#101722"]),
    title: { light: "#245FB8", dark: "#8CBBFF" },
    sub: { light: "#56739A", dark: "#8FA6C4" },
    faint: { light: "#7F97B8", dark: "#5D6F86" },
    accent: { light: "#2F7BEA", dark: "#7DB2FF" },
    art: { light: "#4A90F0", dark: "#7DB2FF" },
  },
  snow: {
    id: "snow",
    bg: makeBg(["#D3E6FA", "#EAF3FD", "#FFFFFF"], ["#24303F", "#1A222D", "#12161C"]),
    title: { light: "#3C78B8", dark: "#B8D8FF" },
    sub: { light: "#6585A8", dark: "#90A5BD" },
    faint: { light: "#93A9C2", dark: "#5D6B7C" },
    accent: { light: "#4A9BE0", dark: "#B8D8FF" },
    art: { light: "#4A9BE0", dark: "#B8D8FF" },
  },
  sunny: {
    id: "sunny",
    bg: makeBg(["#FFD27A", "#FFE6B3", "#FFF8EC"], ["#4A3418", "#2E2214", "#1C1610"]),
    title: { light: "#8A4B00", dark: "#FFD08A" },
    sub: { light: "#A0703A", dark: "#C9A576" },
    faint: { light: "#BE9A6C", dark: "#7D6648" },
    accent: { light: "#F29A1F", dark: "#FFB547" },
    art: { light: "#F29A1F", dark: "#FFB547" },
  },
  cloudy: {
    id: "cloudy",
    bg: makeBg(["#C6D3E5", "#E0E7F1", "#F5F8FB"], ["#2B323D", "#20252D", "#16191E"]),
    title: { light: "#354152", dark: "#E6EAF0" },
    sub: { light: "#677385", dark: "#9AA3AF" },
    faint: { light: "#97A1AE", dark: "#5F6670" },
    accent: { light: "#7B8BA3", dark: "#A8B4C6" },
    art: { light: "#7B8BA3", dark: "#A8B4C6" },
  },
  night: {
    id: "night",
    bg: makeBg(["#3B4A7A", "#26305A", "#151A36"], ["#2F3B66", "#1E2648", "#10142B"]),
    title: { light: "#EEF1FF", dark: "#EEF1FF" },
    sub: { light: "#B0B9E0", dark: "#B0B9E0" },
    faint: { light: "#7681AA", dark: "#7681AA" },
    accent: { light: "#F6D77A", dark: "#F6D77A" },
    art: { light: "#F6D77A", dark: "#F6D77A" },
  },
  haze: {
    id: "haze",
    bg: makeBg(["#E2D3B8", "#EEE5D3", "#F8F4EC"], ["#3A3328", "#2A251E", "#1A1815"]),
    title: { light: "#5E5243", dark: "#E8DDCB" },
    sub: { light: "#8C7F6D", dark: "#B3A691" },
    faint: { light: "#B0A28C", dark: "#6F6556" },
    accent: { light: "#B08B55", dark: "#D2B48A" },
    art: { light: "#B08B55", dark: "#D2B48A" },
  },
}

export function pickTheme(r: WeatherResult, info: VerdictInfo, demoNight?: boolean | null): WidgetTheme {
  const rawCode = (r.realtime && r.realtime.skycon) || ""
  const night = isNight(r, demoNight)
  const code = night ? rawCode.replace("_DAY", "_NIGHT") : rawCode.replace("_NIGHT", "_DAY")
  if (info.snow && (info.rainy || /SNOW/.test(code))) return THEMES.snow
  if (info.rainy || /RAIN/.test(code)) return THEMES.rain
  if (/HAZE|DUST|SAND|FOG/.test(code)) return THEMES.haze
  if (night) return THEMES.night
  if (code === "CLEAR_DAY") return THEMES.sunny
  return THEMES.cloudy
}

export type ArtSymbol =
  | "sun.max.fill"
  | "cloud.sun.fill"
  | "cloud.fill"
  | "cloud.rain.fill"
  | "cloud.snow.fill"
  | "moon.stars.fill"
  | "cloud.moon.fill"
  | "sun.haze.fill"
  | "wind"

export function artSymbolFor(r: WeatherResult, theme: WidgetTheme): ArtSymbol {
  const code = (r.realtime && r.realtime.skycon) || ""
  if (theme.id === "rain") return "cloud.rain.fill"
  if (theme.id === "snow") return "cloud.snow.fill"
  if (theme.id === "haze") return "sun.haze.fill"
  if (code === "WIND") return "wind"
  if (theme.id === "sunny") return "sun.max.fill"
  if (theme.id === "night") return /CLOUDY/.test(code) ? "cloud.moon.fill" : "moon.stars.fill"
  return code === "PARTLY_CLOUDY_DAY" ? "cloud.sun.fill" : "cloud.fill"
}

/** 插画不透明度：原生 ZStack 叠加，直接控制透明度即可 */
export function artOpacityOf(level: ArtLevel, custom?: number): number {
  if (level === "off") return 0
  if (typeof custom === "number" && custom >= 0 && custom <= 0.6) return custom
  if (level === "soft") return 0.14
  if (level === "bold") return 0.34
  return 0.24
}
