#!/usr/bin/env node
//
//   node tools/ir-capture.js states.json [--out dir] [--headful] [--profile dir]
//
// states.json:
//   { "url": "https://site/", "width": 1440, "height": 900,
//     "states": [
//       { "name": "paywall", "url": "?state=paywall", "select": ".sc-eIvWMf" },
//       { "name": "menu", "steps": [{ "click": ".burger" }, { "wait": ".menu" }], "select": ".menu" } ] }
//
//   node tools/ir-capture.js --serve [--port 8799] [--profile ~/.ir-profile] [--out dir] [--headless] [--idle-exit 20]
//   curl -s localhost:8799/tabs
//   curl -s localhost:8799/goto    -d '{"url":"https://…"}'
//   curl -s localhost:8799/page    -d '{"name":"surf-top","tab":"leaderboard/surf","steps":[{"scroll":"end"}],"out":"…/_src-surf-top.html"}'
//   curl -s -X POST localhost:8799/stop
//
//
//
//   node tools/ir-capture.js --bridge pages.json --out ~/…/work [--pause 30]
//
//   node tools/ir-capture.js --bridge [--port 8799] [--out dir]
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process')
const crypto = require('crypto')
const ROOT = path.join(__dirname, '..')
const ENV = require('./lib/env.js')
if (ENV.nodeProblem()) { console.error('ir-capture: ' + ENV.nodeProblem()); process.exit(1) }

const argv = process.argv.slice(2)
const flag = (k) => { const i = argv.indexOf(k); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, 2); return v }
const bool = (k) => { const i = argv.indexOf(k); if (i < 0) return false; argv.splice(i, 1); return true }
const OUT = flag('--out') || 'ir-capture'
const PROFILE = flag('--profile')
const NAME = flag('--name')
const WIDTH = +(flag('--width') || 0)
const STEPS = flag('--steps')
const HEADFUL = bool('--headful')
const SCAN = bool('--scan')
const BRIDGE_MODE = bool('--bridge')
const KEY_FILE = path.join(os.homedir(), '.mokt', 'bridge-key')
let KEY = '', KEY_NEW = false
if (bool('--new-key')) {
  const key = crypto.randomBytes(16).toString('hex')
  fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true, mode: 0o700 })
  fs.writeFileSync(KEY_FILE, key + '\n', { mode: 0o600 })
  const tries = process.platform === 'darwin' ? [['pbcopy', []]] : process.platform === 'win32' ? [['clip', []]]
    : [['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]]
  let copied = false
  if (process.env.MOKT_CLIPBOARD !== 'off') for (const [cmd, args] of tries) { try { require('child_process').execFileSync(cmd, args, { input: key, stdio: ['pipe', 'ignore', 'ignore'] }); copied = true; break } catch (_e) {  } }
  console.log('new bridge key saved to ' + KEY_FILE + (copied ? ' and copied to the clipboard (not shown).' : ' (could not copy it: open that file to copy the key).'))
  console.log('the old key no longer works: a running bridge switches within 2 s.')
  console.log('paste the new key into Mokt: right-click the Mokt icon → Options → paste → Save.')
  process.exit(0)
}
if (BRIDGE_MODE) {
  try { KEY = fs.readFileSync(KEY_FILE, 'utf8').trim() } catch (_e) {  }
  if (!KEY) {
    KEY = crypto.randomBytes(16).toString('hex'); KEY_NEW = true
    fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true, mode: 0o700 })
    fs.writeFileSync(KEY_FILE, KEY + '\n', { mode: 0o600 })
  }
}
const httpToken = require('./lib/http-token.js')
const hmac = (text) => crypto.createHmac('sha256', KEY).update(text).digest('hex')
const SERVE = bool('--serve') || BRIDGE_MODE
const HEADLESS = bool('--headless')
const PORT = +(flag('--port') || 8799)
const PAUSE = flag('--pause')
const IDLE_FLAG = flag('--idle-exit')

let plan, BATCH = null
if (SERVE && argv[0] && /\.json$/i.test(argv[0])) BATCH = JSON.parse(fs.readFileSync(argv[0], 'utf8'))
if (SERVE) plan = { serve: true }
else if (SCAN) plan = { url: argv[0], width: WIDTH || 1440, scan: true, steps: STEPS ? JSON.parse(STEPS) : [] }
else if (argv[0] && /\.json$/i.test(argv[0])) plan = JSON.parse(fs.readFileSync(argv[0], 'utf8'))
else if (argv[0] && argv[1]) plan = { url: argv[0], width: WIDTH || 1440, states: [{ name: NAME || 'state', select: argv[1], steps: STEPS ? JSON.parse(STEPS) : [] }] }
else { console.error(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 20).join('\n')); process.exit(1) }

const SNAPSHOT = fs.readFileSync(path.join(ROOT, 'dist/html-snapshot.js'), 'utf8')
const { SECRET_JS, quiet } = require('./lib/secret.js')
const PAGE_JS = SECRET_JS + '\n' + fs.readFileSync(path.join(ROOT, 'extension/src/page.js'), 'utf8')
const { moktAssemble } = require(path.join(ROOT, 'extension/page-assemble.js'))
const { fixSpriteIds } = require(path.join(__dirname, 'lib/svg-ids.js'))
const VERSION = 'ir-capture (Mokt v' + JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/version.json'), 'utf8')).version + ')'

// ── Chrome
function findChrome() {
  const win = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'))
  const c = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    '/Applications/Chromium.app/Contents/MacOS/Chromium', ...win,
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
    ...ENV.puppeteerChrome()].filter(Boolean)
  const inWsl = ENV.wsl()
  if (inWsl && ENV.windowsChrome(process.env.CHROME)) throw new Error('CHROME=' + process.env.CHROME + ' is a Windows Chrome. ' + ENV.WSL_CHROME)
  const f = c.find((p) => fs.existsSync(p) && !(inWsl && ENV.windowsChrome(p))); if (!f) throw new Error(ENV.chromeMissing(inWsl)); return f
}
function sweepOrphans(profileDir) {
  if (process.platform === 'win32') return 0
  let list = ''
  try { list = require('child_process').execFileSync('ps', ['-Ao', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 16 << 20 }) } catch (_e) { return 0 }
  const tmp = fs.realpathSync(os.tmpdir())
  const ours = (d) => (profileDir && path.resolve(d) === path.resolve(profileDir)) || [os.tmpdir(), tmp].some((t) => d.startsWith(path.join(t, 'ir-capture-')) || d.startsWith(path.join(t, 'mokt-guest-')))
  let n = 0
  for (const line of list.split('\n')) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/)
    if (!m || m[2] !== '1' || /Helper|--type=/.test(m[3]) || !/(Chrome|Chromium|chrome)/.test(m[3])) continue
    const d = (m[3].match(/--user-data-dir=(\S+)/) || [])[1]
    if (d && ours(d)) { try { process.kill(+m[1], 'SIGTERM'); n++ } catch (_e) {  } }
  }
  if (n) console.error('ir-capture: closed orphaned Chrome processes from earlier runs: ' + n)
  return n
}
async function launch(visible) {
  const dir = PROFILE ? path.resolve(PROFILE.replace(/^~(?=\/)/, os.homedir())) : fs.mkdtempSync(path.join(os.tmpdir(), 'ir-capture-'))
  fs.mkdirSync(dir, { recursive: true })
  const portFile = path.join(dir, 'DevToolsActivePort')
  if (sweepOrphans(PROFILE && dir)) await sleep(800)
  fs.rmSync(portFile, { force: true })
  const args = ['--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--use-mock-keychain', '--password-store=basic']
  const [ww, wh] = (process.env.MOKT_WINDOW || '1440x900').split(/[x×,]/).map(Number)
  args.push('--window-size=' + (ww || 1440) + ',' + (wh || 900))
  if (!visible) args.push('--headless=new', '--hide-scrollbars')
  args.push('about:blank')
  const proc = spawn(findChrome(), args, { stdio: ['ignore', 'ignore', 'pipe'] })
  let err = ''; proc.stderr.on('data', (d) => { err = (err + d).slice(-4000) })
  let exited = false; proc.on('exit', () => { exited = true })
  for (let i = 0; i < 150 && !fs.existsSync(portFile) && !exited; i++) await sleep(100)
  if (!fs.existsSync(portFile)) {
    const why = (err.match(/error while loading shared libraries[^\n]*|Missing X server[^\n]*|cannot open display[^\n]*/i) || [])[0]
    if (why) throw new Error('Chrome closed right away: ' + why.trim() + (/X server|display/i.test(why) ? ' — no screen here: set MOKT_HEADLESS=1' : ' — install the libraries Chrome needs (Debian/Ubuntu: sudo npx @puppeteer/browsers install chrome@stable --path ~/.cache/puppeteer --install-deps)'))
    throw new Error(exited ? 'Chrome closed right away — is profile ' + dir + ' already open in another Chrome? Close that window' : 'Chrome did not respond in 15 s')
  }
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0]
  return { proc, dir, temp: !PROFILE, port, alive: () => !exited }
}
async function pages(port) {
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json')).json()
  return tabs.filter((t) => t.type === 'page' && !/^(devtools|chrome-extension):/.test(t.url))
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function connect(url) {
  const ws = new WebSocket(url)
  let id = 0
  const wait = new Map(), handlers = []
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.id && wait.has(m.id)) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result) }
    else if (m.method) for (const h of handlers) h(m)
  }
  const send = (method, params = {}, ms = 60000) => new Promise((res, rej) => {
    const i = ++id
    const timer = setTimeout(() => { wait.delete(i); rej(new Error(method + ': no response in ' + ms / 1000 + ' s')) }, ms)
    wait.set(i, { res: (v) => { clearTimeout(timer); res(v) }, rej: (e) => { clearTimeout(timer); rej(e) } })
    ws.send(JSON.stringify({ id: i, method, params }))
  })
  const c = { send, on: (h) => handlers.push(h), off: (h) => { const i = handlers.indexOf(h); if (i >= 0) handlers.splice(i, 1) }, close: () => ws.close(), closed: false }
  ws.onclose = () => { c.closed = true; for (const w of wait.values()) w.rej(new Error('tab closed')); wait.clear() }
  return new Promise((res) => { ws.onopen = () => res(c) })
}

async function evaluate(cdp, expr) {
  const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text)
  return r.result.value
}
async function evalRepl(cdp, expression) {
  const err = (x) => new Error((x.exceptionDetails.exception && x.exceptionDetails.exception.description) || x.exceptionDetails.text)
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: false, awaitPromise: true, replMode: true })
  if (r.exceptionDetails) throw err(r)
  let o = r.result
  if (o.subtype === 'promise') { const a = await cdp.send('Runtime.awaitPromise', { promiseObjectId: o.objectId, returnByValue: false }); if (a.exceptionDetails) throw err(a); o = a.result }
  if (o.subtype === 'error') throw new Error(o.description)
  if (!o.objectId) return o.value
  const v = await cdp.send('Runtime.callFunctionOn', { objectId: o.objectId, functionDeclaration: 'function () { return this }', returnByValue: true })
  cdp.send('Runtime.releaseObject', { objectId: o.objectId }).catch(() => {})
  return v.result.value
}
const HOVER_EVENTS = ['mouseenter', 'mouseover', 'pointerenter', 'pointerover']
async function markListeners(cdp) {
  const { result } = await cdp.send('Runtime.evaluate', { expression: 'document.body' })
  if (!result.objectId) return
  const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId, depth: -1 })
  cdp.send('Runtime.releaseObject', { objectId: result.objectId }).catch(() => {})
  const found = new Map()
  for (const l of listeners) if (HOVER_EVENTS.includes(l.type) && l.backendNodeId) found.set(l.backendNodeId, (found.get(l.backendNodeId) || new Set()).add(l.type))
  await cdp.send('DOM.getDocument', { depth: 0 })
  const ids = [...found.keys()]
  if (ids.length) {
    const { nodeIds } = await cdp.send('DOM.pushNodesByBackendIdsToFrontend', { backendNodeIds: ids })
    await Promise.all(nodeIds.map((nodeId, i) => nodeId && cdp.send('DOM.setAttributeValue', { nodeId, name: 'data-mg-ev', value: [...found.get(ids[i])].join(' ') }).catch(() => {})))
  }
  await evaluate(cdp, 'document.documentElement.setAttribute("data-mg-ev-read", "")')
}
const UNMARK_LISTENERS = 'document.documentElement.removeAttribute("data-mg-ev-read"), document.querySelectorAll("[data-mg-ev]").forEach((e) => e.removeAttribute("data-mg-ev"))'
async function withClosed(cdp, on, fn) {
  if (!on) return fn()
  await markClosed(cdp).catch(() => evaluate(cdp, 'delete window.__mgClosed').catch(() => {}))
  try { return await fn() } finally { await evaluate(cdp, 'delete window.__mgClosed').catch(() => {}) }
}
async function markClosed(cdp) {
  const { result } = await cdp.send('Runtime.evaluate', { expression: 'document' })
  const { node } = await cdp.send('DOM.describeNode', { objectId: result.objectId, depth: -1, pierce: true })
  const ids = closedHosts(node)
  const refs = await Promise.all(ids.flat().map((backendNodeId) => cdp.send('DOM.resolveNode', { backendNodeId })))
  await evaluate(cdp, 'window.__mgClosed = new Map(), true')
  await Promise.all(ids.map((_x, i) => cdp.send('Runtime.callFunctionOn', { objectId: refs[2 * i].object.objectId, functionDeclaration: 'function (sr) { window.__mgClosed.set(this, sr) }', arguments: [{ objectId: refs[2 * i + 1].object.objectId }] })))
  for (const r of [{ object: result }, ...refs]) cdp.send('Runtime.releaseObject', { objectId: r.object.objectId }).catch(() => {})
}
function closedHosts(root) {
  const out = [], stack = [root]
  while (stack.length) {
    const n = stack.pop()
    for (const sr of n.shadowRoots || []) if (sr.shadowRootType !== 'user-agent') { if (sr.shadowRootType === 'closed') out.push([n.backendNodeId, sr.backendNodeId]); stack.push(sr) }
    for (const c of n.children || []) stack.push(c)
  }
  return out
}
async function goto(cdp, url) {
  let h
  const loaded = new Promise((res) => { h = (m) => { if (m.method === 'Page.loadEventFired') res() }; cdp.on(h) })
  await cdp.send('Page.navigate', { url })
  await Promise.race([loaded, sleep(20000)])
  cdp.off(h)
  await settle(cdp)
}
async function settle(cdp) {
  await evaluate(cdp, 'document.fonts ? document.fonts.ready.then(() => 1) : 1')
  await sleep(350)
}
const q = (sel) => JSON.stringify(sel)
const FIRST_VISIBLE = (sel) => '[...document.querySelectorAll(' + q(sel) + ')].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 })'
async function waitFor(cdp, sel, ms = 8000) {
  for (let t = 0; t < ms; t += 100) {
    if (await evaluate(cdp, '(() => !!' + FIRST_VISIBLE(sel) + ')()')) return
    await sleep(100)
  }
  throw new Error('timed out waiting for "' + sel + '"')
}
async function center(cdp, sel) {
  await waitFor(cdp, sel)
  return evaluate(cdp, '(() => { const e = ' + FIRST_VISIBLE(sel) + '; e.scrollIntoView({ block: "center", inline: "center" }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()')
}
async function mouse(cdp, type, p) { await cdp.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 }) }
const pageCall = (cdp, expr) => evaluate(cdp, '(() => {\n' + PAGE_JS + '\nreturn ' + expr + '\n})()')
const centerBy = (cdp, spec, ms) => pageCall(cdp, 'moktCenter(' + JSON.stringify(spec) + ', ' + (+ms || 0) + ')')
function keyEvents(spec) {
  const parts = String(spec).split('+'); let key = parts.pop() || '+'
  const MOD = { Alt: 1, Option: 1, Control: 2, Ctrl: 2, Meta: 4, Cmd: 4, Command: 4, Shift: 8 }
  let modifiers = 0; for (const m of parts) modifiers |= MOD[m] || 0
  const NAMED = { Enter: [13, 'Enter', '\r'], Tab: [9, 'Tab'], Escape: [27, 'Escape'], Backspace: [8, 'Backspace'], Delete: [46, 'Delete'],
    ArrowUp: [38, 'ArrowUp'], ArrowDown: [40, 'ArrowDown'], ArrowLeft: [37, 'ArrowLeft'], ArrowRight: [39, 'ArrowRight'],
    Home: [36, 'Home'], End: [35, 'End'], PageUp: [33, 'PageUp'], PageDown: [34, 'PageDown'], Space: [32, 'Space', ' '], ' ': [32, 'Space', ' '] }
  let code = key, kc = 0, text
  if (NAMED[key]) { [kc, code, text] = NAMED[key]; if (key === 'Space') key = ' ' }
  else if (key.length === 1) { const u = key.toUpperCase(); kc = u.charCodeAt(0); code = /[A-Z]/.test(u) ? 'Key' + u : /\d/.test(key) ? 'Digit' + key : ''; text = key }
  if (modifiers & 7) text = undefined
  const base = { key, code, windowsVirtualKeyCode: kc, nativeVirtualKeyCode: kc, modifiers }
  return [Object.assign({ type: text ? 'keyDown' : 'rawKeyDown' }, base, text ? { text, unmodifiedText: text } : {}), Object.assign({ type: 'keyUp' }, base)]
}
const TYPE_TARGET_JS = (sel) => `(() => { const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const NOT = /^(checkbox|radio|button|submit|reset|file|image|range|color|hidden)$/
  const isField = (x) => x instanceof HTMLTextAreaElement || (x instanceof HTMLInputElement && !NOT.test(x.type))
  let e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(vis)
  if (e && !isField(e) && !e.isContentEditable) e = [...e.querySelectorAll('input,textarea,[contenteditable]:not([contenteditable=false]),[role=textbox]')].find((x) => vis(x) && (isField(x) || x.isContentEditable || x.getAttribute('role') === 'textbox'))
  if (!e) return { error: 'type: ' + ${JSON.stringify(JSON.stringify(sel))} + ' is not a text field and has none inside (input, textarea or contenteditable)' }
  e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, kind: isField(e) ? 'field' : 'editor' } })()`
const TYPED_JS = (text) => `(() => { const t = ${JSON.stringify(text)}; if (!t) return ''
  let e = document.activeElement; while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement
  if (!e || e === document.body) return 'type: no field has focus after typing — the text may have gone nowhere'
  const v = typeof e.value === 'string' ? e.value : e.isContentEditable ? e.innerText : ''
  return v.includes(t) ? '' : 'type: the field does not contain the typed text afterwards — the site may have ignored the input' })()`
async function beyondWindow(cdp, c) {
  if (!c) return false
  const [x, y, w, h] = await evaluate(cdp, '[scrollX, scrollY, innerWidth, innerHeight]')
  return c.x < x - 0.5 || c.y < y - 0.5 || c.x + c.width > x + w + 0.5 || c.y + c.height > y + h + 0.5
}
async function step(cdp, s) {
  if (s.click) {
    const p = typeof s.click === 'string' && !s.timeout ? await center(cdp, s.click) : await centerBy(cdp, s.click, s.click.timeout || s.timeout || 10000)
    await mouse(cdp, 'mouseMoved', p); await mouse(cdp, 'mousePressed', p); await mouse(cdp, 'mouseReleased', p)
  }
  else if (s.expect) { await centerBy(cdp, s.expect, s.expect.timeout || s.timeout || 5000).catch((e) => { throw /timed out waiting/.test(e.message) ? new Error('expect: not found ' + JSON.stringify(s.expect)) : e }) }
  else if (s.wait !== undefined && typeof s.wait === 'object') { await centerBy(cdp, s.wait, s.wait.timeout || 10000) }
  else if (s.hover) { await mouse(cdp, 'mouseMoved', typeof s.hover === 'string' && !s.timeout ? await center(cdp, s.hover) : await centerBy(cdp, s.hover, s.hover.timeout || s.timeout || 10000)) }
  else if (s.type) {
    await waitFor(cdp, s.type)
    const p = await evaluate(cdp, TYPE_TARGET_JS(s.type))
    if (p.error) throw new Error(p.error)
    await mouse(cdp, 'mousePressed', p); await mouse(cdp, 'mouseReleased', p)
    if (p.kind === 'field') await evaluate(cdp, 'document.activeElement && document.activeElement.select && document.activeElement.select()')
    await cdp.send('Input.insertText', { text: s.text || '' })
    const w = await evaluate(cdp, TYPED_JS(s.text || '')).catch(() => '')
    if (w) (cdp.warnings = cdp.warnings || []).push(w + ' (' + s.type + ')')
  }
  else if (s.key) { for (const e of keyEvents(s.key)) await cdp.send('Input.dispatchKeyEvent', e) }
  else if (s.reveal) { await pageCall(cdp, 'moktReveal(' + (+s.timeout || 0) + ')') }
  else if (s.scroll === 'end') { await pageCall(cdp, 'moktScrollEnd(' + q(s.in || null) + ', ' + (+s.timeout || 0) + ')') }
  else if (s.scroll) { await center(cdp, s.scroll) }
  else if (s.eval) { const v = await withClosed(cdp, s.closed, () => evalRepl(cdp, s.eval));
    if (v !== undefined) (cdp.evals = cdp.evals || []).push(v) }
  else if (s.width || s.height) {
    const [vw, vh] = await evaluate(cdp, '[innerWidth, innerHeight]')
    cdp.metrics = { width: s.width || vw, height: s.height || vh, deviceScaleFactor: s.dpr || 1, mobile: false }
    if (!(await setMetrics(cdp, cdp.metrics))) return
  }
  else if (s.freeze !== undefined) {
    cdp.frozen = !!s.freeze
    if (s.freeze) { await cdp.send('Animation.enable').catch(() => {}); await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 }).catch(() => {}); await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {}) }
    else await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 }).catch(() => {})
  }
  else if (s.hide) { return }
  else if (s.wait !== undefined) { if (typeof s.wait === 'number') await sleep(s.wait); else await waitFor(cdp, s.wait) }
  else throw new Error('unknown step ' + quiet(s))
  const quick = s.eval || s.expect || s.wait !== undefined || s.reveal
  await sleep(s.pause ?? (quick ? 0 : 250))
}

const FETCH_PRELUDE = `(() => {
  const pending = new Map(); let seq = 0
  window.__irFetchDone = (id, b64, type) => { const p = pending.get(id); pending.delete(id); p && p(b64 ? { b64, type } : null) }
  window.__irSetFetch(async (url) => {
    const r = await new Promise((res) => { const id = ++seq; pending.set(id, res); window.irFetch(JSON.stringify({ id, url })) })
    if (!r) return null
    const bin = atob(r.b64), raw = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i)
    const gif = window.__irGifBest && await window.__irGifBest(raw); if (gif) return gif
    let bmp; try { bmp = await createImageBitmap(new Blob([raw], { type: r.type })) } catch (_e) { const img = new Image(); img.src = 'data:' + (r.type || 'image/svg+xml') + ';base64,' + r.b64; await img.decode(); bmp = img }
    const W = bmp.naturalWidth || bmp.width, H = bmp.naturalHeight || bmp.height, k = Math.min(1, 4096 / Math.max(W, H, 1))
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k))
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
    const png = await new Promise((res) => c.toBlob(res, 'image/png')); return png ? new Uint8Array(await png.arrayBuffer()) : null
  })
})()`
async function inject(cdp) {
  if (await evaluate(cdp, 'typeof window.__irSnapshot === "function"')) return
  await evaluate(cdp, SNAPSHOT)
  await evaluate(cdp, FETCH_PRELUDE)
}

async function capture(cdp, sel) {
  await waitFor(cdp, sel)
  await inject(cdp)
  const r = await evaluate(cdp, `(async () => {
    const el = document.querySelector(${q(sel)})
    const lazy = [...el.querySelectorAll('img')].filter((i) => i.loading === 'lazy' || !i.complete)
    for (const i of lazy) i.loading = 'eager'
    await Promise.race([Promise.all(lazy.map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 5000))])
    const s = await window.__irSnapshot(el)
    const files = {}
    for (const k in s.files) {
      const f = s.files[k]
      if (f.text !== undefined) files[k] = { text: f.text }
      else { let b = ''; for (let i = 0; i < f.bytes.length; i += 0x8000) b += String.fromCharCode.apply(null, f.bytes.subarray(i, i + 0x8000)); files[k] = { b64: btoa(b) } }
    }
    const r = el.getBoundingClientRect()
    return { text: s.text, files, warnings: s.warnings, nodes: s.nodes, rect: { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height } }
  })()`)
  return r
}

function withReveal(body) {
  const steps = body.steps || []
  if (body.reveal === false || steps.some((s) => s && (s.scroll === 'end' || s.reveal))) return steps
  const i = steps.findIndex((s) => !(s && (s.width || s.height) && Object.keys(s).every((k) => /^(width|height|dpr)$/.test(k))))
  const at = i < 0 ? steps.length : i
  return steps.slice(0, at).concat([{ reveal: true }], steps.slice(at))
}
async function pageViaCdp(cdp, body) {
  const steps = withReveal(body)
  cdp.evals = []
  for (const s of steps) await step(cdp, s)
  await settle(cdp)
  if (cdp.metrics) await setMetrics(cdp, cdp.metrics)
  const hide = steps.filter((s) => s.hide).flatMap((s) => [].concat(s.hide))
  const shots = await canvasShots(cdp).catch(() => 0)
  let page
  try { page = await pageCall(cdp, 'moktPage(' + JSON.stringify({ hide }) + ')') }
  finally { if (shots) await evaluate(cdp, 'document.querySelectorAll("[data-mokt-shot]").forEach((e) => e.removeAttribute("data-mokt-shot"))').catch(() => {}) }
  const got = await moktAssemble(page, async (url) => {
    const { cookies } = await cdp.send('Network.getCookies', { urls: [url] })
    let r
    try { r = await fetch(url, { headers: cookies.length ? { cookie: cookies.map((c) => c.name + '=' + c.value).join('; ') } : {}, signal: AbortSignal.timeout(30000) }) }
    catch (e) {
      const why = ENV.fetchReason(e)
      if (why === 'no response in 30 s') throw new Error(why)
      try { return await browserFetch(cdp, url) } catch (e2) { throw new Error(why + (e2.message ? ' (browser: ' + e2.message + ')' : '')) }
    }
    if (!r.ok) throw new Error('HTTP ' + r.status)
    return { type: r.headers.get('content-type') || '', b64: Buffer.from(await r.arrayBuffer()).toString('base64') }
  }, { version: VERSION, steps, evals: cdp.evals, assets: body.assets, assetsDir: body.assetsDir })
  if (got.report.failed.some((f) => ENV.certProblem(f.reason))) got.report.warnings = (got.report.warnings || []).concat(['files failed on the certificate: ' + ENV.CERT_HINT])
  return got
}
async function browserFetch(cdp, url) {
  const { frameTree } = await cdp.send('Page.getFrameTree')
  const { resource: res } = await cdp.send('Network.loadNetworkResource', { frameId: frameTree.frame.id, url, options: { disableCache: false, includeCredentials: true } }, 30000)
  if (!res.success) throw new Error(res.netErrorName || (res.httpStatusCode ? 'HTTP ' + res.httpStatusCode : 'failed'))
  if (res.httpStatusCode && res.httpStatusCode >= 400) { if (res.stream) await cdp.send('IO.close', { handle: res.stream }).catch(() => {}); throw new Error('HTTP ' + res.httpStatusCode) }
  const parts = []
  for (let i = 0; i < 10000; i++) {
    const r = await cdp.send('IO.read', { handle: res.stream, size: 1 << 20 }, 30000)
    parts.push(r.base64Encoded ? Buffer.from(r.data, 'base64') : Buffer.from(r.data, 'utf8'))
    if (r.eof) break
  }
  await cdp.send('IO.close', { handle: res.stream }).catch(() => {})
  const h = res.headers || {}, type = h['content-type'] || h['Content-Type'] || Object.entries(h).find(([k]) => k.toLowerCase() === 'content-type')?.[1] || ''
  return { type, b64: Buffer.concat(parts).toString('base64') }
}
async function canvasShots(cdp) {
  const list = await evaluate(cdp, `(() => {
    const out = []
    document.querySelectorAll('canvas').forEach((c, i) => {
      const r = c.getBoundingClientRect()
      if (r.width < 40 || r.height < 40 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return
      let blank = true
      try { const b = document.createElement('canvas'); b.width = c.width; b.height = c.height; blank = c.toDataURL() === b.toDataURL() } catch (_e) { return }
      if (!blank) return
      c.setAttribute('data-mokt-ci', i)
      out.push({ i, x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height })
    })
    return out
  })()`)
  if (!list || !list.length) return 0
  for (const c of list.slice(0, 10)) {
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, clip: { x: c.x, y: c.y, width: c.w, height: c.h, scale: 1 } })
    await evaluate(cdp, 'document.querySelector(\'[data-mokt-ci="' + c.i + '"]\').setAttribute("data-mokt-shot", "data:image/png;base64,' + shot.data + '")')
  }
  await evaluate(cdp, 'document.querySelectorAll("[data-mokt-ci]").forEach((e) => e.removeAttribute("data-mokt-ci"))')
  return list.length
}
const DEFAULT_OUT = path.join(os.homedir(), 'Downloads', 'mokt')
const tilde = (p) => p.replace(/^~(?=\/|$)/, os.homedir())
function pageOut(body) {
  return path.resolve(body.out ? tilde(body.out) : path.join(DEFAULT_OUT, '_src-' + safeName(body.name || 'page') + '.html'))
}
function shotOut(body, shot) {
  const base = body.out ? tilde(body.out) : null
  const dir = base ? (/\.html?$/i.test(base) ? path.dirname(base) : base) : DEFAULT_OUT
  const page = base && /\.html?$/i.test(base) ? path.basename(base).replace(/\.html?$/i, '').replace(/^_src-/, '') : safeName(body.name || 'page')
  return path.resolve(dir, '_src-' + page + '-' + safeName(shot) + '.html')
}
function writePage(body, got, ms) {
  const svg = fixSpriteIds(got.html)
  got = Object.assign({}, got, { html: svg.html })
  let file = pageOut(body)
  if (got.report.blocked) file = path.join(path.dirname(file), '_blocked', path.basename(file))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, got.html)
  if (got.files) {
    const dir = path.join(path.dirname(file), body.assetsDir)
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
    for (const f of got.files) fs.writeFileSync(path.join(dir, f.name), Buffer.from(f.b64, 'base64'))
  }
  const files = got.files ? got.files.reduce((n, f) => n + Math.floor(f.b64.length * 3 / 4), 0) : 0
  let network = null
  if (got.network) { network = file.replace(/\.html?$/i, '') + '.network.json'; fs.writeFileSync(network, JSON.stringify(got.network, null, 1) + '\n') }
  const warnings = [...(got.report.warnings || [])]
  if (!body.out) warnings.push('out not given — file saved to ' + file)
  if (svg.clash) warnings.push('SVG sprite files share ids (' + svg.clash.slice(0, 5).join(', ') + ') — icons may show the wrong picture: open the page with open, then page with tab')
  return Object.assign({ path: file, bytes: Buffer.byteLength(got.html) }, files ? { assetsBytes: files } : {}, got.report, svg.renamed ? { svgIds: svg.renamed + ' ids renamed in ' + svg.sprites + ' SVG sprites' } : {}, network ? { network, requests: got.network.length } : {}, { warnings, ms })
}
function moveAssetsDir(html, from, to) {
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return html.replace(new RegExp('(^|["\'(\\s,=])' + esc + '/', 'g'), '$1' + to + '/')
}
const withAssetsDir = (body) => body.assets === 'files' ? Object.assign({}, body, { assetsDir: path.basename(pageOut(body)).replace(/\.html?$/i, '') + '_files' }) : body
const EVAL_MAX = 50 * 1024 * 1024
function evalOut(v) {
  const n = v === undefined ? 0 : Buffer.byteLength(JSON.stringify(v))
  if (n > EVAL_MAX) throw new Error('response is ' + Math.round(n / 1048576) + ' MB — over 50 MB')
  return v === undefined ? null : v
}

function crcTable() { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0 } return t }
const CRC = crcTable()
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0 }
function zip(files) {
  const parts = [], central = []; let off = 0
  for (const f of files) {
    const name = Buffer.from(f.name), data = f.data, crc = crc32(data)
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26)
    parts.push(lh, name, data)
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0x0800, 8); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(off, 42)
    central.push(cd, name); off += 30 + name.length + data.length
  }
  const cds = central.reduce((n, b) => n + b.length, 0), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cds, 12); end.writeUInt32LE(off, 16)
  return Buffer.concat([...parts, ...central, end])
}

const SCAN_JS = fs.readFileSync(path.join(__dirname, 'lib/scan.js'), 'utf8') + '\nirScan()'

const conns = new Map()
async function tabConn(t) {
  let c = conns.get(t.id)
  if (!c || c.closed) {
    c = await openTab(t.webSocketDebuggerUrl); conns.set(t.id, c)
    await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {})
  }
  c.evals = undefined; c.metrics = null; c.frozen = false
  return c
}
async function setMetrics(cdp, m) {
  const key = JSON.stringify(m)
  if (cdp.appliedMetrics === key) return false
  await cdp.send('Emulation.setDeviceMetricsOverride', m); cdp.appliedMetrics = key
  return true
}
const hung = new Set()
const HUNG = 'the tab is stuck: a script on it never ends, and it could not be stopped. Close it (close) and open the page again'
const alive = (cdp) => cdp.send('Runtime.evaluate', { expression: '1' }, 2000).then(() => true, () => false)
async function unstick(cdp, id, e) {
  if (!/^(Runtime|Input|DOM|Page)\.\w+: no response in/.test(e.message)) return e
  if (await alive(cdp)) return new Error(e.message + '. The page itself is fine: what the script waited for never came. Split it into shorter commands')
  await cdp.send('Runtime.terminateExecution', {}, 3000).catch(() => {})
  if (await alive(cdp) || await alive(cdp)) return new Error(e.message + '. The script kept the page busy (an endless loop?), so Mokt stopped it. The tab works again, its state is kept')
  hung.add(id)
  return new Error(e.message + '. ' + HUNG)
}
function dropConn(id) { hung.delete(id); const c = conns.get(id); conns.delete(id); if (c) c.close() }

async function openTab(wsUrl) {
  const cdp = await connect(wsUrl)
  await cdp.send('Page.enable'); await cdp.send('Runtime.enable'); await cdp.send('Network.enable')
  await cdp.send('Runtime.addBinding', { name: 'irFetch' })
  cdp.on(async (m) => {
    if (m.method !== 'Runtime.bindingCalled' || m.params.name !== 'irFetch') return
    const { id, url } = JSON.parse(m.params.payload)
    let b64 = null, type = ''
    try {
      const { cookies } = await cdp.send('Network.getCookies', { urls: [url] })
      const r = await fetch(url, { headers: cookies.length ? { cookie: cookies.map((c) => c.name + '=' + c.value).join('; ') } : {} })
      if (r.ok) { b64 = Buffer.from(await r.arrayBuffer()).toString('base64'); type = r.headers.get('content-type') || '' }
    } catch (_e) {}
    await cdp.send('Runtime.evaluate', { expression: 'window.__irFetchDone(' + id + ',' + JSON.stringify(b64) + ',' + JSON.stringify(type) + ')' }).catch(() => {})
  })
  return cdp
}

function writeState(out, name, r, shotB64, rect, ms) {
  const dir = path.join(out, name), assets = path.join(dir, 'figma-assets')
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(assets, { recursive: true })
  fs.writeFileSync(path.join(dir, 'dump.txt'), r.text)
  const zfiles = [{ name: 'dump.txt', data: Buffer.from(r.text) }]
  for (const k in r.files) {
    const safe = path.basename(k)
    const data = r.files[k].text !== undefined ? Buffer.from(r.files[k].text) : Buffer.from(r.files[k].b64, 'base64')
    fs.writeFileSync(path.join(assets, safe), data); zfiles.push({ name: 'figma-assets/' + safe, data })
  }
  fs.writeFileSync(path.join(out, name + '.zip'), zip(zfiles))
  if (shotB64) fs.writeFileSync(path.join(dir, 'shot.png'), Buffer.from(shotB64, 'base64'))
  if (r.warnings.length) fs.writeFileSync(path.join(dir, 'warnings.txt'), r.warnings.join('\n') + '\n')
  return name + ' · ' + r.nodes + ' nodes · ' + Object.keys(r.files).length + ' assets · ' + Math.round(rect.w) + '×' + Math.round(rect.h)
    + (r.warnings.length ? ' · warnings ' + r.warnings.length : '') + (shotB64 ? '' : ' · no screenshot') + ' · ' + ms + ' ms · ' + path.resolve(dir)
}
const safeName = (n) => String(n || 'state').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'state'

async function runStates(cdp, plan, out, log) {
  fs.mkdirSync(out, { recursive: true })
  const index = []
  for (const st of plan.states) {
    const name = safeName(st.name)
    const t0 = Date.now()
    try {
      if (!st.keep && (plan.url || st.url)) await goto(cdp, new URL(st.url || '', plan.url || await evaluate(cdp, 'location.href')).href)
      for (const s of st.steps || []) await step(cdp, s)
      await settle(cdp)
      const r = await capture(cdp, st.select)
      const clip = { x: r.rect.x, y: r.rect.y, width: Math.max(1, r.rect.w), height: Math.max(1, r.rect.h), scale: 1 }
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: await beyondWindow(cdp, clip), clip })
      index.push(writeState(out, name, r, shot.data, r.rect, Date.now() - t0))
    } catch (e) {
      index.push(name + ' · ERROR: ' + e.message)
    }
    if (log) log(index[index.length - 1])
  }
  fs.appendFileSync(path.join(out, 'index.txt'), index.join('\n') + '\n')
  return index
}

async function once() {
  const chrome = await launch(HEADFUL)
  const cdp = await openTab((await pages(chrome.port))[0].webSocketDebuggerUrl)
  try {
    const W = plan.width || 1440, H = plan.height || 900
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: plan.scale || 2, mobile: false })
    if (plan.scan) {
      await goto(cdp, plan.url)
      for (const s of plan.steps) await step(cdp, s)
      console.log(JSON.stringify(await evaluate(cdp, SCAN_JS), null, 1))
      return
    }
    await runStates(cdp, plan, OUT, console.log)
  } finally {
    cdp.close(); chrome.proc.kill()
    if (chrome.temp) { await sleep(300); fs.rmSync(chrome.dir, { recursive: true, force: true }) }
  }
}

function wsAccept(req, socket, onMessage, onClose) {
  const key = req.headers['sec-websocket-key']
  const accept = require('crypto').createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n')
  socket.setNoDelay(true)
  let bufs = [], have = 0, parts = []
  const frame = (op, data) => {
    const len = data.length
    const head = len < 126 ? Buffer.from([0x80 | op, len]) : len < 65536 ? Buffer.from([0x80 | op, 126, len >> 8, len & 255]) : (() => { const h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); return h })()
    socket.write(Buffer.concat([head, data]))
  }
  socket.on('data', (chunk) => {
    bufs.push(chunk); have += chunk.length
    for (;;) {
      if (have < 2) return
      if (bufs[0].length < 14 && bufs.length > 1) bufs = [Buffer.concat(bufs)]
      const h = bufs[0]
      const fin = h[0] & 0x80, op = h[0] & 0x0f, masked = h[1] & 0x80
      let len = h[1] & 0x7f, off = 2
      if (len === 126) { if (h.length < 4) return; len = h.readUInt16BE(2); off = 4 }
      else if (len === 127) { if (h.length < 10) return; len = Number(h.readBigUInt64BE(2)); off = 10 }
      if (masked) off += 4
      if (have < off + len) return
      const buf = bufs.length === 1 ? bufs[0] : Buffer.concat(bufs)
      const mask = masked ? buf.subarray(off - 4, off) : null
      const data = Buffer.from(buf.subarray(off, off + len))
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3]
      const rest = buf.subarray(off + len)
      bufs = rest.length ? [rest] : []; have = rest.length
      if (op === 8) { socket.end(); return }
      if (op === 9) { frame(10, data); continue }
      if (op === 1 || op === 2 || op === 0) {
        parts.push(data)
        if (fin) { const msg = Buffer.concat(parts).toString('utf8'); parts = []; onMessage(msg) }
      }
    }
  })
  socket.on('close', onClose); socket.on('error', () => {})
  return { send: (text) => frame(1, Buffer.from(text)), close: () => socket.end() }
}

async function serve() {
  const http = require('http')
  let chrome = BRIDGE_MODE ? null : await launch(!HEADLESS)
  let busy = Promise.resolve()
  const IDLE_MIN = IDLE_FLAG !== null ? +IDLE_FLAG : +(process.env.MOKT_IDLE_EXIT || 20)
  let lastWork = Date.now(), tabsSeen = '', inflight = 0
  const touch = () => { lastWork = Date.now() }
  if (!BATCH && !BRIDGE_MODE && IDLE_MIN > 0) setInterval(async () => {
    if (inflight) return touch()
    if (chrome && chrome.alive()) { try { const t = JSON.stringify((await pages(chrome.port)).map((p) => p.url)); if (t !== tabsSeen) { tabsSeen = t; touch() } } catch (_e) {  } }
    if (Date.now() - lastWork > IDLE_MIN * 60000) { say('idle for ' + IDLE_MIN + ' min — shutting down (Chrome too); the next Mokt command starts it again'); if (chrome) chrome.proc.kill(); process.exit(0) }
  }, Math.min(60000, IDLE_MIN * 60000 / 4)).unref()
  const say = (t) => console.log(new Date().toTimeString().slice(0, 8) + ' ' + t)

  let ext = null, seq = 0, extVersion = ''
  const waiting = new Map()
  function extCall(route, body, ms = 300000) {
    if (!ext) throw new Error('Mokt extension not connected: open your Chrome with the Mokt extension (it reconnects every 30 s)')
    return new Promise((res, rej) => {
      const id = ++seq
      const timer = setTimeout(() => { waiting.delete(id); rej(new Error(route + ': the extension did not respond in ' + ms / 1000 + ' s')) }, ms)
      waiting.set(id, { res: (v) => { clearTimeout(timer); res(v) }, rej: (e) => { clearTimeout(timer); rej(e) } })
      ext.send(JSON.stringify({ id, route, body }))
    })
  }
  setInterval(() => { if (ext) ext.send('{"type":"ping"}') }, 20000)

  async function tab(want, fresh, id) {
    if (!chrome.alive()) { say('Chrome was closed — starting it again'); chrome = await launch(!HEADLESS) }
    if (fresh) {
      const t = await (await fetch('http://127.0.0.1:' + chrome.port + '/json/new?about:blank', { method: 'PUT' })).json()
      return { t, fresh: true }
    }
    const list = await pages(chrome.port)
    const t = id ? list.find((p) => p.id === String(id)) : want ? list.find((p) => p.url.includes(want)) : list[0]
    if (!t) throw new Error(id ? 'no tab ' + id + ' (closed? Mokt closes its Chrome after ' + IDLE_MIN + ' min idle — open it again: open)' : want ? 'no tab matching "' + want + '"' : 'no open tabs')
    return { t }
  }
  async function viaChrome(route, body) {
    if (route === '/tabs') return (await pages(chrome.port)).map((p) => ({ id: p.id, url: p.url, title: p.title }))
    if (route === '/open') {
      const { t } = await tab(null, true)
      const cdp = await tabConn(t)
      await goto(cdp, body.url); return { tabId: t.id, url: await evaluate(cdp, 'location.href') }
    }
    if (route === '/freeze') return { on: !!body.on, note: 'Mokt\'s own Chrome: a separate freeze is not needed and does not persist between commands — put {"freeze": true} in the steps of the command that captures (animations pause)' }
    if (route === '/close') {
      const { t } = await tab(body.tab, false, body.tabId)
      dropConn(t.id)
      await fetch('http://127.0.0.1:' + chrome.port + '/json/close/' + t.id).catch(() => {})
      return { closed: t.id }
    }
    const scenario = (route === '/capture' && body.states && body.url) || (route === '/page' && body.url)
    const { t, fresh } = await tab(body.tab, scenario, body.tabId)
    const cdp = await tabConn(t)
    if (hung.has(t.id)) { if (await alive(cdp)) hung.delete(t.id); else throw new Error(HUNG) }
    const back = fresh ? (await pages(chrome.port)).find((p) => p.id !== t.id) : null
    try {
      if (body.width) await setMetrics(cdp, { width: body.width, height: body.height || 900, deviceScaleFactor: body.dpr || 1, mobile: false })
      if (route === '/goto') { await goto(cdp, body.url); return { url: await evaluate(cdp, 'location.href') } }
      if (route === '/eval') {
        if (body.listeners) await markListeners(cdp).catch(() => {})
        try { return evalOut(await withClosed(cdp, body.closed, () => evalRepl(cdp, body.js || body.eval || ''))) }
        finally {
          if (body.listeners) await evaluate(cdp, UNMARK_LISTENERS).catch(() => {})
        }
      }
      if (route === '/steps') {
        if (body.url) await goto(cdp, body.url)
        const trace = []
        for (const s of body.steps || []) { const t0 = Date.now(); await step(cdp, s); trace.push(Date.now() - t0) }
        if (body.settle !== false) await settle(cdp)
        return { url: await evaluate(cdp, 'location.href'), title: await evaluate(cdp, 'document.title'), evals: cdp.evals, trace, warnings: cdp.warnings }
      }
      if (route === '/try') {
        if (body.url) await goto(cdp, body.url)
        for (const s of body.steps || []) await step(cdp, s)
        await settle(cdp)
        if (cdp.metrics) await setMetrics(cdp, cdp.metrics)
        const info = await evalRepl(cdp, body.prep || 'null')
        try {
          const dpr = await evaluate(cdp, 'devicePixelRatio'), c = info && info.clip
          const beyond = await beyondWindow(cdp, c)
          const cap = async () => (await cdp.send('Page.captureScreenshot', Object.assign({ format: 'png', captureBeyondViewport: beyond, fromSurface: true },
            c ? { clip: { x: c.x, y: c.y, width: c.width, height: c.height, scale: (body.scale || dpr) / dpr } } : {}))).data
          let r = null
          for (let i = 1; i <= 6; i++) {
            const n0 = await evaluate(cdp, 'window.__mgTry.n')
            const before = await cap()
            await evaluate(cdp, 'window.__mgTry.on()')
            const after = await cap()
            await evaluate(cdp, 'window.__mgTry.off()')
            r = { before, after, info, dpr: body.scale || dpr, tries: i, same: n0 === await evaluate(cdp, 'window.__mgTry.n') }
            if (r.same) break
          }
          return r
        } finally { await evaluate(cdp, 'window.__mgTry && window.__mgTry.done(), window.__mgShotUndo && window.__mgShotUndo()').catch(() => {}) }
      }
      if (route === '/shot') {
        if (body.url) await goto(cdp, body.url)
        for (const s of body.steps || []) await step(cdp, s)
        if (!body.quick) await settle(cdp)
        if (cdp.metrics) await setMetrics(cdp, cdp.metrics)
        const info = await evalRepl(cdp, body.prep || 'null')
        try {
          const dpr = await evaluate(cdp, 'devicePixelRatio'), c = info && info.clip
          const beyond = await beyondWindow(cdp, c)
          const shot = await cdp.send('Page.captureScreenshot', Object.assign({ format: 'png', captureBeyondViewport: beyond, fromSurface: true },
            c ? { clip: { x: c.x, y: c.y, width: c.width, height: c.height, scale: (body.scale || dpr) / dpr } } : {}))
          return { png: shot.data, info, dpr: body.scale || dpr }
        } finally { await evaluate(cdp, 'window.__mgShotUndo && window.__mgShotUndo()').catch(() => {}) }
      }
      if (route === '/page') {
        const t0 = Date.now()
        if (body.url) await goto(cdp, body.url)
        body = withAssetsDir(body)
        return writePage(body, await pageViaCdp(cdp, body), Date.now() - t0)
      }
      if (route === '/scan') {
        if (body.url) await goto(cdp, body.url)
        for (const s of body.steps || []) await step(cdp, s)
        return await evaluate(cdp, SCAN_JS)
      }
      if (route === '/capture') {
        const plan = body.states ? body : { url: body.url, states: [{ name: body.name || 'state', select: body.select, steps: body.steps || [], keep: !body.url }] }
        return await runStates(cdp, plan, path.resolve(body.out || OUT), say)
      }
      throw new Error('unknown command: ' + route)
    } catch (e) { throw await unstick(cdp, t.id, e) }
    finally {
      if (cdp.frozen) await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 }).catch(() => {})
      if (fresh) dropConn(t.id)
      if (fresh) {
        await fetch('http://127.0.0.1:' + chrome.port + '/json/close/' + t.id).catch(() => {})
        if (back) await fetch('http://127.0.0.1:' + chrome.port + '/json/activate/' + back.id).catch(() => {})
      }
    }
  }
  async function viaExtension(route, body) {
    const t0 = Date.now()
    if (route === '/page') body = withAssetsDir(body)
    const r = await extCall(route, body, route === '/page' ? 900000 : undefined)
    if (route === '/page' && r.shots) {
      const shots = r.shots.map((sh) => {
        if (!sh.ok) { say('/page · ' + sh.name + ' · ERROR: ' + sh.error); return { name: sh.name, ok: false, error: sh.error, ms: sh.ms } }
        const b = Object.assign({}, body, { out: shotOut(body, sh.name) })
        if (body.assets === 'files') {
          b.assetsDir = path.basename(b.out).replace(/\.html?$/i, '') + '_files'
          if (sh.got.files && body.assetsDir !== b.assetsDir) sh.got.html = moveAssetsDir(sh.got.html, body.assetsDir, b.assetsDir)
        }
        const rep = writePage(b, sh.got, sh.ms)
        if (!body.out) rep.warnings.push('out not given — file saved to ' + rep.path)
        say('/page · ' + sh.name + ' · ' + rep.path + ' · ' + Math.round(rep.bytes / 1024) + ' KB · build ' + (rep.build || '—') + (rep.requests !== undefined ? ' · requests ' + rep.requests : '') + (rep.blocked ? ' · BLOCKED: ' + rep.blocked : ''))
        return Object.assign({ name: sh.name, ok: !rep.blocked }, rep)
      })
      return { shots }
    }
    if (route === '/page') {
      const rep = writePage(body, r, Date.now() - t0)
      say('/page · ' + rep.path + ' · ' + Math.round(rep.bytes / 1024) + ' KB · CSS rules ' + rep.cssRules + ' · resources ' + rep.resources + (rep.failed.length ? ' · failed to load ' + rep.failed.length : '') + (rep.blocked ? ' · BLOCKED: ' + rep.blocked : ''))
      return rep
    }
    if (route === '/eval') return evalOut(r)
    if (route === '/duo') {
      const dir = path.resolve(body.out ? tilde(body.out) : DEFAULT_OUT, safeName(body.name || 'duo'))
      fs.mkdirSync(dir, { recursive: true })
      for (const f in r.files) fs.writeFileSync(path.join(dir, f), Buffer.from(r.files[f], 'base64'))
      const L = r.layout
      say('/duo · ' + dir + ' · screen ' + L.screen.w + '×' + L.screen.h + ' @' + L.scale + 'x · targets ' + L.targets.length + (L.dim.length ? ' · dim ' + L.dim[0].color : ' · no dim'))
      return { dir, files: Object.keys(r.files), screen: L.screen, scale: L.scale, modal: L.modal, dim: L.dim, targets: L.targets.length, warnings: body.out ? [] : ['out not given — files saved to ' + dir] }
    }
    if (route !== '/capture') return r
    const out = path.resolve(body.out || OUT)
    fs.mkdirSync(out, { recursive: true })
    const index = r.states.map((st) => {
      const line = st.ok ? writeState(out, safeName(st.name), st.result, st.shot, st.result.view, st.ms) : safeName(st.name) + ' · ERROR: ' + st.error
      say(line); return line
    })
    fs.appendFileSync(path.join(out, 'index.txt'), index.join('\n') + '\n')
    return index
  }
  async function handle(route, body) {
    if (route === '/stop') { setTimeout(() => { if (chrome) chrome.proc.kill(); process.exit(0) }, 100); return 'stopped' }
    if (route === '/info') return { mode: BRIDGE_MODE ? 'bridge' : 'serve', version: VERSION, extension: BRIDGE_MODE ? (ext ? extVersion || 'connected' : null) : undefined, pid: process.pid, argv: process.argv.slice(1), cwd: process.cwd() }
    return BRIDGE_MODE ? viaExtension(route, body) : viaChrome(route, body)
  }

  const trusted = (req) => {
    const h = req.headers
    const hostOk = new RegExp('^(127\\.0\\.0\\.1|localhost):' + PORT + '$').test(h.host || '')
    return hostOk && !h.origin && !h['sec-fetch-site']
  }
  const TOKEN = httpToken.ensure()
  const queued = (route, body) => { const p = busy.then(() => handle(route, body)); busy = p.catch(() => {}); return p }
  const server = http.createServer((req, res) => {
    const route = req.url.split('?')[0]
    if (route !== '/info') touch()
    if (!trusted(req)) { res.writeHead(403); res.end('{"error":"request from a browser page rejected"}\n'); return }
    const ch = req.headers[httpToken.CHALLENGE]
    if (route === '/info' && !req.headers[httpToken.HEADER] && typeof ch === 'string' && /^[0-9a-f]{16,128}$/.test(ch)) {
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ proof: httpToken.proof(TOKEN, ch) }) + '\n'); return
    }
    if (!httpToken.ok(req.headers[httpToken.HEADER], TOKEN)) { res.writeHead(401); res.end('{"error":"no Mokt token: send header X-Mokt-Token with the contents of ~/.mokt/http-token. Mokt MCP does it itself — if you see this from Mokt MCP, restart the MCP server (an older one is still running)"}\n'); return }
    if (req.method !== 'POST' && route !== '/tabs') { res.writeHead(405); res.end('{"error":"commands are POST (curl -d …), except /tabs"}\n'); return }
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      ;(async () => {
        try {
          const body = raw.trim() ? JSON.parse(raw) : {}
          if (route !== '/tabs') say(route + ' ' + quiet(body).slice(0, 120))
          inflight++
          let out
          try { out = await queued(route, body) } finally { inflight--; touch() }
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(out, null, 1) + '\n')
        } catch (e) {
          say('error: ' + e.message)
          res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: e.message }) + '\n')
        }
      })()
    })
  })
  server.on('upgrade', (req, socket) => {
    const o = req.headers.origin || ''
    if (req.url !== '/ext' || !o.startsWith('chrome-extension://') || !BRIDGE_MODE) { socket.destroy(); return }
    const mine = crypto.randomBytes(16).toString('hex')
    let version = '', authed = false
    const conn = wsAccept(req, socket, (msg) => {
      const m = JSON.parse(msg)
      if (!authed) {
        if (m.type === 'hello' && m.nonce) { version = m.version; conn.send(JSON.stringify({ type: 'auth', mac: hmac('srv:' + m.nonce), nonce: mine })); return }
        if (m.type === 'auth' && m.mac === hmac('ext:' + mine)) {
          authed = true
          if (ext) ext.close()
          ext = conn; extVersion = version
          say('Mokt ' + version + ' connected')
          try { fs.writeFileSync(path.join(path.dirname(KEY_FILE), 'mode'), 'bridge\n', { mode: 0o600 }) } catch (_e) {  }
          return
        }
        say('Mokt failed the key check — disconnecting'); conn.close(); return
      }
      if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.ok ? w.res(m.result) : w.rej(new Error(m.error)) }
    }, () => { if (ext === conn) { ext = null; say('Mokt disconnected') } })
  })
  if (BRIDGE_MODE) fs.watchFile(KEY_FILE, { interval: 1000 }, () => {
    let k = ''; try { k = fs.readFileSync(KEY_FILE, 'utf8').trim() } catch (_e) { return }
    if (!k || k === KEY) return
    KEY = k
    say('bridge key changed — the old key no longer works; paste the new one into the Mokt options')
    if (ext) { const c = ext; ext = null; c.close(); say('Mokt disconnected — it had the old key') }
  })
  server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? 'port ' + PORT + ' is busy — is ir-capture already running? curl localhost:' + PORT + '/tabs' : e.message); if (chrome) chrome.proc.kill(); process.exit(1) })
  server.listen(PORT, '127.0.0.1', () => {
    if (BRIDGE_MODE) {
      say('ir-capture --bridge is waiting for commands on http://127.0.0.1:' + PORT + ' · captures go to ' + path.resolve(OUT))
      say('not starting Chrome: commands run through the Mokt extension in your own Chrome — it connects by itself within 30 s')
      const shown = process.stdout.isTTY ? KEY : 'not shown here, it is in ~/.mokt/bridge-key'
      say('bridge key: ' + shown + (KEY_NEW ? '  ← new: paste it once into the Mokt options (right-click the icon → Options)' : '  (same as in the Mokt options)'))
    } else {
      say('ir-capture is waiting for commands on http://127.0.0.1:' + PORT + ' · profile ' + chrome.dir + ' · captures go to ' + path.resolve(OUT))
      say('browse sites in the open Chrome window; to stop — Ctrl+C or curl -X POST -H "X-Mokt-Token: $(cat ~/.mokt/http-token)" localhost:' + PORT + '/stop')
    }
    if (BATCH) (async () => {
      if (BRIDGE_MODE) {
        for (let i = 0; i < 90 && !ext; i++) await sleep(1000)
        if (!ext) throw new Error('Mokt extension did not connect in 90 s: is your Chrome with the extension open?')
      }
      await runBatch(queued)
    })().catch((e) => console.error('ir-capture:', e.message)).finally(() => { if (chrome) chrome.proc.kill(); process.exit(0) })
  })
  process.on('exit', () => { if (chrome) try { chrome.proc.kill() } catch (_e) {  } })
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { if (chrome) chrome.proc.kill(); process.exit(0) })
}

async function runBatch(call) {
  const out = path.resolve(OUT), list = Array.isArray(BATCH) ? BATCH : BATCH.pages
  if (!Array.isArray(list)) throw new Error('pages.json: expected an array of { name, url, steps } or { pause, assets, pages: [...] }')
  const common = Array.isArray(BATCH) ? {} : BATCH
  const pause = PAUSE !== null ? +PAUSE : common.pause !== undefined ? +common.pause : 30
  fs.mkdirSync(out, { recursive: true })
  console.log(list.length + ' pages, pause between them ' + pause + ' s' + (pause ? '' : ' — careful, Cloudflare'))
  const report = []
  let stop = null
  for (const [i, p] of list.entries()) {
    const name = safeName(p.name)
    if (stop) { report.push({ name, url: p.url, ok: false, skipped: true, error: 'batch stopped: ' + stop }); continue }
    if (i && pause) await sleep(pause * 1000)
    try {
      const body = Object.assign({}, common.assets ? { assets: common.assets } : {}, common.network ? { network: common.network } : {}, p, { name, steps: p.steps || [], out: path.join(out, '_src-' + name + '.html') })
      delete body.pages; delete body.pause
      if (p.shots) {
        const r = await call('/page', body)
        for (const sh of r.shots) {
          report.push(Object.assign({ page: name }, sh))
          console.log(name + '-' + sh.name + ' · ' + (sh.ok ? Math.round(sh.bytes / 1024) + ' KB · build ' + (sh.build || '—') + (sh.requests !== undefined ? ' · requests ' + sh.requests : '') : (sh.blocked ? 'BLOCKED: ' + sh.blocked : 'ERROR: ' + sh.error)))
          if (sh.blocked && !stop) stop = name + '-' + sh.name + ' — blocked page "' + sh.blocked + '"'
        }
        const builds = [...new Set(r.shots.filter((x) => x.ok).map((x) => x.build))]
        if (builds.length > 1) console.log(name + ' · WARNING: different site builds in one series — ' + builds.join(', '))
        continue
      }
      const r = await call('/page', body)
      report.push(Object.assign({ name, ok: !r.blocked }, r))
      if (r.blocked) { stop = name + ' — blocked page "' + r.blocked + '"'; console.log(name + ' · BLOCKED: ' + r.blocked + ' → ' + r.path + '\nbatch stopped: wait 10–15 minutes and capture the rest'); continue }
      console.log(name + ' · ' + Math.round(r.bytes / 1024) + ' KB' + (r.assetsBytes ? ' + files ' + Math.round(r.assetsBytes / 1048576) + ' MB' : '') + ' · CSS rules ' + r.cssRules + ' · resources ' + r.resources + (r.failed.length ? ' · failed to load ' + r.failed.length : '') + ' · ' + r.viewport + ' · ' + r.ms + ' ms')
    } catch (e) {
      report.push({ name, url: p.url, ok: false, error: e.message })
      console.log(name + ' · ERROR: ' + e.message)
    }
  }
  fs.writeFileSync(path.join(out, 'pages-report.json'), JSON.stringify(report, null, 1) + '\n')
  console.log('report: ' + path.join(out, 'pages-report.json'))
  return report
}
async function batchViaRunning() {
  const who = await httpToken.verify('http://127.0.0.1:' + PORT)
  if (who === 'down') return false
  if (who === 'old') throw new Error('an older ir-capture is running on ' + PORT + ' — stop it (Ctrl+C in its window, or restart your AI app) and run again')
  if (who === 'foreign') throw new Error('port ' + PORT + ' is taken by another program (not Mokt) — close it or use --port')
  console.log('ir-capture is already running on ' + PORT + ' — running the batch through it')
  await runBatch(async (route, body) => {
    const r = await fetch('http://127.0.0.1:' + PORT + route, { method: 'POST', headers: httpToken.headers(), body: JSON.stringify(body), redirect: 'error' })
    const j = await r.json()
    if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status)
    return j
  })
  return true
}

;(SERVE ? (BATCH ? batchViaRunning().then((done) => done || serve()) : serve()) : once()).catch((e) => { console.error('ir-capture:', e.message); process.exit(1) })
