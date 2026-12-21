// Scriptable 接口的网页版：只实现「下雨吗.js」用到的部分，把小组件画成网页元素。
// 布局规则尽量照 SwiftUI：
//   · 栈默认贴顶（竖排时贴左），centerAlignContent 才居中
//   · 有可伸缩 spacer 的栈会在自己的方向上撑满，并把这种“撑满”传给外层栈
//   · 文字默认单行时放不下会按 minimumScaleFactor 缩小，再放不下就截断

/* global window, document */
;(function () {
  // ───────── 基础值 ─────────
  class Size { constructor(w, h) { this.width = w; this.height = h } }
  class Point { constructor(x, y) { this.x = x; this.y = y } }
  class Rect {
    constructor(x, y, w, h) { this.x = x; this.y = y; this.width = w; this.height = h }
    get minX() { return this.x } get minY() { return this.y }
    get maxX() { return this.x + this.width } get maxY() { return this.y + this.height }
  }

  class Color {
    constructor(hex, alpha) {
      const h = String(hex).replace("#", "")
      const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6)
      this.hex = "#" + full.toUpperCase()
      this.alpha = alpha == null ? 1 : alpha
      this.red = parseInt(full.slice(0, 2), 16) / 255
      this.green = parseInt(full.slice(2, 4), 16) / 255
      this.blue = parseInt(full.slice(4, 6), 16) / 255
    }
    static dynamic(light, dark) { const c = Object.create(Color.prototype); c.light = light; c.dark = dark; c.isDynamic = true; return c }
    static white() { return new Color("#FFFFFF") } static black() { return new Color("#000000") }
    static clear() { return new Color("#000000", 0) }
    css(mode) {
      const c = this.isDynamic ? (mode === "dark" ? this.dark : this.light) : this
      if (c.isDynamic) return c.css(mode)
      return `rgba(${Math.round(c.red * 255)},${Math.round(c.green * 255)},${Math.round(c.blue * 255)},${c.alpha})`
    }
  }

  // 字体：PostScript 名称原样当 font-family，找不到时退回系统圆体 / 雅黑
  const FALLBACK = `ui-rounded, "SF Pro Rounded", "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif`
  class Font {
    constructor(name, size) { this.family = `"${name}", ${FALLBACK}`; this.size = size; this.weight = /700|Bold|Heavy/i.test(name) ? 700 : 500; this.ps = name }
    static sys(size, weight, rounded) { const f = Object.create(Font.prototype); f.family = rounded ? FALLBACK : `system-ui, "Microsoft YaHei UI", sans-serif`; f.size = size; f.weight = weight; return f }
  }
  const W = { ultraLight: 200, thin: 200, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, heavy: 800, black: 900 }
  for (const [k, v] of Object.entries(W)) {
    const cap = k[0].toUpperCase() + k.slice(1)
    Font[`${k}SystemFont`] = (s) => Font.sys(s, v, false)
    Font[`${k}RoundedSystemFont`] = (s) => Font.sys(s, v, true)
    Font[`${k}MonospacedSystemFont`] = (s) => Font.sys(s, v, false)
    void cap
  }
  Font.systemFont = (s) => Font.sys(s, 400, false)

  class LinearGradient { constructor() { this.colors = []; this.locations = null; this.startPoint = new Point(0, 0); this.endPoint = new Point(0, 1) } }

  // ───────── SF Symbols（简化示意图，只画形状，靠 tintColor 上色） ─────────
  // viewBox 统一 0 0 24 24（宽图标用更宽的 viewBox），fill 用黑色，渲染时当遮罩
  const CLOUD = "M17.5 19H7a5 5 0 0 1-.7-9.95A6.5 6.5 0 0 1 18.6 8.1 5.45 5.45 0 0 1 17.5 19z"
  const CLOUD_HI = "M17.5 15H7a4.6 4.6 0 0 1-.6-9.15A6 6 0 0 1 17.9 4.6 5.2 5.2 0 0 1 17.5 15z"
  const SUN = (cx, cy, r, ray) => {
    let d = `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, x1 = cx + Math.cos(a) * (r + 2), y1 = cy + Math.sin(a) * (r + 2)
      const x2 = cx + Math.cos(a) * (r + 2 + ray), y2 = cy + Math.sin(a) * (r + 2 + ray)
      const nx = -Math.sin(a) * 0.9, ny = Math.cos(a) * 0.9
      d += `M${(x1 + nx).toFixed(2)} ${(y1 + ny).toFixed(2)}L${(x2 + nx).toFixed(2)} ${(y2 + ny).toFixed(2)}L${(x2 - nx).toFixed(2)} ${(y2 - ny).toFixed(2)}L${(x1 - nx).toFixed(2)} ${(y1 - ny).toFixed(2)}z`
    }
    return d
  }
  const MOON = "M13.6 2.6a9 9 0 1 0 7.9 13.3A7.6 7.6 0 0 1 13.6 2.6z"
  const STAR = (cx, cy, r) => `M${cx} ${cy - r}L${cx + r * 0.28} ${cy - r * 0.28}L${cx + r} ${cy}L${cx + r * 0.28} ${cy + r * 0.28}L${cx} ${cy + r}L${cx - r * 0.28} ${cy + r * 0.28}L${cx - r} ${cy}L${cx - r * 0.28} ${cy - r * 0.28}z`
  const DROPS = (n, y, len) => Array.from({ length: n }, (_, i) => { const x = 7 + i * (10 / Math.max(1, n - 1)); return `M${x - 1} ${y}h2l-1 ${len}h-.6z` }).join("")
  const RAIN = (n, len) => Array.from({ length: n }, (_, i) => { const x = 7.5 + i * (9 / Math.max(1, n - 1)); return `M${x} 17.2a1 1 0 0 1 2 0v${len}a1 1 0 0 1-2 0z` }).join("")
  const SNOWDOTS = "M8 19.5a1.2 1.2 0 1 0 .01 0zM12 21a1.2 1.2 0 1 0 .01 0zM16 19.5a1.2 1.2 0 1 0 .01 0z"
  const SYMBOLS = {
    "sun.max.fill": { vb: "0 0 24 24", d: SUN(12, 12, 4.6, 3) },
    "moon.stars.fill": { vb: "0 0 24 24", parts: [MOON, STAR(18.2, 4.2, 2.4) + STAR(21.2, 9.2, 1.6)] },
    "cloud.fill": { vb: "0 0 24 22", d: CLOUD },
    // 叠在一起的图标：back 画在云后面，和云之间留一圈缝（照 SF Symbols 的样子），不合并成一个形状
    "cloud.sun.fill": { vb: "0 -1 28 21", back: SUN(20.2, 6.6, 4.2, 2.3), front: CLOUD },
    "cloud.moon.fill": { vb: "0 -1 28 21", back: "M15.55 7.48A5.6 5.6 0 1 0 21.87 0.67A4.7 4.7 0 0 1 15.55 7.48z", front: CLOUD },
    "cloud.rain.fill": { vb: "0 0 24 24", front: CLOUD_HI, d: RAIN(3, 4.2) },
    "cloud.drizzle.fill": { vb: "0 0 24 24", front: CLOUD_HI, d: RAIN(3, 2) },
    "cloud.heavyrain.fill": { vb: "0 0 24 24", front: CLOUD_HI, d: RAIN(4, 5.2) },
    "cloud.bolt.rain.fill": { vb: "0 0 24 24", front: CLOUD_HI, d: "M12.5 15.5l-3 4.5h2.2l-1 3.8 3.6-5h-2.2l1.2-3.3z" + RAIN(2, 3) },
    "cloud.sun.rain.fill": { vb: "0 -2 28 26", back: SUN(20.2, 3.4, 3.6, 2), front: CLOUD_HI, d: RAIN(3, 3.6) },
    "cloud.moon.rain.fill": { vb: "0 -2 28 26", back: "M15.55 5.48A5.6 5.6 0 1 0 21.87 -1.33A4.7 4.7 0 0 1 15.55 5.48z", front: CLOUD_HI, d: RAIN(3, 3.6) },
    "moon.haze.fill": { vb: "0 0 24 24", d: "M10.6 1.6a7.4 7.4 0 1 0 9 9.6A6 6 0 0 1 10.6 1.6z", parts: ["M3 18h18v1.8H3zM6 21.2h12V23H6z"] },
    "cloud.snow.fill": { vb: "0 0 24 24", front: CLOUD_HI, d: SNOWDOTS },
    "cloud.fog.fill": { vb: "0 0 24 24", front: CLOUD_HI, d: "M4 17.5h16v1.8H4zM6 21h12v1.8H6z" },
    "snowflake": { vb: "0 0 24 24", d: [0, 60, 120].map((a) => { const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); const p = (x, y) => `${(12 + x * c - y * s).toFixed(2)} ${(12 + x * s + y * c).toFixed(2)}`; return `M${p(-10, -1)}L${p(10, -1)}L${p(10, 1)}L${p(-10, 1)}z` }).join("") },
    "umbrella.fill": { vb: "0 0 24 24", d: "M12 2.2c-5.3 0-9.6 4-9.9 9.2-.02.4.4.66.75.47 1-.55 2.1-.83 3.2-.83 1.2 0 2.3.3 3.3.9V18a2.1 2.1 0 0 1-4.2 0 .9.9 0 1 0-1.8 0 3.9 3.9 0 0 0 7.8 0v-6.1c1-.6 2.1-.9 3.3-.9 1.1 0 2.2.28 3.2.83.35.19.77-.07.75-.47C21.6 6.2 17.3 2.2 12 2.2z" },
    "wind": { vb: "0 0 24 24", d: "M3 8.2h11.5a2.5 2.5 0 1 0-2.4-3.2l-1.7-.5A4.3 4.3 0 1 1 14.5 10H3zM3 12.2h15.5a3.3 3.3 0 1 1-3.1 4.4l1.7-.6a1.5 1.5 0 1 0 1.4-2H3zM3 16h7v1.8H3z" },
    "sun.haze.fill": { vb: "0 0 24 24", d: SUN(12, 9, 4, 2.4) + "M3 18h18v1.8H3zM6 21.2h12V23H6z" },
    "sun.dust.fill": { vb: "0 0 24 24", d: SUN(12, 9, 4, 2.4) + "M5 18.5a1 1 0 1 0 .01 0zM9 20.5a1 1 0 1 0 .01 0zM13 18.5a1 1 0 1 0 .01 0zM17 20.5a1 1 0 1 0 .01 0z" },
    "exclamationmark.triangle.fill": { vb: "0 0 24 22", d: "M10.3 1.6a2 2 0 0 1 3.4 0l9.6 16.6a2 2 0 0 1-1.7 3H2.4a2 2 0 0 1-1.7-3zM10.8 7v7.4h2.4V7zM12 15.9a1.4 1.4 0 1 0 .01 0z", evenodd: true },
  }
  const MISSING = new Set()
  const SFSymbol = {
    named(name) {
      const s = SYMBOLS[name]
      if (!s) { MISSING.add(name); return null }
      const [, , vw, vh] = s.vb.split(" ").map(Number)
      // 每个部件单独一条 path：同一条 path 里重叠的部分会因为绕向相反被挖空
      let body = ""
      if (s.back) {
        body += `<mask id="gap" maskUnits="userSpaceOnUse" x="-10" y="-10" width="60" height="60"><rect x="-10" y="-10" width="60" height="60" fill="#fff"/><path d="${s.front}" fill="#000" stroke="#000" stroke-width="3.2" stroke-linejoin="round"/></mask>`
        body += `<path d="${s.back}" mask="url(#gap)"/>`
      }
      for (const d of [s.front, ...(s.parts || []), s.d]) if (d) body += `<path ${s.evenodd ? 'fill-rule="evenodd"' : ""} d="${d}"/>`
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${s.vb}" fill="#000">${body}</svg>`
      const img = { kind: "symbol", name, url: "data:image/svg+xml;utf8," + encodeURIComponent(svg), size: new Size(vw, vh) }
      return { image: img, applyFont() {}, applyMediumWeight() {}, applyBoldWeight() {} }
    },
  }

  // ───────── 画图 ─────────
  class Path {
    constructor() { this.ops = [] }
    move(p) { this.ops.push((c) => c.moveTo(p.x, p.y)) }
    addLine(p) { this.ops.push((c) => c.lineTo(p.x, p.y)) }
    addLines(ps) { ps.forEach((p, i) => (i ? this.addLine(p) : this.move(p))) }
    addCurve(p, c1, c2) { this.ops.push((c) => c.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p.x, p.y)) }
    addQuadCurve(p, cp) { this.ops.push((c) => c.quadraticCurveTo(cp.x, cp.y, p.x, p.y)) }
    addRect(r) { this.ops.push((c) => c.rect(r.x, r.y, r.width, r.height)) }
    addEllipse(r) { this.ops.push((c) => { c.moveTo(r.x + r.width, r.y + r.height / 2); c.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, Math.PI * 2) }) }
    addRoundedRect(r, rx) { this.ops.push((c) => c.roundRect(r.x, r.y, r.width, r.height, rx)) }
    closeSubpath() { this.ops.push((c) => c.closePath()) }
  }
  class DrawContext {
    constructor() { this.size = new Size(100, 100); this.opaque = true; this.respectScreenScale = false; this._ops = [] }
    _c() {
      if (!this._canvas) {
        const s = 3
        this._canvas = document.createElement("canvas")
        this._canvas.width = Math.ceil(this.size.width * s)
        this._canvas.height = Math.ceil(this.size.height * s)
        this._ctx = this._canvas.getContext("2d")
        this._ctx.scale(s, s)
        this._path = []
      }
      return this._ctx
    }
    setFillColor(c) { this._c().fillStyle = c.css("light") }
    setStrokeColor(c) { this._c().strokeStyle = c.css("light") }
    setLineWidth(n) { this._c().lineWidth = n }
    addPath(p) { this._c(); this._path.push(p) }
    _apply() { const c = this._c(); c.beginPath(); this._path.forEach((p) => p.ops.forEach((op) => op(c))); this._path = [] }
    fillPath() { this._apply(); this._c().fill() }
    strokePath() { this._apply(); this._c().lineJoin = "round"; this._c().stroke() }
    fillRect(r) { this._c().fillRect(r.x, r.y, r.width, r.height) }
    // 文字：iOS 从矩形顶端开始排，基线在顶端往下一个字体上升高度（霞鹜 975 圆体是 0.928 字号）
    setFont(f) { this._font = f } setTextColor(c) { this._tc = c }
    setTextAlignedCenter() { this._ta = "center" } setTextAlignedLeft() { this._ta = "left" } setTextAlignedRight() { this._ta = "right" }
    drawTextInRect(t, r) {
      const c = this._c(), f = this._font
      c.font = `${f.weight} ${f.size}px ${f.family}`
      c.fillStyle = this._tc ? this._tc.css("light") : "#000"
      c.textBaseline = "alphabetic"
      c.textAlign = this._ta || "left"
      const x = this._ta === "center" ? r.x + r.width / 2 : this._ta === "right" ? r.x + r.width : r.x
      c.save(); c.beginPath(); c.rect(r.x, r.y, r.width, r.height); c.clip()
      c.fillText(t, x, r.y + f.size * 0.928)
      c.restore()
      const w = c.measureText(t).width
      if (w > r.width + 0.5) (this._over ||= []).push(t) // 量的时候用：字比格子宽
    }
    getImage() { this._c(); return { kind: "bitmap", url: this._canvas.toDataURL(), size: new Size(this.size.width, this.size.height), over: this._over } }
  }

  // ───────── 小组件元素树 ─────────
  class Base {
    constructor(type) { this.type = type; this.children = []; this.vertical = type === "widget"; this.align = "top"; this.padding = null }
    addStack() { const s = new Base("stack"); this.children.push(s); return s }
    addText(t) { const x = new WText(t); this.children.push(x); return x }
    addImage(img) { const x = new WImage(img); this.children.push(x); return x }
    addDate(d) { const x = new WText(d.toLocaleTimeString()); this.children.push(x); return x }
    addSpacer(n) { this.children.push({ type: "spacer", n: n == null ? null : n }); return {} }
    setPadding(t, l, b, r) { this.padding = [t, l, b, r] }
    useDefaultPadding() { this.padding = null }
    layoutVertically() { this.vertical = true }
    layoutHorizontally() { this.vertical = false }
    centerAlignContent() { this.align = "center" }
    topAlignContent() { this.align = "top" }
    bottomAlignContent() { this.align = "bottom" }
    setAction(title, options) { this.action = (options && options.id) || "action" }
    addButton(title, o) { this.addText("[" + title + "]") } addRefreshButton(t) { this.addText("[" + t + "]") }
    presentSmall() { return Promise.resolve() } presentMedium() { return Promise.resolve() } presentLarge() { return Promise.resolve() }
  }
  class ListWidget extends Base { constructor() { super("widget"); this.spacing = 0 } }
  class WText {
    constructor(t) { this.type = "text"; this.text = String(t); this.font = Font.systemFont(16); this.textColor = null; this.lineLimit = 0; this.minimumScaleFactor = 1; this.textOpacity = 1; this.align = "left" }
    centerAlignText() { this.align = "center" } leftAlignText() { this.align = "left" } rightAlignText() { this.align = "right" }
    applyRelativeStyle() {} applyTimeStyle() {} applyDateStyle() {}
  }
  class WImage {
    constructor(img) { this.type = "image"; this.img = img; this.imageSize = null; this.tintColor = null; this.imageOpacity = 1; this.resizable = true; this.mode = "fit" }
    centerAlignImage() { this.ialign = "center" } leftAlignImage() { this.ialign = "left" } rightAlignImage() { this.ialign = "right" }
    applyFittingContentMode() { this.mode = "fit" } applyFillingContentMode() { this.mode = "fill" }
  }

  // ───────── 渲染 ─────────
  // 一个节点在某个方向上会不会“撑满”：有可伸缩 spacer，或者里面有撑满的子节点
  function greedy(node, axis) {
    if (node.type === "spacer") return node.n == null
    if (node.type === "image") return axis === "x" && !node.imageSize && node.resizable && node.img.kind === "bitmap"
    if (node.type !== "widget" && node.type !== "stack") return false
    if (node.size && (axis === "x" ? node.size.width : node.size.height) > 0) return false
    const mainAxis = node.vertical ? "y" : "x"
    if (axis === mainAxis && node.children.some((c) => c.type === "spacer" && c.n == null)) return true
    return node.children.some((c) => c.type !== "spacer" && greedy(c, axis))
  }

  function render(widget, opts) {
    const { width, height, mode, showTap } = opts
    const el = document.createElement("div")
    el.className = "w"
    el.style.width = width + "px"
    el.style.height = height + "px"
    el.style.borderRadius = (opts.radius || 22) + "px"
    const pad = widget.padding || [16, 16, 16, 16]
    el.style.padding = pad.map((v) => v + "px").join(" ")
    // 背景按“底色 → 背景图 → 渐变”从下往上叠（渐变盖在图上，Scriptable 社区拿半透明渐变给背景图染色就是这么用的）
    const layers = []
    if (widget.backgroundGradient) {
      const g = widget.backgroundGradient
      const dx = (g.endPoint.x - g.startPoint.x) * width, dy = (g.endPoint.y - g.startPoint.y) * height
      const angle = (Math.atan2(dx, -dy) * 180) / Math.PI
      const locs = g.locations || g.colors.map((_, i) => i / Math.max(1, g.colors.length - 1))
      layers.push(`linear-gradient(${angle}deg, ${g.colors.map((c, i) => `${c.css(mode)} ${locs[i] * 100}%`).join(", ")})`)
    }
    if (widget.backgroundImage) layers.push(`url("${widget.backgroundImage.url}") center / cover no-repeat`)
    layers.push(widget.backgroundColor ? widget.backgroundColor.css(mode) : mode === "dark" ? "#1C1C1E" : "#FFFFFF")
    el.style.background = layers.join(", ")
    const inner = document.createElement("div")
    inner.className = "stack v"
    inner.style.width = "100%"
    inner.style.height = "100%"
    inner.style.alignItems = "flex-start" // 小组件本身也是竖排，靠左
    inner.style.justifyContent = "center"
    el.appendChild(inner)
    renderChildren(widget, inner, true, opts, true)
    if (showTap) el.classList.add("show-tap")
    return el
  }

  // top：小组件本身这一层。Scriptable 里直接加在小组件上的文字和图片占满整行，按各自的对齐方式（默认靠左）摆
  function renderChildren(node, dom, vertical, opts, top) {
    for (const c of node.children) {
      if (c.type === "spacer") {
        const s = document.createElement("div")
        s.className = "sp"
        // SwiftUI 的 Spacer() 默认至少占 8pt（系统间距），不是 0
        if (c.n == null) { s.style.flex = "1 1 0"; s.style[vertical ? "minHeight" : "minWidth"] = "8px" }
        else s.style[vertical ? "height" : "width"] = c.n + "px"
        s.style.flexShrink = c.n == null ? "1" : "0"
        dom.appendChild(s)
        continue
      }
      const child = renderNode(c, opts)
      // 撑满：主轴方向 flex-grow，交叉方向 stretch
      const gx = greedy(c, "x"), gy = greedy(c, "y")
      if (vertical) { if (gy) child.style.flexGrow = "1"; if (gx) child.style.alignSelf = "stretch" }
      else { if (gx) child.style.flexGrow = "1"; if (gy) child.style.alignSelf = "stretch" }
      if (vertical && c.type === "text") child.style.maxWidth = "100%" // 竖排给文字的宽度不超过这一列，放不下就按 minimumScaleFactor 缩
      if (top && c.type === "text") child.style.alignSelf = "stretch"
      if (top && c.type === "image" && !gx) child.style.alignSelf = c.ialign === "center" ? "center" : c.ialign === "right" ? "flex-end" : "flex-start"
      dom.appendChild(child)
    }
  }

  function renderNode(n, opts) {
    const { mode } = opts
    if (n.type === "stack") {
      const d = document.createElement("div")
      d.className = "stack " + (n.vertical ? "v" : "h")
      // Scriptable 实测：竖排里的东西一律靠左，centerAlignContent 只管横排的上下对齐
      d.style.alignItems = n.vertical ? "flex-start" : n.align === "center" ? "center" : n.align === "bottom" ? "flex-end" : "flex-start"
      if (n.padding) d.style.padding = n.padding.map((v) => v + "px").join(" ")
      if (n.size) {
        if (n.size.width > 0) { d.style.width = n.size.width + "px"; d.style.flexShrink = "0" }
        if (n.size.height > 0) { d.style.height = n.size.height + "px" }
      }
      if (n.backgroundColor) d.style.background = n.backgroundColor.css(mode)
      if (n.cornerRadius) d.style.borderRadius = n.cornerRadius + "px"
      if (n.action) { d.classList.add("tap"); d.dataset.action = n.action }
      renderChildren(n, d, n.vertical, opts)
      return d
    }
    if (n.type === "text") {
      const t = document.createElement("div")
      t.className = "t"
      t.textContent = n.text
      t.style.fontFamily = n.font.family
      t.style.fontSize = n.font.size + "px"
      t.style.fontWeight = n.font.weight
      t.style.color = n.textColor ? n.textColor.css(mode) : mode === "dark" ? "#fff" : "#000"
      t.style.opacity = n.textOpacity
      t.style.textAlign = n.align
      if (n.lineLimit === 1) t.classList.add("one")
      t.dataset.minScale = n.minimumScaleFactor || 1
      t.dataset.size = n.font.size
      return t
    }
    if (n.type === "image") {
      const box = document.createElement("div")
      box.className = "img"
      const sz = n.imageSize || n.img.size
      if (!n.imageSize && n.resizable && n.img.kind === "bitmap") {
        // 撑满可用宽度，高度按原图比例
        box.style.alignSelf = "stretch"
        box.style.aspectRatio = `${sz.width} / ${sz.height}`
      } else {
        box.style.width = sz.width + "px"
        box.style.height = sz.height + "px"
      }
      box.style.opacity = n.imageOpacity
      if (n.img.over) box.dataset.over = n.img.over.join("|")
      if (n.tintColor) {
        box.style.background = n.tintColor.css(mode)
        box.style.webkitMaskImage = box.style.maskImage = `url("${n.img.url}")`
        box.style.webkitMaskSize = box.style.maskSize = "100% 100%"
        box.style.webkitMaskRepeat = box.style.maskRepeat = "no-repeat"
      } else {
        box.style.backgroundImage = `url("${n.img.url}")`
        box.style.backgroundSize = "100% 100%"
      }
      return box
    }
    return document.createElement("div")
  }

  // 单行文字放不下：先按 minimumScaleFactor 缩小，再放不下才截断
  function fitText(root) {
    root.querySelectorAll(".t.one").forEach((t) => {
      const base = parseFloat(t.dataset.size), min = parseFloat(t.dataset.minScale) || 1
      // scrollWidth 会取整，差零点几像素也会出省略号，所以用小数宽度比
      const range = document.createRange()
      range.selectNodeContents(t)
      const over = () => range.getBoundingClientRect().width > t.getBoundingClientRect().width + 0.01
      let scale = 1
      while (over() && scale > min) {
        scale = Math.max(min, scale - 0.02)
        t.style.fontSize = base * scale + "px"
      }
      if (scale < 1) t.title = `缩小到 ${Math.round(scale * 100)}%`
      if (over()) t.classList.add("cut")
    })
  }

  window.ScriptableShim = { Size, Point, Rect, Color, Font, LinearGradient, SFSymbol, Path, DrawContext, ListWidget, render, fitText, MISSING }
})()
