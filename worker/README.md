# 下雨吗 · Cloudflare Worker 全自动降雨推送

免费跑在 Cloudflare Workers 上的定时监测脚本：每 10 分钟查询一次和风 / 彩云分钟级降水预报，检测到未来 30 分钟内即将下雨时，自动向 Scripting 手机端发送推送（支持远程唤醒灵动岛 + 通知兜底）。

## 4 步部署（全程免费，约 3 分钟）

### 第 1 步：创建配置并改一下地点坐标
在 `worker/` 目录复制一份配置模板：
```bash
cp wrangler.toml.example wrangler.toml
```
打开 `wrangler.toml`，把 `PLACE_NAME`、`LNG`、`LAT`、`PROVIDER` 改成你常驻地点的名称与坐标（默认示例为上海人民广场 + 和风天气）。

### 第 2 步：登录 Cloudflare 并安装依赖
在 `worker/` 目录执行：
```bash
npm install
npx wrangler login
```

### 第 3 步：安全写入密钥（不会暴露在代码里）
> 建议先在手机 Scripting → 更多 → 远程推送里点 **「创建仅发送密钥」**，专门给云端 Worker 用，随时可单独撤销。

```bash
# 必填：Scripting 远程推送密钥
npx wrangler secret put SCRIPTING_PUSH_KEY

# 如果用和风天气（默认）：
npx wrangler secret put QWEATHER_HOST
npx wrangler secret put QWEATHER_KEY

# 如果用彩云天气：
# npx wrangler secret put CAIYUN_TOKEN

# 必填（保护 /test 和 /check 接口；未设置时这两个接口会拒绝访问）：
npx wrangler secret put ADMIN_SECRET

# 可选（开启远程唤醒灵动岛）：
# 在手机「下雨吗」设置页点“注册云端远程启动模板”后，填入复制出的两项，并配置远程更新专用发送密钥：
# npx wrangler secret put START_TARGET_ID
# npx wrangler secret put TEMPLATE_VERSION
# npx wrangler secret put REMOTE_SENDER_KEY
```

*(推荐同时建一个免费 KV 记录 3 小时防重复冷却：`npx wrangler kv namespace create RAIN_KV`，把返回的 `id` 填进 `wrangler.toml` 并取消注释。)*

### 第 4 步：一键部署 & 测试
```bash
npm run deploy
```

部署完成后会得到一个 `https://rain-push-worker.<你的子域>.workers.dev` 地址，支持通过请求头 `Authorization: Bearer <ADMIN_SECRET>` 或 `?secret=<ADMIN_SECRET>` 鉴权：
- `.../health` — 检查服务是否在线
- `.../test?secret=你的口令` — 立刻发一条测试推送到手机
- `.../check?dry=1&secret=你的口令` — 立即试跑一次天气判断（只看结果不推送；加 `&force=1` 可忽略免打扰时段）
