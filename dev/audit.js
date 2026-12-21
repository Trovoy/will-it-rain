// 体检：把所有尺寸、屏幕宽度、语言、时间制、地名长短、演示天气组合都画一遍，逐个量
// 左右居中、有没有超出边距、上下边距是否一样、上下留白是否对称、有没有挤在一起、文字有没有被截断或缩小
// 用法：测试页点「体检」，或在控制台运行 await audit()
;(function () {
  const r1 = (v) => Math.round(v * 10) / 10

  // 一段文字真正占的位置（文字框可能比字宽，比如占满整行再居中的文字）
  function box(el) {
    if (el.classList.contains("t")) {
      const rg = document.createRange()
      rg.selectNodeContents(el)
      const b = rg.getBoundingClientRect()
      if (!el.textContent.trim()) return null
      return b
    }
    const b = el.getBoundingClientRect()
    return b.width && b.height ? b : null
  }
  function union(els) {
    let L = Infinity, R = -Infinity, T = Infinity, B = -Infinity
    for (const e of els) {
      const b = box(e)
      if (!b) continue
      L = Math.min(L, b.left); R = Math.max(R, b.right); T = Math.min(T, b.top); B = Math.max(B, b.bottom)
    }
    return L === Infinity ? null : { left: L, right: R, top: T, bottom: B }
  }
  // 一行一行拆开：竖排的容器（点击区、居中列）继续往里拆
  function rows(container) {
    const out = []
    for (const c of container.children) {
      if (c.classList.contains("sp")) continue
      if (c.classList.contains("stack") && c.classList.contains("v")) { out.push(...rows(c)); continue }
      const leaves = c.matches(".t,.img") ? [c] : [...c.querySelectorAll(".t,.img")]
      const u = union(leaves)
      if (u) out.push({ el: c, b: u, name: leaves.map((l) => (l.classList.contains("t") ? l.textContent.trim() : "图")).filter(Boolean).slice(0, 3).join("+") })
    }
    return out
  }

  function check(w, size) {
    const issues = []
    const wr = w.getBoundingClientRect()
    const cs = getComputedStyle(w)
    const L = wr.left + parseFloat(cs.paddingLeft), R = wr.right - parseFloat(cs.paddingRight)
    const T = wr.top + parseFloat(cs.paddingTop), B = wr.bottom - parseFloat(cs.paddingBottom)
    const rs = rows(w.firstElementChild)
    for (const r of rs) {
      const off = (r.b.left - L - (R - r.b.right)) / 2
      if (Math.abs(off) > 1) issues.push(`左右没居中：「${r.name}」偏${off > 0 ? "右" : "左"} ${r1(Math.abs(off))}`)
      if (r.b.left < L - 0.5 || r.b.right > R + 0.5) issues.push(`超出左右边距：「${r.name}」`)
      if (r.b.top < T - 0.5 || r.b.bottom > B + 0.5) issues.push(`超出上下边距：「${r.name}」`)
    }
    w.querySelectorAll(".t.cut").forEach((t) => issues.push(`文字被截断：「${t.textContent}」`))
    w.querySelectorAll(".img[data-over]").forEach((i) => issues.push(`画进图里的字比格子宽：「${i.dataset.over}」`))
    w.querySelectorAll(".t[title]").forEach((t) => { const m = t.title.match(/(\d+)%/); if (m && +m[1] < 85) issues.push(`文字缩得太小（${m[1]}%）：「${t.textContent}」`) })
    // 弹性空白被压到最小 8pt，说明内容挤满了
    w.querySelectorAll(".sp").forEach((s) => {
      if (!s.style.flex) return
      const b = s.getBoundingClientRect()
      const v = s.parentElement.classList.contains("v")
      if ((v ? b.height : b.width) <= 8.5) issues.push(`挤满了：${v ? "上下" : "左右"}弹性空白只剩最小值`)
    })
    if (rs.length >= 2) {
      const top = rs[0].b.top - wr.top, bottom = wr.bottom - rs[rs.length - 1].b.bottom
      if (Math.abs(top - bottom) > 2) issues.push(`上下边距不一样：上 ${r1(top)} 下 ${r1(bottom)}`)
    }
    // 小号、中号：中间那块上下两段弹性空白要一样长（一样长才是在页眉页脚之间居中）
    if (size !== "large") {
      const sps = [...w.firstElementChild.children].filter((s) => s.classList.contains("sp") && s.style.flex).map((s) => s.getBoundingClientRect().height)
      if (sps.length === 2 && Math.abs(sps[0] - sps[1]) > 1) issues.push(`中间没上下居中：上留 ${r1(sps[0])} 下留 ${r1(sps[1])}`)
    }
    return issues
  }

  window.audit = async function (opt = {}) {
    const sizes = opt.sizes || ["small", "medium", "large"]
    const devices = opt.devices || Object.keys(SIZES).map(Number)
    const langs = opt.langs || ["zh", "en"]
    const clocks = opt.clocks || ["24", "12"]
    const places = opt.places || { zh: ["", "乌鲁木齐市"], en: ["", "Shijiazhuang"] }
    const keep = { clock: $("clock").value, place: $("place").value }
    const stage = document.createElement("div")
    stage.style.cssText = "position:absolute;left:-6000px;top:0;width:1200px"
    document.body.appendChild(stage)
    const code = patch(state.src)
    const found = new Map() // 问题 → 在哪些组合出现
    let n = 0
    for (const size of sizes) for (const device of devices) for (const lang of langs) for (const clock of clocks) for (const place of places[lang]) {
      $("clock").value = clock
      $("place").value = place
      const [w, h] = SIZES[device][size]
      const first = await runScript(code, { demo: "clear", night: null, lang, family: size, device })
      for (const key of Object.keys(first.demos || {})) {
        for (const night of [false, true]) {
          const r = await runScript(code, { demo: key, night, lang, family: size, device })
          stage.innerHTML = ""
          const el = S.render(r.widget, { width: w, height: h, mode: "light", radius: 22 })
          stage.appendChild(el)
          S.fitText(stage)
          n++
          for (const msg of check(el, size)) {
            const where = `${{ small: "小号", medium: "中号", large: "大号" }[size]} ${device} ${lang} ${clock}时制${place ? " 长地名" : ""} · ${first.demos[key].label}${night ? " 夜" : ""}`
            if (!found.has(msg)) found.set(msg, [])
            found.get(msg).push(where)
          }
        }
      }
    }
    stage.remove()
    $("clock").value = keep.clock
    $("place").value = keep.place
    return { 画了: n, 问题: [...found].map(([msg, where]) => ({ 问题: msg, 次数: where.length, 例子: where.slice(0, 3) })) }
  }

  addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("audit")
    if (!btn) return
    btn.addEventListener("click", async () => {
      const st = document.getElementById("status")
      st.textContent = "体检中…"
      await document.fonts.ready
      const res = await window.audit()
      const box = document.createElement("pre")
      box.className = "err-box"
      box.style.whiteSpace = "pre-wrap"
      box.textContent = `体检：画了 ${res.画了} 个，` + (res.问题.length ? `发现 ${res.问题.length} 类问题\n\n` + res.问题.map((p) => `· ${p.问题}（${p.次数} 处）\n    例：${p.例子.join("；")}`).join("\n") : "没发现问题")
      const out = document.getElementById("out")
      out.prepend(box)
      st.textContent = "体检完成"
    })
  })
})()
