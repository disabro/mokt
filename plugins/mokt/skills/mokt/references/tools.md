# Mokt tools reference

The `mokt` MCP server is `tools/mokt-mcp.js`: stdio, no dependencies (Node 22+). It runs on top of
`tools/ir-capture.js` and sends commands to its port 127.0.0.1:8799. The page snapshot and the steps
themselves run in a browser: the bridge, Mokt's own Chrome, or the guest (see the Mokt README, "four entry
points").


## Connect

The easiest way is the Claude Code plugin `mokt`:

```bash
claude plugin marketplace add <owner>/mokt
claude plugin install mokt@mokt
```

Or add the server manually:

```bash
claude mcp add mokt -- node <path>/tools/mokt-mcp.js
```

Claude Desktop, in `claude_desktop_config.json`:
`{ "mcpServers": { "mokt": { "command": "node", "args": ["<path>/tools/mokt-mcp.js"] } } }`

Check: `/mcp` → `mokt` defaults to 20 tools (`tabs`, `open`, `close`, `outline`, `scan`, `act`, `page`, `shot`,
`eval`, `duo`, `hotspots`, `probe`, `freeze`, `spec`, `compare`, `extract`, `try`, `restart`, `run`, `similar`).

For captures and comparisons, pass `--toolset copy` after `mokt-mcp.js` or set `MOKT_TOOLSET=copy`.
Only `tabs`, `open`, `outline`, `page`, `shot`, `compare`, `close` and `restart` are available. Use `steps` in `page`
or `shot` before capture. To restore all tools, restart the MCP server with `--toolset full`.
The flag takes precedence over the environment variable.

Environment variables: `MOKT_MODE` is `auto` (default: if the port is taken, work with whatever is there;
if it is free, start Mokt's own Chrome), `bridge` (start the bridge), or `attach` (start nothing);
`MOKT_PORT` (8799), `MOKT_GUEST_PORT` (8796; if busy, a free one), `MOKT_OUT` (`~/Downloads/mokt`),
`MOKT_HEADLESS=1` (own Chrome without a window), `MOKT_PROFILE` (`~/.mokt/chrome-profile`).

## Workflow

1. `tabs`: which browser (`mode`: `bridge` or `serve`), versions, tabs with their `id`. Lines starting with `⚠ …`
   at the top of a response mean something is out of date: "restart it" → `restart`; "reconnect mokt"
   → tell the human.
2. `open`: the address in a **new tab**; the response has `tabId`. Use `tab: tabId` everywhere after that.
3. `outline`: page structure, `@N` numbers and the hotspot map (automatic). Need only the main area? Use `select` or
   `exclude: "chrome"`.
4. Buttons, menus, toggles: `act` — steps (click, hover, key) and back comes what changed and what appeared, with
   fresh `@N`. Cheaper than `shot` + `eval` after every click.
5. First page: step by step with `page` / `shot` / `duo`. The `shot` picture comes in the response — no need to read
   the file.
6. The rest of the similar pages: one `run`.
7. Data from the page: `eval`, or `evaluate` inside `run`, not the stand HTML. Style values: `spec`.
8. Your own tab: `close` it (the human goes back to the tab that was active). `close` only closes tabs opened by
   `open` (or `run` with `keepTab`); the person's tab is refused with `was not opened by the agent`.

In the person's Chrome your tabs sit in a tab group "Mokt", and the tab you are acting in shows a thin blue frame and
a "Mokt agent is working" label. It is hidden during captures, so it never gets into a PNG or a stand.

**The person's actions (bridge).** In the person's own Chrome they may click, type or close a dialog between your
calls. When that happens, the next response starts with a line like
`since your last call (#12→#15): person clicked "Confirm" · dialog "Delete?" closed · address → /orders`.
Take it into account and avoid repeating what they already did. `⚠ the page changed since you looked` means old `@N`
may point elsewhere — run `outline` again before clicking by number. What the person typed is never shown, only the
field. No line — no new actions by the person.

**Tabs.** `url` without `tab` on `open`, `outline`, `scan`, `shot`, `spec`, `extract`, `try` opens a new
**inactive** tab (its id is in the response): the human keeps their own tab in front. Chrome does not render a
background tab by itself, so for snapshots and steps (`shot`, `try`, `page`, `duo`, `act`, `run`) the bridge turns on
focus emulation for it: to the page it is visible and focused, frames run, timers are not throttled, and the snapshot
is taken in place. The tab does not switch and the Chrome window does not come to the front, even when minimized. If
the tab's debugger is busy (DevTools open), the bridge falls back to briefly activating the tab. `outline`, `spec`,
`eval`, `extract` run without emulation (page timers fire once per second there).
`foreground: true` on `open` makes the tab active right away; `newWindow: true` opens it in its own window. `tab` is an id from `tabs` or `open` (a number
with the bridge, 32 characters with own Chrome). A piece of the address is a fallback: a site can change its address
by itself (a clip feed rewrites it to the current clip), and the tab "disappears". `sameTab: true` on `open` opens the
address in the active tab. `page` with `url` opens its own tab and closes it afterwards; `run` also uses its own tab
and closes it at the end.

## Hotspots, automatically

Mokt finds the "live" parts of a page that you cannot see without a mouse, without being asked:

| Tool | What it adds on its own |
|---|---|
| `open` | a summary: how many hotspots and the main ones |
| `outline` | counts and examples with `@N`, menus first. Use `full:true` for all hotspots and motion |
| `page` | the map in `_src-<name>.hotspots.txt` next to the stand; the hover pass (what appears) only with `probe: true` |
| `extract` | hotspots inside the extracted block (in the response and as a comment in the file) |

The map:

```
hotspots: 4 (hover shows 1 · js hover 0 · cursor 1 · tooltips 1 · expands 1)
hover shows (1):
  div.player @6 «Player 1» → div.pop (hidden now) (opacity)
expands (1):
  button.more @9 «More» → menu [closed]
pointer cursor, not a button (1):
  div.map-tile @7 · cursor pointer «bhop_1» · onclick
tooltips (1):
  span.rank @8 — «Rank 12: Guardian»
what appears (walk over 1 points):
  hover on div.player @6 → appeared: div.pop 176×46 «Stats: 1250 Elo, 64% wins»
```

Sources: `:hover` / `:focus` rules from CSS (what they show on hover, even what is hidden right now), hover handled by scripts (`js hover`: menus that open on hover), a custom cursor without a button
(div "buttons"), tooltips, disclosures. Identical ones are
shown as "×N". `@N` numbers are shared with `outline`: step `{"hover":"@6"}`. The latest map of a page is also saved to
`~/Downloads/mokt/hotspots/<site>/<path>.txt`. Nothing is hovered or clicked unless you ask (`probe`, `page` with
`probe: true`); a map with no walk does not mean nothing appears.

`Tab skips it`: opens by click or hover, but the Tab key never reaches it; in a group — `Tab skips 1 of 2: @4`. Buttons and links with the same
problem (`role="button"` without `tabindex`, `tabindex="-1"`) are under `controls Tab skips`. A fact, not a verdict. Not reported: something inside or
around takes focus (a card with a regular link), tabs and menus walked with arrow keys, a second link to the same address, disabled
controls, a web component Mokt cannot look into.

Deeper: `probe`. `click: true` also opens expanders (dangerous ones, such as "Log out", "Delete", "Buy", "Send",
are skipped), one click each. In your own tab (`open`, untouched by the person) Escape tries to close what opened —
the reply says if it stayed open — and an address change goes back. In the person's tab, or one they have used since
`open`, nothing is undone: the walk stops after the first click, whatever it opened, and the reply counts only the
points actually walked — to test every expander, `open` the page in your own tab. `shots: true` takes a
PNG of the first element that appears (a failed PNG is said in the line); `limit` is how many hotspots (12). `hotspots` returns the map on its own (`within`:
inside a block; `styling`: also rules that only change color). `freeze` is the extension's freeze (bridge): a hover
tooltip stays on screen.

## Motion timings, automatically

Duration, delay, easing and keyframes are known to the browser: take them from Mokt, do not guess. Mokt includes
timings by default (`motion: false` turns it off): `outline` ends with a short summary (one example per kind, `full:true` for all),
`extract` returns `motion` for the block (also as a comment in the file), `page` writes the full list to a
`.motion.txt` file next to the stand. No motion found — no summary and no file.

```
motion: 2 running, 2 declared (on 4 elements) · prefers-reduced-motion rules: 1
running now (duration easing [delay] [repeats] · target · keyframes):
  animation spin 1.2s linear ∞ · div.loader @4 · transform rotate(0deg) → rotate(360deg)
  script #pulse 900ms cubic-bezier(.4,0,.2,1) ∞ alternate · span.badge @5 · opacity 0.4 → 1
declared — starts on hover / state change (most used first):
  transition transform 250ms cubic-bezier(.2,0,0,1), box-shadow 250ms ease-out delay 50ms · div.card ×3 @1
  animation pop 320ms ease-out fill both (not running) · div.modal @6 · opacity 0 → 1@60% → 1
```

`running`: animations and transitions playing now, from CSS or scripts (`scroll-driven` instead of a duration:
driven by scroll). `declared`: transitions and animations that start on hover or a state change; identical ones are
merged, most used first. `gsap tweens`: GSAP animations, when the page uses GSAP. Not visible: script animations that
already finished and were removed, and motion a script draws frame by frame: trigger it with `act`, then `extract`
the block.

## Loss collector, automatically

After each `page` (a single snapshot, not a series) Mokt compares the stand with the live page on its own. Before the
snapshot it marks up to 150 notable elements and records how they look; after it, it opens the stand through its own
local server (not `file://`) and checks the same elements. The response has `losses`:

```json
"losses": { "checked": 150, "found": 3, "byCause": { "font file did not load": 2, "::before lost": 1 },
  "file": ".../_src-bhop.losses.json", "examples": ["h3.title «Leaders»: font Inter loaded → not loaded", …] }
```

Causes: the element did not make it into the stand (closed shadow DOM, iframe, canvas, inserted later by a script); an image
or background file was not downloaded; a background image or gradient was lost; a different font family, or the font
file did not load; different text styles; text or background color; border radius; opacity (an animation froze on a
different frame); lost `::before` / `::after`; different size; the element is hidden in the stand (wrong state); empty
canvas (WebGL without a frame). `warning` in `losses` means almost nothing was visible on the live page: "0 losses"
does not mean "all good" here, so open the stand and look. Details for each element are in `_src-<name>.losses.json`
next to the stand. `losses: false` on `page` skips the check (the reply says `not checked`); `lossMax` sets how many elements (150).

## Tools

Common parameters: `tab` is a tab id (or a piece of the address; without it, the active tab); `url` opens in a new
tab; `guest: true` is the guest without sign-in (later calls need only `tab`); `viewport` is the window size for the snapshot; `steps` are steps
before the snapshot; `out` is a file or a folder (then `<name>.<extension>` inside it).

### `viewport`

`{"width":1100,"height":900,"dpr":2}`, or a list of widths `[1000, 1100, 1280]`, which gives one file per width
(`-w1000`, `-w1100`…). Default height is 900. One size is remembered for the tab: later commands on it use it by
themselves, no need to pass `viewport` again (`open` with `viewport` remembers it too). Through the bridge the human's
window does not change: the size is emulated by the debugger for each command. In own Chrome the size stays on the
tab between commands and is re-applied only when it changes. `eval` does not set the size. Own Chrome without `viewport` is
1440×900 (the window is set at launch and kept between commands; the visible area is about 1440×813); the bridge without `viewport` uses the window as it is. `dpr` 1–4 is the PNG density.

### `outline`: page outline

Reading does not change the page. A fixed header gets the line `fixed header: its look on scroll not measured —
scroll:true measures it (scrolls the page)`; `scroll: true` on `outline` or `extract` measures it.

Structure and relations instead of HTML: the home page of a typical site is ~1,300 tokens, its HTML is ~123,000.

```
main 860×900
  tabs .tabs 812×36
    tab "Overview" [active] @1 · tab "Analytics" @2
  button "By groups" @3
  section .progress 772×213
    text "Overall progress"
  table 136×240 #maps
    text "bhop_1" · text "01:12"
    … ×7 more like it: "bhop_2 02:03", "bhop_3 00:58", …
layers above the page:
  button "Support chat" @4 · fixed z=5 at 1028,828
```

- indentation shows what belongs to what; identical siblings: the first one and "… ×N more like this" with the text and `@N` of each; simple siblings
  (menus, tabs) on one line, separated by " · ";
- `[active]`, `[open]`, `[closed]`, `[disabled]`, `[checked]` are states; `→ dialog`, `→ #id` is what it opens;
- `@N` is the number of a button, link, field, layer or `label` line (an element named only by `aria-label`: a
  timeline marker, an area): step `{"click":"@2"}`. The `data-mg` mark lives in the DOM until
  the page reloads, and the number does not change: a repeated `outline`, `hotspots`, `probe` return the same `@N`; new
  elements get the next numbers. After a reload (`page` with `url`, `run` with `open`) use text or a selector;
  `selectors: true` prints selectors for buttons without unique text;
- `not read @N`: a place whose contents cannot be read as text — `iframe … — a page inside, not read`, `canvas 600×300 — not read`,
  `x-card 300×80 — closed shadow DOM, not read`; a picture without a description says `no alt @N`. Unknown does not mean empty: look with
  `shot`, `select: "@N"`. `closed shadow DOM: not checked` means an older extension that cannot find it;
- `select`: only that block; `exclude: "chrome"`: without header, nav, aside, footer; or a list of selectors;
- `max`: line limit (400). What did not fit is counted by kind: `… 173 more lines not shown (text 93, button 31, …) — max:178 shows
  all, or narrow select`; a deep or long part says so in place: `… 8 more lines inside — select:"@72"`;
- the last line `not shown: …` counts what is folded in the part you see and how to open it: identical siblings (`select` by `@N`), long
  rows (`covered: true`), pictures under 48 px (`extract`), open shadow DOM (`extract` with `view: "text"`). Nothing folded — no line;
- an open modal limits the tree to the dialog and skips hotspot and motion summaries: the first line stays the page
  (`page "…" url · window …`), the second is `modal "<name>" is open — showing only it · N controls behind ·
  background:true for all` (a small cookie banner or chat usually does not count); `background: true` — the whole
  page; `@N` from before stay valid after the dialog closes if their elements remain;
- `⚠ cut ↓` — the block runs past the window (scroll first); `⚠ clipped by div.x` — a parent cuts it off;
  `⚠ covered by …` — something lies on top of the control;
- `visible: true` — only what is on screen now (fully covered controls are left out); `background: true, covered: true`
  — also list the controls hidden under a modal;
- repeated buttons and links carry their card or row: `button "Like" (in: First post) @7`; an icon-only control is
  named from its icon (`link "trash (icon)"`) or, failing that, from a neighbour: `button (no name, left of "1") @8`.
  These hints are for reading; click by `@N`, not by the hint text.

### `page`: the page as one HTML file

The DOM as it is on screen now, all CSS from the CSSOM, images and fonts embedded, scripts removed. It opens without
the site and is the base of a stand.

Before the capture `page` scrolls to the end and back so content that appears on scroll shows up (`reveal`) — only in
your own tab: one you opened with `open` that the person has not used since, or `url` without `tab` in the call (a
temporary tab). In the person's tab — or yours once they clicked or typed in it — it keeps their position and says
`reveal: "not scrolled: the person's tab …"`: the stand may lack what appears on scroll. `reveal: true` scrolls
anyway; for a complete stand, `page` with `url`. `extract` follows the same rule, but only travels through the block,
not the whole page (`reveal: true` — the whole page); a block that only appears on scroll needs `reveal: true`.

Web components carry over: an open shadow root goes into the file as declarative shadow DOM
(`<template shadowrootmode="open">` inside the host), its `adoptedStyleSheets` as `<style>` inside the template, and
custom elements are defined empty so `:not(:defined)` rules do not hide them. A closed shadow root cannot be read —
the host is empty in the stand and the loss check reports it.

```json
{ "name": "bhop", "url": "https://example.com/leaderboard/bhop", "viewport": { "width": 1920, "height": 1080 },
  "assets": "files", "shots": [
    { "name": "base", "steps": [] },
    { "name": "groups", "steps": [{ "click": { "text": "By groups" } }, { "expect": { "text": "Groups" } }] } ] }
```

- without `url`: the tab as it is (the state you already reached); with `url`: a new tab;
- `shots`: a series of states from one page load; the steps of each continue from the previous one. The address may
  change without a reload (tabs, filters via `pushState`). Files are `_src-<name>-<shot>.html`;
- `assets: "files"`: resources as files in `_src-<name>_files/` next to it (otherwise a page with hundreds of
  thumbnails weighs 100 MB); each shot in a series gets its own folder;
- `network: true`: the site's requests (XHR, fetch) in `.network.json`;
- the response has `path`, `bytes`, `failed` (what did not load), `blocked` (Cloudflare challenge page; the file goes
  to `_blocked/`), `failedAll` (404s shared by all shots, as one list).

### `shot`: PNG

```json
{ "name": "maps", "tab": "profile", "viewport": { "width": 1100, "dpr": 2 },
  "from": ".tabs", "to": "#maps tr:nth-child(5)", "padding": 16, "hideFixed": true,
  "rects": { "progress": ".progress" } }
```

- `full`: the whole page; `select`: a block; `from` + `to`: a frame around both ("from the tabs to the 5th row");
  without them: the visible window; `padding`: margins, px;
- `hideFixed`: hide fixed elements (header, chat button), except the one that contains the cut-out; `hide`: your own
  selectors;
- `rects`: block frames in the response, in document CSS pixels and `inShot` (in the frame), with border radius;
- `name` with or without the extension: `menu` and `menu.png` both give `menu.png` (always PNG); the same in other tools;
- an open menu stays as it is while the cut-out is inside the window. `full` or a block beyond the edge stretches the window for the
  frame: the page gets `resize`; an entrance that a menu replays is shown finished. A menu that closes on `resize` — shoot without `full`;
- the response has `path`, `px` (image size), `clip` (the cut-out in CSS px), `window` — and the picture itself:
  no need to open the file. `look: false` — only the file (a series of PNGs you do not need to see). Over 8000 px
  per side or 3.4 MB — no picture in the response, only the file;
- Chrome's limit is 16,384 px per side: anything longer is cut at the bottom with a warning.

### `duo`: a block separate from the background (bridge only)

`screen.png` (the screen), `background.png` (without the block, the dimming overlay stays), `background-clean.png`
(without the dimming), `modal.png` (the block on transparent, with its shadow), `block.png` (the block by its frame and
border radius, with the page color under it, so there are no see-through gaps between parts), `layout.json` (where the
block is: `modal.box` in screen CSS px, radii, buttons and fields inside with their frames). `select` is the block;
`viewport` with `dpr` sets image density.

### Confirming irreversible steps

In `act`, `try` and `run`, Mokt stops before likely destructive clicks, Enter in sensitive forms,
and explicit form submission (`{submit:"#form"}` or `{submit:true}` for the focused control's form).
The warning shows the action and target. Earlier steps have already run. Ask the person before
proceeding. After approval, retry only that step on the same tab. In `act` and `try`,
`confirm:true` covers the whole call. In `try`, steps run before CSS or JS.

Ordinary links only trigger a warning for deletion, removal, unsubscribing or signing out.
Links inside forms, links with `role="button"` and `javascript:` URLs keep the full checks.
Cookie and consent banner buttons skip confirmation unless associated with a form.

In `run`, use `await click("Pay", {confirm:true})` or `await steps([{key:"Enter"}], {confirm:true})`.
A stop interrupts even `each`, returning the warning in `error` and partial rows, logs and files.
Use `keepTab:true` up front to keep a tab opened by the script. The check uses labels and form
attributes, can miss actions and does not inspect arbitrary JavaScript. `MOKT_CONFIRM=off` disables
the check only in Mokt's own Chrome. The bridge always checks.

### `act`: steps and what they changed

```json
{ "tab": "…", "steps": [{ "click": { "text": "Replay", "within": "nav" } }] }
```

The same steps as everywhere (`click`, `hover`, `key`, `type`, `wait`; the target is a selector, `@N` from `outline`
or `{"text": …}`). One requested click is at most one press: if the click lands on something else (a layer that
popped up), `act` stops with `⚠ the click did not reach the target: …; the remaining steps were skipped` — look
(`outline` or `look: true`) before clicking again. After the steps `act` waits for the effect itself: the first DOM change (up to 0.5 s), then until
it settles; after a click, key or text at least 0.35 s (a delayed panel), never more than 1.5 s. A call usually takes
0.15–0.6 s, so do not add `{"wait": ms}` steps. It waits longer only for a reason: a loading indicator appeared
(`aria-busy`, `role="progressbar"`, `<progress>`, "Loading…") — up to 6 s, or `⚠ still loading after 3.4 s: …` if it
hangs; a clicked link whose address changes later (single-page apps) — up to 4 s. The response:

- **changed** — buttons whose state or label changed: `[pressed=false] → [pressed=true]`,
  `«Speed 1x» → «Speed 2x»`, `[active]`; hidden ones do not count;
- **appeared** shows up to three blocks with `@N` for the next click (60-line outline limit per block). In `appeared (1 of 10 blocks)`,
  one of ten new blocks is shown. It can contain many links. An expanded trigger's `aria-controls`
  selects its new interactive panel. Otherwise blocks with links and buttons come first.
- **elements gone** — a count; **address** — if it changed.

- **⚠** — warnings: a selector matched several elements (the first visible one was used; total and visible
  counts), a field did not take the text after `type`.

**Covered target.** Before every click `act` checks what lies on top of the target. If a cookie banner, a modal or a
sticky header covers it, there is no click; the response names the layer and its buttons:
`⚠ not clicked: @14 is covered by #consent «Cookie consent» · its controls: @21 «Accept all» · @22 «Reject all»`.
Click one of them first, then repeat. Steps before that click have run; later steps have not. A target under a sticky
header at the edge is scrolled to the centre first; a layer that disappears within 0.6 s is waited out. Buttons inside
shadow DOM come without `@N` (click them by text); a banner in an iframe has no buttons to offer. If a click did not
reach its target, `act` retries once and then says so.

Before the steps `act` waits for the page to finish loading (a `body`, parsing done, up to 10 s). A failure
mid-navigation reads "the page was loading or changing while act ran": not a site error, call `act` again.

`look: true` — a picture of the window too, in CSS pixels (the window width, not doubled on Retina); `scale: 2` —
sharper. The page stays as it is: an opened menu is not closed.

### `eval`: a value from the page

`{"js": "document.querySelectorAll('tr').length"}`. A promise is awaited; its rejection is an error. Up to 50 MB. A top-level `return` works too.
Do not change the page unless the human asks.

The code runs in the page itself, like the DevTools console: `window`, `document`, `fetch`, `localStorage`,
`sessionStorage` of that tab. `undefined` comes back as `null`. In own-Chrome mode (`serve`) there are none of
the person's sign-ins or data — check `mode` in `tabs`. A result over 60,000 characters is saved to a file as is
(`.json` if it is JSON — one `JSON.parse`, no second unwrapping); the response has the path and the start.

### `scan`: reconnaissance

What opens popups, menus, modals; what is already open; fixed elements. Lines of the form
"selector | text | popup | expanded". `outline` is usually enough.

### `spec`: measurements for comparison

`{"tab": 12, "selectors": {"header": ".modal header", "button": ".modal .btn"}, "viewport": {"width": 1920}}` →
one line per selector:

```
header | box 264,215 772×49 · font 700 15px/normal Arial · color #ffffff · bg #1f2535 · pad 16px · radius 16px 16px 0px 0px · text Overall progress
```

`box` is x,y in document CSS px plus size; `font` is weight, size/line height, family; colors in hex;
the family is the one that draws most of the letters, not the first name in `font-family` (that one may be missing from the
page and the system, or lack these letters). `(not loaded yet)`: declared, file not downloaded; `(not certain)`: the letters
cannot be told from the browser's fallback (happens with CJK); the whole list: `props: ["font-family"]`;
`pad`, `margin`, `border`, `radius`, `layout` (flex/grid, gap, alignment), `shadow`, `opacity`, `text`;
`n` is how many elements matched. The **visible** one is measured (the one with the most area in the window; in a feed
the first card is often off screen): `n 24 (visible: 3rd)`. Same for `extract`, `shot`, `duo`. `props` adds more
properties. One call instead of a dozen `eval`s.

### `compare`: site vs stand

`{"a": {"tab": 12}, "b": {"url": "http://localhost:8791/stand.html"}, "selectors": {...}, "viewport": {"width": 1920}}`
runs the same `spec` on both; the response is the differences: `header.radius: 16px … → 12px …`.
Numbers in px use a `tolerance` (0.5). For the box only the size is compared (the block sits
in different places); `positions: true` compares coordinates too. The match count `n` is not compared. If the classes
on the site and in the stand differ, give selectors for each side: `{"title": [".info", ".hlf-titlerow"]}`.
`shot: {select: …}` also takes a PNG of both for a visual check. The measurement and the shot use one window size:
pass `viewport` once (a different `shot.viewport` is an error).

The first line counts them: `1 difference in 4 checked — 1 style`. No score or verdict: whether a change matters
(a heading turned from blue to red) is your call from the task. A missing block comes before a size, a size before a
color; the
short answer shows 20 lines, `… N more (full: true — all)`. `pixels: true` with `shot` adds a map where differing
pixels are red, and `by at most 2 of 255` is the largest color difference (a gradient drawn with a difference of 2 looks the same); very long full-page shots are compared from the top, and the answer says how much. One block against its
copy: `{"shot": {"select": ["on the site", "in the file"]}, "pixels": true}`, no `selectors` needed; `b` is shifted by a
fraction of a pixel for the shot when the blocks start differently, and the answer says so.
Values here go site → stand. A selector found on neither page is `unchecked` (`· 1 unchecked` in the first line), not a
match.

**`map: true`** — the discrepancy map: up to 5 places (missing, size, area, first screen first), numbered, no levels, values **stand → site**, a PNG of the stand
with numbered frames; numbers stay between calls for the same pair of pages and width. Repeated elements (`.card`)
are compared one by one (`×3 of 5`, `#3 of 5`); also order (`order swapped`, `rows swapped`), own shifts
(`moved right 6px against the rest`), clipping and covering. `accept: [N]` keeps the shown property as intended,
`accept: ["grid"]` — all of that element, `"none"` clears. Recipe 9.
Without `selectors` the map pairs elements itself (role, name, card or row, image) — first line `auto: 24 paired ·
1 only on the site · unchecked 2 (…)`; `select` narrows it to an area (`".modal"` or `[site, stand]`). Unchecked
means no sure pair: compare those with selectors, do not call the page done.

**`transfer: true` — a block moved from a stand into code.** `compare {"a":{"url":"http://localhost:3000"},"b":{"url":"http://localhost:3001"},"transfer":true,"select":"section"}`
(`a` — the stand, `b` — the page with the component; `select` may be `[reference, component]`; add `viewport` for another width). Classes and asset URLs mean nothing
after a move, so pairs come from the place in the block: exact text, the one image, a unique `alt` or nearby text, the one time value and decoration (several are not paired by order — they go to `unchecked` with their place; `b` — only in the component; also texts the reference lacks). The answer is a
short list of places to look, each with a measurement — past the window edge by N px, `5 lines instead of 4`, time
format `hh:mm:ss (reference mm:ss)`, an image that looks different by its pixels (a `data:` image and a file with the
same picture are the same), `::before` background or mask gone and «the CSS declares url(…) but it computes to none»,
a heading or button font — plus `pairs: …-pairs.png`, each place side by side at one scale. They are places, not
verdicts: look at the pair image, decide, fix, compare again. `unchecked` — no sure pair (two equal buttons): the pair image may not show them — take a `shot` of each side
(`select` on that element) and look yourself. Tabs it opened by `url` are closed. One viewport per call.

**`snippet: "<file>.html"`** — what changed in a returned snippet against the original (only on the computer that
made it; elements are matched by structure, so the file needs no service ids). With `tab` — the transfer check on the project page: per state `matches`, `N left`, `N conflict`. Recipe 15.

### `extract`: a block from the site into a stand, one to one

`{"tab": 12, "select": ".signup-modal", "name": "signup", "viewport": {"width": 1920}}` → `extract-signup.html`
(opens by itself) and `extract-signup.css`:

- the block's HTML, with open shadow DOM (`<template shadowrootmode>`), without scripts, with absolute URLs; a component's own
  styles stay inside its `<template>`, not in the block's CSS;
- only the block's CSS: rules whose selectors match the block and its descendants (including `:hover`, `::before`),
  inside their own `@media` / `@supports` / `@layer` / `@container`; `@keyframes` only for animations in use,
  `@font-face` only for fonts in use;
- the block sits inside wrappers of its ancestors: the same tags and classes, `display: contents` (no layout of their
  own). Rules like `.hcPmuh .info` are written through an ancestor and would not apply without it. The `<html>` and
  `<body>` classes (theme) go on the file's `<html>` and `<body>`;
- the `.mg-extract` wrapper: the width of the parent's content (percentages and `calc(100% − …)` are computed as on the
  site), values inherited from ancestors (font, color, line height) and CSS variable values;
- rules about neighbors (`.item + .item`, `:not(:last-child)`) work as on the site although the neighbors are not in the file: the
  element carries `data-mokt-near="n…"` (the rule applies) or `data-mokt-far="n…"` (it does not), and the selector reads
  `:is(.item + .item, :where([data-mokt-near~="n…"]))`. In the project use the original selector, without the marks;
- the site's root font size goes on `:root` of the file, so `rem` values keep their size;
- `theme`: the copy was taken in one system theme, and what the block takes from the page (variables, color, background) is a fixed
  value that will not follow the system theme as on the site; the line names what. No line — nothing like that found in the site CSS
  (a theme set only by a script through a class is not visible there);
- closed shadow DOM is in the file too (as open) in Mokt's own Chrome; in the person's Chrome it is only named. When its content could not be read, the response says `closed: "NOT in the file: …"`;
- of a font split by alphabet (`unicode-range`) only the parts the block's text uses, hidden text included, and Latin; text you add in
  another alphabet falls back;
- values of password and hidden fields and the site's comments are left out of the copy; the response says how many:
  `removed: "1 password value, 2 comments"`; other field values written in the HTML stay.
  `outline` and `act` show a password field as empty too, also after the site's "show password" button: empty there does not mean the text was not typed;
- out of several matches, the visible block is taken;
- a digit-reel counter (`number-flow` and the like) comes as the text a person sees (`$10`), not as every digit of its
  columns; styles added by other Chrome extensions (a custom cursor) are left out.

**Reading what it says — `view: "text"`.** Visible text and full link addresses (on screen they are often cut: `ffmpe…`), no
HTML, CSS or files, no scrolling. For "read this", "find", "summarize", "what do they say". When something on screen could not be
read as text (iframe, canvas, image without alt, closed shadow DOM), a line above the text says so with `@N` numbers for `shot`:
`not read, 4 (contents unknown; …)`.

**Reading the block without its weight — `view: "lean"`.** Returns the block's HTML and CSS like `inline: true`,
but big inline SVG (`data-lean="V1"`), `data:` images (`data:image/png,…I1`) and long URLs (`…/hero.avif?…`, `srcset`
as "4 variants 320w–2560w") come as short refs; `refs` lists them: size, viewBox, paint (`currentColor`, colors,
gradient), shapes, KB, `×N` for repeats. Classes, CSS rules, ARIA and the page text stay as they are. It is an
overview to read, not HTML to paste: the files on disk are full — to recolor or animate an icon, open the file and take
`svg #N` (counts every `<svg>` in it). With `inline: true` — an error: pick one. With `snippet: true` — both: the
file and this view in one reply (`view: "text"` too, in `text`).

Lines that neighbors draw around the block are already in the file (`.mg-extract::after`, listed in `around`), and its fonts are
embedded in the html (`fontsEmbedded`; the css keeps links).

Two or more blocks in one session: each gets its own file, `url` says which page it came from, and `together` names a
`….paste.html` per block — styles, fonts and markup in one piece, scoped to that block. Paste those on one page as they are;
the plain `.css` files share class names and variables and would repaint each other.

To check the transfer, `compare` the site with the `extract` file: it should say "match". Stylesheets from other
domains that cannot be read (CORS) are listed in `skippedSheets`.

**`snippet: true`** — one self-contained file instead of HTML + CSS (`<name>.html` in your `out` folder; `<name>.mokt.html` without `out`
or when another `<name>.html` is already there): fonts and images inside (what
could not be embedded is listed in `notEmbedded`), no site scripts, a switcher only when there are `states`; ready to use as is, nothing to clean out; the original stays on this
computer for `compare snippet`. With `tab`, `compare` reloads the page: a block taken by `@N` is found again by its traits, or the error asks for
`select` (CSS) of the block on that page; your `@N` stay on the same elements, and the ones that could not be matched for certain are named. `states: [{"name":"Open","steps":[…]}, {"name":"Hover","hover":".buy"}]` — `steps`
states are `<template>` copies, `hover` / `focus` / `active` are forced in the file. `credit: false` — no Mokt line.
`switcher: false` — no state bar on the page: for a file placed as a finished mockup (a canvas, a project); states still
open by address (`#open`). `read` in the response says which lines are the design
and markup: below them are only embedded resources. `check` in the response has ready calls for the file: `shot` to see it, `compare` for what changed; add `tab` only after you
edit the file — right after `extract` it always matches. Recipe 15.

### `try`: try our CSS on the live site

`{"tab": 12, "cssFile": "/path/stand/modal.css", "shot": {"select": ".modal"}, "before": true, "viewport": {"width": 1920}}`
applies the styles on top of the page, takes a PNG (`before: true`: also one before), then removes the styles. `js`
adds code; it cannot be rolled back, so the page reloads after the snapshot (`reload: false` keeps it). With CSS only,
"before" and "after" are taken in one command: CSS animations are paused, our stylesheet is switched on between frames,
and if a feed or carousel managed to change the DOM, the pair is retaken (up to 6 times); `frame` in the response says
whether it came out as "one frame". Then everything goes back as it was.

### `restart`: restart the bridge and the extension

Use it when the response has `⚠ … restart it` or `⚠ the extension in Chrome is …, disk has …`. The bridge on the port is restarted with the same parameters (from `/info`; for an old one, from the process on
the port), then the extension is reloaded from disk (`/reload`). It waits until the extension reconnects (up to 45 s). The MCP server does not restart itself this way: it
is reconnected in `/mcp`.

`mode: "bridge"` — the person wants you to work in their own Chrome (their sign-ins): the bridge starts in place
of Mokt's Chrome. `mode: "own"` — back. If the extension is not connected yet, the server itself puts the key on the
person's clipboard (the value never appears in the response), and the response starts with `say`: tell the person exactly
that, as a separate last paragraph of your reply ([setup.md](setup.md), section 5). Never read, search for or paste the key yourself. If the wanted mode is already running but the bridge on the port is older than the
version on disk, the same call restarts it too: one `restart` is enough.

### `run`: a script over many pages

Like Cloudflare's Code Mode: intermediate responses do not go through the context; you get the result — so you do not
see the screens while it runs. For independent pages after one visual check. A flow (feed, wizard, quiz) — first 2–3
steps by `act` `look: true`, then a loop that checks the expected state after each step and throws when it is not there
(recipe 5). `ok` only means no error, not that the goal was reached. In the person's tab (bridge) `run` stops before
its next action when the person clicks, types or presses Enter or Escape there: `stopped: the person is using this tab`,
with their actions on top. The check runs before each helper that may act (`open` with a tab, `click`, `steps`,
`evaluate`, `freeze`, and `page` / `shot` / `extract` / `outline` / `duo` / `probe` with steps or clicks) — not inside a
command already sent. A tab `run` opened itself and the person then used is left open. Warnings that a copy is
incomplete (`not scrolled …`) go to `log` even when the script returns nothing. A wait that ran out before the page went quiet
(`{"idle": 2000, "timeout": 100}`) adds `⚠ idle: … not reached` to `log`. The code is the body of an async JS function:

```js
const urls = ['https://example.com/profile/1', 'https://example.com/profile/2']
await each(urls, async (u, i) => {
  await open(u)
  await expect({ selector: '.tabs' })
  await click('Analytics', { within: 'main', expect: 'Overall progress' })
  const rank = await evaluate(() => document.querySelector('.rank').textContent)
  const p = await shot('profile-' + i, { select: '.progress', padding: 16, hideFixed: true })
  await sleep(30000)                       // Cloudflare: pause between pages
  return { rank, png: p.path, box: p.clip }
})
return 'done'
```

The first `open` without `tab` opens a new tab of its own; all later steps run in it, and it is closed at the end
(`keepTab: true` keeps it; its id is in the response).

API: `open(url, {idle})` · `click("Text" | ".sel" | "@N", {within, role, nth, expect, cdp, confirm})` ·
`expect("text" | {selector, text, contains, timeout})` · `wait(".sel" | ms)` · `idle(ms)` ·
`steps([...], {confirm})` · `evaluate(fn, ...args)`: `fn` runs on the page · `outline({select, exclude})` ·
`page(name, {...})` · `shot(name, {...})` · `duo(select, {name, ...})` · `rects({name: selector})` ·
`spec(selectors)` · `compare(options)` · `extract(select, {name})` · `hotspots()` · `probe({click, shots})` · `freeze(true | false)`: the extension's freeze (bridge; it does not stop a `setInterval` started before it) ·
`viewport({width, height, dpr})`: for the next snapshots · `useTab(id or piece of the address)` · `log(...)` ·
`sleep(ms)` (up to 30 s) · `each(items, fn)`.

- `each` gives one row per item: `ok` and what the function returned, or the error reason; one failure does not stop
  the run;
- the response: `rows`, `result` (what `return` returned), `log`, `failedAll`, `sheet` (an HTML sheet with all PNGs and
  rows, to look at), `error` if the script failed outside `each` (what was captured before that stays);
- `timeout`: seconds for the whole run (600); when it runs out, the remaining rows are "not started";
- work through the first page step by step: you cannot guess selectors and framing without `outline`;
- the script has no `require`, `process`, files or network, only the browser.

### `similar`: the same component in the person's code

The person has an element (on a site, in Figma, in a Mokt dump) and a component like it probably exists in their own
code. `similar` finds it, so you reuse it instead of rebuilding from a screenshot.

- When: the person said the component exists or asked to find it. Otherwise ask first whether it is in their code
  and where — a search for a component they no longer use only costs minutes.
- `dir`: the folder the person named, and only it; if they asked to find it but named none, your project folder (the
  one you were opened in), never a folder of many projects. The folder is only read.
- Element: `select` (`@N` from `outline` or a CSS selector) with `tab`, or `dump` (the text of a Mokt dump from the
  extension or the Figma plugin). `limit`: 5 by default.
- The response: the fingerprint (`element: tabs · 4 items · active #1 · Roboto Medium 14/24 · #3b6cff / #9aa3b5 ·
  gap 16`), the texts and translation keys it found, then component definitions ordered by matches: `path:line · matches: …`, and how to verify.
  No score or confidence label: the order is not a verdict — check the first candidates before reuse.
  Examples and styles support the definition through `used in:` and `+ base:`. On a dev build (React ≤18, Vue, Svelte, Angular) the component's own file comes first with
  `source: dev build (…)`; a dump whose header has `component: Name · path:line` puts that file first the same way
  (`source: dump (…)`). `on page: <selector> · <url>` tells where the element lives: `open` + `outline select` it.
  `tokens: #228be6 = --mantine-color-blue-6` — the project's name for the element's colour (`≈` — nearest, within 12 per
  channel): write the token, not the hex. `variants of #1: variant default|ghost · size sm|lg` — pick one of these before
  adding a new variant.


One object is one action, in order:

| Step | What it does |
|---|---|
| `{"click": ".sel"}` / `{"click": "@4"}` | click by selector / by number from `outline` |
| `{"click": {"text": "Analytics", "within": "main", "role": "tab"}}` | click by text: among matches, `role` first, then tabs and buttons; menu links, header and footer last; a tie is an error with a list; `nth` picks which one; `contains` matches a substring; `timeout` waits for it to appear |
| `{"click": …, "input": "cdp"}` | a real mouse (isTrusted), for lists that do not open on a programmatic click |
| `{"hover": ".sel"}` / `"@4"` / `{"text": "Product", "within": "nav", "role": "button"}` | same targets as click; a real mouse (isTrusted): menus on `mouseenter` (rc-menu, Radix) open |
| `{"freeze": true}` | freeze immediately, in the same command (bridge): with `[{"hover": "@6"}, {"freeze": true}]` a menu that closes itself after a second has no time to close. A separate `freeze` call is too late for it. It lasts after the command until `freeze {"on": false}`. `setTimeout` in your `eval` code still runs; the page's own timers stand still |
| `{"freeze": true}` in own Chrome (`serve`) | animations pause and focus is emulated until the end of that command; the mouse never leaves in own Chrome, so hovers hold anyway. A separate `freeze` call there only returns a hint |
| `{"type": ".sel", "text": "…"}` | type text with real input: a click on the field and an insert, as from a keyboard. A plain field gets its text replaced; an editor (contenteditable: Slate, Lexical, ProseMirror) gets it at the caret. A selector on a wrapper — the field inside is used. The field did not take the text — `⚠` in the response. `"input": "cdp"` — real input for a plain field too |
| `{"key": "Enter"}` / `{"key": "Control+a"}` | a real key press (Enter submits a form, Tab moves focus); combos with `+`. Debugger busy — a synthetic event (careful: Escape closes the whole modal) |
| `{"wait": ".sel"}` / `{"wait": 500}` / `{"wait": {"text": "…"}}` | wait for an element / ms / text. Not needed in `act`: it waits for the effect itself; a fixed `{"wait": ms}` only adds time |
| `{"expect": {"selector": "button.active", "text": "WR"}}` | wrong state → an error instead of a snapshot of the initial state; the last `expect` of a series is checked again at the moment of the snapshot |
| `{"idle": 500}` | network is quiet: 500 ms without new loads, no longer than 15 s |
| `{"scroll": "end"}` / `{"scroll": ".sel"}` | scroll to the end while content keeps loading (`in`: a scroll area of its own) / to an element |
| `{"eval": "js"}` | run code; the value goes to `evals` in the response, in `act` — a line `eval: …` (up to 2000 characters; not through extension 1.0.0); top-level `await` and `return` work, as in `eval` |
| `{"hide": ".cookie"}` | remove a node from the `page` file |
| `{"width": 1920, "height": 1080, "dpr": 2}` | window size until the command ends (in MCP `viewport` is easier) |

## How to spend fewer tokens

- To understand a page, use `outline` with `select` or `exclude: "chrome"`, not the stand HTML.
- To compare styles, use `spec` / `compare` in one call, not an `eval` per property.
- To read a block's HTML and CSS, use `extract` with `view: "lean"`, not `inline: true`: icons, embedded images and
  long URLs come as refs — on marketing pages the answer is about half as long.
- For repeated pages, use `run`: one call instead of dozens.
- For data, use `eval` that returns the finished answer (`.length`, `textContent`), not the whole DOM.
- MCP responses are already compact: no empty fields, 404s as one list (`failedAll`), reconnaissance as lines.
- Look at PNGs selectively: the `sheet` from `run` shows all frames on one page.
- What a click did: `act`, not `shot` + `eval` — one turn instead of three.
- The `shot` picture is already in the response — no `Read` of the file; do not need it — `look: false`.
