/**
 * 下雨吗？—— Cloudflare Worker 全自动降雨监测 & Scripting 远程推送
 *
 * 定时任务（每 10 分钟）查询和风 / 彩云分钟级降水：
 *   - 检测到 LEAD_MINUTES（默认 30 分钟）内即将下雨时：
 *     1. 若已配置 START_TARGET_ID + TEMPLATE_VERSION，调用 Scripting 远程启动灵动岛；
 *     2. 同时/或回退发送 https://push.scripting.fun/push 推送通知。
 *
 * 敏感密钥全部通过 `wrangler secret put` 加密注入，不写入代码或 wrangler.toml：
 *   - SCRIPTING_PUSH_KEY（Scripting 远程推送仅发送密钥 / API Key）
 *   - QWEATHER_HOST / QWEATHER_KEY（和风天气）
 *   - CAIYUN_TOKEN（彩云天气，若 PROVIDER = caiyun）
 *   - START_TARGET_ID / TEMPLATE_VERSION（可选，手机端“注册云端远程启动模板”获取）
 *   - ADMIN_SECRET（可选，用于保护 /test 和 /check 手动调试接口）
 */

export interface Env {
  PROVIDER?: string
  PLACE_NAME?: string
  LNG?: string
  LAT?: string
  LEAD_MINUTES?: string
  QUIET_FROM?: string
  QUIET_TO?: string
  COOLDOWN_HOURS?: string
  PUSH_BASE_URL?: string

  // Secrets（通过 wrangler secret put 设置）
  SCRIPTING_PUSH_KEY: string
  /** 远程启动灵动岛专用的受限发送密钥（在 Scripting 远程更新页面对目标创建，或在 /sender-keys 创建） */
  REMOTE_SENDER_KEY?: string
  QWEATHER_HOST?: string
  QWEATHER_KEY?: string
  CAIYUN_TOKEN?: string
  START_TARGET_ID?: string
  TEMPLATE_VERSION?: string
  ADMIN_SECRET?: string

  // 可选 KV（用于 3 小时冷却防重复推送）
  RAIN_KV?: {
    get(key: string): Promise<string | null>
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  }
}

const MIN_T = { light: 0.08, moderate: 3.44, heavy: 11.33, storm: 51.3 }
const COOLDOWN_KV_KEY = "last_rain_push_ts"

interface RainCheck {
  temp: number
  snow: boolean
  /** 距开始下雨的分钟数（0 表示正在下，null 表示未来 2 小时不下） */
  startMin: number | null
  /** 正在下时距停雨的分钟数 */
  stopMin: number | null
  curve: number[]
}

function curveLevel(v: number): number {
  const T = [0, MIN_T.light, MIN_T.moderate, MIN_T.heavy, MIN_T.storm]
  if (v < MIN_T.light) return 0
  for (let i = 1; i < T.length - 1; i++) {
    if (v < T[i + 1]) return 0.3 + (0.7 * (i - 1 + (v - T[i]) / (T[i + 1] - T[i]))) / 3
  }
  return 1
}

function sampleCurve(m: number[], bins = 20): number[] {
  const raw = m.slice(0, 120).map(curveLevel)
  const n = raw.length
  if (!n) return []
  const R = 8
  const smooth = raw.map((_, i) => {
    let sum = 0
    let wsum = 0
    for (let j = i - R; j <= i + R; j++) {
      const v = raw[Math.min(n - 1, Math.max(0, j))]
      const wt = R + 1 - Math.abs(i - j)
      sum += v * wt
      wsum += wt
    }
    return sum / wsum
  })
  return Array.from({ length: bins }, (_, i) => {
    const idx = Math.min(n - 1, Math.round((i / (bins - 1)) * (n - 1)))
    return +smooth[idx].toFixed(3)
  })
}

async function fetchJsonSafe(url: string, init?: RequestInit): Promise<{ status: number; ok: boolean; json: any; text: string }> {
  const res = await fetch(url, { ...(init || {}), signal: AbortSignal.timeout(10000) })
  const text = await res.text()
  let json: any = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  return { status: res.status, ok: res.ok, json, text }
}

async function fetchQWeatherMinutely(env: Env, lng: number, lat: number): Promise<RainCheck> {
  const host = (env.QWEATHER_HOST || "").trim().replace(/^https?:\/\//, "").replace(/[\/?#].*$/, "")
  const key = (env.QWEATHER_KEY || "").trim()
  if (!host || !key) throw new Error("缺少 QWEATHER_HOST 或 QWEATHER_KEY")

  const headers = { "X-QW-Api-Key": key }
  const [curRes, minRes] = await Promise.all([
    fetchJsonSafe(`https://${host}/weather/v1/current/${lat.toFixed(2)}/${lng.toFixed(2)}?lang=zh`, { headers }),
    fetchJsonSafe(`https://${host}/v7/minutely/5m?location=${lng.toFixed(2)},${lat.toFixed(2)}&lang=zh`, { headers }),
  ])
  const cur = curRes.json
  const min = minRes.json
  if (curRes.status >= 400 || !cur || cur?.error) throw new Error(`和风实况失败：HTTP ${curRes.status}`)
  if (minRes.status >= 400 || !min || min?.error || (min?.code && min.code !== "200")) {
    throw new Error(`和风分钟级失败：HTTP ${minRes.status}${min?.code ? ` (code ${min.code})` : ""}`)
  }

  const temp = parseFloat(cur?.temperature?.value ?? "0") || 0
  const pts: any[] = Array.isArray(min?.minutely) ? min.minutely.slice(0, 24) : []
  const m2h: number[] = []
  let snow = false
  for (const p of pts) {
    const v = (parseFloat(p.precip) || 0) * 12
    for (let k = 0; k < 5; k++) m2h.push(v)
    if (p.type === "snow" && v > 0) snow = true
  }
  return analyzeMinutely(m2h, temp, snow)
}

async function fetchCaiyunMinutely(env: Env, lng: number, lat: number): Promise<RainCheck> {
  const token = (env.CAIYUN_TOKEN || "").trim()
  if (!token) throw new Error("缺少 CAIYUN_TOKEN")
  const res = await fetchJsonSafe(
    `https://api.caiyunapp.com/v2.6/${token}/${lng.toFixed(4)},${lat.toFixed(4)}/weather?dailysteps=1&hourlysteps=6&unit=metric:v2&lang=zh_CN`
  )
  const data = res.json
  if (res.status >= 400 || data?.status !== "ok" || !data?.result) {
    throw new Error(`彩云请求失败：${data?.error || data?.status || `HTTP ${res.status}`}`)
  }
  const r = data.result
  const temp = Number(r.realtime?.temperature ?? 0)
  const sky = String(r.realtime?.skycon || "")
  const nextHourlySnow = Array.isArray(r.hourly?.skycon)
    ? r.hourly.skycon.slice(0, 2).some((h: any) => /SNOW/.test(String(h?.value || "")))
    : false
  const snow = /SNOW/.test(sky) || nextHourlySnow
  const m2h: number[] = Array.isArray(r.minutely?.precipitation_2h) ? r.minutely.precipitation_2h.slice(0, 120) : []
  return analyzeMinutely(m2h, temp, snow)
}

function analyzeMinutely(m2h: number[], temp: number, snow: boolean): RainCheck {
  if (m2h.length < 30) return { temp, snow, startMin: null, stopMin: null, curve: [] }
  const curve = sampleCurve(m2h, 20)
  if (m2h[0] >= MIN_T.light) {
    const stopIdx = m2h.findIndex((x) => x < MIN_T.light)
    return { temp, snow, startMin: 0, stopMin: stopIdx > 0 ? stopIdx : null, curve }
  }
  const startIdx = m2h.findIndex((x) => x >= MIN_T.light)
  return { temp, snow, startMin: startIdx >= 0 ? Math.max(1, startIdx) : null, stopMin: null, curve }
}

function beijingHour(): number {
  return (new Date().getUTCHours() + 8) % 24
}

function isQuietHours(env: Env): boolean {
  const from = parseInt(env.QUIET_FROM || "23", 10)
  const to = parseInt(env.QUIET_TO || "7", 10)
  const h = beijingHour()
  return from > to ? h >= from || h < to : h >= from && h < to
}

async function sendNotificationPush(env: Env, title: string, body: string): Promise<{ ok: boolean; status: number; text: string }> {
  const base = (env.PUSH_BASE_URL || "https://push.scripting.fun").replace(/\/+$/, "")
  const res = await fetch(`${base}/push`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.SCRIPTING_PUSH_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title, body }),
  })
  return { ok: res.ok, status: res.status, text: await res.text() }
}

async function sendRemoteStartLiveActivity(
  env: Env,
  state: Record<string, unknown>,
  alert: { title: string; body: string },
  idempotencyKey?: string
): Promise<{ ok: boolean; status: number; text: string } | null> {
  if (!env.START_TARGET_ID || !env.TEMPLATE_VERSION) return null
  const senderKey = (env.REMOTE_SENDER_KEY || env.SCRIPTING_PUSH_KEY || "").trim()
  if (!senderKey) return null
  const base = (env.PUSH_BASE_URL || "https://push.scripting.fun").replace(/\/+$/, "")
  const url = `${base}/v1/remote-updates/start-targets/${encodeURIComponent(env.START_TARGET_ID)}/start`
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${senderKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      template_version: env.TEMPLATE_VERSION,
      state,
      alert,
      idempotency_key: idempotencyKey || `rain-${crypto.randomUUID()}`,
    }),
    signal: AbortSignal.timeout(10000),
  })
  return { ok: res.ok, status: res.status, text: await res.text() }
}

async function runCheck(env: Env, options?: { dry?: boolean; ignoreQuiet?: boolean }) {
  const provider = env.PROVIDER === "caiyun" ? "caiyun" : "qweather"
  const place = env.PLACE_NAME || "当前位置"
  const lng = parseFloat(env.LNG || "121.4737")
  const lat = parseFloat(env.LAT || "31.2304")
  const leadMax = parseInt(env.LEAD_MINUTES || "30", 10)
  const cooldownHours = parseInt(env.COOLDOWN_HOURS || "3", 10)

  if (!options?.ignoreQuiet && isQuietHours(env)) {
    return { skipped: "quiet_hours", beijingHour: beijingHour() }
  }

  const check = provider === "caiyun" ? await fetchCaiyunMinutely(env, lng, lat) : await fetchQWeatherMinutely(env, lng, lat)
  const shouldNotify = check.startMin !== null && check.startMin > 0 && check.startMin <= leadMax

  if (!shouldNotify) {
    return { notified: false, reason: "no_imminent_rain", check }
  }

  if (!options?.dry && env.RAIN_KV) {
    const lastTs = parseInt((await env.RAIN_KV.get(COOLDOWN_KV_KEY)) || "0", 10)
    if (lastTs && Date.now() - lastTs < cooldownHours * 3600 * 1000) {
      return { notified: false, reason: "cooldown", check }
    }
  }

  const mins = check.startMin!
  const title = check.snow ? "快下雪啦" : "快下雨啦"
  const body = `${place}大约 ${mins} 分钟后开始下${check.snow ? "雪" : "雨"}，出门记得带伞～`

  if (options?.dry) {
    return { notified: false, dry: true, title, body, check }
  }

  const now = Date.now()
  const state = {
    place,
    title: check.snow ? "快下雪啦" : "一会会下雨",
    sub: `大约 ${mins} 分钟后开始`,
    icon: check.snow ? "snowflake" : "umbrella.fill",
    startTime: now,
    targetTime: now + mins * 60000,
    mode: "start",
    snow: check.snow,
    temp: check.temp,
    curve: check.curve,
  }

  // 按冷却时间桶生成幂等键，即使未绑定 KV 也能减少同一场雨重复唤醒灵动岛
  const bucket = Math.floor(now / (Math.max(1, cooldownHours) * 3600 * 1000))
  const idempKey = `rain-${env.START_TARGET_ID || "default"}-${bucket}`
  const liveRes = await sendRemoteStartLiveActivity(env, state, { title, body }, idempKey)
  // 如果未配置远程启动或远程启动失败，自动回退发送标准推送通知
  const pushRes = !liveRes || !liveRes.ok ? await sendNotificationPush(env, title, body) : null

  if ((liveRes?.ok || pushRes?.ok) && env.RAIN_KV) {
    await env.RAIN_KV.put(COOLDOWN_KV_KEY, String(Date.now()), { expirationTtl: cooldownHours * 3600 })
  }

  return { notified: Boolean(liveRes?.ok || pushRes?.ok), liveRes, pushRes, check }
}

export default {
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    await runCheck(env)
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === "/health") {
      return Response.json({ ok: true, time: new Date().toISOString(), beijingHour: beijingHour() })
    }

    if (!env.ADMIN_SECRET) {
      return Response.json({ error: "ADMIN_SECRET not configured" }, { status: 403 })
    }
    const authHeader = request.headers.get("Authorization") || ""
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : ""
    const provided = bearer || url.searchParams.get("secret") || ""
    if (provided !== env.ADMIN_SECRET) {
      return Response.json({ error: "unauthorized" }, { status: 401 })
    }

    if (url.pathname === "/test") {
      try {
        const place = env.PLACE_NAME || "上海市"
        const now = Date.now()
        const demoCurve = Array.from({ length: 20 }, (_, i) => (i < 4 ? 0 : +(0.25 + (i - 4) * 0.045).toFixed(3)))
        const liveRes = await sendRemoteStartLiveActivity(
          env,
          {
            place,
            title: "一会会下雨",
            sub: "大约 20 分钟后开始",
            icon: "umbrella.fill",
            startTime: now,
            targetTime: now + 20 * 60000,
            mode: "start",
            snow: false,
            temp: 9,
            curve: demoCurve,
          },
          { title: "下雨吗 · 测试推送", body: `${place}大约 20 分钟后开始下雨，远程推送链路已通！` }
        )
        const pushRes = await sendNotificationPush(env, "下雨吗 · 测试推送", `${place}远程推送链路已通！`)
        return Response.json({ liveRes, pushRes })
      } catch (e) {
        return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 })
      }
    }

    if (url.pathname === "/check") {
      try {
        const dry = url.searchParams.get("dry") === "1"
        const ignoreQuiet = url.searchParams.get("force") === "1"
        const res = await runCheck(env, { dry, ignoreQuiet })
        return Response.json(res)
      } catch (e) {
        return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 })
      }
    }

    return Response.json({
      service: "rain-push-worker",
      endpoints: ["/health", "/check?dry=1", "/test"],
    })
  },
}
