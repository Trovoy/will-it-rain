import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { loadSettings, saveSettings } from "./utils/storage"
import { loadWeather } from "./utils/weather"

/** 桌面小组件点击中间区域：立即刷新天气并重画小组件 */
export const RefreshWeatherIntent = AppIntentManager.register({
  name: "RefreshWeatherIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (params: { widgetParam?: string } | undefined) => {
    try {
      await loadWeather({ force: true, widgetParam: params?.widgetParam })
    } catch {
      // 失败时交由小组件用缓存/离线态展示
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
