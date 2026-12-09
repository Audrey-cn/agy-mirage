<div align="center">

# 🌌 Mirage (`agy-mirage`)

**Universal GenAI Gateway &amp; Capability Completion Control Deck for Antigravity Desktop / CLI**  
*为 Antigravity 打造的全协议本地大模型网关、原生能力补齐引擎与零残留热切控制台*

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/Audrey-cn/agy-mirage?color=0ea5e9)](https://github.com/Audrey-cn/agy-mirage/releases)
[![Platforms](https://img.shields.io/badge/Platforms-macOS%20%7C%20Windows%20%7C%20Linux-10b981.svg)](https://github.com/Audrey-cn/agy-mirage/releases)
[![CI](https://github.com/Audrey-cn/agy-mirage/actions/workflows/ci.yml/badge.svg)](./.github/workflows/ci.yml)
[![Node](https://img.shields.io/badge/Node-%3E%3D22-6366f1.svg)](./package.json)

**简体中文** · [English](./README_EN.md) · [贡献指南 / Contributing](./CONTRIBUTING.md) · [下载三端安装包](https://github.com/Audrey-cn/agy-mirage/releases)

<br />

<img src="./docs/assets/preview-routing-dark.png" alt="Mirage · 模型路由" width="880" />

<sub><i>深色中文工作区 · 截图使用本机测试数据</i></sub>

</div>

---

## 为什么需要 Mirage？

直接把第三方 OpenAI / Anthropic 兼容端点填进 Antigravity 自定义网关时，几乎立刻会撞上 7 类深水坑。Mirage 在本机环回地址（`127.0.0.1:18765`）架起一层**零遥测、全协议自愈的本地网关**，把第三方模型补齐到接近官方原生模型的完整体验：

| 痛点场景 | 直连第三方 API 现状 | Mirage 接管后 |
| :--- | :--- | :--- |
| **原生 `search_web` 联网搜索** | 非 Gemini 模型直接报错或无返回 | **4 级联网瀑布流**（Gemini Grounding → Tavily / 博查 / Brave / SearXNG → 免 Key 多源兜底 + 正文抽取 + 实时天气）+ 严格防幻觉引用 |
| **原生生图 (`generate_image`)** | 接管模式下报 `no image generation models available` | **内置 `/mcp` Streamable HTTP 生图服务**（接 Agnes AI / FLUX / OpenAI / Gemini）+ 第 1 轮直连静默提示 + 恢复原生自动零残留清理 |
| **纯文本主力看图（如 DeepSeek）** | 传图片直接 400 或丢图失明 | **Vision Relay 视觉接力**：自动魔数嗅探修复错标 MIME（如 `.jpg` 标 `image/png`），经视觉副模型转译回灌主脑，带 0ms LRU 缓存 |
| **子代理能力与成本** | `browser` / `research` 只能硬吃主槽位，慢且贵 | **确定性工具指纹分流**：100% 保留 Antigravity 原生 WebView 窗格与只读沙箱，仅按需替换 `browser`（快视觉）/ `research`（长上下文）/ `Fast-Tier` 大脑 |
| **深度思考空转与断流** | MiniMax / 豆包等模型思考链烧光上下文却零正文 | **Thought Guard + 断流看门狗**：按厂商内置严格/标准双档，拦截空转后自动触发「思考接续收敛」保智抢救 |
| **Prompt Caching 失效** | 每次动态拼接导致缓存命中归零 | **稳定前缀 + 确定性 `tool_call_id` 保护**：实测多轮对话缓存命中率 **95%–98%** |
| **思考等级与列表错乱** | 开档位列表翻倍、槽位顺序漂移 | **1:1 槽位拖拽排序 + 自动折叠原生思考下拉菜单** + 按模型画像/实测自动适配 `无 / 2 档 / 3-4 档` |

---

## 系统架构

```mermaid
flowchart LR
  subgraph Clients["客户端生态（多协议入口）"]
    AGY["Antigravity Desktop / CLI<br/>GenAI /v1beta + MCP /mcp"]
    CDX["Codex Desktop / CLI<br/>/v1/responses · /v1/chat/completions"]
    CC["Claude Code / Desktop<br/>/v1/messages · count_tokens"]
  end

  subgraph Mirage["Mirage 本地网关 (127.0.0.1:18765)"]
    direction TB
    S1["协议自愈与清洗层<br/>Schema int64 · OBJECT 纠偏 · 孤儿 tool_call 自愈 · 多模态 countTokens"]
    S2["能力补齐与智能路由<br/>4 级联网搜索 · MCP 生图 · Vision Relay · 子代理大脑分流 (browser/research/Fast-Tier)"]
    S3["韧性与成本护航<br/>Prompt Cache 保护 · Thought Guard 收敛 · 爆窗紧急压缩 · 多 Key 池与熔断 · 直连/代理分流"]
    S1 --> S2 --> S3
  end

  subgraph Upstreams["任意上游模型供应商"]
    U1["OpenAI / Responses 兼容<br/>GPT / DeepSeek / Agnes / SiliconFlow"]
    U2["Anthropic 兼容<br/>Claude / MiMo / MiniMax / 火山方舟"]
    U3["Google Native<br/>Gemini 2.5 / 3 / 4"]
  end

  AGY --> Mirage
  CDX --> Mirage
  CC --> Mirage
  Mirage --> U1
  Mirage --> U2
  Mirage --> U3
```

---

## 界面实机预览

首次使用时，在「供应商」手动添加或导入模型，再到「模型路由」创建并测试默认槽位。如果只给其他客户端提供本机 API，可直接打开「客户端接入」，跳过 Antigravity 接管。

「模型槽位」和「协同编排」在同一页。选中槽位即可切换主供应商、编辑备援或查看最近请求。顶栏和「设置 → 通用」都可以切换简体中文、English 与深浅外观。下面是使用本机模拟供应商的桌面端截图。

<table>
  <tr>
    <td width="50%">
      <img src="./docs/assets/preview-slots-light.png" alt="Model Slots Light Mode" />
      <p align="center"><b>模型槽位（浅色）</b>：1:1 拖拽排序、单模型与协同编排组统一视图、能力徽标与自动思考档位</p>
    </td>
    <td width="50%">
      <img src="./docs/assets/preview-capabilities-dark.png" alt="Capabilities Deck Dark Mode" />
      <p align="center"><b>扩展能力（深色）</b>：联网搜索、生图 MCP、思考防空转、直连/代理测速、子代理大脑分流与实测档案</p>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <img src="./docs/assets/preview-inspector.png" alt="Live Inspector" />
      <p align="center"><b>请求记录</b>：请求流、Token 与缓存命中统计、静默护航审计明细与可复制脱敏诊断包</p>
    </td>
  </tr>
</table>

---

## 核心技术难点与实现细节

### 1. 协议深度兼容与隐性 Bug 自愈
- **ProtoJSON `int64` 与非标 Schema 清洗**（[`sanitizer/schema.ts`](./packages/core/src/sanitizer/schema.ts)）：自动将 Gemini 下发的字符串型 `maxLength`/`maxItems` 转为标准整数，剥离 `nullable`/`propertyOrdering` 等非标字段，防止严格 OpenAI/DeepSeek 校验器报 400。
- **工具参数 Schema 自动纠偏**（[`adapters/shared.ts`](./packages/core/src/adapters/shared.ts)）：针对 MiMo / DeepSeek 等模型调用 `call_mcp_tool` 时常把 `OBJECT` 类型参数吐成 JSON 字符串（`"{\"prompt\":\"...\"}"`）的顽疾，按声明 Schema 自动还原为对象/数组/数字/布尔。
- **孤儿中断 `tool_call` 自愈**（[`adapters/openai.ts`](./packages/core/src/adapters/openai.ts) / [`anthropic.ts`](./packages/core/src/adapters/anthropic.ts)）：用户中途点停止导致历史出现无 `tool_result` 的悬空工具调用时，自动补齐安全占位结果，彻底消除后续轮次 400 死锁。
- **多模态 `countTokens` 修正**：1MB PNG 按图像块（~1,057 tokens）而非 Base64 字符数（~332K tokens）估算，避免 Antigravity 误判爆窗。

### 2. 原生生图 MCP 补齐与零残留联动
- Antigravity 自定义网关模式下内置 `generate_image` 因云端 RPC 校验被本地直接拒绝。Mirage 在网关直接挂载零依赖 **MCP Streamable HTTP (`POST /mcp`)**（[`capabilities/mcp-server.ts`](./packages/core/src/capabilities/mcp-server.ts)），暴露 `mirage_generate_image` 并提供 UI 一键写入 `mcp_config.json`。
- **第 1 轮直达**：当生图通道与 MCP 同时就绪时，仅对携带 `call_mcp_tool` 的主代理追加 2 行静态缓存友好路由提示，跳过 `image-generator` 子代理无效重试，~13s 直接出图。
- **还原原生零残留**：点击「恢复原生」时自动只摘除 `mcp_config.json` 中的 `mirage-image`（保留用户其他 MCP），再次「开启接管」时自动回挂。

### 3. 子代理大脑精细化分流（零 Harness 降质）
- 通过实测抓取 Antigravity 子代理的**不可变工具集指纹**（[`capabilities/fast-tier.ts`](./packages/core/src/capabilities/fast-tier.ts)）：
  - `browser` 子代理独有 `webview_browser` → 可单独绑定快视觉模型，**100% 保留原生 WebView 窗格、登录态、人工接管与 `BROWSER_HOST_FACTS` 安全边界**；
  - `research` 子代理独有只读沙箱组合（含 `send_message` + 读工具，严格不含写工具与 `invoke_subagent`）→ 可单独绑定低价 1M 长上下文模型；
  - 同一子代理全生命周期工具集恒定，**Prompt Cache 命中率零损失**。

### 4. 思考防空转、爆窗自救与多端网络分流
- **Thought Guard & 思考接续收敛**（[`sanitizer/thought-guard.ts`](./packages/core/src/sanitizer/thought-guard.ts)）：自动为高风险长思考模型（MiniMax / 豆包 / R1）启用严格档（12K 字 + 35s 断流看门狗），拦截空转后携带前段有效思考触发二次收敛生成正文。
- **上下文爆窗紧急压缩**：遇到 400 上下文超限时，自动折叠历史超长工具日志（保留首尾）与早期思考链并静默重试。
- **免 TUN 直连 / 系统代理分流**（[`adapters/transport.ts`](./packages/core/src/adapters/transport.ts)）：原生读取 macOS `scutil --proxy`、Windows 注册表 `Internet Settings` 与 Linux 环境变量，支持按供应商一键对比直连 vs 代理延迟并独立绑定。

### 5. 热生效 vs 需重启精准感知与原子接管
- 接管 `config.json` 前自动落盘不可变 `baseline-original.json` 原始基线 + SHA-256 漂移检测，支持随时一键还原。
- 严格区分**实时热生效**（改 Key / 备援 / 网络模式 / 搜索 / 生图 / 子代理分流，保存即生效）与**需重启生效**（开关接管 / 增删排序槽位 / 接入 MCP），仅在必要时弹出提示横幅并提供「立即重启 Antigravity」。

---

## 快速开始

### 本机接入与升级

- 已接管的 Antigravity 使用独立桥接凭据。升级后如遇 401，请检查接管状态，重新接管并重启客户端。旧版第三方应用填写的 `mirage-local` 已失效。到「客户端接入」复制本机接入密钥，替换客户端和 CC Switch 中的占位符。请勿填写管理令牌或上游密钥。
- 本机模型接口支持 Bearer、`x-api-key` 或 `x-goog-api-key`。CLI 启动服务后，接入密钥保存在数据目录的 `client.token`，仅交给可信应用。管理、转发、桥接与生图 MCP 分别鉴权。
- 生图 MCP 必须携带授权头。旧配置如未生效，在「扩展能力」重新接入并重启。取消自定义输出路径，图片保存到数据目录的 `generated-images`。网页正文抓取仅直连已校验的公网地址，不走系统代理。
- 在「模型路由 → 恢复配置」中可恢复本次接管前的配置，首次快照和官方直连在「设置 → 配置与备份」中单独选择。开发沙盒仅使用临时目录和随机管理令牌，禁用扫描本机应用及 CC Switch 导入。

### 方式一：直接下载桌面端安装包（推荐）
前往 [**GitHub Releases**](https://github.com/Audrey-cn/agy-mirage/releases) 下载对应平台安装包：
- **macOS**：`Mirage-*-arm64.dmg`（Apple Silicon）或 `Mirage-*-x64.dmg`（Intel）
- **Windows**：`Mirage Setup *.exe`（安装版）或 `Mirage *.exe`（绿色便携版）
- **Linux**：`Mirage-*.AppImage` 或 `Mirage-*.deb`

> **macOS 首次打开提示「已损坏」？** 因开源版本未购买 Apple 付费开发者证书签名，执行一次 `xattr -cr /Applications/Mirage.app` 即可正常打开。

### 方式二：源码运行与零风险沙盒预览
需要 **Node.js >= 22**：

```bash
git clone https://github.com/Audrey-cn/agy-mirage.git
cd agy-mirage
npm install

# 1. 启动零风险本地沙盒（绝不修改本机真实 Antigravity 配置）
npm run dev:sandbox

# 2. 启动桌面端应用
npm run start:desktop

# 3. 自行打包对应平台安装包
npm run dist:mac    # macOS arm64 + x64
npm run dist:win    # Windows x64
npm run dist:linux  # Linux x64
```

### 方式三：CLI 无头网关模式
```bash
npm run cli -- start --port 18765
```

---

## 应用内更新

在「设置 → 关于与声明」点击「检查更新」。桌面版按需访问 [GitHub 正式发布](https://github.com/Audrey-cn/agy-mirage/releases/latest)，仅在有更高版本时提供匹配系统与架构的安装包。下载完成后应用会核对大小与 SHA-256，并在文件管理器中选中安装包。请保存工作，退出 Mirage 后完成安装。接管期间退出会短暂中断网关。

校验清单与安装包来自同一发布渠道。请同时留意系统的签名提示。应用不会静默执行安装包。

## 开源协议与欢迎贡献

- 本项目基于 **[MIT License](./LICENSE)** 完全开源，所有配置与密钥仅存于本机（`~/.agy-mirage/`），**零遥测、零云端中转**。
- **非常欢迎提 Issue 与上游 Pull Request！** 无论是新增模型预设、补齐更多协议边界，还是优化 Windows / Linux 桌面体验，都请直接查看 [**CONTRIBUTING.md**](./CONTRIBUTING.md)。
