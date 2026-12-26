'use strict'

const ANN = (title, readOnlyHint, destructiveHint, openWorldHint = true, idempotentHint = readOnlyHint) =>
  ({ title, readOnlyHint, destructiveHint, idempotentHint, openWorldHint })

const CONFIRM = { type: 'boolean', description: 'Allow irreversible steps in this call.' }
const STEPS_FULL = {
  type: 'array',
  description: 'Ordered steps, one per object. {"click":".sel" | "@12" | {"text":"Analytics","within":"main","role":"tab"}} ("input":"cdp": real mouse), '
    + '{"submit":"form"}, {"hover":<as click>}, {"type":".sel","text":"…"} (real input), {"key":"Enter" | "Control+a"}, '
    + '{"wait":".sel" | 500}, {"scroll":".sel" | "end"}, {"expect":{"selector":"…","text":"…"}} (error on mismatch), {"idle":500} (network quiet), {"eval":"js"}, {"hide":".sel"}, '
    + '{"freeze":true} (bridge, after hover or click; stays on). @N expires on reload; several matches — first visible.',
  items: { type: 'object' },
}
const STEPS = { type: 'array', description: 'Before: act steps [{"click":"@12"}]', items: { type: 'object' } }
const TAB = { description: 'ID; default active', anyOf: [{ type: 'string' }, { type: 'number' }] }
const URL_P = { type: 'string', description: 'New tab unless tab' }
const OUT_P = { type: 'string', description: 'File or folder' }
const GUEST = { type: 'boolean', description: 'Signed-out Chrome' }
const SCROLL_P = { type: 'boolean', description: 'Measure fixed header on scroll (scrolls)' }
const REVEAL = { type: 'boolean', description: 'Scroll for lazy content; default yes, not in the person\'s tab' }
const REVEAL_X = { type: 'boolean', description: 'true: whole page; default the block, not in the person\'s tab' }
const MOTION = { type: 'boolean', description: 'Animation timings; default true' }
const VIEWPORT = {
  description: '1100 | {width,height,dpr} | [1000,1280]. Tab only.',
  anyOf: [{ type: 'object' }, { type: 'array' }, { type: 'number' }],
}

const ANNOTATIONS = {
  tabs: ANN('List tabs', true, false, false),
  open: ANN('Open a page in a new tab', false, false),
  close: ANN('Close Mokt\'s tab', false, false, false, true),
  outline: ANN('Page structure', true, false),
  scan: ANN('Scan a site', false, false),
  page: ANN('Save the page as an HTML stand', false, false),
  shot: ANN('PNG of a page or block', false, false),
  eval: ANN('Run JavaScript on the page', false, true),
  duo: ANN('Modal and background as separate PNGs', false, false),
  hotspots: ANN('What reacts to hover and clicks', true, false),
  act: ANN('Click, hover, type on the page', false, true),
  probe: ANN('Try hovers and safe clicks', false, false),
  freeze: ANN('Freeze or unfreeze the page', false, false, true, true),
  spec: ANN('Measure elements', true, false),
  compare: ANN('Compare a stand with the site', true, false),
  extract: ANN('Copy a block with its CSS', false, false),
  try: ANN('Try CSS on the live page', false, false),
  restart: ANN('Restart Mokt\'s Chrome or the bridge', false, false, false),
  run: ANN('Run a capture script over many pages', false, true),
  similar: ANN('Find the same component in the person\'s code', true, false, false, true),
}

const TOOLS = [
  {
    name: 'tabs',
    description: 'List tabs, versions and mode (serve: Mokt Chrome, bridge: user\'s Chrome via extension). Example: {}',
    inputSchema: { type: 'object', properties: { guest: GUEST } },
  },
  {
    name: 'open',
    description: 'Open via Mokt in a new background tab. Waits for load. Returns tabId (pass as tab; close with close) and hotspots. tab reuses a tab. Sign-in: the person signs in there. Example: {"url":"https://example.com"}',
    inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'Page address' }, tab: TAB, sameTab: { type: 'boolean', description: 'Use the active tab' }, foreground: { type: 'boolean', description: 'bridge: make it active' }, newWindow: { type: 'boolean', description: 'bridge: in its own background window' }, guest: GUEST }, required: ['url'] },
  },
  {
    name: 'close',
    description: 'Close a tab from open (never the person\'s) and restore the previously active tab. Example: {"tab":412}',
    inputSchema: { type: 'object', properties: { tab: TAB, guest: GUEST }, required: ['tab'] },
  },
  {
    name: 'outline',
    description: 'Inspect structure, states, triggers and motion. Use @N in steps until reload. Example: {"tab":412,"select":"header"}',
    inputSchema: {
      type: 'object',
      properties: {
        url: URL_P, tab: TAB, steps: STEPS, guest: GUEST, scroll: SCROLL_P,
        select: { type: 'string', description: 'Only this block.' },
        exclude: { description: 'Skip selector list or "chrome" (header, nav, aside, footer)', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        visible: { type: 'boolean', description: 'On-screen only' }, covered: { type: 'boolean', description: 'Expand occluded controls' },
        background: { type: 'boolean', description: 'Include page behind modal.' },
        max: { type: 'number', description: 'Line limit, default 400.' },
        selectors: { type: 'boolean', description: 'CSS selectors for buttons without unique text (@N do not survive a reload)' },
        viewport: { type: 'object', description: 'Own Chrome: default 1440×900. Bridge: actual window.', properties: { width: { type: 'number' }, height: { type: 'number' } } },
        full: { type: 'boolean', description: 'All hotspots and motion.' },
        motion: MOTION,
      },
    },
  },
  {
    name: 'scan',
    description: 'List popup, menu and modal triggers, open layers, buttons and selectors. Example: {"tab":412}',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, steps: STEPS, guest: GUEST } },
  },
  {
    name: 'page',
    description: 'Save an offline stand of the current tab (omit url) or a URL as HTML: CSS, fonts and images, no site scripts. shots: several states per load. Also writes hotspots, .motion.txt and .losses.json (differences). Example: {"name":"home","url":"https://example.com"}',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: 'File name' }, url: { type: 'string', description: 'Page to save; omit for the tab' }, tab: TAB, reveal: REVEAL, steps: STEPS, viewport: VIEWPORT, guest: GUEST, shots: { type: 'array', description: '[{"name":"open","steps":[{"click":"@7"}]}]', items: { type: 'object' } }, source: { type: 'boolean', description: 'A copy whose menus and tabs work: index.html, ready to open; beside it clean page.html, styles.css and a file per state, to rebuild' }, losses: { type: 'boolean', description: 'false: skip loss check' }, probe: { type: 'boolean', description: 'hover walk' }, assets: { type: 'string', enum: ['inline', 'files'], description: 'files: resources beside the HTML, smaller file' }, network: { type: 'boolean', description: 'log site requests to .network.json' }, motion: MOTION, out: OUT_P },
      required: ['name'],
    },
  },
  {
    name: 'shot',
    description: 'Capture PNG for visual checks; the window by default. Example: {"name":"hero","tab":412,"select":"@7"}',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'File name' }, url: URL_P, tab: TAB, steps: STEPS, viewport: VIEWPORT, guest: GUEST,
        full: { type: 'boolean', description: 'Whole page' }, select: { type: 'string', description: 'Block: CSS or @N' }, from: { type: 'string', description: 'Frame start, with to' }, to: { type: 'string', description: 'Frame end' }, padding: { type: 'number', description: 'px around the crop' },
        hideFixed: { type: 'boolean', description: 'hide fixed elements outside the crop' }, hide: { type: 'array', items: { type: 'string' }, description: 'selectors to hide' }, rects: { type: 'object', description: '{"name":"sel"} returns block boxes' },
        scale: { type: 'number', description: 'Density if viewport.dpr is unset' }, out: OUT_P,
        look: { type: 'boolean', description: 'Default true: include PNG. false: file only.' },
      },
      required: ['name'],
    },
  },
  {
    name: 'eval',
    description: 'Read tab data with awaited JS (window, document, fetch, storage); change the page only if asked. With out, or over 60,000 characters: saved to a file, its start returned. Example: {"tab":412,"js":"document.title"}',
    inputSchema: { type: 'object', properties: { js: { type: 'string', description: 'Awaited JS; its value is returned' }, tab: TAB, guest: GUEST, out: OUT_P }, required: ['js'] },
  },
  {
    name: 'duo',
    description: 'Bridge only. Split a modal from the page: background.png (dimmed), background-clean.png, modal.png (transparent), block.png, layout.json. Example: {"select":".modal","name":"signup","tab":412}',
    inputSchema: { type: 'object', properties: { select: { type: 'string', description: 'Block CSS selector or @N from outline' }, name: { type: 'string', description: 'File name' }, tab: TAB, steps: STEPS, viewport: VIEWPORT, scale: { type: 'string', description: '1x–4x; when viewport.dpr is not given' }, out: OUT_P }, required: ['select', 'name'] },
  },
  {
    name: 'hotspots',
    description: 'Find hover reveals, tooltips and disclosures without interacting, with @N. Example: {"tab":412,"within":"nav"}',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, within: { type: 'string', description: 'Only inside this block' }, styling: { type: 'boolean', description: 'Also list hover restyles' }, max: { type: 'number', description: 'Result limit' }, guest: GUEST } },
  },
  {
    name: 'act',
    description: 'Click, hover or type; reports what changed: new blocks with fresh @N (menus first), states, URL. Nothing is undone. A covered target is not clicked, the overlay is listed. Example: {"tab":412,"steps":[{"click":"@7"}],"look":true}',
    inputSchema: { type: 'object', properties: { tab: TAB, url: URL_P, steps: STEPS_FULL, confirm: CONFIRM, viewport: VIEWPORT, look: { type: 'boolean', description: 'Add a PNG' }, guest: GUEST }, required: ['steps'] },
  },
  {
    name: 'probe',
    description: 'Hover each "hover reveals" hotspot; reports what appeared. click skips risky ones; in the person\'s tab it stops after the first. Example: {"tab":412,"limit":5}',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, limit: { type: 'number', description: 'Hotspots, default 12' }, click: { type: 'boolean', description: 'Also open disclosures, one click each' }, shots: { type: 'boolean', description: 'PNG per hotspot' }, guest: GUEST, out: OUT_P } },
  },
  {
    name: 'freeze',
    description: 'Bridge only. Keep popups, tooltips and hover menus open. Pauses events, timers, animations and video, except a setInterval started earlier. Example: {"tab":412}',
    inputSchema: { type: 'object', properties: { tab: TAB, on: { type: 'boolean', description: 'false releases' } } },
  },
  {
    name: 'spec',
    description: 'Measure elements: box, font, colors, spacing, border, radius, layout, shadow, opacity, text. Example: {"tab":412,"selectors":["h1",".cta"]}',
    inputSchema: { type: 'object', properties: { selectors: { description: 'List or {name: selector}', anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'object' }] }, props: { type: 'array', items: { type: 'string' }, description: 'Extra CSS properties' }, url: URL_P, tab: TAB, steps: STEPS, viewport: VIEWPORT, guest: GUEST }, required: ['selectors'] },
  },
  {
    name: 'compare',
    description: 'Compare site a and stand b: differences, values site → stand. pixels:true without selectors — whole page by eye: where they differ and a side-by-side PNG; no diff script of your own needed. map:true without selectors pairs elements itself (CSS values). snippet: path — changes in a returned snippet; with tab — transfer check. Example: {"a":{"url":"https://example.com"},"b":{"tab":412},"selectors":["h1"]}',
    inputSchema: { type: 'object', properties: { a: { type: 'object', description: 'Site: {tab} or {url}; with pixels also {image:"design.png"} — a mockup; its font size, spacing and weight are fitted for you' }, b: { type: 'object', description: 'Stand: {tab} or {url}' }, selectors: { description: 'List; {name:["site","stand"]} when they differ', anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'object' }] }, props: { type: 'array', items: { type: 'string' }, description: 'Extra CSS properties' }, viewport: VIEWPORT, tolerance: { type: 'number', description: 'px, default 0.5' }, positions: { type: 'boolean', description: 'Add coordinates' }, shot: { type: 'object', description: 'Save both PNGs; select may be [site, stand]' }, pixels: { type: 'boolean', description: 'Alone: whole page. With shot: a diff PNG' }, fresh: { type: 'boolean', description: 'pixels: reshoot site a' }, map: { type: 'boolean', description: 'Coverage, changes, numbered frames on a PNG' }, select: { description: 'map without selectors: CSS of the area to compare, or [site, stand]' }, transfer: { type: 'boolean', description: 'Block moved stand→code: a reference, b component' }, accept: { description: 'Map numbers or selectors kept on purpose; "none" clears' }, snippet: { type: 'string', description: 'Returned *.mokt.html' }, tab: TAB, full: { type: 'boolean', description: 'all differences and measurements' }, guest: GUEST, out: OUT_P }, required: [] },
  },
  {
    name: 'extract',
    description: 'One block to study or rebuild with your components: editable HTML and CSS, with hover styles, fonts and animations. view:"lean" — a lighter overview. snippet:true — one offline file to hand off or polish, with states. Example: {"tab":412,"select":"@7","name":"card"}',
    inputSchema: { type: 'object', properties: { select: { type: 'string', description: 'Block CSS selector or @N' }, name: { type: 'string', description: 'File name' }, url: URL_P, tab: TAB, reveal: REVEAL_X, steps: STEPS, viewport: VIEWPORT, inline: { type: 'boolean', description: 'Return HTML and CSS in the reply' }, view: { type: 'string', enum: ['lean', 'text'], description: 'lean: code to read, heavy parts as refs; text: visible text and full link URLs' }, snippet: { type: 'boolean', description: 'One offline *.mokt.html; original kept to compare the returned file' }, states: { type: 'array', items: { type: 'object' }, description: 'snippet: [{"name":"Open","steps":[…]},{"name":"Hover","hover":".btn"}]' }, credit: { type: 'boolean', description: 'snippet: false drops "Made with Mokt MCP"' }, switcher: { type: 'boolean', description: 'snippet: false — no state bar; states open by #name' }, scroll: SCROLL_P, guest: GUEST, motion: MOTION, out: OUT_P }, required: ['select'] },
  },
  {
    name: 'try',
    description: 'Test CSS on the live page, capture PNG, restore. js cannot be undone: the page reloads after the shot unless reload:false. Example: {"name":"btn","tab":412,"css":".cta{padding:12px}"}',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'File name' }, url: URL_P, tab: TAB, steps: STEPS, confirm: CONFIRM, css: { type: 'string', description: 'CSS to apply' }, cssFile: { type: 'string', description: 'Path to a CSS file' }, js: { type: 'string', description: 'JS to run' }, reload: { type: 'boolean', description: 'false: no reload after js' }, shot: { type: 'object', description: 'Crop, as in shot' }, before: { type: 'boolean', description: 'Add a before PNG' }, viewport: VIEWPORT, guest: GUEST, out: OUT_P } },
  },
  {
    name: 'restart',
    description: 'Restart ir-capture when a response says "restart it"; in bridge mode also reloads a newer extension. newKey replaces a leaked key. Example: {}',
    inputSchema: { type: 'object', properties: { guest: GUEST, mode: { type: 'string', enum: ['bridge', 'own'], description: '"bridge": user Chrome with sign-ins via extension. "own": separate Mokt Chrome.' }, newKey: { type: 'boolean', description: 'Replace a leaked bridge key' } } },
  },
  {
    name: 'run',
    description: 'Batch independent pages after one visual check. Flows (feed, wizard, quiz): first 2–3 steps by act look:true; in loops expect the next state, break if unmet. Async JS, browser only (no require, files, network). Helpers: open(url) · click(text|sel|@N) · expect(text|{selector}) · wait(sel|ms) · steps([...]) · evaluate(fn) · outline() · page(name,{}) · shot(name,{}) · duo · rects · spec · compare · extract(sel) · hotspots() · probe · freeze · viewport({}) · useTab(id) · log · sleep(ms) · each(items, async (item,i) => ({...row})). {confirm:true} for irreversible steps. Stops return partial results. Example: {"code":"await open(\'https://example.com\'); return outline()"}',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string', description: 'Async JS using the helpers' }, tab: TAB, viewport: VIEWPORT, guest: GUEST, keepTab: { type: 'boolean', description: 'Keep its own tab open' }, timeout: { type: 'number', description: 'seconds, default 600' } },
      required: ['code'],
    },
  },
  {
    name: 'similar',
    description: 'Find this element\'s component in the person\'s code to verify before reuse ("I have this somewhere", "use our component"). Unless they asked to find it, ask first whether it exists and where. Element: select or dump. Example: {"tab":412,"select":"@7","dir":"src/components"}',
    inputSchema: { type: 'object', properties: { dir: { type: 'string', description: 'Folder they named, else your project' }, select: { type: 'string', description: '@N or selector' }, dump: { type: 'string', description: 'Mokt dump or pointer' }, tab: TAB, url: URL_P, limit: { type: 'number', description: 'Candidates, default 5' } } },
  },
]

const COPY = new Set(['open', 'close', 'tabs', 'outline', 'page', 'shot', 'compare', 'restart'])

module.exports = { TOOLS, ANNOTATIONS, COPY, CONFIRM, STEPS_FULL, STEPS, TAB, URL_P, OUT_P, GUEST, REVEAL, MOTION, VIEWPORT }
