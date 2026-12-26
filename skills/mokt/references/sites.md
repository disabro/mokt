# Capturing sites with Mokt

How to snapshot a live site and understand how it is built, with the `mokt` MCP server. Full tool reference —
[tools.md](tools.md); tasks step by step — [recipes.md](recipes.md); when something fails —
[troubleshooting.md](troubleshooting.md).

## Before you start

1. `tabs` — which browser Mokt drives (`mode: bridge` — the person's own Chrome through the extension;
   `serve` — Mokt's own Chrome) and the versions. Lines starting with `⚠` at the top of a response mean
   something is out of date: "restart it" → call `restart`; "reconnect mokt in /mcp" or
   "chrome://extensions → Mokt → reload" → tell the person what to do (reload Mokt in
   `chrome://extensions`, `/mcp` → Reconnect) and wait.
2. The extension does not connect → the person pastes the bridge key into the Mokt options (extension icon →
   Options). Never look for the key or paste it yourself.

## Order of work

1. `open` — the URL in a **new tab**; its `tabId` is in the response. Pass `tab: tabId` everywhere after that.
   The person's own tab stays in front of them. The `open` response already includes a summary of hotspots:
   what expands on hover, pointer cursors without a button, tooltips, disclosure buttons.
2. `outline` — the page structure, `@N` numbers on buttons and fields, and the full hotspot map. It is cheap
   (about 90 times smaller than the HTML). **Never read the stand HTML in full** — `outline` is how you
   understand a page. An `@N` number does not change while the element stays in the DOM.
3. Capture the first page step by step: `page` (HTML stand), `shot` (PNG), `duo` (a block apart from the
   background). Open the PNG and look at it.
4. Pages of the same kind — one `run` (a script with `open`, `click`, `shot`, `page`, `each`…).
5. Data — `eval` that returns the answer (`.length`, `textContent`); style values — `spec`.
6. At the end — `close` your tab.

## A state: open → freeze → capture

Menus, tooltips and dropdowns close as soon as the mouse leaves, the tab goes to the background or the window
changes size. So open and freeze **in one command**, as steps:

```json
{ "tab": 12, "name": "menu", "full": true,
  "steps": [{ "hover": "@6" }, { "freeze": true }, { "expect": { "selector": "[role=menu]" } }] }
```

- `hover`, and `click` with `"input": "cdp"`, use the real mouse (isTrusted events): menus on `mouseenter`
  and dropdowns that ignore a scripted click do open.
- `{"freeze": true}` right after opening: a separate `freeze` call comes too late for a menu that closes by
  itself after a second.
- While frozen, the open state survives `shot` of the page and of a block, `duo` and `page`. At the end —
  `freeze` with `on: false`.
- `expect` for every state: a click that missed fails loudly instead of quietly capturing the default page.
- Close a dropdown by clicking its button again, not `Escape`: Escape closes the whole modal.

## Check that you captured the right thing

- `page` compares the stand with the live page by itself — `losses` in the response. `found: 0` means it
  carried over; otherwise the causes per element are in `_src-<name>.losses.json` (font, image, `::before`,
  background, hidden in the stand, empty WebGL canvas). `warning` means almost nothing was visible on the
  live page: "0 losses" means nothing then.
- Next to the stand — `_src-<name>.hotspots.txt`: the hotspot map. What appears on hover — `probe: true` on
  `page`, or the `probe` tool (slow: about 20 s on a big page).
- Compare the stand with the site by style — `compare` (the response lists only differences).
- One element is enough (a card, a menu, a button) → `extract` it, not the whole page. An `around` line in the reply
  names lines drawn by its neighbours: add them only if the person wants them.
- A copy where menus and tabs must work → `page` with `source: true`, then open its `index.html`. Search, forms and
  chart tooltips do not work in it — say so instead of rebuilding them unasked.
- The whole page by eye → `compare {a, b, pixels: true}`; a design as a picture → `a: {image: "design.png"}`. No diff
  script of your own. When it reports no differences, stop checking and tell the person what was not checked.
- A block from the site into a stand one-to-one — `extract` (the block's HTML and CSS, CDN sheets included).

## Traps

- The site changes its own URL (feeds, SPAs) — refer to the tab only by `tabId`, not by part of the URL.
- Width: in a narrow window the site re-lays itself out — `viewport: {"width": 1920, "height": 1080}`.
- Pages with hundreds of images — `assets: "files"`, otherwise the stand weighs tens of megabytes. Open such a
  stand through a local server, not `file://` (fonts do not load from `file://`).
- Right after navigating to a section — `{"idle": 800}` and `expect`: carousels and feeds scroll by themselves.
- Many shots of one site — pause 20–30 s between pages, otherwise HTTP 429.
- The site checks for a robot ("Just a moment", a captcha) — stop and tell the person which page it is and what it
  shows. Do not retry, solve the check or switch browsers on your own. If the person opens the page in their own Chrome
  and asks you to work with it there, continue in that tab.
- `guest: true` — the page without signing in, as a new visitor sees it.

## To Figma

A stand goes to Figma with the official Figma extension "Capture design" (a flat copy) or with the
official Figma MCP (editable layers) — see [figma.md](figma.md) and recipe 8 in [recipes.md](recipes.md).
