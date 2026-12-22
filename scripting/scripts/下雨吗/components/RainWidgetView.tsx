import {
  AreaChart,
  Button,
  Chart,
  Circle,
  HStack,
  Image,
  LineChart,
  Rectangle,
  Spacer,
  Text,
  VStack,
  ZStack,
} from "scripting"
import { CyclePlaceIntent, RefreshWeatherIntent } from "../app_intents"
import type { ArtLevel, Lang, WeatherPayload, WeatherResult } from "../utils/types"
import { artOpacityOf, artSymbolFor, pickTheme, type WidgetTheme } from "../utils/themes"
import { RULES, UI_TEXT, hhmm, rainCurveSamples, skyIcon, verdict } from "../utils/verdict"
import { projectResult } from "../utils/weather"

export type WidgetSize =
  | "systemSmall"
  | "systemMedium"
  | "systemLarge"
  | "accessoryInline"
  | "accessoryCircular"
  | "accessoryRectangular"

export interface RainWidgetProps {
  payload: WeatherPayload
  family: WidgetSize
  lang: Lang
  artLevel: ArtLevel
  artOpacity?: number
  canCyclePlace?: boolean
  interactive?: boolean
  widgetParam?: string | null
  demo?: boolean
  demoNight?: boolean | null
}

const FONT_BOLD = "LXGW975YuanSC-700W"
const FONT_REG = "LXGW975YuanSC-500W"

function CurveView({
  samples,
  height,
  th,
  showLabels,
  lang,
}: {
  samples: number[]
  height: number
  th: WidgetTheme
  showLabels: boolean
  lang: Lang
}) {
  const t = UI_TEXT[lang]
  const areaMarks = samples.map((v, i) => ({
    label: String(i).padStart(2, "0"),
    value: v,
    interpolationMethod: "catmullRom" as const,
    foregroundStyle: th.accent,
    opacity: 0.26,
  }))
  const lineMarks = samples.map((v, i) => ({
    label: String(i).padStart(2, "0"),
    value: v,
    interpolationMethod: "catmullRom" as const,
    foregroundStyle: th.accent,
    lineStyle: { lineWidth: height < 22 ? 1.8 : 2.2, lineCap: "round" as const },
  }))
  return (
    <VStack spacing={2}>
      <Chart
        frame={{ height, maxWidth: "infinity" }}
        chartXAxis="hidden"
        chartYAxis="hidden"
        chartYScale={{ from: 0, to: 1.05 }}
      >
        <AreaChart marks={areaMarks} />
        <LineChart marks={lineMarks} />
      </Chart>
      <Rectangle fill={th.accent} opacity={0.18} frame={{ height: 1, maxWidth: "infinity" }} />
      {showLabels ? (
        <HStack padding={{ top: 1 }}>
          <Text font={{ name: FONT_REG, size: 10 }} foregroundStyle={th.faint}>
            {t.now}
          </Text>
          <Spacer />
          <Text font={{ name: FONT_REG, size: 10 }} foregroundStyle={th.faint}>
            {t.in1h}
          </Text>
          <Spacer />
          <Text font={{ name: FONT_REG, size: 10 }} foregroundStyle={th.faint}>
            {t.in2h}
          </Text>
        </HStack>
      ) : null}
    </VStack>
  )
}

function HourStrip({ result, th, lang }: { result: WeatherResult; th: WidgetTheme; lang: Lang }) {
  const h = result.hourly
  if (!h || !h.temperature?.length) return null
  const n = Math.min(RULES.hours, h.temperature.length)
  const items = Array.from({ length: n }, (_, i) => {
    const hr = parseInt(h.temperature[i].datetime.slice(11, 13), 10)
    const label = i === 0 ? UI_TEXT[lang].now : lang === "en" ? `${hr % 12 || 12}${hr < 12 ? "A" : "P"}` : `${hr}时`
    const icon = skyIcon(h.skycon?.[i]?.value)
    const temp = `${Math.round(h.temperature[i].value)}°`
    const prob = h.precipitation?.[i]?.probability || 0
    return { label, icon, temp, prob: prob >= RULES.unlikelyProb ? `${Math.round(prob)}%` : "" }
  })

  return (
    <HStack spacing={4} frame={{ maxWidth: "infinity" }}>
      {items.map((it, idx) => (
        <VStack key={idx} spacing={4} frame={{ maxWidth: "infinity" }}>
          <Text font={{ name: FONT_REG, size: 11 }} foregroundStyle={th.faint} lineLimit={1} minScaleFactor={0.7}>
            {it.label}
          </Text>
          <Image systemName={it.icon} font={16} foregroundStyle={th.accent} frame={{ height: 18 }} />
          <Text font={{ name: FONT_BOLD, size: 14 }} fontWeight="bold" foregroundStyle={th.title} lineLimit={1}>
            {it.temp}
          </Text>
          {items.some((x) => x.prob) ? (
            <Text font={{ name: FONT_REG, size: 10 }} foregroundStyle={{ light: "#2F7BEA", dark: "#7DB2FF" }} lineLimit={1}>
              {it.prob || " "}
            </Text>
          ) : null}
        </VStack>
      ))}
    </HStack>
  )
}

export function RainWidgetView({
  payload,
  family,
  lang,
  artLevel,
  artOpacity,
  canCyclePlace = false,
  interactive = true,
  widgetParam,
  demo = false,
  demoNight = null,
}: RainWidgetProps) {
  const t = UI_TEXT[lang]
  const r = demo ? payload.data.result : projectResult(payload.data.result, payload.fetchedAt)
  const info = verdict(r, lang, demoNight)
  if (!demo && payload.fetchedAt && Date.now() - payload.fetchedAt >= 6 * 3600e3) {
    info.sub = t.staleSub
  }

  const tempStr = `${Math.round(r.realtime.temperature)}°`

  // 锁屏小组件
  if (family === "accessoryInline") {
    return (
      <Text>
        {info.title} {tempStr}
      </Text>
    )
  }
  if (family === "accessoryCircular") {
    return (
      <VStack spacing={2}>
        <Image systemName={info.rainy ? "umbrella.fill" : skyIcon(r.realtime.skycon)} font={18} />
        <Text font={13} fontWeight="semibold">
          {tempStr}
        </Text>
      </VStack>
    )
  }
  if (family === "accessoryRectangular") {
    return (
      <VStack alignment="leading" spacing={2}>
        <Text font={16} fontWeight="bold" lineLimit={1} minScaleFactor={0.7}>
          {info.title}
        </Text>
        <Text font={12} lineLimit={1} minScaleFactor={0.8}>
          {info.sub ? `${info.sub} · ${tempStr}` : `${payload.name} · ${tempStr}`}
        </Text>
      </VStack>
    )
  }

  // 桌面小组件（小 / 中 / 大）
  const th = pickTheme(r, info, demoNight)
  const isSmall = family === "systemSmall"
  const isLarge = family === "systemLarge"
  const samples = rainCurveSamples(r, isSmall ? 18 : 28)
  const hasCurve = Boolean(samples)
  const opacity = artOpacityOf(artLevel, artOpacity)
  const showArt = opacity > 0
  const artSym = artSymbolFor(r, th)

  const code = r.realtime.skycon || ""
  const aqi = /HAZE|DUST|SAND/.test(code) ? r.realtime.air_quality?.aqi?.chn : undefined
  const headerText = `${payload.name} · ${tempStr}` + (aqi && aqi > 0 ? ` · AQI ${Math.round(aqi)}` : "")

  const footerParts: string[] = []
  if (payload.fetchedAt) {
    const ageH = Math.floor((Date.now() - payload.fetchedAt) / 3600e3)
    if (!demo && ageH >= 3) footerParts.push(ageH >= 24 ? t.agoDays(Math.floor(ageH / 24)) : t.agoHours(ageH))
    else footerParts.push(hhmm(new Date(payload.fetchedAt)))
  }
  if (payload.offline || (!demo && payload.fetchedAt && Date.now() - payload.fetchedAt >= 3 * 3600e3)) {
    footerParts.push(t.offline)
  }
  const alerts = Array.isArray(r.alert?.content) ? r.alert!.content! : []
  const alertTitle = alerts.length
    ? (lang === "zh" && (alerts[0].title || "").match(/发布(.+?预警)/)?.[1]) || t.alert
    : ""

  const headerContent = (
    <Text font={{ name: FONT_REG, size: isSmall ? 12.5 : 13 }} foregroundStyle={th.faint} lineLimit={1} minScaleFactor={0.75}>
      {headerText}
    </Text>
  )

  const titleSize = isLarge ? 44 : isSmall ? (hasCurve ? 26 : 30) : hasCurve ? 30 : 36
  const subSize = isLarge ? 18 : isSmall ? (hasCurve ? 13 : 15) : hasCurve ? 15 : 16

  const centerBody = (
    <VStack spacing={isLarge ? 8 : hasCurve ? 4 : 5} frame={{ maxWidth: "infinity" }}>
      {!showArt ? (
        <Image systemName={info.icon} font={isLarge ? 38 : isSmall ? 24 : 30} foregroundStyle={th.accent} />
      ) : null}
      <Text
        font={{ name: FONT_BOLD, size: titleSize }}
        fontWeight="bold"
        foregroundStyle={th.title}
        lineLimit={1}
        minScaleFactor={0.55}
        multilineTextAlignment="center"
      >
        {info.title}
      </Text>
      {info.sub ? (
        <Text
          font={{ name: FONT_REG, size: subSize }}
          foregroundStyle={th.sub}
          opacity={0.92}
          lineLimit={1}
          minScaleFactor={0.7}
          multilineTextAlignment="center"
        >
          {info.sub}
        </Text>
      ) : null}
      {hasCurve && samples && !isLarge ? (
        <VStack padding={{ top: 5 }}>
          <CurveView samples={samples} height={isSmall ? 18 : 24} th={th} showLabels={!isSmall} lang={lang} />
        </VStack>
      ) : null}
    </VStack>
  )

  return (
    <ZStack
      alignment="topTrailing"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      ignoresSafeArea={true}
      widgetBackground={th.bg}
      background={th.bg}
    >
      {/* 右上角柔和氛围光晕 + 原生矢量天气插画（无额外复杂元素，纯靠光影提升层次感） */}
      {showArt ? (
        <>
          <Circle
            fill={th.art}
            opacity={Math.min(0.28, opacity * 0.9)}
            blur={isLarge ? 34 : 24}
            frame={{ width: isLarge ? 130 : isSmall ? 84 : 104, height: isLarge ? 130 : isSmall ? 84 : 104 }}
            offset={{ x: isSmall ? 20 : 24, y: isSmall ? -18 : -20 }}
          />
          <Image
            systemName={artSym}
            font={isLarge ? 96 : isSmall ? 64 : 80}
            foregroundStyle={th.art}
            opacity={opacity}
            offset={{ x: isSmall ? 12 : 16, y: isSmall ? -4 : -6 }}
          />
        </>
      ) : null}

      {/* 前景主内容 */}
      <VStack
        spacing={0}
        padding={{
          top: isSmall ? 13 : 15,
          bottom: isSmall ? 12 : 14,
          leading: isSmall ? 8 : 14,
          trailing: isSmall ? 8 : 14,
        }}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      >
        {/* 顶部：地名 · 温度（支持点击原地切换地点） */}
        {interactive && canCyclePlace && !widgetParam ? (
          <Button intent={CyclePlaceIntent(undefined)} buttonStyle="plain">
            {headerContent}
          </Button>
        ) : (
          headerContent
        )}

        <Spacer />

        {/* 中部：结论 + 曲线（支持点击原地刷新） */}
        {interactive ? (
          <Button intent={RefreshWeatherIntent({ widgetParam: widgetParam || undefined })} buttonStyle="plain">
            {centerBody}
          </Button>
        ) : (
          centerBody
        )}

        {isLarge && hasCurve && samples ? (
          <>
            <Spacer />
            <CurveView samples={samples} height={36} th={th} showLabels={true} lang={lang} />
          </>
        ) : null}

        {isLarge ? (
          <>
            <Spacer />
            <HourStrip result={r} th={th} lang={lang} />
          </>
        ) : null}

        <Spacer />

        {/* 底部：时间 · 离线 · 预警 */}
        <HStack spacing={5}>
          {footerParts.length ? (
            <Text
              font={{ name: FONT_REG, size: isSmall ? 11 : 12 }}
              foregroundStyle={th.faint}
              opacity={0.85}
              lineLimit={1}
              minScaleFactor={0.75}
            >
              {footerParts.join(" · ")}
            </Text>
          ) : null}
          {alertTitle ? (
            <HStack spacing={3}>
              <Image
                systemName="exclamationmark.triangle.fill"
                font={isSmall ? 10 : 11}
                foregroundStyle={{ light: "#F0622D", dark: "#FF7A45" }}
              />
              <Text
                font={{ name: FONT_REG, size: isSmall ? 11 : 12 }}
                foregroundStyle={{ light: "#F0622D", dark: "#FF7A45" }}
                lineLimit={1}
                minScaleFactor={0.75}
              >
                {alertTitle}
              </Text>
            </HStack>
          ) : null}
        </HStack>
      </VStack>
    </ZStack>
  )
}

export function ErrorWidgetView({ message, lang }: { message: string; lang: Lang }) {
  return (
    <VStack
      spacing={6}
      padding={14}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={{ light: "#F2F5F9", dark: "#1C1C1E" }}
    >
      <Text font={15} fontWeight="bold" foregroundStyle={{ light: "#3A4452", dark: "#E6EAF0" }}>
        {UI_TEXT[lang].appName}
      </Text>
      <Text
        font={12}
        foregroundStyle={{ light: "#566070", dark: "#A0AAB8" }}
        multilineTextAlignment="center"
        lineLimit={4}
      >
        {message}
      </Text>
    </VStack>
  )
}
