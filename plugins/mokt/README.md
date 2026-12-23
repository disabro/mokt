# Mokt for Claude

Mokt gives Claude a designer's eye for the interfaces you build together:

- **point at an element** — click **Share with AI** in the Mokt Chrome extension, pick a card, a menu or a button and
  paste it to Claude: it goes straight to that element and takes it with its styles and states;
- **the discrepancy map** — what still differs between your build and the
  original, numbered on a screenshot, in plain words; differences you mark as intended stay accepted;
- **your own components first** — point at an element and Mokt finds the closest component in your code, with
  its colour tokens and variants, so Claude reuses it instead of writing a near-copy;
- **snippets** — take a block out as one HTML file, polish it without rebuilding your app, your agent brings the changes back
  in one go;
- **the real design of a live page** — a block or the whole page with its styles, fonts, images, hovers, menus and
  pop-ups, plus PNGs at the width you need.

The plugin adds two things to Claude:

- **the `mokt` skill** — when to reach for each of these and how; it also walks you through first-time setup;
- **the `mokt` MCP server** — 20 tools: `extract`, `page`, `outline`, `similar`, `compare`, `spec`, `shot`, `duo`,
  `probe`, `hotspots`, `freeze`, `try`, `scan`, `run`, `act`, `eval`, `open`, `tabs`, `close`, `restart`.

## Try it

- Paste what **Share with AI** copied and add: "Take this card into my project."
- "Compare my local build with the design at https://example.com and show me what's still wrong."
- "Find this card in my project and reuse it instead of writing a new one."
- "Take the pricing block out as a snippet — I want to tweak spacing without rebuilding."
- "Copy the sign-up form from our old site with all its states."
- "Set up Mokt" — Claude checks what is installed and helps with the rest.

## Requirements

- **Node.js 22 or newer** — runs the MCP server (no npm packages, nothing else is downloaded).
- **Google Chrome** — installed as usual. macOS, Windows and Linux.
- Optional: the [Mokt Chrome extension](https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh), so you can point at elements and Claude can work in your own Chrome. A Figma plugin is coming soon. Mokt for Claude works without them.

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

Mokt is a tool. You decide what to use it for, and your AI agent does much of the work under its own
provider's terms of service.

When you work with someone else's site, you are responsible for what you take from it: text, images, code and
design may belong to someone. Check the site's terms and get permission where you need it. Don't use Mokt to
get around sign-ins, paywalls or other access restrictions.

## Privacy and support

- Privacy policy: https://github.com/disabro/mokt/blob/main/PRIVACY.md
- Questions and bugs: https://github.com/disabro/mokt/issues
- Security reports: denism@kakao.com — please do not open a public issue for a vulnerability.

## License

Mokt is source-available: the code is public, but it is not open source. Free for you and your team, including commercial and client work. Building Mokt into a product or service for
others, or redistributing it, needs a commercial licence — denism@kakao.com. Details — [LICENSE](LICENSE).
