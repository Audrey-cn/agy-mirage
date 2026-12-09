<div align="center">

<img src="./apps/desktop/branding/icon.png" width="84" alt="Mirage" />

# Mirage

**在 Antigravity 的模型菜单里切换供应商，保留同一段对话。**

[下载桌面版](https://github.com/Audrey-cn/agy-mirage/releases/latest) · [快速开始](#快速开始) · [接入其他客户端](#接入其他客户端) · [English](./README_EN.md)

[![Release](https://img.shields.io/github/v/release/Audrey-cn/agy-mirage?color=3979d7)](https://github.com/Audrey-cn/agy-mirage/releases/latest)
[![CI](https://github.com/Audrey-cn/agy-mirage/actions/workflows/ci.yml/badge.svg)](https://github.com/Audrey-cn/agy-mirage/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-64748b)](./LICENSE)

<img src="./docs/assets/mirage-walkthrough.gif" width="960" alt="选中 Development，将主供应商从 Vector 切到 Relay，查看新请求，再切换深浅外观" />

<sub>约 17 秒 · 真实桌面界面录屏，使用本地模拟供应商。画面中的延迟和用量仅为演示。</sub><br/>
<sub><a href="./docs/assets/preview-routing-dark.png">查看静态大图</a> · <a href="./docs/assets/preview-slots-light.png">浅色外观</a></sub>

</div>

Mirage 是运行在本机的模型网关。把一个常用模型配置为「槽位」，就可以为它指定主供应商和备援。例如，把「开发」从 Vector 切到 Relay，客户端仍使用原来的槽位名，下一次请求就会走新线路。打开「请求记录」可以核对实际使用的模型、耗时和故障转移。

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

| [扩展能力](./docs/assets/preview-capabilities-dark.png) | [请求记录](./docs/assets/preview-inspector.png) |
| --- | --- |
| ![搜索、视觉与生图设置](./docs/assets/preview-capabilities-dark.png) | ![请求量、用量和实际命中的模型](./docs/assets/preview-inspector.png) |
| 按需配置联网搜索、视觉接力、生图 MCP 和子代理分流。 | 查看请求详情、错误建议和用量统计，可复制脱敏诊断包。 |

- **路由与协同**　可分开配置对话、开发和研究槽位。在「协同编排」中为不同角色选择模型。多模型任务可能产生多次调用。
- **通知与恢复**　有多个待办时可逐条查看。点击后台请求异常通知可回到对应详情。系统通知受系统权限与偏好设置影响。
- **语言与外观**　顶栏可切换简体中文、English、浅色和深色模式。

## 接入其他客户端

只需要本机 API 时，可跳过 Antigravity 接管。打开「客户端接入」，复制对应协议的地址、本机接入密钥和槽位 ID。默认监听 `127.0.0.1:18765`，以实际界面为准。

| 客户端协议 | 常用入口 |
| --- | --- |
| Google GenAI | `/v1beta/models`、`:generateContent`、`:streamGenerateContent` |
| OpenAI 兼容 | `/v1/models`、`/v1/chat/completions`、`/v1/responses` |
| Anthropic 兼容 | `/v1/messages`、`/v1/messages/count_tokens` |
| 生图 MCP | `/mcp`，使用独立授权头 |

**旧版迁移**　如果收到 401，请用「客户端接入」中的密钥替换旧占位符 `mirage-local`。管理、模型请求、Antigravity 桥接和生图 MCP 分别鉴权。请勿把上游密钥或管理令牌填到普通客户端。

**数据去向**　配置与凭据默认保存在 `~/.agy-mirage/`。推理请求会发送给你选择的上游。启用搜索、视觉接力或生图时，相关内容还会发送给对应服务。切换供应商前请确认对话上下文可以交给新的服务。不要公开本机配置、备份或密钥。

## 应用内更新

在「设置 → 关于与声明」点击「检查更新」。Mirage 按需查询 GitHub 正式版，发现更高版本后提供相应安装包。下载完成后会核对大小和 SHA-256，再在文件管理器中选中文件。请保存工作、退出 Mirage 并手动安装。安装完成后重新检查版本和网关状态。

没有更新按钮的旧版本请从 [最新发布页](https://github.com/Audrey-cn/agy-mirage/releases/latest) 安装。校验清单和安装包来自同一发布渠道，仍需留意操作系统的签名提示。

## 本地开发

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

[贡献指南](./CONTRIBUTING.md) · [反馈问题](https://github.com/Audrey-cn/agy-mirage/issues) · [MIT 许可证](./LICENSE)
