# Mokt for Figma: dumps, Figma → web, web → Figma

The Mokt plugin in Figma turns a selected layer into a text dump that an agent can read and lay out
from, and builds text or HTML back into Figma layers. The dump has no legend inside it: the format is
described in `dump-format.md`. Read it before you work with your first dump.

How to combine the plugin with the official Figma MCP server (which tool reads what, how to upload
assets, what CSS has no Figma equivalent) is in `figma-mcp.md`. Capturing live websites (page
snapshots, PNG, states, freezing menus) is a different job: `sites.md`.

## Inputs you will see

| First line | What it is |
|---|---|
| `=== MOKT v4 · "layer name" ===` | The main dump: indented tree + `COMPONENTS` + `IDS`. Components appear as references, with only their differences from the master. |
| `=== MOKT TEXT · "layer name" ===` | Text only: container names and text layers. For reviewing copy. |

A tree pasted without a header (lines like `FRAME "Card" [#1] 320×100` with properties under them)
is a free-form dump. The plugin normalises it before building; treat it as v4.

## Plugin UI

The main tab is **Dump**: select one layer or several, press **Dump** (or keep **auto** on), then
**Copy** and hand the text to the agent. **Text only** gives the `MOKT TEXT` format. **Include**
toggles: hidden layers, positions, effects, all icon variants. **Assets** downloads a zip with the
icons, images and shapes of the last dump. The plugin never touches the clipboard on its own.

Several selected layers make one dump: their roots follow each other at column 0 of the tree and
share `COMPONENTS` and `IDS`, so a component used in two of them is described once.

The second tab is **Build**: layers from HTML or a dump (**→ dump** turns HTML into a dump,
**Build** builds it; **From a project link** / **Build from link** takes the page from a URL).

## Modes

Decide which one the request is before doing anything.

**A. Explain how to get a dump.** The user asks what to export or how to give you the structure.
→ Mokt plugin in Figma, **Dump** tab: select one layer or several, press **Dump**, then **Copy**.
With the **auto** toggle on, the dump is taken on every selection. If icons or images matter, also press
**Assets** and unzip the archive. If the plugin is missing: Plugins → Development → Import plugin
from manifest… → `manifest.json` of the Mokt plugin.

**B. Figma → web.** The user asks to build, port or repeat the layout. → Read `dump-format.md`,
section "Translation to CSS", and lay out from it. Rules you must not break:

- `@Reference` is one component. Do not copy its markup into every place; take the data from `Δ`.
- Everything not listed in `Δ` is as in the master from `COMPONENTS`. Do not invent differences.
- Do not silently hardcode `←raw` colours: list them separately as "colours without tokens".
- Do not carry positions of auto-layout children into CSS: flex gives them. Position absolutely only
  `absolute: true` nodes and children of parents without `layout:`.
- `ICON` is an asset, do not redraw it from vectors: `<use href="#symbol">` from the `icons.svg`
  sprite in the **Assets** archive. Find the unpacked folder by the hash in the `icons:` header line:
  `find ~ -type d -name 'icons-<hash>'`. No folder — ask the user to press **Assets**; never guess a path.
- `fill: IMAGE … · asset x` — the image (avatar, background) is in the same folder as `x.png|jpg`.
  No file — a placeholder and a line in your report; do not draw something "similar".
- `− … скрыт` (hidden) — a conditional element of the component: keep it in the markup, do not show it.
- The order of variants in `axis:` of a COMPONENT_SET is the layer order, not a scenario. Take the
  sequence of screens from the brief; no brief — ask.

**C. Review a design.** The user asks to check the layout, find problems, "what is wrong here".
A dump pasted with no request is also mode C. → Algorithm below.

**D. Web → Figma.** The user asks to "put this back into Figma", "build it in the file", "move this
HTML to Figma". Two ways:

- *Figma MCP.* You build or update the file yourself with the official Figma MCP, from the dump and
  the page (`figma-mcp.md`). Best when the file already has components and the change is targeted.
- *Build tab.* You write a v4 dump, or give HTML; the plugin builds layers itself. **Build** tab,
  source **dump** or **HTML**, **Build**. Rules below and in `dump-format.md`, "How to write a dump
  for building".

Build tab in short:

- Same format the plugin prints: header, tree indented by 2 spaces, `[#n]` on every node, `IDS`.
- What already exists in the file goes in as a reference, not a copy: `⟡ INSTANCE "name" [#n]` with
  `component: name [#n]`, and in `IDS` the real Figma id of the master or its instance
  (`#n 65374:22722`). In HTML that is `data-figma-node="65374:22722"` on the element.
- Token colours as `→ variable/name`; without a token, `←raw` — the plugin binds it to a file
  variable if the value matches.
- Images and vectors as files in a `figma-assets/` folder next to the HTML; file name = asset name
  in the line (`asset img-1` → `img-1.png`, `shape: … · logo.svg` → `logo.svg`). The user drops the
  folder or a zip into the plugin window, or files and a zip onto the canvas while the plugin window
  is open in this mode (the plugin intercepts the drop). A folder dropped on the canvas does not
  work: Figma does not show its contents to plugins. WebP/AVIF and images over 4096 px are converted
  to PNG; `<use>`, classes and `currentColor` in SVG are expanded. A second build in the same file
  reuses the files of the first. What is missing becomes a placeholder and a report line.
- **From a project link**: the user uploads the prepared page to their server and pastes the URL into
  **From a project link**, then **Build from link**. If the server sends HTML without CORS, the plugin says the server did not
  return the page: keep the link and drop the `figma.html` file into the window — images are still
  fetched by URL.

Markup attributes (HTML source):

| Attribute | Meaning |
|---|---|
| `data-figma-root="Name"` | A block to transfer. The name is the block's key: a new upload updates the same frame, so do not rename without need. Several states — several blocks. |
| `data-figma-skip` | Service UI that is not transferred (state switches, debug panels). |
| `data-figma-image="path.png"` | Transfer this element as a picture (baked strokes, complex backgrounds). |
| `data-figma-name="name"` | Layer name. |
| `data-figma-node="id"` | Existing Figma node: becomes an instance of its master. |
| `data-figma-key="key"` | Library component by key (get the key with `search_design_system` of the official Figma MCP). Never make your own copy of a library component. |
| `data-figma-set="path"` / `data-figma-component="Prop=Value"` | A component set and its variants. |
| `data-figma-instance-of="path"` + `data-figma-variant="Prop=Value"` | An instance of a set's variant. |

What goes into Figma:

- Page scripts do not run during the build: the state you transfer must be in the markup, not
  switched on by JS. Fonts must be in Figma's catalogue (Google Fonts usually are); the plugin
  matches the style name itself ("SemiBold" also finds "Semi Bold").
- Transfer product scenarios a user can actually see, not the capabilities of a demo page: "everything
  on" demo frames and "for comparison" variants do not belong in product blocks. Name blocks by
  their properties (`path/Prop=value, …`, same properties on every block, yes/no as `true`/`false`);
  components by full path; inner layers short.
- An element state (hover, pressed) is a variant in a set (`State=Default / Hover`), not a separate
  card; cards contain instances of the variant. The plugin adds the "while hovering" prototype
  reaction itself.
- The asset archive is matched to cards by SVG drawing (`svgKey` together with `viewBox`): the copy
  in the archive must match what the card draws, up to the root `<svg>`. Two identical files under
  different names — the icon binds to either; fix the page.
- Do not rebuild what the user already has in front of them: this mode is for blocks born or changed
  in code that must return to the design file.

**E. Edit a Figma file from chat.** The user gives a node link and asks to change something. → That
is the official Figma MCP, not the plugin: `get_metadata` to explore, `use_figma` to edit,
`upload_assets` for images. Order, limits and gotchas — `figma-mcp.md`. Mandatory: back up with a
clone before the first edit, all changes in one run (one undo step), check with a screenshot.

**F. Site → Figma, or site vs. design.** "Capture this modal from the site", "compare the site with
the design". → Capturing the site is `sites.md`. Here only the Figma side: transfer (mode D), and
comparing a Figma node with a dump — `figma-mcp.md`, "Comparison without the plugin".

## Mode C: review algorithm

### 1. Inventory

Write down for yourself: the hierarchy, every spacing / gap / padding / radius, every font, every
colour (separately `→ token` and `←raw`), every text, component sizes. Expand references: properties
come from `COMPONENTS`, differences from `Δ`.

### 2. Check completeness

`resolvedBackground: #FFFFFF (page default)` means the root sits on an empty page: contrast and
elevation cannot be judged. Ask for the background in one line and review the rest. A `truncated:`
line in the header — say so in the report.

### 3. Checks, in this order

Each one may rely on the previous:

| # | Check | When |
|---|---|---|
| 1 | Spacing hierarchy: inner spacing ≤ outer at every level; nested radius = outer radius − padding | always |
| 2 | Type scale: named styles, a consistent size scale, line height present | text nodes |
| 3 | Elevation: surfaces stand out from the background by level, shadows consistent | surfaces with fills over a background |
| 4 | Contrast: text and icons readable on their surface (APCA Lc or WCAG ratio — compute, do not eyeball) | text or icons on surfaces |
| 5 | Copy: buttons, headings, empty states — clear and consistent | user-facing text (`MOKT TEXT` helps) |
| 6 | Colour system: duplicates, raw colours that should be tokens | only if colours look scattered; `←raw` is a ready finding |
| 7 | Motion | only if the dump has transitions |
| 8 | Scroll containers | only if there are scroll areas |

Do not run 6–8 "just in case". If the user has their own design-system skills, use them for these
checks instead of your judgement.

### 4. Report

Findings grouped by priority (not by check), each with a number and a concrete fix. Refer to nodes by
name and `[#n]` — the user finds the layer in Figma through `IDS`.

## Do not

- **Stay silent about gaps in the dump.** What was missing is part of the result.
- **Invent values.** No line height — say so, do not substitute a typical one.
- **Treat the layout as the reference.** The dump is what is drawn, not what is right.
- **Run all eight checks in a row.**
- **Expand `@References` by hand in the report** — say "in the Player card component", not seven
  identical cards.
