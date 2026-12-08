# Mirage (`agy-mirage`)

> **Mirage — Universal GenAI Gateway for Antigravity Desktop / CLI**
>
> 对外统一输出标准 Google GenAI 协议（原生解锁多模态视觉、思考链与工具调用），对内通吃 OpenAI / Anthropic / Google Native / 第三方非标「脏 API」，并支持免重启 Antigravity Desktop 的动态模型槽位热切换。

---

## 项目状态

- **当前阶段**：**Phase 1 开发启动**（品牌已定名 **Mirage / `agy-mirage`**，技术路线已拍板 **轻量 Electron 托盘单窗 + 独立 Node/TS Core 守护进程 + React 19**；核心与壳严格通过 HTTP/SSE Admin API 解耦，保留后期无缝替换桌面壳或演进内核的弹性）
- **实测前置基线**：已在 `sv9-mac`（x86_64 macOS 15.6 / Antigravity `2.38.0` / Node `v26.14.0`）上验证 `~/genai-openai-bridge.mjs`（342 行单文件原型），跑通 MiMo (`mimo-v2.6-pro`) 与 DeepSeek (`deepseek-flash`) 在 `wireProtocol: "genai"` + `supportsImages: true` 下的流式看图、思考链（`thought: true`）与工具调用（HTTP 200）。

---

## 商业化理念（Oria 模式：零阻碍免费核 + 本地拓扑增强）

- **核心层全免费、无功能阉割**：GenAI 协议桥接、多模态视觉解锁、OpenAI/Anthropic/Google Native 三协议转换、8 重脏 API 清洗、免重启热切换、`config.json` 安全接管与还原、基础实时抓包观测全部免费开放，不设槽位卡点。
- **后期付费增强（Local Capability Topology）**：针对 Antigravity（反重力）中不同模型与服务商的能力短板，通过**本地能力拓扑编排**透明补全（如视觉旁路让纯文本强推理模型“看图”、按请求特征多模型分流组合、多上游健康/成本感知拓扑与高级诊断同步）。

---

## 核心价值与痛点突破

```mermaid
flowchart LR
    AGY["Antigravity Desktop / CLI - ~/.gemini/config/config.json 固定指向本地网关"]
    AGY -->|"标准 Google GenAI v1beta (wireProtocol: genai + supportsImages: true)"| GW

    subgraph GW["AgyBridge 本地网关内核 (127.0.0.1:18765)"]
        SLOT["热切换槽位路由器 (Slot -> Upstream/Model)"]
        CLEAN["脏 API 清洗引擎 (Schema/ToolID/Think/Clamp)"]
        FAIL["熔断与 Failover 链 (429/5xx 无感降级)"]
        SLOT --> CLEAN --> FAIL
    end

    FAIL -->|"OpenAI /v1/chat/completions"| UP1["DeepSeek / MiMo / Qwen / 中转"]
    FAIL -->|"Anthropic /v1/messages"| UP2["Claude / MiniMax M4 / 火山方舟"]
    FAIL -->|"Google Native (x-goog-api-key)"| UP3["generativelanguage.googleapis.com"]
```

1. **解锁第三方视觉模型**：规避 `wireProtocol: "openai"` 剥离 `supportsImages` 的问题（`farion1231/cc-switch#10219`），通过伪装/标准输出 GenAI 协议原生放行图片上传与 Browser/Computer Use 闭环。
2. **修复 Google 原生 Key 401**：自动剥离 Antigravity 注入的 `Authorization: Bearer`，按上游类型注入 `x-goog-api-key`（对应 `farion1231/cc-switch#10365`）。
3. **脏 API 工业级清洗**：解决 Schema 大写类型、`nullable`/`propertyOrdering` 报错、残缺流式 `tool_calls` 拼装、`tool_call_id` 失配、`reasoning_content` 与 `<think>` 混流、`maxOutputTokens` 越界等中转高频坑。
4. **免重启热切换**：`~/.gemini/config/config.json` 一次性锚定本地端口，在桌面面板或菜单栏托盘切换供应商/模型槽位时**无需重启 Antigravity Desktop**。
5. **安全接管与零侵入共存**：接管前强制 SHA-256 校验与 `~/.agy-bridge/backups/` 快照留存，支持一键还原官方登录，并监测 CC Switch 联动变更不打架。

---

## 设计文档导航

| 文档 | 内容摘要 |
| :--- | :--- |
| [01-PRD-AND-POSITIONING.md](docs/01-PRD-AND-POSITIONING.md) | 产品定位、已验证技术事实、与 CC Switch 的边界、6 大核心场景与非目标 |
| [02-TECH-STACK-DECISION.md](docs/02-TECH-STACK-DECISION.md) | 架构选型深度对比（Node+Electron vs Tauri/Rust vs Daemon+Web/轻壳）与推荐决策 |
| [03-PROTOCOL-MATRIX-AND-SANITIZER.md](docs/03-PROTOCOL-MATRIX-AND-SANITIZER.md) | 三协议双向转换矩阵、原型复盘与 8 大脏 API 清洗策略 |
| [04-HOT-SWITCH-AND-CONFIG-SAFETY.md](docs/04-HOT-SWITCH-AND-CONFIG-SAFETY.md) | 模型槽位热切换原理、`config.json` 安全接管/回滚状态机、CC Switch 共存机制 |
| [05-UI-UX-DESIGN.md](docs/05-UI-UX-DESIGN.md) | 托盘极速切换卡 + 4 页签 Control Deck 信息架构、视觉规范与 Live Inspector 交互 |
| [06-MVP-ROADMAP-AND-SV9-TEST-PLAN.md](docs/06-MVP-ROADMAP-AND-SV9-TEST-PLAN.md) | 3 阶段 MVP 里程碑、工池分工规划、与 `sv9-mac` 10 项实机联调测试矩阵 |
| [07-SV9-FIELD-HANDOFF.md](docs/07-SV9-FIELD-HANDOFF.md) | `sv9-mac` 实机联调与协议踩坑交接备忘（`int64` 字符串坑、`maxTokens >= 2*maxOutputTokens`、`@effort` 思考档位方案） |

---

## 安全与仓库约定

- **严禁提交或打印任何密钥**：`config.json`、`routes.json`、`.env`、`backups/` 等已纳入 `.gitignore`。
- **文档阶段零副作用**：当前立项文档阶段**未修改**任何机器上的 `~/.gemini/config/config.json` 或 `~/.cc-switch/` 数据。
