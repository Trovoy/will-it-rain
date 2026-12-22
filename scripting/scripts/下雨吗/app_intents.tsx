import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { loadSettings, saveSettings } from "./utils/storage"
import { loadWeather } from "./utils/weather"

const REFRESH_FAIL_KEY = "rain_widget_refresh_fail_ts_v1"

/** 桌面小组件点击中间区域：立即刷新天气并重画小组件 */
export const RefreshWeatherIntent = AppIntentManager.register({
  name: "RefreshWeatherIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (params: { widgetParam?: string } | undefined) => {
    try {
      await loadWeather({ force: true, widgetParam: params?.widgetParam })
      Storage.set(REFRESH_FAIL_KEY, 0)
    } catch {
      // 记录短时失败时间戳，避免紧随其后的 Widget.reloadAll() 立刻再次完整跑一遍超时流程
      Storage.set(REFRESH_FAIL_KEY, Date.now())
    }
    Widget.reloadAll()
  },
})

/** 桌面小组件点击顶部地名：在“当前位置”和已保存地点间原地切换 */
export const CyclePlaceIntent = AppIntentManager.register({
  name: "CyclePlaceIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (_params: undefined) => {
    const st = loadSettings()
    if (!st.places.length) {
      Widget.reloadAll()
      return
    }
    const candidates = ["__gps__", ...st.places.map((p) => p.name)]
    const cur = st.activePlace || (st.defaultPlace ? st.defaultPlace : "__gps__")
    const idx = candidates.indexOf(cur)
    st.activePlace = candidates[(idx + 1) % candidates.length]
    saveSettings(st)
    // 直接触发小组件重画，由 widget.tsx 负责读取缓存/拉新数据，避免 AppIntent 卡在定位上
    Widget.reloadAll()
  },
})
