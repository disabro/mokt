<!-- Two images, not <picture>: GitHub hides the one that does not match its own theme (#gh-…-mode-only). Keep them out of a link. -->
<p align="center">
<img src="docs/images/banner-light.svg#gh-light-mode-only" width="830" alt="Mokt. See it. Mokt it. A card is picked on any site and lands in your project.">
<img src="docs/images/banner-dark.svg#gh-dark-mode-only" width="830" alt="Mokt. See it. Mokt it. A card is picked on any site and lands in your project.">
</p>

<p align="center">
Like a card, a menu or a button on some site? Point at it. Your AI agent takes just that piece,<br>
with its styles, fonts, hovers and open states, and brings it into your project.
</p>

<p align="center">
<a href="#quick-start"><img src="https://img.shields.io/badge/Quick_start-Claude_Code-c4603a?style=for-the-badge&labelColor=c4603a" alt="Quick start for Claude Code"></a>
<a href="https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh"><img src="https://img.shields.io/badge/Add_to-Chrome-262624?style=for-the-badge&labelColor=262624" alt="Add to Chrome"></a>
<a href="#mcp-server"><img src="https://img.shields.io/badge/Any_agent-MCP-262624?style=for-the-badge&labelColor=262624" alt="Use with any agent over MCP"></a>
</p>

<p align="center">
<a href="https://www.npmjs.com/package/mokt-mcp"><img src="https://img.shields.io/npm/v/mokt-mcp?color=c4603a&label=npm" alt="npm version"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-source--available-555" alt="Source-available license"></a>
<a href="https://mokt.dev"><img src="https://img.shields.io/badge/site-mokt.dev-555" alt="mokt.dev"></a>
<a href="https://mokt.dev/benchmark/"><img src="https://img.shields.io/badge/benchmark-ten_models-555" alt="Benchmark on ten models"></a>
<a href="https://glama.ai/mcp/servers/disabro/mokt"><img src="https://glama.ai/mcp/servers/disabro/mokt/badges/score.svg" alt="Mokt MCP server on Glama"></a>
</p>

<p align="center">
<img src="docs/images/demo.gif" width="830" alt="On the left a pricing page, on the right a local copy: the agent reads the page with Mokt, rebuilds it section by section and compares it with the original.">
<br><sub>Replay of a real run, shortened: Claude Sonnet 5.5 rebuilds a demo page with 9 Mokt calls.</sub>
</p>

## Quick start

1. **Install the plugin** for Claude Code:

   ```bash
   claude plugin marketplace add disabro/mokt
   claude plugin install mokt@mokt
   ```

2. **Restart Claude Code** and say "Set up Mokt". Claude checks what is installed and shows a first capture.
3. **Add [Mokt for Chrome](https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh)** to point at elements with the mouse.
4. **Point at something.** Click **Share with AI**, pick the element, paste into your agent:
   > Take this card into my project.

Requires Node.js 22+ and Google Chrome; macOS, Windows and Linux. Codex, Gemini, Antigravity and other agents: [plugins/mokt](plugins/mokt).

## What you get

- **Just that piece.** One block or a whole page with its real styles, fonts and images. Menus and tabs keep working.
- **A check, not a promise.** Your agent says it's done; Mokt shows what still differs, numbered on a screenshot.
- **Your own components first.** Mokt finds the closest one in your code, so the agent reuses it.
- **Hidden states.** Hovers, dropdowns, modals and motion timings, without hunting for them.
- **Edits without rebuilds.** Polish a block as one HTML file, then the agent brings the changes back in one go.
- **Local.** Captures stay on your computer. No analytics, no telemetry.

## Tested on ten models

Each model saved the same pricing card from GitHub as an HTML file with and without Mokt, three runs each.
A copy is exact when a script finds no difference from the live page in 10 checks.

| Model | Time without | Time with Mokt | Exact without | Exact with Mokt |
| :-- | --: | --: | --: | --: |
| Haiku 5.5 | 6 min 02 s | **38 s** | 0 of 3 | **3 of 3** |
| Sonnet 5.5 | **1 min 14 s** | 2 min 19 s | 0 of 3 | **1 of 3** |
| Sonnet 5.6 | 3 min 44 s | **54 s** | 2 of 3 | **3 of 3** |
| Opus 5.5 | 3 min 02 s | **36 s** | 0 of 3 | **3 of 3** |
| Opus 5.6 | 3 min 40 s | **1 min 01 s** | 3 of 3 | 3 of 3 |
| Fable 5.2 | 5 min 25 s | **33 s** | 3 of 3 | 3 of 3 |
| GPT-6 Luna | 29 s | **28 s** | 0 of 3 | 0 of 3 |
| GPT-6.1 Terra | 43 s | **28 s** | 0 of 3 | **3 of 3** |
| GPT-6.2 Sol | **37 s** | 2 min 02 s | 0 of 3 | **3 of 3** |
| GPT-6.3 Astra | 1 min 54 s | **1 min 26 s** | 0 of 3 | **1 of 3** |

Mokt did not always help: Sonnet 5.5 and GPT-6.2 Sol were slower with it, and GPT-6 Luna was exact in 0 of 3.
Mokt 1.1.3, December 2026, median time. [Full results](https://mokt.dev/benchmark/), with cost and tokens.

<details>
<summary>How the runs were counted</summary>

GPT-6.2 Sol declined to make an exact copy in two runs without Mokt. With Mokt connected, Sol and Astra did not call it in two of their three runs each. Those runs are counted too.
</details>

## Why Mokt

Designing for a website? Work on it right in the browser: take a component, improve it, compare, put it back.

## MCP server

`mokt-mcp` on npm, `io.github.disabro/mokt` in the official MCP Registry. It runs locally over stdio, so any MCP client can use it:

```json
{ "mcpServers": { "mokt": { "command": "npx", "args": ["-y", "mokt-mcp"] } } }
```

<details>
<summary><strong>All 20 tools</strong></summary>

| For | Tools |
| :-- | :-- |
| Get it | `extract`, `page`, `outline` |
| Reuse yours | `similar` |
| Check it | `compare`, `spec`, `shot`, `duo` |
| Dig into states | `probe`, `hotspots`, `freeze`, `try`, `scan`, `run` |
| Basics | `act`, `eval`, `open`, `tabs`, `close`, `restart` |

The server code is [plugins/mokt/tools/mokt-mcp.js](plugins/mokt/tools/mokt-mcp.js).
</details>

## FAQ

<details>
<summary><strong>I only have the Claude desktop app. Can I use it?</strong></summary>

Yes. Install Claude Code first with the official installer: `curl -fsSL https://claude.ai/install.sh | bash` on macOS and Linux, `irm https://claude.ai/install.ps1 | iex` in Windows PowerShell. The plugin then shows up in the desktop app too.

Only the skill, for claude.ai or Claude Desktop: download `mokt-skill-<version>.zip` from [Releases](https://github.com/disabro/mokt/releases/latest) and upload it in Settings → Capabilities → Skills.
</details>

<details>
<summary><strong>Do I need both the extension and the plugin?</strong></summary>

The plugin or MCP server is enough for your agent to open pages by address. The extension lets you point at an element, capture sites by hand, or let the agent work in your own Chrome.
</details>

<details>
<summary><strong>How well does it find my own components?</strong></summary>

In our test on three open-source design systems the right component was in the top three for 26 of 26 elements.
</details>

<details>
<summary><strong>Does anything leave my computer?</strong></summary>

Mokt sends nothing to anyone's servers: no analytics, no telemetry. [PRIVACY.md](PRIVACY.md)
</details>

<details>
<summary><strong>Is it free?</strong></summary>

Free for you and your team, including commercial and client work. The code is public, but it is not open source: building Mokt into a product or service for others, or redistributing it, needs a commercial licence. Write to denism@kakao.com. [LICENSE](LICENSE)
</details>

<details>
<summary><strong>Is there a Figma plugin?</strong></summary>

Mokt for Figma, to move layouts between Figma and the web, is coming soon.
</details>

## Responsible use

Mokt is a tool. You decide what to use it for, and your AI agent does much of the work under its own
provider's terms of service.

When you work with someone else's site, you are responsible for what you take from it: text, images, code and
design may belong to someone. Check the site's terms and get permission where you need it. Don't use Mokt to
get around sign-ins, paywalls or other access restrictions.

---

<p align="center">
<a href="https://mokt.dev">mokt.dev</a> · <a href="https://github.com/disabro/mokt/issues">Questions and bugs</a> · <a href="PRIVACY.md">Privacy</a> · <a href="LICENSE">License</a>
</p>
