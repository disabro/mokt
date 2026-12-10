# MOKT v4 — dump format and translation rules

The dump is produced by the Mokt plugin in Figma. This file covers the basics of the format and how to read it when moving a layout to the web. The dump itself carries no legend.

Some tokens in the dump are Russian words that belong to the format (for example `(мастер 24×24)`, `скрыт`). They are part of the syntax: copy them exactly, do not translate them. Each is explained where it first appears, and all are collected in "Russian tokens in the dump" at the end.

## Header

```
=== MOKT v4 · "Step=Pick 2" ===         what was captured: name of the selected layer
resolvedBackground: #10141a          background under the root (first SOLID going up the parents)
parentSize: 8334×5032, position: (100, 2961)
---
```

The hierarchy is drawn by indentation only, with no tree lines and no legend inside the dump.

## Hierarchy by indentation

Each level is 2 spaces. A node header sits in column C. Its properties, its `Δ` lines and its children sit in column C+2: a child is recognised by the header `TYPE "name" [#n] W×H`, a property by `key: value`. The body of a `Δ` (properties and the subtree after `swap:` / `variant:` / `+`) is 2 deeper still, C+4.

```
FRAME "card" [#1] 320×100
  layout: VERTICAL · gap 8
  TEXT "title" [#2] 200×20          child of card
    text: "Title"                   property of title
  FRAME "row" [#3] 320×40           second child of card
    layout: HORIZONTAL
    ICON "ico" [#4] 16×16           child of row
```

`truncated: node budget 4000 exceeded` — the screen was cut off, some branches are missing.

`icons: 3f9a2c1b · 17 vector + 7 image + 4 asset + 2 shape · folder icons-3f9a2c1b/` — the dump contains icons, images and shapes. The plugin hands them over as an archive `icons-3f9a2c1b.zip` via the **Assets** button. `vector` is an SVG in the sprite, `image` is a raster icon component as PNG@2x, `asset` is an image fill in its original format, `shape` is a shape as a separate SVG (see `shape:` below). The hash is stable for the same set. To find the unpacked folder on the user's disk:

```bash
find ~ -type d -name 'icons-3f9a2c1b' 2>/dev/null
```

or `grep -rl 3f9a2c1b ~/Downloads` — the hash is in `MANIFEST.txt` and on the first line of `icons.svg`. If the folder is not there, ask the user to press **Assets** and unpack the archive; do not invent a path.

## Node

```
TYPE "layer name" [#n] W×H
  position: (x, y)                   relative to the parent; only on the root, absolute nodes and children
                                     of a parent without layout — the layout places all others
  layout: VERTICAL · gap 24 · pad [12, 10, 0, 10] · align CENTER/CENTER · wrap 8 content SPACE_BETWEEN · strokeInLayout
  layout: GRID · gap 8/12 · pad [16, 16, 16, 16]     grid: gap of rows/columns
  grid: cols 200 1fr hug · rows hug 40              tracks: px — FIXED, fr — FLEX, hug — by content
  cell: row 1 · col 3 · colspan 2 · align CENTER/AUTO   grid child: cell numbering starts at one, like CSS lines;
                                      span and align only if not 1 and not AUTO
  constraints: STRETCH/MIN            only outside auto-layout flow: children of a frame without layout
                                      and absolute children — Figma ignores them on the rest
  ratio: 1.5                          aspect ratio is locked
  sizing: FILL × HUG                 horizontal × vertical
  absolute: true                     auto-layout child taken out of the flow
  rotation: -15° · matrix(0.97, -0.26, 0.26, 0.97, 12, 40)   only if rotated, see "Rotation"
  blend: MULTIPLY                    blend mode, if not NORMAL
  limits: min 120×— · max 320×—     min/max width×height, "—" means not set
  constraints: CENTER/MAX            only on children of a parent without layout, and not MIN/MIN
  reverseZ: true                     auto-layout children are drawn in reverse order
  shape: polygon · 6 sides · plate.svg          geometry + a file in the icons folder, see "Shapes"
  bound: characters=Label, visible=showPing     a node property is bound to a component property
  radius: 10 | [8, 1, 1, 6]          one radius or [tl, tr, br, bl]
  clip: true
  fill: #161a27 → bg/container       → variable name; ←raw — a colour with no token
  fill: GRADIENT_LINEAR 327° · #b19885 @ 12% (0%) > #bf9d8e (92%) → brand/gold · opacity 40%
  fill: IMAGE (scaleMode: CROP) · crop [0.5, 0, 0.25 / 0, 0.5, 0.1] · rotation 90° · filters exposure 0.2 · asset avatar--a1b2c3
  mask: LUMINANCE                    the layer masks its siblings below it (ALPHA is not printed)
  smoothing: 0.6                     corner smoothing (iOS squircle), no CSS equivalent
  fillStyle: fill style name
  stroke: #2a3347 → button/ghost-border w=1 INSIDE
  stroke: #91affd ←raw w=[0, 0, 2, 0] INSIDE dash 4 2     width per side [top, right, bottom, left]
  effect: DROP_SHADOW r=8 offset=(0,2) color=#000000@40%
  effect: BACKGROUND_BLUR r=8 figma · css blur(4px)   Figma radius ≠ CSS, halved as in Dev Mode
  opacity: 40%
```

`warning: сет вариантов с ошибкой в Figma — вариант не прочитан` ("variant set has an error in Figma — variant not read") — the node's COMPONENT_SET is broken and Figma did not return the variant values. The values were restored from the variant name (`State=Default`): the reference and the symbol stay complete, but the set should be fixed in the layout.

Defaults are not printed: `pad [0,0,0,0]`, `gap 0`, `align MIN/MIN`, `textAlign LEFT`, `autoResize WIDTH_AND_HEIGHT`. No line means the default.

`pad` uses CSS order: top, right, bottom, left. `align` is main/cross: main runs along the layout direction, cross runs across it.

Text:

```
TEXT "nickname" [#n] 62×16
  text: "kenji1337"
  font: Roboto SemiBold 14px/16px    family style size/line-height
  font: … 13px/16px (resolved from auto)   line height is AUTO, recomputed as 1.2×
  textStyle: Body/14 semibold        Figma text style, if bound
  color: #d3ddeb → text/primary
  textAlign: CENTER                  only if not LEFT
  autoResize: HEIGHT, fixedWidth: 120   only if not WIDTH_AND_HEIGHT
  letterSpacing / textCase / truncation / maxLines — if set
```

## Shapes

A rectangle and a circle map to CSS from `W×H`, `radius`, `fill` and `stroke` — they need nothing more. Everything else cannot be rebuilt from numbers: a 132×132 POLYGON without a side count looks the same whether it is a triangle, a pentagon or an octagon. Such nodes get a `shape:` line — numbers for checks plus an SVG file for transfer; you need both halves, the file does not replace the numbers.

```
shape: polygon · 6 sides · plate.svg
shape: star · 5 points · inner 0.38 · star-1.svg      inner — share of the inner radius
shape: ring · inner 0.6 · ring.svg                     ELLIPSE with innerRadius
shape: arc 0°→270° · inner 0.6 · arc.svg              open arc
shape: sector 0°→90° · sector.svg                      a slice of a circle with no hole
shape: line · 132 · cap ARROW_LINES · line.svg
shape: vector · 2 paths · vector.svg      long geometry — in a file
path: M 0 0 L 6 8 L 12 0 Z                short — right in the dump, no file needed
path: EVENODD M 0 0 L 40 0 L 40 40 Z      fill rule, if not NONZERO
shape: boolean UNION · union.svg
```

The file lies in `icons-<hash>/` next to the icons and already accounts for stretching along the axes — Figma stretches a regular polygon over the whole frame, so 132×80 gives a different shape than 132×132. The `path:` line is vector geometry as text. Figma accepts only absolute commands `M`, `L`, `Q`, `C`, `Z`, separated by spaces: arcs (`A`), relative commands (`m`, `l`, `c`) and shorthands (`S`, `T`, `H`, `V`) will not pass — convert them to cubic curves beforehand. If you write a dump yourself, define short icons through `path:` — then the asset archive is not needed for them at all.

`rotation:` is printed on every rotated node. Shapes inside an `ICON` are not exported separately — they are part of the icon.

Arc angles are in degrees, 0° is to the right (3 o'clock), the positive direction is **visually clockwise** (the y axis in Figma points down). `arc -90°→180°` runs from 12 o'clock clockwise to 9.

The SVG file does not contain what SVG cannot do: `BACKGROUND_BLUR`, blend modes, noise. Take those from the `effect:` and `blend:` lines of the same node; the file carries only the form.

## Rotation

In Figma `rotation` is in degrees, positive counter-clockwise. The `x`/`y` of a rotated node is not the top-left corner that you could rotate with `rotate()`. So a matrix in CSS order is printed next to it: `transform: matrix(a, b, c, d, tx, ty)` with `transform-origin: 0 0` — it reproduces both the rotation and the position relative to the parent with no recalculation. The angle is for reading, the matrix is for code.

## Gradients

```
fill: GRADIENT_LINEAR 327° · #b19885 @ 12% (0%) > #bf9d8e (92%) → brand/gold
fill: GRADIENT_RADIAL gt [1, 0, 0 / 0, 1.5, -0.25] · #ffffff (0%) > #000000 @ 0% (100%) · opacity 40% · blend MULTIPLY
```

A stop has three different numbers; do not mix them up:

| Notation | Meaning |
|---|---|
| `#b19885` | stop colour |
| `@ 12%` | stop **opacity** (`color.a`); omitted means 100% |
| `(0%)` | stop **position** on the gradient line, 0–100%; Figma accepts nothing outside this |
| `→ brand/gold` | the stop is bound to a file variable |
| `· opacity 40%` | opacity of the whole fill, multiplied with the stop opacities |

`327°` is an angle in CSS convention: measured from "up" clockwise, `180°` is top to bottom, `90°` is left to right. Figma has no angle, only a 2×3 matrix (`position = a·nx + c·ny + tx` in the node's normalised space), and the angle depends on proportions: 45° on 400×100 and on 100×100 are different matrices. The plugin computes the matrix from the angle and the node's `W×H`:

```
L = |W·sin θ| + |H·cos θ|,  a = W·sin θ / L,  c = −H·cos θ / L,  tx = 0.5 − (a + c)/2
```

`gt [a, c, tx / b, d, ty]` is printed instead of the angle when the matrix does not reduce to a pure angle (skew) or the gradient is not linear — for radial, angular and diamond gradients it sets the centre, radii and rotation. Do not touch it: copy it as is.

In CSS: `linear-gradient(327deg, rgba(…) 0%, rgba(…) 92%)` — angle and positions carry over one to one, stop opacity goes into the `rgba` alpha. Figma and CSS interpolate the same way (sRGB), so do not add `in oklch` or similar — the picture will drift.

## Components

`⟡` before a name marks a component: an instance in the tree or a master in COMPONENTS.

**Reference** — a component met two or more times:

```
⟡ @Playercard{State=Default} "Player card" [#n] 272×56
  position: (10, 10)
  sizing: FILL × HUG
  props: content=Card/Content/Player, State=Default
  Δ text / nickname [#m]            path by names from the instance root
    text: "yen"                     a property that differs from the master; the instance's value
  Δ (self)                          differences of the instance itself
    layout: align MIN/CENTER        for layout only the changed parts, the rest as in the master
  Δ content swap: Map → Player      another component was put in — its subtree follows
  Δ level-badge variant: Property 1=4   another variant of the same set — its subtree follows
  + path (нет в мастере)            node added in the instance — its subtree follows
  − path [#k] скрыт                 master node switched off in the instance
```

Russian words here: `(нет в мастере)` = "(not in the master)": the node does not exist in the master component, it was added in this instance. `скрыт` = "hidden": the master has this node but it is turned off in this instance.

Everything not listed in `Δ` is as in the master. Look for the master definition in `=== COMPONENTS ===` by `@Name`. `Δ` does not compare the size of HUG nodes or the positions of auto-layout children — they derive from content and layout.

**A single instance** is expanded in place with a line `component: Set / Variant [#n]`.

**COMPONENT_SET** prints `variants: N` and `axis: …` once; each variant inside carries `variant: Step=Pick 1`. The order of variants in `axis:` is the layer order in Figma, not a scenario: take the sequence of steps from the brief or ask, do not derive it from the dump.

**ICON** is a leaf for layout and is not expanded. It is either a component instance ≤ 64×64 without text, or a frame/vector ≤ 64×64 with vectors inside and no components (an icon not extracted into a component).

```
ICON "level-badge" [#n] 18×18 (мастер 24×24)
  icon: servers/level-badge · Property 1=4 · vector · fills #121212 ←raw, #ffc800 ←raw · symbol servers-level-badge--4
  icon: Component 8 · Property 1=map-a · image · symbol component-8--map-a
ICON "Format Icon" [#n] 24×24
  icon: Format Icon · vector · fills #5e6a82 → icon/normal · symbol format-icon
```

`vector` is an SVG asset; the colours listed are its colours **in this instance** (recolouring through overrides is accounted for; the sprite is drawn from the master, so colour it via `color`). `image` is a raster picture. `(мастер W×H)` = "(master W×H)": the instance is scaled relative to its master, and the `W×H` in the header is the size on screen. `symbol` is the id in the `icons.svg` sprite, which the plugin hands over with the **Assets** button (one file, a `<symbol id="…" viewBox="…">` for each unique icon; single-colour ones use `currentColor`). The plugin also hands over `icons-<hash>.zip`: the sprite, separate `name.svg` files, `name@2x.png` for raster icons, `name.png|jpg` for `asset` pictures, and `MANIFEST.txt`. For icons from a set the archive also includes variants that were not on screen (marked `вариант вне экрана` in the manifest, "variant off screen"), so the prototype has all states. If the user sent a dump without a sprite and the icons are needed, ask them to press **Assets**.

## IDS

`[#n]` in the tree is an alias. The real Figma ids are in `=== IDS ===` as lines `#n 65092:48103`. Components have `key abc123…` next to them — the publish key: an id lives only in its own file, a key works in any file, and the plugin uses it to pull the component from the library when building. The same goes for styles: `fillStyle: Card/Surface · key def456…`. A library component with no id in this file is `#n lib key 5c1ad504…`: the plugin imports the key (first as a component, then as a set). For a set, the variant comes from the node's `variant:` line, and without it the default variant is used. In HTML this is `data-figma-key="…"` and `data-figma-variant="Align=Left"`. You do not need the table for layout; read it only for the return trip into Figma.

## Translation to CSS

| In the dump | On the web |
|---|---|
| `layout: VERTICAL` / `HORIZONTAL` | `display:flex; flex-direction: column` / `row` |
| `gap 24` | `gap: 24px` |
| `pad [12, 10, 0, 10]` | `padding: 12px 10px 0 10px` |
| `align SPACE_BETWEEN/CENTER` | `justify-content: space-between; align-items: center` |
| `align MIN` / `CENTER` / `MAX` | `flex-start` / `center` / `flex-end` |
| `wrap 8` | `flex-wrap: wrap`; the number is `row-gap` between rows (no number — the same `gap`) |
| `wrap … content SPACE_BETWEEN` | `align-content: space-between` |
| `strokeInLayout` | the stroke counts toward size: `box-sizing: border-box` with a real `border`; without it — `outline`, content does not shift |
| `ratio: 1.5` | `aspect-ratio: 1.5` |
| `sizing: FILL × HUG` | horizontally `flex: 1 1 0` (or `width: 100%` outside flex), vertically `height: auto` |
| `sizing: FIXED` | explicit `width`/`height` from `W×H` |
| `sizing: HUG` | size by content, set nothing |
| `absolute: true` | `position: absolute` relative to a parent with `position: relative` |
| `layout: GRID · gap 8/12` | `display: grid; gap: 8px 12px` (rows, columns) |
| `grid: cols 200 1fr hug · rows hug 40` | `grid-template-columns: 200px 1fr auto; grid-template-rows: auto 40px` |
| `cell: row 2 · col 1 · colspan 2` | `grid-row: 2; grid-column: 1 / span 2` |
| `cell: … align CENTER/MAX` | `justify-self: center; align-self: end`; `AUTO` on a child with `FILL` — `stretch` |
| no `layout:` | parent without auto-layout: children are positioned absolutely by `position:` |
| `radius: 10` | `border-radius: 10px` |
| `clip: true` | `overflow: hidden` |
| `fill: #… → token/name` | `background: var(--token-name)` |
| `fill: #… ←raw` | the colour is not in the tokens — ask or create a token, do not silently hardcode it |
| `fill: GRADIENT_LINEAR 327° · #a @ 12% (0%) > #b (92%)` | `background: linear-gradient(327deg, rgba(…,.12) 0%, rgba(…,1) 92%)` — angle and positions as is |
| `fill: GRADIENT_RADIAL gt […]` | `radial-gradient(…)`; the matrix sets centre and radii — transfer by eye, checking against a screenshot |
| `fill: IMAGE … · asset x` | `background-image: url(x.png)` / `<img src="x.jpg">` from the icons folder, `scaleMode FILL` → `object-fit: cover`; if the file is missing — a placeholder and a note in the report |
| `· crop [a, c, tx / b, d, ty]` | the frame inside the picture — the same matrix as for gradients: `object-position` + `object-fit: none` with an offset, or crop the file beforehand |
| `· filters exposure 0.2, contrast -0.1` | `filter: brightness()/contrast()/saturate()` — Figma values range −1…+1, convert them |
| `stroke: … w=[0, 0, 2, 0]` | `border-bottom: 2px` — width per side top/right/bottom/left, zero = no such side |
| `mask: LUMINANCE` | `mask-image` by luminance; `ALPHA` — by alpha, `VECTOR` — by outline |
| `smoothing: 0.6` | no equivalent — use a plain `border-radius` and note the difference in the report |
| `effect: NOISE …` / `TEXTURE` / `GLASS` / `SHADER` | no CSS: transfer grain and glass as an image or gradient, a shader only as a screenshot |
| `stroke: … w=1 INSIDE` | `box-shadow: inset 0 0 0 1px …` (INSIDE does not change size); `CENTER`/`OUTSIDE` — `border`/`outline` |
| `opacity: 40%` | `opacity: .4` on the whole node |
| `rotation: -15° · matrix(…)` | `transform: matrix(…); transform-origin: 0 0` — use the matrix, not the angle; the angle in Figma is counter-clockwise, in CSS clockwise |
| `blend: MULTIPLY` | `mix-blend-mode: multiply` |
| `limits: min 120×— · max 320×—` | `min-width: 120px; max-width: 320px` |
| `constraints: CENTER/MAX` | for children outside flex: `left: 50%` + `transform: translateX(-50%)`; `bottom: …` instead of `top` |
| `constraints: STRETCH/…` | Left + Right in Figma: `left: 16px; right: 16px` — offsets fixed, width stretches |
| `constraints: SCALE/…` | everything in percent: `left: 5%; width: 20%` — offsets and size scale together |
| `reverseZ: true` | `flex-direction: …-reverse` does not fit — DOM order stays the same, only z changes: `z-index` in descending order |
| `bound: characters=Label` | the value is a component property, not a one-off edit: expose it as a prop/parameter |
| `shape: … · file.svg` | `<img>`/`<svg>` from the file in the icons folder; check colours and stroke against the numbers on the same line |
| `effect: BACKGROUND_BLUR r=8 figma · css blur(4px)` | `backdrop-filter: blur(4px)` — take the value from `css blur(…)`, not from `r=` |
| `font: Roboto SemiBold 14px/16px` | `font: 600 14px/16px Roboto` |
| `textStyle: Body/14` | a text style class/mixin, if the system has one |
| `ICON … vector · symbol x` | `<svg class="icon"><use href="#x"/></svg>` from the `icons.svg` sprite; a single-colour icon is coloured via `color`, a multi-colour one is left as is |
| `ICON … image · symbol x` | `<img src="x@2x.png">` from `icons.zip`, size from `W×H` |
| `@Name` | one component/element, rendered with the data from `Δ` |
| `− … скрыт` | the element exists in the component but is not rendered here (a condition) |

`position: (x, y)` is printed only where layout depends on it: on the root, on `absolute: true` nodes and on children of a parent without `layout:`. Auto-layout children have no such line — flex places them.

## Property names

The names in the dump are a compressed projection of the Plugin API, not a vocabulary of their own. The mapping, if you need to check against the Figma documentation:

| In the dump | In the Figma API |
|---|---|
| `layout: VERTICAL` | `layoutMode` |
| `gap 24` | `itemSpacing` |
| `pad [t, r, b, l]` | `paddingTop` / `paddingRight` / `paddingBottom` / `paddingLeft` |
| `align A/B` | `primaryAxisAlignItems` / `counterAxisAlignItems` |
| `wrap N content …` | `layoutWrap`, `counterAxisSpacing`, `counterAxisAlignContent` |
| `sizing: FILL × HUG` | `layoutSizingHorizontal` / `layoutSizingVertical` |
| `absolute: true` | `layoutPositioning: 'ABSOLUTE'` |
| `strokeInLayout` | `strokesIncludedInLayout` |
| `ratio` | `targetAspectRatio` |
| `smoothing` | `cornerSmoothing` |
| `path:` | `vectorPaths[].data` |
| `gt [...]` | `gradientTransform` |
| `crop [...]` | `imageTransform` |

## How to write a dump for building (text → Figma)

The plugin builds the same format it prints. A minimal working dump:

```
=== MOKT v4 · "Leaderboard empty" ===
resolvedBackground: #10141a
---
FRAME "Leaderboard empty" [#1] 472×360
  layout: VERTICAL · gap 24 · pad [24, 24, 24, 24] · align CENTER/CENTER
  sizing: FIXED × FIXED
  radius: 8
  fill: #161a27 → bg/container
  RECTANGLE "cover" [#2] 424×264
    fill: IMAGE (scaleMode: FILL) · asset cover
    sizing: FIXED × FIXED
  ⟡ INSTANCE "plate" [#3] 132×132
    component: plate [#3]
  TEXT "title" [#4] 240×20
    sizing: HUG × HUG
    text: "Nobody yet"
    font: Roboto SemiBold 17px/20px
    color: #75839d ←raw

=== IDS ===
#1 html:section.empty
#2 html:img.cover
#3 65374:22722
#4 html:h2
```

What matters here:

- `[#n]` is required on every node, and `IDS` must have a line for every `#n`. For new nodes any unique id works (`html:…`); for nodes that already exist in the file, use the real Figma id: the plugin finds the node and places an instance of its master instead of a copy. `ICON … [#n]` works the same way.
- The pseudo-elements `::before` / `::after` in a dump taken from a page (by the Mokt browser extension; see `sites.md`; also the **HTML → Figma** mode of the plugin) are ordinary nodes named `class::before`, with `html:class::before` in IDS: the first child (`::before`) or the last child (`::after`) of their element. An online dot, a row highlight, a fade at the edge of a list are all these. Counters (`counter()`) are not carried over as text — a note is written instead.
- A dump taken from a page may end with a `=== WARNINGS ===` section (after IDS, lines `- …`) — what the capture did not carry over or carried over approximately: a mask that could not be read, an image that was not downloaded, styles inlined by the plugin. The builder skips it; an agent should read it first.
- `gap` can be negative (`layout: HORIZONTAL · gap -8`) — an overlapping stack; in Figma that is a negative itemSpacing.
- Properties are written strictly as in the legend above: `layout: VERTICAL · gap 24 · pad [t, r, b, l]`, `sizing: FILL × HUG`, `fill: #hex @ NN% → token | ←raw`, `stroke: … w=1 INSIDE`, `font: Family Style 14px/16px`. Defaults may be omitted.
- Auto-layout children have no `position:`; `position:` only on children of a parent without `layout:` and on `absolute: true`.
- `range: [12, 27) · color #cfd9ef ←raw · font Roboto Bold 13px · underline` — a part of the text that looks different: a half-open interval over the characters of `text`, only the differences from the base (the node's `color:`/`font:`). There may be several lines. In HTML this is a `<span>` with another colour/weight/size inside the text.
- `svgKey: 3fa…` — a fingerprint of the SVG geometry. The archive component and the card's icon share the same one — the icon is built as an instance of the component. `tint: #b5c3db` — the colour the instance is recoloured with (an icon on a CSS mask).
- Variant sets from HTML: a container `data-figma-set="profile/badges/levels"` becomes a `COMPONENT_SET` with that name, and its children `data-figma-component="Level=19"` become variants. Naming scheme: a path for the component or set, properties for variants, short meaningful names for inner layers.
- A set from a build looks hand-made: a `#9747FF` frame, 1 px `INSIDE`, dashed 10/5, sized by its variants (height HUG; width HUG if the row does not wrap). Do not write your own frame unless you need a different one.
- `instanceOf: profile/mini-profile/action` + `variant: State=Default` — a card element is built as an instance of a variant from a set in the same build; the label and icon go in as overrides. In HTML: `data-figma-instance-of` and `data-figma-variant`.
- `layout: GRID · gap 8/12` + `grid: cols 200 1fr hug · rows …` + `cell:` on the children — a Figma grid (see the node legend). Figma cannot put two areas in one cell — make the second child absolute.
- A root `Заметка · <группа>` is an explanation in plain language; the plugin puts it first in the row of blocks of that group (on the left). The row is the name path without its last part: `profile/mini-profile/…`. A root `Подпись · <имя блока>` goes under that block. (`Заметка` = "note", `Подпись` = "caption"; `<группа>` = group, `<имя блока>` = block name.)
- `<meta name="figma-width" content="390">` in a page is the width of the window in which the plugin renders it (media queries, `vw`); without the tag, the "width" field is used.
- `<meta name="figma-base" content="https://…/prototype/figma.html">` — the address of the page on the server: a dropped file gets tied to the link and takes its images from there, even if the browser renamed it. An animated GIF arrives as its fullest frame.
- `asComponent: true` — after the build the node becomes a component named after the node (icons and badges from the archive: afterwards instance swap works on them). In HTML it is the attribute `data-figma-component="Name"`.
- Assets: `asset name` and `shape: … · name.svg` — files with these names go into `figma-assets/`. Figma takes PNG/JPEG/GIF up to 4096 px; the plugin converts WebP/AVIF to PNG and scales larger images down itself, and says so in the report.
- What cannot be built from text — `vector` without a file, a component that is not in the file — the plugin replaces with a placeholder and lists in the report; do not hide this, let the user see it.
- If you write loosely (`padding 24`, `gap` on a separate line, `at (9, 1)`, properties separated by commas, nodes without `[#n]`), the plugin normalises the text itself and shows a list of assumptions. This is a safety net: every assumption is a place where it guessed for you. Write by the format.

## Russian tokens in the dump

These Russian strings are part of the format. Keep them exactly as printed.

| Token | Meaning |
|---|---|
| `(мастер W×H)` | "(master W×H)": on an `ICON`, the instance is scaled relative to its master; the header `W×H` is the on-screen size |
| `(нет в мастере)` | "(not in the master)": after `+ path` in a `Δ` block, the node was added in the instance and does not exist in the master |
| `скрыт` | "hidden": after `− path [#k]`, the master node is switched off in this instance |
| `вариант вне экрана` | "variant off screen": in `MANIFEST.txt`, marks an icon variant that was not visible in the capture but is included in the archive |
| `warning: сет вариантов с ошибкой в Figma — вариант не прочитан` | "variant set has an error in Figma — variant not read": the COMPONENT_SET is broken; values were restored from the variant name |
| `Заметка · <группа>` | "Note · <group>": root node with a human-language note, placed first in the group's row |
| `Подпись · <имя блока>` | "Caption · <block name>": root node placed under the named block |
