<p align="center"><img src="./docs/assets/mirage/hero.png" width="100%" alt="Mirage" /></p>

<p align="center"><a href="https://github.com/Audrey-cn/agy-mirage/releases/latest"><img src="./docs/assets/mirage/cta-download.svg" alt="Download" height="40" /></a></p>

<p align="center"><a href="https://github.com/Audrey-cn/agy-mirage/releases/latest"><img src="https://img.shields.io/github/v/release/Audrey-cn/agy-mirage?color=2563eb" alt="release"/></a> <a href="https://github.com/Audrey-cn/agy-mirage/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Audrey-cn/agy-mirage/ci.yml?label=CI" alt="CI"/></a> <a href="./LICENSE"><img src="https://img.shields.io/github/license/Audrey-cn/agy-mirage?color=6e40c9" alt="license"/></a> <img src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-0891b2" alt="platforms"/></p>

<p align="center"><a href="#快速开始">快速开始</a> · <a href="#工作原理">工作原理</a> · <a href="#工作台">工作台</a> · <a href="./README_EN.md">English</a></p>

## 换个模型，继续手上的任务

Mirage 是运行在本机的模型网关。接入自己的 API 后，你可以留在同一个 Antigravity 对话里，让不同模型和工具接力完成任务。

<table><tr>
<td align="center" width="33%"><img src="./docs/assets/mirage/vision.svg" width="44" alt=""/><br/><b>模型能力增强</b><br/>视觉模型先读截图，再交给你选的文本模型</td>
<td align="center" width="33%"><img src="./docs/assets/mirage/schema.svg" width="44" alt=""/><br/><b>模型请求清洗</b><br/>自动修正工具参数，请求记录里可查看改动</td>
<td align="center" width="33%"><img src="./docs/assets/mirage/native.svg" width="44" alt=""/><br/><b>原生功能修补</b><br/>补上联网搜索与生图，当前模型也能用</td>
</tr></table>

## 为什么需要 Mirage

| 场景 | 直连第三方 API | 经由 Mirage |
| --- | --- | --- |
| 工具参数格式不兼容 | 请求被上游 400 拒绝 | 自动清洗类型、整数与多余字段 |
| 联网搜索 | 原生搜索工具失效 | 接入 Gemini 或外部搜索并返回来源 |
| 看图 / 生图 | 文本模型无法处理图片 | 视觉接力 + 本机生图 MCP |
| 长思考空转 | 只思考不输出，流式假死 | 思考守护触发一次收敛请求 |
| 换模型 / 线路故障 | 改配置、重开对话 | 槽位热切换，自动备援 |

## 工作原理

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/mirage/architecture-dark.svg"><img src="./docs/assets/mirage/architecture-light.svg" alt="Mirage 架构：客户端、本机网关、上游模型" width="100%"></picture></p>


## 实录演示

<p align="center">
  <img src="./docs/assets/capabilities-repair.gif" width="920" alt="展开联网搜索和生图设置，进入请求记录，查看工具定义的五项修正" /><br/>
  <sub>扩展能力与请求修复 · 桌面端实录，使用本地模拟上游。<a href="./docs/assets/repair-detail.png">查看修复详情大图</a></sub>
</p>

<details>
<summary><strong>展开查看配置方法和录屏中的 5 处修正</strong></summary>

### 能力增强

| 你想做什么 | Mirage 如何处理 | 在哪里配置 |
| --- | --- | --- |
| 让文本模型看截图 | 视觉接力先由视觉模型读取图片，再把描述交回主模型。描述可能遗漏细节。 | 模型路由 → 协同编排，指定视觉模型 |
| 为浏览器和研究任务选不同模型 | 根据工具特征识别子任务，将浏览器、研究和后台轻量请求分给不同模型，保留 Antigravity 的操作界面。 | 扩展能力 → 子代理与后台大脑分流 |
| 避免推理耗尽输出预算 | 思考守护检测重复推理或只有思考、没有正文的情况，在规则允许时发起一次收敛请求。 | 扩展能力 → 思考防空转 & 断流守护 |

### 模型请求清洗

录屏中的工具叫 `lookup`。客户端把长度上限写成字符串，还要求填写一个并不存在的字段。下面是这次请求在网关两侧的实际差异。

| 字段 | 客户端传入 | 模拟 OpenAI 上游收到 |
| --- | --- | --- |
| 对象与字符串类型 | `OBJECT`、`STRING` | `object`、`string` |
| 长度上限 | `"maxLength": "50"` | `"maxLength": 50` |
| 必填字段 | `["query", "stale"]` | `["query"]` |
| 专有排序字段 | `propertyOrdering` | 已移除 |

这次请求返回 HTTP 200，详情中记录了 **1 次整数修正和 4 次定义清理**。模型返回工具参数时，Mirage 也会按声明尝试把字符串还原为对象、数组或数值。清洗针对协议和参数格式，不能代替敏感信息脱敏。

### 原生功能修补

- **联网搜索**　当主模型无法直接处理 Antigravity 的搜索请求时，可借助 Gemini 或外部搜索服务，向对话返回结果与来源。可用性取决于服务、密钥与网络。
- **生成图片**　在「扩展能力」绑定生图服务，通过本机 MCP 向 Antigravity 提供生图工具。缺少配置时可从提醒进入设置。接入 MCP 后按提示重启。
- **中断后续聊**　如果停止操作留下了缺少结果的工具调用，OpenAI 和 Anthropic 适配器会补上中断占位，避免下一轮因历史不完整被拒绝。占位不代表工具执行成功。
- **附件兼容**　支持的 Anthropic 请求可把 PDF 转成原生文档块。上游无法处理的附件可能降级为文本提示，详情可查处理记录。

</details>

辅助模型、搜索和生图可能产生额外请求与费用。请先确认内容可以发送给相应服务。

## 在同一段对话里切换模型

给常用模型起一个固定的名字，比如「开发」。把这个槽位的供应商从 Vector 切到 Relay，下一条消息就会走新线路。打开「请求记录」，可以核对实际响应的模型、耗时，以及是否启用了备援。

<p align="center">
<img src="./docs/assets/mirage-walkthrough.gif" width="960" alt="选中 Development，将主供应商从 Vector 切到 Relay，查看新请求，再切换深浅外观" />
<br/><sub>约 17 秒 · 真实桌面界面录屏，使用本地模拟供应商。画面中的延迟和用量仅为演示。</sub><br/>
<sub><a href="./docs/assets/preview-routing-dark.png">查看静态大图</a> · <a href="./docs/assets/preview-slots-light.png">浅色外观</a></sub>
</p>

也在用其他 AI 客户端？[通过本机 API 接入同一套路由](#接入其他客户端)，无需接管 Antigravity。

## 快速开始

从 [GitHub Releases](https://github.com/Audrey-cn/agy-mirage/releases/latest) 下载对应文件。下表中的 `*` 代表版本号。

| 平台 | 安装包 |
| --- | --- |
| macOS · Apple 芯片 | `Mirage-*-arm64.dmg` |
| macOS · Intel | `Mirage-*.dmg`，选择不含 `arm64` 的文件 |
| Windows · x64 | `Mirage.Setup.*.exe` 安装版或 `Mirage.*.exe` 便携版 |
| Linux · x64 | `Mirage-*-linux-x86_64.AppImage` 或 `Mirage-*-linux-amd64.deb` |

macOS 构建未经 Apple 公证。请核对发布来源及 `SHA256SUMS.txt`，并留意系统安全提示。

1. **添加供应商。** 在「供应商」填写服务地址、协议和 API 密钥，选择可用模型。也可以导入已有配置。
2. **建立路由。** 在「模型路由」新建槽位，选择主模型，按需添加备援。点击「测试此路由」会向上游发送真实请求，可能产生费用。
3. **接管 Antigravity。** 保存正在进行的工作，点击「开启接管 → 备份并写入」。重启 Antigravity，在新对话的模型菜单里选择刚创建的槽位。
4. **验证。** 发送一条短消息，回到 Mirage 查看「请求记录」，按时间核对槽位、供应商和响应状态。

**还原时**，在「模型路由 → 恢复配置」选择「接管前配置」，再重启 Antigravity。如果接管前使用第三方网关，这一选项会恢复该网关。要移除网关和自定义模型，请明确选择「官方直连」。历史快照在「设置 → 配置与备份」中。

> 接管期间请保持 Mirage 在后台运行。切换现有槽位的主供应商通常在下一次请求生效。接管、还原或变更客户端模型列表后，请按界面提示重启。

## 工作台

<table>
<tr><td align="center"><img src="./docs/assets/preview-routing-dark.png" alt="模型路由"/><br/><b>模型路由</b> · 槽位、备援、一键测试</td><td align="center"><img src="./docs/assets/preview-capabilities-dark.png" alt="扩展能力"/><br/><b>扩展能力</b> · 搜索、生图、思考守护</td></tr>
<tr><td align="center"><img src="./docs/assets/preview-inspector.png" alt="请求记录"/><br/><b>请求记录</b> · 用量、错误建议、脱敏诊断</td><td align="center"><img src="./docs/assets/preview-slots-light.png" alt="浅色外观"/><br/><b>浅色外观</b> · 深浅一键切换</td></tr>
</table>

- **路由与协同**　可分开配置对话、开发和研究槽位。在「协同编排」中为不同角色选择模型。多模型任务可能产生多次调用。
- **通知与恢复**　有多个待办时可逐条查看。点击后台请求异常通知可回到对应详情。系统通知受系统权限与偏好设置影响。
- **语言与外观**　顶栏可切换简体中文、English、浅色和深色模式。

<a id="接入其他客户端"></a>
<details>
<summary><strong>接入其他客户端</strong></summary>

只需要本机 API 时，可跳过 Antigravity 接管。打开「客户端接入」，复制对应协议的地址、本机接入密钥和槽位 ID。默认监听 `127.0.0.1:18765`，以实际界面为准。

| 客户端协议 | 常用入口 |
| --- | --- |
| Google GenAI | `/v1beta/models`、`:generateContent`、`:streamGenerateContent` |
| OpenAI 兼容 | `/v1/models`、`/v1/chat/completions`、`/v1/responses` |
| Anthropic 兼容 | `/v1/messages`、`/v1/messages/count_tokens` |
| 生图 MCP | `/mcp`，使用独立授权头 |

**旧版迁移**　如果收到 401，请用「客户端接入」中的密钥替换旧占位符 `mirage-local`。管理、模型请求、Antigravity 桥接和生图 MCP 分别鉴权。请勿把上游密钥或管理令牌填到普通客户端。

**数据去向**　配置与凭据默认保存在 `~/.agy-mirage/`。推理请求会发送给你选择的上游。启用搜索、视觉接力或生图时，相关内容还会发送给对应服务。切换供应商前请确认对话上下文可以交给新的服务。不要公开本机配置、备份或密钥。

</details>

<details>
<summary><strong>应用内更新</strong></summary>

从 0.3.13 起，Mirage 默认检查 GitHub 正式版。网关连续空闲 3 分钟后，后台以最高 2 MiB/s 下载安装包，遇到新请求会暂停，空闲后续传。校验大小和 SHA-256 后会提示安装。只有点击确认才会安装并重启，网关会短暂离线。请求仍在进行时可预约在结束后安装，也可取消等待。「稍后提醒」会在本次运行中推迟 2 小时。

在「设置 → 关于与更新」可以立即检查或下载、忽略某个版本，或关闭自动检查、闲时下载和安装提醒。升级后首次打开主窗口会展示更新亮点，设置里也可离线查看更新记录。

默认启动配置下，可写的 `/Applications` 或 `~/Applications` 中的 macOS 安装版，以及 Windows x64 默认用户目录中的安装版支持一键安装。macOS 新版启动失败并退出时会尝试恢复旧版。Linux、Windows 便携版和不支持替换的位置会打开安装包目录，需手动完成安装。

如果检查时连接中断、超时或 GitHub 暂时不可用，Mirage 会自动重试最多两次。遇到限流、证书错误或缺失的发布文件时，请按界面提示处理。最近一次检查异常的时间、版本、错误码和重试恢复情况保存在本机数据目录的 `last-update-issue.json`。

没有更新按钮的旧版本请从 [最新发布页](https://github.com/Audrey-cn/agy-mirage/releases/latest) 安装。校验清单和安装包来自同一发布渠道，仍需留意操作系统的签名提示。

</details>

## 本地开发

<details>
<summary><strong>从源码启动、测试和打包</strong></summary>

需要 Node.js 22 或更高版本。沙盒使用临时配置和模拟供应商，终端打印的预览地址包含临时管理令牌，请勿分享。

```bash
git clone https://github.com/Audrey-cn/agy-mirage.git
cd agy-mirage
npm ci
npm run dev:sandbox
```

退出沙盒后，可按需运行以下命令。

| 任务 | 命令 |
| --- | --- |
| 启动桌面版 | `npm run start:desktop` |
| 启动无界面网关 | `npm run build:core`，然后 `npm run cli -- start --port 18765` |
| 检查并测试 | `npm run typecheck && npm run build && npm test` |
| 在对应平台打包 | `npm run dist:mac`、`npm run dist:win`、`npm run dist:linux` |

桌面版与 CLI 默认使用相同端口，请选择其一。开发入口包括[协议适配](./packages/core/src/adapters)、[工具参数与流式处理](./packages/core/src/sanitizer)、[路由与熔断](./packages/core/src/router)、[配置接管与还原](./packages/core/src/config/takeover.ts)和[更新校验](./apps/desktop/src/updates.ts)。

</details>

<p align="center">[贡献指南](./CONTRIBUTING.md) · [反馈问题](https://github.com/Audrey-cn/agy-mirage/issues) · [MIT 许可证](./LICENSE)</p>
<p align="center"><a href="https://github.com/Audrey-cn/agy-mirage/actions/workflows/ci.yml">查看持续集成状态</a></p>
