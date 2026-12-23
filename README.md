# Mokt

**See it. Mokt it.** Like a card, a menu or a button on some site? Point at it. Your AI agent takes just that piece,
with its styles, fonts, hovers and open states, and brings it into your project.

## Point at it, don't describe it

When you describe an element in words, the agent has to find it first. Point at it instead:

1. In the [Mokt extension for Chrome](https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh), click **Share with AI**.
2. Hover the element. If only a part of it is highlighted, press ↑ to take the block around it, then click.
3. Paste into your agent and add what you want: "take this card into my project", "make mine look like this".

The agent gets the page address and the exact element, so it goes straight there. You need both the extension and the
Mokt plugin or MCP server.

## Why Mokt

Designing for a website? Work on it right in the browser: take a component, improve it, compare, put it back.

## Tested on ten models

Each model saved the same pricing card from GitHub as an HTML file with and without Mokt, three runs each.
A copy is exact when a script finds no difference from the live page in 10 checks.

| Model | Time without Mokt | Time with Mokt | Exact copies without | Exact copies with |
|---|---|---|---|---|
| Haiku 5.5 | 6 min 02 s | 38 s | 0 of 3 | 3 of 3 |
| Sonnet 5.5 | 1 min 14 s | 2 min 19 s | 0 of 3 | 1 of 3 |
| Sonnet 5.6 | 3 min 44 s | 54 s | 2 of 3 | 3 of 3 |
| Opus 5.5 | 3 min 02 s | 36 s | 0 of 3 | 3 of 3 |
| Opus 5.6 | 3 min 40 s | 1 min 01 s | 3 of 3 | 3 of 3 |
| Fable 5.2 | 5 min 25 s | 33 s | 3 of 3 | 3 of 3 |
| GPT-6 Luna | 29 s | 28 s | 0 of 3 | 0 of 3 |
| GPT-6.1 Terra | 43 s | 28 s | 0 of 3 | 3 of 3 |
| GPT-6.2 Sol | 37 s | 2 min 02 s | 0 of 3 | 3 of 3 |
| GPT-6.3 Astra | 1 min 54 s | 1 min 26 s | 0 of 3 | 1 of 3 |

Mokt did not always help: Sonnet 5.5 was slower with it and exact in 1 of 3 runs, and GPT-6 Luna in 0 of 3.
GPT-6.2 Sol declined to make an exact copy in two runs without Mokt. With Mokt connected, Sol and Astra did not call it in two of their three runs each. Those runs are counted too.
Mokt 1.1.3, December 2026, median time.
[Full results](https://mokt.dev/benchmark/), with cost and tokens.

## What else it does

**Your AI says it's done. Mokt shows what's still wrong.** The discrepancy map compares your build with the
original or the live site and names what still differs — up to five places, numbered on a screenshot, in plain words:
"the Buy button is missing", "the title font is 22 px, should be 28 px". Mark a difference as intended and the agent
leaves it alone next time. No list of selectors needed: Mokt works out which element is which. Moved a block from
your stand into your project's code? Ask "check the move": Mokt lists the places to look, each with a number, and
puts the stand and your component side by side.

**Your project already has this component. Why is your agent building it again?** Point at an element and Mokt
finds the closest component in your code — the file, what matches, what differs, the colour tokens and variants
it already has — so the agent reuses it instead of writing a near-copy. In our test on three open-source design
systems the right component was in the top three for 26 of 26 elements.

**Make twenty design changes. Rebuild your app once.** Take a block out as one HTML file, polish it with your agent
without waiting for rebuilds, then your agent brings every change back into the project in one go.

And everything around it:

- a block or a whole page with its real styles, fonts and images; menus and tabs can keep working in the saved page;
- your page compared with the original or with a picture of the design, in one request;
- PNGs of a page, a block or a modal apart from its background, at the width you need;
- a map of how a page is built and what appears on hover, cheap enough for the agent to read first;
- a warning when the page you are about to copy is already your own project.

Mokt runs on your computer, with no servers of its own: captures stay with you.

## What do you need?

| You want to | Get |
|---|---|
| Give your AI agent (Claude Code, Cowork, Codex, Gemini, Antigravity) a designer's eye | [Mokt for Claude](plugins/mokt) |
| Point at an element for your agent, capture sites by hand, or let the agent work in your own Chrome | [Mokt for Chrome](https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh) |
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

20 tools, in the order a design task uses them — get it: `extract`, `page`, `outline`; reuse yours: `similar`;
check it: `compare` (the discrepancy map), `spec`, `shot`, `duo`; dig into states: `probe`, `hotspots`, `freeze`,
`try`, `scan`, `run`; and the basics: `act`, `eval`, `open`, `tabs`, `close`, `restart`. The server code is
[plugins/mokt/tools/mokt-mcp.js](plugins/mokt/tools/mokt-mcp.js).

## Responsible use

Mokt is a tool. You decide what to use it for, and your AI agent does much of the work under its own
provider's terms of service.

When you work with someone else's site, you are responsible for what you take from it: text, images, code and
design may belong to someone. Check the site's terms and get permission where you need it. Don't use Mokt to
get around sign-ins, paywalls or other access restrictions.

## Privacy and license

Mokt sends nothing to anyone's servers: no analytics, no telemetry — [PRIVACY.md](PRIVACY.md).
Mokt is source-available: the code is public, but it is not open source. Free for you and your team, including commercial and client work. Building Mokt into a product or
service for others, or redistributing it, needs a commercial licence — write to
denism@kakao.com. Details — [LICENSE](LICENSE).
Questions and bugs — [Issues](https://github.com/disabro/mokt/issues).
