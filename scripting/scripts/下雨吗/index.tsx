import {
  Button,
  Form,
  HStack,
  Image,
  Navigation,
  NavigationStack,
  Picker,
  RoundedRectangle,
  Script,
  Section,
  SecureField,
  Slider,
  Spacer,
  Text,
  TextField,
  Toggle,
  VStack,
  Widget,
  useEffect,
  useState,
} from "scripting"
import { RainWidgetView, type WidgetSize } from "./components/RainWidgetView"
import { endAllRainLiveActivities, prepareRainRemoteStart, startRainLiveActivity } from "./live_activity"
import { DEMOS, makeDemoPayload } from "./utils/demo"
import { hasCredentials, latestCache, loadSettings, resolveLang, saveSettings } from "./utils/storage"
import type { ArtLevel, LangPref, Provider, SavedPlace, Settings, WeatherPayload } from "./utils/types"
import { rainCurveSamples, verdict } from "./utils/verdict"
import { loadWeather, projectResult, searchPlaces, testCredentials, wgs84ToGcj02 } from "./utils/weather"

function SettingsApp() {
  const [st, setSt] = useState<Settings>(() => loadSettings())
  const [previewSize, setPreviewSize] = useState<WidgetSize>("systemSmall")
  const [demoKey, setDemoKey] = useState<string>("live")
  const [demoNight, setDemoNight] = useState<"auto" | "day" | "night">("auto")
  const [livePayload, setLivePayload] = useState<WeatherPayload | null>(() => latestCache())
  const [statusMsg, setStatusMsg] = useState<string>("")
  const [busy, setBusy] = useState<boolean>(false)
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [searchResults, setSearchResults] = useState<SavedPlace[]>([])
  const [remoteTargetInfo, setRemoteTargetInfo] = useState<string>("")

  const lang = resolveLang(st)

  const update = (patch: Partial<Settings>) => {
    const next = { ...st, ...patch }
    setSt(next)
    saveSettings(next)
  }

  const refreshLive = async (force = true) => {
    setBusy(true)
    setStatusMsg("正在获取最新天气…")
    try {
      const p = await loadWeather({ force })
      setLivePayload(p)
      setStatusMsg(`已更新：${p.name} ${Math.round(p.data.result.realtime.temperature)}°`)
      Widget.reloadAll()
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!livePayload) {
      refreshLive(false)
    }
  }, [])

  const nightFlag = demoNight === "night" ? true : demoNight === "day" ? false : null
  const previewPayload =
    demoKey === "live" && livePayload
      ? livePayload
      : makeDemoPayload(demoKey === "live" ? "soon" : demoKey, lang, livePayload?.name || st.defaultPlace || undefined, nightFlag)

  const alerts = livePayload?.data?.result?.alert?.content?.filter((a) => a.title || a.description) || []

  const handleTestKey = async () => {
    setBusy(true)
    setStatusMsg("正在检测密钥…")
    const r = await testCredentials(st)
    setStatusMsg(r.message)
    setBusy(false)
    if (r.ok) {
      Widget.reloadAll()
      await refreshLive(true)
    }
  }

  const handleSearch = async () => {
    const q = searchQuery.trim()
    if (!q) return
    setBusy(true)
    setStatusMsg("正在搜索地点…")
    try {
      const list = await searchPlaces(q, lang)
      setSearchResults(list)
      setStatusMsg(list.length ? `找到 ${list.length} 个结果，点击添加` : "没找到匹配地点")
    } catch (e) {
      setStatusMsg(`搜索失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const handlePickFromMap = async () => {
    try {
      const picked = await Location.pickFromMap()
      if (!picked) return
      const [lng, lat] = wgs84ToGcj02(picked.longitude, picked.latitude)
      let name = ""
      try {
        const geo = await Location.reverseGeocode({ latitude: picked.latitude, longitude: picked.longitude, locale: "zh_CN" })
        const p = Array.isArray(geo) ? geo[0] : geo
        name = p?.subLocality || p?.locality || p?.name || "地图地点"
      } catch {
        name = "地图地点"
      }
      const nextPlaces = st.places.filter((x) => x.name !== name).concat({ name, lng: +lng.toFixed(5), lat: +lat.toFixed(5), custom: true })
      update({ places: nextPlaces, defaultPlace: name, activePlace: name })
      setStatusMsg(`已添加地图地点：${name}`)
      Widget.reloadAll()
    } catch (e) {
      setStatusMsg(`地图选点未完成：${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const handleStartLiveActivity = async (demoMode: boolean) => {
    try {
      const payload = demoMode ? makeDemoPayload("soon", lang, livePayload?.name || "上海市") : livePayload
      if (!payload) {
        setStatusMsg("还没有天气数据，请先点“立即刷新”")
        return
      }
      const r = demoMode ? payload.data.result : projectResult(payload.data.result, payload.fetchedAt)
      const info = verdict(r, lang)
      const mins = info.start ?? info.stop ?? (demoMode ? 20 : undefined)
      if (!mins) {
        setStatusMsg("当前未来 2 小时无降雨，可点下方“灵动岛体验演示”预览效果")
        return
      }
      const now = Date.now()
      const ok = await startRainLiveActivity(
        {
          place: payload.name,
          title: info.title,
          sub: info.sub,
          icon: info.icon,
          startTime: now,
          targetTime: now + mins * 60000,
          mode: info.stop ? "stop" : "start",
          snow: info.snow,
          temp: r.realtime.temperature,
          curve: rainCurveSamples(r, 20) || undefined,
        },
        demoMode
      )
      setStatusMsg(ok ? "灵动岛降雨倒计时已开启！" : "未能开启灵动岛（请检查系统实时活动权限）")
    } catch (e) {
      setStatusMsg(`开启灵动岛失败：${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const handlePrepareRemoteStart = async () => {
    try {
      setBusy(true)
      setStatusMsg("正在向 Scripting 注册远程启动模板…")
      const demo = makeDemoPayload("soon", lang, livePayload?.name || "上海市")
      const r = demo.data.result
      const info = verdict(r, lang)
      const now = Date.now()
      const res = await prepareRainRemoteStart({
        place: demo.name,
        title: info.title,
        sub: info.sub,
        icon: info.icon,
        startTime: now,
        targetTime: now + 20 * 60000,
        mode: "start",
        snow: false,
        temp: r.realtime.temperature,
        curve: rainCurveSamples(r, 20) || undefined,
      })
      const summary = `startTargetId=${res.startTargetId}\ntemplateVersion=${res.templateVersion}\nstatus=${res.status}`
      setRemoteTargetInfo(summary)
      await Pasteboard.setString(JSON.stringify(res, null, 2))
      setStatusMsg("远程启动模板已注册，ID 和版本已复制到剪贴板！")
    } catch (e) {
      setStatusMsg(`注册失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const cardWidth = previewSize === "systemSmall" ? 168 : 336
  const cardHeight = previewSize === "systemLarge" ? 340 : 168

  return (
    <NavigationStack>
      <Form navigationTitle="下雨吗？">
        {/* 1. 实时小组件预览 */}
        <Section header={<Text>实时预览</Text>} footer={statusMsg ? <Text>{statusMsg}</Text> : undefined}>
          <HStack padding={{ vertical: 10 }} frame={{ maxWidth: "infinity" }}>
            <Spacer />
            <VStack
              frame={{ width: cardWidth, height: cardHeight }}
              clipShape={{ type: "rect", cornerRadius: 24 }}
            >
              <RainWidgetView
                payload={previewPayload}
                family={previewSize}
                lang={lang}
                artLevel={st.artLevel}
                artOpacity={st.artOpacity}
                canCyclePlace={st.places.length > 0}
                interactive={false}
                demo={demoKey !== "live" || !livePayload}
                demoNight={demoKey === "live" ? null : nightFlag}
              />
            </VStack>
            <Spacer />
          </HStack>
          <HStack spacing={8}>
            <Picker
              title="尺寸"
              value={previewSize}
              onChanged={(v: string) => setPreviewSize(v as WidgetSize)}
            >
              <Text tag="systemSmall">小号</Text>
              <Text tag="systemMedium">中号</Text>
              <Text tag="systemLarge">大号</Text>
            </Picker>
          </HStack>
          <Picker title="预览场景" value={demoKey} onChanged={(v: string) => setDemoKey(v)}>
            <Text tag="live">实时数据</Text>
            {DEMOS.map((d) => (
              <Text key={d.key} tag={d.key}>
                {d.label}
              </Text>
            ))}
          </Picker>
          {demoKey !== "live" ? (
            <Picker title="昼夜模拟" value={demoNight} onChanged={(v: string) => setDemoNight(v as "auto" | "day" | "night")}>
              <Text tag="auto">跟随现在</Text>
              <Text tag="day">白天</Text>
              <Text tag="night">夜里</Text>
            </Picker>
          ) : null}
          <HStack>
            <Button title={busy ? "刷新中…" : "立即刷新并同步小组件"} action={() => refreshLive(true)} />
            <Spacer />
            <Text font={11} foregroundStyle="secondaryLabel">
              {cardWidth}×{cardHeight}
            </Text>
          </HStack>
        </Section>

        {/* 2. 当前预警详情 */}
        {alerts.length ? (
          <Section header={<Text>当前生效预警（{alerts.length} 条）</Text>}>
            {alerts.map((a, idx) => (
              <VStack key={idx} alignment="leading" spacing={4} padding={{ vertical: 4 }}>
                <HStack spacing={6}>
                  <Image systemName="exclamationmark.triangle.fill" foregroundStyle="#F0622D" />
                  <Text font={14} fontWeight="semibold">
                    {a.title || "天气预警"}
                  </Text>
                </HStack>
                {a.description ? (
                  <Text font={12} foregroundStyle="secondaryLabel">
                    {a.description}
                  </Text>
                ) : null}
              </VStack>
            ))}
          </Section>
        ) : null}

        {/* 3. 灵动岛降雨倒计时 */}
        <Section header={<Text>灵动岛 & 锁屏实时活动</Text>} footer={<Text>未来 2 小时内即将下雨或正在下雨时，可在灵动岛常驻倒计时。</Text>}>
          <Button title="开启降雨倒计时（按当前天气）" action={() => handleStartLiveActivity(false)} />
          <Button title="灵动岛体验演示（20 分钟后下雨）" action={() => handleStartLiveActivity(true)} />
          <Button title="注册云端远程启动模板（复制 ID）" action={handlePrepareRemoteStart} />
          {remoteTargetInfo ? (
            <Text font={11} foregroundStyle="secondaryLabel">
              {remoteTargetInfo}
            </Text>
          ) : null}
          <Button title="关闭全部灵动岛活动" role="destructive" action={() => endAllRainLiveActivities().then(() => setStatusMsg("已关闭灵动岛"))} />
        </Section>

        {/* 4. 外观与背景插画 */}
        <Section header={<Text>外观与提醒</Text>}>
          <Picker
            title="语言 / Language"
            value={st.lang}
            onChanged={(v: string) => {
              update({ lang: v as LangPref })
              Widget.reloadAll()
            }}
          >
            <Text tag="zh">中文</Text>
            <Text tag="en">English</Text>
            <Text tag="auto">跟随系统</Text>
          </Picker>
          <Picker
            title="背景插画"
            value={st.artLevel}
            onChanged={(v: string) => {
              update({ artLevel: v as ArtLevel, artOpacity: undefined })
              Widget.reloadAll()
            }}
          >
            <Text tag="off">关</Text>
            <Text tag="soft">淡</Text>
            <Text tag="medium">适中</Text>
            <Text tag="bold">明显</Text>
          </Picker>
          {st.artLevel !== "off" ? (
            <VStack alignment="leading" spacing={4}>
              <HStack>
                <Text font={13}>微调插画透明度</Text>
                <Spacer />
                <Text font={12} foregroundStyle="secondaryLabel">
                  {Math.round((st.artOpacity ?? (st.artLevel === "soft" ? 0.14 : st.artLevel === "bold" ? 0.34 : 0.24)) * 100)}%
                </Text>
              </HStack>
              <Slider
                value={st.artOpacity ?? (st.artLevel === "soft" ? 0.14 : st.artLevel === "bold" ? 0.34 : 0.24)}
                min={0.05}
                max={0.5}
                step={0.01}
                onChanged={(v) => {
                  update({ artOpacity: +Number(v).toFixed(2) })
                  Widget.reloadAll()
                }}
              />
            </VStack>
          ) : null}
          <Toggle
            title="快下雨通知提醒（30 分钟内）"
            value={st.notify}
            onChanged={(v) => update({ notify: v })}
          />
        </Section>

        {/* 5. 地点管理 */}
        <Section header={<Text>地点管理（桌面点地名可原地切换）</Text>}>
          <Button
            title={`📍 当前位置${!st.defaultPlace ? "  ✓" : ""}`}
            action={() => {
              update({ defaultPlace: "", activePlace: "" })
              Widget.reloadAll()
            }}
          />
          {st.places.map((p) => (
            <HStack key={p.name}>
              <Button
                title={`🏠 ${p.name}${st.defaultPlace === p.name ? "  ✓" : ""}`}
                action={() => {
                  update({ defaultPlace: p.name, activePlace: p.name })
                  Widget.reloadAll()
                }}
              />
              <Spacer />
              <Button
                title="删除"
                role="destructive"
                action={() => {
                  const places = st.places.filter((x) => x.name !== p.name)
                  update({
                    places,
                    defaultPlace: st.defaultPlace === p.name ? "" : st.defaultPlace,
                    activePlace: st.activePlace === p.name ? "" : st.activePlace,
                  })
                  Widget.reloadAll()
                }}
              />
            </HStack>
          ))}
          <Button title="🗺️ 从地图点选新地点" action={handlePickFromMap} />
          <HStack spacing={8}>
            <TextField title="搜索城市/区县，如 浦东新区" value={searchQuery} onChanged={setSearchQuery} />
            <Button title="搜索" action={handleSearch} />
          </HStack>
          {searchResults.map((r, i) => (
            <Button
              key={i}
              title={`＋ 添加 ${r.name}（${r.lng}, ${r.lat}）`}
              action={() => {
                const nextPlaces = st.places.filter((x) => x.name !== r.name).concat(r)
                update({ places: nextPlaces, defaultPlace: r.name, activePlace: r.name })
                setSearchResults([])
                setSearchQuery("")
                setStatusMsg(`已添加地点：${r.name}`)
                Widget.reloadAll()
              }}
            />
          ))}
        </Section>

        {/* 6. 数据源与密钥 */}
        <Section
          header={<Text>数据源与密钥</Text>}
          footer={<Text>定位或所选地点位于中国大陆以外时，会自动无感切换为 Apple 天气（无需密钥）；未填密钥时也会自动使用 Apple 天气兜底。</Text>}
        >
          <Picker
            title="数据源"
            value={st.provider}
            onChanged={(v: string) => {
              update({ provider: v as Provider })
              Widget.reloadAll()
            }}
          >
            <Text tag="qweather">和风天气（国内分钟级，月免 5 万次）</Text>
            <Text tag="caiyun">彩云天气（有附近雨区距离）</Text>
            <Text tag="apple">Apple 天气（零配置 / 全球通用）</Text>
          </Picker>
          {st.provider === "qweather" ? (
            <>
              <TextField
                title="API Host，如 abc123.re.qweatherapi.com"
                value={st.qweatherHost}
                onChanged={(v) => update({ qweatherHost: v })}
              />
              <SecureField
                title="API Key"
                value={st.qweatherKey}
                onChanged={(v) => update({ qweatherKey: v })}
              />
            </>
          ) : st.provider === "caiyun" ? (
            <SecureField
              title="彩云 API Token"
              value={st.caiyunToken}
              onChanged={(v) => update({ caiyunToken: v })}
            />
          ) : (
            <Text font={12} foregroundStyle="secondaryLabel">
              使用系统内置 Apple 天气，无需配置 API Key。
            </Text>
          )}
          <Button title={st.provider === "apple" ? "测试 Apple 天气连接" : "检测密钥并保存"} action={handleTestKey} />
        </Section>
      </Form>
    </NavigationStack>
  )
}

async function run() {
  await Navigation.present({ element: <SettingsApp /> })
  Script.exit()
}

run()
