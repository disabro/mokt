'use strict'

const ANN = (title, readOnlyHint, destructiveHint, openWorldHint = true, idempotentHint = readOnlyHint) =>
  ({ title, readOnlyHint, destructiveHint, idempotentHint, openWorldHint })

const CONFIRM = { type: 'boolean', description: 'Allow irreversible steps in this call.' }
const STEPS_FULL = {
  type: 'array',
  description: 'Ordered steps, one per object. {"click":".sel" | "@12" | {"text":"Analytics","within":"main","role":"tab"}} ("input":"cdp": real mouse), '
    + '{"submit":"form"}, {"hover":".sel"}, {"type":".sel","text":"…"} (real input), {"key":"Enter" | "Control+a"}, '
    + '{"wait":".sel" | 500}, {"scroll":".sel" | "end"}, {"expect":{"selector":"…","text":"…"}} (error on mismatch), {"idle":500} (network quiet), {"eval":"js"}, {"hide":".sel"}, '
    + '{"freeze":true} (bridge, right after hover or click). @N expires on reload; several matches — first visible.',
  items: { type: 'object' },
}
const STEPS = { type: 'array', description: 'First, as act steps: [{"click":"@12"}]', items: { type: 'object' } }
const TAB = { description: 'Tab id. Default: active.', anyOf: [{ type: 'string' }, { type: 'number' }] }
const URL_P = { type: 'string', description: 'Opens a new tab' }
const OUT_P = { type: 'string', description: 'File or folder' }
const GUEST = { type: 'boolean', description: 'Signed-out Chrome' }
const REVEAL = { type: 'boolean', description: 'Scroll first for lazy content; default true' }
const MOTION = { type: 'boolean', description: 'Animation timings; default true' }
const VIEWPORT = {
  description: '1100, {"width":1100,"height":900,"dpr":2} or [1000,1280]. Per tab; user window unchanged.',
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
    description: 'List tabs, versions and mode (serve: Mokt Chrome, bridge: user\'s Chrome via extension).',
    inputSchema: { type: 'object', properties: { guest: GUEST } },
  },
  {
    name: 'open',
    description: 'Open a URL in a new background tab and wait for load. Returns tabId (pass as tab; close with close) and hotspots. tab reuses a tab, sameTab the active one. Sign-in: the person signs in there.',
    inputSchema: { type: 'object', properties: { url: { type: 'string' }, tab: TAB, sameTab: { type: 'boolean' }, foreground: { type: 'boolean', description: 'bridge: make it active' }, newWindow: { type: 'boolean', description: 'bridge: in its own background window' }, guest: GUEST }, required: ['url'] },
  },
  {
    name: 'close',
    description: 'Close a tab from open (never the person\'s) and restore the previously active tab.',
    inputSchema: { type: 'object', properties: { tab: TAB, guest: GUEST }, required: ['tab'] },
  },
  {
    name: 'outline',
    description: 'Inspect structure, states, triggers and motion. Use @N in steps until reload. visible: on screen only. covered: expand occluded controls.',
    inputSchema: {
      type: 'object',
      properties: {
        url: URL_P, tab: TAB, steps: STEPS, guest: GUEST,
        select: { type: 'string', description: 'Only this block.' },
        exclude: { description: 'Skip selector list or "chrome" (header, nav, aside, footer)', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        visible: { type: 'boolean' }, covered: { type: 'boolean' },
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
    description: 'List popup, menu and modal triggers, open layers, buttons and selectors.',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, steps: STEPS, guest: GUEST } },
  },
  {
    name: 'page',
    description: 'Save an offline stand of the current tab (omit url) or a URL as HTML: CSS, fonts and images, no site scripts. shots: several states per load. Also writes hotspots, .motion.txt and .losses.json (what differs from the live page).',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' }, url: { type: 'string' }, tab: TAB, reveal: REVEAL, steps: STEPS, viewport: VIEWPORT, guest: GUEST, shots: { type: 'array', description: '[{"name":"open","steps":[{"click":"@7"}]}]', items: { type: 'object' } }, assets: { type: 'string', enum: ['inline', 'files'], description: 'files: resources beside the HTML, smaller file' }, network: { type: 'boolean', description: 'log site requests to .network.json' }, motion: MOTION, out: OUT_P },
      required: ['name'],
    },
  },
  {
    name: 'shot',
    description: 'Capture PNG for visual checks: window (default), full page, select a block or frame from + to together. Use CSS or @N.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' }, url: URL_P, tab: TAB, steps: STEPS, viewport: VIEWPORT, guest: GUEST,
        full: { type: 'boolean' }, select: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, padding: { type: 'number', description: 'px around the crop' },
        hideFixed: { type: 'boolean', description: 'hide fixed elements outside the crop' }, hide: { type: 'array', items: { type: 'string' }, description: 'selectors to hide' }, rects: { type: 'object', description: '{"name":"sel"} returns block boxes' },
        scale: { type: 'number', description: 'Density if viewport.dpr is unset' }, out: OUT_P,
        look: { type: 'boolean', description: 'Default true: include PNG. false: file only.' },
      },
      required: ['name'],
    },
  },
  {
    name: 'eval',
    description: 'Read tab data with awaited JS (window, document, fetch, storage); change the page only if asked. Own Chrome has none of the person\'s sign-ins. Over 60,000 characters: saved to out, path returned.',
    inputSchema: { type: 'object', properties: { js: { type: 'string' }, tab: TAB, guest: GUEST, out: OUT_P }, required: ['js'] },
  },
  {
    name: 'duo',
    description: 'Bridge only. Split a modal from the page: background.png (dimming kept), background-clean.png, modal.png (transparent, with shadow), block.png, layout.json (box, radii, buttons).',
    inputSchema: { type: 'object', properties: { select: { type: 'string', description: 'Block CSS selector or @N from outline' }, name: { type: 'string' }, tab: TAB, steps: STEPS, viewport: VIEWPORT, scale: { type: 'string', description: '1x–4x; when viewport.dpr is not given' }, out: OUT_P }, required: ['select', 'name'] },
  },
  {
    name: 'hotspots',
    description: 'Find hover reveals, tooltips and disclosures without interacting, with @N. Already included in open, outline, page and extract. within: one block.',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, within: { type: 'string' }, styling: { type: 'boolean' }, max: { type: 'number' }, guest: GUEST } },
  },
  {
    name: 'act',
    description: 'Click, hover or type; reports what changed: new blocks with fresh @N (menus first), states, URL. Nothing is undone. A covered target is not clicked, the overlay is listed. look:true adds PNG.',
    inputSchema: { type: 'object', properties: { tab: TAB, url: URL_P, steps: STEPS_FULL, confirm: CONFIRM, viewport: VIEWPORT, look: { type: 'boolean' }, guest: GUEST }, required: ['steps'] },
  },
  {
    name: 'probe',
    description: 'Real mouse hover on each "hover reveals" hotspot (limit 12). Reports what appeared. click:true also tests disclosures (risky ones like sign out, delete, buy are skipped; reopened state is closed). shots:true saves each PNG.',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, limit: { type: 'number' }, click: { type: 'boolean' }, shots: { type: 'boolean' }, guest: GUEST, out: OUT_P } },
  },
  {
    name: 'freeze',
    description: 'Bridge only. Keep popups, tooltips and hover menus open. Block events and pause timers, rAF, animations and video. on:false releases. A setInterval started before the freeze is not stopped.',
    inputSchema: { type: 'object', properties: { tab: TAB, on: { type: 'boolean' } } },
  },
  {
    name: 'spec',
    description: 'Measure elements: box, font, colors, padding, border, radius, flex/grid, gap, shadow, opacity, text. selectors: list or {name: selector}; props: extra CSS properties.',
    inputSchema: { type: 'object', properties: { selectors: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'object' }] }, props: { type: 'array', items: { type: 'string' } }, url: URL_P, tab: TAB, steps: STEPS, viewport: VIEWPORT, guest: GUEST }, required: ['selectors'] },
  },
  {
    name: 'compare',
    description: 'Compare site a and stand b by selectors ({tab} or {url}; different selectors: {name:["site","stand"]}). Score and worst differences, values site → stand. positions:true adds coordinates; shot saves both PNGs, pixels:true a diff PNG. map:true — coverage, changes (stand → site), numbered frames on a PNG; without selectors it pairs elements itself (select: one area or [site, stand]); accept:[N] — intentional. snippet: path — changes in a returned snippet; with tab — transfer check on the project page.',
    inputSchema: { type: 'object', properties: { a: { type: 'object' }, b: { type: 'object' }, selectors: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'object' }] }, props: { type: 'array', items: { type: 'string' } }, viewport: VIEWPORT, tolerance: { type: 'number' }, positions: { type: 'boolean' }, shot: { type: 'object' }, pixels: { type: 'boolean' }, map: { type: 'boolean' }, select: { description: 'map without selectors: CSS of the area to compare, or [site, stand]' }, transfer: { type: 'boolean', description: 'Block moved stand→code: a reference, b component; places to check + pairs PNG' }, accept: { description: 'Map numbers or selectors kept on purpose; "none" clears' }, snippet: { type: 'string', description: 'Returned *.mokt.html' }, tab: TAB, full: { type: 'boolean', description: 'all differences and measurements' }, guest: GUEST, out: OUT_P }, required: [] },
  },
  {
    name: 'extract',
    description: 'One block to study or rebuild with your components: editable HTML and CSS, with hover styles, fonts and animations; asset URLs stay absolute. inline:true returns both files; view:"lean" — a lighter overview to read. snippet:true — one offline file to hand off or polish, with states.',
    inputSchema: { type: 'object', properties: { select: { type: 'string', description: 'Block CSS selector or @N' }, name: { type: 'string' }, url: URL_P, tab: TAB, reveal: REVEAL, steps: STEPS, viewport: VIEWPORT, inline: { type: 'boolean' }, view: { type: 'string', enum: ['lean'], description: 'lean: overview to read — big SVG, data: images and long URLs as refs; files stay full' }, snippet: { type: 'boolean', description: 'One offline *.mokt.html; original kept to compare the returned file' }, states: { type: 'array', items: { type: 'object' }, description: 'snippet: [{"name":"Open","steps":[…]},{"name":"Hover","hover":".btn"}]' }, credit: { type: 'boolean', description: 'snippet: false drops "Made with Mokt MCP"' }, guest: GUEST, motion: MOTION, out: OUT_P }, required: ['select'] },
  },
  {
    name: 'try',
    description: 'Test CSS (css or cssFile) on the live page, capture PNG, restore. js cannot be undone: the page reloads after the shot unless reload:false. shot as in shot; before:true adds a before PNG.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' }, url: URL_P, tab: TAB, steps: STEPS, confirm: CONFIRM, css: { type: 'string' }, cssFile: { type: 'string' }, js: { type: 'string' }, reload: { type: 'boolean' }, shot: { type: 'object' }, before: { type: 'boolean' }, viewport: VIEWPORT, guest: GUEST, out: OUT_P } },
  },
  {
    name: 'restart',
    description: 'Restart ir-capture (and reload a newer extension in bridge mode) when a response says "restart it". newKey replaces a leaked bridge key. The MCP server keeps running.',
    inputSchema: { type: 'object', properties: { guest: GUEST, mode: { type: 'string', enum: ['bridge', 'own'], description: '"bridge": user Chrome with sign-ins via extension. "own": separate Mokt Chrome.' }, newKey: { type: 'boolean', description: 'Replace a leaked bridge key' } } },
  },
  {
    name: 'run',
    description: 'Batch similar pages after testing one. Async JS, browser only (no require, files, network). Helpers: open(url) · click(text|sel|@N) · expect(text|{selector}) · wait(sel|ms) · steps([...]) · evaluate(fn) · outline() · page(name,{}) · shot(name,{}) · duo · rects · spec · compare · extract(sel) · hotspots() · probe · freeze · viewport({}) · useTab(id) · log · sleep(ms) · each(items, async (item,i) => ({...row})). {confirm:true} for irreversible steps. Stops return partial results.',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string' }, tab: TAB, viewport: VIEWPORT, guest: GUEST, keepTab: { type: 'boolean' }, timeout: { type: 'number', description: 'seconds, default 600' } },
      required: ['code'],
    },
  },
  {
    name: 'similar',
    description: 'Find this element\'s component in the person\'s code to verify before reuse ("I have this somewhere", "use our component"). Element: select (@N/selector) or dump (Mokt dump or pointer).',
    inputSchema: { type: 'object', properties: { dir: { type: 'string', description: 'Folder named, else your project' }, select: { type: 'string' }, dump: { type: 'string' }, tab: TAB, url: URL_P, limit: { type: 'number' } } },
  },
]

const COPY = new Set(['open', 'close', 'tabs', 'outline', 'page', 'shot', 'compare', 'restart'])

module.exports = { TOOLS, ANNOTATIONS, COPY, CONFIRM, STEPS_FULL, STEPS, TAB, URL_P, OUT_P, GUEST, REVEAL, MOTION, VIEWPORT }
