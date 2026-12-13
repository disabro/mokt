---
name: mokt
description: "Mokt (also written or dictated as \"mocked\", \"mockt\", \"мокт\") — capture live websites and move layouts between the web and Figma. Sites: \"mokt this site\", \"capture this page\", \"make a stand from the site\", \"grab the modal / menu / popup\", \"capture the hover state\", \"PNG of this block\", \"compare the stand with the site\", \"copy this block one-to-one\", \"try our CSS on the live site\", \"how is this page built\" — whenever the mokt MCP server is available and the task touches a live site. Figma: a pasted dump starting with `=== MOKT v4`, `=== MOKT TEXT`, or any tree of lines like `FRAME \"…\" [#n] 320×100` — even with no request; \"build this from the Figma dump\", \"turn this frame into HTML/CSS\", \"review this layout\"; the reverse — \"put this back into Figma\", \"HTML to Figma\"; \"what should I export from Figma\"; editing a Figma file from a node link via the official Figma MCP. Setup: \"set up / install Mokt\", \"turn on the Mokt bridge\"."
license: "Mokt License — free for you and your team; embedding in a product or redistributing needs a commercial licence. See LICENSE.txt."
---

# Mokt

Mokt is three parts that speak the same language:

- **the "Mokt" Chrome extension** — captures pages in the person's own browser (signed in as them), freezes
  menus and animations, takes PNGs through the debugger;
- **the `mokt` MCP server** — the tools for you, the agent; commands reach the extension through a local
  bridge protected by a key;
- **the "Mokt" Figma plugin** — turns selected Figma layers into a text dump for the agent.

Read only the part the task needs:

| Task | Read |
|---|---|
| Set Mokt up, something is not installed, turn on the bridge to the person's own Chrome | [references/setup.md](references/setup.md) |
| Capture a site: stand (HTML), PNG, a modal apart from the background, states after clicks and hovers; understand how a page is built | [references/sites.md](references/sites.md) |
| Every MCP tool and parameter, steps, saving tokens | [references/tools.md](references/tools.md) |
| A task step by step (stand, all states of a modal, a social-post image, batches, compare, extract, try CSS) | [references/recipes.md](references/recipes.md) |
| The extension does not connect, a tool fails, a capture looks wrong | [references/troubleshooting.md](references/troubleshooting.md) |
| Figma dump (MOKT v4 / MOKT TEXT), layout from Figma to web, HTML back to Figma | [references/figma.md](references/figma.md) |
| Dump format line by line | [references/dump-format.md](references/dump-format.md) |
| Working next to the official Figma MCP server | [references/figma-mcp.md](references/figma-mcp.md) |

## Rules that always apply

- Start with `tabs`. A line starting with `⚠` in any response means something is out of date — follow it
  (`restart`, or ask the person to reload the extension / reconnect the MCP server) before going on.
- Work in your own tab: `open` returns a `tabId`; pass `tab` everywhere; `close` at the end. Do not touch the
  person's tab.
- Understand a page with `outline`, never by reading the stand HTML.
- Open a state and freeze it in one command: `"steps": [{ "click": "@7", "input": "cdp" }, { "freeze": true }]`.
- Look at the result: open the PNG; read `losses` in the `page` response.
- In the person's Chrome, a response may start with `since your last call (#…): …` — the person acted between your
  calls; avoid repeating it, and re-run `outline` if it warns that the page changed.
- Never search for or paste the bridge key — the person pastes it into the extension options.
