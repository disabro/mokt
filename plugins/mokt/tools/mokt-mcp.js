#!/usr/bin/env node
//
// Claude Desktop — claude_desktop_config.json:
//
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), { spawn, execFileSync } = require('child_process')
const { pathToFileURL } = require('node:url')
const journalCall = new (require('node:async_hooks').AsyncLocalStorage)()
const { risky, probeRisk, stop: STOP, checkStep } = require('./lib/irreversible.js')
const { pageSpec, pageExtract, pageCanvasMark } = require('./lib/inspect.js')
const { safeBlock } = require('./lib/safe-html.js')
const findText = require('./lib/find-text.js')
const { pageHotspots, pageProbeRest, pageProbeMark, pageProbeDiff, pageProbeDone } = require('./lib/hotspots.js')
const { pageLossTag, pageLossCheck } = require('./lib/losses.js')
const { pageStateTargets, pageStateMark, pageStateDiff, pageStateQuiet, pageStateDone, pageSource, canvasRules } = require('./lib/states.js')
const { liveHtml } = require('./lib/live-copy.js')
const { pageUseMark, pageUseDone } = require('./lib/svg-ids.js')
const { pageScrollSave, pageScrollBack } = require('./lib/scroll.js')
const { pageMotion } = require('./lib/motion.js')
const scrollStyles = require('./lib/scroll-styles.js'), lean = require('./lib/lean.js')
const SCROLL_NOTE = 'fixed header: its look on scroll not measured — scroll:true measures it (scrolls the page)'
const httpToken = require('./lib/http-token.js')
try { httpToken.ensure() } catch (_e) {  }
const catalog = require('./lib/tool-catalog.js'), { ANNOTATIONS, CONFIRM, STEPS_FULL, STEPS, TAB, URL_P, OUT_P, GUEST, REVEAL, MOTION, VIEWPORT } = catalog
const snippet = require('./lib/snippet.js')
const refs = require('./lib/refs.js')
const { pair } = require('./lib/pair.js')
const compareMap = require('./lib/compare-map.js')
const transfer = require('./lib/transfer.js')
const { COVERED, MISSED, pageCoverCheck, pageCoverReached } = require('./lib/cover.js')
const similarLib = require('./lib/similar.js')
const { alreadyYours, beforeCopy } = require('./lib/already-yours.js')
const { fixArgs } = require('./lib/aliases.js')
async function copyNote(C, a, r) {
  try {
    const url = a.url || (r && (r.url || (r.results && r.results[0] && r.results[0].url))) || (a.tab != null && await C.call('/eval', { tab: a.tab, js: 'location.href' }))
    const line = url ? await beforeCopy(String(url)) : ''
    return line || ''
  } catch (_e) { return '' }
}
const { pageInjection, injectionLine, stringsOf } = require('./lib/injection.js')
const onPage = (fn, arg) => '(' + fn.toString() + ')(' + JSON.stringify(arg) + ')'

const ROOT = path.join(__dirname, '..')
const MANIFEST = path.join(ROOT, 'extension/manifest.json')
const readVer = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).version } catch (_e) { return '?' } }
const diskVersion = () => readVer(path.join(ROOT, 'tools/version.json'))
const extDisk = () => readVer(MANIFEST)
const VERSION = diskVersion()
const env = (k) => process.env['MOKT_' + k]
const toolsetArg = process.argv.indexOf('--toolset', 2)
const toolset = toolsetArg < 0 ? env('TOOLSET') || 'full' : process.argv[toolsetArg + 1]
if (toolset !== 'copy' && toolset !== 'full') {
  console.error('Mokt: expected --toolset copy or --toolset full (MOKT_TOOLSET)')
  process.exit(1)
}
const PORT = +(env('PORT') || 8799)
const GUEST_PORT = +(env('GUEST_PORT') || 8796)
const MODE = env('MODE') || 'auto'
const tilde = (p) => p.replace(/^~(?=\/|$)/, os.homedir())
const OUT = path.resolve(tilde(env('OUT') || path.join(os.homedir(), 'Downloads', 'mokt')))
const PROFILE = tilde(env('PROFILE') || path.join(os.homedir(), '.mokt', 'chrome-profile'))

const log = (...a) => process.stderr.write('[mokt] ' + a.join(' ') + '\n')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const NODE_PROBLEM = require('./lib/env.js').nodeProblem()
if (NODE_PROBLEM) log(NODE_PROBLEM)

function ownCapturePid(port) {
  try {
    const pid = +execFileSync('lsof', ['-nP', '-iTCP:' + port, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).trim().split('\n')[0]
    const [uid, ...args] = execFileSync('ps', ['-o', 'uid=,args=', '-p', String(pid)], { encoding: 'utf8' }).trim().split(/\s+/)
    return pid && +uid === process.getuid() && args.some((x) => /ir-capture\.js$/.test(x)) ? pid : null
  } catch (_e) { return null }
}
const isTabId = (t) => typeof t === 'number' || /^\d+$/.test(t) || /^[0-9A-F]{32}$/i.test(t)
const freePort = () => new Promise((ok, no) => { const s = require('net').createServer().on('error', no).listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)) }) })
class Capture {
  constructor(o) { Object.assign(this, o); this.child = null; this.starting = null; this.infoAt = 0; this.infoV = null }
  get base() { return 'http://127.0.0.1:' + this.port }
  async alive() { try { await fetch(this.base + '/info', { signal: AbortSignal.timeout(3000) }); return true } catch (_e) { return false } }
  async who(fresh) {
    if (!fresh && this.whoV === 'mokt' && Date.now() - this.whoAt < 10000) return 'mokt'
    this.whoV = await httpToken.verify(this.base); this.whoAt = Date.now(); return this.whoV
  }
  async isMokt() { const w = await this.who(true); return w === 'mokt' || w === 'old' }
  async trust() {
    const w = await this.who()
    if (w === 'mokt') return
    if (w === 'old') throw new Error('an older Mokt (ir-capture before 1.1.1) is on port ' + this.port + (ircStuck ? ' and restart could not replace it — the person stops that process and restarts their AI app' : ' — call restart: it stops that process and starts the current one'))
    if (w === 'foreign') throw new Error('port ' + this.port + ' is taken by another program (not Mokt) — close it or set MOKT_PORT to a free port')
    throw new Error('nothing answers on port ' + this.port)
  }
  async stopForeignMokt() {
    const w = await this.who(true)
    if (w === 'down') return
    if (w === 'foreign') throw new Error('port ' + this.port + ' is taken by another program (not Mokt) — close it or set MOKT_PORT to a free port')
    if (w === 'mokt') await fetch(this.base + '/stop', { method: 'POST', headers: httpToken.headers(), redirect: 'error', signal: AbortSignal.timeout(3000) }).catch(() => {})
    else {
      const pid = ownCapturePid(this.port)
      if (!pid) throw new Error('an older Mokt is on port ' + this.port + ' but it is not this user\'s ir-capture — close it by hand')
      try { process.kill(pid) } catch (_e) {  }
    }
    this.whoV = null
    for (let k = 0; k < 25 && await this.alive(); k++) await sleep(200)
  }
  async ensure() {
    if (this.child && await this.alive()) return
    if (!this.own && await this.alive()) {
      const w = await this.who(true)
      if (w === 'mokt' || w === 'old') return
      throw new Error('port ' + this.port + ' is taken by another program (not Mokt) — close it or set MOKT_PORT to a free port')
    }
    if (this.own && !this.child && !this.starting && await this.alive()) {
      if (env('GUEST_PORT')) throw new Error('port ' + this.port + ' (' + this.label + ') is taken by another process — set MOKT_GUEST_PORT to a free port')
      const free = await freePort()
      if (!this.child && !this.starting) this.port = free
    }
    if (this.mode === 'attach') throw new Error('nothing is running at ' + this.base + ' — start node tools/ir-capture.js --serve or --bridge, or remove MOKT_MODE=attach')
    if (!this.starting) this.starting = (async () => {
      const args = [path.join(__dirname, 'ir-capture.js'), this.mode === 'bridge' ? '--bridge' : '--serve', '--port', String(this.port), '--out', OUT]
      if (this.mode !== 'bridge') { args.push('--profile', this.profile); if (this.headless) args.push('--headless') }
      fs.mkdirSync(path.join(os.homedir(), '.mokt'), { recursive: true })
      const logFile = path.join(os.homedir(), '.mokt', 'mcp-capture.log')
      const fd = openLog(logFile), from = fs.fstatSync(fd).size
      log('starting', this.label + ':', args.slice(1).join(' '), '· log', logFile)
      const shared = this.mode === 'bridge'
      const c = this.child = spawn(process.execPath, args, { stdio: ['ignore', fd, fd], detached: shared })
      if (shared) c.unref()
      c.on('exit', (code) => { log('ir-capture (' + this.label + ') exited, code', code); if (this.child === c) this.child = null })
      for (let i = 0; i < 100; i++) {
        if (await this.alive()) { if (shared) this.child = null; return }
        if (!this.child) throw new Error('ir-capture (' + this.label + ') did not start: ' + (logTail(logFile, from) || 'no reason in the log') + ' (log: ' + logFile + ')')
        await sleep(200)
      }
      throw new Error('ir-capture (' + this.label + ') did not answer in 20 s' + (logTail(logFile, from) ? ': ' + logTail(logFile, from) : '') + ' (log: ' + logFile + ')')
    })().finally(() => { this.starting = null })
    await this.starting
  }
  async call(route, body, minutes = 16) {
    await this.ensure()
    if (body && body.tab !== undefined && body.tab !== null && isTabId(body.tab)) body = Object.assign({}, body, { tabId: body.tab, tab: undefined })
    const ctx = journalCall.getStore()
    if (ctx && this.infoV?.mode === 'bridge' && body && !['/info', '/stop', '/reload', '/open', '/journal'].includes(route)
      && !(route === '/page' && body.url)) await this.journalOnce(body)
    await this.trust()
    const r = await fetch(this.base + route, route === '/tabs' ? { headers: httpToken.headers(), redirect: 'error', signal: AbortSignal.timeout(10000) }
      : { method: 'POST', headers: httpToken.headers(), body: JSON.stringify(body || {}), redirect: 'error', signal: AbortSignal.timeout(minutes * 60000) })
    const t = await r.text()
    let v; try { v = JSON.parse(t) } catch (_e) { v = t }
    if (!r.ok) {
      const message = v?.error || 'HTTP ' + r.status + ' ' + t.slice(0, 200)
      const i = message.indexOf(STOP)
      if (ctx?.guard && i >= 0) {
        ctx.stopped = message.slice(i).split('\n')[0]
        throw new Error(ctx.stopped)
      }
      throw new Error(message)
    }
    return v
  }
  async journalOnce(body) {
    const ctx = journalCall.getStore()
    if (!ctx || this.infoV?.mode !== 'bridge') return null
    const key = body.tabId ?? body.tab ?? null
    if (ctx.tabs.has(key)) return null
    ctx.tabs.add(key)
    const j = await this.call('/journal', { tab: body.tab, tabId: body.tabId }).catch(() => null)
    if (j?.summary) ctx.lines.push((ctx.multi ? 'tab ' + j.id + ' · ' : '') + j.summary)
    if (j?.stale && ctx.ref) ctx.lines.push('⚠ the page changed since you looked — check @N with outline')
    handOver(j, ctx.lines)
    return j
  }
  async info() {
    if (Date.now() - this.infoAt < 30000) return this.infoV
    try { this.infoV = await this.call('/info') } catch (_e) { this.infoV = null }
    this.infoAt = Date.now(); return this.infoV
  }
  async isBridge() {
    if (this.child) return this.mode === 'bridge'
    const i = await this.info()
    if (i) return i.mode === 'bridge'
    const t = await this.call('/tabs')
    return Array.isArray(t) && t.some((x) => 'active' in x)
  }
  async stop() {
    const c = this.child
    if (c) {
      if (await this.who(true) === 'mokt') await fetch(this.base + '/stop', { method: 'POST', headers: httpToken.headers(), redirect: 'error', signal: AbortSignal.timeout(2000) }).catch(() => {})
      this.whoV = null
      await Promise.race([new Promise((r) => c.once('exit', r)), sleep(3000)])
      if (this.child) this.child.kill()
    }
    if (this.temp) fs.rmSync(this.profile, { recursive: true, force: true })
  }
}
function openLog(file) {
  const fd = fs.openSync(file, 'a', 0o600)
  try { fs.fchmodSync(fd, 0o600) } catch (_e) {  }
  return fd
}
function logTail(file, from) {
  try {
    const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size, len = Math.min(8000, size - from), b = Buffer.alloc(Math.max(0, len))
    fs.readSync(fd, b, 0, b.length, size - b.length); fs.closeSync(fd)
    const lines = b.toString('utf8').split('\n').map((x) => x.trim()).filter((x) => x && !/^at\s|^node:|^\^|^Node\.js v/.test(x))
    const why = lines.filter((x) => /^ir-capture:|Error/.test(x))
    return (why.length ? why : lines).slice(-2).join(' · ').replace(/^ir-capture:\s*/, '').slice(0, 600)
  } catch (_e) { return '' }
}
const MODE_FILE = path.join(os.homedir(), '.mokt', 'mode')
const remembered = () => { try { return fs.readFileSync(MODE_FILE, 'utf8').trim() === 'bridge' && fs.existsSync(path.join(os.homedir(), '.mokt', 'bridge-key')) } catch (_e) { return false } }
const main = new Capture({ port: PORT, mode: MODE === 'auto' && remembered() ? 'bridge' : MODE, profile: PROFILE, headless: env('HEADLESS') === '1', label: 'main' })
let guestCap = null
const guest = () => guestCap || (guestCap = new Capture({ port: GUEST_PORT, mode: 'serve', own: true, temp: true, headless: true, label: 'guest, signed out',
  profile: fs.mkdtempSync(path.join(os.tmpdir(), 'mokt-guest-')) }))
const cap = (a) => (a && a.guest ? guest() : main)
async function guestTab(a) {
  if (!a || a.guest || !guestCap || !guestCap.child) return false
  const ids = JSON.stringify(a).match(/\b[0-9A-F]{32}\b/gi)
  if (!ids) return false
  const list = await guestCap.call('/tabs').catch(() => [])
  return ids.some((id) => list.some((t) => String(t.id).toLowerCase() === id.toLowerCase()))
}

async function shutdown() {
  await Promise.all([main.mode !== 'bridge' && main.stop(), guestCap && guestCap.stop()].filter(Boolean))
  process.exit(0)
}
process.on('exit', () => { for (const c of [main, guestCap]) if (c && c.child && c.mode !== 'bridge') c.child.kill() })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, shutdown)

const myFiles = [__filename, path.join(__dirname, 'lib/irreversible.js'), path.join(__dirname, 'lib/outline.js'), path.join(__dirname, 'lib/inspect.js'), path.join(__dirname, 'lib/font-name.js'), path.join(__dirname, 'lib/hotspots.js'), path.join(__dirname, 'lib/losses.js'), path.join(__dirname, 'lib/motion.js'), path.join(__dirname, 'lib/injection.js'), path.join(__dirname, 'lib/find-text.js'), path.join(__dirname, 'lib/refs.js'), path.join(__dirname, 'lib/snippet.js'), path.join(__dirname, 'lib/pair.js')]
const mtimes = () => myFiles.map((f) => { try { return fs.statSync(f).mtimeMs } catch (_e) { return 0 } }).join()
const STARTED = mtimes()
const told = new Set()
let extStuck = null
let ircStuck = null
const older = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let k = 0; k < 3; k++) { if ((x[k] || 0) !== (y[k] || 0)) return (x[k] || 0) < (y[k] || 0) } return false }
async function staleNotes(C) {
  const now = diskVersion(), notes = []
  if (mtimes() !== STARTED || now !== VERSION) notes.push('the Mokt MCP server was updated on disk (' + VERSION + ' → ' + now + '), but the old process is answering: reconnect mokt in /mcp')
  try {
    const i = await C.info()
    if (!i && C.child === null && await C.alive() && await C.isMokt()) notes.push(ircStuck ? 'ir-capture on port ' + C.port + ' is still an older Mokt; restart cannot replace it — the person stops that process and restarts their AI app. Do not call restart for this again'
      : 'ir-capture on port ' + C.port + ' is outdated — restart it: the restart tool')
    if (i && i.version && !i.version.includes('v' + now)) {
      const old = (/v[\d.]+/.exec(i.version) || [i.version])[0]
      notes.push(ircStuck === i.version ? 'ir-capture on port ' + C.port + ' is still ' + old + ' from an older Mokt install; restart cannot replace it — the person stops that process and restarts their AI app. Do not call restart for this again'
        : 'ir-capture on port ' + C.port + ' runs version ' + old + ', disk has v' + now + ' — restart it: the restart tool')
    }
    if (i && i.mode === 'bridge' && typeof i.extension === 'string' && /^\d/.test(i.extension) && older(i.extension, extDisk()) && extStuck !== i.extension) notes.push('the extension in Chrome is ' + i.extension + ', disk has ' + extDisk() + ': the restart tool (or chrome://extensions → Mokt → reload). Everything works on ' + i.extension + ' meanwhile')
    if (i && i.mode === 'serve' && C.port === PORT && C.mode !== 'serve' && fs.existsSync(path.join(os.homedir(), '.mokt', 'bridge-key'))) notes.push('Mokt is running its own Chrome (serve): the person\'s sign-ins and tabs are not here. To use their Chrome: restart {"mode":"bridge"}')
    if (i && i.mode === 'bridge' && i.extension === null) notes.push('the bridge is running, but the Mokt extension is not connected. Ask the person what their Mokt settings page shows (right-click the Mokt icon → Options): the Mokt MCP switch at the bottom may be off (they turn it on), the key may be deleted (call restart {\"mode\":\"bridge\"} — it puts the key on their clipboard), or Chrome is closed (the bridge waits). No Mokt icon at all: ' + STORE + ' → Add to Chrome')
  } catch (_e) {  }
  const fresh = notes.filter((n) => !told.has(n)); fresh.forEach((n) => told.add(n))
  return fresh
}

const { SECRET_JS } = require('./lib/secret.js')
const OUTLINE_JS = SECRET_JS + '\n' + fs.readFileSync(path.join(__dirname, 'lib/outline.js'), 'utf8')
const ACT_STATE_JS = '(() => { ' + SECRET_JS + `
  let n = 0; for (const x of document.querySelectorAll('[data-mg]')) n = Math.max(n, +x.getAttribute('data-mg') || 0)
  const o = {}; for (const e of document.querySelectorAll('button,a[href],[role=button],[role=tab],[role=switch],[role=checkbox],[role=menuitem],[role=option],summary,input,select')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue
    if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    if (!e.hasAttribute('data-mg')) e.setAttribute('data-mg', ++n)
    const t = (e.getAttribute('aria-label') || e.innerText || moktValue(e) || e.title || '').replace(/\\s+/g, ' ').trim().slice(0, 50)
    const st = ['aria-pressed', 'aria-expanded', 'aria-checked', 'aria-selected', 'aria-current'].map((k) => e.getAttribute(k) ? k.slice(5) + '=' + e.getAttribute(k) : '').filter(Boolean)
    const cm = (typeof e.className === 'string' ? e.className : '').match(/(^|\\s)(on|active|selected|current|open|checked)(\\s|$)/); if (cm) st.push(cm[2])
    if (e.disabled) st.push('disabled'); if (e.checked) st.push('checked')
    o[e.getAttribute('data-mg')] = e.tagName.toLowerCase() + ' «' + t + '»' + (st.length ? ' [' + st.join(', ') + ']' : '') + ' @' + e.getAttribute('data-mg') }
  return o })()`
const ACT_MARK_JS = `(() => { const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01 }
  window.__mgProbe = new Set([...(document.body || document.documentElement).querySelectorAll('*')].filter(vis)); window.__mgProbeUrl = location.href; return window.__mgProbe.size })()`
const BUSY_JS = `const BUSY = '[aria-busy="true"],[role=progressbar],progress', LOADING = /^\\s*(loading|загрузка)\\s*(\\.{1,3}|…)?\\s*$/i
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (!e.checkVisibility || e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) }`
const ACT_WATCH_JS = `(() => { ${BUSY_JS}
  const w = window.__mgMut = { first: 0, last: 0, t0: performance.now(), loaders: new Set(), busy0: new Set([...document.querySelectorAll(BUSY)].filter(shown)) }
  window.__mgMutPrev && window.__mgMutPrev.disconnect()
  const ATTR = ['class', 'hidden', 'open', 'data-state', 'aria-expanded', 'aria-hidden', 'aria-pressed', 'aria-checked', 'aria-selected', 'aria-current', 'aria-label', 'aria-busy']
  const real = (r) => r.type === 'childList' ? [...r.addedNodes, ...r.removedNodes].some((n) => n.nodeType === 1 && n.tagName !== 'STYLE' && n.tagName !== 'SCRIPT') : true
  const loader = (n) => { const e = n.nodeType === 1 ? n : n.parentElement; if (e && (n.textContent || '').length < 40 && LOADING.test(n.textContent)) w.loaders.add(e) }
  w.obs = window.__mgMutPrev = new MutationObserver((rs) => { for (const r of rs) for (const n of r.addedNodes || []) loader(n)
    if (!rs.some(real)) return; const t = performance.now(); if (!w.first) w.first = t; w.last = t })
  w.obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ATTR }); return undefined })()`
const ACT_WAIT_JS = (min) => `(async (min) => { const w = window.__mgMut; if (!w) return 0
  ${BUSY_JS}
  const t0 = performance.now(), now = () => performance.now(), st = (window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout
  const tick = () => new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r() } }; requestAnimationFrame(f); st.call(window, f, 50) })
  const quiet = async (from, cap, mn) => { for (let q = 0; (q < 2 || now() - from < mn) && now() - from < cap && !w.leaving;) { const l = w.last; await tick(); q = w.last === l && now() - w.last > 80 ? q + 1 : 0 } }
  const busy = () => [...document.querySelectorAll(BUSY)].filter((e) => shown(e) && !w.busy0.has(e)).concat([...w.loaders].filter((e) => e.isConnected && shown(e)))
  const nav = () => w.link && !w.leaving && location.href === w.url0
  while (!w.first && now() - t0 < 500 && !w.leaving) await tick()
  if (w.first) await quiet(t0, 1500, min)
  let b = []; const was = w.last, wasUrl = location.href
  for (;;) {
    b = busy()
    const navOn = nav() && now() - t0 < 4000
    const busyOn = b.length && now() - t0 < 6000 && (now() - t0 < 3000 || now() - Math.max(w.last, w.t0) < 1000)
    if (w.leaving || (!navOn && !busyOn) || now() - t0 > 8000) break
    await tick()
  }
  if ((w.last !== was || location.href !== wasUrl) && !w.leaving) { const l = now(); await quiet(l, 1500, 0); b = busy() }
  w.obs.disconnect()
  const short = (e) => e.id ? '#' + e.id : e.getAttribute('role') ? e.localName + '[role=' + e.getAttribute('role') + ']' : e.getAttribute('aria-busy') ? e.localName + '[aria-busy]' : e.localName + ' «' + e.textContent.trim().slice(0, 20) + '»'
  return { ms: Math.round(now() - w.t0), busy: b.length && !w.leaving ? short(b[0]) : undefined } })(${min})`
const ACT_READY_JS = `(async () => { const st = (window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout
  for (let i = 0; i < 100 && !(document.body && document.readyState !== 'loading'); i++) await new Promise((r) => st.call(window, r, 100))
  return !!document.body })()`
const ACT_COUNT_JS = (sels) => `(() => { const o = {}; for (const s of ${JSON.stringify(sels)}) { try { const all = [...document.querySelectorAll(s)]
  o[s] = [all.length, all.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }).length] } catch (_e) { o[s] = [0, 0] } } return o })()`
const PAGE_CHANGING = /Illegal invocation|Cannot read properties of null|Execution context was destroyed|Inspected target navigated|Cannot find context|frame was detached|No frame with/i
const ACT_DIFF_JS = '(() => { const newDoc = !window.__mgProbe, d = ' + onPage(pageProbeDiff, { act: true }) + '; return d && typeof d === "object" ? Object.assign(d, { newDoc }) : d })()'
const ACT_MAP_JS = '(() => { ' + OUTLINE_JS + `
  const blocks = []
  const els = [...document.querySelectorAll('[data-mg-appear]')]
  els.sort((a, b) => +a.dataset.mgAppear - +b.dataset.mgAppear)
  for (const e of els) {
    const select = '[data-mg-appear="' + e.dataset.mgAppear + '"]'
    const body = irOutline({ select, max: 60, appeared: true }).split('\\n').slice(1).filter(s => s.trim())
    if (body.length) blocks.push(body.join('\\n'))
    if (blocks.length === 3) break
  }
  return blocks })()`
const RAW = new Set(['tabs', 'rows', 'result', 'log', 'evals', 'value'])
const compact = (v) => {
  const raw = new WeakSet()
  return JSON.stringify(v, function (k, x) {
    if (raw.has(this) || (this === v || this[''] === v) && RAW.has(k)) { if (x && typeof x === 'object') raw.add(x); return x }
    return x === '' || x === null || x === 0 || (Array.isArray(x) && !x.length) ? undefined : x
  })
}
function scanText(r) {
  if (!r || !r.triggers) return compact(r)
  const row = (...xs) => xs.map((x) => (x === null || x === undefined ? '' : String(x))).join(' | ').replace(/( \| )+$/, '')
  return ['page ' + JSON.stringify(r.title) + ' ' + r.url,
    'buttons (selector | text | popup | expanded):', ...r.triggers.map((t) => row(t.sel, t.text, t.popup, t.expanded)),
    r.layers.length ? 'open layers (selector | size | text):' : '', ...r.layers.map((l) => row(l.sel, l.size, l.text)),
    r.fixed.length ? 'fixed (selector | size):' : '', ...r.fixed.map((l) => row(l.sel, l.size)),
  ].filter(Boolean).join('\n')
}
const bare = (n) => (typeof n === 'string' ? n.replace(/(?<=.)(\.mokt)?\.(png|jpe?g|webp|html?|css|txt)$/i, '') : n)
const safe = (n) => String(bare(n) || 'page').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'page'
function liftFailed(reports) {
  const ok = reports.filter((r) => r && Array.isArray(r.failed))
  if (ok.length < 2) return null
  const key = (f) => f.url + ' ' + f.reason
  const common = ok[0].failed.filter((f) => ok.every((r) => r.failed.some((g) => key(g) === key(f))))
  if (!common.length) return null
  const ks = new Set(common.map(key))
  for (const r of ok) r.failed = r.failed.filter((f) => !ks.has(key(f)))
  return common
}

const tabViewport = new Map()
const STORE = 'https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh'

const SIGNIN_JS = "(() => { const v = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }; return [...document.querySelectorAll('input[type=password]')].some(v) || /\\/(log-?in|sign-?in|signin|auth)(\\/|\\?|$)/i.test(location.pathname) })()"

function viewports(a, viaBridge) {
  let v = a.viewport !== undefined ? a.viewport : (a.width ? { width: a.width, height: a.height } : null)
  if (a.tab && v !== null && !Array.isArray(v)) tabViewport.set(String(a.tab), v)
  else if (a.tab && v === null && tabViewport.has(String(a.tab))) v = tabViewport.get(String(a.tab))
  if (v === null) return [viaBridge ? null : { width: 1440, height: 900 }]
  v = [].concat(v).map((x) => (typeof x === 'number' ? { width: x } : x))
  return v.map((x) => ({ width: x.width, height: x.height || 900, dpr: x.dpr }))
}
const sizeStep = (v) => (v ? [Object.assign({ width: v.width, height: v.height }, v.dpr ? { dpr: v.dpr } : {})] : [])
const withW = (out, v, many) => (many && v ? out.replace(/(\.(html?|png))?$/i, (m) => '-w' + v.width + m) : out)

const PICK_JS = (o) => `(async (o) => {
  const norm = (t) => (t || '').replace(/\\s+/g, ' ').trim(), want = norm(o.text), t0 = Date.now(), lim = o.timeout || 5000
  const INT = 'button,a[href],[role=tab],[role=button],[role=menuitem],[role=option],[role=link],[role=checkbox],[role=radio],[role=switch],[role=treeitem],summary,label,[onclick],[tabindex]:not([tabindex="-1"])'
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' }
  const rank = (e) => { const r = e.getAttribute('role'), t = e.tagName.toLowerCase()
    if (o.role && (r === o.role || t === o.role)) return 0
    const side = e.closest('nav,aside,[role=navigation],[role=menubar],header,footer') ? 4 : 0
    return side + (r === 'tab' ? 1 : t === 'button' || r === 'button' ? 2 : 3) }
  const where = (e) => { const l = e.closest('nav,aside,header,footer,main,[role=tablist],[role=dialog],section'); return e.tagName.toLowerCase() + (e.getAttribute('role') ? '[role=' + e.getAttribute('role') + ']' : '') + (l ? ' in ' + l.tagName.toLowerCase() + (l.id ? '#' + l.id : '') : '') }
  for (;;) {
    const scopes = o.within ? [...document.querySelectorAll(o.within)] : [document.body]
    let cands = []
    const hits = new Set()
    for (const scope of scopes) {
      const tw = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const t = norm(n.textContent)
        if (!t || !(want.includes(t) || (o.contains && t.includes(want)))) continue
        let e = n.parentElement
        while (e && e !== scope.parentElement && !(o.contains ? norm(e.innerText).includes(want) : norm(e.innerText) === want)) { if (norm(e.innerText).length > want.length + 40) { e = null; break } e = e.parentElement }
        if (e && vis(e)) hits.add(e.closest(INT) || e)
      }
      for (const e of scope.querySelectorAll('[aria-label],[title]')) if (norm(e.getAttribute('aria-label') || e.getAttribute('title')) === want && vis(e)) hits.add(e.closest(INT) || e)
    }
    cands = [...hits].filter((e) => ![...hits].some((h) => h !== e && e.contains(h) && h.matches(INT)))
    if (cands.length) {
      cands.sort((a, b) => rank(a) - rank(b))
      const best = cands.filter((c) => rank(c) === rank(cands[0]))
      if (best.length > 1 && !o.nth) throw new Error(o.verb + ' "' + want + '": ' + best.length + ' identical matches — ' + best.slice(0, 4).map(where).join('; ') + '. Narrow it with within (where to look), role or nth')
      const el = o.nth ? cands[o.nth - 1] : best[0]
      if (!el) throw new Error(o.verb + ' "' + want + '": nth ' + o.nth + ' — found ' + cands.length)
      for (const x of document.querySelectorAll('[data-mg-pick]')) x.removeAttribute('data-mg-pick')
      el.setAttribute('data-mg-pick', '')
      return undefined
    }
    if (Date.now() - t0 > lim) throw new Error(o.verb + ' "' + want + '": not found in ' + lim / 1000 + ' s' + (o.within ? ' in ' + o.within + (scopes.length ? '' : ' (and ' + o.within + ' itself is missing)') : ''))
    await new Promise((r) => ((window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout).call(window, r, 200))
  }
})(${JSON.stringify(o)})`
const IDLE_JS = (q, lim) => `(async (q, lim) => {
  const t0 = Date.now()
  const wait = (ms) => new Promise((r) => ((window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout).call(window, r, ms))
  while (document.readyState !== 'complete' && Date.now() - t0 < lim) await wait(100)
  let last = Date.now()
  const ob = new PerformanceObserver(() => { last = Date.now() }); ob.observe({ type: 'resource' })
  try { while (Date.now() - last < q && Date.now() - t0 < lim) await wait(100) } finally { ob.disconnect() }
  if (Date.now() - last < q) return (window.__mgIdleMiss = { __idle: false, q, lim })
})(${+q || 500}, ${+lim || 15000})`
const REF = (v) => (typeof v === 'string' && /^@\d+$/.test(v) ? '[data-mg="' + v.slice(1) + '"]' : v)
const wantsReveal = (a) => a.reveal !== false && !(a.steps || []).some((s) => s && (s.scroll === 'end' || s.reveal))
function pageBlockReveal(sel) {
  return (async () => {
    const e = document.querySelector(sel); if (!e) return false
    const el = moktScroller(null), win = el === document.scrollingElement || el === document.documentElement
    const was = new Set(document.getAnimations ? document.getAnimations() : [])
    const r = e.getBoundingClientRect(), base = win ? 0 : el.getBoundingClientRect().top
    const top = el.scrollTop + r.top - base, bottom = top + r.height, h = el.clientHeight
    for (let y = Math.max(0, top - h / 2); ; y += h * 0.8) {
      el.scrollTo({ top: y, behavior: 'instant' }); await moktSleep(200)
      if (y + h >= bottom || el.scrollTop < y - 1) break
    }
    if (el.scrollTop > Math.max(0, top - h / 3)) { el.scrollTo({ top: Math.max(0, top - h / 3), behavior: 'instant' }); await moktSleep(100) }
    for (const a of document.getAnimations ? document.getAnimations() : []) {
      if (was.has(a)) continue
      const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming()
      if (t && isFinite(t.endTime)) try { a.finish() } catch (_e) {  }
    }
    let last = Date.now()
    const mo = new MutationObserver(() => { last = Date.now() })
    mo.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['style', 'class'] })
    const t0 = Date.now()
    while (Date.now() - last < 300 && Date.now() - t0 < 2000) await moktSleep(100)
    mo.disconnect()
    return true
  })()
}
const PAGE_JS = fs.readFileSync(path.join(ROOT, 'extension/src/page.js'), 'utf8')
function guardStep(s, confirmed) {
  const spec = s.click || s.submit
  const pin = !!s.click && !/^\[data-mg(?:-pick|="\d+")\]$/.test(s.click)
  const params = { click: s.click, submit: s.submit, timeout: s.timeout, confirmed, pin }
  const find = typeof spec === 'object' || s.timeout ? ', (() => { ' + PAGE_JS + '\nreturn moktWait })()' : ''
  const js = '(' + checkStep + ')(' + JSON.stringify(params) + ', ' + risky + ', ' + JSON.stringify(STOP) + find + ')'
  if (pin) { s.click = '[data-mg-pick]'; delete s.timeout }
  return { eval: js, pause: 1, checkRef: pin ? undefined : s.click, guard: !confirmed }
}

const topReturn = (js) => {
  if (typeof js !== 'string' || !/\breturn\b/.test(js)) return js
  try { new vm.Script(js.replace(/\bfor\s+await\b/g, 'for').replace(/\bawait\b/g, 'void ')) } catch (e) { if (e.message === 'Illegal return statement') return '(async () => {\n' + js + '\n})()' }
  return js
}
function prepSteps(steps, confirm, said) {
  const ctx = journalCall.getStore()
  const guard = ctx?.guard && confirm !== true
  const out = []
  let frozen = false
  for (const s0 of steps || []) {
    const s = Object.assign({}, s0)
    if (said && s.eval !== undefined) s.said = true
    if (s.freeze !== undefined) frozen = s.freeze !== false
    if (s.eval !== undefined) s.eval = topReturn(s.eval)
    if (frozen && typeof s.eval === 'string' && TIMERS.test(s.eval)) s.eval = liveTimers(s.eval)
    if (s.press && ctx?.guard !== undefined) s.key = s.press
    if (s.idle !== undefined) { out.push({ eval: IDLE_JS(s.idle === true ? 500 : s.idle, s.timeout) }); continue }
    for (const k of ['click', 'hover', 'scroll', 'type', 'wait', 'hide']) if (s[k] !== undefined) s[k] = REF(s[k])
    if (s.expect && s.expect.selector) s.expect = Object.assign({}, s.expect, { selector: REF(s.expect.selector) })
    for (const k of ['click', 'hover']) {
      if (!s[k] || typeof s[k] !== 'object') continue
      if (s[k].ref) s[k] = REF('@' + s[k].ref)
      if (!s[k].text || s[k].selector) continue
      const c = s[k]
      out.push({ eval: PICK_JS({ verb: k, text: c.text, within: REF(c.within), role: c.role, nth: c.nth, contains: c.contains, timeout: c.timeout || s.timeout }) })
      s[k] = '[data-mg-pick]'
    }
    if (s.submit && ctx?.guard !== undefined) {
      s.submit = REF(s.submit)
      out.push(guardStep(s, !guard))
      continue
    }
    if (guard && (s.click || /(?:^|\+)Enter$/i.test(s.key))) out.push(guardStep(s, false))
    out.push(s)
  }
  return out
}

const SHOT_PREP = (o) => `(async (o) => {
  const r1 = (v) => Math.round(v * 10) / 10
  const seen = (x) => { const q = x.getBoundingClientRect(); return Math.max(0, Math.min(q.right, innerWidth) - Math.max(q.left, 0)) * Math.max(0, Math.min(q.bottom, innerHeight) - Math.max(q.top, 0)) }
  const pick = (s) => { const all = [...document.querySelectorAll(s)]; return all.length > 1 ? all.reduce((p, q) => (seen(q) > seen(p) ? q : p)) : all[0] }
  const need = (s, what) => { const e = pick(s); if (!e) throw new Error('shot: no ' + what + ' «' + s + '»'); return e }
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height } }
  const targets = [[o.select, 'block'], [o.from, 'crop start (from)'], [o.to, 'crop end (to)']].filter((x) => x[0]).map(([s, w]) => need(s, w))
  const hidden = []
  const mark = (e) => { if (!e.hasAttribute('data-mg-shot-hide')) { e.setAttribute('data-mg-shot-hide', ''); hidden.push(e) } }
  for (const s of [].concat(o.hide || [])) for (const e of document.querySelectorAll(s)) mark(e)
  if (o.hideFixed) for (const e of document.querySelectorAll('body *')) {
    const p = getComputedStyle(e).position
    if ((p === 'fixed' || p === 'sticky') && !targets.some((t) => t.contains(e) || e.contains(t))) mark(e)
  }
  const st = document.createElement('style'); st.textContent = '[data-mg-shot-hide]{visibility:hidden!important}'
  document.documentElement.appendChild(st)
  const were = new Set(document.getAnimations()), raf = (window.__irMove && window.__irMove.native && window.__irMove.native.raf) || requestAnimationFrame
  let shooting = true
  const land = () => { for (const a of document.getAnimations()) if (!were.has(a) && a.timeline === document.timeline && a.playState === 'running' && a.effect && a.effect.getComputedTiming().endTime < 1e7) try { a.finish() } catch (_e) {  } }
  const each = () => { if (shooting) { land(); raf.call(window, each) } }
  addEventListener('resize', land); raf.call(window, each)
  window.__mgShotUndo = () => { shooting = false; removeEventListener('resize', land); st.remove(); for (const e of hidden) e.removeAttribute('data-mg-shot-hide'); delete window.__mgShotUndo }
  await new Promise((r) => ((window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout).call(window, r, 60))
  const de = document.documentElement, docW = Math.max(de.scrollWidth, innerWidth), docH = Math.max(de.scrollHeight, document.body ? document.body.scrollHeight : 0, innerHeight)
  const pad = +o.padding || 0
  let c
  if (targets.length) {
    const bs = targets.map(box)
    const x0 = Math.min(...bs.map((b) => b.x)) - pad, y0 = Math.min(...bs.map((b) => b.y)) - pad
    const x1 = Math.max(...bs.map((b) => b.x + b.w)) + pad, y1 = Math.max(...bs.map((b) => b.y + b.h)) + pad
    c = { x: Math.max(0, x0), y: Math.max(0, y0), width: Math.min(docW, x1) - Math.max(0, x0), height: Math.min(docH, y1) - Math.max(0, y0) }
  } else if (o.full) c = { x: 0, y: +o.top || 0, width: docW, height: docH - (+o.top || 0) }
  else c = { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight }
  const k = o.scale || devicePixelRatio, lim = Math.floor(16000 / k)
  const cut = c.height > lim
  c.height = Math.min(c.height, lim); c.width = Math.min(c.width, lim)
  const clip = { x: r1(c.x), y: r1(c.y), width: r1(c.width), height: r1(c.height) }
  const rects = {}
  for (const [name, s] of Object.entries(o.rects || {})) {
    const e = pick(s); if (!e) { rects[name] = null; continue }
    const b = box(e)
    rects[name] = { x: r1(b.x), y: r1(b.y), w: r1(b.w), h: r1(b.h), inShot: { x: r1(b.x - clip.x), y: r1(b.y - clip.y) }, radius: getComputedStyle(e).borderRadius }
  }
  return { clip, rects, cut, hidden: hidden.length, window: innerWidth + '×' + innerHeight + '@' + devicePixelRatio, url: location.href }
})(${JSON.stringify(o)})`

const backOf = new Map()
function handOver(j, lines) {
  if (!j?.summary || !backOf.has(String(j.id)) || handed.has(String(j.id))) return
  handed.add(String(j.id))
  if (lines) lines.push("the person used this tab — from now on Mokt treats it as theirs: no scrolling or cleanup unless you ask (reveal:true)")
}
const handed = new Set()
async function aim(C, a) {
  if (!a.url) return a
  if (a.tab !== undefined || a.sameTab) { await C.call('/goto', { url: a.url, tab: a.tab }); return Object.assign({}, a, { url: undefined }) }
  let r
  try { r = await C.call('/open', { url: a.url, foreground: a.foreground, newWindow: a.newWindow }) } catch (e) {
    if (!/нет такой команды|no such command|unknown command/i.test(e.message)) throw e
    await C.call('/goto', { url: a.url })
    return Object.assign({}, a, { url: undefined, note: 'outdated ir-capture: the address was opened in the active tab — restart it (restart)' })
  }
  backOf.set(String(r.tabId), r.back)
  await C.call('/journal', { tab: r.tabId }).catch(() => {})
  if (a.viewport && !Array.isArray(a.viewport)) tabViewport.set(String(r.tabId), a.viewport)
  return Object.assign({}, a, { url: undefined, tab: r.tabId, opened: r.tabId })
}
async function personTab(C, tab) {
  if (!(await C.isBridge())) return false
  if (tab === undefined || tab === null || !backOf.has(String(tab))) return true
  await C.journalOnce(isTabId(tab) ? { tabId: tab } : { tab })
  return handed.has(String(tab))
}
const POSITION_KEPT = "not scrolled: the person's tab — position kept, content that appears on scroll was not checked; reveal:true scrolls"
const keepPosition = async (C, a) => a.reveal === undefined && !(a.url && (a.tab === undefined || a.tab === null)) && !(a.steps || []).some((s) => s && (s.scroll === 'end' || s.reveal)) && personTab(C, a.tab)

const hotCache = new Map()
const hotFile = (url) => {
  let u; try { u = new URL(url) } catch (_e) { return path.join(OUT, 'hotspots', 'page.txt') }
  const p = (u.pathname.replace(/\/+$/, '') || '/index').replace(/^\//, '').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 120) || 'index'
  return path.join(OUT, 'hotspots', u.host.replace(/[^\w.-]+/g, '_'), p + '.txt')
}
async function hotspotsFor(C, tab, o = {}) {
  const r = await C.call('/eval', { tab, js: onPage(pageHotspots, { within: REF(o.within), max: o.max, styling: o.styling, full: o.full, compact: o.compact }), listeners: true })
  if (!r || r.error) return { text: '', total: 0, probe: [], error: r && r.error }
  if (o.within) return r
  const url = await C.call('/eval', { tab, js: 'location.href' })
  const prev = hotCache.get(url)
  if (prev && prev.total !== r.total && r.text) r.text = r.text.replace(/^[^\n]*/, (h) => h + ' · last time ' + prev.total + ': the page loaded more or changed state, counting what is visible now')
  const rec = Object.assign({ url, probed: prev && prev.probed }, r)
  hotCache.set(url, rec)
  try { const f = hotFile(url); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, url + '\n' + new Date().toISOString() + '\n\n' + r.text + (rec.probed ? '\n\n' + rec.probed.join('\n') : '') + '\n'); rec.file = f } catch (_e) {  }
  return rec
}
async function probeTargets(C, tab, rec, o = {}) {
  const limit = o.limit || 12, lines = [], states = []
  const hovers = (rec.probe || []).filter((t) => t.kind === 'hover'), opens = o.click ? (rec.probe || []).filter((t) => t.kind === 'open') : []
  const head = opens.length ? Math.ceil(limit / 2) : limit
  const targets = hovers.slice(0, head).concat(opens, hovers.slice(head)).slice(0, limit), all = hovers.length + opens.length
  const theirs = await personTab(C, tab)
  let walked = 0, clickSent = false
  for (const t of targets) {
    if (t.kind === 'open' && (risky.test(t.name) || probeRisk.test(t.name))) { lines.push('skipped (risky click): ' + t.name + ' ' + t.ref); continue }
    walked++
    try {
      await C.call('/eval', { tab, js: onPage(pageProbeRest, { sel: REF(t.ref) }) })
      await C.call('/steps', { tab, settle: false, steps: [{ hover: '#mg-probe-rest' }, { wait: 350 }] })
      await C.call('/eval', { tab, js: onPage(pageProbeMark) })
      const act = t.kind === 'open' ? { click: REF(t.ref) } : { hover: REF(t.ref) }
      if (t.kind === 'open') clickSent = true
      await C.call('/steps', { tab, steps: prepSteps([act, { wait: 450 }]) })
      const d = await C.call('/eval', { tab, js: onPage(pageProbeDiff) })
      const verb = t.kind === 'open' ? 'click on ' : 'hover on '
      if (d.appeared && d.appeared.length) {
        let shot = null
        let shotErr = ''
        if (o.shots) try { shot = (await doShot(C, { name: 'probe-' + t.ref.slice(1), tab, select: d.appeared[0].sel, padding: 12, steps: t.kind === 'open' ? [] : [act, { wait: 300 }], out: o.out })).path } catch (e) { shotErr = String(e.message).slice(0, 100) }
        lines.push(verb + t.name + ' ' + t.ref + ' → appeared: ' + d.appeared.map((x) => x.el + ' ' + x.size + (x.text ? ' «' + x.text + '»' : '')).join('; ') + (d.more ? ' … ' + d.more + ' more' : '') + (shot ? ' · ' + shot : '') + (shotErr ? ' · no PNG: ' + shotErr : ''))
        states.push({ ref: t.ref, kind: t.kind, appeared: d.appeared, shot })
      }
      if (d.urlChanged && theirs) { lines.push('  ⚠ ' + verb + t.ref + ' changed the address to ' + d.urlChanged + " — stopped here: the person's tab, not taken back"); break }
      if (d.urlChanged) { lines.push('  ⚠ ' + verb + t.ref + ' changed the address to ' + d.urlChanged + ' — went back'); await C.call('/eval', { tab, js: 'history.back(), true' }); await sleep(1200) }
      else if (t.kind === 'open' && theirs) { lines.push("  " + (d.appeared && d.appeared.length ? 'left open, walk' : 'walk') + " stopped after this click: the person's tab keeps its state — open the page in your own tab (open) to test every disclosure"); break }
      else if (t.kind === 'open' && d.appeared && d.appeared.length) {
        await C.call('/steps', { tab, steps: prepSteps([{ key: 'Escape' }, { wait: 300 }]) }).catch(() => {})
        const still = await C.call('/eval', { tab, js: '(() => { const e = document.querySelector(' + JSON.stringify(d.appeared[0].sel) + '); return !!(e && e.checkVisibility && e.checkVisibility()) })()' }).catch(() => false)
        if (still) lines.push('  still open after Escape: ' + t.ref + ' — left as is')
      }
    } catch (e) { lines.push('failed: ' + t.name + ' ' + t.ref + ' — ' + String(e.message).slice(0, 120)) }
    if (journalCall.getStore()?.stopped) break
    if (theirs && clickSent) { if (!/stopped/.test(lines[lines.length - 1] || '')) lines.push("  walk stopped after the click: the person's tab"); break }
  }
  await C.call('/eval', { tab, js: onPage(pageProbeDone) }).catch(() => {})
  if (journalCall.getStore()?.stopped) throw new Error(journalCall.getStore().stopped)
  const n = walked + (all > walked ? ' of ' + all : '')
  rec.probed = lines.length ? ['what appears (walk over ' + n + ' points):', ...lines.map((l) => '  ' + l)] : ['walk over ' + n + ' points: nothing new appeared on hover']
  try { if (rec.file) fs.appendFileSync(rec.file, '\n' + rec.probed.join('\n') + '\n') } catch (_e) {  }
  return { lines: rec.probed, states }
}
const hotHead = (rec, n) => (rec && rec.text ? rec.text.split('\n').slice(0, n || 8).join('\n') + (rec.text.split('\n').length > (n || 8) ? '\n  … full list — outline or hotspots' : '') : '')

const standServers = new Map()
function standServer(dir) {
  if (standServers.has(dir)) return Promise.resolve(standServers.get(dir))
  const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm' }
  return new Promise((res, rej) => {
    const srv = require('http').createServer((req, rs) => {
      let f
      try { f = path.join(dir, decodeURIComponent(req.url.split('?')[0])) } catch (_e) { rs.writeHead(400); rs.end(); return }
      if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rs.writeHead(404); rs.end(); return }
      rs.writeHead(200, { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'access-control-allow-origin': '*' })
      fs.createReadStream(f).pipe(rs)
    })
    srv.on('error', rej)
    srv.listen(0, '127.0.0.1', () => { const port = srv.address().port; srv.unref(); standServers.set(dir, port); res(port) })
  })
}
async function lossCheck(C, a, tag, standPath, v) {
  const dir = path.dirname(standPath), port = await standServer(dir)
  const t = await aim(C, { url: 'http://127.0.0.1:' + port + '/' + encodeURIComponent(path.basename(standPath)) })
  try {
    const r = await evalSized(C, { tab: t.tab, viewport: v || undefined }, onPage(pageLossCheck, { spec: tag.spec, cw: tag.cw, total: tag.total }))
    const f = standPath.replace(/\.html?$/i, '') + '.losses.json'
    const rec = { url: a.liveUrl, stand: standPath, taken: new Date().toISOString(), window: { live: tag.window, stand: r.window }, height: tag.height, screens: tag.screens, checked: r.checked, found: r.issues.length, byCause: r.byCause, warning: r.warning, issues: r.issues }
    fs.writeFileSync(f, JSON.stringify(rec, null, 1) + '\n')
    try { const html = fs.readFileSync(standPath, 'utf8'); fs.writeFileSync(standPath, html.replace(/\sdata-mg-l="\w+"|\sdata-mokt-canvas="shot"/g, '')) } catch (_e) {  }
    return { checked: r.checked, found: r.issues.length, byCause: r.byCause, warning: r.warning, file: f, examples: r.issues.slice(0, 5).map((i) => i.el + (i.text ? ' «' + i.text + '»' : '') + ': ' + i.prop + ' ' + i.live + ' → ' + i.stand) }
  } finally { if (t.opened) await C.call('/close', { tab: t.opened, back: backOf.get(String(t.opened)) }).catch(() => {}) }
}

const injectWarn = (r) => { const line = injectionLine(r), ctx = journalCall.getStore(); if (line && ctx?.inj && !ctx.inj.includes(line)) ctx.inj.push(line) }
async function injectCheck(C, tab, within) {
  try { injectWarn(await C.call('/eval', { tab, js: onPage(pageInjection, { within: REF(within) }) })) } catch (_e) {  }
}

async function doOutline(C, a) {
  const viaBridge = await C.isBridge(), v = viewports(a, viaBridge)[0]
  const size = viaBridge || !v ? {} : { width: v.width, height: v.height }
  a = await aim(C, a)
  if (a.steps && a.steps.length) await C.call('/steps', Object.assign({ tab: a.tab, steps: prepSteps(a.steps) }, size))
  const js = '(async () => { ' + OUTLINE_JS + '\nconst text = irOutline(' + JSON.stringify({ select: REF(a.select), max: a.max, selectors: a.selectors, exclude: a.exclude, visible: a.visible, covered: a.covered, background: a.background }) + '); return { text, hasFixed: ' + scrollStyles.hasFixed + ', closed: window.__mgClosed ? null : ' + onPage(closedDom.pageClosed, { select: REF(a.select) || 'body' }) + ' } })()'
  const outlineResult = await C.call('/eval', Object.assign({ js, tab: a.tab, closed: true }, size)); const unchecked = closedDom.unchecked(outlineResult.closed); const text = String(outlineResult.text) + (unchecked ? '\n' + unchecked : '');
  const scroll = !outlineResult.hasFixed ? '' : a.scroll === true ? scrollStyles.format(await scrollStyles.run(C, a.tab, { select: REF(a.select) }).catch(() => [])) : SCROLL_NOTE
  await injectCheck(C, a.tab, a.select)
  const modalOnly = /^modal "[^\n]* is open — showing only it/m.test(text)
  let hot = ''
  const full = a.full === true
  if (!modalOnly && a.hotspots !== false && !a.select && !a.visible && !text.includes('\nmodal open:')) {
    try {
      const rec = await hotspotsFor(C, a.tab, { full: true, compact: !full })
      if (rec.text) {
        hot = '\n\n' + (full ? rec.text : [rec.text.split('\n', 1)[0], ...rec.summary].join('\n'))
        if (rec.probed) hot += '\n' + (full || rec.probed.length === 1 ? rec.probed.join('\n') : rec.probed[0] + ' full:true for all')
      }
    } catch (_e) {  }
  }
  let mo = ''
  if (!modalOnly && a.motion !== false) {
    try {
      const js = onPage(pageMotion, { within: REF(a.select), full, compact: !full })
      const m = await C.call('/eval', Object.assign({ tab: a.tab, js }, size))
      if (m && m.total) mo = '\n\n' + m.text
    } catch (_e) {  }
  }
  if (viaBridge) await C.call('/journal', { tab: a.tab, action: 'map' }).catch(() => {})
  return (a.opened ? 'tab ' + a.opened + ' (opened for you; close it with close)\n' : '') + (a.note ? '⚠ ' + a.note + '\n' : '') + text + (scroll ? '\n' + scroll : '') + hot + mo
}
async function keepScroll(C, a, fn) {
  if (a.tab === undefined || a.tab === null || a.url) return fn()
  const key = 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  let saved = false
  try { await C.call('/eval', { tab: a.tab, js: onPage(pageScrollSave, key) }); saved = true } catch (_e) {  }
  try { return await fn() } finally { if (saved) await C.call('/eval', { tab: a.tab, js: onPage(pageScrollBack, key) }).catch(() => {}) }
}
const doPage = (C, a) => keepScroll(C, a, () => pageRun(C, a))
async function pageRun(C, a) {
  const viaBridge = await C.isBridge()
  let opened = null
  if (a.url && !a.network && a.hotspots !== false) { a = await aim(C, a); opened = a.opened }
  const marked = a.tab !== undefined && a.tab !== null && !a.url && await C.call('/eval', { tab: a.tab, js: onPage(pageUseMark) }).then(() => true, () => false)
  try { return await pageShots(C, a, viaBridge, opened) } finally {
    if (marked && !opened) await C.call('/eval', { tab: a.tab, js: onPage(pageUseDone) }, 0.5).catch(() => {})
  }
}
async function doSource(C, a) {
  const t0 = Date.now(), t = await aim(C, a), tab = t.tab, v = viewports(a, await C.isBridge())[0]
  const dir = path.join(path.dirname(outFile(a.out, safe(a.name), '.html')), safe(a.name) + '-source'), st = path.join(dir, 'states')
  const size = sizeStep(v)
  const steps = (list) => C.call('/steps', { tab, settle: false, steps: size.concat(prepSteps(list)) })
  if (a.steps && a.steps.length) await steps(a.steps)
  const theirs = await personTab(C, tab)
  let scrolled = null
  if (!theirs && a.reveal !== false) {
    await C.call('/eval', { tab, js: onPage(pageStateMark) })
    await steps([{ reveal: true }]).catch(() => {})
    await C.call('/eval', { tab, js: `(async () => { scrollTo(0, 0); const t0 = Date.now(); let last = t0; const o = new MutationObserver((l) => { if (l.some((m) => !m.target.ownerSVGElement)) last = Date.now() }); o.observe(document.body, { subtree: true, attributes: true, childList: true })
      while (Date.now() - t0 < 4000 && (Date.now() - last < 600 || Date.now() - t0 < 1200)) await new Promise((r) => setTimeout(r, 100)); o.disconnect(); return true })()` }).catch(() => {})
    scrolled = await C.call('/eval', { tab, js: onPage(pageStateDiff) }).catch(() => null)
  }
  await injectCheck(C, tab)
  const src = await C.call('/eval', { tab, js: onPage(pageSource) })
  fs.mkdirSync(st, { recursive: true })
  fs.writeFileSync(path.join(dir, 'page.html'), src.html.replace(/<\/head>/i, '<link rel="stylesheet" href="styles.css"></head>'))
  const names = new Map()
  for (const f of src.fonts.filter((x) => !x.failed)) {
    const ext = (/\.(woff2?|ttf|otf)(?=[?#]|$)/i.exec(f.url) || ['.woff2'])[0], n = String(names.size + 1).padStart(2, '0') + '-' + safe(path.basename(f.url.split(/[?#]/)[0]).replace(/\.\w+$/, '')).slice(0, 40) + ext
    fs.mkdirSync(path.join(dir, 'fonts'), { recursive: true }); fs.writeFileSync(path.join(dir, 'fonts', n), Buffer.from(f.b64, 'base64')); names.set(f.url, 'fonts/' + n)
  }
  for (const c of src.css) if (c.text) for (const [u, n] of names) c.text = c.text.split(u).join(n)
  if (src.pics.some((x) => x.file)) for (const c of src.css) if (c.text) c.text = canvasRules(c.text)
  fs.writeFileSync(path.join(dir, 'styles.css'), src.css.filter((c) => !c.failed).map((c) => '/* ' + c.from + ' */\n' + (c.media ? '@media ' + c.media + ' {\n' + c.text + '\n}' : c.text)).join('\n\n'))
  for (const p of src.pics.filter((x) => x.file)) { fs.mkdirSync(path.join(dir, 'canvas'), { recursive: true }); fs.writeFileSync(path.join(dir, p.file), Buffer.from(p.b64, 'base64')) }
  const states = [], notes = src.css.filter((c) => c.failed).map((c) => 'stylesheet not read: ' + c.from).concat(src.fonts.filter((f) => f.failed).map((f) => 'font not saved: ' + f.url))
  if (scrolled && scrolled.changed.length) {
    fs.writeFileSync(path.join(st, '00-after-scroll.json'), JSON.stringify({ control: 'scrolled to the end and back to the top', kind: 'scroll', changed: scrolled.changed }, null, 1) + '\n')
    states.push({ file: '00-after-scroll.json', name: 'before and after scrolling the page; page.html is "after"', kind: 'scroll', added: 0, changed: scrolled.changedTotal })
  }
  let total = 0; const live = []
  if (theirs) notes.push("states not opened: this is the person's tab — open the address in your own tab for them")
  else {
    const got = await C.call('/eval', { tab, js: onPage(pageStateTargets, { max: 80 }) }); total = got.total
    const budget = Date.now() + 90000, quiet = (min, max) => C.call('/eval', { tab, js: onPage(pageStateQuiet, { min, max }) }).catch(() => {})
    const home = await C.call('/eval', { tab, js: 'location.href.split("#")[0]' })
    const press = (ref) => C.call('/eval', { tab, js: '(async () => { const e = document.querySelector(' + JSON.stringify(REF(ref)) + '); if (e) e.click(); await new Promise((r) => setTimeout(r, 200)); return !!e })()' })
    for (const [i, x] of got.targets.entries()) {
      if (Date.now() > budget) { notes.push('time limit: ' + (got.targets.length - i) + ' controls not opened'); break }
      if (risky.test(x.name) || probeRisk.test(x.name)) { notes.push('skipped (risky click): ' + x.name); continue }
      try {
        const back = x.kind === 'tab' ? await C.call('/eval', { tab, js: '(() => { const e = document.querySelector(' + JSON.stringify(REF(x.ref)) + '), l = e.closest("[role=tablist]"), s = l && l.querySelector("[role=tab][aria-selected=true]"); if (!s) return null; if (!s.hasAttribute("data-mg")) s.setAttribute("data-mg", 1 + Math.max(0, ...[...document.querySelectorAll("[data-mg]")].map((y) => +y.getAttribute("data-mg") || 0))); return "@" + s.getAttribute("data-mg") })()' }) : null
        await steps([{ scroll: x.ref }, { wait: 60 }]); await quiet(80, 900)
        await C.call('/eval', { tab, js: onPage(pageStateMark) })
        await steps([{ click: x.ref }]); await quiet(250, 900)
        const on = REF(x.ref)
        let d = await C.call('/eval', { tab, js: onPage(pageStateDiff, { on }) })
        if (!d.added.length && d.changed.length < 2 && !d.url) { await sleep(400); d = await C.call('/eval', { tab, js: onPage(pageStateDiff, { on }) }) }
        if (d.url) { notes.push('«' + x.name + '» changed the address to ' + d.url + ' — went back'); await C.call('/eval', { tab, js: 'history.back(), true' }); await sleep(1200); continue }
        if (d.added.length || d.changed.length) {
          const file = String(states.length + 1).padStart(2, '0') + '-' + safe(x.name).slice(0, 40) + '.json'
          fs.writeFileSync(path.join(st, file), JSON.stringify(Object.assign({ control: x.name, kind: x.kind }, d), null, 1) + '\n')
          states.push({ file, name: x.name, kind: x.kind, added: d.added.reduce((n, y) => n + y.html.length, 0), changed: d.changedTotal })
          live.push(Object.assign({ kind: x.kind }, d))
        }
        if (back) await press(back)
        else if (d.added.length || d.changed.length) {
          await steps([{ key: 'Escape' }, { wait: 200 }])
          if (await C.call('/eval', { tab, js: '(() => { const e = document.querySelector(' + JSON.stringify(REF(x.ref)) + '); return !!e && (e.getAttribute("aria-expanded") === "true" || !!(e.parentElement && e.parentElement.open)) })()' })) await press(x.ref)
        }
      } catch (e) { notes.push('«' + x.name + '»: ' + String(e.message).slice(0, 120)) }
      if (journalCall.getStore()?.stopped) break
      const now = await C.call('/eval', { tab, js: 'location.href.split("#")[0]' }).catch(() => home)
      if (now !== home) { notes.push('after «' + x.name + '» the page went to ' + now + ' — reopened, ' + (got.targets.length - i - 1) + ' controls not opened'); await C.call('/goto', { url: home, tab }); break }
    }
    for (const x of Date.now() < budget && !journalCall.getStore()?.stopped ? got.hovers : []) try {
      await steps([{ scroll: x.ref }, { wait: 700 }])
      await C.call('/eval', { tab, js: onPage(pageStateMark) })
      await steps([{ hover: x.ref }, { wait: 350 }])
      const d = await C.call('/eval', { tab, js: onPage(pageStateDiff, { svg: true }) })
      if (!d.added.length && !d.changed.length) continue
      const file = String(states.length + 1).padStart(2, '0') + '-' + safe(x.name).slice(0, 40) + '.json'
      fs.writeFileSync(path.join(st, file), JSON.stringify(Object.assign({ control: x.name, kind: 'hover' }, d), null, 1) + '\n')
      states.push({ file, name: x.name + ' — one point per chart, the others work the same way', kind: 'hover', added: d.added.reduce((n, y) => n + y.html.length, 0), changed: d.changedTotal })
    } catch (e) { notes.push('«' + x.name + '»: ' + String(e.message).slice(0, 120)) }
    await C.call('/eval', { tab, js: onPage(pageStateDone) }).catch(() => {})
  }
  if (total > 80) notes.push(total + ' controls found, only the first 80 opened')
  if (live.length) fs.writeFileSync(path.join(dir, 'index.html'), liveHtml(fs.readFileSync(path.join(dir, 'page.html'), 'utf8'), live))
  const pics = src.pics.filter((x) => x.file).length, blank = src.pics.length - pics
  if (pics) notes.push(pics + ' canvas saved as pictures (canvas/, <img data-was="canvas"> in page.html): a still of what was drawn, no motion')
  if (blank) notes.push(blank + ' canvas gave no pixels (WebGL or not drawn yet) — shot them')
  const kb = (f) => Math.round(fs.statSync(path.join(dir, f)).size / 1024) + ' KB'
  return ['source: ' + dir + ' · ' + Math.round((Date.now() - t0) / 1000) + ' s' + (t.opened ? ' · tab ' + t.opened : ''),
    'page.html ' + kb('page.html') + ' (live markup without scripts, addresses absolute) · styles.css ' + kb('styles.css') + ' (' + src.css.length + ' sheets) · fonts/ ' + names.size + ' · height ' + src.scroll,
    live.length ? 'index.html — the same page, working: ' + live.length + ' menus, tabs and panels open and close as captured (small player inside, no site scripts). Not in it: search, forms, chart tooltips, items inside opened menus' : '',
    states.length ? 'states/ — what each control changes: added markup and where it goes, attributes before and after (' + states.filter((x) => x.kind !== 'scroll' && x.kind !== 'hover').length + ' of ' + total + ' controls):' : 'states: none found',
    ...states.map((x) => '  ' + x.file + ' · ' + x.kind + ' «' + x.name + '»' + (x.added ? ' · adds ' + x.added.toLocaleString('en') + ' chars' : '') + (x.changed ? ' · changes ' + x.changed : '')),
    ...notes.map((n) => '⚠ ' + n)].filter(Boolean).join('\n')
}
async function pageShots(C, a, viaBridge, opened) {
  const vs = viewports(a, viaBridge), many = vs.length > 1
  const base = outFile(a.out, '_src-' + safe(a.name), '.html')
  const results = []
  let revealed = null
  if (await keepPosition(C, a)) a = Object.assign({}, a, { reveal: false, revealKept: POSITION_KEPT })
  else if (wantsReveal(a) && a.tab && !a.shots) {
    try { revealed = await C.call('/steps', { tab: a.tab, settle: false, steps: sizeStep(vs[0]).concat([{ reveal: true }]) }); a = Object.assign({}, a, { reveal: false }) }
    catch (_e) {  }
  }
  let tag = null, lossWhy = null
  if (a.losses === false) lossWhy = 'not checked: losses:false — what the stand lost is unknown'
  else if (a.shots) lossWhy = 'no check: in a shots series every capture has its own page state — the loss check runs only for page without shots (capture the state you need with a separate page with steps)'
  else if (many) lossWhy = 'no check: several widths — the check runs for one width only'
  else if (a.url && !opened) lossWhy = 'no check: the page was opened by url inside the command — open it with open, then page with tab'
  else {
    try {
      const hide = (a.steps || []).filter((x) => x.hide).flatMap((x) => [].concat(x.hide))
      tag = await evalSized(C, { tab: a.tab, viewport: vs[0] || undefined }, onPage(pageLossTag, { max: a.lossMax, hide }))
      a = Object.assign({}, a, { liveUrl: await C.call('/eval', { tab: a.tab, js: 'location.href' }) })
    } catch (e) { tag = null; lossWhy = 'no check: markers could not be placed on the live page — ' + String(e.message).slice(0, 120) }
  }
  if (a.tab !== undefined && a.tab !== null && !a.url) await injectCheck(C, a.tab)
  let motion = null
  if (a.motion !== false && a.tab !== undefined && a.tab !== null && !a.url) {
    try { motion = await C.call('/eval', { tab: a.tab, js: onPage(pageMotion, { full: true }) }) } catch (e) { motion = { error: String(e.message).slice(0, 120) } }
  }
  for (const v of vs) {
    const b = Object.assign({}, a, { out: withW(base, v, many), viewport: undefined, width: undefined, height: undefined, guest: undefined })
    b.steps = prepSteps(b.steps)
    if (b.shots) b.shots = b.shots.map((sh) => Object.assign({}, sh, { steps: prepSteps(sh.steps) }))
    const series = b.shots && viaBridge && !b.shots.some(sh => sh.steps.some(s => s.guard))
    if (!b.shots) b.steps = sizeStep(v).concat(b.steps)
    else if (series) b.shots = b.shots.map((sh, i) => (i ? sh : Object.assign({}, sh, { steps: sizeStep(v).concat(sh.steps) })))
    if (b.shots && !series) {
      const dir = /\.html?$/i.test(b.out) ? path.dirname(b.out) : b.out
      const page = /\.html?$/i.test(b.out) ? path.basename(b.out).replace(/\.html?$/i, '').replace(/^_src-/, '') : safe(a.name)
      if (b.url) await C.call('/goto', Object.assign({ url: b.url, tab: b.tab }, v ? { width: v.width, height: v.height } : {}))
      const shots = []
      for (const sh of b.shots) {
        const t0 = Date.now()
        try {
          const r = await C.call('/page', { name: page + '-' + sh.name, tab: b.url ? undefined : b.tab, reveal: shots.length ? false : b.reveal, steps: sizeStep(v).concat(!shots.length ? b.steps : [], sh.steps), assets: b.assets, out: path.join(dir, '_src-' + page + '-' + safe(sh.name) + '.html') })
          shots.push(Object.assign({ name: sh.name, ok: !r.blocked }, r))
        } catch (e) {
          if (journalCall.getStore()?.stopped) throw e
          shots.push({ name: sh.name, ok: false, error: e.message, ms: Date.now() - t0 })
        }
      }
      results.push({ viewport: v, shots })
    } else results.push(Object.assign({ viewport: v || undefined }, await C.call('/page', b)))
  }
  for (const x of results.flatMap((r) => r.shots || [r])) if (x.path) try { const h = fs.readFileSync(x.path, 'utf8'), c = h.replace(/\sdata-mg="\d+"/g, ''); if (c !== h) fs.writeFileSync(x.path, c) } catch (_e) {  }
  if (tag && !opened) await C.call('/eval', { tab: a.tab, js: 'document.querySelectorAll("[data-mg-l]").forEach((e) => e.removeAttribute("data-mg-l"))' }).catch(() => {})
  const all = results.flatMap((r) => r.shots || [r])
  const failed = liftFailed(all)
  const out = many ? { results } : results[0]
  if (failed) out.failedAll = failed
  if (motion && motion.error) out.motion = { error: motion.error }
  else if (motion && motion.total) {
    const first = all.find((x) => x.path)
    if (first) { const f = first.path.replace(/\.html?$/i, '') + '.motion.txt'; try { fs.writeFileSync(f, (await C.call('/eval', { tab: a.tab, js: 'location.href' }).catch(() => '')) + '\n\n' + motion.text + '\n'); out.motion = { running: motion.running, declared: motion.declared, gsap: motion.gsap || undefined, file: f, head: motion.text.split('\n')[0] } } catch (_e) {  } }
  }
  if (a.hotspots !== false && (!a.url || opened)) {
    try {
      const rec = await hotspotsFor(C, a.tab, { full: true })
      const walk = a.probe === true && rec.total
      const pr = walk ? await probeTargets(C, a.tab, rec, { limit: a.probeLimit }) : { lines: [] }
      const first = all.find((x) => x.path)
      if (first) { const f = first.path.replace(/\.html?$/i, '') + '.hotspots.txt'; fs.writeFileSync(f, (rec.url || '') + '\n\n' + rec.text + '\n\n' + pr.lines.join('\n') + '\n'); out.hotspots = { total: rec.total, file: f, head: rec.text.split('\n')[0] }; if (walk) out.hotspots.found = pr.lines.length > 1 ? pr.lines.length - 1 : 0; else if (rec.total) out.hotspots.walk = 'not run: probe:true here or the probe tool shows what appears on hover' }
    } catch (e) { out.hotspots = { error: String(e.message).slice(0, 120) } }
  } else if (a.probe === true) out.hotspots = { skipped: 'probe:true not run: hotspots:false turns off the hover walk too' }
  if (tag && tag.spec && out.path && !out.blocked) {
    try { out.losses = await lossCheck(C, a, tag, out.path, vs[0]) } catch (e) { out.losses = { error: String(e.message).slice(0, 160) } }
  } else if (lossWhy) out.losses = { skipped: lossWhy }
  else if (tag && !tag.spec) out.losses = { skipped: 'no check: the page has no elements to mark' }
  if (a.revealKept) out.reveal = a.revealKept
  if (opened) await C.call('/close', { tab: opened, back: backOf.get(String(opened)) }).catch(() => {})
  return out
}
function outFile(out, name, ext) {
  if (!out) return path.join(OUT, name + ext)
  const o = tilde(out)
  const dir = /[\/\\]$/.test(o) || (fs.existsSync(o) && fs.statSync(o).isDirectory()) || !path.extname(o)
  return dir ? path.join(o, name + ext) : o
}
function snippetFile(a, name) {
  const long = outFile(a.out, safe(name), '.mokt.html'), f = outFile(a.out, safe(name), '.html')
  if (!a.out || !a.name || f === long || /\.mokt\.html?$/i.test(a.name)) return long
  return fs.existsSync(f) && !/data-mokt-snippet="|^\s+mokt-snippet /m.test(fs.readFileSync(f, 'utf8')) ? long : f
}
const autoNames = new Map()
function nameFor(a, base, key) {
  if (a.name || (a.out && path.extname(String(a.out)) && !/[\/\\]$/.test(a.out))) return a.name || base
  const m = autoNames.get(base) || autoNames.set(base, new Map()).get(base), k = JSON.stringify(key)
  if (!m.has(k)) m.set(k, m.size + 1)
  return m.get(k) === 1 ? base : base + '-' + m.get(k)
}
const hiddenWarned = new Set()
async function doShot(C, a) {
  const viaBridge = await C.isBridge()
  const vs = viewports(a, viaBridge), many = vs.length > 1
  a = await aim(C, a)
  const base = outFile(a.out, safe(nameFor(a, 'page', [a.tab, a.select, a.from, a.to])), '.png')
  const results = []
  for (const v of vs) {
    const file = withW(base, v, many)
    const prepAt = (top) => SHOT_PREP({ top, select: REF(a.select), from: REF(a.from), to: REF(a.to), full: a.full, padding: a.padding, hideFixed: a.hideFixed,
      hide: [].concat(a.hide || []).map(REF), rects: Object.fromEntries(Object.entries(a.rects || {}).map(([k, s]) => [k, REF(s)])), scale: a.scale })
    const r = await C.call('/shot', { tab: a.tab, steps: sizeStep(v).concat(prepSteps(a.steps)), prep: prepAt(0), scale: a.scale })
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.from(r.png, 'base64'))
    const i = r.info || {}, c = i.clip || {}
    const rest = []
    if (i.cut && a.full && c.height) for (let top = c.height, more = true; more && rest.length < 8;) {
      const q = await C.call('/shot', { tab: a.tab, steps: sizeStep(v), prep: prepAt(top), scale: a.scale }), qi = q.info || {}
      if (!(qi.clip?.height > 0)) break
      const f = file.replace(/\.png$/, '-part' + (rest.length + 2) + '.png')
      fs.writeFileSync(f, Buffer.from(q.png, 'base64')); rest.push(f + ' (from y ' + Math.round(top) + ', ' + Math.round(qi.clip.height) + ' px)')
      top += qi.clip.height; more = qi.cut
    }
    results.push({ tabId: a.opened, path: file, px: Math.round(c.width * r.dpr) + '×' + Math.round(c.height * r.dpr), dpr: r.dpr, clip: c, rects: i.rects, window: i.window, url: i.url,
      warnings: [rest.length ? 'taller than Chrome can shoot at once (16,000 px) — the rest is in ' + rest.join(', ') : i.cut ? 'the crop is over 16,000 px on a side — cut at the bottom' : '', i.hidden ? 'elements hidden: ' + i.hidden : ''].filter(Boolean) })
  }
  if (viaBridge) {
    let vis = null; try { vis = await C.call('/eval', { tab: a.tab, js: 'document.visibilityState' }) } catch (_e) {  }
    if (vis === 'hidden' && !hiddenWarned.has(String(a.tab)) && hiddenWarned.add(String(a.tab))) for (const x of results) x.warnings.push('the tab is in the background: Chrome may not draw lazy content there (charts, canvas, video) — empty blocks may be empty only in the shot. If something is missing, open the page with foreground: true (ask the person first) and shoot again')
  }
  return many ? { results } : results[0]
}
async function doDuo(C, a) {
  const vs = viewports(a, true), many = vs.length > 1, results = []
  for (const v of vs) {
    const b = Object.assign({ out: OUT }, a, a.out ? { out: tilde(a.out) } : {}, { select: REF(a.select), name: many && v ? bare(a.name) + '-w' + v.width : bare(a.name), steps: sizeStep(v).concat(prepSteps(a.steps)), viewport: undefined, guest: undefined })
    if (v && v.dpr && !a.scale) b.scale = v.dpr + 'x'
    results.push(Object.assign({ viewport: v || undefined }, await C.call('/duo', b)))
  }
  return many ? { results } : results[0]
}
const EVAL_INLINE = 60000
const unmark = (v) => typeof v === 'string' ? v.replace(/\sdata-mg(?:-[a-z]+)*=(?:"[^"<>]*"|\\"[^"<>\\]*\\")/g, '')
  : Array.isArray(v) ? v.map(unmark) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unmark(x)])) : v
const TIMERS = /\b(setTimeout|setInterval|requestAnimationFrame)\b/
const liveTimers = (js) => '{ const { setTimeout, setInterval, requestAnimationFrame } = ((w, n) => n && w.__irMove.on ? { setTimeout: n.st.bind(w), setInterval: n.si.bind(w), requestAnimationFrame: n.raf.bind(w) }'
  + ' : { setTimeout: w.setTimeout.bind(w), setInterval: w.setInterval.bind(w), requestAnimationFrame: w.requestAnimationFrame.bind(w) })(window, window.__irMove && window.__irMove.native);\n' + js + '\n}'
const FROZEN = 'the page is frozen (freeze): its own timers and animations stand still. freeze {"on":false} releases'
async function evalAgent(C, tab, js) {
  const waits = /\bawait\b|\.then\b|\bPromise\b/.test(js) || TIMERS.test(js)
  if (!waits || !(await C.isBridge()) || !(await C.call('/eval', { tab, js: '!!(window.__irMove && window.__irMove.on)' }).catch(() => false))) return C.call('/eval', { js, tab })
  const ctx = journalCall.getStore()
  if (ctx && !ctx.lines.includes(FROZEN)) ctx.lines.push(FROZEN)
  try { return await C.call('/eval', { js: TIMERS.test(js) ? liveTimers(js) : js, tab }, 1) } catch (e) {
    if (e && e.name === 'TimeoutError') throw new Error('eval: no result in 60 s — the code waits for something on the page, and ' + FROZEN)
    throw e
  }
}
async function doEval(C, a) {
  const v = await evalAgent(C, a.tab, topReturn(a.js))
  try { injectWarn(pageInjection({ texts: stringsOf(v) })) } catch (_e) {  }
  return /data-mg|dataset\.mg/.test(a.js) ? v : unmark(v)
}

async function evalSized(C, a, js) {
  const viaBridge = await C.isBridge()
  const closed = a.closed ? { closed: true } : {}
  if (viaBridge && !a.viewport) {
    if (a.steps && a.steps.length) await C.call('/steps', { tab: a.tab, steps: prepSteps(a.steps) })
    return C.call('/eval', { tab: a.tab, js, ...closed })
  }
  const v = viewports(a, viaBridge)[0]
  if (!viaBridge) {
    const r = await C.call('/steps', { tab: a.tab, settle: false, steps: sizeStep(v).concat(prepSteps(a.steps), [{ eval: '(async () => ({ __val: await ' + js + ' }))()', ...closed }]) })
    const hit = (r.evals || []).filter((x) => x && typeof x === 'object' && '__val' in x).pop()
    if (hit) return hit.__val
  }
  const prep = '(async () => ({ clip: { x: 0, y: 0, width: 1, height: 1 }, value: await ' + js + ' }))()'
  return (await C.call('/shot', { tab: a.tab, steps: sizeStep(v).concat(prepSteps(a.steps)), prep, ...closed })).info.value
}
async function doSpec(C, a) {
  a = await aim(C, a)
  const arg = { selectors: Array.isArray(a.selectors) ? a.selectors.map(REF) : Object.fromEntries(Object.entries(a.selectors || {}).map(([k, v]) => [k, REF(v)])), props: a.props, vis: a.vis }
  return { tabId: a.opened, spec: await evalSized(C, a, onPage(pageSpec, arg)) }
}
const { specDiff, specKeys } = require('./lib/spec-diff.js')
const autoPairs = require('./lib/auto-pairs.js')
const specText = (spec) => Object.entries(spec || {}).map(([k, r]) => k + ' | ' + (r ? specKeys(r).map((p) => p + ' ' + r[p]).join(' · ') : 'not on the page')).join('\n')

async function pixelMap({ images, url, maxPx }) {
  if (location.href !== url) throw new Error('compare: the canvas tab navigated away')
  const decode = (src) => {
    const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(src) : Uint8Array.from(atob(src), (c) => c.charCodeAt(0))
    return createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  }
  const [a, b] = await Promise.all(images.map(decode))
  const width = Math.min(a.width, b.width), full = Math.min(a.height, b.height)
  const height = Math.min(full, Math.max(1, Math.floor(maxPx / width))), tall = height < full
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.globalCompositeOperation = 'copy'
  let different = 0, most = 0
  for (let y = 0; y < height; y += 256) {
    const h = Math.min(256, height - y)
    ctx.save()
    ctx.beginPath(); ctx.rect(0, y, width, h); ctx.clip()
    const read = (img) => { ctx.drawImage(img, 0, y, width, h, 0, y, width, h); return ctx.getImageData(0, y, width, h) }
    const x = read(a).data, strip = read(b), z = strip.data
    ctx.restore()
    for (let i = 0; i < x.length; i += 4) {
      if (x[i] !== z[i] || x[i + 1] !== z[i + 1] || x[i + 2] !== z[i + 2] || x[i + 3] !== z[i + 3]) {
        different++; most = Math.max(most, Math.abs(x[i] - z[i]), Math.abs(x[i + 1] - z[i + 1]), Math.abs(x[i + 2] - z[i + 2]), Math.abs(x[i + 3] - z[i + 3]))
        z[i] = 255; z[i + 1] = z[i + 2] = 0
      } else {
        for (let c = i; c < i + 3; c++) z[c] = 255 - (255 - z[c]) * z[i + 3] / (255 * 4)
      }
      z[i + 3] = 255
    }
    ctx.putImageData(strip, 0, y)
  }
  const cropped = a.width !== b.width || a.height !== b.height
  a.close(); b.close()
  const png = canvas.toDataURL('image/png').split(',')[1]
  if (!png) throw new Error('compare: image exceeds canvas limits')
  return { width, height, different, most, ratio: different / (width * height), cropped, tall, png }
}

const PIXELS_MAX = +(process.env.MOKT_PIXELS_MAX || 1440 * 12000)
async function isolated(C, fn, args) {
  const srv = require('node:http').createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'" })
    res.end('<!doctype html><title>Mokt</title>')
  })
  let tab
  try {
    await new Promise((resolve, reject) => srv.once('error', reject).listen(0, '127.0.0.1', resolve))
    const url = 'http://127.0.0.1:' + srv.address().port + '/'
    tab = await C.call('/open', { url })
    return await C.call('/eval', { tab: tab.tabId, js: onPage(fn, Object.assign({ url }, args)) })
  } finally {
    if (tab) await C.call('/close', { tab: tab.tabId, back: tab.back }).catch(() => {})
    srv.close()
  }
}
async function comparePixels(C, a, b, file) {
  const bytes = fs.statSync(a).size + fs.statSync(b).size
  if (bytes > 40e6) throw new Error('compare: shots are ' + Math.round(bytes / 1e6) + ' MB together — too big for pixels; use shot.select for a block')
  const srv = require('node:http').createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'" })
    res.end('<!doctype html><title>Mokt</title>')
  })
  let tab
  try {
    await new Promise((resolve, reject) => srv.once('error', reject).listen(0, '127.0.0.1', resolve))
    const url = 'http://127.0.0.1:' + srv.address().port + '/'
    tab = await C.call('/open', { url })
    const images = [a, b].map((f) => fs.readFileSync(f, 'base64'))
    const { png, ...stats } = await C.call('/eval', { tab: tab.tabId, js: onPage(pixelMap, { images, url, maxPx: PIXELS_MAX }) })
    fs.writeFileSync(file, Buffer.from(png, 'base64'))
    return { ...stats, path: file }
  } finally {
    if (tab) await C.call('/close', { tab: tab.tabId, back: tab.back }).catch(() => {})
    srv.close()
  }
}

function compareText(r, full) {
  if (r.visual) return r.visual
  if (r.map) {
    const lines = [r.map.text]
    if (full) for (const i of r.map.issues.slice(5)) lines.push('#' + i.id + ' ' + i.selector + ' — ' + i.prop + ' ' + i.stand + ' → ' + i.site)
    lines.push(JSON.stringify({ a: r.a, b: r.b, issues: r.map.issues.map(({ id, selector, prop, site, stand, times }) => ({ id, selector, prop, stand, site, times })), accepted: r.map.accepted }))
    return lines.join('\n')
  }
  const n = r.diff.length, title = n ? n + ' difference' + (n === 1 ? '' : 's') + ' in ' + r.checked + ' checked' : r.checked ? 'no differences in ' + r.checked + ' checked' : 'nothing measured: no property found on either page'
  const meta = full || r.a.tabId || r.b.tabId || r.a.shot || r.b.shot
  const un = r.unchecked || []
  const lines = [title + (r.summary ? ' — ' + r.summary : '') + (un.length ? ' · ' + un.length + ' unchecked' : '')]
  if (un.length) lines.push('unchecked: ' + un.slice(0, 6).join(', ') + (un.length > 6 ? ' +' + (un.length - 6) : '') + ' — on neither page; not checked')
  const shown = full ? r.diff : r.diff.slice(0, 20)
  lines.push(...shown)
  if (shown.length < r.diff.length) lines.push('… ' + (r.diff.length - shown.length) + ' more (full: true — all)')
  if (r.pixels) {
    const p = r.pixels
    lines.push('pixels: ' + +(p.ratio * 100).toPrecision(5) + '% different' + (p.most ? ', by at most ' + p.most + ' of 255' : '') + (p.cropped ? ' · different sizes, compared top-left ' + p.width + '×' + p.height : '') + (p.tall ? ' · long frames: compared the top ' + p.height + ' px (shot.select — a block)' : '') + (p.note ? ' · ' + p.note : ''))
  }
  if (r.widthNote) lines.push(r.widthNote)
  if (r.same && (r.a.tabId || r.b.tabId)) lines[0] = 'identical · ' + lines[0]
  if (meta) {
    lines.push(JSON.stringify({ a: r.a, b: r.b, aSpec: r.aSpec, bSpec: r.bSpec, pixels: r.pixels }))
  }
  return lines.join('\n')
}
const urlFree = (spec) => JSON.parse(JSON.stringify(spec).replace(/url\((?:\\"|')?[^)"\\']*(?:\\"|')?\)?/g, 'url(…)'))
function idDiffLines(sx, sy, x, y, tol, noUrl) {
  const d = specDiff(noUrl ? urlFree(sx) : sx, noUrl ? urlFree(sy) : sy, tol, false)
  const label = (i) => (/^n/.test(i) ? '' : '#' + i + ' ') + (y.label[i] || x.label[i] || '')
  const changes = []
  for (const g of d.groups) for (const line of g.diff) {
    const m = /^(\w+)(?:\.(\w+))?: (.*)$/.exec(line); if (!m) continue
    if (m[2] === 'text' && !(y.leaf[m[1]] ?? x.leaf[m[1]])) continue
    changes.push({ id: m[1], prop: m[2], value: m[3], line: !m[2] ? (sy[m[1]] ? '+ added ' : '- removed ') + label(m[1]) : label(m[1]) + ' · ' + m[2] + ' ' + m[3] })
  }
  const touched = new Set(changes.filter((c) => c.prop !== 'box').map((c) => c.id))
  for (const t of y.added) if (t.in) touched.add(t.in)
  const up = (i) => { const out = []; for (let p = y.parent[i] ?? x.parent[i]; p; p = y.parent[p] ?? x.parent[p]) out.push(p); return out }
  const causes = new Set(); for (const i of touched) { causes.add(i); for (const p of up(i)) causes.add(p) }
  const kept = changes.filter((c) => c.prop !== 'box' || !causes.has(c.id))
  return { changes: kept, lines: kept.map((c) => c.line).concat(y.added.map((t) => '+ added ' + t.text + (t.after ? ' after #' + t.after : t.in ? ' in #' + t.in : ''))) }
}
function byStates(per, prefix = '') {
  const all = per.length > 1 ? per[0].lines.filter((l) => per.every((p) => p.lines.includes(l))) : []
  const out = all.map((l) => prefix + 'all states · ' + l)
  const where = new Map()
  for (const p of per) for (const l of p.lines) if (!all.includes(l)) where.set(l, (where.get(l) || []).concat(p.state))
  for (const [l, sts] of where) out.push(prefix + (per.length > 1 ? sts.join(', ') + ' · ' : '') + l)
  return out
}
async function withSnippetDocs(C, docs, fn) {
  const srv = require('node:http').createServer((req, res) => {
    const k = req.url.slice(1, 2)
    res.writeHead(docs[k] ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(docs[k] || '')
  })
  const tabs = []
  try {
    await new Promise((resolve, reject) => srv.once('error', reject).listen(0, '127.0.0.1', resolve))
    const base = 'http://127.0.0.1:' + srv.address().port + '/'
    return await fn(async (k) => { const t = await C.call('/open', { url: base + k }); tabs.push(t); return t.tabId })
  } finally {
    for (const t of tabs) await C.call('/close', { tab: t.tabId, back: t.back }).catch(() => {})
    srv.close()
  }
}
const toState = (tab, st) => ({ tab, js: '(async () => { location.hash = ' + JSON.stringify(st.toLowerCase().replace(/\W+/g, '-')) + '; await new Promise((r) => setTimeout(r, 30)); return true })()' })
function loadSnippet(file) {
  const back = fs.readFileSync(file, 'utf8')
  const all = path.join(os.homedir(), '.mokt', 'snippets')
  let id = (/data-mokt-snippet="([0-9a-f]+)"|^\s+mokt-snippet ([0-9a-f]{8}) ·/m.exec(back) || []).slice(1).find(Boolean)
  if (!id) {
    const mine = []
    for (const d of fs.existsSync(all) ? fs.readdirSync(all) : []) try { const m = JSON.parse(fs.readFileSync(path.join(all, d, 'meta.json'), 'utf8')); if (path.resolve(m.file) === path.resolve(file)) mine.push(m) } catch (_e) {  }
    id = (mine.sort((a, b) => (a.date < b.date ? 1 : -1))[0] || {}).id
  }
  if (!id) throw new Error('compare: ' + file + ' is not a Mokt snippet (no data-mokt-snippet, and extract did not write to this path)')
  const home = path.join(all, id)
  if (!fs.existsSync(path.join(home, 'original.html'))) throw new Error('compare: no original for snippet ' + id + ' on this computer — it was made elsewhere')
  return { id, back, original: fs.readFileSync(path.join(home, 'original.html'), 'utf8'), meta: JSON.parse(fs.readFileSync(path.join(home, 'meta.json'), 'utf8')) }
}

async function numberSnippet(C, O, R) {
  if (await C.call('/eval', { tab: R, js: '!!document.querySelector(".mg-extract [data-mokt-id]")' })) return
  const [o, r] = await Promise.all([O, R].map((tab) => C.call('/eval', { tab, js: onPage(snippet.tree) })))
  await C.call('/eval', { tab: R, js: onPage(snippet.applyIds, { map: Object.fromEntries(pair(o, r)), attr: 'data-mokt-id' }) })
  await C.call('/eval', { tab: O, js: onPage(snippet.applyIds, { map: {}, attr: 'data-mokt-id' }) })
}
async function snippetTransfer(C, a) {
  const { id, back, original, meta } = loadSnippet(tilde(String(a.snippet)))
  const tol = a.tolerance === undefined ? 0.5 : +a.tolerance
  const page = a.tab
  const defs = meta.stateDefs || []
  const states = meta.states && meta.states.length ? meta.states : ['Default']
  const FILE = { attr: 'data-mokt-id', root: '.mg-extract [data-mokt-id]', fill: true }
  return withSnippetDocs(C, { r: back, o: original }, async (open) => {
    const R = await open('r'), O = await open('o')
    const vp = await C.call('/eval', { tab: page, js: '({ width: innerWidth, height: innerHeight })' })
    for (const t of [R, O]) await C.call('/steps', { tab: t, settle: false, steps: sizeStep(vp) })
    const left = [], conflicts = [], fileOnly = []
    const fresh = async () => {
      await C.call('/eval', { tab: page, js: '(window.__moktFresh = 1, location.reload(), true)' }).catch(() => {})
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 250))
        const ok = await C.call('/eval', { tab: page, js: '!window.__moktFresh && document.readyState === "complete"' }).catch(() => false)
        if (ok === true) break
      }
      await new Promise((r) => setTimeout(r, 300))
      await keepRefs()
    }
    const had = await C.call('/eval', { tab: page, js: onPage(refs.save) }).catch(() => null) || []
    let lost = []
    const keepRefs = async () => { if (had.length) lost = await C.call('/eval', { tab: page, js: onPage(refs.restore, { refs: had }) }).catch(() => had.map((x) => x.n)) }
    const refsNote = () => (lost.length ? 'The check reloaded the page: ' + (lost.length === had.length ? 'all ' + had.length + ' references (@N) are gone' : lost.length + ' of ' + had.length + ' references are gone (' + lost.slice(0, 8).map((n) => '@' + n).join(', ') + (lost.length > 8 ? ', …' : '') + '), the rest still work') + '. Call outline for new ones.' : '')
    const byMarks = !a.select && meta.block, ref = /^@\d+$/.test(meta.select)
    const target = a.select || meta.select, MARK = 'data-mg-cmp'
    const blockSel = async () => {
      if (!byMarks) return REF(target)
      for (let i = 0; i < 8; i++) {
        if (!ref && await C.call('/eval', { tab: page, js: '!!document.querySelector(' + JSON.stringify(target) + ')' }).catch(() => true)) return target
        if (await C.call('/eval', { tab: page, js: onPage(refs.findBlock, { block: meta.block, mark: MARK }) })) return '[' + MARK + ']'
        await sleep(400)
      }
      return null
    }
    try {
      for (const st of states) {
        const def = defs.find((d) => d && d.name === st)
        if (def && !def.steps) { fileOnly.push(st); continue }
        await fresh()
        if (def && def.steps) await C.call('/steps', { tab: page, steps: prepSteps(def.steps) })
        await Promise.all([C.call('/eval', toState(R, st)), C.call('/eval', toState(O, st))])
        await numberSnippet(C, O, R)
        const blockAt = await blockSel()
        const [kr, ko, kp] = await Promise.all([
          C.call('/eval', { tab: R, js: onPage(snippet.skeleton, FILE) }), C.call('/eval', { tab: O, js: onPage(snippet.skeleton, FILE) }),
          blockAt && C.call('/eval', { tab: page, js: onPage(snippet.skeleton, { select: blockAt }) })])
        if (!kp) throw new Error('compare: the block ' + target + ' was not found after the page reloaded (menus and other states opened by hand are closed by a reload). Pass select with a CSS selector of the block on this page')
        const ids = (skel) => Object.fromEntries([...snippet.align(kp, skel)].map(([k, v]) => [k, v]))
        await C.call('/eval', { tab: page, js: onPage(snippet.applyIds, { map: ids(kr), attr: 'data-msr', keep: true }) })
        await C.call('/eval', { tab: page, js: onPage(snippet.applyIds, { map: ids(ko), attr: 'data-mso' }) })
        const [ir, io] = await Promise.all(['data-msr', 'data-mso'].map((attr) => C.call('/eval', { tab: page, js: onPage(snippet.idsInfo, { attr, box: '[' + attr + ']' }) })))
        const pre = (o, p) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [p + k, v]))
        const both = await C.call('/eval', { tab: page, js: onPage(pageSpec, { selectors: { ...pre(ir && ir.sel, 'r'), ...pre(io && io.sel, 'o') } }) })
        const part = (p) => Object.fromEntries(Object.entries(both || {}).filter(([k]) => k.startsWith(p)).map(([k, v]) => [k.slice(1), v]))
        const pr = { info: ir, spec: part('r') }, po = { info: io, spec: part('o') }
        const fileInfo = async (tab) => { const info = await C.call('/eval', { tab, js: onPage(snippet.idsInfo, { attr: 'data-mokt-id', box: '.mg-extract' }) }); return { info, spec: await C.call('/eval', { tab, js: onPage(pageSpec, { selectors: info.sel }) }) } }
        const fr = await fileInfo(R), fo = await fileInfo(O)
        const onPageNow = idDiffLines(fo.spec, po.spec, fo.info, po.info, tol, true).changes
        const inReturned = new Map(idDiffLines(fo.spec, fr.spec, fo.info, fr.info, tol, true).changes.map((c) => [c.id + '.' + c.prop, c]))
        const after = (v) => String(v || '').split(' → ').pop().trim()
        const mine = []
        for (const c of onPageNow) {
          const f = inReturned.get(c.id + '.' + c.prop)
          if (!f) mine.push(c)
          else if (c.prop && after(f.value) !== after(c.value)) mine.push({ ...c, line: c.line + ' · file: ' + after(f.value) })
        }
        conflicts.push({ state: st, lines: mine.map((c) => c.line) })
        const clash = new Set(mine.map((c) => c.id + '.' + c.prop))
        const todo = idDiffLines(pr.spec, fr.spec, pr.info, fr.info, tol, true)
        left.push({ state: st, lines: todo.changes.filter((c) => !clash.has(c.id + '.' + c.prop)).map((c) => c.line).concat(todo.lines.slice(todo.changes.length)) })
      }
    } catch (e) {
      await keepRefs()
      if (refsNote() && e && e.message) e.message += '. ' + refsNote()
      throw e
    } finally { await C.call('/eval', { tab: page, js: '(() => { for (const a of ["data-msr", "data-mso", "data-mskel", "data-mg-cmp"]) for (const e of document.querySelectorAll("[" + a + "]")) e.removeAttribute(a); return true })()' }).catch(() => {}) }
    await keepRefs()
    const l = byStates(left, 'left · '), c = byStates(conflicts, 'conflict · ')
    const checked = states.filter((s) => !fileOnly.includes(s))
    const n = (list, st) => ((list.find((x) => x.state === st) || {}).lines || []).length
    const summary = checked.map((st) => st + ': ' + (n(left, st) || n(conflicts, st) ? [n(left, st) && n(left, st) + ' left', n(conflicts, st) && n(conflicts, st) + ' conflict' + (n(conflicts, st) > 1 ? 's' : '')].filter(Boolean).join(', ') : 'matches')).join(' · ')
    const head = 'transfer check · snippet ' + id + ' · ' + (meta.name || 'block') + ' · block ' + target + ' · ' + summary + (fileOnly.length ? ' · ' + fileOnly.join(', ') + ': in the file only' : '')
    const notes = []
    if (l.length) notes.push('left: values page → returned file — move them into the project.')
    if (c.length) notes.push('conflict: values original snippet → page now — changed on the page since the snippet was made; "· file: X" — the returned file changed it too, to X. Keep the page value or ask, do not overwrite blindly.')
    if (!l.length && !c.length) notes.push('The page matches the returned file' + (fileOnly.length ? ' (except ' + fileOnly.join(', ') + ', checked in the file only)' : '') + '.')
    if (refsNote()) notes.push(refsNote())
    return [head, ...(a.full ? l : l.slice(0, 30)), ...c.slice(0, 15), ...notes].join('\n')
  })
}

async function snippetDiff(C, a) {
  const { id, back, original, meta } = loadSnippet(tilde(String(a.snippet)))
  const tol = a.tolerance === undefined ? 0.5 : +a.tolerance
  return withSnippetDocs(C, { o: original, r: back }, async (open) => {
    const O = await open('o'), R = await open('r')
    const states = meta.states && meta.states.length ? meta.states : ['Default']
    const per = []
    for (const st of states) {
      await Promise.all([C.call('/eval', toState(O, st)), C.call('/eval', toState(R, st))])
      await numberSnippet(C, O, R)
      const side = async (tab) => { const info = await C.call('/eval', { tab, js: onPage(snippet.idsInfo, { attr: 'data-mokt-id', box: '.mg-extract' }) }); return { info, spec: await C.call('/eval', { tab, js: onPage(pageSpec, { selectors: info.sel }) }) } }
      const x = await side(O), y = await side(R)
      per.push({ state: st, lines: idDiffLines(x.spec, y.spec, x.info, y.info, tol).lines })
    }
    const out = byStates(per)
    const head = 'snippet ' + id + ' · ' + (meta.name || 'block') + ' from ' + meta.url + ' · block ' + meta.select + ' · '
      + (out.length ? out.length + ' change' + (out.length === 1 ? '' : 's') + ' (values: original → returned)' : 'no changes')
    const shown = a.full ? out : out.slice(0, 30)
    const tail = shown.length < out.length ? ['… ' + (out.length - shown.length) + ' more (full: true — all)'] : []
    const hint = out.length ? ['Move these into the project\'s own styles and markup.'] : []
    return [head, ...shown, ...tail, ...hint].join('\n')
  })
}
async function loadProblem(C, tab) {
  const js = `(() => { const n = performance.getEntriesByType('navigation')[0]; return JSON.stringify({ href: location.href, status: n && n.responseStatus || 0 }) })()`
  let r
  try { r = JSON.parse(await C.call('/eval', { tab, js })) } catch (_e) { return '' }
  if (/^chrome-error:/.test(r.href)) return 'the page did not load (browser error page)'
  if (r.status >= 400) return 'the server answered ' + r.status
  return ''
}
async function doTransfer(C, a) {
  const sel = (i) => (Array.isArray(a.select) ? a.select[i] : a.select)
  if (!a.a || !a.b || !sel(0) || !sel(1)) throw new Error('compare transfer: needs a (reference), b (component) and select — CSS of the block, or [reference, component]')
  if (Array.isArray(a.viewport)) throw new Error('compare transfer: one viewport per call for now')
  if (a.selectors || a.snippet) throw new Error('compare transfer: pairs are found by place — drop selectors / snippet')
  const base = outFile(a.out, safe(a.name || 'transfer'), '.png').replace(/\.png$/i, '')
  const opened = []
  try {
    const side = async (s, i) => {
      if (!s || (!s.tab && !s.url)) throw new Error('compare transfer: ' + 'ab'[i] + ' needs tab or url')
      const v = s.viewport || a.viewport
      const t = await aim(C, Object.assign({}, s, { viewport: v }))
      if (t.opened) opened.push(t.opened)
      const bad = await loadProblem(C, t.tab)
      if (bad) throw new Error('compare transfer: ' + 'ab'[i] + ' (' + (i ? 'component' : 'reference') + ') ' + (s.url || 'tab ' + s.tab) + ' — ' + bad + '; nothing compared')
      let page
      try { page = await evalSized(C, Object.assign({}, t, { viewport: v }), onPage(transfer.pageTransfer, { select: REF(sel(i)) })) }
      catch (e) { throw new Error(String(e.message || e).replace(/^(Error: )+/, '').replace('compare transfer:', 'compare transfer: ' + 'ab'[i] + ' (' + (i ? 'component' : 'reference') + '):')) }
      const shot = await doShot(C, { tab: t.tab, viewport: v, select: sel(i), out: base + '-' + 'ab'[i] + '.png' })
      return { page, shot }
    }
    const A = await side(a.a, 0), B = await side(a.b, 1)
    const { pairs, unchecked } = transfer.pairUp(A.page.items, B.page.items)
    const png = (x) => ({ png: fs.readFileSync(x.shot.path, 'base64'), clip: x.shot.clip })
    const images = pairs.filter(([x]) => x.kind === 'image').map(([x, y]) => [x.box, y.box])
    const first = await isolated(C, transfer.pagePairs, { a: png(A), b: png(B), images, places: [] })
    const places = transfer.observe(A.page.items, B.page.items, pairs, first.delta, B.page.vw).map((p, i) => Object.assign({ n: i + 1 }, p))
    let sheet
    if (places.length) {
      const second = await isolated(C, transfer.pagePairs, { a: png(A), b: png(B), images: [], places: places.slice(0, 6) })
      if (second.sheet) { sheet = base + '-pairs.png'; fs.writeFileSync(sheet, Buffer.from(second.sheet, 'base64')) }
    }
    const r = { window: B.page.vw + '×' + B.page.vh, pairs: pairs.length, unchecked, places, sheet, frameOnly: pairs.length === 1 && A.page.items[0].kind === 'root' && B.page.items[0].kind === 'root' && A.page.items.length === 1 && B.page.items.length === 1 }
    return { text: transfer.text(r), places: places.map((p) => ({ n: p.n, title: p.title, a: p.a, b: p.b })), unchecked, sheet, a: { shot: A.shot.path }, b: { shot: B.shot.path } }
  } finally {
    for (const t of opened) await C.call('/close', { tab: t, back: backOf.get(String(t)) }).catch(() => {})
  }
}
const visual = require('./lib/visual.js'), textFit = require('./lib/text-fit.js')
const seenA = new Map(), SEEN_MS = 20 * 60000
const localPage = (u) => { try { const h = new URL(u); return h.protocol !== 'http:' && h.protocol !== 'https:' || /^(localhost|.*\.(localhost|local|test)|127\..*|10\..*|192\.168\..*|\[.*\])$/.test(h.hostname) } catch (_e) { return true } }
const keepStop = (pa, stop, was) => { const own = stop.own || (was ? was.own : []), at = (m) => stop.found.filter((f) => !!f.moves === m).map((f) => f.box); return { pa, own, moving: [...own, ...at(true)], firm: at(false) } }
async function doVisual(C, a) {
  if (!a.a || !a.b) throw new Error('compare: needs a and b')
  if (Array.isArray(a.viewport)) throw new Error('compare: one viewport per call for a whole-page check')
  const notes = [], opened = []
  let srv, canvas
  try {
    const picture = (s) => {
      const f = path.resolve(tilde(s.image)), buf = fs.readFileSync(f)
      if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('compare: ' + f + ' is not a PNG')
      const v = viewports({ viewport: a.viewport }, false)[0] || {}, w = v.width || 1440, k = buf.readUInt32BE(16) / w, h = Math.round(buf.readUInt32BE(20) / k)
      if (Math.abs(k - Math.round(k * 2) / 2) > 0.001 || k < 0.5) throw new Error('compare: the picture is ' + buf.readUInt32BE(16) + ' px wide — that is not 1x, 1.5x, 2x or 3x of a ' + w + ' px window; pass viewport with the width of the design. One block of a site against its snippet: a: {tab}, b: {url}, selectors: {block: [on the site, \'[data-mokt-snippet]\']}, shot: {select: [same two]}, pixels: true')
      return { image: buf.toString('base64'), k, m: { h, w, vh: Math.min(v.height || 900, h), anchors: [] } }
    }
    const side = async (s, label) => {
      if (!s.tab && !s.url) throw new Error('compare: ' + label + ' needs tab or url')
      if (s.tab && !s.url && await personTab(C, s.tab)) { s = { ...s, tab: undefined, url: await C.call('/eval', { tab: s.tab, js: 'location.href' }) }; notes.push(label + " is the person's tab: compared a fresh copy of its address instead") }
      const t = await aim(C, { ...s, viewport: s.viewport || a.viewport })
      if (t.opened) opened.push(t.opened)
      const bad = await loadProblem(C, t.tab)
      if (bad) throw new Error('compare: ' + label + ' — ' + bad + '; nothing compared')
      return { t, m: await evalSized(C, t, onPage(visual.pageAnchors)) }
    }
    if (a.b.image) throw new Error('compare: the picture goes to a, the page to b')
    const key = a.a.url && !a.a.tab && !a.a.image && (!localPage(a.a.url) || process.env.MOKT_COMPARE_KEEP_LOCAL) ? JSON.stringify([a.a.url, a.a.viewport || a.viewport || 0, a.a.guest || a.guest || 0, await C.isBridge()]) : ''
    for (const [k, v] of seenA) if (Date.now() - v.at > SEEN_MS || a.fresh && k === key) seenA.delete(k)
    const old = seenA.get(key)
    const A = a.a.image ? picture(a.a) : old ? { m: old.m } : await side(a.a, 'a'), B = await side(a.b, 'b'), vh = A.m.vh
    if (old) notes.push('a is taken from the comparison ' + Math.max(1, Math.round((Date.now() - old.at) / 60000)) + ' min ago, only b was opened; if the site changed: fresh: true')
    if (A.m.w !== B.m.w || (vh !== B.m.vh && !A.image)) throw new Error('compare: windows differ (' + A.m.w + '×' + vh + ' and ' + B.m.w + '×' + B.m.vh + ') — pass viewport')
    const sh = visual.shifts(A.m, B.m)
    const viaBridge = await C.isBridge(), size = (t) => sizeStep(viewports(t, viaBridge)[0])
    const shoot = async (x, y, pause = 0, fast = false) => { const r = await C.call('/shot', { tab: x.t.tab, steps: size(x.t), prep: onPage(visual.pageStop, { y, pause, flat: !!A.image, fast }), scale: A.k || 1, quick: fast }); return { png: r.png, ...r.info } }
    srv = require('node:http').createServer((_q, res) => { res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'" }); res.end('<!doctype html><title>Mokt</title>') })
    await new Promise((ok, no) => srv.once('error', no).listen(0, '127.0.0.1', ok))
    const url = 'http://127.0.0.1:' + srv.address().port + '/'
    canvas = await C.call('/open', { url })
    if (A.image) await C.call('/eval', { tab: canvas.tabId, js: onPage(visual.loadPicture, { image: A.image }) })
    const slice = async (y) => ({ png: await C.call('/eval', { tab: canvas.tabId, js: onPage(visual.slicePicture, { y, h: vh, k: A.k }) }), y, els: null })
    const diff = (images, keep) => C.call('/eval', { tab: canvas.tabId, js: onPage(visual.diffStop, { images, url, keep, k: A.k }) })
    const MAX = 40, n = Math.min(MAX, Math.max(1, Math.ceil(A.m.h / vh))), stops = [], kept = [], fits = [], fitted = new Set(), unread = []
    let fitMs = 8000, fitLeft = 0
    for (let i = 0; i < n; i++) {
      const y = Math.max(0, Math.min(i * vh, A.m.h - vh))
      const was = old && old.stops[i], yb = Math.max(0, y + sh.at(y, vh))
      let [pa, pb] = await Promise.all([was ? was.pa : A.image ? slice(y) : shoot(A, y), shoot(B, yb, 0, !!was)])
      let d = await diff([pa.png, pb.png], i)
      const news = (bs, known) => bs.some((b) => !known.some((o) => visual.over(b, o) > 0.5 * b[2] * b[3]))
      if (was && news(d.boxes, was.moving)) { pb = await shoot(B, yb); d = await diff([pa.png, pb.png], i) }
      const stop = { ya: pa.y, yb: pb.y, ratio: d.ratio, keep: i, boxes: d.boxes, found: [] }
      if (d.boxes.length) {
        let own = was ? was.own : []
        if (!was || news(d.boxes, [...was.moving, ...was.firm])) {
          const [a2, b2] = await Promise.all([A.image || was ? pa : shoot(A, pa.y, 1200), shoot(B, pb.y, 1200)])
          own = [...own, ...(a2 === pa ? [] : (await diff([pa.png, a2.png])).boxes), ...(await diff([pb.png, b2.png])).boxes]
        }
        stop.own = own
        const own1 = (box) => own.some((o) => visual.over(box, o) > 0.3 * box[2] * box[3])
        if (A.image) {
          const live = d.boxes.filter(own1), boxes = d.boxes.filter((b) => !own1(b)), els = visual.touched(boxes, pb.els).filter((e) => !own1([e[2], e[3], e[4], e[5]]))
          const got = els.length ? await C.call('/eval', { tab: canvas.tabId, js: onPage(visual.measureStop, { images: [pa.png, pb.png], rects: els.map((e) => [e[2], e[3], e[4], e[5], !!e[1]]), k: A.k }) }) : []
          stop.found = visual.pictureFindings(boxes, els, got).concat(live.map((box) => ({ box, ...visual.label(box, pb.els, pb.els), moves: true })))
          const t0 = Date.now()
          if (boxes.length && fitMs > 0) {
            const f = await textFit.fitTexts({ boxes, y: pa.y, png: pb.png, k: A.k, done: fitted, until: t0 + fitMs, page: (fn, arg) => C.call('/eval', { tab: B.t.tab, js: onPage(fn, arg) }), canvas: (fn, arg) => C.call('/eval', { tab: canvas.tabId, js: onPage(fn, arg) }), shot: (fn, arg) => C.call('/shot', { tab: B.t.tab, steps: [], prep: onPage(fn, arg), scale: A.k, quick: true }) })
            fits.push(...f.fits); fitLeft += f.skipped; unread.push(...f.unread); fitMs -= Date.now() - t0
          }
        } else stop.found = visual.findings(d.boxes, pa.els, pb.els, own1)
      }
      if (key) kept.push(keepStop(pa, stop, was))
      delete stop.own
      stops.push(stop)
    }
    if (key) { seenA.delete(key); seenA.set(key, { at: old ? old.at : Date.now(), m: A.m, stops: kept }); if (seenA.size > 2) seenA.delete(seenA.keys().next().value) }
    const rows = stops.filter((s) => s.found.some((f) => !f.moves)).sort((p, q) => q.ratio - p.ratio).slice(0, 8).sort((p, q) => p.ya - q.ya)
    let file
    if (rows.length) {
      file = outFile(a.out, safe(a.name || 'compare'), '.png').replace(/\.png$/i, '') + '-pairs.png'
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, Buffer.from(await C.call('/eval', { tab: canvas.tabId, js: onPage(visual.composePairs, { rows }) }), 'base64'))
    }
    const cut = n * vh < A.m.h ? n * vh : 0
    if (A.image) notes.push('a is a picture: boxes are named by the elements of b; sizes and colors are measured from pixels (drawn size — the glyphs or shape itself, not the CSS box); if a block is inserted or missing, everything below it differs — fix the top one first')
    if (unread.length) notes.push('text not measured, its place in the picture is shifted or covered: ' + unread.slice(0, 5).join(', ') + (unread.length > 5 ? ' +' + (unread.length - 5) : '') + ' — fix positions and compare again')
    if (fitLeft) notes.push('text fit stopped at its 8 s limit: ' + fitLeft + ' more text style' + (fitLeft > 1 ? 's' : '') + ' not tried — fix these and compare again')
    const v = { a: A.m, b: B.m, stops, file, notes, cut, fits: fits.map(textFit.fitLine) }
    return { visual: visual.visualText(v), same: !cut && A.m.h === B.m.h && stops.every((s) => !s.found.length), stops: stops.map(({ keep, boxes, ...s }) => s), fits: fits.length ? fits : undefined, file }
  } finally {
    if (canvas) await C.call('/close', { tab: canvas.tabId, back: canvas.back }).catch(() => {})
    if (srv) srv.close()
    if (a.a.image && a.b.tab && !opened.length) await C.call('/eval', { tab: a.b.tab, js: 'window.__mgFlat && window.__mgFlat()' }).catch(() => {})
    for (const t of opened) await C.call('/close', { tab: t, back: backOf.get(String(t)) }).catch(() => {})
  }
}
async function samePixelStart(C, ta, tb, sa, sb) {
  const at = (t, s) => C.call('/eval', { tab: t, js: '(() => { const e = document.querySelector(' + JSON.stringify(REF(s)) + '); if (!e) return null; const q = e.getBoundingClientRect(); return [q.left + scrollX, q.top + scrollY, q.width, q.height] })()' })
  const pa = await at(ta, sa), pb = await at(tb, sb)
  if (!pa || !pb) return null
  const fr = (v) => ((v % 1) + 1) % 1, d = [0, 1].map((i) => Math.round(fr(pa[i] - pb[i]) * 64) / 64), far = (v) => Math.min(v, 1 - v) > 0.04
  if (!d.some(far)) return null
  await C.call('/eval', { tab: tb, js: '(() => { const h = document.documentElement, s = getComputedStyle(h), n = (k) => parseFloat(s[k]) || 0; window.__mgHalf = h.getAttribute("style"); h.style.setProperty("padding-left", n("paddingLeft") + ' + d[0] + ' + "px", "important"); h.style.setProperty("margin-right", n("marginRight") - ' + d[0] + ' + "px", "important"); h.style.setProperty("padding-top", n("paddingTop") + ' + d[1] + ' + "px", "important"); return 1 })()' })
  const undo = () => C.call('/eval', { tab: tb, js: '(() => { const h = document.documentElement; if (window.__mgHalf == null) h.removeAttribute("style"); else h.setAttribute("style", window.__mgHalf); delete window.__mgHalf; return 1 })()' }).catch(() => {})
  const now = await at(tb, sb).catch(() => null)
  const ok = now && [0, 1].every((i) => !far(fr(pa[i] - now[i]))) && Math.abs(now[2] - pb[2]) < 0.02 && Math.abs(now[3] - pb[3]) < 0.02
  if (!ok) await undo()
  return { undo: ok ? undo : null, note: ok ? 'b shifted by a fraction of a pixel for the shot, to start like a' : 'a and b start at different fractions of a pixel: text may differ at the edges only because of that' }
}
async function doCompare(C, a) {
  if (a.pixels && !a.selectors && !a.map && !a.snippet && a.shot && a.shot.select) a = Object.assign({}, a, { selectors: { block: a.shot.select } })
  let widthNote
  if (a.viewport === undefined && !a.shot?.viewport && a.a && a.b && !a.a.viewport && !a.b.viewport && !(await C.isBridge())) {
    const kept = [a.a, a.b].map((s) => (s.tab && !s.url && tabViewport.get(String(s.tab))) || { width: 1440, height: 900 }), w = kept.map((v) => v.width || v)
    if (w[0] !== w[1]) { a = Object.assign({}, a, { viewport: kept[w[0] > w[1] ? 0 : 1] }); widthNote = 'the tabs were ' + w[0] + ' and ' + w[1] + ' px wide — both measured at ' + Math.max(...w) + '; another width: viewport' }
  }
  if (a.pixels && !a.selectors && !a.map && !a.shot && !a.snippet) return doVisual(C, a)
  if (!a.a || !a.b || (!a.selectors && !a.map)) throw new Error('compare: needs a, b and selectors (or pixels: true — the whole page by eye, or map: true to pick pairs itself, or snippet: path of a returned snippet)')
  if (a.pixels && !a.shot) throw new Error('compare: pixels requires shot')
  if (a.shot?.viewport !== undefined && a.viewport !== undefined && JSON.stringify(a.shot.viewport) !== JSON.stringify(a.viewport))
    throw new Error('compare: viewport and shot.viewport differ — pass one size, it is used for both the measurement and the shot')
  const viewport = a.shot?.viewport || a.viewport
  if (a.shot && Array.isArray(viewport) && viewport.length !== 1) throw new Error('compare: use one viewport for a pair of shots')
  const base = (a.shot || a.map) && outFile(a.shot?.out || a.out, safe(a.shot?.name || a.name || 'compare'), '.png').replace(/\.png$/i, '')
  const tol = a.tolerance === undefined ? 0.5 : +a.tolerance
  const pickSel = (i) => (Array.isArray(a.selectors) ? a.selectors : Object.fromEntries(Object.entries(a.selectors || {}).map(([k, v]) => [k, Array.isArray(v) ? v[i] : v])))
  const side = async (s, label, before) => {
    if (!s || (!s.tab && !s.url)) throw new Error('compare: ' + label + ' needs tab or url')
    const v = s.viewport || viewport
    const r = await doSpec(C, Object.assign({ selectors: pickSel(label === 'a' ? 0 : 1), props: a.props, steps: s.steps, vis: !!a.map }, s, { viewport: v }))
    let shot = null
    if (a.shot || (a.map && label === 'b')) {
      const sel = Array.isArray(a.shot?.select) ? { select: a.shot.select[label === 'a' ? 0 : 1] } : {}
      if (before) await before(r.tabId || s.tab)
      shot = await doShot(C, { ...(a.shot || { full: true }), ...sel, viewport: v, url: undefined, tab: r.tabId || s.tab, out: base + '-' + label + '.png' })
    }
    return Object.assign(r, { shot: shot && shot.path, shotInfo: shot })
  }
  let auto = null
  if (!a.selectors) {
    const prep = async (s, label) => {
      if (!s || (!s.tab && !s.url)) throw new Error('compare: ' + label + ' needs tab or url')
      const v = s.viewport || viewport
      const t = await aim(C, Object.assign({}, s, { viewport: v }))
      const bad = await loadProblem(C, t.tab)
      if (bad) { if (t.opened) await C.call('/close', { tab: t.opened, back: backOf.get(String(t.opened)) }).catch(() => {}); throw new Error('compare: ' + label + ' ' + (s.url || 'tab ' + s.tab) + ' — ' + bad + '; nothing compared') }
      const sk = await evalSized(C, t, onPage(autoPairs.pageSkeleton, { select: Array.isArray(a.select) ? a.select[label === 'a' ? 0 : 1] : a.select }))
      return { s: Object.assign({}, s, { url: undefined, tab: t.tab, steps: undefined, opened: t.opened }), sk }
    }
    const pa = await prep(a.a, 'a'), pb = await prep(a.b, 'b')
    a.a = pa.s; a.b = pb.s
    const m = autoPairs.matchPairs(pa.sk, pb.sk)
    if (process.env.MOKT_AUTO_DEBUG) fs.writeFileSync(process.env.MOKT_AUTO_DEBUG, JSON.stringify({ a: pa.sk, b: pb.sk, m }, null, 1))
    a = Object.assign({}, a, { selectors: autoPairs.toSelectors(m) })
    auto = { paired: m.pairs.length, missing: m.missing.length, extra: m.extra.length, ambiguous: m.ambiguous, partial: pa.sk.partial || pb.sk.partial, skipped: m.skipped,
      nodes: [pa.sk.nodes.length, pb.sk.nodes.length], opened: [pa.s.opened, pb.s.opened] }
  }
  const pair = a.pixels && a.shot && a.shot.select ? [].concat(a.shot.select, a.shot.select).slice(0, 2) : null
  const A = await side(a.a, 'a')
  let half = null
  const B = await side(a.b, 'b', pair && (async (t) => { half = await samePixelStart(C, A.tabId || a.a.tab, t, pair[0], pair[Array.isArray(a.shot.select) ? 1 : 0]).catch(() => null) })).finally(() => half && half.undo && half.undo())
  if (auto) { A.tabId = A.tabId || auto.opened[0]; B.tabId = B.tabId || auto.opened[1] }
  const result = specDiff(A.spec, B.spec, tol, a.positions)
  const pixels = a.pixels ? await comparePixels(C, A.shot, B.shot, base + '-diff.png') : undefined
  if (pixels && half) pixels.note = half.note
  let map
  if (a.map) {
    const info = B.shotInfo || {}
    const wm = /^(\d+)×(\d+)/.exec(info.window || '')
    const view = wm ? { w: +wm[1], h: +wm[2] } : null
    const where = async (x, side) => x.url || (await C.call('/eval', { tab: side.tabId, js: 'location.href.split("#")[0]' }).catch(() => x.tab))
    const pair = JSON.stringify([await where(a.a, A), await where(a.b, B), auto ? 'auto:' + JSON.stringify(a.select || '') : Object.keys(A.spec).sort(), view && view.w])
    const before = compareMap.rank(result, A.spec, B.spec, view, compareMap.isAccepted(compareMap.loadAccepted(pair)))
    const seen = compareMap.peek(pair, [...before.issues, ...before.accepted])
    const acc = compareMap.accept(pair, a.accept, result, A.spec, B.spec, seen)
    const ranked = compareMap.rank(result, A.spec, B.spec, view, compareMap.isAccepted(acc.list))
    const keys = [...new Set([...Object.keys(A.spec), ...Object.keys(B.spec)])]
    const paired = keys.filter(k => A.spec[k] && B.spec[k] && !A.spec[k].error && !B.spec[k].error)
    const equal = new Set(auto ? [] : paired)
    for (const g of result.groups) equal.delete(g.selector)
    const scope = JSON.stringify([auto ? null : a.selectors, a.props, tol, a.positions, view?.h, a.a.viewport, a.b.viewport])
    const memo = compareMap.number(pair, [...ranked.issues, ...ranked.accepted], { equal, scope })
    const shown = ranked.issues
    const unchecked = result.unchecked
    const accInfo = { empty: !paired.length && !result.groups.length, coverage: auto ? '' : paired.length + '/' + keys.length + ' paired', accepted: ranked.accepted, unknown: acc.unknown, changed: acc.changed, unchecked }
    let file
    const fr = info.clip ? compareMap.frames(shown, info.clip) : []
    if (B.shot && fr.length) {
      const k = (+String(info.px || '').split('×')[0] || 0) / (info.clip.width || 1) || 1
      try {
        const png = await isolated(C, compareMap.drawMap, { image: fs.readFileSync(B.shot, 'base64'), frames: fr, k })
        file = base + '-map.png'; fs.writeFileSync(file, Buffer.from(png, 'base64'))
      } catch (_e) {  }
    }
    const sk = (auto && auto.skipped) || {}, skippedN = (sk.pairs || 0) + (sk.missing || 0) + (sk.extra || 0)
    const autoLine = auto ? 'auto: ' + auto.paired + ' paired' + (auto.missing ? ' · ' + auto.missing + ' only on the site' : '') + (auto.extra ? ' · ' + auto.extra + ' only on the stand' : '')
      + (auto.ambiguous.length ? ' · unchecked ' + auto.ambiguous.length + ' (no sure pair: ' + auto.ambiguous.slice(0, 3).map((n) => n.role + (n.name ? ' «' + n.name.slice(0, 24) + '»' : '')).join(', ') + (auto.ambiguous.length > 3 ? '…' : '') + ')' : '')
      + (auto.partial ? ' · page too big: checked the first ' + Math.max(...auto.nodes) + ' elements — narrow with select' : '')
      + (skippedN ? ' · NOT measured ' + skippedN + ' (' + [sk.pairs && sk.pairs + ' pairs', sk.missing && sk.missing + ' only on the site', sk.extra && sk.extra + ' only on the stand'].filter(Boolean).join(', ') + ', over the limit) — narrow with select' : '') : ''
    const mapText = compareMap.text(result, shown, memo, file, view, accInfo)
    map = { text: (autoLine ? autoLine + '\n' : '') + mapText, issues: shown, accepted: ranked.accepted.length ? ranked.accepted.map((i) => i.id) : undefined, file }
  }
  return { ...result, pixels, map, widthNote, a: { tabId: A.tabId, shot: A.shot }, b: { tabId: B.tabId, shot: B.shot }, aSpec: a.full ? A.spec : undefined, bSpec: a.full ? B.spec : undefined }
}
async function canvasFrames(C, a) {
  const out = {}
  let keys = []
  try { keys = await C.call('/eval', { tab: a.tab, js: onPage(pageCanvasMark, { select: REF(a.select) }) }) || [] } catch (_e) { return out }
  for (const k of keys) {
    try {
      const r = await C.call('/shot', { tab: a.tab, steps: [], prep: SHOT_PREP({ select: '[data-mg-cv="' + k + '"]', hide: [], rects: {} }) })
      if (r && r.png) out[k] = 'data:image/png;base64,' + r.png
    } catch (_e) {  }
  }
  return out
}
const doExtract = (C, a) => keepScroll(C, a, () => extractRun(C, a))
async function extractRun(C, a) {
  if (a.view === 'lean' && a.inline) throw new Error('extract: view:"lean" and inline:true together — pick one: lean to read the block, inline for the full HTML and CSS')
  if (a.view === 'text' && a.inline) throw new Error('extract: view:"text" is text and links only — without inline')
  if (a.view !== undefined && a.view !== 'lean' && a.view !== 'text') throw new Error('extract: view can only be "lean" or "text"')
  a = await aim(C, a)
  try {
    if (a.view !== 'text') return await extractBlock(C, a)
    const t = await extractText(C, a.snippet ? Object.assign({}, a, { out: undefined }) : a)
    return a.snippet ? Object.assign(await extractBlock(C, Object.assign({}, a, { steps: undefined })), { text: t }) : t
  } catch (e) {
    if (!/is not a valid selector|extract: no "/.test((e && e.message) || '')) throw e
    const text = findText.words(a.select)
    const res = text ? await C.call('/eval', { tab: a.tab, js: onPage(findText.pageFindText, { text }) }).catch(() => null) : null
    throw new Error((a.opened ? 'tab ' + a.opened + ' stays open. ' : '') + findText.hint(a.select, text, res))
  }
}
const blockText = require('./lib/block-text.js')
const closedDom = require('./lib/closed.js')
async function extractText(C, a) {
  const r = await evalSized(C, Object.assign({}, a, { reveal: false }), onPage(blockText.pageBlockText, { select: REF(a.select) }))
  if (r.error) throw new Error(r.error)
  const hosts = await C.call('/eval', { tab: a.tab, js: onPage(closedDom.pageClosed, { select: REF(a.select) }), closed: true }).catch(() => null)
  if (hosts && hosts.checked) r.unread = (r.unread || []).concat(hosts.list)
  r.note = closedDom.unchecked(hosts)
  try { injectWarn(pageInjection({ texts: [r.text] })) } catch (_e) {  }
  const t = (a.opened ? 'tab ' + a.opened + '\n' : '') + blockText.format(r)
  if (t.length <= blockText.MAX) return t
  const file = outFile(a.out, 'text-' + safe(nameFor(a, 'block', r.url + ' ' + a.select)), '.txt')
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, t)
  return blockText.clip(t, r.links.length, file)
}
const { pasteable } = require('./lib/scoped.js')
const takenBlocks = new Map()
const removedText = (list) => ['passwords', 'hidden', 'comments'].map((k) => [Math.max(...list.map((x) => x[k])), { passwords: 'password value', hidden: 'hidden field value', comments: 'comment' }[k]]).filter(([n]) => n).map(([n, w]) => n + ' ' + w + (n > 1 ? 's' : '')).join(', ') || undefined
async function extractBlock(C, a) {
  const scroll = a.scroll === true ? await scrollStyles.run(C, a.tab, { select: REF(a.select) }).catch(() => []) : []
  const fixedBlock = a.scroll === true ? false : await C.call('/eval', { tab: a.tab, js: '(() => { for (let e = document.querySelector(' + JSON.stringify(REF(a.select)) + '); e && e !== document.body; e = e.parentElement) if (/^(fixed|sticky)$/.test(getComputedStyle(e).position)) return true; return false })()' }).catch(() => false)
  let first = a
  if (await keepPosition(C, a)) a = first = Object.assign({}, a, { reveal: false, revealKept: POSITION_KEPT })
  else if (a.reveal === true) first = Object.assign({}, a, { steps: [{ reveal: true }].concat(a.steps || []) })
  else if (wantsReveal(a)) first = Object.assign({}, a, { reveal: false, steps: [{ eval: '(() => { ' + PAGE_JS + '\nreturn ' + onPage(pageBlockReveal, REF(a.select)) + ' })()' }].concat(a.steps || []) })
  const canvases = await canvasFrames(C, a)
  if (a.snippet) await C.call('/eval', { tab: a.tab, js: onPage(snippet.markIds, { select: REF(a.select) }) })
  const block = a.snippet ? await C.call('/eval', { tab: a.tab, js: onPage(refs.noteBlock, { select: REF(a.select) }) }).catch(() => null) : null
  const stepped = !!a.snippet && [].concat(a.states || []).some((st) => st && st.steps)
  let extraSheets
  let r = await evalSized(C, Object.assign({}, first, { closed: true }), onPage(pageExtract, { select: REF(a.select), canvases, states: stepped }))
  const far = (r.stats.skippedSheets || []).filter((u) => /^https?:/.test(u))
  if (far.length) {
    const extra = []
    for (const href of far.slice(0, 40)) {
      try { const res = await fetch(href, { signal: AbortSignal.timeout(15000) }); if (res.ok) extra.push({ href, text: await res.text() }) } catch (_e) {  }
      if (extra.reduce((n, x) => n + x.text.length, 0) > 8e6) break
    }
    if (extra.length) { extraSheets = extra; r = await evalSized(C, Object.assign({}, a, { steps: undefined, closed: true }), onPage(pageExtract, { select: REF(a.select), extra, canvases, states: stepped })) }
  }
  safeBlock(r)
  await injectCheck(C, a.tab, a.select)
  const scrolledCss = scrollStyles.css(scroll); if (scrolledCss) r.css += '\n\n' + scrolledCss
  const blockKey = r.url + ' ' + a.select, name = nameFor(a, 'block', blockKey)
  if (a.snippet) {
    const v = viewports(a, await C.isBridge())[0]
    const states = []
    try {
      for (const st of [].concat(a.states || [])) {
        if (!st || !st.name) continue
        if (st.steps) {
          const x = safeBlock(await evalSized(C, Object.assign({}, a, { steps: st.steps, closed: true }), '(' + onPage(snippet.markIds, { select: REF(a.select) }) + ', ' + onPage(pageExtract, { select: REF(a.select), extra: extraSheets, canvases, states: stepped }) + ')'))
          states.push({ name: st.name, html: x.html, css: x.css, sprite: x.sprite, removed: x.stats.removed })
        } else {
          const kind = ['hover', 'focus', 'active'].find((k) => st[k])
          if (kind) states.push({ name: st.name, force: kind, select: st[kind] })
        }
      }
    } finally { await C.call('/eval', { tab: a.tab, js: onPage(snippet.unmarkIds, {}) }).catch(() => {}) }
    const sn = await snippet.build(r, { select: a.select, name, file: snippetFile(a, name),
      credit: a.credit, switcher: a.switcher, viewport: v && (v.width || v), date: new Date(), states, stateDefs: [].concat(a.states || []), block })
    const seen = a.view === 'lean' ? lean.leanView(r.html.replace(/ data-ms(?:id|r|o)="\d+"/g, ''), r.css, { file: sn.file }) : null
    return { tabId: a.opened, url: r.url, path: sn.file, snippet: sn.id, size: r.size, kb: Math.round(sn.bytes / 1024), read: 'ready to use as is; lines 1–' + sn.design + ' are the design and markup; the rest is embedded resources, nothing to read or clean there',
      check: 'shot ' + JSON.stringify({ url: pathToFileURL(path.resolve(sn.file)).href, ...(await C.isBridge() ? { guest: true } : {}) }) + ' — see it, no browser of your own; compare ' + JSON.stringify({ snippet: sn.file }) + ' — what changed since extract; after an edit add ' + JSON.stringify({ tab: a.tab }).slice(1, -1) + ' to check it against the live page', ...(a.revealKept ? { reveal: a.revealKept } : {}), ...(sn.states && sn.states.length > 1 ? { states: sn.states } : {}),
      ...(sn.notEmbedded && sn.notEmbedded.length ? { notEmbedded: sn.notEmbedded } : {}), ...(r.stats.outside ? { outside: r.stats.outside } : {}), ...(r.stats.closed ? { closed: r.stats.closed } : {}), ...(r.stats.theme ? { theme: r.stats.theme } : {}), removed: removedText([r.stats.removed, ...states.map((s) => s.removed).filter(Boolean)]), ...(r.stats.around ? { around: r.stats.around } : {}), ...(r.stats.skippedSheets?.length ? { skippedSheets: r.stats.skippedSheets } : {}),
      ...(seen ? { view: 'lean — to read; the file has everything in full', html: seen.html, cssText: seen.cssText, ...(seen.refs.length ? { refs: seen.refs } : {}) } : {}) }
  }
  r.html += snippet.spriteOf(r)
  const file = outFile(a.out, 'extract-' + safe(name), '.html')
  const own = 'mg-' + safe(path.basename(file).replace(/\.html?$/i, '').replace(/^extract-/, ''))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const fonts = await snippet.embedFonts(r.css).catch(() => null)
  fs.writeFileSync(file, '<!doctype html>\n<html' + (r.htmlAttrs ? ' ' + r.htmlAttrs : '') + '><meta charset=utf-8><title>' + safe(name) + '</title>\n<!-- Mokt extract · ' + r.url + ' · ' + a.select + ' · ' + new Date().toISOString() + ' -->\n<style>\n' + (fonts ? fonts.css : r.css) + '\n</style>\n<body' + (r.bodyAttrs ? ' ' + r.bodyAttrs : '') + '>\n<div class="mg-extract ' + own + '">' + r.html + '</div>\n'
    + (fonts && fonts.fonts ? '<!-- fonts of the block' + (fonts.embedded ? ', embedded' : '') + ' -->\n<style>\n' + fonts.fonts + '\n</style>\n' : ''))
  const css = path.join(path.dirname(file), path.basename(file, '.html') + '.css')
  fs.writeFileSync(css, r.css + '\n')
  let together
  takenBlocks.delete(blockKey)
  for (const [k, b] of takenBlocks) if (b.css === css) takenBlocks.delete(k)
  takenBlocks.set(blockKey, { css, own, raw: r.css, html: r.html, attrs: r.htmlAttrs || '', bodyAttrs: r.bodyAttrs || '', fonts: fonts && fonts.fonts || '' })
  if (takenBlocks.size > 1) {
    const list = [...takenBlocks.values()].slice(-4).filter((b) => fs.existsSync(b.css))
    for (const b of list) if (!b.paste) { b.paste = b.css.replace(/\.css$/, '') + '.paste.html'; fs.writeFileSync(b.paste, pasteable(b)) }
    if (list.length > 1) together = 'several blocks taken; to put them on one page, paste these as they are: ' + list.map((b) => path.basename(b.paste)).join(', ') + ' — each has its own scoped styles; the plain .css files share class names and variables and would repaint each other'
  }
  let hot = null
  try { const h = await hotspotsFor(C, a.tab, { within: a.select }); if (h && h.total) { hot = h.text; fs.appendFileSync(file, '<!-- block hotspots:\n' + h.text.replace(/--/g, '—') + '\n-->\n') } } catch (_e) {  }
  let motion = null
  if (a.motion !== false) { try { const m = await C.call('/eval', { tab: a.tab, js: onPage(pageMotion, { within: REF(a.select) }) }); if (m && m.total) { motion = m.text; fs.appendFileSync(file, '<!-- block motion:\n' + m.text.replace(/--/g, '—') + '\n-->\n') } } catch (_e) {  } }
  return Object.assign({ tabId: a.opened, url: r.url, path: file, css, together, scroll: scroll.length ? 'scroll state available; add is-scrolled to the fixed element' : fixedBlock === true ? 'fixed block: its look on scroll not measured — scroll:true measures it (scrolls the page)' : undefined, size: r.size, reveal: a.revealKept, bytes: { html: r.html.length, css: r.css.length } }, r.stats, { removed: removedText([r.stats.removed]) }, fonts && fonts.embedded ? { fontsEmbedded: fonts.embedded + (fonts.linked ? ', ' + fonts.linked + ' linked' : '') + ' — in the html file' } : {}, hot ? { hotspots: hot } : {}, motion ? { motion } : {}, a.inline ? { html: r.html, cssText: r.css } : {}, a.view === 'lean' ? leanOf(r, file, css) : {})
}
function leanOf(r, file, css) {
  const v = lean.leanView(r.html, r.css, { file })
  const full = r.html.length + r.css.length
  return { view: 'lean — an overview to read, not HTML to paste; full files: ' + file + ', ' + css + (v.refs.length ? '. Refs: open the file to get the full asset (svg #N counts every <svg> in it)' : ''),
    html: v.html, cssText: v.cssText, ...(v.refs.length ? { refs: v.refs } : {}), lighter: Math.round(100 * (full - v.html.length - v.cssText.length - v.refs.join('\n').length) / Math.max(full, 1)) + '% shorter than inline' }
}
async function doTry(C, a) {
  a = await aim(C, a)
  if (a.opened) journalCall.getStore().opened = a.opened
  let css = a.css || ''
  if (a.cssFile) css += '\n' + fs.readFileSync(tilde(a.cssFile), 'utf8')
  if (!css && !a.js) throw new Error('try: needs css, cssFile or js')
  const name = safe(a.name || 'try'), sh = Object.assign({}, a.shot || {})
  const v = viewports(Object.assign({}, a, { viewport: a.viewport }), await C.isBridge())[0]
  const prep = SHOT_PREP({ select: REF(sh.select), from: REF(sh.from), to: REF(sh.to), full: sh.full, padding: sh.padding, hideFixed: sh.hideFixed,
    hide: [].concat(sh.hide || []).map(REF), rects: {}, scale: sh.scale })
  const file = (k) => outFile(a.out, name + '-' + k, '.png')
  if (!a.js) {
    const tryPrep = '(async () => { const shot = await ' + prep + '\n'
      + 'const st = document.createElement("style"); st.id = "mg-try"; st.media = "not all"; st.textContent = ' + JSON.stringify(css) + '; (document.head || document.documentElement).appendChild(st)\n'
      + 'const anims = document.getAnimations().filter((x) => x.playState === "running"); anims.forEach((x) => x.pause())\n'
      + 'const T = window.__mgTry = { n: 0, on: () => { st.media = "all"; return true }, off: () => { st.media = "not all"; return true } }\n'
      + 'const ob = new MutationObserver((rs) => { if (rs.some((r) => r.target !== st && !(r.target === st.parentNode && [...r.addedNodes, ...r.removedNodes].every((x) => x === st)))) T.n++ })\n'
      + 'ob.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })\n'
      + 'T.done = () => { ob.disconnect(); st.remove(); anims.forEach((x) => { try { x.play() } catch (_e) {} }); delete window.__mgTry; return true }\n'
      + 'return shot })()'
    const r = await C.call('/try', { tab: a.tab, steps: sizeStep(v).concat(prepSteps(a.steps)), prep: tryPrep, css, scale: sh.scale })
    const out = {}
    for (const k of a.before ? ['before', 'after'] : ['after']) { const f = file(k); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(r[k], 'base64')); out[k] = f }
    const c = (r.info && r.info.clip) || {}
    return Object.assign({ tabId: a.opened }, out, { px: Math.round(c.width * r.dpr) + '×' + Math.round(c.height * r.dpr), clip: c,
      frame: r.same ? 'same frame' + (r.tries > 1 ? ' (on attempt ' + r.tries + ': the page was changing)' : '') : 'the page changed between frames in all 6 attempts — "before" and "after" may differ by more than our CSS' })
  }
  if (a.steps?.length) await C.call('/steps', { tab: a.tab, steps: sizeStep(v).concat(prepSteps(a.steps)) })
  const shotOpt = Object.assign({ viewport: a.viewport, out: a.out }, sh)
  const before = a.before ? await doShot(C, Object.assign({}, shotOpt, { name: name + '-before', tab: a.tab })) : null
  const inject = '(() => { const st = document.createElement("style"); st.id = "mg-try"; st.textContent = ' + JSON.stringify(css) + '; (document.head || document.documentElement).appendChild(st); return true })()'
  try {
    if (css) await C.call('/eval', { tab: a.tab, js: inject })
    await C.call('/eval', { tab: a.tab, js: a.js })
    const after = await doShot(C, Object.assign({}, shotOpt, { name: name + '-after', tab: a.tab, steps: [{ idle: 300 }] }))
    return { tabId: a.opened, before: before && before.path, after: after.path, px: after.px, clip: after.clip, js: a.reload === false ? 'JS changes stay on the page' : 'page reloaded' }
  } finally {
    await C.call('/eval', { tab: a.tab, js: '(() => { const st = document.getElementById("mg-try"); if (st) st.remove(); return true })()' }).catch(() => {})
    if (a.reload !== false) await C.call('/eval', { tab: a.tab, js: 'location.reload(), true' }).catch(() => {})
  }
}
function keyOffClipboard() {
  if (process.platform !== 'darwin') return false
  try {
    const key = fs.readFileSync(path.join(os.homedir(), '.mokt', 'bridge-key'), 'utf8').trim()
    if (execFileSync('pbpaste', [], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() !== key) return false
    execFileSync('pbcopy', [], { input: '', stdio: ['pipe', 'ignore', 'ignore'] }); return true
  } catch (_e) { return false }
}
function newBridgeKey() {
  const file = path.join(os.homedir(), '.mokt', 'bridge-key')
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  fs.writeFileSync(file, require('crypto').randomBytes(16).toString('hex') + '\n', { mode: 0o600 })
  return 'new bridge key made; the old one no longer works (a running bridge switches within 2 s). '
    + (keyToClipboard() ? 'The key is on the person\'s clipboard (value not shown). Tell the person: right-click the Mokt icon → Options → paste the key → Save.'
      : 'Could not copy it — ask the person to open ~/.mokt/bridge-key and paste the key into Mokt Options. Do not read the key yourself')
}
function keyToClipboard() {
  const file = path.join(os.homedir(), '.mokt', 'bridge-key')
  let key; try { key = fs.readFileSync(file, 'utf8').trim() } catch (_e) { return false }
  if (process.env.MOKT_CLIPBOARD === 'off') return false
  const tries = process.platform === 'darwin' ? [['pbcopy', []]] : process.platform === 'win32' ? [['clip', []]]
    : [['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]]
  for (const [cmd, args] of tries) { try { execFileSync(cmd, args, { input: key, stdio: ['pipe', 'ignore', 'ignore'] }); return true } catch (_e) {  } }
  return false
}
async function doRestart(C, mode) {
  const now = diskVersion(), log2 = []
  let say = null, keyPut = false
  if (mode) {
    const want = mode === 'bridge' ? 'bridge' : 'auto'
    let i = null; if (await C.alive()) { try { i = await C.call('/info') } catch (_e) {  } }
    const is = i ? (i.mode === 'bridge' ? 'bridge' : 'auto') : null
    if (C.mode === 'attach') throw new Error('MOKT_MODE=attach: Mokt starts nothing itself — switch ir-capture on the port by hand')
    C.mode = want
    if (want !== 'bridge') try { fs.rmSync(MODE_FILE, { force: true }) } catch (_e) {  }
    if (is !== want) {
      if (C.child) await C.stop()
      else if (await C.alive()) {
        await C.stopForeignMokt()
        if (await C.alive()) throw new Error('something on port ' + C.port + ' does not stop — close it and try again')
      }
      await C.ensure()
      log2.push(want === 'bridge' ? 'bridge started: you work in the person\'s own Chrome through the Mokt extension' : 'Mokt\'s own Chrome started')
    } else if (i && i.version && !i.version.includes('v' + now)) {
      const old = (/v[\d.]+/.exec(i.version) || [i.version])[0]
      const r = await doRestart(C)
      return { ...r, steps: [(want === 'bridge' ? 'the bridge was running' : 'Mokt\'s own Chrome was running') + ' an old ir-capture ' + old + (r.stale ? ' — restarted, but it is still not v' + now : ' — updated to v' + now), ...r.steps] }
    } else log2.push(want === 'bridge' ? 'the bridge is already running' : 'Mokt\'s own Chrome is already running')
    if (want === 'bridge') {
      let i2 = null; try { C.infoAt = 0; i2 = await C.info() } catch (_e) {  }
      for (let k = 0; remembered() && k < 35 && !(i2 && typeof i2.extension === 'string'); k++) { await sleep(1000); try { C.infoAt = 0; i2 = await C.info() } catch (_e) {  } }
      if (!(i2 && typeof i2.extension === 'string')) {
        const put = keyPut = keyToClipboard()
        const how = ' Put it as a separate last paragraph of your reply (a blank line before it, nothing after it), so it does not blend into the rest. No Mokt icon in their Chrome: ' + STORE + ' → Add to Chrome first. Then call tabs'
        say = put ? 'Tell the person word for word, in their language: "Your key for Chrome is ready — I put it on your clipboard. Go back to Chrome, open the Mokt settings (right-click the Mokt icon → Options), press Continue, paste the key into the field that opens and press Save."' + how + '. If their settings page has no Continue button (an older extension): just paste the key into the key field and press Save'
          : 'Tell the person word for word, in their language: "Go back to Chrome, open the Mokt settings (right-click the Mokt icon → Options), copy the key from the file ~/.mokt/bridge-key and paste it into the key field."' + how
        log2.push(put ? 'bridge key put on the person\'s clipboard (value not shown). Do not read or paste the key yourself' : 'could not put the key on the clipboard. Do not read the key yourself')
      }
    }
  } else if (C.child) { await C.stop(); await C.ensure(); log2.push('own ir-capture restarted') }
  else if (!(await C.alive())) { await C.ensure(); log2.push('nothing was on port ' + C.port + ' — ir-capture started') }
  else {
    let i = null; try { i = await C.call('/info') } catch (_e) {  }
    if (i && Array.isArray(i.argv)) {
      const pid = i.pid, cwd = i.cwd || ROOT
      const argv = i.argv.map((x) => /ir-capture\.js$/.test(x) ? path.join(__dirname, 'ir-capture.js') : x)
      if (!i.argv.some((x) => /ir-capture\.js$/.test(x))) throw new Error('port ' + C.port + ' is not ir-capture')
      await fetch(C.base + '/stop', { method: 'POST', headers: httpToken.headers(), redirect: 'error', signal: AbortSignal.timeout(3000) }).catch(() => {})
      C.whoV = null
      for (let k = 0; k < 25 && await C.alive(); k++) await sleep(200)
      if (await C.alive() && pid) { try { process.kill(+pid) } catch (_e) {  } await sleep(500) }
      const logFile = path.join(os.homedir(), '.mokt', 'bridge.log')
      fs.mkdirSync(path.dirname(logFile), { recursive: true })
      const fd = openLog(logFile)
      spawn(process.execPath, argv, { cwd, detached: true, stdio: ['ignore', fd, fd] }).unref()
      for (let k = 0; k < 50 && !(await C.alive()); k++) await sleep(200)
      if (!(await C.alive())) throw new Error('ir-capture did not start — see ' + logFile)
      log2.push('ir-capture restarted: node ' + argv.join(' ') + ' (log ' + logFile + ')')
    } else {
      if (await C.who(true) === 'foreign') throw new Error('port ' + C.port + ' is taken by another program (not Mokt) — close it or set MOKT_PORT to a free port')
      const pid = ownCapturePid(C.port)
      if (!pid) throw new Error('an older Mokt on port ' + C.port + ' could not be stopped from here — the person stops that process (or quits the app that started it) and restarts their AI app')
      try { process.kill(pid) } catch (_e) {  }
      C.whoV = null
      for (let k = 0; k < 25 && await C.alive(); k++) await sleep(200)
      if (await C.alive()) throw new Error('the older Mokt on port ' + C.port + ' did not stop — the person closes it and restarts their AI app')
      await C.ensure()
      log2.push('an older ir-capture was stopped; the current one started' + (C.child ? '' : ' (not by this MCP)'))
    }
  }
  C.infoAt = 0
  let i = await C.info()
  const unproven = (await C.who(true)) !== 'mokt'
  const stale = unproven || !!(i && i.version && !i.version.includes('v' + now))
  ircStuck = stale ? (i && i.version) || 'before 1.1.1' : null
  if (stale) log2.push('⚠ still ir-capture ' + (i && i.version ? (/v[\d.]+/.exec(i.version) || [i.version])[0] : 'older than 1.1.1') + ' on port ' + C.port + ', not v' + now + ': it starts from an older Mokt install'
    + (i && i.argv ? ' (' + i.argv.find((x) => /ir-capture\.js$/.test(x)) + ')' : '') + '. Ask the person to stop that process (or quit the app that started it) and restart their MCP client; calling restart again will not help')
  const ext = extDisk()
  if (i && i.mode === 'bridge') {
    const waitS = say ? 5 : 45
    for (let k = 0; k < waitS && !(i && typeof i.extension === 'string'); k++) { await sleep(1000); C.infoAt = 0; i = await C.info() }
    if (!(i && typeof i.extension === 'string') && say) log2.push('waiting for the person to paste the key: after they say it is done, call tabs. Not connected then — ask what their Mokt settings page shows')
    else if (!(i && typeof i.extension === 'string')) log2.push('the extension did not connect in 45 s' + ' — ask the person what their Mokt settings page shows (right-click the Mokt icon → Options): the Mokt MCP switch at the bottom may be off (they turn it on), the key may be deleted or not saved yet (paste it again), or Chrome is closed. No Mokt icon at all: ' + STORE + ' → Add to Chrome')
    if (i && typeof i.extension === 'string' && say) { say = null; log2.push('the extension connected by itself (it already had the key)' + (keyPut && keyOffClipboard() ? ', the key was taken off the clipboard again' : '') + ' — say nothing to the person about a key') }
    if (!(i && typeof i.extension === 'string')) {  }
    else if (older(i.extension, ext)) {
      const was = i.extension
      try { await C.call('/reload'); log2.push('extension ' + was + ' is reloading') } catch (e) { log2.push('extension ' + was + ' did not reload by itself: chrome://extensions → Mokt → reload, once') }
      let gone = false
      for (let k = 0; k < 20; k++) {
        await sleep(1000); C.infoAt = 0; i = await C.info()
        const v = i && typeof i.extension === 'string' ? i.extension : null
        if (v === ext) break
        if (!v) gone = true; else if (gone || k >= 6) break
      }
      if (i && i.extension === ext) log2.push('extension ' + ext + ' connected')
      else {
        extStuck = i && i.extension
        log2.push('extension is still ' + (i && i.extension) + ' after reload: Chrome loads it from the Chrome Web Store or another folder, so reloading cannot update it. It works as is — carry on; '
          + 'Chrome updates it from the Chrome Web Store by itself (or the person: chrome://extensions → Update). Do not call restart for this again')
      }
    } else log2.push('extension ' + i.extension + ' connected')
  }
  for (const n of [...told]) if (/перезапусти|restart|Обновить|reload/.test(n)) told.delete(n)
  return { ...(say ? { say } : {}), ok: !stale, stale: stale || undefined, steps: log2, ircapture: i && i.version, extension: i && i.extension, disk: now, extensionDisk: extDisk() }
}


async function doSimilar(a) {
  if (!!a.dump === !!a.select) throw new Error('similar: pass exactly one of select (@N or a CSS selector on an open page) or dump (Mokt dump text)')
  let dir = a.dir ? path.resolve(tilde(String(a.dir))) : null
  if (!dir) {
    const cwd = process.cwd()
    if (cwd !== os.homedir() && cwd !== path.parse(cwd).root && ['package.json', '.git', 'src', 'index.html'].some((f) => fs.existsSync(path.join(cwd, f)))) dir = cwd
    else {
      const local = a.dump && /^(?:page:|Mokt pointer\s*·)\s*https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[^/:\s]+\.localhost)[:/\s]/im.test(a.dump)
      return 'similar: no dir. Pass the project folder you work in' + (local ? ' (the dump comes from a local dev server — the project that serves it)' : '') + '; if there is none, ask the person once which folder holds their components.'
    }
  }
  let st; try { st = fs.statSync(dir) } catch (_e) { return 'similar: folder not found: ' + dir + ' — check the path or ask the person for it.' }
  if (!st.isDirectory()) return 'similar: not a folder: ' + dir
  const ptr = a.dump && similarLib.parsePointer(a.dump)
  if (ptr) {
    const walk = ptr.items.length > 1 ? similarLib.walkDir(dir) : undefined
    return ptr.items.map((it, i) => {
      const fp = similarLib.pointerFingerprint(it), src = it.component && (it.component.name || it.component.file) ? Object.assign({ fw: 'dump', via: 'dump' }, it.component) : undefined
      const r = similarLib.searchSimilar(dir, fp, { limit: a.limit, source: src, walk })
      r.header = { page: ptr.header.page, title: ptr.header.title, element: it.element }
      return (ptr.items.length > 1 ? (i + 1) + ') ' : '') + similarLib.similarText(fp, r)
    }).join('\n\n')
  }
  let tree, tabNote = ''
  if (a.dump) {
    tree = similarLib.parseDumpTree(a.dump)
    if (!tree) return 'similar: no nodes in the dump — pass the whole text from "=== MOKT" (or "Mokt pointer") on.'
  } else {
    const C = cap(a), t = await aim(C, a)
    if (t.opened) tabNote = 'tab ' + t.opened + '\n'
    tree = await C.call('/eval', { tab: t.tab, js: onPage(similarLib.pageSimilarTree, { sel: REF(a.select) }) })
    if (!tree || tree.error) return tabNote + 'similar: ' + ((tree && tree.error) || 'element not found: ' + a.select) + ' — take @N from a fresh outline.'
  }
  const fp = similarLib.fingerprint(tree)
  const r = similarLib.searchSimilar(dir, fp, { limit: a.limit, source: tree.source })
  r.header = tree.header
  return tabNote + similarLib.similarText(fp, r)
}

async function doRun(a) {
  const ctx = journalCall.getStore()
  const C = cap(a), t0 = Date.now(), lim = (+a.timeout || 600) * 1000
  const lines = [], files = [], rows = [], reports = []
  let tab = a.tab, vp = a.viewport, own = null
  const touched = new Set()
  const bridgeRun = (await C.info().catch(() => null))?.mode === 'bridge'
  let personStop = null
  const journalNow = async () => {
    if (!bridgeRun) return null
    const j = await C.call('/journal', { tab }).catch(() => null)
    if (j?.summary) ctx.lines.push((ctx.multi ? 'tab ' + j.id + ' · ' : '') + j.summary)
    if (j) ctx.tabs.add(tab === undefined ? null : tab)
    handOver(j, ctx.lines)
    return j
  }
  await journalNow()
  const personCheck = async () => {
    const j = await journalNow()
    if (j?.summary && /person (clicked|typed|submitted|pressed)/.test(j.summary)) {
      personStop = 'stopped: the person is using this tab (see above); the next step was not sent. Ask them before going on'
      throw new Error(personStop)
    }
  }
  const acting = async (o) => { if (o && ((o.steps && o.steps.length) || o.click)) await personCheck() }
  const warn = (r) => { for (const x of [].concat(r && r.results || r || [])) if (x && typeof x.reveal === 'string') { const l = '⚠ ' + (x.path ? path.basename(x.path) + ': ' : '') + x.reveal; if (!lines.includes(l)) lines.push(l) } }
  const left = () => {
    if (ctx.stopped) throw new Error(ctx.stopped)
    if (personStop) throw new Error(personStop)
    if (Date.now() - t0 > lim) throw new Error('time is up (' + (lim / 1000) + ' s)')
  }
  const opt = (o) => Object.assign({ tab }, vp !== undefined ? { viewport: vp } : {}, o || {})
  const idleNote = async (r, list) => {
    if (!(list || []).some((x) => x && x.idle !== undefined)) return r
    const x = await C.call('/eval', { tab, js: '(() => { const v = window.__mgIdleMiss; delete window.__mgIdleMiss; return v || null })()' }).catch(() => null)
    if (x && x.__idle === false) lines.push('⚠ idle: ' + x.q + ' ms of network quiet not reached within ' + x.lim + ' ms')
    return r
  }
  const api = {
    open: async (url, o = {}) => {
      left(); if (tab !== undefined) await personCheck()
      const t = await aim(C, { url, tab })
      if (t.opened) own = tab = t.opened
      const list = [].concat(o.steps || [], o.idle === false ? [] : [{ idle: o.idle || 500 }])
      return idleNote(await C.call('/steps', { tab, steps: prepSteps(list) }), list)
    },
    spec: async (selectors, o = {}) => { left(); return (await doSpec(C, Object.assign({ tab, selectors }, vp !== undefined ? { viewport: vp } : {}, o))).spec },
    compare: async (o) => { left(); return doCompare(C, { viewport: vp, ...o }) },
    extract: async (select, o = {}) => { left(); await acting(o); const r = await doExtract(C, Object.assign({ tab, select }, o)); if (typeof r === 'string') return r; files.push(r.path); warn(r); return r },
    steps: async (list, o = {}) => { left(); await personCheck(); return idleNote(await C.call('/steps', { tab, steps: prepSteps(list, o.confirm) }), list) },
    click: async (target, o = {}) => { left(); await personCheck(); const c = typeof target === 'string' && !/^[@.#\[]|^[a-z]+[.#\[:]/i.test(target) && !o.selector ? { text: target, within: o.within, role: o.role, nth: o.nth } : target
      return C.call('/steps', { tab, steps: prepSteps([Object.assign({ click: c }, o.cdp ? { input: 'cdp' } : {})].concat(o.expect ? [{ expect: typeof o.expect === 'string' ? { text: o.expect } : o.expect }] : [], o.idle ? [{ idle: o.idle }] : []), o.confirm) }) },
    expect: async (spec) => { left(); return C.call('/steps', { tab, steps: [{ expect: typeof spec === 'string' ? { text: spec } : spec }] }) },
    wait: async (x) => { left(); return C.call('/steps', { tab, steps: [{ wait: typeof x === 'string' ? REF(x) : x }] }) },
    idle: async (ms) => { left(); const list = [{ idle: ms || 500 }]; return idleNote(await C.call('/steps', { tab, steps: prepSteps(list) }), list) },
    evaluate: async (fn, ...args) => { left(); await personCheck(); return evalAgent(C, tab, typeof fn === 'function' ? '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')' : String(fn)) },
    outline: async (o = {}) => { left(); await acting(o); return doOutline(C, opt(o)) },
    page: async (name, o = {}) => { left(); await acting(o); const r = await doPage(C, opt(Object.assign({ name }, o))); warn(r); for (const x of [].concat(r.results || r).flatMap((y) => y.shots || [y])) { reports.push(x); if (x.path) files.push(x.path) } return r },
    shot: async (name, o = {}) => { left(); await acting(o); const r = await doShot(C, opt(Object.assign({ name }, o))); for (const x of [].concat(r.results || r)) files.push(x.path); return r },
    duo: async (select, o = {}) => { left(); await acting(o); const r = await doDuo(C, opt(Object.assign({ select, name: o.name || 'duo' }, o))); for (const x of [].concat(r.results || r)) if (x.dir) files.push(path.join(x.dir, 'block.png'), path.join(x.dir, 'screen.png')); return r },
    rects: async (map) => { left(); return C.call('/eval', { tab, js: '(' + ((m) => Object.fromEntries(Object.entries(m).map(([k, s]) => { const e = document.querySelector(s); if (!e) return [k, null]; const b = e.getBoundingClientRect(); return [k, { x: Math.round(b.left + scrollX), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height), radius: getComputedStyle(e).borderRadius }] }))).toString() + ')(' + JSON.stringify(Object.fromEntries(Object.entries(map).map(([k, s]) => [k, REF(s)]))) + ')' }) },
    freeze: async (on = true) => { left(); await personCheck(); touched.add(tab); return C.call('/freeze', { tab, on }) },
    hotspots: async (o = {}) => { left(); return (await hotspotsFor(C, tab, o)).text },
    probe: async (o = {}) => { left(); await acting(o); const rec = await hotspotsFor(C, tab); return (await probeTargets(C, tab, rec, o)).lines },
    viewport: (v) => { vp = v },
    useTab: (t) => { tab = t },
    sleep: (ms) => sleep(Math.min(+ms || 0, 30000)),
    log: (...x) => { lines.push(x.map((y) => (typeof y === 'string' ? y : JSON.stringify(y))).join(' ')) },
    each: async (items, fn) => {
      for (let i = 0; i < items.length; i++) {
        const it = items[i], t1 = Date.now()
        if (Date.now() - t0 > lim) { rows.push({ item: it, ok: false, error: 'not started: time is up' }); continue }
        try { const r = await fn(it, i); rows.push(Object.assign({ item: it, ok: true }, r && typeof r === 'object' ? r : r === undefined ? {} : { value: r }, { ms: Date.now() - t1 })) }
        catch (e) { if (ctx.stopped || personStop) throw e; rows.push({ item: it, ok: false, error: String(e && e.message || e).slice(0, 300), ms: Date.now() - t1 }) }
      }
      return rows
    },
  }
  const box = Object.assign(Object.create(null), api, { console: { log: api.log } })
  let result, error = null
  try {
    const p = vm.runInNewContext('(async () => {\n' + a.code + '\n})()', box, { timeout: 5000, filename: 'run.js' })
    result = await Promise.race([p, new Promise((_r, rej) => setTimeout(() => rej(new Error('time is up (' + lim / 1000 + ' s) — what was captured is in the response')), lim + 1000))])
  } catch (e) { error = String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e) }
  if (ctx.stopped) error = ctx.stopped
  else if (personStop) error = personStop
  if (error) for (const t of new Set([tab, ...touched].filter((x) => x !== undefined && !(own && x === own && !a.keepTab)))) await C.call('/freeze', { tab: t, on: false }).catch(() => {})
  const ownHanded = own && handed.has(String(own))
  if (ownHanded && !a.keepTab) lines.push('tab ' + own + ' left open: the person used it during run')
  if (own && !a.keepTab && !ownHanded) await C.call('/close', { tab: own, back: backOf.get(String(own)) }).catch(() => {})
  const failed = liftFailed(reports)
  let sheet = null
  const pngs = files.filter((f) => /\.png$/i.test(f) && fs.existsSync(f))
  if (pngs.length || rows.length) {
    sheet = path.join(OUT, 'run-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.html')
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(sheet, '<!doctype html><meta charset=utf-8><title>Mokt run</title><style>body{margin:16px;background:#1e1e1e;color:#eee;font:13px system-ui}'
      + '.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}figure{margin:0;background:#2c2c2c;border-radius:8px;padding:8px}img{width:100%;display:block;background:#111}'
      + 'figcaption{margin-top:6px;word-break:break-all;color:#aaa}td{padding:2px 8px;border-bottom:1px solid #333;vertical-align:top}.no{color:#f77}</style>'
      + '<h3>' + esc(new Date().toLocaleString('en')) + ' · ' + rows.filter((r) => r.ok).length + ' of ' + rows.length + ' ok</h3>'
      + (rows.length ? '<table>' + rows.map((r) => '<tr class="' + (r.ok ? '' : 'no') + '"><td>' + esc(typeof r.item === 'string' ? r.item : JSON.stringify(r.item)) + '</td><td>' + esc(r.ok ? JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !['item', 'ok', 'ms'].includes(k)))).slice(0, 300) : r.error) + '</td></tr>').join('') + '</table>' : '')
      + '<div class=g>' + pngs.map((f) => '<figure><img loading=lazy src="' + esc('file://' + f) + '"><figcaption>' + esc(path.relative(OUT, f)) + '</figcaption></figure>').join('') + '</div>')
  }
  return { ok: !error && rows.every((r) => r.ok), error, result, tabId: a.keepTab || ownHanded ? own : undefined, rows, log: lines, failedAll: failed, sheet, files: files.length, s: Math.round((Date.now() - t0) / 1000) }
}

async function actRun(C, a, viaBridge, size) {
  const tag = (k, js) => ({ eval: '(async () => ({ __act: ' + JSON.stringify(k) + ', v: await ' + js + ' }))()' })
  const mine0 = prepSteps(a.steps, undefined, true).map((x) => (x.eval || x.pause !== undefined ? x : Object.assign({}, x, { pause: 0 })))
  const mine = [], clickAt = []
  const edge = (k) => ({ eval: '({ __act: "' + k + '" })', pause: 1 })
  for (const x of mine0) {
    if (x.said) { const { said, ...s } = x; mine.push(edge('said<'), s, edge('said>')); continue }
    if (!x.eval && typeof x.click === 'string') {
      const i = clickAt.length; clickAt.push(mine.length)
      mine.push({ eval: '(' + pageCoverCheck + ')(' + JSON.stringify({ sel: x.click, center: !viaBridge, i }) + ', ' + JSON.stringify(COVERED) + ')', pause: 1 },
        x, { eval: '(' + pageCoverReached + ')(' + JSON.stringify({ i }) + ', ' + JSON.stringify(MISSED) + ')', pause: 1 })
    } else mine.push(x)
  }
  const waitJs = ACT_WAIT_JS(mine0.some((x) => x.click || x.key || x.type) ? 350 : 0)
  const notes = []
  await C.call('/eval', { tab: a.tab, js: ACT_READY_JS }).catch(() => {})
  const sels = [...new Set(mine0.flatMap((x) => ['click', 'hover', 'type', 'scroll'].map((k) => x[k])).filter((v) => typeof v === 'string' && v !== 'end' && !/^\[data-mg(-pick)?(="\d+")?\]$/.test(v)))]
  if (sels.length) {
    const cnt = await C.call('/eval', { tab: a.tab, js: ACT_COUNT_JS(sels) }).catch(() => ({}))
    for (const [s, [all, vis]] of Object.entries(cnt || {})) if (all > 1) notes.push('selector "' + s + '" matched ' + all + ' elements (' + vis + ' visible) — the first visible one was used; narrow the selector or use @N from outline')
  }
  const ev = (js) => C.call('/eval', { tab: a.tab, js })
  const ST0_JS = '(() => { const v = ' + ACT_STATE_JS + '; window.__mgSt0 = v; return v })()'
  const marked = (e, m) => { const t = String((e && e.message) || ''), i = t.indexOf(m); return i < 0 ? null : t.slice(i).split('\n')[0] }
  const got = {}
  const tagB = (k, js) => ({ eval: '(async () => { const v = await ' + js + '; (window.__mgAct = window.__mgAct || {})[' + JSON.stringify(k) + '] = v; return { __act: ' + JSON.stringify(k) + ', v } })()', pause: 1 })
  const afterB = async (r, k) => {
    const x = r && Array.isArray(r.evals) ? r.evals.find((e) => e && e.__act === k) : null
    return x ? x.v : ev('(() => { const v = window.__mgAct && window.__mgAct[' + JSON.stringify(k) + ']; delete window.__mgAct; return v })()').catch(() => undefined)
  }
  const values = [], said = (r) => { const l = (r && r.evals) || []; l.forEach((x, i) => { if (x && x.__act === 'said<' && !(l[i + 1] && l[i + 1].__act === 'said>') && i + 1 < l.length) values.push(l[i + 1]) }) }
  let from = 0, stop = null, tail = false
  if (viaBridge) { await ev(ACT_MARK_JS); got.st0 = await ev(ACT_STATE_JS); await ev(ACT_WATCH_JS) }
  for (;;) {
    try {
      if (viaBridge) {
        const r = await C.call('/steps', { tab: a.tab, steps: mine.slice(from).concat(tagB('wait', waitJs)), act: true, settle: false }); notes.push(...((r && r.warnings) || []))
        said(r); got.wait = await afterB(r, 'wait')
      } else {
        const r = await C.call('/steps', Object.assign({ tab: a.tab, settle: false, steps: (from ? [] : [tag('mark', ACT_MARK_JS), tag('st0', ST0_JS), { eval: ACT_WATCH_JS }])
          .concat(mine.slice(from), [tag('wait', waitJs), tag('diff', ACT_DIFF_JS), tag('st1', ACT_STATE_JS), tag('map', ACT_MAP_JS), tag('done', onPage(pageProbeDone))]) }, size))
        Object.assign(got, Object.fromEntries((r.evals || []).filter((x) => x && x.__act).map((x) => [x.__act, x.v])))
        said(r); notes.push(...(r.warnings || []))
        if (r.trace) log('act, ms per step:', r.trace.join(' '))
      }
      break
    } catch (e) {
      const miss = marked(e, MISSED), cov = marked(e, COVERED)
      if (!miss && !cov) { if (viaBridge) await ev(onPage(pageProbeDone)).catch(() => {}); throw e }
      stop = cov || '⚠ the click did not reach the target: ' + miss.replace(/^.*?: /, '') + '; the remaining steps were skipped. Look before clicking again: outline or look:true'
      tail = true
      break
    }
  }
  if (!viaBridge && !got.st0) got.st0 = await ev('window.__mgSt0 || {}').catch(() => ({}))
  if (viaBridge || tail) {
    const ci = stop && !/did not reach/.test(stop) ? await ev('window.__mgCovered').catch(() => null) : null
    const idle = typeof ci === 'number' && !mine.slice(0, clickAt[ci]).some((x) => x.click || x.key || x.type || x.hover)
    const wait = idle ? ev('window.__mgMut && window.__mgMut.obs.disconnect(), 0') : viaBridge && got.wait === undefined
      ? C.call('/steps', { tab: a.tab, steps: [tagB('wait', waitJs)], act: true, settle: false }).then((r) => afterB(r, 'wait')) : !viaBridge ? ev(waitJs) : got.wait
    try { got.wait = await wait; got.diff = await ev(ACT_DIFF_JS); got.st1 = await ev(ACT_STATE_JS); got.map = await ev(ACT_MAP_JS) } finally { await ev(onPage(pageProbeDone)).catch(() => {}) }
  }
  const d = got.diff || {}, s0 = got.st0 || {}, s1 = got.st1 || {}, out = []
  if (a.opened) out.push('tab ' + a.opened)
  if (d.urlChanged) out.push('address: ' + d.urlChanged)
  const changed = d.newDoc ? [] : Object.keys(s1).filter((k) => k in s0 && s0[k] !== s1[k]).map((k) => '  ' + s0[k] + '  →  ' + s1[k])
  if (changed.length) out.push('changed (' + changed.length + '):', ...changed.slice(0, 15), ...(changed.length > 15 ? ['  … ' + (changed.length - 15) + ' more'] : []))
  if (d.appeared?.length) {
    const total = d.appeared.length + (d.more || 0)
    const blocks = got.map?.length ? got.map : d.appeared.slice(0, 3).map(x => '  ' + x.el + ' ' + x.size + (x.text ? ' «' + x.text + '»' : ''))
    const count = total > blocks.length ? blocks.length + ' of ' + total + ' blocks' : blocks.length
    out.push('appeared (' + count + '):', ...blocks)
  }
  if (d.gone) out.push('elements gone: ' + d.gone)
  if (stop) out.push(stop)
  else if (out.length <= (a.opened ? 1 : 0)) out.push('no visible changes (what was under the cursor may have closed without hover)')
  if (got.wait && got.wait.busy) notes.push('still loading after ' + (got.wait.ms / 1000).toFixed(1) + ' s: ' + got.wait.busy + ' — call outline later or add {"wait":…}')
  if (values.length) { try { injectWarn(pageInjection({ texts: values.flatMap(stringsOf) })) } catch (_e) {  } }
  for (const v of values) { const t = typeof v === 'string' && !/[\r\n\u2028\u2029⚠]/.test(v) ? v : JSON.stringify(v); out.push('eval: ' + (t.length > 2000 ? t.slice(0, 2000) + '… +' + (t.length - 2000) + ' characters' : t)) }
  if (notes.length) out.push(...[...new Set(notes)].map((n) => '⚠ ' + n))
  const res = { text: out.join('\n') }
  if (a.look) { const sh = await doShot(C, { tab: a.tab, name: 'act', viewport: a.viewport, scale: a.scale || 1 }); res.images = [{ type: 'image', data: fs.readFileSync(sh.path).toString('base64'), mimeType: 'image/png' }] }
  return res
}

const HANDLERS = {
  tabs: {
    run: async (a) => {
      const C = cap(a), tabs = await C.call('/tabs'), i = await C.info()
      const mode = (i && i.mode) || (C.child ? C.mode : '?')
      const note = mode === 'serve' ? 'own Chrome: Mokt\'s separate browser without the person\'s sign-ins and tabs. To work in the person\'s Chrome (their accounts, open tabs) — restart {"mode":"bridge"}'
        : mode === 'bridge' ? 'the person\'s Chrome through the extension: their sign-ins, their tabs' : undefined
      return { text: compact({ port: C.port, mode, note, started: C.child ? 'MCP' : 'already on the port', ircapture: i && i.version, extension: i && i.extension, mcp: VERSION, out: OUT, tabs }) }
    },
  },
  open: {
    run: async (a) => {
      const C = cap(a), t = await aim(C, a)
      let hot = '', finalUrl = a.url
      try { const rec = await hotspotsFor(C, t.tab); if (rec.url) finalUrl = rec.url; hot = rec.total ? '\n' + hotHead(rec, 7) : '' } catch (_e) {  }
      let signin
      try { if (await C.call('/eval', { tab: t.tab, js: SIGNIN_JS })) signin = (await C.isBridge()) ? 'this page asks to sign in: the person is not signed in here in their Chrome either — ask them to sign in, then go on. Never type or ask for passwords' : 'this page asks to sign in. Never type or ask for passwords. Tell the person in plain words: I can work in your own Chrome, where you are already signed in — add the Mokt extension (' + STORE + ') and I will help connect it; or sign in once in the Chrome window Mokt opened. Setup: restart {"mode":"bridge"}' } catch (_e) {  }
      let mine = ''; try { mine = await alreadyYours(String(finalUrl || '')) } catch (_e) {  }
      return { text: compact({ tabId: t.opened || t.tab, note: t.note, signin }) + (mine ? '\n' + mine : '') + hot }
    },
  },
  close: {
    run: async (a) => ({ text: compact(await cap(a).call('/close', { tab: a.tab, back: backOf.get(String(a.tab)) })) }),
  },
  outline: {
    run: async (a) => ({ text: await doOutline(cap(a), a) }),
  },
  scan: {
    run: async (a) => { const C = cap(a), t = await aim(C, a); return { text: (t.opened ? 'tab ' + t.opened + '\n' : '') + scanText(await C.call('/scan', { tab: t.tab, steps: prepSteps(a.steps) })) } },
  },
  page: {
    run: async (a) => { const C = cap(a); if (a.source) return { text: await doSource(C, a) }; const r = await doPage(C, a); const yours = await copyNote(C, a, r); return { text: compact(yours ? Object.assign({ yours }, r) : r) } },
  },
  shot: {
    run: async (a) => {
      const r = await doShot(cap(a), a), list = r.results || [r], images = [], note = []
      if (a.look !== false) for (const x of list) {
        const png = fs.readFileSync(x.path), w = png.readUInt32BE(16), h = png.readUInt32BE(20)
        if (Math.max(w, h) > 8000 || png.length > 3.4e6) note.push('image ' + w + '×' + h + ' is too large for the response — see the file ' + path.basename(x.path))
        else images.push({ type: 'image', data: png.toString('base64'), mimeType: 'image/png' })
      }
      return { text: compact(r) + (note.length ? '\n' + note.join('\n') : ''), images }
    },
  },
  eval: {
    run: async (a) => {
      const v = await doEval(cap(a), a), text = typeof v === 'string' ? v : JSON.stringify(v)
      if (text === undefined || (!a.out && text.length <= EVAL_INLINE)) return { text: text === undefined ? 'null' + (a.out ? ' (nothing to save: the script returned undefined)' : '') : text }
      let json = typeof v !== 'string'; if (!json) try { JSON.parse(v); json = true } catch (_e) {  }
      const file = outFile(a.out, 'eval-' + new Date().toISOString().replace(/[:.]/g, '-'), json ? '.json' : '.txt')
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v, null, 1))
      return { text: 'result: ' + text.length.toLocaleString('en') + ' characters, saved as is to ' + file + (json ? ' (JSON — read it with JSON.parse once)' : '') + '\nstart: ' + text.slice(0, 1500) }
    },
  },
  duo: {
    run: async (a) => ({ text: compact(await doDuo(main, a)) }),
  },
  hotspots: {
    run: async (a) => { const C = cap(a), t = await aim(C, a), rec = await hotspotsFor(C, t.tab, a); return { text: (t.opened ? 'tab ' + t.opened + '\n' : '') + (rec.text || 'no hotspots') + (rec.probed && !a.within ? '\n' + rec.probed.join('\n') : '') + (rec.file ? '\nfile: ' + rec.file : '') } },
  },
  act: {
    run: async (a) => {
      const C = cap(a), viaBridge = await C.isBridge(), v = viewports(a, viaBridge)[0]
      const size = viaBridge || !v ? {} : { width: v.width, height: v.height }
      a = await aim(C, a)
      try { return await actRun(C, a, viaBridge, size) } catch (e) {
        const ctx = journalCall.getStore()
        if (ctx.stopped) {
          await C.call('/eval', { tab: a.tab, js: 'window.__mgMut?.obs?.disconnect(); delete window.__mgMut; delete window.__mgProbe; true' }).catch(() => {})
          ctx.opened = a.opened
          throw e
        }
        if (PAGE_CHANGING.test(e.message)) throw new Error('the page was loading or changing while act ran (' + e.message.slice(0, 120) + '). This is not a page error: call act again; to wait for the page, start with {"idle":true}')
        throw e
      }
    },
  },
  probe: {
    run: async (a) => {
      const C = cap(a)
      return keepScroll(C, a, async () => {
        const t = await aim(C, a), rec = await hotspotsFor(C, t.tab)
        const r = await probeTargets(C, t.tab, rec, a)
        return { text: (t.opened ? 'tab ' + t.opened + '\n' : '') + r.lines.join('\n') + (rec.file ? '\nfile: ' + rec.file : '') }
      })
    },
  },
  freeze: {
    run: async (a) => ({ text: compact(await main.call('/freeze', { tab: a.tab, on: a.on !== false })) }),
  },
  spec: {
    run: async (a) => { const r = await doSpec(cap(a), a); return { text: (r.tabId ? 'tab ' + r.tabId + '\n' : '') + specText(r.spec) } },
  },
  compare: {
    run: async (a) => {
      if (a.transfer) { const r = await doTransfer(cap(a), a); return { text: a.full ? r.text + '\n' + JSON.stringify({ places: r.places, unchecked: r.unchecked, a: r.a, b: r.b }) : r.text } }
      return { text: a.snippet ? await (a.tab ? snippetTransfer(cap(a), a) : snippetDiff(cap(a), a)) : compareText(await doCompare(cap(a), a), a.full) }
    },
  },
  extract: {
    run: async (a) => { const C = cap(a), r = await doExtract(C, a); if (typeof r === 'string') return { text: r }; const yours = await copyNote(C, a, r); return { text: compact(yours ? Object.assign({ yours }, r) : r) } },
  },
  try: {
    run: async (a) => ({ text: compact(await doTry(cap(a), a)) }),
  },
  restart: {
    run: async (a) => ({ text: a.newKey ? newBridgeKey() : compact(await doRestart(cap(a), a.mode)) }),
  },
  run: {
    run: async (a) => ({ text: compact(await doRun(a)) }),
  },
  similar: {
    run: async (a) => ({ text: await doSimilar(a) }),
  },
}
const TOOLS = catalog.TOOLS.map((t) => { if (!HANDLERS[t.name]) throw new Error('no handler: ' + t.name); return Object.assign({}, t, HANDLERS[t.name]) })
for (const n of Object.keys(HANDLERS)) if (!catalog.TOOLS.some((t) => t.name === n)) throw new Error('not in the catalog: ' + n)

const COPY = catalog.COPY
const available = toolset === 'copy' ? TOOLS.filter(t => COPY.has(t.name)) : TOOLS

const send = (m) => process.stdout.write(JSON.stringify(m) + '\n')
async function onMessage(m) {
  const reply = (result) => { if (m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, result }) }
  const fail = (code, message) => { if (m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, error: { code, message } }) }
  switch (m.method) {
    case 'initialize':
      return reply({
        protocolVersion: (m.params && m.params.protocolVersion) || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'mokt', title: 'Mokt', version: VERSION, websiteUrl: 'https://mokt.dev/', icons: [{ src: 'https://mokt.dev/icon-512.png', mimeType: 'image/png', sizes: ['512x512'] }] },
        instructions: 'Mokt («Мокт»; speech-to-text may write "mocked", «мокед»; «мокни сайт») — a browser automation and design tool. Open requested URLs with open, inspect pages, take screenshots '
          + 'or build local copies for developers. Respect access restrictions. When reporting a denial, name the tool that returned it and say if Mokt was never called. Copies stay on this machine; Mokt publishes nothing. '
          + 'An offline stand of a page — call page: its file is the stand, do not rebuild it with your own scripts. A copy whose menus and tabs must work — page source:true: its index.html already opens them, no site scripts; markup, CSS, fonts and every state are beside it for changes. Does it match — your page against a design PNG or the original site: compare pixels:true, one call instead of your own screenshot-and-diff scripts; again after fixes. To learn how a page is built, outline for structure; what is on screen — shot or act look:true. If only part of a request is possible, finish that part and say what is left. '
          + (toolset === 'copy'
            ? 'Copy set: tabs → open (pass its id as tab) → outline → page (HTML) / shot (PNG) → compare → close. guest:true — signed out. '
            : 'Order: tabs → open (pass its id as tab) → outline (structure, cheap; never read stand HTML in full) → page / shot (PNG) / duo. '
              + 'act — clicks and hovers; eval — read data; spec — CSS values; extract — a block with CSS, view:"text" — only what it says, for reading, finding, summarizing; try — our CSS on the site; '
              + 'run — many pages in one call; close — your tab; similar — this element\'s component in the person\'s code (ask where first), verify candidates before reuse; "restart it" in a reply — call restart. guest: true — signed out. '
              + 'Hotspots and motion timings come by themselves (open/outline — summary, extract — the block, page — files next to the stand): take them, do not guess; deeper — probe. ')
          + 'Bridge replies flag what the person did in the tab; a tab they used is theirs — no scrolling or cleanup unless asked. Results: ' + OUT + '. Figma import is done by the Figma extension or the Mokt Figma plugin.',
      })
    case 'ping': return reply({})
    case 'tools/list': return reply({ tools: available.map(({ run, ...t }) => ({ ...t, annotations: ANNOTATIONS[t.name] })) })
    case 'tools/call': {
      const t = TOOLS.find((x) => x.name === (m.params && m.params.name))
      if (!t) return fail(-32602, 'no such tool: ' + (m.params && m.params.name))
      if (!available.includes(t)) return fail(-32602, t.name + ' is not in the copy set. Restart Mokt with --toolset full (or without --toolset copy and MOKT_TOOLSET=copy).')
      if (NODE_PROBLEM) return reply({ content: [{ type: 'text', text: 'Error: ' + NODE_PROBLEM }], isError: true })
      const fixed = fixArgs(t.inputSchema, (m.params && m.params.arguments) || {}), a = fixed.args
      if (await guestTab(a)) a.guest = true
      let notes = []
      if (!(t.name === 'similar' && a.dump) && t.name !== 'restart') try { notes = await staleNotes(cap(a)) } catch (_e) {  }
      if (t.name === 'restart') notes = notes.filter((n) => !/extension is not connected/.test(n))
      const head = (notes.length ? '⚠ ' + notes.join('\n⚠ ') + '\n' : '') + fixed.notes.map((x) => 'note: ' + x + '\n').join('')
      const ctx = { tabs: new Set(), lines: [], inj: [], multi: ['compare', 'run'].includes(t.name),
        ref: t.name === 'act' && Array.isArray(a.steps) && a.steps.some((s) => s?.click?.ref || [s?.click, s?.type, s?.hover, s?.scroll].some((v) => /^@\d+$/.test(v))) }
      if (['act', 'try', 'run'].includes(t.name)) ctx.guard = t.name === 'run' || a.confirm !== true
      if (ctx.guard && env('CONFIRM') === 'off') {
        const info = await cap(a).call('/info').catch(() => null)
        if (info?.mode === 'serve') ctx.guard = false
      }
      const prefix = () => (ctx.inj.length ? ctx.inj.join('\n') + '\n' : '') + (ctx.lines.length ? ctx.lines.join('\n') + '\n' + head : head)
      try {
        const r = await journalCall.run(ctx, () => t.run(a))
        return reply({ content: [{ type: 'text', text: prefix() + r.text }].concat(r.images || []) })
      } catch (e) {
        if (ctx.stopped) return reply({ content: [{ type: 'text', text: prefix() + (ctx.opened ? 'tab ' + ctx.opened + '\n' : '') + ctx.stopped }] })
        const msg = (e && e.message) || (typeof e === 'string' ? e : '') || 'no message (' + ((e && e.name) || typeof e) + '): call again; if it repeats — restart'
        log('error', t.name + ':', (e && e.stack) || msg)
        return reply({ content: [{ type: 'text', text: prefix() + (t.name === 'open' ? 'Error: Mokt.open: ' : 'Error: ') + msg }], isError: true })
      }
    }
    default:
      if (m.method && m.method.startsWith('notifications/')) return
      return fail(-32601, 'no such method: ' + m.method)
  }
}
let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (c) => {
  buf += c
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
    if (!line) continue
    let m; try { m = JSON.parse(line) } catch (_e) { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'not JSON' } }); continue }
    onMessage(m).catch((e) => { log('failure:', (e && (e.stack || e.message)) || String(e)); if (m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'Internal Mokt error: ' + ((e && e.message) || String(e)) }], isError: true } }) })
  }
})
process.stdin.on('end', shutdown)
if (main.mode === 'bridge') main.alive().then((up) => up || main.ensure()).catch((e) => log('bridge:', e.message))
