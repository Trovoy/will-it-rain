// 下雨吗.js 的模拟测试：在 Node 里假装成 Scriptable，跑一遍各种天气、尺寸、点击和菜单流程
// Minimal Scriptable API mock to smoke-test the widget script in Node.
const fs = require("fs")
// 用法见同目录的 说明.md。第一个参数是脚本路径，省略或写 . 就测项目里的 下雨吗.js
const path = !process.argv[2] || process.argv[2] === "." ? require("path").join(__dirname, "..", "..", "下雨吗.js") : process.argv[2]
const src = fs.readFileSync(path, "utf8")

function makeData(kind) {
  const hourly = { precipitation: [], skycon: [], temperature: [] }
  for (let i = 0; i < 24; i++) {
    const h = (15 + i) % 24, day = 15 + i >= 24 ? "18" : "17"
    const dt = `2026-12-${day}T${String(h).padStart(2, "0")}:00+08:00`
    let prob = 0, value = 0
    if (kind === "later" && i >= 6 && i <= 9) { prob = 70; value = 0.5 }
    if (kind === "nominute-soon" && i <= 2) { prob = 60; value = 0.2 }
    hourly.precipitation.push({ datetime: dt, value, probability: prob })
    hourly.skycon.push({ datetime: dt, value: "CLOUDY" })
  }
  const m = new Array(120).fill(0)
  if (kind === "raining") for (let i = 0; i < 40; i++) m[i] = 2 + Math.sin(i / 5) * 1.5
  if (kind === "soon") for (let i = 23; i < 70; i++) m[i] = 1 + (i - 23) * 0.3
  const result = {
    realtime: {
      temperature: 12.4, skycon: kind === "raining" ? "LIGHT_RAIN" : "CLOUDY",
      precipitation: { local: { intensity: kind === "nominute-raining" ? 1.2 : 0 } },
      air_quality: { aqi: { chn: 42 }, description: { chn: "优" } },
    },
    hourly,
    daily: {
      temperature: [0, 1, 2, 3, 4].map((i) => ({ date: `2026-12-${17 + i}T00:00+08:00`, max: 14 + i, min: 6 - i })),
      skycon: [0, 1, 2, 3, 4].map((i) => ({ date: "", value: ["CLOUDY", "LIGHT_RAIN", "CLEAR_DAY", "PARTLY_CLOUDY_DAY", "LIGHT_SNOW"][i] })),
      precipitation: [0, 1, 2, 3, 4].map((i) => ({ probability: [0, 80, 5, 20, 0.4][i] })),
    },
    forecast_keypoint: "多云，今天晚间20点钟后转阴。",
    alert: kind === "later" ? { content: [{ title: "上海市气象台发布大风蓝色预警[IV级/一般]" }] } : { content: [] },
  }
  if (!kind.startsWith("nominute")) result.minutely = { precipitation_2h: m, datasource: "radar" }
  return { status: "ok", server_time: 1797490000, result }
}

const out = []
let indent = 0
class Node_ {
  constructor(t) { this.type = t; this.children = [] }
  addStack() { const s = new Stack(); this.children.push(s); return s }
  addText(t) { const x = new WText(t); this.children.push(x); return x }
  addDate(dt) { if (!(dt instanceof Date) || isNaN(dt)) throw new Error("addDate bad date"); const x = { type: "date", dt, style: "date", applyRelativeStyle() { this.style = "relative" }, applyDateStyle() {}, leftAlignText() {}, centerAlignText() {}, rightAlignText() {} }; this.children.push(x); return x }
  addImage(i) { const x = new WImage(i); this.children.push(x); return x }
  addSpacer(n) { this.children.push({ type: "spacer", n }); return {} }
  setPadding() {}
  setAction(t, o) { if (process.env.OLDIOS) throw new Error("setAction on old iOS"); if (!t || !o || !o.id) throw new Error("bad action"); this.action = o.id }
  layoutVertically() { this.v = true } layoutHorizontally() {} centerAlignContent() {} topAlignContent() {}
}
class Stack extends Node_ { constructor() { super("stack") } }
class ListWidget extends Node_ {
  constructor() { super("widget") }
  presentSmall() { out.push("[presentSmall]"); dump(this) } presentMedium() { dump(this) } presentLarge() { dump(this) }
}
class WText { constructor(t) { if (typeof t !== "string") throw new Error("addText non-string"); this.type = "text"; this.text = t } centerAlignText() {} }
class WImage { constructor(i) { if (!i || !i.__img) throw new Error("addImage bad image"); this.type = "image"; this.img = i } applyFittingContentMode() {} applyFillingContentMode() {} }
class Color { constructor(h, a) { this.a = a == null ? 1 : a; if (!/^#[0-9A-F]{6}$/i.test(h)) throw new Error("bad color " + h); this.h = h } static dynamic(a, b) { return a } }
class Font { }
for (const f of ["systemFont", "mediumSystemFont", "semiboldSystemFont", "boldSystemFont", "boldRoundedSystemFont", "semiboldRoundedSystemFont", "mediumRoundedSystemFont"]) Font[f] = (n) => { if (typeof n !== "number" || isNaN(n)) throw new Error("bad font size"); return { f, n } }
class Size { constructor(w, h) { if (isNaN(w) || isNaN(h)) throw new Error("NaN size"); this.w = w; this.h = h } }
class Point { constructor(x, y) { if (isNaN(x) || isNaN(y)) throw new Error("NaN point"); this.x = x; this.y = y } }
class Rect { constructor(x, y, w, h) { this.a = [x, y, w, h]; if ([x, y, w, h].some(isNaN)) throw new Error("NaN rect"); if (w < 0 || h < 0) throw new Error("negative rect " + [x, y, w, h]) } }
class Path { constructor() { this.d = "" } addRect(r) { const [x, y, w, h] = r.a; this.d += `M${x} ${y}h${w}v${h}h${-w}Z` } move(p) { chk(p); this.d += `M${p.x.toFixed(1)} ${p.y.toFixed(1)}` } addLine(p) { chk(p); this.d += `L${p.x.toFixed(1)} ${p.y.toFixed(1)}` } addLines(a) { a.forEach(chk) } closeSubpath() { this.d += "Z" } addEllipse(r) { const [x,y,w,h]=r.a; this.d += `M${x} ${y+h/2}a${w/2} ${h/2} 0 1 0 ${w} 0a${w/2} ${h/2} 0 1 0 ${-w} 0Z` } addCurve(p, c1, c2) { [p, c1, c2].forEach(chk); const f = (q) => q.x.toFixed(1) + " " + q.y.toFixed(1); this.d += "C" + f(c1) + " " + f(c2) + " " + f(p) } addRoundedRect(r, a, b) { if (isNaN(a) || isNaN(b)) throw new Error("NaN radius") } }
function chk(p) { if (!(p instanceof Point)) throw new Error("not a Point") }
class DrawContext {
  constructor() { this.svg = []; this.p = null }
  setFont(f) { if (!(f instanceof Font)) throw new Error("setFont: not font"); this.font = f } setTextColor(c) { if (!(c instanceof Color)) throw new Error("setTextColor: not color") } setTextAlignedCenter() {} setTextAlignedLeft() {} setTextAlignedRight() {}
  drawTextInRect(t, r) { if (typeof t !== "string" || !(r instanceof Rect)) throw new Error("drawTextInRect bad args"); if (!this.font) throw new Error("drawTextInRect before setFont") }
  setFillColor(c) { if (!(c instanceof Color)) throw new Error("not color"); this.fill = c } setStrokeColor(c) { this.stroke = c } setLineWidth(n) { this.lw = n }
  addPath(p) { if (!(p instanceof Path)) throw new Error("not path"); this.p = p } fillPath() { this.svg.push(`<path d="${this.p.d}" fill="#2F7BEA" fill-opacity="${this.fill.a}"/>`) } strokePath() { this.svg.push(`<path d="${this.p.d}" fill="none" stroke="#2F7BEA" stroke-opacity="${this.stroke.a}" stroke-width="${this.lw}" stroke-linejoin="round"/>`) } fillRect(r) {}
  getImage() { if (!this.size) throw new Error("no size"); if (process.env.SVG) fs.writeFileSync(process.env.SVG + "-" + this.size.h + ".svg", `<svg xmlns="http://www.w3.org/2000/svg" width="${this.size.w * 2}" height="${this.size.h * 2}" viewBox="0 0 ${this.size.w} ${this.size.h}" style="background:#EAF3FF">${this.svg.join("")}</svg>`); return { __img: true, curve: true } }
}
class LinearGradient {}
const SFSymbol = { named: (n) => ({ applyFont() {}, image: { __img: true, n } }) }
const Timer = { schedule: (ms, rep, cb) => { const t = setTimeout(cb, ms); return { invalidate: () => clearTimeout(t) } } }

function dump(n, d = 0) {
  if (n.type === "text") out.push("  ".repeat(d) + JSON.stringify(n.text))
  else if (n.type === "image") out.push("  ".repeat(d) + (n.img.curve ? "[curve]" : "[img]"))
  else if (n.type === "spacer") {}
  else if (n.type === "date") out.push("  ".repeat(d) + "[" + n.style + " " + Math.round((Date.now() - n.dt) / 60000) + "min]")
  else { out.push("  ".repeat(d) + (n.v ? "V" : "H") + n.type + (n.action ? " [tap:" + n.action + "]" : "")); n.children.forEach((c) => dump(c, d + 1)) }
}

function qwMock(kind, u) {
  const base = new Date(); base.setMinutes(0, 0, 0)
  const iso = (d) => d.toISOString().slice(0, 16) + "Z"
  if (kind === "qw-401" && u.includes("/current/")) return { __status: 401, error: { status: 401, title: "Unauthorized", detail: "Invalid key" } }
  if (u.includes("/weather/v1/current/")) return { validTime: iso(new Date()), condition: { code: kind === "qw-raining" ? 305 : kind === "qw-snow" ? 400 : 101, text: "x" }, temperature: { value: 9.4, unit: "C" }, precipitation: { amount: { value: kind === "qw-raining" ? 1.1 : 0 } } }
  if (u.includes("/weather/v1/hourly/")) return { hours: Array.from({ length: 24 }, (_, i) => ({ forecastTime: iso(new Date(+base + (i + 1) * 3600e3)), condition: { code: kind === "qw-likely" && i === 3 ? 305 : 101 }, temperature: { value: 9 - i * 0.2 }, precipitation: { amount: { value: kind === "qw-likely" && i === 3 ? 0.5 : 0 }, probability: kind === "qw-likely" && i === 3 ? 0.6 : kind === "qw-maybe" && i === 4 ? 0.3 : 0 } })) }
  if (u.includes("/v7/minutely/5m")) {
    if (kind === "qw-nomin") return { __status: 400, error: { status: 400, title: "Data not available" } }
    return { code: "200", summary: "", minutely: Array.from({ length: 24 }, (_, i) => ({ fxTime: "", precip: kind === "qw-later" && i >= 17 ? "0.08" : kind === "qw-heavy" ? (i < 4 ? "0.00" : String(Math.min(0.02 * (i - 3) ** 1.6, 4).toFixed(2))) : kind === "qw-raining" && i < 10 ? "0.15" : kind === "qw-soon" && i >= 5 ? "0.10" : kind === "qw-snow" && i < 6 ? "0.05" : "0.00", type: kind === "qw-snow" ? "snow" : "rain" })) }
  }
  if (u.includes("/weatheralert/v1/")) return kind === "qw-alert" ? { metadata: { zeroResult: false }, alerts: [{ headline: "上海市气象台发布大风蓝色预警", messageType: { code: "alert" } }] } : { metadata: { zeroResult: true }, alerts: [] }
  if (u.includes("/weather/v1/daily/")) { const d = new Date(); d.setHours(6, 50, 0, 0); const e = new Date(); e.setHours(16, 55, 0, 0); return { days: [{ astro: { sunrise: iso(d), sunset: iso(e) } }] } }
  return { __status: 404, error: { status: 404 } }
}

async function run(kind, family, inApp) {
  out.length = 0
  const en = kind.startsWith("en-"); if (en) kind = kind.slice(3)
  const qw = kind.startsWith("qw-")
  if (kind === "app") globalThis.__script = (process.env.SCRIPT ? JSON.parse(process.env.SCRIPT) : [1])
  const g = {
    config: (globalThis.__ov && globalThis.__ov.inapp) ? { widgetFamily: null, runsInApp: true, runsInWidget: false } : (globalThis.__ov && globalThis.__ov.app) ? { widgetFamily: null, runsInApp: true, runsInWidget: false } : { widgetFamily: kind === "app" ? null : family, runsInApp: kind === "app", runsInWidget: kind !== "app" },
    args: { widgetParameter: globalThis.__ov ? globalThis.__ov.param : kind === "param" ? "121.47,31.23,人民广场" : kind.endsWith("place") ? "家" : kind.endsWith("missing") ? "公司" : null, queryParameters: kind === "app" && process.env.TAP ? JSON.parse(process.env.TAP) : {}, widgetAction: globalThis.__ov ? (globalThis.__ov.action ? { id: globalThis.__ov.action } : null) : process.env.ACTION && kind !== "app" ? { id: process.env.ACTION } : null },
    Script: { name: () => "下雨吗", setWidget: (w) => { globalThis.__RAD = w.refreshAfterDate; if (process.env.URL) out.push("URL " + (w.url || "(none)")); dump(w) }, complete() {} },
    DateFormatter: class { useNoDateStyle() {} useShortTimeStyle() {} string(d) { const h = d.getHours(); return process.env.H12 ? `${h % 12 || 12}:00 PM` : `${h}:00` } },
    Notification: class { async schedule() { (globalThis.__NOTI ||= []).push(this.title + " | " + this.body); if (process.env.SHOWNOTI) console.log("    [通知] " + this.title + " | " + this.body) } },
    Keychain: { contains: () => kind !== "notoken", get: () => "TOKEN", set() {} },
    FileManager: { local: () => {
      const vfs = ((globalThis.__VFS ||= {})[kind + (en ? "-en" : "")] ||= {})
      if (!vfs.__init) { vfs.__init = 1
      if (process.env.PLACES) vfs["/d/caiyun-rain-settings.json"] = process.env.PLACES // 只在开头放一次，脚本自己改的设置要留着
      if (/place|missing|default/.test(kind)) vfs["/d/caiyun-rain-settings.json"] = JSON.stringify({
        defaultPlace: kind.includes("default") ? "公司" : "",
        places: [{ name: "家", lng: 121.25, lat: 31.38 }, { name: "公司", lng: 121.5, lat: 31.2 }].filter((p) => kind.includes("default") || p.name === "家"),
      })
      }
      if (!process.env.PLACES) { const p = "/d/caiyun-rain-settings.json"; const cur = p in vfs ? JSON.parse(vfs[p]) : { places: [] }; cur.provider = qw ? "qweather" : "caiyun"; vfs[p] = JSON.stringify(cur) }
      if (en) { const p = "/d/caiyun-rain-settings.json"; const cur = p in vfs ? JSON.parse(vfs[p]) : { places: [] }; cur.lang = "en"; vfs[p] = JSON.stringify(cur) }
      return { documentsDirectory: () => "/d", joinPath: (a, b) => a + "/" + b, fileExists: (p) => p in vfs, readString: (p) => vfs[p], writeString: (p, s) => { vfs[p] = s } }
    } },
    Location: {
      setAccuracyToKilometer() {}, setAccuracyToHundredMeters() {},
      current: async () => ({ latitude: 31.2304, longitude: 121.4737 }),
      reverseGeocode: async (a, b, l) => globalThis.__ov && globalThis.__ov.geofail ? [] : l === "en_US" ? [{ locality: "Shanghai", subLocality: "Jiading" }] : [{ locality: "上海市", subLocality: "嘉定区" }],
    },
    Request: class { constructor(u) { this.u = u; if (/\/weather\/v1\/current\/39\.92\/116\.41$|\/116\.41,39\.92\/realtime$/.test(u) && !u.startsWith("https://TOKEN/")) { this.check = true; (globalThis.__CHK ||= []).push(u); return } if (u.includes("caiyunapp")) globalThis.__REQ = (globalThis.__REQ || 0) + 1; if (u.startsWith("https://TOKEN/")) { globalThis.__QW = (globalThis.__QW || 0) + 1; (globalThis.__QWURL ||= []).push(u.slice(14)); if (this.headers === undefined) {} } else if (!u.includes("nominatim") && !u.includes("unit=metric:v2")) throw new Error("no unit") } async loadJSON() { if (globalThis.__ov && globalThis.__ov.slow) await new Promise((r) => setTimeout(r, globalThis.__ov.slow)); if (this.check) { const u = this.u; if (u.includes("caiyunapp")) return u.includes("/goodtok/") ? { status: "ok", result: {} } : { status: "failed", error: "'token is invalid'" }; if (!u.startsWith("https://good.re.qweatherapi.com/") && !u.startsWith("https://other.re.qweatherapi.com/")) throw new Error("A server with the specified hostname could not be found."); const k = this.headers && this.headers["X-QW-Api-Key"]; if (u.startsWith("https://other.")) { this.response = { statusCode: 403 }; return { error: { status: 403, title: "Forbidden", detail: "INVALID HOST" } } } if (k !== "goodkey") { this.response = { statusCode: 401 }; return { error: { status: 401, title: "Unauthorized", detail: "Invalid API key" } } } this.response = { statusCode: 200 }; return { temperature: { value: 3 }, condition: { code: 100 } } } if (this.u.startsWith("https://TOKEN/")) { if (!this.headers || this.headers["X-QW-Api-Key"] !== "TOKEN") throw new Error("no key header"); const r = qwMock(kind, this.u); this.response = { statusCode: r.__status || 200 }; return r } if (this.u.includes("nominatim")) return [{ display_name: "西湖, 西湖区, 杭州市, 浙江省, 310000, 中国", name: "西湖", lat: "30.2431", lon: "120.1446" }, { display_name: "西湖, 南昌市, 江西省, 中国", name: "西湖", lat: "28.68", lon: "115.89" }]; if (/^real|place|missing|default|app/.test(kind)) { const j = JSON.parse(fs.readFileSync(require("path").join(__dirname, "sample-caiyun.json"),"utf8").replace(/^\uFEFF/,"")); const R = j.result, P = R.realtime.precipitation, H = R.hourly.precipitation; ({ realnear: () => P.nearest.distance = 3.2, realmid: () => P.nearest.distance = 15, realrain: () => P.local.intensity = 1.2, realheavy: () => P.local.intensity = 20, reallikely: () => { H[3].probability = 60; H[3].value = 0.3 }, realmaybe: () => { H[4].probability = 30 }, realclear: () => { H.forEach(h => { h.value = 0; h.probability = 0 }); P.nearest.distance = 400 }, realcloudy: () => { H.forEach(h => { h.value = 0; h.probability = 0 }); R.realtime.skycon = "PARTLY_CLOUDY_DAY" }, realsnow: () => { P.local.intensity = 0.5; R.realtime.skycon = "LIGHT_SNOW" } }[kind] || (() => {}))(); return j } if (kind === "apierr") return { status: "failed", error: "token is invalid" }; return makeData(kind) } },
    Device: { screenSize: () => ({ width: 393, height: 852 }), language: () => "zh", systemVersion: () => process.env.OLDIOS ? "16.7" : "18.2" },
    Alert: class {
      constructor() { this.actions = []; this.fields = [] }
      addAction(t) { this.actions.push(t) } addDestructiveAction(t) { this.actions.push(t) } addCancelAction() {}
      addTextField(p, v) { this.fields.push(v || "") }
      textFieldValue(i) { return this.__texts ? this.__texts[i] : this.__text != null ? this.__text : this.fields[i] }
      async presentAlert() { return this.present() }
      async presentSheet() { return this.present() }
      async present() {
        const step = (globalThis.__script || []).shift()
        console.log("  [alert]", this.title || "", "|", this.actions.join(" / "), "->", JSON.stringify(step)); if (process.env.MSG && /没通过|没填完整|可以用了|运行记录/.test(this.title)) console.log("      ", String(this.message).replace(/\n/g, " ⏎ "))
        if (step == null) return -1
        if (typeof step === "object") { this.__text = step.text; this.__texts = step.texts; return step.i }
        return step
      }
    },
    ListWidget, Color, Font, Size, Point, Rect, Path, DrawContext, LinearGradient, SFSymbol, Timer,
  }
  const fn = new Function(...Object.keys(g), `return (async () => {\n${src}\n})()`)
  await fn(...Object.values(g))
  return out.join("\n")
}

;(async () => {
  if (process.env.SEQ) {
    // 按顺序模拟：每步 {param, action, age(分钟，先把缓存变老)}，共用一个 place 文件系统
    for (const st of JSON.parse(process.env.SEQ)) {
      const K = st.kind || "place"; const v = (globalThis.__VFS || {})[K], cp = "/d/caiyun-rain-cache.json"
      if (st.age && v && cp in v) { const c = JSON.parse(v[cp]); for (const x in c) c[x].fetchedAt -= st.age * 60e3; v[cp] = JSON.stringify(c) }
      if (st.age && v && "/d/caiyun-rain-tap.json" in v) { const t = JSON.parse(v["/d/caiyun-rain-tap.json"]); t.t -= st.age * 60e3; v["/d/caiyun-rain-tap.json"] = JSON.stringify(t) }
      globalThis.__ov = st
      if (st.app) { globalThis.__script = st.app; const r = await run(K, "small"); console.log(r.split("\n").filter((l) => /运行记录|·/.test(l) || /^\s{0,4}\S/.test(l)).join("\n")); continue }
      const before = (globalThis.__REQ || 0) + (globalThis.__QW || 0)
      if (st.hour != null) { const RD = Date; globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else { super(); this.setHours(st.hour) } } static now() { const d = new RD(); d.setHours(st.hour); return d.getTime() } } }
      const r = await run(K, "small")
      if (st.hour != null) globalThis.Date = Object.getPrototypeOf(Date)
      const log = JSON.parse(globalThis.__VFS[K]["/d/caiyun-rain-runlog.json"]).pop()
      if (st.showPlaces) { const set = globalThis.__VFS[K]["/d/caiyun-rain-settings.json"]; console.log("    [设置里的地点] " + (set ? JSON.stringify(JSON.parse(set).places) : "无")) } // __PLACESHOW
      const lines = r.split("\n").filter((l) => /^\s+"/.test(l)).map((l) => l.trim())
      console.log(JSON.stringify(st), "→", lines[0], lines[lines.length - 1], "| 通知" + ((globalThis.__NOTI || []).length) + " | 请求+" + ((globalThis.__REQ || 0) + (globalThis.__QW || 0) - before), "| 下次≥" + (globalThis.__RAD ? ((globalThis.__RAD - Date.now()) / 60e3).toFixed(1) + "分" : "-"), "|", log.how, log.param, "|", log.data, log.every ? "间隔" + log.every + "分" : "", log.err || "")
    }
    return
  }
  const kinds = process.argv[3] ? process.argv[3].split(",") : ["raining", "soon", "later", "clear", "nominute-raining", "nominute-soon", "param", "apierr", "notoken"]
  const fams = ["small", "medium", "large", "accessoryRectangular", "accessoryInline", "accessoryCircular"]
  let fail = 0
  for (const k of kinds) for (const f of fams) {
    if (process.env.AGE && f === fams[0]) { const v = (globalThis.__VFS || {})[k.startsWith("en-") ? k.slice(3) + "-en" : k]; const cp = "/d/caiyun-rain-cache.json"; if (v && cp in v) { const c = JSON.parse(v[cp]); for (const x in c) if (c[x] && c[x].fetchedAt) c[x].fetchedAt -= process.env.AGE * 60e3; v[cp] = JSON.stringify(c) } }
    try {
      const r = await run(k, f)
      if (!f.startsWith("accessory") && !/"/.test(r)) throw new Error("blank widget: " + JSON.stringify(((globalThis.__VFS || {})[k] || {})["/d/caiyun-rain-runlog.json"] || "").slice(-200))
      if (process.argv[3] || f === "medium" || (k === "later" && f === "large") || (k === "raining" && f === "small")) console.log(`=== ${k} / ${f}\n${r}\n`)
    } catch (e) { fail++; console.log(`!!! ${k} / ${f}: ${e.stack}`) }
  }
  console.log(fail ? `${fail} FAILED` : "all ok"); console.log("caiyun requests:", globalThis.__REQ || 0, "qweather requests:", globalThis.__QW || 0); if (process.env.SHOWURL) console.log([...new Set(globalThis.__QWURL || [])].join("\n"))
})()
