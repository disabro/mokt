# Two channels into Figma: the Mokt plugin and the official Figma MCP

There are two independent ways to reach a Figma file. They do not compete: each has its
own job. This file says which one to use, and in what order, so you don't burn tokens or
damage someone else's file. Everything here was verified on a live edit of a real block.

For the dump format see `dump-format.md`; for the plugin modes see `figma.md`; for
capturing websites (the Mokt browser extension) see `sites.md`.

## What each can do

| | **Mokt** plugin (runs inside Figma) | Official **Figma MCP** |
|---|---|---|
| Started | by hand in Figma, plugin window | from chat, by a link to the file |
| Reads | v4 dump: components as references, `Δ`, tokens, `ICON`/`shape`/`path` | `get_metadata` (structure), `get_design_context` (code + screenshot) |
| Writes | builds a dump into nodes, assets from an archive and from the canvas | `use_figma` — arbitrary JS through the Plugin API |
| Assets | zip with icons, images, `MANIFEST.txt` with hashes | `upload_assets` — a file goes straight into a node's fill |
| Sees local files | yes (folder, archive) | no |
| Volume per run | the whole tree in one run, one undo step | ~10 operations per call, incremental |

In short: **the plugin is for volume and assets, the MCP is for pinpoint edits from a link
in chat.**

## Workflow that has paid off

1. **Recon: `get_metadata`, not `get_design_context`.** The first returns only ids, types,
   names and sizes; the second returns code with a screenshot and costs an order of
   magnitude more tokens. For "what is inside at all" the first is enough. Its response
   contains a "Currently selected nodes" block — what the user has selected in the desktop
   app.
2. **Exact values: a read-only script through `use_figma`.** Don't pull the whole
   `get_design_context`. A short script that walks the subtree and returns compact JSON
   (fills, strokes, paddings, fonts) gives exactly what you need and fits in a couple of
   screens.
3. **Back up before any edit of someone else's file.** `node.clone()`, put it next to the
   original, name it with a date, set `locked = true`. One operation removes all the risk.
4. **Edits in a single run.** One `use_figma` run is already atomic for undo: the user
   presses Cmd-Z once and everything rolls back. Splitting into five calls gives them five
   undo steps.
5. **Check: `get_screenshot`, then compare with the live reference.** The screenshot comes
   as a link: download it with `curl`, don't ask for base64 (it bloats the context). Render
   the HTML next to it in a browser, set the same viewport size and shoot the same block —
   that is the only way to see whether it matches.

## Assets: don't ask the user to drag and drop

`upload_assets` with `nodeIds` returns a one-time `submitUrl`; the file is POSTed to it:

```bash
curl -s -X POST -F "file=@stripes.png;type=image/png" "<submitUrl>?scaleMode=FILL"
# → {"success":true,"imageHash":"…","placedOnNodeId":"65420:6"}
```

The image immediately becomes the fill of the given node. SVG (`image/svg+xml`) is imported
as a tree of vectors; `nodeIds` and `scaleMode` do not apply to it.

Order: first `use_figma` creates an empty node of the right size in the right place in the
tree, then `upload_assets` puts the image into it. The other way round you get a node on
the canvas that you then have to move.

## What to carry over as an image, not as vectors

Figma has no repeating gradients (`repeating-linear-gradient`), no `mask-composite: add`,
no `backdrop-filter` inside SVG. A layer built on these is more honestly baked into a PNG
at 2× with a transparent background (headless Chrome,
`--default-background-color=00000000`) and saved by a script next to its source, so it can
be re-baked when the CSS changes. Move the layer's transparency out of the image into the
node's `opacity` — that way the value is visible and editable in place.

## `use_figma` gotchas (they cost time)

- `figma.notify()` throws "not implemented". Output only through `return`.
- `figma.currentPage = page` does not work, only `await figma.setCurrentPageAsync(page)`,
  and no more than one page switch per call.
- `loadAllPagesAsync`, `setPluginData`, `createImageAsync` are not supported.
- `fills` / `strokes` are read-only arrays: clone, edit, assign back.
- Colors are 0–1, not 0–255. `color` has no `a` field — transparency lives on the paint
  itself.
- Gradient stop positions are strictly 0–1; Figma rejects negative ones (CSS allows them).
- `layoutSizing*` with `HUG`/`FILL` values — only after `appendChild`.
- A gradient angle in a file may be stored as negative: `-33°` is the same as `327°`.
  If the angle is already right, **don't touch `gradientTransform`** — change only the
  stops, otherwise you recompute the matrix and get a rotation out of nowhere.
- When moving alpha from CSS into stops, **reset the paint's own `opacity` to 1**.
  Otherwise the transparencies multiply: 12% stops on a 12% paint give 1.4% and the
  background disappears. This was hit once and caught by the comparison.

## Comparison without the plugin: the dump core inside `use_figma`

`dist/dump-core.js` in the Mokt repository is the same dump code as in the plugin, squeezed
to fit the `use_figma` limit (about 35,000 characters out of 50,000). Its output matches
the plugin's byte for byte. Build it with `node tools/build-dump-core.js` (also in the
repository).

The call is the file's contents plus one line at the end:

```js
// the whole dump — returns v4 text
return await __ir('65400:65955', '')
// comparison with a reference — returns only the differences
return await __ir('65400:65955', "<dump of the HTML reference as a JSON string>")
```

The reference is the dump of the HTML: "Copy code" in the Mokt extension menu on the picked element. The
comparison runs inside Figma and only the difference comes out: "property: Figma →
reference", plus the lists "only in Figma" and "only in the reference". Pairs are matched
by meaning: texts by content, roots with each other, the rest by type and size. Noise is
filtered out: line height rounded to whole px, gradient angle ±5°, `strokeInLayout`,
alignment of text that hugs its own width.

What is left after a comparison is usually structural: HTML centers with flex, Figma with
wrapper frames; `gap` in Figma versus `margin` in HTML. These are not errors; don't "fix"
them.

## When to use the plugin after all

- You need assets from disk: the MCP can't see them.
- You need a format for a model: `get_design_context` returns code for implementation, not
  a compact description of the tree with component references and tokens.
- You need Dev Mode: the plugin is registered as codegen and shows the dump in the
  inspector panel when a layer is selected, with no windows or buttons.
