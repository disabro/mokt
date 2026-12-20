# Mokt for Figma: dumps, Figma → web, web → Figma

The Mokt plugin in Figma turns selected layers into a text dump that an agent can read and lay out
from. The plugin works one way, Figma → text; moving a page into Figma is mode D.
The dump has no legend inside it: the format is described in `dump-format.md`. Read it before you work with your first dump.

How to combine the plugin with the official Figma MCP server (which tool reads what, how to upload
assets, what CSS has no Figma equivalent) is in `figma-mcp.md`. Capturing live websites (page
snapshots, PNG, states, freezing menus) is a different job: `sites.md`.

## Inputs you will see

| First line | What it is |
|---|---|
| `=== MOKT · "layer name" ===` | The main dump: indented tree + `COMPONENTS` + `IDS`. Components appear as references, with only their differences from the master. |
| `=== MOKT TEXT · "layer name" ===` | Text only: container names and text layers. For reviewing copy. |

A tree pasted without a header (lines like `FRAME "Card" [#1] 320×100` with properties under them)
is a free-form dump; read it as v4.

A dump that starts with `Before new code, ask me if this component is already in my project …` comes from the
plugin's checkbox: ask the person that question; search with `similar` only after a yes, in the folder they name
(recipe 14 in `recipes.md`).

## Plugin UI

One window, no buttons to start a dump: select one layer or several and the dump appears by itself;
press **Copy** and hand the text to the agent; the checkbox **add prompt for searching similar components** puts
a request on top: ask whether this component is already in the project and where, then search there. Above the field: the
format switch **Full | Text only** (`MOKT TEXT`), then checkboxes **hidden layers**, **positions**,
**effects**, **all icon variants**; switching any of them re-dumps. **Assets** downloads a zip with the icons, images and shapes of the last dump. The plugin never touches the clipboard on its own.

Several selected layers make one dump: their roots follow each other at column 0 of the tree and
share `COMPONENTS` and `IDS`, so a component used in two of them is described once.

## Modes

Decide which one the request is before doing anything.

**A. Explain how to get a dump.** The user asks what to export or how to give you the structure.
→ Mokt plugin in Figma: select one layer or several — the dump appears by itself — then **Copy**.
If icons or images matter, also press
**Assets** and unzip the archive. If the plugin is missing: Plugins → Development → Import plugin
from manifest… → `manifest.json` of the Mokt plugin.

**B. Figma → web.** The user asks to build, port or repeat the layout. → Read `dump-format.md`,
section "Translation to CSS", and lay out from it. Inside the person's project ("add this here") ask once whether
such a component already exists and where; after a yes, `similar` with the dump in that folder, and reuse what it
finds instead of writing new markup (recipe 14 in `recipes.md`). They asked to find it — search right away. Rules you must not break:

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
HTML to Figma". The Mokt plugin does not build layers. Two ways:

- *A picture-accurate copy* — open the page or stand in Chrome and capture it with Figma's own
  extension, "Capture design". Fast, but the layers are flat, not components.
- *Editable layers* — the official Figma MCP: you build or update the file yourself from the page and
  its dump (`figma-mcp.md`). Best when the file already has components and the change is targeted.

What goes into Figma, either way:

- Transfer product scenarios a user can actually see, not the capabilities of a demo page: "everything
  on" demo frames and "for comparison" variants do not belong in product blocks. Name blocks by
  their properties (`path/Prop=value, …`, same properties on every block, yes/no as `true`/`false`);
  components by full path; inner layers short.
- An element state (hover, pressed) is a variant in a set (`State=Default / Hover`), not a separate
  card; cards contain instances of the variant.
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
