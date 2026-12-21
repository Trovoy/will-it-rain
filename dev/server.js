// 本地测试服务器：node dev/server.js，然后打开 http://localhost:8787
// 只监听本机，不对局域网开放。脚本文件一保存，页面自动重画。
const http = require("http")
const fs = require("fs")
const path = require("path")

const PORT = Number(process.env.PORT) || 8787
const DEV = __dirname
const SCRIPT = path.join(DEV, "..", "下雨吗.js")
const FONTS = path.join(DEV, "fonts")

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".ttf": "font/ttf", ".otf": "font/otf", ".woff": "font/woff", ".woff2": "font/woff2" }

function send(res, code, body, type) {
  res.writeHead(code, { "Content-Type": type || "text/plain; charset=utf-8", "Cache-Control": "no-store" })
  res.end(body)
}

function sendFile(res, file) {
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, "not found")
    send(res, 200, buf, TYPES[path.extname(file).toLowerCase()] || "application/octet-stream")
  })
}

const clients = new Set()
let timer = null
// 小组件脚本变了：页面重新读脚本再画；测试页自己的文件变了：整页刷新
function notify(event) {
  clearTimeout(timer)
  timer = setTimeout(() => { for (const c of clients) c.write(`event: ${event}\ndata: 1\n\n`) }, 120)
}
fs.watch(SCRIPT, () => notify("change"))
fs.watch(DEV, (ev, name) => { if (name && /\.(js|html)$/.test(name) && name !== "server.js") notify("reload") })

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost")
  const p = decodeURIComponent(url.pathname)
  if (p === "/" || p === "/index.html") return sendFile(res, path.join(DEV, "index.html"))
  if (p === "/shim.js") return sendFile(res, path.join(DEV, "shim.js"))
  if (p === "/audit.js") return sendFile(res, path.join(DEV, "audit.js"))
  if (p === "/script") return sendFile(res, SCRIPT)
  if (p === "/fonts.json") {
    let list = []
    try { list = fs.readdirSync(FONTS).filter((f) => /\.(ttf|otf|woff2?)$/i.test(f)) } catch (e) {}
    return send(res, 200, JSON.stringify(list), TYPES[".json"])
  }
  if (p.startsWith("/fonts/")) {
    const file = path.join(FONTS, path.basename(p))
    return sendFile(res, file)
  }
  if (p === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" })
    res.write(": hi\n\n")
    clients.add(res)
    req.on("close", () => clients.delete(res))
    return
  }
  send(res, 404, "not found")
})

server.listen(PORT, "127.0.0.1", () => {
  console.log(`下雨吗 本地测试：http://localhost:${PORT}`)
  console.log(`监视 ${SCRIPT}，保存后页面自动刷新`)
})
