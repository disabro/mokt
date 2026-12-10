# Mokt

**Mokt** captures live websites and moves layouts between the web and Figma. "Mokt this site" — and you get:

- the whole page as one HTML file — a stand you can refine and show to developers;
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
| Capture sites by hand in Chrome, or let the agent work in your own Chrome | [Mokt for Chrome](extension) — coming soon |
| Move layouts between Figma and the web | [Mokt for Figma](figma-plugin) — coming soon |

## Mokt for Claude — quick start

```bash
claude plugin marketplace add disabro/mokt
claude plugin install mokt@mokt
```

Restart Claude Code and say "Set up Mokt" — Claude checks what is installed and helps with the rest.
Requires Node.js 22+ and Google Chrome; macOS, Windows and Linux. Details, other agents and what runs on your
computer — [plugins/mokt](plugins/mokt).

Only the skill (for claude.ai or Claude Desktop): download `mokt-skill-<version>.zip` from
[Releases](https://github.com/disabro/mokt/releases/latest) and upload it in Settings → Capabilities → Skills.

## Responsible use

Mokt is built for designers and developers working on their own products: moving a design between Figma and
code, checking a build against the design, studying how a page behaves. It can also capture other people's
sites, for example to analyse them. You are responsible for having the rights to whatever you copy with Mokt;
the author takes no responsibility for how it is used (see [LICENSE](LICENSE)).

## Privacy and license

Mokt sends nothing to anyone's servers: no analytics, no telemetry — [PRIVACY.md](PRIVACY.md).
Free for you and your team, including commercial and client work. Building Mokt into a product or
service for others, or redistributing it, needs a commercial licence — write to
denism@kakao.com. Details — [LICENSE](LICENSE).
Questions and bugs — [Issues](https://github.com/disabro/mokt/issues).
