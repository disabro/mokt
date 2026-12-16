# Mokt for Claude

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-disabro-mokt-d9482b68/badge.svg)](https://www.tensorblock.co/mcp/servers/github-disabro-mokt-d9482b68)

Mokt lets Claude capture live websites the way a designer needs them: the whole page as one HTML file you can
refine (a "stand"), PNGs of a page, a block or a modal at the width and density you choose, open menus and
hover states frozen in place, and a map of how the page is built. It also reads and writes Mokt layout dumps,
so layouts can move between the web and Figma.

The plugin adds two things to Claude:

- **the `mokt` skill** — how to capture sites, read page structure, compare a stand with the live site, and
  work with Figma dumps; it also walks you through first-time setup;
- **the `mokt` MCP server** — the tools Claude uses: `tabs`, `open`, `outline`, `page`, `shot`, `duo`, `act`,
  `probe`, `freeze`, `spec`, `compare`, `extract`, `try`, `eval`, `run`, `hotspots`, `scan`, `restart`, `close`.

## Try it

- "Mokt this site: https://example.com — a stand of the home page and a PNG of the hero at 1440 px."
- "Open the pricing page, hover the plan cards one by one and give me a PNG of each hover state."
- "Grab the sign-in modal apart from the page behind it, and tell me what was lost in the capture."
- "Set up Mokt" — Claude checks what is installed and helps with the rest.

## Requirements

- **Node.js 22 or newer** — runs the MCP server (no npm packages, nothing else is downloaded).
- **Google Chrome** — installed as usual. macOS, Windows and Linux.
- Optional: the [Mokt Chrome extension](https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh), so Claude can work in your own Chrome. A Figma plugin is coming soon. Mokt for Claude works without them.

Works in Claude Code and in Cowork running on your computer. In the claude.ai web chat only the skill loads:
the MCP server needs your computer.

## Codex and other agents

Mokt is a plain MCP server plus a skill, so any agent that speaks MCP can use it. For Codex:

1. Download the repository (Code → Download ZIP, or `git clone https://github.com/disabro/mokt ~/mokt`).
2. Copy the skill: `plugins/mokt/skills/mokt` → `~/.codex/skills/mokt`.
3. Add the server to `~/.codex/config.toml` (use your own path):

   ```toml
   [mcp_servers.mokt]
   command = "node"
   args = ["/Users/you/mokt/plugins/mokt/tools/mokt-mcp.js"]
   ```
4. Restart Codex and say "Set up Mokt".

Or paste this into Codex and let it do the steps: _"Install Mokt for Codex: clone https://github.com/disabro/mokt
to ~/mokt, copy plugins/mokt/skills/mokt to ~/.codex/skills/mokt, add an `[mcp_servers.mokt]` entry to
~/.codex/config.toml with command "node" and args pointing to ~/mokt/plugins/mokt/tools/mokt-mcp.js (full
path), then tell me to restart Codex."_

Other MCP clients: run `node <path>/plugins/mokt/tools/mokt-mcp.js` over stdio.

## What runs on your computer

Everything stays local. Mokt has no server of its own, no analytics and no telemetry.

- **Mokt's own Chrome.** By default the MCP server starts your installed Chrome with a separate profile in
  `~/.mokt/chrome-profile` and controls it through the Chrome DevTools Protocol on `127.0.0.1`. You can sign
  in to sites in that window once; sign-ins stay in that profile. The window closes when Claude disconnects
  or after 20 minutes without work.
- **Files.** Stands, PNGs and reports are saved to `~/Downloads/mokt`. Service files live in `~/.mokt`.
- **Network.** Chrome loads the pages Claude opens, as it would for you. The server itself listens only on
  `127.0.0.1` (port 8799 by default) and sends nothing anywhere.
- **The bridge (optional).** If you ask Claude to work in your own Chrome, the server waits for the Mokt
  extension on `127.0.0.1:8799`. The connection is protected by a random key that both sides verify (HMAC);
  without the key the extension connects to nothing. When you turn the bridge on, the server puts the key on
  your clipboard so you can paste it into the extension options — Claude never sees the key.
- **Clicks and scripts.** At Claude's request Mokt clicks, hovers and runs scripts on the pages it opened,
  to open menus and read styles. When it explores a page on its own (`probe`), it skips buttons that look like
  buying, deleting, sending or signing out.

## Responsible use

Mokt is built for designers and developers working on their own products: moving a design between Figma and
code, checking a build against the design, studying how a page behaves. It can also capture other people's
sites, for example to analyse them. You are responsible for having the rights to whatever you copy with Mokt;
the author takes no responsibility for how it is used (see [LICENSE](LICENSE)).

## Privacy and support

- Privacy policy: https://github.com/disabro/mokt/blob/main/PRIVACY.md
- Questions and bugs: https://github.com/disabro/mokt/issues
- Security reports: denism@kakao.com — please do not open a public issue for a vulnerability.

## License

Mokt is source-available: the code is public, but it is not open source. Free for you and your team, including commercial and client work. Building Mokt into a product or service for
others, or redistributing it, needs a commercial licence — denism@kakao.com. Details — [LICENSE](LICENSE).
