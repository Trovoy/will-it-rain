import { Widget } from "scripting"
import { ErrorWidgetView, RainWidgetView, type WidgetSize } from "./components/RainWidgetView"
import { syncActiveRainLiveActivity } from "./live_activity"
import { loadSettings, resolveLang } from "./utils/storage"
import { loadWeather, maybeNotifyRain } from "./utils/weather"

async function run() {
  const st = loadSettings()
  const lang = resolveLang(st)
  const family = (Widget.family || "systemMedium") as WidgetSize
  const param = Widget.parameter || null

  try {
    const payload = await loadWeather({ force: false, widgetParam: param, budgetMs: 8500 })
    await Promise.all([maybeNotifyRain(payload, lang), syncActiveRainLiveActivity(payload, lang)])

    const everyMs = (payload.every || 15) * 60 * 1000
    const due =
      payload.fetchedAt && !payload.offline
        ? payload.fetchedAt + everyMs
        : Date.now() + Math.min(everyMs, 5 * 60 * 1000)
    const nextDate = new Date(Math.max(due, Date.now() + 60 * 1000))

    Widget.present(
      <RainWidgetView
        payload={payload}
        family={family}
        lang={lang}
        artLevel={st.artLevel}
        artOpacity={st.artOpacity}
        canCyclePlace={st.places.length > 0}
        interactive={true}
        widgetParam={param}
      />,
      { policy: "after", date: nextDate }
    )
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    Widget.present(<ErrorWidgetView message={msg} lang={lang} />, {
      policy: "after",
      date: new Date(Date.now() + 5 * 60 * 1000),
    })
  }
}

run()
