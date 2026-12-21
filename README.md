# 下雨吗？（Will It Rain?）

极简 iOS 未来几小时降雨预报小组件，灵感源自经典的「下雨吗？」天气风格——只回答一个问题：**接下来几个小时会不会下雨？**

![下雨吗？小组件预览](./assets/preview.png)

同时提供 **Scriptable** 与 **Scripting** 两个版本，按你手机上安装的软件任选其一即可，无需硬编码密钥（均通过 App 内设置页安全存入 iOS 钥匙串 Keychain）。

---

## 功能特性

- **极简直觉**：一个天气图标 + 一句大字结论 + 一句带具体时间/概率的副标题 + 底部地点与温度；文案按小时轮换，支持中文 / English / 跟随系统。
- **多数据源自适应**：
  - **和风天气（国内推荐）**：国内支持分钟级降水（精确到“大约 X 分钟后开始/停雨”）与气象预警，免费额度充裕。
  - **彩云天气**：支持“附近雨区在 X 公里外”的周边降水提示。
  - **Apple 天气（Scripting 版内置，零配置 / 全球通用）**：未填密钥时开箱即用，出国或选择中国大陆以外地点时自动无感切换，国内接口异常时自动兜底。
- **动态氛围与矢量插画**：晴、阴、雨、雪、雾霾、黄昏、夜晚自动切换背景与矢量插画，完美适配深浅色模式。
- **多地点管理**：支持自动定位、搜索城市/区县、保存“家 / 公司”等常用地点。
- **快下雨提醒**：检测到未来 30 分钟内即将下雨时自动推送提醒（支持夜间免打扰与冷却防刷屏）。

### 两个版本对比

| 特性 | Scriptable 版（[`下雨吗.js`](./下雨吗.js)） | Scripting 版（[`scripting/scripts/下雨吗`](./scripting/scripts/下雨吗)） |
| --- | --- | --- |
| 所需 App | [Scriptable](https://apps.apple.com/app/scriptable/id1405459188)（免费） | [Scripting](https://apps.apple.com/app/scripting/id6479691128)（原生 SwiftUI） |
| 安装形式 | 单文件 `.js` | 文件夹（TSX + SwiftUI） |
| 数据源 | 和风 / 彩云 | 和风 / 彩云 + **Apple 天气（零配置 & 海外自动切换）** |
| 桌面点击刷新 | 支持 | 支持（原生 AppIntent） |
| 桌面原地切换地点 | 通过小组件 Parameter 指定 | 点击顶部地名直接原地循环切换 |
| 设置界面 | 原生 Alert 菜单 | 原生 SwiftUI 设置页 + 实时预览 + 地图点选地点 |
| 灵动岛 & 锁屏实时活动 | — | 支持降雨倒计时 Live Activity |
| 云端自动推送 / 远程唤醒灵动岛 | — | 可选配合 [`worker/`](./worker) 部署 |

---

## 快速安装

### 方式 A：使用 Scriptable

1. 下载单文件脚本：[`下雨吗.js`](https://raw.githubusercontent.com/Trovoy/will-it-rain/main/%E4%B8%8B%E9%9B%A8%E5%90%97.js)（右键另存为，或在手机上直接打开后复制全文）。
2. 将 `下雨吗.js` 放入 **iCloud Drive → `Scriptable/`** 文件夹（或在 Scriptable App 内右上角 `+` 新建脚本并粘贴代码，命名为 `下雨吗`）。
3. 在 Scriptable App 内运行一次脚本 → 选择 **「数据源 / 密钥」**，填入和风天气或彩云天气的 API 密钥。
4. 返回主屏幕 → 长按空白处添加 **Scriptable** 小组件 → 长按编辑小组件 → `Script` 选择 **「下雨吗」**。
   - 可选：在 `Parameter` 栏填写已保存的地点名（如 `家`）或坐标 `经度,纬度,名称`（如 `121.4737,31.2304,人民广场`），即可为不同小组件固定不同地点。
   - 可选字体：脚本默认优先使用「霞鹜 975 圆体」（[lxgw/975Yuan](https://github.com/lxgw/975Yuan/releases)），未安装时自动回退为系统字体。

### 方式 B：使用 Scripting（推荐，支持原生 SwiftUI 与灵动岛）

1. 获取脚本文件夹（任选其一）：
   - 前往本仓库 [Releases](https://github.com/Trovoy/will-it-rain/releases) 下载 `下雨吗-scripting.zip` 并解压，得到 `下雨吗` 文件夹；
   - 或克隆仓库后取出 [`scripting/scripts/下雨吗`](./scripting/scripts/下雨吗) 文件夹。
2. 将整个 `下雨吗` 文件夹复制到 **iCloud Drive → `Scripting/scripts/`** 目录下（也可用 Scripting 的「开发服务器」或官方 VS Code 插件同步）。
3. 打开 **Scripting** App → 在脚本列表里点开 **「下雨吗」** 运行一次即可**开箱即用**（默认未填密钥时自动使用系统内置 Apple 天气兜底；如需国内分钟级降水曲线与预警，可在设置页填入和风或彩云密钥并点击「检测密钥并保存」）。
4. 返回主屏幕 → 添加 **Scripting** 小组件 → 长按编辑小组件 → 选择脚本 **「下雨吗」**。

> 更多 Scripting 版细节见 [`scripting/README.md`](./scripting/README.md)。

---

## 获取天气 API 密钥（可选 / 按需配置）

> **Scripting 版**已内置 **Apple 天气（WeatherKit）** 兜底：不填任何密钥也能直接使用，出国或选择海外地点时会自动无感切换。如果你主要在国内使用，推荐配置和风天气以获得更精确的分钟级降雨曲线与气象预警；**Scriptable 版**则需配置和风或彩云密钥二选一。

所有密钥仅保存在你手机本地的 iOS 钥匙串（Keychain）中，不会上传到任何第三方服务器。

### 1. 和风天气（推荐）
1. 注册并登录 [和风天气控制台](https://console.qweather.com/)。
2. 在 **设置** 中找到你的专属 **API Host**（形如 `abc123.re.qweatherapi.com`）。
3. 在 **项目管理** 中创建一个项目与凭据（选择 **API KEY** 认证），复制 **API Key**。
4. 将 `API Host` 和 `API Key` 填入小组件设置即可。

### 2. 彩云天气
1. 登录 [彩云科技开发者平台](https://dashboard.caiyunapp.com/) 创建应用并获取 **Token**。
2. 在小组件设置中切换数据源为「彩云天气」并填入 Token 即可。

---

## 可选组件

### 1. Cloudflare Worker 全自动降雨推送（[`worker/`](./worker)）
适用于 Scripting 版：免费部署到 Cloudflare Workers，每 10 分钟检测一次分钟级降水，快下雨时自动推送通知或远程唤醒手机灵动岛。详细部署步骤见 [`worker/README.md`](./worker/README.md)。

### 2. 电脑端预览与排版体检工具（[`dev/`](./dev)）
适用于修改 Scriptable 版 UI 时的本地实时预览、多尺寸对照与排版居中体检。使用说明见 [`dev/说明.md`](./dev/说明.md)。

---

## 目录结构

```text
.
├── 下雨吗.js                   # Scriptable 单文件完整版
├── scripting/                  # Scripting App 版（TSX + SwiftUI + 灵动岛）
│   ├── scripts/下雨吗/         # 直接复制到 iCloud Drive/Scripting/scripts/
│   └── README.md
├── worker/                     # 可选：Cloudflare Worker 自动降雨推送
│   ├── src/index.ts
│   ├── wrangler.toml.example
│   └── README.md
├── dev/                        # 可选：Scriptable 电脑端预览与排版体检工具
└── LICENSE                     # MIT
```

## License

[MIT](./LICENSE)
