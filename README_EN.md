<div align="center">

# 🌌 Mirage (`agy-mirage`)

**Universal GenAI Gateway &amp; Capability Completion Control Deck for Antigravity Desktop / CLI**  
*Turn any OpenAI, Anthropic, Responses, or Google-native LLM into a first-class Antigravity citizen — locally, privately, and with zero config residue.*

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/Audrey-cn/agy-mirage?color=0ea5e9)](https://github.com/Audrey-cn/agy-mirage/releases)
[![Platforms](https://img.shields.io/badge/Platforms-macOS%20%7C%20Windows%20%7C%20Linux-10b981.svg)](https://github.com/Audrey-cn/agy-mirage/releases)
[![CI](https://github.com/Audrey-cn/agy-mirage/actions/workflows/ci.yml/badge.svg)](./.github/workflows/ci.yml)
[![Node](https://img.shields.io/badge/Node-%3E%3D22-6366f1.svg)](./package.json)

[简体中文](./README.md) · **English** · [Contributing](./CONTRIBUTING.md) · [Download Releases](https://github.com/Audrey-cn/agy-mirage/releases)

<br />

<img src="./docs/assets/preview-routing-dark.png" alt="Mirage · Model routing" width="880" />

<sub><i>Model routing in dark mode · Local test data</i></sub>

</div>

---

## Why Mirage?

Pointing Antigravity directly at a third-party OpenAI- or Anthropic-compatible endpoint breaks native tools, vision, image generation, prompt caching, and thinking budgets. Mirage runs a **100% local loopback gateway (`127.0.0.1:18765`)** that transparently heals protocol gaps and completes native capabilities:

| Area | Raw Third-Party Endpoint | With Mirage |
| :--- | :--- | :--- |
| **Native `search_web`** | Fails or returns empty on non-Gemini models | **4-tier Web Search cascade** (Gemini Grounding → Tavily / Bocha / Brave / SearXNG → No-key Google News RSS / MDN / HN / Live Weather + top-3 page body extraction) with strict anti-hallucination grounding |
| **Image Generation** | Fails with `no image generation models available` | **Built-in `/mcp` Streamable HTTP server** (`mirage_generate_image` via Agnes AI / FLUX / OpenAI / Gemini) + Turn-1 cache-safe routing hint + zero-residue auto-cleanup on Restore Native |
| **Vision on Text-Only Models** | HTTP 400 or dropped images | **Vision Relay**: base64 magic-byte MIME sniffing (fixes mislabeled `.jpg` as `image/png`), vision sidecar relay to text primary, 0ms LRU cache |
| **Subagent Brain Routing** | `browser` / `research` forced onto slow/expensive primary | **Deterministic tool-fingerprint routing**: preserves 100% of Antigravity's native WebView browser & read-only sandbox while routing `browser` (fast vision), `research` (cheap long-context), and `Fast-Tier` (titles/compaction) |
| **Runaway Thinking & Stalls** | Reasoning models burn entire context with zero answer | **Thought Guard + Stream Watchdog**: auto-strict profiles for high-risk reasoning models + 2nd-pass "thought continuation convergence" rescue |
| **Prompt Caching** | Broken by dynamic injections & unstable tool IDs | **Static prefix + deterministic `tool_call_id`**: verified **95%–98% cache hit rate** in multi-turn sessions |
| **Thinking Tiers & Slot Order** | Duplicate model rows & drifted ordering | **1:1 drag-and-drop slot order + native collapsed thinking-level submenu** + auto-adaptation (`none` / 2-tier toggle / 3–4-tier levels) |

---

## Architecture

```mermaid
flowchart LR
  subgraph Clients["Multi-Client Inbound Parity"]
    AGY["Antigravity Desktop / CLI<br/>GenAI /v1beta + MCP /mcp"]
    CDX["Codex Desktop / CLI<br/>/v1/responses · /v1/chat/completions"]
    CC["Claude Code / Desktop<br/>/v1/messages · count_tokens"]
  end

  subgraph Mirage["Mirage Local Gateway (127.0.0.1:18765)"]
    direction TB
    S1["Protocol Sanitizer & Self-Healing<br/>int64 Schema · OBJECT Arg Coercion · Orphan tool_call Heal · Multimodal countTokens"]
    S2["Capability Completion & Routing<br/>4-Tier Web Search · MCP Image Server · Vision Relay · Subagent Brain Routing"]
    S3["Resilience & Cost Guard<br/>Prompt Cache Shield · Thought Guard · Overflow Compaction · Multi-Key Pool · Direct/Proxy"]
    S1 --> S2 --> S3
  end

  subgraph Upstreams["Any Upstream LLM Provider"]
    U1["OpenAI / Responses Compatible<br/>GPT / DeepSeek / Agnes / SiliconFlow"]
    U2["Anthropic Compatible<br/>Claude / MiMo / MiniMax / Volcengine Ark"]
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

## Screenshots

Start in **Providers** to add or import a model, then create and test your first slot under **Model routing**. For local API access alone, open **Clients** and skip the Antigravity bridge.

**Model slots** and **Orchestration** share a page. Select a slot to change providers, edit fallbacks or inspect its latest request. Switch between English and Simplified Chinese or light and dark mode in the toolbar or under **Settings → General**. These desktop screenshots use a local test provider.

<table>
  <tr>
    <td width="50%">
      <img src="./docs/assets/preview-slots-light.png" alt="Model Slots Light Mode" />
      <p align="center"><b>Model Slots (Light)</b> — 1:1 drag-and-drop ordering, unified slots &amp; orchestrator groups, capability badges</p>
    </td>
    <td width="50%">
      <img src="./docs/assets/preview-capabilities-dark.png" alt="Capabilities Deck Dark Mode" />
      <p align="center"><b>Capabilities (Dark)</b> — Web Search, MCP Image, Thought Guard, Direct/Proxy Benchmark &amp; Subagent Brain Routing</p>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <img src="./docs/assets/preview-inspector.png" alt="Live Inspector" />
      <p align="center"><b>Requests</b> — Real-time request feed, cache hit stats, silent-fix audit trail &amp; redacted diagnostic bundle</p>
    </td>
  </tr>
</table>

---

## Quick Start

### Local access and upgrades

- Replace the old `mirage-local` placeholder in third-party clients and CC Switch with the local access key from Clients. CLI users can read `client.token` in their data directory. Use Bearer, `x-api-key` or `x-goog-api-key`. Share this key only with trusted clients. Admin, bridge and MCP credentials are separate.
- If an older Antigravity setup returns 401, reapply the bridge or reinstall the image MCP integration and restart the client. Images use unique names in `generated-images`. Custom output paths are rejected. URL Context connects directly to validated public addresses.
- The main restore action returns to the last pre-bridge snapshot. Settings also offers the original baseline and official mode. The development sandbox disables host application discovery and CC Switch import.

### Option 1: Download Prebuilt Desktop App (Recommended)
Grab the installer for your OS from [**GitHub Releases**](https://github.com/Audrey-cn/agy-mirage/releases):
- **macOS**: `Mirage-*-arm64.dmg` (Apple Silicon) or `Mirage-*-x64.dmg` (Intel) — if Gatekeeper warns on unsigned open-source builds, run `xattr -cr /Applications/Mirage.app`.
- **Windows**: `Mirage Setup *.exe` (installer) or `Mirage *.exe` (portable)
- **Linux**: `Mirage-*.AppImage` or `Mirage-*.deb`

### Option 2: Run from Source / Isolated Sandbox
Requires **Node.js >= 22**:

```bash
git clone https://github.com/Audrey-cn/agy-mirage.git
cd agy-mirage
npm install

# Zero-risk local sandbox (never touches real ~/.gemini/config/config.json)
npm run dev:sandbox

# Launch Electron Desktop App
npm run start:desktop

# Package installers
npm run dist:mac
npm run dist:win
npm run dist:linux
```

---

## Desktop updates

Open Settings → About and choose Check for updates. Mirage contacts [GitHub Releases](https://github.com/Audrey-cn/agy-mirage/releases/latest) on demand and offers a matching installer only for a newer stable release. After verifying its size and SHA-256, Mirage reveals the download in your file manager. Save your work and quit Mirage before installing. This briefly interrupts an active bridge.

The checksum manifest and installer come from the same release channel. Review the operating system’s signing prompts. Mirage never runs the installer silently.

## License & Upstream Contributions

- Released under the **[MIT License](./LICENSE)** — 100% local-first, zero telemetry, keys stored locally in `~/.agy-mirage/`.
- **Pull Requests & Issues are warmly welcome!** See [**CONTRIBUTING.md**](./CONTRIBUTING.md) for dev setup, provider preset additions, and test guidelines.
