import {
  AreaChart,
  Chart,
  HStack,
  Image,
  LineChart,
  LiveActivity,
  LiveActivityUI,
  LiveActivityUIExpandedBottom,
  LiveActivityUIExpandedLeading,
  LiveActivityUIExpandedTrailing,
  Rectangle,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  ZStack,
  type LiveActivityUIBuilder,
} from "scripting"
import type { Lang, LiveActivityState, WeatherPayload } from "./utils/types"
import { rainCurveSamples, verdict } from "./utils/verdict"
import { projectResult } from "./utils/weather"

function fmtApproxTime(ts: number): string {
  // 按 5 分钟就近取整，更符合分钟级气象雷达的真实粒度
  const rounded = Math.round(ts / 300000) * 300000
  const d = new Date(rounded)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`
}

const builder: LiveActivityUIBuilder<LiveActivityState> = (state) => {
  const en = state.lang === "en"
  const accent = state.snow ? "#7CC4FF" : "#5AA0FF"
  const expectedTime = fmtApproxTime(state.targetTime)
  const modeLabel = en
    ? state.mode === "stop"
      ? "Stops around"
      : state.snow
        ? "Snow around"
        : "Rain around"
    : state.mode === "stop"
      ? "预计停雨"
      : state.snow
        ? "预计降雪"
        : "预计降雨"
  const compactTip = en
    ? state.mode === "stop"
      ? "Clearing soon"
      : state.snow
        ? "Dress warmly"
        : "Take an umbrella"
    : state.mode === "stop"
      ? "雨快停啦"
      : state.snow
        ? "注意保暖哦"
        : "出门记得带伞"
  const axisNow = en ? "Now" : "现在"
  const axis1h = en ? "1 h" : "1 小时"
  const axis2h = en ? "2 h" : "2 小时"

  const iconBadge = (size: number, iconSize: number) => (
    <ZStack frame={{ width: size, height: size }}>
      <RoundedRectangle cornerRadius={Math.round(size * 0.3)} fill={accent} opacity={0.18} />
      <Image systemName={state.icon} font={iconSize} foregroundStyle={accent} />
    </ZStack>
  )

  const rawCurve = Array.isArray(state.curve) && state.curve.length ? state.curve : []
  // 灵动岛展开态 + 锁屏同时渲染两个 Chart 时，采样压缩到 10 个控制点（catmullRom 依然丝滑，且避免超 ActivityKit 体积上限）
  const curvePoints =
    rawCurve.length > 10
      ? Array.from({ length: 10 }, (_, i) => rawCurve[Math.round((i / 9) * (rawCurve.length - 1))])
      : rawCurve

  const smoothCurve = (height: number, showAxis: boolean) =>
    curvePoints.length ? (
      <VStack spacing={3}>
        <Chart
          frame={{ height, maxWidth: "infinity" }}
          chartXAxis="hidden"
          chartYAxis="hidden"
          chartYScale={{ from: 0, to: 1.05 }}
        >
          <AreaChart
            marks={curvePoints.map((v, i) => ({
              label: String(i).padStart(2, "0"),
              value: v,
              interpolationMethod: "catmullRom" as const,
              foregroundStyle: accent,
              opacity: 0.28,
            }))}
          />
          <LineChart
            marks={curvePoints.map((v, i) => ({
              label: String(i).padStart(2, "0"),
              value: v,
              interpolationMethod: "catmullRom" as const,
              foregroundStyle: accent,
              lineStyle: { lineWidth: 2, lineCap: "round" as const },
            }))}
          />
        </Chart>
        <Rectangle fill={accent} opacity={0.2} frame={{ height: 1, maxWidth: "infinity" }} />
        {showAxis ? (
          <HStack>
            <Text font={10} fontWeight="medium" fontDesign="rounded" foregroundStyle="secondaryLabel">
              {axisNow}
            </Text>
            <Spacer />
            <Text font={10} fontWeight="medium" fontDesign="rounded" foregroundStyle="secondaryLabel">
              {axis1h}
            </Text>
            <Spacer />
            <Text font={10} fontWeight="medium" fontDesign="rounded" foregroundStyle="secondaryLabel">
              {axis2h}
            </Text>
          </HStack>
        ) : null}
      </VStack>
    ) : null

  return (
    <LiveActivityUI
      content={
        <VStack spacing={12} padding={16} activityBackgroundTint="clear">
          <HStack spacing={12} alignment="center">
            {iconBadge(42, 21)}
            <VStack alignment="leading" spacing={2}>
              <Text font={12} fontWeight="medium" fontDesign="rounded" foregroundStyle="secondaryLabel" lineLimit={1}>
                {state.place} · {Math.round(state.temp)}° · {compactTip}
              </Text>
              <Text font={19} fontWeight="bold" fontDesign="rounded" lineLimit={1}>
                {state.title}
              </Text>
            </VStack>
            <Spacer />
            <VStack alignment="trailing" spacing={2}>
              <Text font={11} fontWeight="medium" fontDesign="rounded" foregroundStyle="secondaryLabel">
                {modeLabel}
              </Text>
              <Text
                font={24}
                fontWeight="bold"
                fontDesign="rounded"
                foregroundStyle={accent}
                monospacedDigit={true}
                lineLimit={1}
              >
                {expectedTime}
              </Text>
            </VStack>
          </HStack>
          {smoothCurve(34, true)}
        </VStack>
      }
      compactLeading={<Image systemName={state.icon} foregroundStyle={accent} />}
      compactTrailing={
        <Text
          font={12}
          fontWeight="semibold"
          fontDesign="rounded"
          foregroundStyle={accent}
          monospacedDigit={true}
        >
          {expectedTime}
        </Text>
      }
      minimal={<Image systemName={state.icon} foregroundStyle={accent} />}
    >
      <LiveActivityUIExpandedLeading>
        <HStack spacing={8} alignment="center" padding={{ leading: 6, top: 2 }}>
          {iconBadge(28, 14)}
          <Text font={12} fontWeight="medium" fontDesign="rounded" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.8}>
            {state.place} · {Math.round(state.temp)}°
          </Text>
        </HStack>
      </LiveActivityUIExpandedLeading>

      <LiveActivityUIExpandedTrailing>
        <Text font={12} fontWeight="medium" fontDesign="rounded" foregroundStyle="secondaryLabel" padding={{ trailing: 6, top: 6 }}>
          {modeLabel}
        </Text>
      </LiveActivityUIExpandedTrailing>

      <LiveActivityUIExpandedBottom>
        <VStack spacing={8} padding={{ horizontal: 6, top: 4, bottom: 2 }}>
          <HStack alignment="bottom">
            <VStack alignment="leading" spacing={2}>
              <Text font={20} fontWeight="bold" fontDesign="rounded" lineLimit={1} minScaleFactor={0.8}>
                {state.title}
              </Text>
              <Text font={11} fontWeight="medium" fontDesign="rounded" foregroundStyle="secondaryLabel" lineLimit={1}>
                {compactTip}
              </Text>
            </VStack>
            <Spacer />
            <Text
              font={26}
              fontWeight="bold"
              fontDesign="rounded"
              foregroundStyle={accent}
              monospacedDigit={true}
              lineLimit={1}
            >
              {expectedTime}
            </Text>
          </HStack>
          {smoothCurve(24, false)}
        </VStack>
      </LiveActivityUIExpandedBottom>
    </LiveActivityUI>
  )
}

export const RainCountdownActivity = LiveActivity.register<LiveActivityState>("RainCountdownActivity", builder)

const LIVE_DEMO_FLAG = "rain_live_activity_demo_v1"
const LIVE_PLACE_KEY = "rain_live_activity_place_v1"

export async function prepareRainRemoteStart(sample: LiveActivityState): Promise<{
  startTargetId: string
  templateVersion: string
  status: string
}> {
  const activity = RainCountdownActivity()
  const target = await activity.prepareRemoteStart({ sampleState: sample })
  return {
    startTargetId: target.startTargetId,
    templateVersion: target.templateVersion,
    status: target.status,
  }
}

export async function startRainLiveActivity(state: LiveActivityState, isDemo = false): Promise<boolean> {
  Storage.set(LIVE_DEMO_FLAG, isDemo)
  Storage.set(LIVE_PLACE_KEY, state.place || "")
  const activity = RainCountdownActivity()
  return await activity.start(state, { staleDate: state.targetTime + 15 * 60000 })
}

export async function endAllRainLiveActivities(): Promise<void> {
  try {
    Storage.set(LIVE_DEMO_FLAG, false)
    Storage.set(LIVE_PLACE_KEY, "")
    await LiveActivity.endAllActivities({ dismissTimeInterval: 0 })
  } catch {
    // ignore if no active live activity
  }
}

/** 小组件后台刷新时联动更新正在运行中的真实灵动岛（演示模式不覆盖，且只更新同地点活动避免多组件误杀） */
export async function syncActiveRainLiveActivity(payload: WeatherPayload, lang: Lang): Promise<void> {
  try {
    if (Storage.get<boolean>(LIVE_DEMO_FLAG)) return
    const ids = await LiveActivity.getAllActivitiesIds()
    if (!ids.length) return
    const trackedPlace = Storage.get<string>(LIVE_PLACE_KEY) || ""
    const r = projectResult(payload.data.result, payload.fetchedAt)
    const info = verdict(r, lang)
    const mins = info.start ?? info.stop
    for (const id of ids) {
      const act = await LiveActivity.from<LiveActivityState>(id, "RainCountdownActivity")
      if (!act) continue
      // 若为远程管理的活动，先读快照获取 expectedRevision 与地点名
      let expectedRevision: number | undefined
      let remotePlace = ""
      try {
        const snap = await act.remoteUpdates.getSnapshot()
        if (snap && typeof (snap as { revision?: number }).revision === "number") {
          expectedRevision = (snap as { revision?: number }).revision
        }
        const snapState = (snap as { state?: Partial<LiveActivityState> })?.state
        if (snapState?.place) remotePlace = snapState.place
      } catch {
        // 非远程活动或无快照时忽略
      }
      const ownerPlace = remotePlace || trackedPlace
      if (ownerPlace && payload.name && ownerPlace !== payload.name) continue

      if (mins && mins > 0) {
        const now = Date.now()
        const targetTime = now + mins * 60000
        await act.update(
          {
            place: payload.name,
            title: info.title,
            sub: info.sub,
            icon: info.icon,
            startTime: now,
            targetTime,
            mode: info.stop ? "stop" : "start",
            snow: info.snow,
            temp: r.realtime.temperature,
            curve: rainCurveSamples(r, 20) || undefined,
            lang,
          },
          {
            staleDate: targetTime + 15 * 60000,
            ...(expectedRevision != null ? { expectedRevision } : {}),
          }
        )
      } else {
        await act.end(undefined, { dismissTimeInterval: 0 })
      }
    }
  } catch {
    // ignore background sync errors
  }
}
