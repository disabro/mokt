# Mokt

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-disabro-mokt-d9482b68/badge.svg)](https://www.tensorblock.co/mcp/servers/github-disabro-mokt-d9482b68)

**Mokt** is for designers and front-end developers who work with AI agents. It captures live websites, finds the same components in your own code and moves layouts between the web and Figma. "Mokt this site" — and you get:

- the whole page as one HTML file — a stand you can refine and show to developers;
- the component you already have — point at an element and Mokt finds the closest one in your code, so the agent reuses it instead of writing a new one;
- PNGs of a page, a block, or a modal apart from its background — at the width and density you need;
- open menus, tooltips and hover states — Mokt freezes them so they stay open while you capture;
- a map of how the page is built: buttons, disclosures, what appears on hover;
- a check of the stand against the site: what was lost in the capture and why;
- Figma and back — through a text dump of the layout.

Mokt runs on your computer, with no servers of its own: captures stay with you.

## What do you need?

| You want to | Get |
|---|---|
| Let an AI agent (Claude Code, Cowork, Codex) capture sites for you | [Mokt for Claude](plugins/mokt) |
| Capture sites by hand in Chrome, or let the agent work in your own Chrome | [Mokt for Chrome](https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh) |
| Move layouts between Figma and the web | Mokt for Figma — coming soon |

## Mokt for Claude — quick start

The first command connects this GitHub repository, the second installs the plugin from it:

```bash
claude plugin marketplace add disabro/mokt
claude plugin install mokt@mokt
```

No `claude` command, for example only the Claude desktop app? Install Claude Code first with the official installer: `curl -fsSL https://claude.ai/install.sh | bash` on macOS and Linux, `irm https://claude.ai/install.ps1 | iex` in Windows PowerShell. The plugin then shows up in the desktop app too.

Restart Claude Code and say "Set up Mokt" — Claude checks what is installed, helps with the rest and shows a first capture.
Requires Node.js 22+ and Google Chrome; macOS, Windows and Linux. Details, other agents and what runs on your
computer — [plugins/mokt](plugins/mokt).

Only the skill (for claude.ai or Claude Desktop): download `mokt-skill-<version>.zip` from
[Releases](https://github.com/disabro/mokt/releases/latest) and upload it in Settings → Capabilities → Skills.

## MCP server

Under the plugin is an MCP (Model Context Protocol) server: `mokt-mcp` on npm, `io.github.disabro/mokt` in the
official MCP Registry. It runs locally over stdio, so any MCP client can use it, not only Claude:

```json
{ "mcpServers": { "mokt": { "command": "npx", "args": ["-y", "mokt-mcp"] } } }
```

Tools: `tabs`, `open`, `outline`, `page`, `shot`, `duo`, `spec`, `compare`, `extract`, `probe`, `hotspots`, `act`,
`eval`, `freeze`, `try`, `run`, `scan`, `restart`, `close`. The server code is
[plugins/mokt/tools/mokt-mcp.js](plugins/mokt/tools/mokt-mcp.js).

## Responsible use

Mokt is built for designers and developers working on their own products: moving a design between Figma and
code, checking a build against the design, studying how a page behaves. It can also capture other people's
sites, for example to analyse them. You are responsible for having the rights to whatever you copy with Mokt;
the author takes no responsibility for how it is used (see [LICENSE](LICENSE)).

## Privacy and license

Mokt sends nothing to anyone's servers: no analytics, no telemetry — [PRIVACY.md](PRIVACY.md).
Mokt is source-available: the code is public, but it is not open source. Free for you and your team, including commercial and client work. Building Mokt into a product or
service for others, or redistributing it, needs a commercial licence — write to
denism@kakao.com. Details — [LICENSE](LICENSE).
Questions and bugs — [Issues](https://github.com/disabro/mokt/issues).
