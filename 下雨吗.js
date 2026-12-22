// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: umbrella;

/**
 * 下雨吗？—— 彩云天气小组件（Scriptable）
 *
 * 只看未来几个小时：一个天气图标 + 一句大字回答“下不下雨”，一句小字补充，底部一行浅色的地区和温度。
 * 说法每小时换一句；背景跟着天气变（晴、阴、雨、雪、夜晚、雾霾），深浅色模式自动切换。
 *
 * 数据源：彩云天气 或 和风天气，二选一。在 Scriptable 里运行脚本 → “数据源 / 密钥” 切换。
 *   - 彩云：需要 Token。有“附近雨区在几公里外”，普通套餐没有分钟级降水
 *   - 和风：需要 API Host 和 API Key（控制台 → 设置 / 项目）。国内有分钟级降水，每月前 5 万次免费
 *
 * 地点：默认用手机定位。在 Scriptable 里运行脚本 → “地点设置”，可以搜索地点、
 *   把当前位置存成“家”“公司”，并选一个当默认。
 * 小组件参数（可选，长按小组件 → 编辑小组件 → Parameter）：
 *   - 填已保存的地点名，例如 家
 *   - 或者填坐标 经度,纬度[,名称]（高德/腾讯地图坐标），例如 121.4737,31.2304,人民广场
 *   - 留空就用 App 里设的默认地点
 */

const CONFIG = {
  // 彩云 API token。留空的话，第一次在 App 里运行时会让你输入，并存进钥匙串
  token: "",
  // 和风天气：API Host（形如 abc123.re.qweatherapi.com）和 API Key。留空就在 App 里输入，存进钥匙串
  qweatherHost: "",
  qweatherKey: "",
  // 刷新间隔（分钟），按天气分档、按数据源分开。没到间隔就用上次的数据，不花调用量；
  // 同时让 iOS 到点再来刷新小组件（iOS 不一定准时，实际常常更晚）。
  //   urgent：正在下、一小时内要下、附近在下    normal：几小时内可能下
  //   calm：  六小时内都不会下                  night：0～6 点并且不会下
  // 和风每次刷新调 4 个接口（实况、逐小时、分钟级、预警），每月 5 万次免费；彩云按次付费，所以间隔更长
  refresh: {
    qweather: { urgent: 5, normal: 15, calm: 30, night: 60 },
    caiyun: { urgent: 15, normal: 30, calm: 60, night: 90 },
  },
  // 快下雨提醒：分钟级预报显示多少分钟内开始下就推一条通知；同一场雨只提醒一次（冷却时间内不再提醒）；夜里免打扰
  notify: { leadMinutes: 30, cooldownHours: 3, quietFrom: 23, quietTo: 7 },
  // 调试显示：改成 true，小组件最下面会多一行小字，显示版本、这次画的时间、累计第几次运行、最近一次点击的时间
  // 小组件里定位 + 拉数据 + 查地名一共最多等几秒，超时就先用缓存画出来（标“离线”），不让系统因为运行太久把这次刷新作废
  // 在 App 里手动刷新时宽松一些
  fetchBudget: { widget: 10, app: 25 },
  // 背景插画（太阳、云、雨、月亮、风）：cover 是盖在插画上的渐变有多不透明，越小插画越明显
  // 深色模式下插画本身更显眼，所以深色模式的 cover 比浅色高一些
  art: { cover: { light: 0.6, dark: 0.74 } },
  debug: false,
  version: "12-20a", // App 菜单标题里显示，用来确认手机上跑的是哪一版
  // 字体：填手机上已安装字体的 PostScript 名称，留空用系统字体（霞鹜 975 圆体，github.com/lxgw/975Yuan）
  font: {
    bold: "LXGW975YuanSC-700W", // 大字
    regular: "LXGW975YuanSC-500W", // 小字
  },
}

// ───────────────────────── 语言表 ─────────────────────────
// icon：SF Symbols 图标名（颜色用配色里的 accent）；t：大字候选；s：小字候选。每小时从候选里轮换一句，想换说法直接改。
// 小字里别用全角逗号“，”：圆体的全角标点自带很宽的空白，显示出来像断开了
// 下面 DATA_SUBS 里的小字带具体数字（几分钟、几公里、几点），有数据时优先用它们。

const MOOD = {
  rain: {
    // 正在下，按强度：小 / 中 / 大 / 暴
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
  // 未来几小时都不下：按天气说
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

// 带数据的小字。{w} 是“雨”或“雪”
const DATA_SUBS = {
  stopIn: "{n} 分钟后就停啦",
  noStop: "一时半会停不了",
  startIn: "大约 {n} 分钟后开始",
  laterIn: "大约 {t}后开始",
  nearby: "{d}外已经在下了",
  around: "{when}左右",
  chance: "下{w}概率 {p}%",
}

// ───────────────────────── English ─────────────────────────
// 英文只用标准说法，每种情况一句，不轮换。{w} 是 rain 或 snow

const MOOD_EN = {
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

const DATA_SUBS_EN = {
  stopIn: "Stops in {n} min",
  noStop: "Continuing for 2+ hours",
  startIn: "Starts in {n} min",
  laterIn: "Starts in about {t}",
  nearby: "{w} {d} away",
  around: "Around {when}",
  chance: "{p}% chance of {w}",
}

// 小组件上其他零碎文字
const UI = {
  zh: {
    appName: "下雨吗？", refreshLabel: "刷新天气", now: "现在", in1h: "1 小时", in2h: "2 小时", offline: "离线", alert: "预警", here: "当前位置", demoPlace: "地点",
    staleSub: "数据较旧 · 点一下刷新",
    agoHours: (h) => `${h} 小时前`, agoDays: (d) => `${d} 天前`,
    notifyTitle: (snow) => (snow ? "快下雪啦" : "快下雨啦"),
    notifyBody: (place, m, snow) => `${place}大约 ${m} 分钟后开始下${snow ? "雪" : "雨"}，记得带伞～`,
    noToken: "还没设置天气数据的密钥，请先在 Scriptable 里运行一次脚本",
    locFail: "定位失败：", apiFail: "请求天气数据失败：", slow: (s) => `网络太慢，${s} 秒内没拉到`,
    noPlace: (p) => `没找到叫“${p}”的地点。请在 Scriptable 里运行脚本 → 地点设置，先添加它`,
  },
  en: {
    appName: "Will it rain?", refreshLabel: "Refresh weather", now: "Now", in1h: "1 h", in2h: "2 h", offline: "Offline", alert: "Weather alert", here: "Current location", demoPlace: "Place",
    staleSub: "Outdated · tap to refresh",
    agoHours: (h) => `${h}h ago`, agoDays: (d) => `${d}d ago`,
    notifyTitle: (snow) => (snow ? "Snow soon" : "Rain soon"),
    notifyBody: (place, m, snow) => `${snow ? "Snow" : "Rain"} expected in about ${m} min at ${place}.`,
    noToken: "No weather API key yet. Run the script once in Scriptable to set it.",
    locFail: "Location failed: ", apiFail: "Weather request failed: ", slow: (s) => `network too slow (no reply in ${s} s)`,
    noPlace: (p) => `No saved place named "${p}". Add it in Scriptable → 地点设置.`,
  },
}

// 当前语言："zh" 或 "en"，每次生成小组件时按设置决定
let LANG = "zh"
const LANG_NAMES = { zh: "中文", en: "English", auto: "跟随系统" }

// ───────────────────────── 演示数据表（效果预览、电脑测试页用） ─────────────────────────
// 按彩云的结构造一份假数据。minutely 是 120 个逐分钟 mm/h；不给 minutely 就当没有分钟级数据
const DEMOS = {
  clear: { label: "晴 / 不下雨", sky: "CLEAR_DAY" },
  cloudy: { label: "多云", sky: "PARTLY_CLOUDY_DAY" },
  soon: { label: "快下雨（20 分钟后，越下越大）", sky: "CLOUDY", minutely: (i) => (i < 20 ? 0 : Math.min(0.3 + (i - 20) * 0.06, 6)) },
  raining: { label: "正在下（50 分钟后停）", sky: "LIGHT_RAIN", minutely: (i) => (i < 50 ? 1.5 : 0) },
  heavy: { label: "大雨一直下", sky: "HEAVY_RAIN", minutely: (i) => 14 + 6 * Math.sin(i / 15) },
  later: { label: "1 小时 25 分后开始", sky: "CLOUDY", minutely: (i) => (i < 85 ? 0 : 1) },
  likely: { label: "几小时后可能下（无分钟级）", sky: "CLOUDY", hourly: { 3: [60, 0.4] } },
  maybe: { label: "概率不高（无分钟级）", sky: "CLOUDY", hourly: { 4: [30, 0] } },
  nearby: { label: "附近 3 公里在下（彩云）", sky: "CLOUDY", nearKm: 3.2 },
  snow: { label: "下雪（30 分钟后停）", sky: "LIGHT_SNOW", minutely: (i) => (i < 30 ? 0.8 : 0), snow: true },
  haze: { label: "雾霾", sky: "MODERATE_HAZE", aqi: 165 },
  wind: { label: "大风", sky: "WIND" },
  alert: { label: "有预警", sky: "CLOUDY", alert: "气象台发布大风蓝色预警[IV级/一般]", alertDesc: "预计未来 24 小时内本市大部地区将出现 6 级阵风 7～8 级偏北大风，请注意防范。" },
  offline: { label: "离线（用旧数据）", sky: "CLOUDY", offline: true },
}

const T = () => UI[LANG]

function resolveLang() {
  const pref = loadSettings().lang
  if (pref === "en" || pref === "zh") return pref
  if (pref === "auto") {
    try { return String(Device.language() || "").toLowerCase().startsWith("zh") ? "zh" : "en" } catch (e) {}
  }
  return "zh"
}

// 判断用的阈值
const RULES = {
  hours: 6, // 只看未来几个小时
  soonKm: 5, // 雨区在这么近就算“一会会下”
  unlikelyKm: 20, // 雨区在这么近就算“可能不会下”
  likelyProb: 50, // 概率到多少算“可能会下”
  unlikelyProb: 20, // 概率到多少算“可能不会下”
}

// ───────────────────────── 配色 ─────────────────────────
// bg：左上 → 右下三色渐变；title / sub / faint：大字、小字、底部浅字；accent：图标的点缀色。每项 [浅色模式, 深色模式]
// art：背景插画的颜色（插画是一张图，深浅色模式共用一个颜色）

const THEMES = {
  rain: {
    bg: [["#A9CBF5", "#1D3350"], ["#CFE2FA", "#172538"], ["#EDF4FD", "#101722"]],
    title: ["#245FB8", "#8CBBFF"], sub: ["#56739A", "#8FA6C4"], faint: ["#7F97B8", "#5D6F86"],
    accent: ["#2F7BEA", "#7DB2FF"], art: "#4A90F0",
  },
  snow: {
    bg: [["#D3E6FA", "#24303F"], ["#EAF3FD", "#1A222D"], ["#FFFFFF", "#12161C"]],
    title: ["#3C78B8", "#B8D8FF"], sub: ["#6585A8", "#90A5BD"], faint: ["#93A9C2", "#5D6B7C"],
    accent: ["#4A9BE0", "#B8D8FF"], art: "#4A9BE0",
  },
  sunny: {
    bg: [["#FFD27A", "#4A3418"], ["#FFE6B3", "#2E2214"], ["#FFF8EC", "#1C1610"]],
    title: ["#8A4B00", "#FFD08A"], sub: ["#A0703A", "#C9A576"], faint: ["#BE9A6C", "#7D6648"],
    accent: ["#F29A1F", "#FFB547"], art: "#F29A1F",
  },
  cloudy: {
    bg: [["#C6D3E5", "#2B323D"], ["#E0E7F1", "#20252D"], ["#F5F8FB", "#16191E"]],
    title: ["#354152", "#E6EAF0"], sub: ["#677385", "#9AA3AF"], faint: ["#97A1AE", "#5F6670"],
    accent: ["#7B8BA3", "#A8B4C6"], art: "#7B8BA3",
  },
  night: {
    bg: [["#3B4A7A", "#2F3B66"], ["#26305A", "#1E2648"], ["#151A36", "#10142B"]],
    title: ["#EEF1FF", "#EEF1FF"], sub: ["#B0B9E0", "#B0B9E0"], faint: ["#7681AA", "#7681AA"],
    accent: ["#F6D77A", "#F6D77A"], art: "#F6D77A",
  },
  haze: {
    bg: [["#E2D3B8", "#3A3328"], ["#EEE5D3", "#2A251E"], ["#F8F4EC", "#1A1815"]],
    title: ["#5E5243", "#E8DDCB"], sub: ["#8C7F6D", "#B3A691"], faint: ["#B0A28C", "#6F6556"],
    accent: ["#B08B55", "#D2B48A"], art: "#B08B55",
  },
}

// ───────────────────────── 常量 ─────────────────────────

const KEYCHAIN_KEY = "caiyun_rain_token"
const QW_HOST_KEY = "qweather_rain_host"
const QW_KEY_KEY = "qweather_rain_key"
const PROVIDER_NAMES = { caiyun: "彩云天气", qweather: "和风天气" }
const CACHE_FILE = "caiyun-rain-cache.json"
const SETTINGS_FILE = "caiyun-rain-settings.json"
const API = "https://api.caiyunapp.com/v2.6"

// 降水强度分级（mm/h，unit=metric:v2），见彩云文档 tables/precip
const MIN_T = { light: 0.08, moderate: 3.44, heavy: 11.33, storm: 51.3 } // 分钟级、实况
const HOUR_T = { light: 0.0606, moderate: 0.8989, heavy: 2.87, storm: 12.8638 } // 逐小时

const ICONS = {
  CLEAR_DAY: ["sun.max.fill", "#FFB13D"],
  CLEAR_NIGHT: ["moon.stars.fill", "#C9D2F0"],
  PARTLY_CLOUDY_DAY: ["cloud.sun.fill", "#F5B85A"],
  PARTLY_CLOUDY_NIGHT: ["cloud.moon.fill", "#C9D2F0"],
  CLOUDY: ["cloud.fill", "#9AA4B2"],
  LIGHT_HAZE: ["sun.haze.fill", "#C9A56B"],
  MODERATE_HAZE: ["sun.haze.fill", "#C9A56B"],
  HEAVY_HAZE: ["sun.haze.fill", "#B08B55"],
  LIGHT_RAIN: ["cloud.drizzle.fill", "#3D8BFF"],
  MODERATE_RAIN: ["cloud.rain.fill", "#3D8BFF"],
  HEAVY_RAIN: ["cloud.heavyrain.fill", "#3D8BFF"],
  STORM_RAIN: ["cloud.bolt.rain.fill", "#3D8BFF"],
  FOG: ["cloud.fog.fill", "#A0A7B0"],
  LIGHT_SNOW: ["cloud.snow.fill", "#8FD3FF"],
  MODERATE_SNOW: ["cloud.snow.fill", "#8FD3FF"],
  HEAVY_SNOW: ["snowflake", "#8FD3FF"],
  STORM_SNOW: ["snowflake", "#8FD3FF"],
  DUST: ["sun.dust.fill", "#C9A56B"],
  SAND: ["sun.dust.fill", "#C9A56B"],
  WIND: ["wind", "#7FB3D5"],
}
const icon = (code) => ICONS[code] || ["cloud.fill", "#9AA4B2"]

// ───────────────────────── 入口 ─────────────────────────

const family = config.widgetFamily || "medium"
// 点小组件时打开的链接会带上 action=refresh、地点和尺寸（见 tapURL）
const QUERY = args.queryParameters || {}
// 点击刷新时，用链接里带的地点代替小组件参数
let PLACE_OVERRIDE = null
// 效果预览：设成 DEMOS 里的一个 key，就用演示数据画，不请求接口（电脑上的测试页也用它）
let DEMO = null
let DEMO_NIGHT = null
let DEMO_PLACE = "" // true/false 强制夜里/白天，null 按当前时间

// 运行记录：每次在小组件里运行记一条，脚本菜单“运行记录”里看，排查点击没刷新这类问题用
const RUN = { t: Date.now(), how: "", fam: config.widgetFamily || "", param: args.widgetParameter || "", data: "", err: "" }
let H12 = null // 手机是不是 12 小时制，第一次用到时才查
let ACTION_RUN = false // 点击触发的那次运行：只用缓存，不拉数据（参数可能不全）
const RUNLOG_FILE = "caiyun-rain-runlog.json"
const TAP_FILE = "caiyun-rain-tap.json"
function docPath(name) { const fm = FileManager.local(); return fm.joinPath(fm.documentsDirectory(), name) }
function readJSONFile(name, fallback) {
  try { const fm = FileManager.local(), p = docPath(name); return fm.fileExists(p) ? JSON.parse(fm.readString(p)) : fallback } catch (e) { return fallback }
}
// 记录同时写本机和 iCloud（Scriptable 文件夹），万一小组件和 App 读写的不是同一个地方也能看到
// 小组件里只写本机：在小组件里碰 iCloud 可能让运行直接崩掉
function logManagers() {
  const out = [["本机", FileManager.local()]]
  if (config.runsInApp && !ACTION_RUN) { try { out.push(["iCloud", FileManager.iCloud()]) } catch (e) {} }
  return out
}
function writeRunLog(stage) {
  const entry = { ...RUN, ms: Date.now() - RUN.t, stage: stage || "完成" }
  for (const [where, fm] of logManagers()) {
    try {
      const p = fm.joinPath(fm.documentsDirectory(), RUNLOG_FILE)
      let list = []
      try { if (fm.fileExists(p)) list = JSON.parse(fm.readString(p)) || [] } catch (e) {}
      list = list.filter((x) => x.t !== RUN.t) // 开始时记的那条，结束时换成完整的
      list.push({ ...entry, where })
      fm.writeString(p, JSON.stringify(list.slice(-40)))
    } catch (e) {}
  }
}
function readRunLogs() {
  const seen = new Map()
  for (const [where, fm] of logManagers()) {
    try {
      const p = fm.joinPath(fm.documentsDirectory(), RUNLOG_FILE)
      if (!fm.fileExists(p)) continue
      for (const x of JSON.parse(fm.readString(p)) || []) {
        const k = x.t + "|" + x.how
        const prev = seen.get(k)
        if (!prev) seen.set(k, { ...x, seenIn: [where] })
        else { prev.seenIn.push(where); if (prev.stage !== "完成" && x.stage === "完成") Object.assign(prev, x, { seenIn: prev.seenIn }) }
      }
    } catch (e) {}
  }
  return [...seen.values()].sort((a, b) => a.t - b.t)
}
function writeTapRequest() {
  try { FileManager.local().writeString(docPath(TAP_FILE), JSON.stringify({ t: Date.now() })) } catch (e) {}
}
function consumeTapRequest() {
  try {
    const fm = FileManager.local(), p = docPath(TAP_FILE)
    if (fm.fileExists(p)) fm.writeString(p, JSON.stringify({ t: 0 }))
  } catch (e) {}
}
// 10 分钟内点过、而且点完之后还没拉过新数据：算作请求刷新
function tapRequested(cache) {
  const r = readJSONFile(TAP_FILE, null)
  if (!r || !r.t || Date.now() - r.t > 10 * 60e3) return false
  return !cache || !cache.fetchedAt || cache.fetchedAt < r.t
}

// 主流程在文件最后：等所有函数和常量都定义好再跑（顶层 await 会让写在后面的 const 还没初始化）


async function runInApp() {
  if (!hasCredentials(loadSettings().provider)) {
    await providerMenu()
  }
  while (true) {
    const st = loadSettings()
    const alerts = currentAlerts()
    const artNames = { soft: "淡", medium: "适中", bold: "明显" }
    const menu = new Alert()
    menu.title = `下雨吗？（${CONFIG.version}）`
    menu.message = `数据源：${PROVIDER_NAMES[st.provider]}　默认地点：${st.defaultPlace || "当前位置"}　语言：${LANG_NAMES[st.lang] || "中文"}`
    menu.addAction("预览小号")
    menu.addAction("预览中号")
    menu.addAction("预览大号")
    menu.addAction("地点设置")
    menu.addAction("语言 / Language")
    menu.addAction("立即刷新数据")
    menu.addAction("数据源 / 密钥")
    menu.addAction("效果预览（演示数据）")
    menu.addAction("运行记录")
    menu.addAction(`快下雨提醒：${st.notify ? "开" : "关"}`)
    menu.addAction(`背景插画：${st.art ? (artNames[st.artLevel] || "适中") : "关"}`)
    if (alerts.length) menu.addAction(`查看预警详情（${alerts.length} 条）`)
    menu.addCancelAction("完成")
    const i = await menu.presentSheet()
    if (i === -1) return
    if (i === 3) { await placeMenu(); continue }
    if (i === 4) { await langMenu(); continue }
    if (i === 5) { await refreshNow(); continue }
    if (i === 6) { await providerMenu(); continue }
    if (i === 7) { await demoMenu(); continue }
    if (i === 8) { await showRunLog(); continue }
    if (i === 9) { await notifyMenu(); continue }
    if (i === 10) { await artMenu(); continue }
    if (i === 11) { await showAlerts(alerts); continue }
    const fam = ["small", "medium", "large"][i]
    const w = await buildWidget(fam)
    if (fam === "small") await w.presentSmall()
    else if (fam === "medium") await w.presentMedium()
    else await w.presentLarge()
    return
  }
}

// 点小组件：跳过菜单和最短间隔，马上请求一次，预览同样尺寸。
// 新数据存进缓存，桌面上的小组件下次被 iOS 刷新时就会用上
async function tapRefresh() {
  PLACE_OVERRIDE = QUERY.place || ""
  const fam = ["small", "medium", "large"].includes(QUERY.size) ? QUERY.size : "medium"
  const w = await buildWidget(fam, true)
  if (fam === "small") await w.presentSmall()
  else if (fam === "large") await w.presentLarge()
  else await w.presentMedium()
}

// iOS 17 以上、并且这版 Scriptable 支持 stack.setAction 时，点小组件可以不打开 App 直接刷新
function canTapAction() {
  try {
    if (parseFloat(Device.systemVersion()) < 17) return false
    return typeof new ListWidget().addStack().setAction === "function"
  } catch (e) {
    return false
  }
}

// 小组件中间的可点区域：点了在小组件里运行脚本（args.widgetAction.id = "refresh"）并重画。
// 不支持时就是普通的居中容器
// 撑满整行、内容居中的竖排容器。
// 不能再套 centerRow：SwiftUI 的弹性空白每个至少 8pt，层层“空白+内容+空白”会把宽的内容（曲线）挤出边界，整块错位
function centerColumn(w) {
  const col = w.addStack()
  col.layoutVertically()
  col.centerAlignContent()
  col.addStack().addSpacer() // 一条零高度的弹性行，让这一列一定撑满整行宽度
  return col
}
// 小组件实际宽度（pt），按屏幕宽度查；大号和中号一样宽。没列出的机型取比它窄的那档，宁可小一点也别挤出去
function widgetWidth(fam) {
  let sw = 393
  try { const z = Device.screenSize(); sw = Math.min(z.width, z.height) } catch (e) {}
  const table = [
    [428, 170, 364], [414, 169, 360], [402, 164, 350], [390, 158, 338], [375, 155, 329], [0, 141, 292],
  ]
  const row = table.find((t) => sw >= t[0])
  return fam === "small" ? row[1] : row[2]
}
// 左右内边距和布局函数里的 setPadding 保持一致
function innerWidth(fam) {
  return widgetWidth(fam) - 2 * (fam === "small" ? 12 : 18)
}

function tapArea(w) {
  const area = centerColumn(w)
  if (canTapAction() && config.runsInWidget) {
    try { area.setAction(T().refreshLabel, { id: "refresh" }) } catch (e) {}
  }
  return area
}

// 小组件被点时打开的链接：重新运行本脚本并刷新
function tapURL(fam) {
  const size = fam.startsWith("accessory") ? "medium" : fam
  const place = (args.widgetParameter || "").trim()
  return `scriptable:///run/${encodeURIComponent(Script.name())}?action=refresh&size=${size}&place=${encodeURIComponent(place)}`
}

// 跳过最短间隔，马上请求一次（会用掉一次调用量），刷新后预览中号
async function refreshNow() {
  const w = await buildWidget("medium", true)
  await w.presentMedium()
}

// 效果预览：选一种天气和尺寸，用演示数据画出来，不花调用量
// 效果预览显示的地名：默认地点自己的名字；用定位的话取上次真实拿到的地名；都没有就显示“地点”
async function realPlaceName() {
  try {
    const loc = await resolveLocation()
    if (loc.name) return loc.name
    const c = readCache(`${loadSettings().provider}|${loc.key}|${LANG}`)
    return c ? await cachedName(loc, c.name) : "" // 和小组件一样换算：英文模式下缓存里还是中文名就换成英文
  } catch (e) {
    return ""
  }
}

async function notifyMenu() {
  const st = loadSettings()
  const q = CONFIG.notify
  const a = new Alert()
  a.title = "快下雨提醒"
  a.message = `分钟级预报显示 ${q.leadMinutes} 分钟内要下雨时，推一条通知。同一场雨只提醒一次（${q.cooldownHours} 小时内不重复），${q.quietFrom}:00～${q.quietTo}:00 不打扰。\n\n小组件刷新时才会检查，iOS 刷新得晚，提醒也会晚。`
  a.addAction(st.notify ? "关掉提醒" : "打开提醒")
  a.addAction("发一条测试通知")
  a.addCancelAction("返回")
  const i = await a.presentAlert()
  if (i === 0) { st.notify = !st.notify; saveSettings(st) }
  if (i === 1 || (i === 0 && st.notify)) {
    // 第一次发通知时 iOS 会问要不要允许 Scriptable 发通知，选允许
    try { await sendRainNotice(st.defaultPlace || T().here, 20, false) } catch (e) { await notice("通知没发出去", e.message) }
  }
}

async function showRunLog() {
  const list = readRunLogs().slice(-15).reverse()
  const pad = (n) => String(n).padStart(2, "0")
  const fmt = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` }
  const a = new Alert()
  a.title = "运行记录（最近 15 次）"
  a.message = list.length
    ? list.map((x) => `${fmt(x.t)}  ${x.how}  ${x.fam || ""}${x.param ? "  参数：" + x.param : ""}\n${x.stage === "完成" ? "" : x.stage + "\n"}${x.data || "（没读数据）"}${x.err ? "\n出错：" + x.err : ""}\n${x.flags ? x.flags + " · " : ""}${x.settings || ""} · 记在 ${(x.seenIn || []).join("+")} · ${x.ms} ms`).join("\n\n")
    : "还没有记录。在主屏幕上等小组件刷新或点一下，再回来看。"
  a.addAction("好")
  a.addDestructiveAction("清空记录")
  if ((await a.presentAlert()) === 1) for (const [, fm] of logManagers()) { try { fm.writeString(fm.joinPath(fm.documentsDirectory(), RUNLOG_FILE), "[]") } catch (e) {} }
}

async function demoMenu() {
  const keys = Object.keys(DEMOS)
  LANG = resolveLang() // 先定语言：地名和缓存都按语言分
  DEMO_PLACE = await realPlaceName()
  while (true) {
    const a = new Alert()
    a.title = "效果预览"
    a.message = "用演示数据看各种天气下的样子，不请求接口。"
    keys.forEach((k) => a.addAction(DEMOS[k].label))
    a.addCancelAction("返回")
    const i = await a.presentSheet()
    if (i === -1) { DEMO_PLACE = ""; return }
    const b = new Alert()
    b.title = DEMOS[keys[i]].label
    ;["小号", "中号", "大号", "小号 · 夜里", "小号 · 白天"].forEach((t) => b.addAction(t))
    b.addCancelAction("返回")
    const j = await b.presentSheet()
    if (j < 0 || j > 4) continue
    DEMO = keys[i]
    DEMO_NIGHT = j === 3 ? true : j === 4 ? false : null
    const fam = ["small", "medium", "large", "small", "small"][j]
    const w = await buildWidget(fam)
    if (fam === "small") await w.presentSmall()
    else if (fam === "medium") await w.presentMedium()
    else await w.presentLarge()
    DEMO = null
    DEMO_NIGHT = null
  }
}

async function langMenu() {
  const st = loadSettings()
  const keys = ["zh", "en", "auto"]
  const a = new Alert()
  a.title = "小组件语言 / Widget language"
  a.message = "英文只用标准说法，不轮换。App 里的菜单保持中文。"
  keys.forEach((k) => a.addAction(LANG_NAMES[k] + (st.lang === k ? "  ✓" : "")))
  a.addCancelAction("返回")
  const i = await a.presentSheet()
  if (i === -1) return
  st.lang = keys[i]
  saveSettings(st)
}

async function artMenu() {
  const st = loadSettings()
  const opts = [
    { key: "off", label: "关", on: !st.art },
    { key: "soft", label: "淡", on: st.art && st.artLevel === "soft" },
    { key: "medium", label: "适中（默认）", on: st.art && st.artLevel === "medium" },
    { key: "bold", label: "明显", on: st.art && st.artLevel === "bold" },
  ]
  const a = new Alert()
  a.title = "背景插画深浅"
  a.message = "深色模式会自动比浅色更柔和一些，避免插画抢字。"
  opts.forEach((o) => a.addAction(o.label + (o.on ? "  ✓" : "")))
  a.addCancelAction("返回")
  const i = await a.presentSheet()
  if (i === -1) return
  if (i === 0) { st.art = false }
  else { st.art = true; st.artLevel = opts[i].key }
  saveSettings(st)
}

function currentAlerts() {
  try {
    const st = loadSettings()
    const key = `${st.provider}|${st.defaultPlace || "gps"}|${resolveLang()}`
    const c = readCache(key) || latestCache()
    const list = c && c.data && c.data.result && c.data.result.alert && c.data.result.alert.content
    return Array.isArray(list) ? list.filter((x) => x && (x.title || x.description)) : []
  } catch (e) {
    return []
  }
}

async function showAlerts(list) {
  const a = new Alert()
  a.title = `当前天气预警（${list.length} 条）`
  a.message = list.map((x, idx) => {
    const head = (list.length > 1 ? `${idx + 1}. ` : "") + (x.title || "天气预警")
    return x.description ? `${head}\n${x.description}` : head
  }).join("\n\n")
  a.addAction("好")
  await a.presentAlert()
}

async function providerMenu() {
  while (true) {
    const st = loadSettings()
    const a = new Alert()
    a.title = "数据源 / 密钥"
    a.message = "彩云：有附近雨区距离，按次付费。\n和风：国内有分钟级降水，每月前 5 万次免费。"
    a.addAction("彩云天气" + (st.provider === "caiyun" ? "  ✓" : ""))
    a.addAction("和风天气" + (st.provider === "qweather" ? "  ✓" : ""))
    a.addAction("修改彩云 Token")
    a.addAction("修改和风 API Host 和 Key")
    a.addCancelAction("返回")
    const i = await a.presentSheet()
    if (i === -1) return
    if (i <= 1) {
      const pv = i === 0 ? "caiyun" : "qweather"
      if (!hasCredentials(pv) && !(await askCredentials(pv))) continue
      st.provider = pv
      saveSettings(st)
    }
    if (i === 2) await askToken()
    if (i === 3) await askQWeather()
  }
}

function hasCredentials(provider) {
  if (provider === "qweather") { const q = getQWeather(); return !!(q.host && q.key) }
  return !!getToken()
}
function askCredentials(provider) {
  return provider === "qweather" ? askQWeather() : askToken()
}

function getQWeather() {
  const kc = (k) => (Keychain.contains(k) ? Keychain.get(k) : "")
  return { host: CONFIG.qweatherHost || kc(QW_HOST_KEY), key: CONFIG.qweatherKey || kc(QW_KEY_KEY) }
}

async function askQWeather() {
  let { host, key } = getQWeather()
  while (true) {
    const a = new Alert()
    a.title = "和风天气 API Host 和 Key"
    a.message = "在和风控制台（console.qweather.com）：\n· API Host 在“设置”里，是一个域名\n· API Key 在“项目”里创建凭据，认证方式选 API KEY\n保存前会请求一次接口检查是否可用，保存在本机钥匙串里。"
    a.addTextField("API Host，例如 abc123.re.qweatherapi.com", host)
    a.addTextField("API Key", key)
    a.addAction("检测并保存")
    a.addCancelAction("取消")
    if ((await a.present()) === -1) return false
    host = a.textFieldValue(0).trim().replace(/^https?:\/\//, "").replace(/[\/?#].*$/, "")
    key = a.textFieldValue(1).trim()
    if (!host || !key) {
      if ((await retryOrSave("没填完整", "API Host 和 API Key 都要填。", false)) === "retry") continue
      return false
    }
    const problem = await checkQWeather(host, key)
    if (problem) {
      const r = await retryOrSave("和风天气检测没通过", problem, true)
      if (r === "retry") continue
      if (r !== "save") return false
    }
    Keychain.set(QW_HOST_KEY, host)
    Keychain.set(QW_KEY_KEY, key)
    if (!problem) await notice("和风天气可以用了", "API Host 和 Key 检测通过，已保存。")
    return true
  }
}

// 检查和风的 Host 和 Key。没问题返回 null，否则返回给人看的原因
async function checkQWeather(host, key) {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host)) {
    return `“${host}”不像 API Host。API Host 是一个域名（比如 abc123.re.qweatherapi.com），在控制台“设置”里；凭据 ID 不是 API Host。`
  }
  if (/^eyJ/.test(key)) return "填的像是 JWT，不是 API Key。请在“项目”里新建一个认证方式为 API KEY 的凭据。"
  const req = new Request(`https://${host}/weather/v1/current/39.92/116.41`)
  req.headers = { "X-QW-Api-Key": key }
  req.timeoutInterval = 15
  let json
  try {
    json = await req.loadJSON()
  } catch (e) {
    return `连不上 ${host}。检查 API Host 有没有填错，或者网络是否正常。\n（${e.message}）`
  }
  const status = (req.response && req.response.statusCode) || 0
  const err = json && json.error
  if (status < 400 && !err && json && (json.temperature || json.condition)) return null
  const detail = err ? [err.title, err.detail].filter(Boolean).join("：") : `HTTP ${status}`
  const st = (err && err.status) || status
  if (st === 401) return `API Key 不对，请检查是否完整复制。\n（${detail}）`
  if (st === 403 && /host/i.test(detail)) return `这个 API Host 和 Key 不属于同一个账号，检查控制台“设置”里的 API Host。\n（${detail}）`
  if (st === 403) return `账号或凭据被拒绝，可能是欠费、凭据被停用或有安全限制。\n（${detail}）`
  if (st === 429) return `请求太多或超出本月额度。\n（${detail}）`
  return `接口返回异常。\n（${detail}）`
}

async function askToken() {
  let t = getToken() || ""
  while (true) {
    const a = new Alert()
    a.title = "彩云天气 Token"
    a.message = "在彩云开放平台（platform.caiyunapp.com）申请。保存前会请求一次接口检查是否可用（用掉 1 次调用量），保存在本机钥匙串里。"
    a.addTextField("token", t)
    a.addAction("检测并保存")
    a.addCancelAction("取消")
    if ((await a.present()) === -1) return false
    t = a.textFieldValue(0).trim()
    if (!t) return false
    const problem = await checkCaiyun(t)
    if (problem) {
      const r = await retryOrSave("彩云 Token 检测没通过", problem, true)
      if (r === "retry") continue
      if (r !== "save") return false
    }
    Keychain.set(KEYCHAIN_KEY, t)
    if (!problem) await notice("彩云天气可以用了", "Token 检测通过，已保存。")
    return true
  }
}

async function checkCaiyun(t) {
  if (!/^[A-Za-z0-9_-]+$/.test(t)) return "Token 里有空格或特殊字符，检查是否多复制了内容。"
  const req = new Request(`${API}/${t}/116.41,39.92/realtime`)
  req.timeoutInterval = 15
  let json
  try {
    json = await req.loadJSON()
  } catch (e) {
    return `连不上彩云服务器，检查网络是否正常。\n（${e.message}）`
  }
  if (json && json.status === "ok") return null
  const msg = (json && (json.error || json.status)) || "接口返回异常"
  if (/token|invalid|unauth/i.test(msg)) return `Token 无效，请检查是否完整复制。\n（${msg}）`
  if (/quota|limit|exceed|余额|额度/i.test(msg)) return `调用量用完了或请求太频繁。\n（${msg}）`
  return `接口返回异常。\n（${msg}）`
}

// 检测失败时问一下：重新填 / 仍然保存（比如现在没网） / 取消。canSave=false 时没有“仍然保存”
async function retryOrSave(title, message, canSave) {
  const a = new Alert()
  a.title = title
  a.message = message
  a.addAction("重新填写")
  if (canSave) a.addAction("仍然保存")
  a.addCancelAction("取消")
  const i = await a.presentAlert()
  return i === 0 ? "retry" : i === 1 && canSave ? "save" : "cancel"
}

async function notice(title, message) {
  const a = new Alert()
  a.title = title
  a.message = message
  a.addAction("好")
  await a.presentAlert()
}

function getToken() {
  if (CONFIG.token) return CONFIG.token
  return Keychain.contains(KEYCHAIN_KEY) ? Keychain.get(KEYCHAIN_KEY) : ""
}

// ───────────────────────── 地点设置 ─────────────────────────

function settingsPath() {
  const fm = FileManager.local()
  return fm.joinPath(fm.documentsDirectory(), SETTINGS_FILE)
}
function loadSettings() {
  try {
    const fm = FileManager.local()
    const p = settingsPath()
    if (fm.fileExists(p)) {
      const s = JSON.parse(fm.readString(p))
      return {
        defaultPlace: s.defaultPlace || "", places: Array.isArray(s.places) ? s.places : [],
        lang: s.lang || "zh", provider: s.provider === "qweather" ? "qweather" : "caiyun",
        notify: s.notify !== false, art: s.art !== false,
        artLevel: ["soft", "medium", "bold"].includes(s.artLevel) ? s.artLevel : "medium",
      }
    }
  } catch (e) {}
  return { defaultPlace: "", places: [], lang: "zh", provider: "qweather", notify: true, art: true, artLevel: "medium" }
}
function saveSettings(s) {
  FileManager.local().writeString(settingsPath(), JSON.stringify(s))
}

async function placeMenu() {
  while (true) {
    const st = loadSettings()
    const a = new Alert()
    a.title = "地点设置"
    a.message = "点一个地点设为默认。小组件参数里填地点名，可以让单个小组件看别的地方。"
    const mark = (name) => (st.defaultPlace === name ? "  ✓" : "")
    a.addAction("📍 当前位置" + mark(""))
    st.places.forEach((p) => a.addAction(`🏠 ${p.name}${mark(p.name)}`))
    a.addAction("＋ 搜索地点")
    a.addAction("＋ 把现在的位置存下来")
    if (st.places.length) a.addDestructiveAction("－ 删除地点")
    a.addCancelAction("返回")
    const i = await a.presentSheet()
    if (i === -1) return
    const n = st.places.length
    if (i === 0) { st.defaultPlace = ""; saveSettings(st); continue }
    if (i <= n) { st.defaultPlace = st.places[i - 1].name; saveSettings(st); continue }
    if (i === n + 1) { await searchPlace(); continue }
    if (i === n + 2) { await saveCurrentPlace(); continue }
    if (i === n + 3) { await deletePlace(); continue }
  }
}

// 用 OpenStreetMap 搜地点（只把你输入的地名发过去）
async function searchPlace() {
  const q = new Alert()
  q.title = "搜索地点"
  q.message = "输入城市、区县或地名，中文英文都行，例如 嘉定区、West Lake、Tokyo"
  q.addTextField("地名")
  q.addAction("搜索")
  q.addCancelAction("取消")
  if ((await q.present()) === -1) return
  const text = q.textFieldValue(0).trim()
  if (!text) return

  let results = []
  try {
    const al = resolveLang() === "en" ? "en,zh-CN" : "zh-CN,en"
    const req = new Request(`https://nominatim.openstreetmap.org/search?format=json&limit=8&namedetails=1&accept-language=${al}&q=` + encodeURIComponent(text))
    req.headers = { "User-Agent": "WillItRain-Scriptable/1.0 (https://github.com/Trovoy/will-it-rain)" }
    req.timeoutInterval = 15
    results = await req.loadJSON()
  } catch (e) {
    return notify("搜索失败", "网络不通或服务暂时不可用，可以改用“把现在的位置存下来”。")
  }
  if (!Array.isArray(results) || !results.length) return notify("没找到", `没有找到“${text}”，换个说法试试。`)

  const pick = new Alert()
  pick.title = "选一个"
  results.forEach((r) => pick.addAction(shortAddress(r.display_name)))
  pick.addCancelAction("取消")
  const i = await pick.presentSheet()
  if (i === -1) return
  const r = results[i]
  const [lng, lat] = wgs84ToGcj02(parseFloat(r.lon), parseFloat(r.lat))
  const nd = r.namedetails || {}
  const lang = resolveLang()
  const names = {
    zh: nd["name:zh"] || nd["name:zh-Hans"] || nd["name:zh-CN"] || (lang === "zh" ? r.name : "") || "",
    en: (nd["name:en"] || (lang === "en" ? r.name : "") || "").replace(/ (District|County|Subdistrict)$/, ""),
  }
  const level = /^(city|town|municipality|state|province|region|county)$/.test(r.addresstype || r.type || "") ? "city" : "district"
  await namePlace(r.name || text, lng, lat, names, level)
}

async function saveCurrentPlace() {
  let cur
  try {
    Location.setAccuracyToHundredMeters()
    cur = await withTimeout(Location.current(), 10000)
  } catch (e) {
    return notify("定位失败", "请在“设置 → Scriptable → 位置”里允许定位。")
  }
  const [lng, lat] = wgs84ToGcj02(cur.longitude, cur.latitude)
  const names = {
    zh: await geocodeName(cur.latitude, cur.longitude, "zh"),
    en: await geocodeName(cur.latitude, cur.longitude, "en"),
  }
  const guess = names[resolveLang()] || names.zh || names.en
  await namePlace(guess || "家", lng, lat, guess ? names : null, "district")
}

async function namePlace(suggest, lng, lat, names, level) {
  const st = loadSettings()
  const a = new Alert()
  a.title = "给这个地点起个名字"
  a.message = "名字显示在小组件顶部，也是小组件参数里要填的名字。不改名的话，会跟着小组件语言显示中文或英文地名；改成自己的名字（比如 家）就一直显示这个名字。"
  a.addTextField("例如 家、公司", suggest)
  a.addAction("保存")
  a.addAction("保存并设为默认")
  a.addCancelAction("取消")
  const i = await a.present()
  if (i === -1) return
  const name = a.textFieldValue(0).trim() || suggest
  const custom = name !== suggest
  st.places = st.places.filter((p) => p.name !== name)
  const place = { name, lng: +lng.toFixed(5), lat: +lat.toFixed(5), custom, level: level || "district" }
  if (!custom && names) place.names = names
  st.places.push(place)
  if (i === 1) st.defaultPlace = name
  saveSettings(st)
}

async function deletePlace() {
  const st = loadSettings()
  const a = new Alert()
  a.title = "删除哪个地点？"
  st.places.forEach((p) => a.addDestructiveAction(p.name))
  a.addCancelAction("取消")
  const i = await a.presentSheet()
  if (i === -1) return
  const name = st.places[i].name
  st.places.splice(i, 1)
  if (st.defaultPlace === name) st.defaultPlace = ""
  saveSettings(st)
}

async function notify(title, msg) {
  const a = new Alert()
  a.title = title
  a.message = msg
  a.addAction("好")
  await a.present()
}

// "西湖, 杭州市, 浙江省, 310000, 中国" → "西湖 · 杭州市 · 浙江省"
function shortAddress(s) {
  return String(s || "").split(/,\s*/).filter((x) => x && !/^\d+$/.test(x)).slice(0, 3).join(" · ")
}

// ───────────────────────── 数据 ─────────────────────────

// 用缓存时也让地名跟上地点设置和语言：自己起的名字以设置为准；
// 英文模式下缓存里还是中文名（旧版本存的），就用手机反查一次英文名（本机反查，不耗天气接口）
async function cachedName(loc, name) {
  if (loc.name) return loc.name
  if (LANG === "en" && /[\u3400-\u9fff]/.test(name || "") && loc.lat != null) {
    const en = await geocodeName(loc.lat, loc.lng, "en", loc.level)
    if (en) { rememberPlaceName(loc, en); return en }
  }
  return name
}
// 存下来的地点缺这个语言的名字（旧版本存的），查到一次就记进地点设置，以后不用每次现查，查失败也不会变回另一种语言
function rememberPlaceName(loc, name) {
  try {
    if (!loc.placeKey || !name) return
    const cjk = /[\u3400-\u9fff]/.test(name)
    if ((LANG === "en") === cjk) return // 语言对不上（比如英文模式拿到的是中文名）就不记
    const st = loadSettings()
    const p = st.places.find((x) => x.name === loc.placeKey)
    if (!p || placeLabel(p) !== "") return // 自己起的名字、或者已经有这个语言的名字
    p.names = { ...(p.names || {}), [LANG]: name }
    if (p.custom == null) p.custom = false
    saveSettings(st)
  } catch (e) {}
}

async function loadData(force) {
  const provider = loadSettings().provider
  if (!hasCredentials(provider)) throw new Error(T().noToken)

  const loc = await resolveLocation() // 地点名写错这种错误直接抛出，不用缓存掩盖
  const cacheKey = `${provider}|${loc.key}|${LANG}` // 不同数据源、中英文地名都分开缓存
  const cache = readCache(cacheKey)
  // 没到最短请求间隔：直接用上次的数据，定位和请求都省掉
  // 强制刷新（点小组件、立即刷新）也至少隔 1 分钟，连点只算一次
  const age = cache && cache.fetchedAt ? Date.now() - cache.fetchedAt : Infinity
  RUN.key = cacheKey
  if (ACTION_RUN) {
    // 这个地点没缓存（多半是点击运行没带上参数），就拿最近一份缓存顶一下，反正马上会重画
    const c = cache || latestCache()
    if (c) {
      RUN.data = "点击运行，用缓存，等系统重画时再拉"
      return cache ? { ...cache, name: await cachedName(loc, cache.name) } : c
    }
  }
  if (!force && !ACTION_RUN && tapRequested(cache)) force = "tap"
  // 不强制时留 1 分钟余量：系统早几十秒来重画，也算到点了
  const every = (cache && cache.every) || CONFIG.refresh[provider].normal
  if (age < (force ? 60 : every * 60 - 60) * 1000) {
    if (force === "tap") consumeTapRequest() // 这次点击已处理，免得别的地点小组件误触发
    RUN.data = `用缓存（${Math.round(age / 60000)} 分钟前拉的）` + (force ? "，距上次不到 1 分钟" : "")
    return { ...cache, name: await cachedName(loc, cache.name) }
  }
  // 从这里开始计时：定位、拉数据、查地名共用一个总时限
  const budget = CONFIG.fetchBudget[config.runsInApp && !ACTION_RUN ? "app" : "widget"]
  const deadline = Date.now() + budget * 1000
  const inTime = (p) => withTimeout(p, Math.max(500, deadline - Date.now())).catch((e) => {
    throw e && e.message === "超时" ? new Error(T().slow(budget)) : e
  })
  if (loc.gps) {
    try {
      Object.assign(loc, await inTime(currentPosition()))
    } catch (e) {
      RUN.data = "定位失败：" + e.message
      if (cache) return { ...cache, offline: true }
      throw new Error(T().locFail + e.message)
    }
  }

  try {
    const data = await inTime(provider === "qweather" ? fetchQWeather(loc, cache) : fetchCaiyun(loc))
    // 地名：自己起的名字 > 彩云返回的区县名（稳定，但只有中文）/ 手机反查地名 > 上次的
    // 查地名超时不算失败，用后面的备选名字
    const geo = () => inTime(geocodeName(loc.geoLat != null ? loc.geoLat : loc.lat, loc.geoLng != null ? loc.geoLng : loc.lng, LANG, loc.level)).catch(() => "")
    const name = loc.name ||
      (LANG === "en" ? (await geo()) || adcodeName(data) : adcodeName(data) || (await geo())) ||
      (cache && cache.name) || loc.placeKey || T().here // 存下的地点最差也显示它自己的名字，不显示“当前位置”
    if (!loc.name) rememberPlaceName(loc, name)
    const out = { data, name, fetchedAt: Date.now() }
    out.every = refreshEvery(provider, data.result)
    RUN.every = out.every
    writeCache(cacheKey, out)
    if (force === "tap") consumeTapRequest()
    RUN.data = "拉了新数据" + (force === "tap" ? "（点击请求）" : force ? "（强制）" : "")
    return out
  } catch (e) {
    RUN.data = "拉取失败：" + e.message
    if (cache) return { ...cache, offline: true }
    throw new Error(T().apiFail + e.message)
  }
}

// ───────────────────────── 演示数据 ─────────────────────────
// 演示用：按钟点（或强制的白天/夜里）把 _DAY / _NIGHT 换对
function demoSky(sky, t) {
  const h = t.getHours()
  const night = DEMO_NIGHT != null ? DEMO_NIGHT : h < 7 || h >= 17
  return night ? sky.replace("_DAY", "_NIGHT") : sky.replace("_NIGHT", "_DAY")
}

function demoPayload(key) {
  const c = DEMOS[key] || DEMOS.clear
  const now = new Date()
  const base = new Date(now)
  base.setMinutes(0, 0, 0)
  const iso = (d) => localIso(d) + "+08:00"
  const m = c.minutely ? Array.from({ length: 120 }, (_, i) => Math.max(0, c.minutely(i))) : null
  const wet = (m && m[0] >= MIN_T.light) || /RAIN|SNOW/.test(c.sky)
  const hours = Array.from({ length: 24 }, (_, i) => {
    const dt = iso(new Date(+base + i * 3600e3))
    const h = c.hourly && c.hourly[i]
    const rainHour = m && m.slice(Math.max(0, i * 60 - now.getMinutes()), (i + 1) * 60 - now.getMinutes()).some((x) => x >= MIN_T.light)
    return {
      dt,
      prob: h ? h[0] : rainHour ? 70 : 0,
      value: h ? h[1] : rainHour ? 1 : 0,
      sky: h && h[1] ? "LIGHT_RAIN" : rainHour ? (c.snow ? "LIGHT_SNOW" : "LIGHT_RAIN") : demoSky(c.sky, new Date(+base + i * 3600e3)),
      temp: 9 - i * 0.3,
    }
  })
  const astro = DEMO_NIGHT === true ? { sunrise: { time: "23:59" }, sunset: { time: "00:00" } }
    : DEMO_NIGHT === false ? { sunrise: { time: "00:00" }, sunset: { time: "23:59" } }
    : { sunrise: { time: "06:50" }, sunset: { time: "17:00" } }
  const result = {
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
    snowHint: !!c.snow,
  }
  return {
    data: { status: "ok", server_time: Math.floor(Date.now() / 1000), result },
    name: DEMO_PLACE || T().demoPlace, // 不编地名：手机上用你自己的地点名，测试页用输入框里填的
    fetchedAt: Date.now() - (c.offline ? 95 * 60000 : 3 * 60000),
    offline: !!c.offline,
  }
}

// ───────────────────────── 数据源：彩云 ─────────────────────────

async function fetchCaiyun(loc) {
  const url = `${API}/${getToken()}/${loc.lng.toFixed(4)},${loc.lat.toFixed(4)}/weather` +
    `?alert=true&dailysteps=1&hourlysteps=24&unit=metric:v2&lang=${LANG === "en" ? "en_US" : "zh_CN"}`
  const req = new Request(url)
  req.timeoutInterval = 15
  const data = await req.loadJSON()
  if (data.status !== "ok" || !data.result) throw new Error(data.error || data.status || "接口返回异常")
  return data
}

// ───────────────────────── 数据源：和风 ─────────────────────────
// 把和风的几个接口拼成和彩云一样的结构，后面的判断和界面就不用分两套

async function fetchQWeather(loc, cache) {
  const { host, key } = getQWeather()
  const lat = loc.lat.toFixed(2), lng = loc.lng.toFixed(2)
  const lang = LANG === "en" ? "en" : "zh"

  // optional：失败了不影响整体（分钟级只有国内有，预警可能没权限）
  const get = async (path, optional) => {
    const req = new Request(`https://${host}${path}`)
    req.headers = { "X-QW-Api-Key": key }
    req.timeoutInterval = 15
    let json
    try {
      json = await req.loadJSON()
    } catch (e) {
      if (optional) return null
      throw e
    }
    const status = req.response && req.response.statusCode
    const err = json && json.error
    if ((status && status >= 400) || err || (json && json.code && json.code !== "200")) {
      if (optional) return null
      throw new Error(err ? `${err.status || status} ${err.title || ""} ${err.detail || ""}`.trim() : `HTTP ${status || json.code}`)
    }
    return json
  }

  // 日出日落一天只取一次（跨城位移超过 1° 时重新拉取）
  const today = localIso(new Date()).slice(0, 10)
  const astroCoord = `${loc.lat.toFixed(1)},${loc.lng.toFixed(1)}`
  const old = cache && cache.data
  const sameAstroArea = (() => {
    if (!old || !old.qwAstroCoord) return false
    const parts = String(old.qwAstroCoord).split(",").map(Number)
    return !isNaN(parts[0]) && !isNaN(parts[1]) && Math.abs(parts[0] - loc.lat) < 1 && Math.abs(parts[1] - loc.lng) < 1
  })()
  const keepDaily = Boolean(old && old.qwAstroDate === today && sameAstroArea && old.result && old.result.daily)

  const [cur, hourly, minutely, alerts, daily] = await Promise.all([
    get(`/weather/v1/current/${lat}/${lng}?lang=${lang}`),
    get(`/weather/v1/hourly/${lat}/${lng}?hours=24&lang=${lang}`),
    get(`/v7/minutely/5m?location=${lng},${lat}&lang=${lang}`, true),
    get(`/weatheralert/v1/current/${lat}/${lng}?lang=${lang}`, true),
    keepDaily ? null : get(`/weather/v1/daily/${lat}/${lng}?days=1&lang=${lang}`, true),
  ])
  return {
    status: "ok",
    server_time: Math.floor(Date.now() / 1000),
    qwAstroDate: today,
    qwAstroCoord: astroCoord,
    result: qwToCaiyun(cur, hourly, minutely, alerts, keepDaily ? old.result.daily : qwDaily(daily)),
  }
}

function qwToCaiyun(cur, hourly, minutely, alerts, daily) {
  const num = (v) => { const n = parseFloat(v); return isNaN(n) ? 0 : n }
  const amount = (p) => num(p && p.amount && p.amount.value)

  // 逐小时：时间换成本地时间；概率文档写的是 0～1，保险起见两种都认
  const hrs = (hourly && hourly.hours) || []
  const at = hrs.map((h) => localIso(new Date(h.forecastTime)))
  const prob = (p) => { const v = num(p && p.probability); return Math.round(v <= 1 ? v * 100 : v) }
  const astro = daily && daily.astro && daily.astro[0]
  const toMin = (s) => { const [hh, mm] = String(s).split(":").map(Number); return hh * 60 + (mm || 0) }
  const srMin = astro && astro.sunrise ? toMin(astro.sunrise.time) : 6 * 60
  const ssMin = astro && astro.sunset ? toMin(astro.sunset.time) : 18 * 60
  const nightHour = (iso) => { const m = parseInt(iso.slice(11, 13), 10) * 60 + parseInt(iso.slice(14, 16) || "0", 10); return m < srMin || m >= ssMin }

  // 分钟级：每 5 分钟一个点，单位是 5 分钟累计毫米，×12 换成 mm/h，再摊成 120 个逐分钟值
  let m2h = null, snowSoon = false
  const pts = minutely && Array.isArray(minutely.minutely) ? minutely.minutely.slice(0, 24) : []
  if (pts.length) {
    m2h = []
    pts.forEach((p) => {
      const v = num(p.precip) * 12
      for (let k = 0; k < 5; k++) m2h.push(v)
      if (p.type === "snow" && num(p.precip) > 0) snowSoon = true
    })
  }

  const curCode = cur.condition && cur.condition.code
  return {
    realtime: {
      temperature: num(cur.temperature && cur.temperature.value),
      skycon: qwSkycon(curCode, isNight({ daily: daily || {} })),
      precipitation: { local: { status: "ok", intensity: m2h ? m2h[0] : amount(cur.precipitation) } },
    },
    minutely: m2h ? { precipitation_2h: m2h } : undefined,
    hourly: {
      precipitation: hrs.map((h, i) => ({ datetime: at[i], value: amount(h.precipitation), probability: prob(h.precipitation) })),
      skycon: hrs.map((h, i) => ({ datetime: at[i], value: qwSkycon(h.condition && h.condition.code, nightHour(at[i])) })),
      temperature: hrs.map((h, i) => ({ datetime: at[i], value: num(h.temperature && h.temperature.value) })),
    },
    daily: daily || {},
    alert: {
      content: ((alerts && alerts.alerts) || [])
        .filter((a) => !(a.messageType && a.messageType.code === "cancel"))
        .map((a) => ({ title: a.headline || (a.eventType && a.eventType.name) || "", description: a.description || a.instruction || "" })),
    },
    snowHint: snowSoon,
  }
}

// 和风 daily → 彩云的 daily.astro 结构（本地时间 HH:MM）
function qwDaily(daily) {
  const d0 = daily && daily.days && daily.days[0]
  if (!d0 || !d0.astro || !d0.astro.sunrise || !d0.astro.sunset) return {}
  const hm = (t) => localIso(new Date(t)).slice(11, 16)
  return { astro: [{ sunrise: { time: hm(d0.astro.sunrise) }, sunset: { time: hm(d0.astro.sunset) } }] }
}

// 和风天气代码 → 彩云 skycon（只用来选说法、配色和小图标）
function qwSkycon(code, night) {
  const c = parseInt(code, 10)
  const isNight = night || (c >= 150 && c < 200)
  if (c === 100 || c === 150) return isNight ? "CLEAR_NIGHT" : "CLEAR_DAY"
  if ((c >= 101 && c <= 103) || (c >= 151 && c <= 153)) return isNight ? "PARTLY_CLOUDY_NIGHT" : "PARTLY_CLOUDY_DAY"
  if (c === 104) return "CLOUDY"
  if (c >= 300 && c < 400) {
    if ([306, 315].includes(c)) return "MODERATE_RAIN"
    if ([301, 307, 316, 351].includes(c)) return "HEAVY_RAIN"
    if ([302, 303, 304, 308, 310, 311, 312, 317, 318].includes(c)) return "STORM_RAIN"
    return "LIGHT_RAIN"
  }
  if (c >= 400 && c < 500) {
    if ([401, 408].includes(c)) return "MODERATE_SNOW"
    if ([402, 409].includes(c)) return "HEAVY_SNOW"
    if ([403, 410].includes(c)) return "STORM_SNOW"
    return "LIGHT_SNOW"
  }
  if ([502, 511].includes(c)) return "MODERATE_HAZE"
  if ([512, 513].includes(c)) return "HEAVY_HAZE"
  if (c === 504) return "DUST"
  if ([503, 507, 508].includes(c)) return "SAND"
  if (c >= 500 && c <= 515) return "FOG"
  return "CLOUDY"
}

// Date → 本地时间 "YYYY-MM-DDTHH:MM"，和彩云的时间字符串前 16 位格式一致
function localIso(d) {
  const p = (n) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/**
 * 决定用哪个地点：小组件参数 > App 里的默认地点 > 当前定位
 * 返回 { key, name, lng, lat } 或 { key, gps: true }
 */
async function resolveLocation() {
  const st = loadSettings()
  const param = (PLACE_OVERRIDE != null ? PLACE_OVERRIDE : args.widgetParameter || "").trim()
  const choice = param || st.defaultPlace

  if (choice) {
    // 坐标：经度,纬度[,名称]
    const parts = choice.split(/[,，\s]+/)
    if (parts.length >= 2 && !isNaN(+parts[0]) && !isNaN(+parts[1]) && parts[0] !== "" && parts[1] !== "") {
      const lng = +parts[0], lat = +parts[1]
      return { key: `${lng},${lat}`, lng, lat, name: parts.slice(2).join(" ") }
    }
    const p = st.places.find((x) => x.name === choice)
    if (p) return { key: p.name, placeKey: p.name, lng: p.lng, lat: p.lat, name: placeLabel(p), level: placeLevel(p) }
    if (param) throw new Error(T().noPlace(param))
    // 默认地点被删了：退回当前定位
  }
  return { key: "gps", gps: true }
}

async function currentPosition() {
  Location.setAccuracyToKilometer()
  const cur = await withTimeout(Location.current(), 8000)
  const [lng, lat] = wgs84ToGcj02(cur.longitude, cur.latitude)
  // 手机反查地名要用原始的 WGS-84 坐标，留着备用
  return { lng, lat, geoLat: cur.latitude, geoLng: cur.longitude }
}

// 地点在小组件上显示的名字。
// 自己起的名字（家、公司）原样显示；搜索/定位得来的地名按小组件语言显示中文或英文。
// 旧版本存的地点没有标记：名字以 市/区/县 等结尾的当成地名，其余当成自己起的名字。
// 返回空字符串表示这个语言没有现成的名字，交给 loadData 用手机反查
function placeLabel(p) {
  const auto = p.custom === false || (p.custom == null && /[市区县省镇乡州旗盟]$/.test(p.name))
  if (!auto) return p.name
  const n = p.names && p.names[LANG]
  if (n) return n
  const cjk = /[\u3400-\u9fff]/.test(p.name)
  if (LANG === "en" && cjk) return ""
  if (LANG === "zh" && !cjk) return ""
  return p.name
}
function placeLevel(p) {
  if (p.level) return p.level
  return /[市省州盟]$/.test(p.name) ? "city" : "district"
}

async function geocodeName(lat, lng, lang, level) {
  const l = lang || LANG
  try {
    const r = await withTimeout(Location.reverseGeocode(lat, lng, l === "en" ? "en_US" : "zh_CN"), 5000)
    const p = r && r[0]
    if (p) {
      if (level === "city") return p.locality || p.subAdministrativeArea || p.administrativeArea || p.subLocality || ""
      return p.subLocality || p.locality || p.name || ""
    }
  } catch (e) {}
  return "" // 交给 loadData 用彩云返回的区县名兜底
}

// 彩云返回的 alert.adcodes 最后一项就是区县名，比如“黄浦区”
function adcodeName(data) {
  const a = data.result.alert && data.result.alert.adcodes
  return Array.isArray(a) && a.length ? a[a.length - 1].name : ""
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = Timer.schedule(ms, false, () => reject(new Error("超时")))
    promise.then((v) => { t.invalidate(); resolve(v) }, (e) => { t.invalidate(); reject(e) })
  })
}

// 每个地点一份缓存，断网时显示上次的数据
function cachePath() {
  const fm = FileManager.local()
  return fm.joinPath(fm.documentsDirectory(), CACHE_FILE)
}
function readCache(key) {
  try {
    const fm = FileManager.local()
    const p = cachePath()
    if (!fm.fileExists(p)) return null
    const all = JSON.parse(fm.readString(p))
    return (all && all[key]) || null
  } catch (e) { return null }
}
function latestCache() {
  try {
    const fm = FileManager.local(), p = cachePath()
    if (!fm.fileExists(p)) return null
    const all = JSON.parse(fm.readString(p)) || {}
    return Object.values(all).filter((x) => x && x.fetchedAt && x.data).sort((a, b) => b.fetchedAt - a.fetchedAt)[0] || null
  } catch (e) { return null }
}
function writeCache(key, obj) {
  try {
    const fm = FileManager.local()
    const p = cachePath()
    let all = {}
    try { if (fm.fileExists(p)) all = JSON.parse(fm.readString(p)) || {} } catch (e) {}
    if (all.data) all = {} // 旧版本的单地点缓存，直接丢掉
    all[key] = obj
    const entries = Object.entries(all)
    if (entries.length > 20) {
      entries.sort((a, b) => ((b[1] && b[1].fetchedAt) || 0) - ((a[1] && a[1].fetchedAt) || 0))
      all = Object.fromEntries(entries.slice(0, 20))
    }
    fm.writeString(p, JSON.stringify(all))
  } catch (e) {}
}

// WGS-84 → GCJ-02
function wgs84ToGcj02(lng, lat) {
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) return [lng, lat]
  const PI = Math.PI, a = 6378245.0, ee = 0.00669342162296594323
  const x = lng - 105.0, y = lat - 35.0
  let dLat = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  dLat += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0
  dLat += (20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0 / 3.0
  dLat += (160.0 * Math.sin(y / 12.0 * PI) + 320 * Math.sin(y * PI / 30.0)) * 2.0 / 3.0
  let dLng = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  dLng += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0
  dLng += (20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0 / 3.0
  dLng += (150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0 / 3.0
  const radLat = lat / 180.0 * PI
  let magic = Math.sin(radLat)
  magic = 1 - ee * magic * magic
  const sqrtMagic = Math.sqrt(magic)
  dLat = (dLat * 180.0) / ((a * (1 - ee)) / (magic * sqrtMagic) * PI)
  dLng = (dLng * 180.0) / (a / sqrtMagic * Math.cos(radLat) * PI)
  return [lng + dLng, lat + dLat]
}

// ───────────────────────── 判断：下雨吗？ ─────────────────────────

function levelOf(v, T) {
  if (!(v >= T.light)) return 0
  if (v < T.moderate) return 1
  if (v < T.heavy) return 2
  if (v < T.storm) return 3
  return 4
}

// 把 {w} {n} 之类的占位符填上
function fill(tpl, vars) {
  const s = tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : ""))
  return s.charAt(0).toUpperCase() + s.slice(1) // 英文句首大写，中文不受影响
}

// 每小时换一句；salt 让大字和小字不总是同一个序号
function pick(arr, salt) {
  if (!arr || !arr.length) return ""
  const hour = Math.floor(Date.now() / 3600000)
  return arr[(hour + salt) % arr.length]
}

/**
 * 只看未来 RULES.hours 小时，返回 { state, rainy, snow, icon, title, sub }
 * state 从高到低：raining > soon > likely > unlikely > sky
 */
function verdict(r) {
  const snow = isSnow(r)
  const en = LANG === "en"
  const moods = en ? MOOD_EN : MOOD
  const w = en ? (snow ? "snow" : "rain") : (snow ? "雪" : "雨")
  const book = snow ? moods.snow : moods.rain
  const ds = (key, o) => fill((en ? DATA_SUBS_EN : DATA_SUBS)[key], { w, ...o })
  const out = (state, rainy, mood, dataSub) => ({
    state, rainy, snow,
    icon: nightIcon(mood.icon, r),
    title: fill(pick(mood.t, 0), { w }),
    sub: dataSub || fill(pick((mood.lateS && isLateNight()) ? mood.lateS : mood.s, 1), { w }),
  })

  const minutely = r.minutely && Array.isArray(r.minutely.precipitation_2h) && r.minutely.precipitation_2h.length
    ? r.minutely.precipitation_2h : null
  const nowI = r.realtime && r.realtime.precipitation && r.realtime.precipitation.local
    ? r.realtime.precipitation.local.intensity || 0 : 0
  const near = r.realtime && r.realtime.precipitation && r.realtime.precipitation.nearest
  const nearKm = near && near.status === "ok" && near.intensity >= MIN_T.light ? near.distance : Infinity
  const hp = ((r.hourly && r.hourly.precipitation) || []).slice(0, RULES.hours)
  const wetHour = (h) => h && h.value >= HOUR_T.light
  const prob = (h) => (h && h.probability) || 0

  // 1. 正在下
  const nowLevel = levelOf(minutely ? minutely[0] : nowI, MIN_T)
  if (nowLevel > 0) {
    let sub = ""
    if (minutely) {
      const stop = minutely.findIndex((x) => x < MIN_T.light)
      sub = stop < 0 ? ds("noStop") : ds("stopIn", { n: stop })
    }
    return out("raining", true, book.raining[nowLevel - 1], sub)
  }

  // 2. 一会会下：分钟级一小时内开始 / 雨区很近 / 这一两个小时大概率
  if (minutely) {
    const start = minutely.findIndex((x) => x >= MIN_T.light)
    if (start >= 0 && start <= 60) return { ...out("soon", true, book.soon, ds("startIn", { n: Math.max(start, 1) })), start }
    // 一到两小时后才开始：算“可能会下”，说清楚大概多久
    if (start > 60) return out("likely", true, book.likely, ds("laterIn", { t: fmtDuration(start) }))
  }
  if (nearKm < RULES.soonKm) return out("soon", true, book.soon, ds("nearby", { d: fmtKm(nearKm) }))
  if (!minutely && hp.slice(0, 2).some((h) => wetHour(h) && prob(h) >= RULES.likelyProb)) {
    return out("soon", true, book.soon, "")
  }

  // 3. 可能会下：未来几小时有一小时大概率下（有分钟级数据时前两小时已确认不下）
  const win = hp.slice(minutely ? 2 : 0)
  const likely = win.find((h) => wetHour(h) || prob(h) >= RULES.likelyProb)
  if (likely) return out("likely", true, book.likely, ds("around", { when: whenShort(likely.datetime) }))

  // 4. 可能不会下：概率不高，或者雨区在不远处
  const maxP = Math.max(0, ...win.map(prob))
  if (maxP >= RULES.unlikelyProb) return out("unlikely", false, book.unlikely, ds("chance", { p: Math.round(maxP) }))
  if (nearKm < RULES.unlikelyKm) return out("unlikely", false, book.unlikely, ds("nearby", { d: fmtKm(nearKm) }))

  // 5. 未来几小时都不下：按天气说。以 isNight 为准统一昼夜（冬至 5 点刚日落不立刻切深夜）
  let code = (r.realtime && r.realtime.skycon) || ""
  code = isNight(r) ? code.replace("_DAY", "_NIGHT") : code.replace("_NIGHT", "_DAY")
  const mood = (!en && code === "CLEAR_DAY" && isDusk(r)) ? moods.sky.DUSK : (moods.sky[code] || moods.skyDefault)
  return out("sky", false, mood, "")
}

// 分钟数 → “1 小时 20 分” / “1 h 20 min”，按 5 分钟取整
function fmtDuration(n) {
  const m = Math.round(n / 5) * 5
  const h = Math.floor(m / 60), mm = m % 60
  if (LANG === "en") return mm ? `${h} h ${mm} min` : `${h} h`
  return mm ? `${h} 小时 ${mm} 分` : `${h} 小时`
}

function isSnow(r) {
  if (r.snowHint) return true
  const codes = [r.realtime && r.realtime.skycon]
  const hs = (r.hourly && r.hourly.skycon) || []
  for (let i = 0; i < Math.min(RULES.hours, hs.length); i++) codes.push(hs[i].value)
  return codes.some((c) => /SNOW/.test(c || ""))
}

// "2026-12-17T20:00+08:00" → "晚上 8 点"。只看几小时内，不需要说哪天
function whenShort(dt) {
  const h = parseInt(dt.slice(11, 13), 10)
  const h12 = h > 12 ? h - 12 : h
  if (LANG === "en") return h === 0 ? "midnight" : h === 12 ? "noon" : `${h % 12} ${h < 12 ? "AM" : "PM"}`
  if (h === 0) return "午夜"
  if (h < 6) return `凌晨 ${h} 点`
  if (h < 11) return `上午 ${h} 点`
  if (h < 13) return "中午"
  if (h < 18) return `下午 ${h12} 点`
  return `晚上 ${h12} 点`
}

// 按天气定下一次刷新的间隔（分钟）
function refreshEvery(provider, r) {
  const plan = CONFIG.refresh[provider] || CONFIG.refresh.qweather
  let state = "sky"
  try { state = verdict(r).state } catch (e) {}
  if (state === "raining" || state === "soon") return plan.urgent
  if (state === "likely" || state === "unlikely") return plan.normal
  const h = new Date().getHours()
  return h < 6 ? plan.night : plan.calm
}

// 把缓存里的预报按“已经过去的分钟数”往前滑动，不改动原缓存对象：
//   · 分钟级裁掉已过去的分钟，剩余不足 30 分钟则放弃分钟级（不在数据层补 0，避免持续大雨被误判为停雨）
//   · 逐小时裁掉已经过去整小时的条目
function projectResult(r, fetchedAt) {
  if (DEMO || !fetchedAt) return r
  const elapsedMin = Math.max(0, Math.floor((Date.now() - fetchedAt) / 60000))
  if (elapsedMin <= 0) return r
  let minutely = r.minutely
  if (minutely && Array.isArray(minutely.precipitation_2h) && minutely.precipitation_2h.length) {
    const rest = minutely.precipitation_2h.slice(elapsedMin)
    minutely = rest.length >= 30 ? { ...minutely, precipitation_2h: rest } : undefined
  }
  let hourly = r.hourly
  if (hourly && Array.isArray(hourly.temperature) && hourly.temperature.length) {
    const cutoff = Date.now() - 59 * 60000
    const keep = (arr) => {
      if (!Array.isArray(arr)) return arr
      const idx = arr.findIndex((x) => { const t = Date.parse(x && x.datetime); return !isNaN(t) && t >= cutoff })
      return idx < 0 ? [] : idx > 0 ? arr.slice(idx) : arr
    }
    hourly = {
      ...hourly,
      temperature: keep(hourly.temperature),
      skycon: keep(hourly.skycon),
      precipitation: keep(hourly.precipitation),
    }
  }
  let realtime = r.realtime
  if (elapsedMin >= 30 && !minutely && realtime && realtime.precipitation) {
    realtime = { ...realtime, precipitation: undefined }
  }
  return { ...r, realtime, minutely, hourly }
}

// 快下雨提醒：只在小组件正常重画时判断（点击运行、App 里预览、演示数据、离线旧缓存都不发）
const NOTIFY_FILE = "caiyun-rain-notify.json"
async function maybeNotify(d, info) {
  try {
    if (DEMO || ACTION_RUN || config.runsInApp || info.start == null || !d.fetchedAt || d.offline) return
    if (!loadSettings().notify) return
    const leadMin = info.start // r 已经按 elapsedMin 滑动过，info.start 即距离开始的分钟数
    if (leadMin <= 0 || leadMin > CONFIG.notify.leadMinutes) return
    const h = new Date().getHours(), q = CONFIG.notify
    if (q.quietFrom > q.quietTo ? h >= q.quietFrom || h < q.quietTo : h >= q.quietFrom && h < q.quietTo) return
    const last = readJSONFile(NOTIFY_FILE, null)
    if (last && last.t && Date.now() - last.t < q.cooldownHours * 3600e3) return
    await sendRainNotice(d.name, Math.max(1, Math.round(leadMin)), info.snow)
    FileManager.local().writeString(docPath(NOTIFY_FILE), JSON.stringify({ t: Date.now() }))
    RUN.notified = true
  } catch (e) {
    RUN.err = (RUN.err ? RUN.err + "；" : "") + "通知没发出去：" + e.message
  }
}
async function sendRainNotice(place, minutes, snow) {
  const n = new Notification()
  n.title = T().notifyTitle(snow)
  n.body = T().notifyBody(place, minutes, snow)
  n.threadIdentifier = "rain-soon"
  await n.schedule()
}

// 夜里把带太阳的图标换成月亮版（文案表里的图标是按白天写的）
// （对照表放在函数里：顶层的 const 在脚本开头跑主流程时还没初始化）
function nightIcon(icon, r) {
  const map = {
    "cloud.sun.rain.fill": "cloud.moon.rain.fill",
    "cloud.sun.fill": "cloud.moon.fill",
    "sun.max.fill": "moon.stars.fill",
    "sun.haze.fill": "moon.haze.fill",
  }
  return map[icon] && isNight(r) ? map[icon] : icon
}

// 选配色：下雨/下雪各一套；其余按天气，夜里用夜色
function pickTheme(r, info) {
  const rawCode = (r.realtime && r.realtime.skycon) || ""
  const night = isNight(r)
  const code = night ? rawCode.replace("_DAY", "_NIGHT") : rawCode.replace("_NIGHT", "_DAY")
  if (info.snow && (info.rainy || /SNOW/.test(code))) return THEMES.snow
  if (info.rainy || /RAIN/.test(code)) return THEMES.rain
  if (/HAZE|DUST|SAND|FOG/.test(code)) return THEMES.haze
  if (night) return THEMES.night
  if (code === "CLEAR_DAY") return THEMES.sunny
  return THEMES.cloudy
}

function astroBounds(r) {
  const astro = r.daily && r.daily.astro && r.daily.astro[0]
  if (!astro || !astro.sunrise || !astro.sunset) return null
  const toMin = (s) => { const [h, m] = String(s).split(":").map(Number); return h * 60 + (m || 0) }
  const sr = toMin(astro.sunrise.time), ss = toMin(astro.sunset.time)
  // 日落后留 30 分钟黄昏缓冲，且最早不早于 18:00 才切夜色
  return { sr, ss, nightStart: Math.max(ss + 30, 18 * 60) }
}

function isNight(r) {
  if (DEMO_NIGHT != null) return DEMO_NIGHT
  const now = new Date(), cur = now.getHours() * 60 + now.getMinutes()
  const b = astroBounds(r)
  if (b) return cur < b.sr || cur >= b.nightStart
  return cur < 6 * 60 || cur >= 18 * 60
}

// 黄昏：刚过日落、还没到切夜色的时间
function isDusk(r) {
  if (DEMO_NIGHT != null) return false
  const b = astroBounds(r)
  if (!b) return false
  const now = new Date(), cur = now.getHours() * 60 + now.getMinutes()
  return cur >= b.ss && cur < b.nightStart
}

// 深夜：22:00 以后或凌晨 5:00 之前才说“早点休息哦 / 晚安~”
function isLateNight() {
  const h = new Date().getHours()
  return h >= 22 || h < 5
}

// ───────────────────────── 组件 ─────────────────────────

async function buildWidget(fam, force) {
  LANG = resolveLang()
  let d
  try {
    d = DEMO ? demoPayload(DEMO) : await loadData(force)
  } catch (e) {
    return errorWidget(e.message)
  }
  const r = projectResult(d.data.result, d.fetchedAt)
  const info = verdict(r)
  // 缓存严重过期（超过 6 小时）：小字改提示刷新，避免拿过期预报误导
  if (!DEMO && d.fetchedAt && Date.now() - d.fetchedAt >= 6 * 3600e3) info.sub = T().staleSub
  await maybeNotify(d, info)
  const w = new ListWidget()
  // 下次刷新从“上次拉数据的时间”算，而不是从这次画的时间算：
  // 系统提前一点重画、用了缓存时，不会把下次刷新再往后推一整个间隔
  const every = (d.every || CONFIG.refresh[loadSettings().provider].normal) * 60 * 1000
  // 这次没拉到（超时、断网）：5 分钟后再试，不用等一整个间隔
  const due = d.fetchedAt && !d.offline ? d.fetchedAt + every : Date.now() + Math.min(every, 5 * 60 * 1000)
  w.refreshAfterDate = new Date(Math.max(due, Date.now() + 60 * 1000))
  // 点击刷新：iOS 17+ 用小组件交互，不打开 App；更老的系统退回打开 Scriptable 刷新
  if (!canTapAction() || fam.startsWith("accessory")) w.url = tapURL(fam)

  if (fam.startsWith("accessory")) return lockScreenWidget(w, d, r, info, fam)

  const theme = pickTheme(r, info)
  const th = paint(theme)
  // 背景有插画时，大字上面的天气图标就不画了（意思重复）；插画关掉或没画出来时照旧画
  th.noIcon = setBackground(w, theme, th, artKind(r, theme), fam)

  if (fam === "small") smallLayout(w, d, r, info, th)
  else if (fam === "medium") mediumLayout(w, d, r, info, th)
  else largeLayout(w, d, r, info, th)
  return w
}

// 把配色表变成 Color.dynamic
function paint(t) {
  const dyn = ([l, d]) => Color.dynamic(new Color(l), new Color(d))
  return { bg: t.bg.map(dyn), title: dyn(t.title), sub: dyn(t.sub), faint: dyn(t.faint), accent: dyn(t.accent) }
}

// ───────────────────────── 背景插画 ─────────────────────────
// 背景分三层，从下到上：纯色底（渐变末端的颜色）→ 插画（透明底的图）→ 半透明的渐变。
// 插画是图，只能用固定颜色；底色和渐变用 Color.dynamic，深浅色模式照样自动切换。
// 渐变的颜色是反算出来的：盖在底色上正好等于配色表里的颜色，所以没有插画的地方和原来一模一样，
// 插画透出来的只有 1 - cover 那么多（默认两成），不抢字

// 选哪幅插画：跟配色走，多云再分白天带太阳、夜里带月亮，大风单独画风线
function artKind(r, theme) {
  const code = (r.realtime && r.realtime.skycon) || ""
  if (theme === THEMES.rain) return "rain"
  if (theme === THEMES.snow) return "snow"
  if (theme === THEMES.haze) return "haze"
  if (code === "WIND") return "wind"
  if (theme === THEMES.sunny) return "sun"
  if (theme === THEMES.night) return /CLOUDY/.test(code) ? "moonCloud" : "moon"
  return code === "PARTLY_CLOUDY_DAY" ? "sunCloud" : "cloud"
}

const ART_LEVELS = {
  soft: { name: "淡", cover: { light: 0.75, dark: 0.85 } },
  medium: { name: "适中", cover: null }, // 用 CONFIG.art.cover
  bold: { name: "明显", cover: { light: 0.48, dark: 0.64 } },
}

function artCover(mode) {
  const st = loadSettings()
  const preset = ART_LEVELS[st.artLevel] && ART_LEVELS[st.artLevel].cover
  const raw = preset || CONFIG.art.cover
  if (typeof raw === "number") return mode === "dark" ? Math.min(0.95, +(raw + 0.14).toFixed(2)) : raw
  return raw && typeof raw[mode] === "number" ? raw[mode] : mode === "dark" ? 0.74 : 0.6
}

function setBackground(w, theme, th, kind, fam) {
  const bg = new LinearGradient()
  bg.locations = [0, 0.55, 1]
  bg.startPoint = new Point(0, 0)
  bg.endPoint = new Point(1, 1)
  let art = null
  if (loadSettings().art) {
    try { art = artImage(kind, theme.art, fam) } catch (e) { art = null } // 画不出来就退回纯渐变
  }
  if (!art) {
    bg.colors = th.bg
    w.backgroundGradient = bg
    return false
  }
  const aL = artCover("light"), aD = artCover("dark")
  const base = theme.bg[2] // 底色用渐变末端那个颜色：反算出来的渐变颜色都落在 0～255 里，不会被截断变色
  bg.colors = theme.bg.map(([l, d]) => Color.dynamic(overColor(l, base[0], aL), overColor(d, base[1], aD)))
  w.backgroundColor = Color.dynamic(new Color(base[0]), new Color(base[1]))
  w.backgroundImage = art
  w.backgroundGradient = bg
  return true
}

// 求一个不透明度为 a 的颜色，盖在 base 上之后正好是 want
function overColor(want, base, a) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const t = rgb(want), b = rgb(base)
  const c = t.map((v, i) => Math.max(0, Math.min(255, Math.round((v - (1 - a) * b[i]) / a))))
  return new Color("#" + c.map((v) => v.toString(16).padStart(2, "0")).join(""), a)
}

// 小组件高度（pt）：小号、中号和小号一样高，大号按屏幕宽度查
function widgetHeight(fam) {
  if (fam !== "large") return widgetWidth("small")
  let sw = 393
  try { const z = Device.screenSize(); sw = Math.min(z.width, z.height) } catch (e) {}
  const table = [[428, 382], [414, 379], [402, 366], [390, 354], [375, 345], [0, 311]]
  return table.find((t) => sw >= t[0])[1]
}

// 画插画：以小号宽度的 1% 为单位 u，图形贴着右上角（云也有贴右下的），大号里稍微放大一点
function artImage(kind, hex, fam) {
  const W = widgetWidth(fam), H = widgetHeight(fam)
  const u = (widgetWidth("small") / 100) * (fam === "large" ? 1.15 : 1)
  const ctx = new DrawContext()
  ctx.size = new Size(W, H)
  ctx.opaque = false
  ctx.respectScreenScale = true
  const pt = (x, y) => new Point(x, y)
  // 同一种透明度的形状放进一条路径一次填完，重叠的地方不会更深
  const fill = (alpha, draw) => { const p = new Path(); draw(p); ctx.addPath(p); ctx.setFillColor(new Color(hex, alpha)); ctx.fillPath() }
  const circle = (p, cx, cy, r) => p.addEllipse(new Rect(cx - r, cy - r, 2 * r, 2 * r))
  const poly = (p, pts) => { p.move(pts[0]); pts.slice(1).forEach((q) => p.addLine(q)); p.closeSubpath() }
  // 圆弧上的点：从 a0 到 a1（弧度），按弧长取点，每段约 0.6pt，放大看也是圆的
  const arc = (pts, cx, cy, r, a0, a1) => {
    const n = Math.max(6, Math.ceil((Math.abs(a1 - a0) * r) / 0.6))
    for (let i = 0; i <= n; i++) { const t = a0 + ((a1 - a0) * i) / n; pts.push(pt(cx + r * Math.cos(t), cy + r * Math.sin(t))) }
  }
  // 两头是半圆的胶囊（光芒、雨丝、雾带都用它）：从 (x1, y1) 到 (x2, y2)，半宽 hw
  const capsule = (p, x1, y1, x2, y2, hw) => {
    const t = Math.atan2(y2 - y1, x2 - x1), pts = []
    arc(pts, x2, y2, hw, t - Math.PI / 2, t + Math.PI / 2)
    arc(pts, x1, y1, hw, t + Math.PI / 2, t + (3 * Math.PI) / 2)
    poly(p, pts)
  }
  // 圆弧带（大风末端卷曲用）：圆心 (cx, cy)，中心半径 r，从 a0 扫到 a1，半宽 hw，两头半圆封口
  const arcBand = (p, cx, cy, r, a0, a1, hw) => {
    const dir = a1 >= a0 ? 1 : -1, pts = []
    arc(pts, cx, cy, r + hw, a0, a1)
    arc(pts, cx + r * Math.cos(a1), cy + r * Math.sin(a1), hw, a1, a1 + dir * Math.PI)
    arc(pts, cx, cy, Math.max(0.5, r - hw), a1, a0)
    arc(pts, cx + r * Math.cos(a0), cy + r * Math.sin(a0), hw, a0 + dir * Math.PI, a0 + dir * 2 * Math.PI)
    poly(p, pts)
  }
  // 云：一整条轮廓。三个鼓包是圆弧，鼓包之间的凹处用小圆弧圆过去（不留尖角），底边是平的，两头和鼓包相切。
  // x 是左端，y 是底边，s 是宽
  const cloud = (p, x, y, s) => {
    const lobes = [[0.2, 0.2], [0.47, 0.31], [0.78, 0.22]].map(([cx, r]) => ({ x: x + cx * s, r: r * s }))
    lobes[0].y = y - lobes[0].r; lobes[2].y = y - lobes[2].r; lobes[1].y = y - 0.38 * s
    const f = 0.07 * s // 凹处圆角的半径
    // 和相邻两个鼓包都外切的小圆（取上面那个交点）
    const fillet = (A, B) => {
      const ra = A.r + f, rb = B.r + f, dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy)
      const along = (ra * ra - rb * rb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, ra * ra - along * along))
      const mx = A.x + (dx * along) / d, my = A.y + (dy * along) / d
      const c1 = { x: mx + (dy * h) / d, y: my - (dx * h) / d }, c2 = { x: mx - (dy * h) / d, y: my + (dx * h) / d }
      return c1.y < c2.y ? c1 : c2
    }
    const F = [fillet(lobes[0], lobes[1]), fillet(lobes[1], lobes[2])]
    const ang = (P, Q) => Math.atan2(Q.y - P.y, Q.x - P.x)
    const up = (a0, a1) => { while (a1 <= a0) a1 += 2 * Math.PI; return a1 } // 顺着画（屏幕上顺时针）
    const pts = []
    lobes.forEach((L, i) => {
      const a0 = i === 0 ? Math.PI / 2 : ang(L, F[i - 1])
      const a1 = i === 2 ? Math.PI / 2 : ang(L, F[i])
      arc(pts, L.x, L.y, L.r, a0, up(a0, a1))
      if (i < 2) {
        const C = F[i], b0 = ang(C, L), b1 = ang(C, lobes[i + 1])
        let dlt = b1 - b0
        while (dlt > Math.PI) dlt -= 2 * Math.PI
        while (dlt < -Math.PI) dlt += 2 * Math.PI
        arc(pts, C.x, C.y, f, b0, b0 + dlt)
      }
    })
    poly(p, pts) // 最后一点在右边鼓包的底，闭合时沿底边直线回到左边鼓包的底
  }
  // 太阳：圆 + 8 道胶囊形光芒
  const sun = (p, cx, cy, r) => {
    circle(p, cx, cy, r)
    for (let i = 0; i < 8; i++) {
      const t = (i * Math.PI) / 4 + Math.PI / 8, c = Math.cos(t), sn = Math.sin(t)
      const r1 = r + 6 * u, r2 = r + 12 * u
      capsule(p, cx + c * r1, cy + sn * r1, cx + c * r2, cy + sn * r2, 1.8 * u)
    }
  }
  // 月牙：大圆减去往右上错开的小圆，两段圆弧拼成
  const moon = (p, cx, cy, R) => {
    const dx = 0.42 * R, dy = -0.36 * R, r = 0.82 * R
    const d = Math.hypot(dx, dy), dir = Math.atan2(dy, dx)
    const a = (R * R - r * r + d * d) / (2 * d), h = Math.sqrt(R * R - a * a)
    const beta = Math.atan2(h, a), gamma = Math.atan2(h, a - d)
    const pts = []
    arc(pts, cx, cy, R, dir + beta, dir + 2 * Math.PI - beta)
    arc(pts, cx + dx, cy + dy, r, dir + 2 * Math.PI - gamma, dir + gamma)
    poly(p, pts)
  }
  // 四角闪光星：四条边是往里凹的弧线
  const star = (p, cx, cy, r) => {
    const k = 0.12 * r // 控制点离中心多远，越小越尖
    const tips = [[0, -r], [r, 0], [0, r], [-r, 0]]
    p.move(pt(cx, cy - r))
    for (let i = 1; i <= 4; i++) {
      const [x, y] = tips[i % 4], [px, py] = tips[i - 1]
      const c = pt(cx + Math.sign(px + x) * k, cy + Math.sign(py + y) * k)
      p.addCurve(pt(cx + x, cy + y), c, c)
    }
    p.closeSubpath()
  }
  // 斜着的雨丝：从 (x, y) 往左下
  const streak = (p, x, y, len) => capsule(p, x, y, x - 0.3 * len, y + len, 1.1 * u)

  if (kind === "sun") fill(1, (p) => sun(p, W - 12 * u, 14 * u, 17 * u))
  if (kind === "sunCloud") {
    fill(0.8, (p) => sun(p, W - 14 * u, 15 * u, 13 * u))
    fill(1, (p) => cloud(p, W - 50 * u, 46 * u, 50 * u))
  }
  if (kind === "cloud") {
    fill(1, (p) => cloud(p, W - 66 * u, H + 10 * u, 84 * u))
    fill(0.7, (p) => cloud(p, -16 * u, 30 * u, 40 * u))
  }
  if (kind === "rain" || kind === "snow") {
    fill(1, (p) => cloud(p, W - 48 * u, 38 * u, 50 * u))
    fill(0.8, (p) => {
      for (const [x, y, n] of [[W - 34 * u, 43 * u, 9], [W - 23 * u, 45 * u, 12], [W - 12 * u, 43 * u, 9]]) {
        if (kind === "rain") streak(p, x, y, n * u)
        else { circle(p, x - 2 * u, y + 5 * u, 2.6 * u); circle(p, x - 4 * u, y + 15 * u, 2.6 * u) }
      }
    })
  }
  if (kind === "moon" || kind === "moonCloud") {
    fill(1, (p) => moon(p, W - 18 * u, 20 * u, 19 * u))
    fill(0.7, (p) => { star(p, 14 * u, 20 * u, 3.6 * u); star(p, W - 52 * u, 10 * u, 2.6 * u); star(p, 22 * u, H - 34 * u, 2.6 * u) })
    if (kind === "moonCloud") fill(0.8, (p) => cloud(p, W - 50 * u, 48 * u, 44 * u))
  }
  if (kind === "haze") {
    fill(0.9, (p) => {
      capsule(p, W - 47 * u, 25 * u, W + 10 * u, 25 * u, 3 * u)
      capsule(p, W - 37 * u, 36 * u, W + 10 * u, 36 * u, 3 * u)
      capsule(p, W - 53 * u, 47 * u, W + 10 * u, 47 * u, 3 * u)
    })
  }
  if (kind === "wind") {
    // 三条带末端卷曲的风线，贴右上角
    const hw = 2.4 * u
    fill(0.95, (p) => {
      capsule(p, W - 54 * u, 23 * u, W - 18 * u, 23 * u, hw)
      arcBand(p, W - 18 * u, 16 * u, 7 * u, Math.PI / 2, -Math.PI * 0.75, hw)
      capsule(p, W - 44 * u, 35 * u, W - 12 * u, 35 * u, hw)
      arcBand(p, W - 12 * u, 42 * u, 7 * u, -Math.PI / 2, Math.PI * 0.75, hw)
    })
    fill(0.65, (p) => {
      capsule(p, W - 62 * u, 47 * u, W - 28 * u, 47 * u, hw * 0.85)
    })
  }
  return ctx.getImage()
}

// 一行水平居中的容器
function centerRow(parent) {
  const row = parent.addStack()
  row.centerAlignContent()
  row.addSpacer()
  const inner = row.addStack()
  inner.centerAlignContent()
  row.addSpacer()
  return inner
}

// 天气图标，用配色里的点缀色；按图标本身的宽高比缩放，不会拉变形
function addIcon(stack, name, size, color) {
  const sym = SFSymbol.named(name) || SFSymbol.named("cloud.sun.fill")
  sym.applyFont(Font.mediumSystemFont(size))
  const img = sym.image
  const ratio = img.size && img.size.height ? img.size.width / img.size.height : 1.2
  const wi = stack.addImage(img)
  wi.imageSize = new Size(size * ratio, size)
  wi.tintColor = color
  return wi
}

// 图标（可选）+ 大字 + 小字，水平居中
function verdictBlock(w, info, th, iconSize, titleSize, subSize) {
  if (iconSize && !th.noIcon) {
    addIcon(centerRow(w), info.icon, iconSize, th.accent)
    w.addSpacer(Math.round(iconSize / 4))
  }
  const t = addText(centerRow(w), info.title, titleFont(titleSize), th.title, 1)
  t.minimumScaleFactor = 0.5
  t.centerAlignText()
  if (info.sub) {
    w.addSpacer(Math.round(subSize * 0.4))
    const s = addText(centerRow(w), info.sub, textFont(subSize), th.sub, 1)
    s.minimumScaleFactor = 0.7
    s.centerAlignText()
  }
}

// 顶部浅色一行：地区 · 温度（雾霾/沙尘且有数据时追加 AQI），水平居中
function header(w, d, r, th, fs) {
  const row = centerRow(w)
  const code = (r.realtime && r.realtime.skycon) || ""
  const aqi = /HAZE|DUST|SAND/.test(code) && r.realtime && r.realtime.air_quality && r.realtime.air_quality.aqi && r.realtime.air_quality.aqi.chn
  const text = `${d.name} · ${Math.round(r.realtime.temperature)}°` + (aqi > 0 ? ` · AQI ${Math.round(aqi)}` : "")
  addText(row, text, textFont(fs), th.faint, 1).minimumScaleFactor = 0.75
}

// 底部一行：数据取到的时刻（小一号、更淡），离线和预警也放这里。
// 预警用系统三角图标，和文字同字号、同字重，间距用固定的 spacer，不靠空格
// 调试那一行：画 时:分:秒 · 第几次 · 点 时:分:秒 · 设置读没读到
function debugLine(w, th) {
  if (!CONFIG.debug || (config.runsInApp && !ACTION_RUN)) return
  const hms = (t) => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}` }
  const tap = readJSONFile(TAP_FILE, null)
  const parts = [CONFIG.version, `画 ${hms(RUN.t)}`, `#${RUN.seq || "?"}`, tap && tap.t ? `点 ${hms(tap.t)}` : "没点过", RUN.settings === "读得到设置" ? "设置✓" : "设置✗"]
  if (ACTION_RUN) parts.unshift("点击运行")
  const row = centerRow(w)
  addText(row, parts.join(" · "), textFont(8), th.faint, 1).minimumScaleFactor = 0.6
}

function footer(w, d, r, th, fs) {
  const row = centerRow(w)
  const size = fs - 1
  const parts = []
  if (d.fetchedAt) {
    const ageH = Math.floor((Date.now() - d.fetchedAt) / 3600e3)
    if (!DEMO && ageH >= 3) parts.push(ageH >= 24 ? T().agoDays(Math.floor(ageH / 24)) : T().agoHours(ageH))
    else parts.push(hhmm(new Date(d.fetchedAt)))
  }
  if (d.offline || (!DEMO && d.fetchedAt && Date.now() - d.fetchedAt >= 3 * 3600e3)) parts.push(T().offline)
  if (parts.length) {
    const t = addText(row, parts.join(" · "), textFont(size), th.faint, 1)
    t.textOpacity = 0.8
    t.minimumScaleFactor = 0.75
  }
  const alerts = r.alert && Array.isArray(r.alert.content) ? r.alert.content : []
  if (alerts.length) {
    const m = LANG === "zh" && (alerts[0].title || "").match(/发布(.+?预警)/)
    const orange = Color.dynamic(new Color("#F0622D"), new Color("#FF7A45"))
    if (parts.length) row.addSpacer(Math.round(size * 0.6))
    const sym = SFSymbol.named("exclamationmark.triangle.fill")
    if (sym) {
      sym.applyFont(textFont(size))
      const img = row.addImage(sym.image)
      const ih = Math.round(size * 0.85)
      img.imageSize = new Size(Math.round(ih * 1.1), ih)
      img.tintColor = orange
      row.addSpacer(Math.round(size * 0.25))
    }
    addText(row, m ? m[1] : T().alert, textFont(size), orange, 1).minimumScaleFactor = 0.75
  }
  debugLine(w, th)
}

// 手机设成 12 小时制没有：让系统格式化下午 3 点，结果里没有 “15” 就是 12 小时制（H12 在文件开头声明）
function use12h() {
  if (H12 == null) {
    try {
      const f = new DateFormatter()
      f.useNoDateStyle()
      f.useShortTimeStyle()
      H12 = !/15/.test(f.string(new Date(2000, 0, 1, 15, 0)))
    } catch (e) { H12 = false }
  }
  return H12
}
// 时间跟着手机的 12/24 小时制：17:49 / 5:49 PM / 下午5:49
function hhmm(t) {
  const h = t.getHours(), m = String(t.getMinutes()).padStart(2, "0")
  if (!use12h()) return `${h}:${m}`
  return LANG === "en" ? `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}` : `${h < 12 ? "上午" : "下午"}${h % 12 || 12}:${m}`
}

// 小号：两小时内会下时，图标和字缩小一点，下面加一条不带刻度文字的短曲线
function smallLayout(w, d, r, info, th) {
  const chart = rainCurve(r)
  w.setPadding(chart ? 10 : 11, 12, chart ? 9 : 11, 12)
  header(w, d, r, th, 11)
  w.addSpacer()
  const area = tapArea(w)
  if (chart) {
    verdictBlock(area, info, th, 22, 24, 12)
    area.addSpacer(7)
    curveBlock(area, chart, th, curveHeight("small"), "small", false)
  } else {
    verdictBlock(area, info, th, 28, 27, 13)
  }
  w.addSpacer()
  footer(w, d, r, th, 11)
}

// 中号：左边图标，右边大字小字，整组居中。两小时内会下时，下面加一条降水曲线
function mediumLayout(w, d, r, info, th) {
  const chart = rainCurve(r)
  w.setPadding(chart ? 10 : 12, 18, chart ? 9 : 12, 18)
  header(w, d, r, th, 12)
  w.addSpacer()
  const area = tapArea(w)
  if (th.noIcon) {
    // 没有图标：大字小字上下排、居中，和小号一样
    verdictBlock(area, info, th, 0, chart ? 28 : 34, chart ? 14 : 15)
  } else {
    const row = centerRow(area)
    addIcon(row, info.icon, chart ? 36 : 44, th.accent)
    row.addSpacer(chart ? 14 : 18)
    const col = row.addStack()
    col.layoutVertically()
    const t = addText(col, info.title, titleFont(chart ? 28 : 34), th.title, 1)
    t.minimumScaleFactor = 0.5
    if (info.sub) {
      col.addSpacer(chart ? 3 : 5)
      addText(col, info.sub, textFont(chart ? 14 : 15), th.sub, 1).minimumScaleFactor = 0.7
    }
  }
  if (chart) {
    area.addSpacer(6)
    curveBlock(area, chart, th, curveHeight("medium"), "medium")
  }
  w.addSpacer()
  footer(w, d, r, th, 12)
}

function largeLayout(w, d, r, info, th) {
  w.setPadding(16, 18, 16, 18)
  header(w, d, r, th, 12)
  w.addSpacer()
  const chart = rainCurve(r)
  const area = tapArea(w)
  verdictBlock(area, info, th, 46, 42, 17)
  w.addSpacer()
  if (chart) {
    curveBlock(w, chart, th, curveHeight("large"), "large")
    w.addSpacer()
  }
  hourStrip(w, r, th)
  w.addSpacer()
  footer(w, d, r, th, 12)
}

// 大号：未来 6 小时，每列 时间 / 图标 / 温度 / 降水概率
function hourStrip(w, r, th) {
  const h = r.hourly
  if (!h || !h.temperature) return
  const n = Math.min(RULES.hours, h.temperature.length)
  const W = blockWidth("large")
  const labels = [], icons = [], temps = [], pcts = []
  for (let i = 0; i < n; i++) {
    const hr = parseInt(h.temperature[i].datetime.slice(11, 13), 10)
    labels.push(i === 0 ? T().now : LANG === "en" ? `${hr % 12 || 12}${hr < 12 ? "AM" : "PM"}` : use12h() ? `${hr < 12 ? "上午" : "下午"}${hr % 12 || 12}时` : `${hr}时`)
    icons.push(icon(h.skycon && h.skycon[i] ? h.skycon[i].value : "")[0])
    temps.push(`${Math.round(h.temperature[i].value)}°`)
    const p = h.precipitation && h.precipitation[i] ? h.precipitation[i].probability || 0 : 0
    pcts.push(p >= RULES.unlikelyProb ? `${Math.round(p)}%` : "")
  }
  // 一行文字画成一张图：n 等分，每格居中；黑字，显示时用 tintColor 上色（深浅色自动跟着变）
  const textRow = (texts, font, size, color) => {
    const H = Math.ceil(size * 1.25)
    const ctx = new DrawContext()
    ctx.size = new Size(W, H)
    ctx.opaque = false
    ctx.respectScreenScale = true
    ctx.setFont(font)
    ctx.setTextColor(new Color("#000000"))
    ctx.setTextAlignedCenter()
    texts.forEach((t, i) => ctx.drawTextInRect(t, new Rect((i * W) / n, 0, W / n, H)))
    const img = fixedRow(w, W, H).addImage(ctx.getImage())
    img.imageSize = new Size(W, H)
    img.tintColor = color
  }
  const longest = Math.max(...labels.map((t) => t.length))
  textRow(labels, textFont(longest > 4 ? 10 : 11), longest > 4 ? 10 : 11, th.faint) // “下午10时”这种长标签小一号
  w.addSpacer(6)
  const row = fixedRow(w, W, 18)
  for (const name of icons) {
    const sym = SFSymbol.named(name) || SFSymbol.named("cloud.fill")
    sym.applyFont(Font.systemFont(18))
    row.addSpacer()
    const img = row.addImage(sym.image)
    img.imageSize = new Size(22, 18)
    img.tintColor = th.accent // 和大图标同一个点缀色
    row.addSpacer()
  }
  w.addSpacer(6)
  textRow(temps, titleFont(15), 15, th.title)
  if (pcts.some(Boolean)) {
    w.addSpacer(2)
    textRow(pcts, textFont(10), 10, new Color("#3D8BFF"))
  }
}

// ───────────────────────── 两小时降水曲线 ─────────────────────────
// 只在有分钟级数据、并且两小时内会下的时候画；返回 120 个逐分钟强度，不画时返回 null
function rainCurve(r) {
  const m = r.minutely && Array.isArray(r.minutely.precipitation_2h) ? r.minutely.precipitation_2h.slice(0, 120) : null
  if (!m || m.length < 30 || !m.some((x) => x >= MIN_T.light)) return null
  return m
}

// 强度 → 0～1 的高度。按小/中/大/暴雨四档各占一段，小雨也看得出起伏
function curveLevel(v) {
  const T = [0, MIN_T.light, MIN_T.moderate, MIN_T.heavy, MIN_T.storm]
  if (v < MIN_T.light) return 0
  for (let i = 1; i < T.length - 1; i++) {
    if (v < T[i + 1]) return 0.3 + (0.7 * (i - 1 + (v - T[i]) / (T[i + 1] - T[i]))) / 3
  }
  return 1
}

// 画曲线：单色图，交给 tintColor 上色，深色模式也跟着变。
// 先把逐分钟高度用前后各 15 分钟的三角窗揉开，再每 6 分钟取一个点，用 Catmull-Rom 曲线连起来，
// 控制点限制在上下边之间，不会冲出边界。只影响画面，文字判断仍按原始数据
function curveImage(m, W, H, tick) {
  const ctx = new DrawContext()
  ctx.size = new Size(W, H)
  ctx.opaque = false
  ctx.respectScreenScale = true
  const lw = H < 30 ? 1.8 : 2.2
  const top = lw, bottom = H - lw / 2 - 1
  const yOf = (lv) => bottom - lv * (bottom - top)
  const clampY = (y) => Math.min(bottom, Math.max(top, y))

  const padded = m.length < 120 ? m.concat(new Array(120 - m.length).fill(0)) : m.slice(0, 120)
  const n = padded.length
  const raw = padded.map(curveLevel)
  const R = 15
  const lv = raw.map((_, i) => {
    let sum = 0, wsum = 0
    for (let j = i - R; j <= i + R; j++) {
      const v = raw[Math.min(n - 1, Math.max(0, j))] // 两端按端点值延伸，边缘不塌
      const wt = R + 1 - Math.abs(i - j)
      sum += v * wt
      wsum += wt
    }
    return sum / wsum
  })

  const step = 6
  const xs = [], ys = []
  for (let i = 0; i < n; i += step) { xs.push((i / (n - 1)) * W); ys.push(yOf(lv[i])) }
  if (xs[xs.length - 1] < W) { xs.push(W); ys.push(yOf(lv[n - 1])) }

  const trace = (path) => {
    for (let i = 0; i < xs.length - 1; i++) {
      const i0 = Math.max(0, i - 1), i3 = Math.min(xs.length - 1, i + 2)
      const c1 = new Point(xs[i] + (xs[i + 1] - xs[i0]) / 6, clampY(ys[i] + (ys[i + 1] - ys[i0]) / 6))
      const c2 = new Point(xs[i + 1] - (xs[i3] - xs[i]) / 6, clampY(ys[i + 1] - (ys[i3] - ys[i]) / 6))
      path.addCurve(new Point(xs[i + 1], ys[i + 1]), c1, c2)
    }
  }

  // 底线（很浅）；有刻度文字时才画 1 小时的小刻度，而且只画在底线下面一点，不戳进填充里
  const base = new Path()
  base.addRect(new Rect(0, H - 1, W, 1))
  if (tick) base.addRect(new Rect(W / 2 - 0.5, H - 3, 1, 3))
  ctx.addPath(base)
  ctx.setFillColor(new Color("#000000", 0.18))
  ctx.fillPath()

  // 面积（半透明）
  const area = new Path()
  area.move(new Point(0, H - 1))
  area.addLine(new Point(xs[0], ys[0]))
  trace(area)
  area.addLine(new Point(W, H - 1))
  area.closeSubpath()
  ctx.addPath(area)
  ctx.setFillColor(new Color("#000000", 0.24))
  ctx.fillPath()

  // 顶边 + 两端圆头
  const line = new Path()
  line.move(new Point(xs[0], ys[0]))
  trace(line)
  ctx.addPath(line)
  ctx.setStrokeColor(new Color("#000000", 1))
  ctx.setLineWidth(lw)
  ctx.strokePath()
  const caps = new Path()
  caps.addEllipse(new Rect(xs[0] - lw / 2, ys[0] - lw / 2, lw, lw))
  caps.addEllipse(new Rect(W - lw / 2, ys[ys.length - 1] - lw / 2, lw, lw))
  ctx.addPath(caps)
  ctx.setFillColor(new Color("#000000", 1))
  ctx.fillPath()
  return ctx.getImage()
}

// 曲线 + 下面的“现在 / 1 小时 / 2 小时”（小号不写字，只留中间的 1 小时刻度）
// 使用 fixedRow(innerWidth - 18) 定宽 + 左右弹性空白居中，避免竖排靠左或被 iOS 压缩偏移。
// 小组件矮（小号边长不到 162pt，比如 375、393 宽的手机）时曲线画矮一点，不然有曲线的那几种天气内容会比空间多 1～2pt
function curveHeight(fam) {
  const tight = widgetWidth("small") < 162
  return { small: tight ? 14 : 18, medium: tight ? 18 : 22, large: tight ? 28 : 36 }[fam]
}
function blockWidth(fam) {
  return innerWidth(fam) - 18
}
// 定宽的一行，左右各一段等长的弹性空白，所以一定居中；宽度留足了余量，不会被空白的 8pt 下限挤歪
function fixedRow(w, W, H) {
  const row = centerRow(w)
  row.size = new Size(W, H)
  return row
}
function curveBlock(w, m, th, H, fam, withLabels = true) {
  const W = blockWidth(fam)
  const img = fixedRow(w, W, H).addImage(curveImage(m, W, H, withLabels))
  img.imageSize = new Size(W, H)
  img.tintColor = th.accent
  if (!withLabels) return
  w.addSpacer(3)
  const labels = fixedRow(w, W, 12) // 左中右三个标签，中间两段弹性空白
  const lab = (t) => { const x = labels.addText(t); x.font = textFont(10); x.textColor = th.faint }
  lab(T().now)
  labels.addSpacer()
  lab(T().in1h)
  labels.addSpacer()
  lab(T().in2h)
}


function lockScreenWidget(w, d, r, info, fam) {
  const temp = `${Math.round(r.realtime.temperature)}°`
  if (fam === "accessoryInline") {
    w.addText(`${info.title} ${temp}`)
    return w
  }
  if (fam === "accessoryCircular") {
    const sym = SFSymbol.named(info.rainy ? "umbrella.fill" : icon(r.realtime.skycon)[0])
    w.addSpacer()
    const ic = centerRow(w).addImage(sym.image)
    ic.imageSize = new Size(22, 22)
    const t = centerRow(w).addText(temp)
    t.font = Font.semiboldRoundedSystemFont(14)
    t.centerAlignText()
    w.addSpacer()
    return w
  }
  const t = w.addText(info.title)
  t.font = titleFont(20)
  t.minimumScaleFactor = 0.7
  t.lineLimit = 1
  const s = w.addText(info.sub ? `${info.sub} · ${temp}` : `${d.name} · ${temp}`)
  s.font = textFont(12)
  s.lineLimit = 1
  s.minimumScaleFactor = 0.8
  return w
}

function errorWidget(msg) {
  const w = new ListWidget()
  w.backgroundColor = Color.dynamic(new Color("#F2F5F9"), new Color("#1C1C1E"))
  const fg = Color.dynamic(new Color("#3A4452"), new Color("#E6EAF0"))
  w.addSpacer()
  addText(centerRow(w), T().appName, titleFont(16), fg).centerAlignText()
  w.addSpacer(6)
  addText(centerRow(w), msg, textFont(12), fg, 5).centerAlignText()
  w.addSpacer()
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000)
  return w
}

// ───────────────────────── 小工具 ─────────────────────────

function titleFont(size) {
  return CONFIG.font.bold ? new Font(CONFIG.font.bold, size) : Font.boldRoundedSystemFont(size)
}
function textFont(size) {
  return CONFIG.font.regular ? new Font(CONFIG.font.regular, size) : Font.mediumRoundedSystemFont(size)
}

function addText(stack, str, font, color, lines) {
  const t = stack.addText(String(str))
  t.font = font
  t.textColor = color
  if (lines) t.lineLimit = lines
  return t
}

function fmtKm(d) {
  const unit = LANG === "en" ? "km" : "公里"
  return d < 10 ? `${d.toFixed(1)} ${unit}` : `${Math.round(d)} ${unit}`
}

// ───────────────────────── 主流程 ─────────────────────────

// 点击小组件触发的运行，可能是在 Scriptable App 的后台进程里跑的，那时 runsInApp 也可能是 true。
// 所以先看有没有点击信号，有就按点击处理，绝不能走进弹菜单的分支（后台弹不出菜单，会卡住）
const WIDGET_ACTION = (typeof args !== "undefined" && args && args.widgetAction) || null
if (!WIDGET_ACTION && config.runsInApp && QUERY.action === "refresh") {
  await tapRefresh()
} else if (!WIDGET_ACTION && config.runsInApp) {
  await runInApp()
} else {
  // 点了小组件中间的区域（iOS 17+）。按文档，点击会单独运行一次脚本，跑完后系统再正常重画一次小组件。
  // 点击那次运行不一定带着小组件参数（比如地点名），所以这里不拉数据，只记一个“请求刷新”，
  // 由紧接着的正常重画（参数齐全）强制拉新数据。
  const tapped = !!(WIDGET_ACTION && WIDGET_ACTION.id === "refresh")
  ACTION_RUN = !!WIDGET_ACTION
  if (tapped) writeTapRequest() // 最先写，后面就算出问题也留得下点击时间
  RUN.how = WIDGET_ACTION ? "点击:" + WIDGET_ACTION.id : "重画"
  RUN.flags = `App:${config.runsInApp ? 1 : 0} 小组件:${config.runsInWidget ? 1 : 0} 尺寸:${config.widgetFamily || "无"}`
  try { RUN.settings = FileManager.local().fileExists(docPath(SETTINGS_FILE)) ? "读得到设置" : "读不到设置" } catch (e) { RUN.settings = "读设置出错" }
  RUN.seq = (readJSONFile(RUNLOG_FILE, []) || []).length + 1 // 小组件自己数：写进去的记录下次读不到，这个数就一直是 1
  writeRunLog("开始了，还没跑完")
  try {
    const w = await buildWidget(family, false)
    Script.setWidget(w)
  } catch (e) {
    RUN.err = String(e && e.message || e)
  }
  writeRunLog()
}
Script.complete()
