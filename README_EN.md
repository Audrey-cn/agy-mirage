<p align="center"><img src="./docs/assets/mirage/hero-en.png" width="100%" alt="Mirage · Your choice of model, inside Antigravity. Available for macOS, Windows and Linux." /></p>

<p align="center"><a href="https://github.com/Audrey-cn/agy-mirage/releases/latest"><img src="./docs/assets/mirage/download-en.svg" alt="Download" width="132" align="absmiddle" /></a>　<a href="#quick-start">Setup</a>　<a href="./README.md">简体中文</a></p>

## Switch models and keep working

Mirage is a local model gateway. Connect your own API and let different models and tools work together in the same Antigravity conversation.

<p><img src="./docs/assets/mirage/vision.svg" width="30" align="absmiddle" alt="" />　<strong>Vision relay</strong>　A vision model reads the screenshot and passes a description to your text model.</p>

<p><img src="./docs/assets/mirage/schema.svg" width="30" align="absmiddle" alt="" />　<strong>Request cleanup</strong>　Mirage fixes incompatible tool parameters. See exactly what changed in Requests.</p>

<p><img src="./docs/assets/mirage/native.svg" width="30" align="absmiddle" alt="" />　<strong>Native tools</strong>　Connect search and image services so your model can look things up and create images.</p>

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

| [Capabilities](./docs/assets/preview-capabilities-dark-en.png) | [Requests](./docs/assets/preview-inspector-en.png) |
| --- | --- |
| ![Search, vision and image settings](./docs/assets/preview-capabilities-dark-en.png) | ![Usage and per-request model details](./docs/assets/preview-inspector-en.png) |
| Configure search, vision relay, image generation through MCP and subagent routing. | Review request details, errors and usage. Copy a redacted diagnostic report. |

- **Routing and orchestration.** Create slots for chat, development and research. In Orchestration, choose different models for different roles. One task can make multiple billable calls.
- **Notifications and recovery.** Cycle through pending notices. Select a background error notification to open the matching request. Delivery depends on system permissions and preferences.
- **Language and appearance.** Use the toolbar to switch between English and Simplified Chinese or light and dark themes.

## Connect other clients

For local API access alone, skip the Antigravity bridge. Open Clients and copy the endpoint, local access key and slot ID for the protocol your application uses. The default address is `127.0.0.1:18765`. Check the running app for the actual port.

| Protocol | Common endpoints |
| --- | --- |
| Google GenAI | `/v1beta/models`, `:generateContent`, `:streamGenerateContent` |
| OpenAI-compatible | `/v1/models`, `/v1/chat/completions`, `/v1/responses` |
| Anthropic-compatible | `/v1/messages`, `/v1/messages/count_tokens` |
| Image generation over MCP | `/mcp` with its own authorization header |

**Migrating from older builds.** For a 401 response, replace the old `mirage-local` placeholder with the key shown in Clients. Administration, model requests, the Antigravity bridge and image MCP have separate credentials. Keep upstream keys and admin tokens out of client settings.

**Where data goes.** Mirage stores its configuration and credentials under `~/.agy-mirage/` by default. Requests go to your selected providers. Search, vision relay and image generation may send relevant content to additional services. Before switching providers, check that you can share the conversation context with the new service. Keep local configurations, backups and keys private.

## Desktop updates

Open Settings → About and choose Check for updates. Mirage checks stable GitHub releases on demand and verifies the size and SHA-256 of the download. Starting with 0.3.5, macOS installs in a writable /Applications or ~/Applications folder using default launch settings offer Install and restart or Later. Let active requests finish before the brief gateway restart. If the new app exits before startup completes, Mirage attempts to restore the previous version. Versions through 0.3.2, Windows, Linux and unsupported install locations still require manual installation.

Mirage retries a release check up to twice after a connection interruption, timeout or temporary GitHub outage. Rate limits, certificate errors and missing files have separate messages. The local data folder retains one `last-update-issue.json` with the time, app version, error codes and recovery status of the most recent check that encountered an error.

If your build lacks the update button, use the [latest release](https://github.com/Audrey-cn/agy-mirage/releases/latest). The checksum manifest and installer share a release channel. Review the operating system’s signing prompts as well.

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

[Contributing](./CONTRIBUTING.md) · [Report a problem](https://github.com/Audrey-cn/agy-mirage/issues) · [MIT license](./LICENSE)

<a href="https://github.com/Audrey-cn/agy-mirage/actions/workflows/ci.yml">Check CI status</a>
