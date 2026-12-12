<p align="center"><img src="./docs/assets/mirage/hero-en.png" width="100%" alt="Mirage" /></p>

<p align="center"><a href="https://github.com/Audrey-cn/agy-mirage/releases/latest"><img src="./docs/assets/mirage/cta-download-en.svg" alt="Download" height="40" /></a></p>

<p align="center"><a href="https://github.com/Audrey-cn/agy-mirage/releases/latest"><img src="https://img.shields.io/github/v/release/Audrey-cn/agy-mirage?color=2563eb" alt="release"/></a> <a href="https://github.com/Audrey-cn/agy-mirage/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Audrey-cn/agy-mirage/ci.yml?label=CI" alt="CI"/></a> <a href="./LICENSE"><img src="https://img.shields.io/github/license/Audrey-cn/agy-mirage?color=6e40c9" alt="license"/></a> <img src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-0891b2" alt="platforms"/></p>

<p align="center"><a href="#quick-start">Quick start</a> · <a href="#how-it-works">How it works</a> · <a href="#workspace">Workspace</a> · <a href="./README.md">简体中文</a></p>

## Switch models and keep working

Mirage is a local model gateway. Connect your own API and let different models and tools work together in the same Antigravity conversation.

<table><tr>
<td align="center" width="33%"><img src="./docs/assets/mirage/vision.svg" width="44" alt=""/><br/><b>Vision relay</b><br/>A vision model reads the screenshot, then your text model continues</td>
<td align="center" width="33%"><img src="./docs/assets/mirage/schema.svg" width="44" alt=""/><br/><b>Request cleanup</b><br/>Incompatible tool parameters are fixed and logged</td>
<td align="center" width="33%"><img src="./docs/assets/mirage/native.svg" width="44" alt=""/><br/><b>Native tools</b><br/>Search and image generation for any model</td>
</tr></table>

## Why Mirage

| Scenario | Direct third-party API | With Mirage |
| --- | --- | --- |
| Tool schema incompatibility | Upstream rejects with HTTP 400 | Types, integers and extra fields are cleaned automatically |
| Web search | Native search tool fails | Gemini or an external search service returns results with sources |
| Images in and out | Text models cannot handle images | Vision relay plus a local image-generation MCP |
| Long reasoning loops | Thinks without answering, stream stalls | Thought Guard requests one concise continuation |
| Switching or failing routes | Edit config, start a new chat | Hot-switch slots with automatic fallback |

## How it works

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="./docs/assets/mirage/architecture-dark-en.svg"><img src="./docs/assets/mirage/architecture-light-en.svg" alt="Mirage architecture: clients, local gateway, upstream models" width="100%"></picture></p>


## Live demos

<p align="center">
  <img src="./docs/assets/capabilities-repair-en.gif" width="920" alt="Open search and image settings, then inspect five corrections to a tool schema in Requests" /><br/>
  <sub>Capabilities and request repair · Desktop recording with a local mock provider. <a href="./docs/assets/repair-detail-en.png">View the full repair report</a></sub>
</p>

<details>
<summary><strong>Explore setup options and all five fixes from the recording</strong></summary>

### Extend a model’s capabilities

| Goal | What Mirage does | Where to start |
| --- | --- | --- |
| Give a text model a screenshot | Vision relay asks a vision model to describe the image and sends the description back. Fine details can be lost. | Model routing → Orchestration → vision model |
| Choose different models for browsing and research | Identify subtasks by their tools and route browser, research and lightweight background requests separately while retaining Antigravity’s UI. | Capabilities → subagent routing |
| Recover an answer when reasoning consumes the budget | Thought Guard detects repetitive reasoning or a missing final answer and can request a concise continuation when the configured rules allow it. | Capabilities → Thought Guard |

### Clean up model requests

In the recording, the client sends a tool called `lookup`. Its schema gives a length limit as a string and requires a field that does not exist. Here is what crossed the gateway in that request.

| Field | Client input | Mock OpenAI provider received |
| --- | --- | --- |
| Object and string types | `OBJECT`, `STRING` | `object`, `string` |
| Length limit | `"maxLength": "50"` | `"maxLength": 50` |
| Required fields | `["query", "stale"]` | `["query"]` |
| Provider-specific ordering | `propertyOrdering` | Removed |

The request returned HTTP 200. Its report shows **one integer conversion and four schema corrections**. On the way back, Mirage can also recover objects, arrays and numbers from stringified tool arguments using the declared types. Schema cleanup does not redact sensitive content.

### Repair native tool workflows

- **Web search.** When the main model cannot handle an Antigravity search request, Mirage can use Gemini or an external search service and return results with sources. Availability depends on credentials and network access.
- **Image generation.** Connect an image provider in Capabilities. A local MCP service exposes the tool to Antigravity. An incomplete setup links back to the relevant settings. Restart when prompted after installing MCP.
- **Interrupted calls.** The OpenAI and Anthropic adapters can add a placeholder when an interrupted tool call has no matching result. This keeps the next turn’s history valid without claiming the tool succeeded.
- **Attachments.** Supported Anthropic requests can use native PDF document blocks. Unsupported attachments may fall back to a text notice. Inspect the request to see how each was handled.

</details>

Additional models, search and image services can incur charges. Check that the content may be shared with each service you enable.

## Switch models in one conversation

Give a model a stable name, called a slot. Switch the Development slot from Vector to Relay. Your next message takes the new route. Open Requests to see which model responded, how long it took and whether a fallback was used.

<p align="center">
<img src="./docs/assets/mirage-walkthrough-en.gif" width="960" alt="Switch Development from Vector to Relay, check the next request, and toggle light and dark modes" />
<br/><sub>17-second desktop recording with local mock providers. Latency and usage figures are illustrative.</sub><br/>
<sub><a href="./docs/assets/preview-routing-dark-en.png">Full-size screenshot</a> · <a href="./docs/assets/preview-slots-light-en.png">Light mode</a></sub>
</p>

[Connect other clients](#connect-other-clients) to the same routes through the local API. You can skip Antigravity takeover.

## Quick start

Choose a file from [GitHub Releases](https://github.com/Audrey-cn/agy-mirage/releases/latest). The `*` below stands for the version number.

| Platform | Download |
| --- | --- |
| macOS · Apple silicon | `Mirage-*-arm64.dmg` |
| macOS · Intel | `Mirage-*.dmg` without the `arm64` suffix |
| Windows · x64 | `Mirage.Setup.*.exe` installer or `Mirage.*.exe` portable |
| Linux · x64 | `Mirage-*-linux-x86_64.AppImage` or `Mirage-*-linux-amd64.deb` |

Apple has not notarized the macOS builds. Check the download source and `SHA256SUMS.txt`, and review your operating system’s security prompts.

1. **Add a provider.** In Providers, enter the endpoint, protocol and API key, then select a model. You can also import existing settings.
2. **Create a route.** In Model routing, create a slot, choose the primary model and optionally add a fallback. A live route test sends a real request and may incur charges.
3. **Enable the bridge.** Save your work, select Enable bridge and confirm the backup and configuration change. Restart Antigravity and choose the new slot in a conversation.
4. **Verify the route.** Send a short message. In Mirage, open Requests and match the time, slot, provider and response status.

**To restore your previous configuration**, open Model routing → Restore, choose the configuration from before the bridge and restart Antigravity. If you previously used a different gateway, this restores it. Choose direct access to remove the gateway and custom model list. Historical snapshots are under Settings → Config & Backups.

> Keep Mirage running in the background while the bridge is active. Changing the primary provider generally takes effect on the next request. Follow the restart prompt after enabling or restoring the bridge or changing the client’s model list.

## Workspace

<table>
<tr><td align="center"><img src="./docs/assets/preview-routing-dark-en.png" alt="Model routing"/><br/><b>Model routing</b> · slots, fallback, one-click test</td><td align="center"><img src="./docs/assets/preview-capabilities-dark-en.png" alt="Capabilities"/><br/><b>Capabilities</b> · search, images, Thought Guard</td></tr>
<tr><td align="center"><img src="./docs/assets/preview-inspector-en.png" alt="Requests"/><br/><b>Requests</b> · usage, error hints, redacted report</td><td align="center"><img src="./docs/assets/preview-slots-light-en.png" alt="Light mode"/><br/><b>Light mode</b> · switch themes in one click</td></tr>
</table>

- **Routing and orchestration.** Create slots for chat, development and research. In Orchestration, choose different models for different roles. One task can make multiple billable calls.
- **Notifications and recovery.** Cycle through pending notices. Select a background error notification to open the matching request. Delivery depends on system permissions and preferences.
- **Language and appearance.** Use the toolbar to switch between English and Simplified Chinese or light and dark themes.

<a id="connect-other-clients"></a>
<details>
<summary><strong>Connect other clients</strong></summary>

For local API access alone, skip the Antigravity bridge. Open Clients and copy the endpoint, local access key and slot ID for the protocol your application uses. The default address is `127.0.0.1:18765`. Check the running app for the actual port.

| Protocol | Common endpoints |
| --- | --- |
| Google GenAI | `/v1beta/models`, `:generateContent`, `:streamGenerateContent` |
| OpenAI-compatible | `/v1/models`, `/v1/chat/completions`, `/v1/responses` |
| Anthropic-compatible | `/v1/messages`, `/v1/messages/count_tokens` |
| Image generation over MCP | `/mcp` with its own authorization header |

**Migrating from older builds.** For a 401 response, replace the old `mirage-local` placeholder with the key shown in Clients. Administration, model requests, the Antigravity bridge and image MCP have separate credentials. Keep upstream keys and admin tokens out of client settings.

**Where data goes.** Mirage stores its configuration and credentials under `~/.agy-mirage/` by default. Requests go to your selected providers. Search, vision relay and image generation may send relevant content to additional services. Before switching providers, check that you can share the conversation context with the new service. Keep local configurations, backups and keys private.

</details>

<details>
<summary><strong>Desktop updates</strong></summary>

Starting with 0.3.13, Mirage checks stable GitHub releases by default. After three idle minutes the gateway downloads an update in the background at up to 2 MiB/s. New requests pause the transfer until the gateway is idle again. A prompt appears after size and SHA-256 verification. Installation and the brief gateway restart require your confirmation. You can queue installation until active requests finish, cancel the wait, or postpone the reminder for two hours in the current session.

In Settings → About & updates, check or download immediately, skip a version, or disable automatic checks, idle downloads and reminders. The first main window after an upgrade shows release highlights. Release history is also available offline.

One-click installation requires default launch settings and a writable macOS installation in `/Applications` or `~/Applications`, or a standard per-user Windows x64 installation. On macOS, Mirage attempts to restore the old app if the replacement exits during startup. On Linux, portable Windows and unsupported installations, Mirage reveals the downloaded file for manual installation.

Mirage retries a release check up to twice after a connection interruption, timeout or temporary GitHub outage. Rate limits, certificate errors and missing files have separate messages. The local data folder retains one `last-update-issue.json` with the time, app version, error codes and recovery status of the most recent check that encountered an error.

If your build lacks the update button, use the [latest release](https://github.com/Audrey-cn/agy-mirage/releases/latest). The checksum manifest and installer share a release channel. Review the operating system’s signing prompts as well.

</details>

## Local development

<details>
<summary><strong>Run from source, test and package</strong></summary>

Use Node.js 22 or later. The sandbox uses temporary settings and mock providers. Its preview URL contains a temporary admin token. Keep that URL private.

```bash
git clone https://github.com/Audrey-cn/agy-mirage.git
cd agy-mirage
npm ci
npm run dev:sandbox
```

After stopping the sandbox, choose the command for your task.

| Task | Command |
| --- | --- |
| Run the desktop app | `npm run start:desktop` |
| Run the headless gateway | `npm run build:core`, then `npm run cli -- start --port 18765` |
| Verify changes | `npm run typecheck && npm run build && npm test` |
| Package on the target OS | `npm run dist:mac`, `npm run dist:win`, `npm run dist:linux` |

The desktop app and CLI share a default port. Run one at a time or choose a different port. Explore the [protocol adapters](./packages/core/src/adapters), [schema and stream handling](./packages/core/src/sanitizer), [routing and circuit breakers](./packages/core/src/router), [configuration recovery](./packages/core/src/config/takeover.ts) and [update verification](./apps/desktop/src/updates.ts).

</details>

<p align="center">[Contributing](./CONTRIBUTING.md) · [Report a problem](https://github.com/Audrey-cn/agy-mirage/issues) · [MIT license](./LICENSE)</p>
<p align="center"><a href="https://github.com/Audrey-cn/agy-mirage/actions/workflows/ci.yml">Check CI status</a></p>
