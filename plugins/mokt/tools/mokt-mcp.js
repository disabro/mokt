#!/usr/bin/env node
//
// Claude Desktop — claude_desktop_config.json:
//
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), { spawn, execFileSync } = require('child_process')
const journalCall = new (require('node:async_hooks').AsyncLocalStorage)()
const { risky, probeRisk, stop: STOP, checkStep } = require('./lib/irreversible.js')
const { pageSpec, pageExtract, pageCanvasMark } = require('./lib/inspect.js')
const { pageHotspots, pageProbeRest, pageProbeMark, pageProbeDiff, pageProbeDone } = require('./lib/hotspots.js')
const { pageLossTag, pageLossCheck } = require('./lib/losses.js')
const { pageUseMark, pageUseDone } = require('./lib/svg-ids.js')
const { pageScrollSave, pageScrollBack } = require('./lib/scroll.js')
const { pageMotion } = require('./lib/motion.js')
const { COVERED, MISSED, pageCoverCheck, pageCoverReached } = require('./lib/cover.js')
const similarLib = require('./lib/similar.js')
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

const isTabId = (t) => typeof t === 'number' || /^\d+$/.test(t) || /^[0-9A-F]{32}$/i.test(t)
class Capture {
  constructor(o) { Object.assign(this, o); this.child = null; this.starting = null; this.infoAt = 0; this.infoV = null }
  get base() { return 'http://127.0.0.1:' + this.port }
  async alive() { try { await fetch(this.base + '/info', { signal: AbortSignal.timeout(3000) }); return true } catch (_e) { return false } }
  async ensure() {
    if (this.child && await this.alive()) return
    if (!this.own && await this.alive()) return
    if (this.own && !this.child && await this.alive()) throw new Error('port ' + this.port + ' (' + this.label + ') is taken by another process — set MOKT_GUEST_PORT')
    if (this.mode === 'attach') throw new Error('nothing is running at ' + this.base + ' — start node tools/ir-capture.js --serve or --bridge, or remove MOKT_MODE=attach')
    if (!this.starting) this.starting = (async () => {
      const args = [path.join(__dirname, 'ir-capture.js'), this.mode === 'bridge' ? '--bridge' : '--serve', '--port', String(this.port), '--out', OUT]
      if (this.mode !== 'bridge') { args.push('--profile', this.profile); if (this.headless) args.push('--headless') }
      fs.mkdirSync(path.join(os.homedir(), '.mokt'), { recursive: true })
      const logFile = path.join(os.homedir(), '.mokt', 'mcp-capture.log')
      const fd = fs.openSync(logFile, 'a'), from = fs.fstatSync(fd).size
      log('starting', this.label + ':', args.slice(1).join(' '), '· log', logFile)
      const c = this.child = spawn(process.execPath, args, { stdio: ['ignore', fd, fd] })
      c.on('exit', (code) => { log('ir-capture (' + this.label + ') exited, code', code); if (this.child === c) this.child = null })
      for (let i = 0; i < 100; i++) {
        if (await this.alive()) return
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
      && !(route === '/page' && body.url)) {
      const key = body.tabId ?? body.tab ?? null
      if (!ctx.tabs.has(key)) {
        ctx.tabs.add(key)
        const j = await this.call('/journal', { tab: body.tab, tabId: body.tabId }).catch(() => null)
        if (j?.summary) ctx.lines.push((ctx.multi ? 'tab ' + j.id + ' · ' : '') + j.summary)
        if (j?.stale && ctx.ref) ctx.lines.push('⚠ the page changed since you looked — check @N with outline')
      }
    }
    const r = await fetch(this.base + route, route === '/tabs' ? { signal: AbortSignal.timeout(10000) }
      : { method: 'POST', body: JSON.stringify(body || {}), signal: AbortSignal.timeout(minutes * 60000) })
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
      await fetch(this.base + '/stop', { method: 'POST', signal: AbortSignal.timeout(2000) }).catch(() => {})
      await Promise.race([new Promise((r) => c.once('exit', r)), sleep(3000)])
      if (this.child) this.child.kill()
    }
    if (this.temp) fs.rmSync(this.profile, { recursive: true, force: true })
  }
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
const main = new Capture({ port: PORT, mode: MODE, profile: PROFILE, headless: env('HEADLESS') === '1', label: 'main' })
let guestCap = null
const guest = () => guestCap || (guestCap = new Capture({ port: GUEST_PORT, mode: 'serve', own: true, temp: true, headless: true, label: 'guest, signed out',
  profile: fs.mkdtempSync(path.join(os.tmpdir(), 'mokt-guest-')) }))
const cap = (a) => (a && a.guest ? guest() : main)

async function shutdown() {
  await Promise.all([main.stop(), guestCap && guestCap.stop()].filter(Boolean))
  process.exit(0)
}
process.on('exit', () => { for (const c of [main, guestCap]) if (c && c.child) c.child.kill() })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, shutdown)

const myFiles = [__filename, path.join(__dirname, 'lib/irreversible.js'), path.join(__dirname, 'lib/outline.js'), path.join(__dirname, 'lib/inspect.js'), path.join(__dirname, 'lib/hotspots.js'), path.join(__dirname, 'lib/losses.js'), path.join(__dirname, 'lib/motion.js'), path.join(__dirname, 'lib/injection.js')]
const mtimes = () => myFiles.map((f) => { try { return fs.statSync(f).mtimeMs } catch (_e) { return 0 } }).join()
const STARTED = mtimes()
const told = new Set()
let extStuck = null
const older = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let k = 0; k < 3; k++) { if ((x[k] || 0) !== (y[k] || 0)) return (x[k] || 0) < (y[k] || 0) } return false }
async function staleNotes(C) {
  const now = diskVersion(), notes = []
  if (mtimes() !== STARTED || now !== VERSION) notes.push('the Mokt MCP server was updated on disk (' + VERSION + ' → ' + now + '), but the old process is answering: reconnect mokt in /mcp')
  try {
    const i = await C.info()
    if (!i && C.child === null && await C.alive()) notes.push('ir-capture on port ' + C.port + ' is outdated (no /info) — restart it: the restart tool')
    if (i && i.version && !i.version.includes('v' + now)) notes.push('ir-capture on port ' + C.port + ' runs version ' + (/v[\d.]+/.exec(i.version) || [i.version])[0] + ', disk has v' + now + ' — restart it: the restart tool')
    if (i && i.mode === 'bridge' && typeof i.extension === 'string' && /^\d/.test(i.extension) && older(i.extension, extDisk()) && extStuck !== i.extension) notes.push('the extension in Chrome is ' + i.extension + ', disk has ' + extDisk() + ': the restart tool (or chrome://extensions → Mokt → reload). Everything works on ' + i.extension + ' meanwhile')
    if (i && i.mode === 'serve' && C.port === PORT && C.mode !== 'serve' && fs.existsSync(path.join(os.homedir(), '.mokt', 'bridge-key'))) notes.push('Mokt is running its own Chrome (serve): the person\'s sign-ins and tabs are not here. To use their Chrome: restart {"mode":"bridge"}')
    if (i && i.mode === 'bridge' && i.extension === null) notes.push('the bridge is running, but the Mokt extension is not connected: ask the person to open Chrome with the Mokt extension (the bridge key goes into its Options); the bridge waits while Chrome is closed')
  } catch (_e) {  }
  const fresh = notes.filter((n) => !told.has(n)); fresh.forEach((n) => told.add(n))
  return fresh
}

const OUTLINE_JS = fs.readFileSync(path.join(__dirname, 'lib/outline.js'), 'utf8')
const ACT_STATE_JS = `(() => { let n = 0; for (const x of document.querySelectorAll('[data-mg]')) n = Math.max(n, +x.getAttribute('data-mg') || 0)
  const o = {}; for (const e of document.querySelectorAll('button,a[href],[role=button],[role=tab],[role=switch],[role=checkbox],[role=menuitem],[role=option],summary,input,select')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue
    if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    if (!e.hasAttribute('data-mg')) e.setAttribute('data-mg', ++n)
    const t = (e.getAttribute('aria-label') || e.innerText || e.value || e.title || '').replace(/\\s+/g, ' ').trim().slice(0, 50)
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
const ACT_DIFF_JS = onPage(pageProbeDiff, { act: true })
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
const safe = (n) => String(n || 'page').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'page'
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
      if (best.length > 1 && !o.nth) throw new Error('click "' + want + '": ' + best.length + ' identical matches — ' + best.slice(0, 4).map(where).join('; ') + '. Narrow it with within (where to look), role or nth')
      const el = o.nth ? cands[o.nth - 1] : best[0]
      if (!el) throw new Error('click "' + want + '": nth ' + o.nth + ' — found ' + cands.length)
      for (const x of document.querySelectorAll('[data-mg-pick]')) x.removeAttribute('data-mg-pick')
      el.setAttribute('data-mg-pick', '')
      return undefined
    }
    if (Date.now() - t0 > lim) throw new Error('click "' + want + '": not found in ' + lim / 1000 + ' s' + (o.within ? ' in ' + o.within + (scopes.length ? '' : ' (and ' + o.within + ' itself is missing)') : ''))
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
})(${+q || 500}, ${+lim || 15000})`
const REF = (v) => (typeof v === 'string' && /^@\d+$/.test(v) ? '[data-mg="' + v.slice(1) + '"]' : v)
const wantsReveal = (a) => a.reveal !== false && !(a.steps || []).some((s) => s && (s.scroll === 'end' || s.reveal))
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

function prepSteps(steps, confirm) {
  const ctx = journalCall.getStore()
  const guard = ctx?.guard && confirm !== true
  const out = []
  for (const s0 of steps || []) {
    const s = Object.assign({}, s0)
    if (s.press && ctx?.guard !== undefined) s.key = s.press
    if (s.idle !== undefined) { out.push({ eval: IDLE_JS(s.idle === true ? 500 : s.idle, s.timeout) }); continue }
    for (const k of ['click', 'hover', 'scroll', 'type', 'wait', 'hide']) if (s[k] !== undefined) s[k] = REF(s[k])
    if (s.expect && s.expect.selector) s.expect = Object.assign({}, s.expect, { selector: REF(s.expect.selector) })
    if (s.click && typeof s.click === 'object' && s.click.ref) s.click = REF('@' + s.click.ref)
    if (s.click && typeof s.click === 'object' && s.click.text && !s.click.selector) {
      const c = s.click
      out.push({ eval: PICK_JS({ text: c.text, within: REF(c.within), role: c.role, nth: c.nth, contains: c.contains, timeout: c.timeout || s.timeout }) })
      s.click = '[data-mg-pick]'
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
  window.__mgShotUndo = () => { st.remove(); for (const e of hidden) e.removeAttribute('data-mg-shot-hide'); delete window.__mgShotUndo }
  await new Promise((r) => ((window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout).call(window, r, 60))
  const de = document.documentElement, docW = Math.max(de.scrollWidth, innerWidth), docH = Math.max(de.scrollHeight, document.body ? document.body.scrollHeight : 0, innerHeight)
  const pad = +o.padding || 0
  let c
  if (targets.length) {
    const bs = targets.map(box)
    const x0 = Math.min(...bs.map((b) => b.x)) - pad, y0 = Math.min(...bs.map((b) => b.y)) - pad
    const x1 = Math.max(...bs.map((b) => b.x + b.w)) + pad, y1 = Math.max(...bs.map((b) => b.y + b.h)) + pad
    c = { x: Math.max(0, x0), y: Math.max(0, y0), width: Math.min(docW, x1) - Math.max(0, x0), height: Math.min(docH, y1) - Math.max(0, y0) }
  } else if (o.full) c = { x: 0, y: 0, width: docW, height: docH }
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
  if (a.viewport && !Array.isArray(a.viewport)) tabViewport.set(String(r.tabId), a.viewport)
  return Object.assign({}, a, { url: undefined, tab: r.tabId, opened: r.tabId })
}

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
  for (const t of targets) {
    if (t.kind === 'open' && (risky.test(t.name) || probeRisk.test(t.name))) { lines.push('skipped (risky click): ' + t.name + ' ' + t.ref); continue }
    try {
      await C.call('/eval', { tab, js: onPage(pageProbeRest, { sel: REF(t.ref) }) })
      await C.call('/steps', { tab, settle: false, steps: [{ hover: '#mg-probe-rest' }, { wait: 350 }] })
      await C.call('/eval', { tab, js: onPage(pageProbeMark) })
      const act = t.kind === 'open' ? { click: REF(t.ref) } : { hover: REF(t.ref) }
      await C.call('/steps', { tab, steps: prepSteps([act, { wait: 450 }]) })
      const d = await C.call('/eval', { tab, js: onPage(pageProbeDiff) })
      const verb = t.kind === 'open' ? 'click on ' : 'hover on '
      if (d.appeared && d.appeared.length) {
        let shot = null
        if (o.shots) shot = (await doShot(C, { name: 'probe-' + t.ref.slice(1), tab, select: d.appeared[0].sel, padding: 12, steps: [act, { wait: 300 }], out: o.out })).path
        lines.push(verb + t.name + ' ' + t.ref + ' → appeared: ' + d.appeared.map((x) => x.el + ' ' + x.size + (x.text ? ' «' + x.text + '»' : '')).join('; ') + (d.more ? ' … ' + d.more + ' more' : '') + (shot ? ' · ' + shot : ''))
        states.push({ ref: t.ref, kind: t.kind, appeared: d.appeared, shot })
      }
      if (d.urlChanged) { lines.push('  ⚠ ' + verb + t.ref + ' changed the address to ' + d.urlChanged + ' — went back'); await C.call('/eval', { tab, js: 'history.back(), true' }); await sleep(1200) }
      else if (t.kind === 'open') await C.call('/steps', { tab, steps: prepSteps([{ click: REF(t.ref) }, { wait: 300 }]) }).catch(() => {})
    } catch (e) { lines.push('failed: ' + t.name + ' ' + t.ref + ' — ' + String(e.message).slice(0, 120)) }
    if (journalCall.getStore()?.stopped) break
  }
  await C.call('/eval', { tab, js: onPage(pageProbeDone) }).catch(() => {})
  if (journalCall.getStore()?.stopped) throw new Error(journalCall.getStore().stopped)
  const n = targets.length + (all > targets.length ? ' of ' + all : '')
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
    try { fs.mkdirSync(path.join(os.homedir(), '.mokt'), { recursive: true }); fs.appendFileSync(path.join(os.homedir(), '.mokt', 'losses.jsonl'), JSON.stringify({ taken: rec.taken, url: rec.url, stand: standPath, checked: rec.checked, found: rec.found, byCause: rec.byCause }) + '\n') } catch (_e) {  }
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
  const js = '(() => { ' + OUTLINE_JS + '\nreturn irOutline(' + JSON.stringify({ select: REF(a.select), max: a.max, selectors: a.selectors, exclude: a.exclude, visible: a.visible, covered: a.covered, background: a.background }) + ') })()'
  const text = String(await C.call('/eval', Object.assign({ js, tab: a.tab }, size)))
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
  return (a.opened ? 'tab ' + a.opened + ' (opened for you; close it with close)\n' : '') + (a.note ? '⚠ ' + a.note + '\n' : '') + text + hot + mo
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
async function pageShots(C, a, viaBridge, opened) {
  const vs = viewports(a, viaBridge), many = vs.length > 1
  const base = outFile(a.out, '_src-' + safe(a.name), '.html')
  const results = []
  let revealed = null
  if (wantsReveal(a) && a.tab && !a.shots) {
    try { revealed = await C.call('/steps', { tab: a.tab, settle: false, steps: sizeStep(vs[0]).concat([{ reveal: true }]) }); a = Object.assign({}, a, { reveal: false }) }
    catch (_e) {  }
  }
  let tag = null, lossWhy = null
  if (a.losses === false) lossWhy = null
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
      const pr = rec.total ? await probeTargets(C, a.tab, rec, { limit: a.probeLimit }) : { lines: [] }
      const first = all.find((x) => x.path)
      if (first) { const f = first.path.replace(/\.html?$/i, '') + '.hotspots.txt'; fs.writeFileSync(f, (rec.url || '') + '\n\n' + rec.text + '\n\n' + pr.lines.join('\n') + '\n'); out.hotspots = { total: rec.total, file: f, found: pr.lines.length > 1 ? pr.lines.length - 1 : 0, head: rec.text.split('\n')[0] } }
    } catch (e) { out.hotspots = { error: String(e.message).slice(0, 120) } }
  }
  if (tag && tag.spec && out.path && !out.blocked) {
    try { out.losses = await lossCheck(C, a, tag, out.path, vs[0]) } catch (e) { out.losses = { error: String(e.message).slice(0, 160) } }
  } else if (lossWhy) out.losses = { skipped: lossWhy }
  else if (tag && !tag.spec) out.losses = { skipped: 'no check: the page has no elements to mark' }
  if (opened) await C.call('/close', { tab: opened, back: backOf.get(String(opened)) }).catch(() => {})
  return out
}
function outFile(out, name, ext) {
  if (!out) return path.join(OUT, name + ext)
  const o = tilde(out)
  const dir = /[\/\\]$/.test(o) || (fs.existsSync(o) && fs.statSync(o).isDirectory()) || !path.extname(o)
  return dir ? path.join(o, name + ext) : o
}
async function doShot(C, a) {
  const viaBridge = await C.isBridge()
  const vs = viewports(a, viaBridge), many = vs.length > 1
  a = await aim(C, a)
  const base = outFile(a.out, safe(a.name), '.png')
  const results = []
  for (const v of vs) {
    const file = withW(base, v, many)
    const prep = SHOT_PREP({ select: REF(a.select), from: REF(a.from), to: REF(a.to), full: a.full, padding: a.padding, hideFixed: a.hideFixed,
      hide: [].concat(a.hide || []).map(REF), rects: Object.fromEntries(Object.entries(a.rects || {}).map(([k, s]) => [k, REF(s)])), scale: a.scale })
    const r = await C.call('/shot', { tab: a.tab, steps: sizeStep(v).concat(prepSteps(a.steps)), prep, scale: a.scale })
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.from(r.png, 'base64'))
    const i = r.info || {}, c = i.clip || {}
    results.push({ tabId: a.opened, path: file, px: Math.round(c.width * r.dpr) + '×' + Math.round(c.height * r.dpr), dpr: r.dpr, clip: c, rects: i.rects, window: i.window, url: i.url,
      warnings: [i.cut ? 'the crop is over 16,000 px on a side — cut at the bottom' : '', i.hidden ? 'elements hidden: ' + i.hidden : ''].filter(Boolean) })
  }
  if (viaBridge) {
    let vis = null; try { vis = await C.call('/eval', { tab: a.tab, js: 'document.visibilityState' }) } catch (_e) {  }
    if (vis === 'hidden') for (const x of results) x.warnings.push('the tab is in the background: Chrome may not draw lazy content there (charts, canvas, video) — empty blocks may be empty only in the shot. If something is missing, open the page with foreground: true (ask the person first) and shoot again')
  }
  return many ? { results } : results[0]
}
async function doDuo(C, a) {
  const vs = viewports(a, true), many = vs.length > 1, results = []
  for (const v of vs) {
    const b = Object.assign({ out: OUT }, a, a.out ? { out: tilde(a.out) } : {}, { select: REF(a.select), name: many && v ? a.name + '-w' + v.width : a.name, steps: sizeStep(v).concat(prepSteps(a.steps)), viewport: undefined, guest: undefined })
    if (v && v.dpr && !a.scale) b.scale = v.dpr + 'x'
    results.push(Object.assign({ viewport: v || undefined }, await C.call('/duo', b)))
  }
  return many ? { results } : results[0]
}
const EVAL_INLINE = 60000
async function doEval(C, a) {
  const v = await C.call('/eval', { js: a.js, tab: a.tab })
  try { injectWarn(pageInjection({ texts: stringsOf(v) })) } catch (_e) {  }
  return v
}

async function evalSized(C, a, js) {
  const viaBridge = await C.isBridge()
  if (viaBridge && !a.viewport) {
    if (a.steps && a.steps.length) await C.call('/steps', { tab: a.tab, steps: prepSteps(a.steps) })
    return C.call('/eval', { tab: a.tab, js })
  }
  const v = viewports(a, viaBridge)[0]
  if (!viaBridge) {
    const r = await C.call('/steps', { tab: a.tab, settle: false, steps: sizeStep(v).concat(prepSteps(a.steps), [{ eval: '(async () => ({ __val: await ' + js + ' }))()' }]) })
    const hit = (r.evals || []).filter((x) => x && '__val' in x).pop()
    if (hit) return hit.__val
  }
  const prep = '(async () => ({ clip: { x: 0, y: 0, width: 1, height: 1 }, value: await ' + js + ' }))()'
  return (await C.call('/shot', { tab: a.tab, steps: sizeStep(v).concat(prepSteps(a.steps)), prep })).info.value
}
async function doSpec(C, a) {
  a = await aim(C, a)
  const arg = { selectors: Array.isArray(a.selectors) ? a.selectors.map(REF) : Object.fromEntries(Object.entries(a.selectors || {}).map(([k, v]) => [k, REF(v)])), props: a.props }
  return { tabId: a.opened, spec: await evalSized(C, a, onPage(pageSpec, arg)) }
}
const SPEC_ORDER = ['n', 'box', 'font', 'ls', 'case', 'color', 'bg', 'pad', 'margin', 'border', 'radius', 'layout', 'opacity', 'shadow', 'backdrop', 'text', 'error']
const specKeys = (r) => [...SPEC_ORDER.filter((k) => k in r), ...Object.keys(r).filter((k) => !SPEC_ORDER.includes(k))]
const specText = (spec) => Object.entries(spec || {}).map(([k, r]) => k + ' | ' + (r ? specKeys(r).map((p) => p + ' ' + r[p]).join(' · ') : 'not on the page')).join('\n')
const DIFF_WEIGHT = { missing: 100, extra: 100, error: 100, box: 35, font: 16, text: 12, layout: 8, color: 4, bg: 4, other: 2 }
function specDiff(x, y, tol, positions) {
  const near = (p, q) => {
    const a = String(p).match(/-?\d+(\.\d+)?/g), b = String(q).match(/-?\d+(\.\d+)?/g)
    if (!a || !b || a.length !== b.length || String(p).replace(/-?\d+(\.\d+)?/g, '#') !== String(q).replace(/-?\d+(\.\d+)?/g, '#')) return false
    return a.every((v, i) => Math.abs(+v - +b[i]) <= tol)
  }
  const groups = [], counts = new Map()
  const keys = new Set([...Object.keys(x), ...Object.keys(y)])
  const box = (v) => !positions && v ? v.replace(/^\S+\s/, '') : v
  for (const selector of keys) {
    const p = x[selector], q = y[selector], changes = []
    function add(property, category, line) {
      const weight = Object.hasOwn(DIFF_WEIGHT, property) ? DIFF_WEIGHT[property] : DIFF_WEIGHT.other
      changes.push({ property, weight, line })
      counts.set(category, (counts.get(category) || 0) + 1)
    }
    if (!p || !q) {
      if (p === q) continue
      const kind = p ? 'missing' : 'extra'
      add(kind, kind, selector + ': ' + (p ? 'present → missing' : 'missing → present'))
    } else {
      for (const f of new Set([...specKeys(p), ...specKeys(q)])) {
        if (f === 'n') continue
        const a = f === 'box' ? box(p[f]) : p[f], b = f === 'box' ? box(q[f]) : q[f]
        if (a === b || (a !== undefined && b !== undefined && f !== 'text' && near(a, b))) continue
        const category = f === 'box' ? (positions && a?.split(' ')[1] === b?.split(' ')[1] ? 'position' : 'wrong size')
          : f === 'text' || f === 'error' ? f : 'style'
        add(f, category, selector + '.' + f + ': ' + (a ?? '—') + ' → ' + (b ?? '—'))
      }
    }
    if (!changes.length) continue
    changes.sort((a, b) => b.weight - a.weight || a.property.localeCompare(b.property))
    groups.push({ selector, weight: changes[0].weight, penalty: Math.min(100, changes.reduce((n, c) => n + c.weight, 0)),
      diff: changes.map((c) => c.line) })
  }
  groups.sort((a, b) => b.weight - a.weight || b.penalty - a.penalty)
  const worst = groups.reduce((n, g) => Math.max(n, g.penalty), 0)
  const mean = groups.reduce((n, g) => n + g.penalty, 0) / Math.max(1, keys.size)
  const score = groups.length ? Math.min(99, Math.round(100 - (worst + 3 * mean) / 4)) : 100
  const verdict = score >= 95 ? 'match' : score >= 80 ? 'close' : score >= 50 ? 'partial' : 'different'
  return { same: !groups.length, diff: groups.flatMap((g) => g.diff), groups, score, verdict,
    summary: ['missing', 'extra', 'error', 'wrong size', 'position', 'text', 'style'].filter((k) => counts.has(k)).map((k) => counts.get(k) + ' ' + k).join(', ') }
}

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
  let different = 0
  for (let y = 0; y < height; y += 256) {
    const h = Math.min(256, height - y)
    ctx.save()
    ctx.beginPath(); ctx.rect(0, y, width, h); ctx.clip()
    const read = (img) => { ctx.drawImage(img, 0, y, width, h, 0, y, width, h); return ctx.getImageData(0, y, width, h) }
    const x = read(a).data, strip = read(b), z = strip.data
    ctx.restore()
    for (let i = 0; i < x.length; i += 4) {
      if (x[i] !== z[i] || x[i + 1] !== z[i + 1] || x[i + 2] !== z[i + 2] || x[i + 3] !== z[i + 3]) {
        different++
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
  return { width, height, different, ratio: different / (width * height), cropped, tall, png }
}

const PIXELS_MAX = +(process.env.MOKT_PIXELS_MAX || 1440 * 12000)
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
  const title = 'score ' + r.score + '/100 · ' + r.verdict
  const meta = full || r.a.tabId || r.b.tabId || r.a.shot || r.b.shot
  const lines = [title + (r.summary ? ' — ' + r.summary : '')]
  const shown = full ? r.diff : r.diff.slice(0, 20)
  lines.push(...shown)
  if (shown.length < r.diff.length) lines.push('… ' + (r.diff.length - shown.length) + ' more (full: true — all)')
  if (r.pixels) {
    const p = r.pixels
    lines.push('pixels: ' + +(p.ratio * 100).toPrecision(5) + '% different' + (p.cropped ? ' · different sizes, compared top-left ' + p.width + '×' + p.height : '') + (p.tall ? ' · long frames: compared the top ' + p.height + ' px (shot.select — a block)' : ''))
  }
  if (r.same && (r.a.tabId || r.b.tabId)) lines[0] = 'identical · ' + lines[0]
  if (meta) {
    lines.push(JSON.stringify({ a: r.a, b: r.b, aSpec: r.aSpec, bSpec: r.bSpec, pixels: r.pixels }))
  }
  return lines.join('\n')
}
async function doCompare(C, a) {
  if (a.pixels && !a.shot) throw new Error('compare: pixels requires shot')
  const viewport = a.shot?.viewport || a.viewport
  if (a.shot && Array.isArray(viewport) && viewport.length !== 1) throw new Error('compare: use one viewport for a pair of shots')
  const base = a.shot && outFile(a.shot.out || a.out, safe(a.shot.name || a.name || 'compare'), '.png').replace(/\.png$/i, '')
  const tol = a.tolerance === undefined ? 0.5 : +a.tolerance
  const pickSel = (i) => (Array.isArray(a.selectors) ? a.selectors : Object.fromEntries(Object.entries(a.selectors || {}).map(([k, v]) => [k, Array.isArray(v) ? v[i] : v])))
  const side = async (s, label) => {
    if (!s || (!s.tab && !s.url)) throw new Error('compare: ' + label + ' needs tab or url')
    const r = await doSpec(C, Object.assign({ selectors: pickSel(label === 'a' ? 0 : 1), props: a.props, viewport: a.viewport, steps: s.steps }, s))
    let shot = null
    if (a.shot) {
      shot = await doShot(C, { ...a.shot, viewport, url: undefined, tab: r.tabId || s.tab, out: base + '-' + label + '.png' })
    }
    return Object.assign(r, { shot: shot && shot.path })
  }
  const A = await side(a.a, 'a'), B = await side(a.b, 'b')
  const result = specDiff(A.spec, B.spec, tol, a.positions)
  const pixels = a.pixels ? await comparePixels(C, A.shot, B.shot, base + '-diff.png') : undefined
  return { ...result, pixels, a: { tabId: A.tabId, shot: A.shot }, b: { tabId: B.tabId, shot: B.shot }, aSpec: a.full ? A.spec : undefined, bSpec: a.full ? B.spec : undefined }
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
  a = await aim(C, a)
  const first = wantsReveal(a) ? Object.assign({}, a, { steps: [{ reveal: true }].concat(a.steps || []) }) : a
  const canvases = await canvasFrames(C, a)
  let r = await evalSized(C, first, onPage(pageExtract, { select: REF(a.select), canvases }))
  const far = (r.stats.skippedSheets || []).filter((u) => /^https?:/.test(u))
  if (far.length) {
    const extra = []
    for (const href of far.slice(0, 40)) {
      try { const res = await fetch(href, { signal: AbortSignal.timeout(15000) }); if (res.ok) extra.push({ href, text: await res.text() }) } catch (_e) {  }
      if (extra.reduce((n, x) => n + x.text.length, 0) > 8e6) break
    }
    if (extra.length) r = await evalSized(C, a, onPage(pageExtract, { select: REF(a.select), extra, canvases }))
  }
  await injectCheck(C, a.tab, a.select)
  const file = outFile(a.out, 'extract-' + safe(a.name || 'block'), '.html')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, '<!doctype html>\n<html' + (r.htmlAttrs ? ' ' + r.htmlAttrs : '') + '><meta charset=utf-8><title>' + safe(a.name || 'block') + '</title>\n<!-- Mokt extract · ' + r.url + ' · ' + a.select + ' · ' + new Date().toISOString() + ' -->\n<style>\n' + r.css + '\n</style>\n<body' + (r.bodyAttrs ? ' ' + r.bodyAttrs : '') + '>\n<div class="mg-extract">' + r.html + '</div>\n')
  const css = path.join(path.dirname(file), path.basename(file, '.html') + '.css')
  fs.writeFileSync(css, r.css + '\n')
  let hot = null
  try { const h = await hotspotsFor(C, a.tab, { within: a.select }); if (h && h.total) { hot = h.text; fs.appendFileSync(file, '<!-- block hotspots:\n' + h.text.replace(/--/g, '—') + '\n-->\n') } } catch (_e) {  }
  let motion = null
  if (a.motion !== false) { try { const m = await C.call('/eval', { tab: a.tab, js: onPage(pageMotion, { within: REF(a.select) }) }); if (m && m.total) { motion = m.text; fs.appendFileSync(file, '<!-- block motion:\n' + m.text.replace(/--/g, '—') + '\n-->\n') } } catch (_e) {  } }
  return Object.assign({ tabId: a.opened, path: file, css, size: r.size, bytes: { html: r.html.length, css: r.css.length } }, r.stats, hot ? { hotspots: hot } : {}, motion ? { motion } : {}, a.inline ? { html: r.html, cssText: r.css } : {})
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
function keyToClipboard() {
  const file = path.join(os.homedir(), '.mokt', 'bridge-key')
  let key; try { key = fs.readFileSync(file, 'utf8').trim() } catch (_e) { return false }
  const tries = process.platform === 'darwin' ? [['pbcopy', []]] : process.platform === 'win32' ? [['clip', []]]
    : [['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]]
  for (const [cmd, args] of tries) { try { execFileSync(cmd, args, { input: key, stdio: ['pipe', 'ignore', 'ignore'] }); return true } catch (_e) {  } }
  return false
}
async function doRestart(C, mode) {
  const now = diskVersion(), log2 = []
  if (mode) {
    const want = mode === 'bridge' ? 'bridge' : 'auto'
    let i = null; if (await C.alive()) { try { i = await C.call('/info') } catch (_e) {  } }
    const is = i ? (i.mode === 'bridge' ? 'bridge' : 'auto') : null
    if (C.mode === 'attach') throw new Error('MOKT_MODE=attach: Mokt starts nothing itself — switch ir-capture on the port by hand')
    C.mode = want
    if (is !== want) {
      if (C.child) await C.stop()
      else if (await C.alive()) {
        await fetch(C.base + '/stop', { method: 'POST', signal: AbortSignal.timeout(3000) }).catch(() => {})
        for (let k = 0; k < 25 && await C.alive(); k++) await sleep(200)
        if (await C.alive()) throw new Error('something on port ' + C.port + ' does not stop — close it and try again')
      }
      await C.ensure()
      log2.push(want === 'bridge' ? 'bridge started: you work in the person\'s own Chrome through the Mokt extension' : 'Mokt\'s own Chrome started')
    } else if (i && i.version && !i.version.includes('v' + now)) {
      const old = (/v[\d.]+/.exec(i.version) || [i.version])[0]
      const r = await doRestart(C)
      return { ...r, steps: [(want === 'bridge' ? 'the bridge was running' : 'Mokt\'s own Chrome was running') + ' an old ir-capture ' + old + ' — updated to v' + now, ...r.steps] }
    } else log2.push(want === 'bridge' ? 'the bridge is already running' : 'Mokt\'s own Chrome is already running')
    if (want === 'bridge') {
      let i2 = null; try { C.infoAt = 0; i2 = await C.info() } catch (_e) {  }
      if (!(i2 && typeof i2.extension === 'string')) log2.push(keyToClipboard()
        ? 'the bridge key is on the person\'s clipboard (value not shown). Tell the person: right-click the Mokt icon → Options → paste the key → Save. Do not read or paste the key yourself'
        : 'could not put the key on the clipboard — ask the person to open Mokt Options and copy the key from ~/.mokt/bridge-key. Do not read the key yourself')
    }
  } else if (C.child) { await C.stop(); await C.ensure(); log2.push('own ir-capture restarted') }
  else if (!(await C.alive())) { await C.ensure(); log2.push('nothing was on port ' + C.port + ' — ir-capture started') }
  else {
    let i = null; try { i = await C.call('/info') } catch (_e) {  }
    let argv = i && i.argv, cwd = i && i.cwd, pid = i && i.pid
    if (!argv) {
      pid = execFileSync('lsof', ['-nP', '-iTCP:' + C.port, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).trim().split('\n')[0]
      const cmd = execFileSync('ps', ['-o', 'args=', '-p', pid], { encoding: 'utf8' }).trim().split(/\s+/)
      argv = cmd.slice(1)
      try { cwd = execFileSync('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn'], { encoding: 'utf8' }).split('\n').find((l) => l.startsWith('n')).slice(1) } catch (_e) { cwd = ROOT }
    }
    if (!argv.some((x) => /ir-capture\.js$/.test(x))) throw new Error('port ' + C.port + ' is not ir-capture: ' + argv.join(' '))
    await fetch(C.base + '/stop', { method: 'POST', signal: AbortSignal.timeout(3000) }).catch(() => {})
    for (let k = 0; k < 25 && await C.alive(); k++) await sleep(200)
    if (await C.alive()) { process.kill(+pid); await sleep(500) }
    const logFile = path.join(os.homedir(), '.mokt', 'bridge.log')
    fs.mkdirSync(path.dirname(logFile), { recursive: true })
    const fd = fs.openSync(logFile, 'a')
    spawn(process.execPath, argv, { cwd, detached: true, stdio: ['ignore', fd, fd] }).unref()
    for (let k = 0; k < 50 && !(await C.alive()); k++) await sleep(200)
    if (!(await C.alive())) throw new Error('ir-capture did not start — see ' + logFile)
    log2.push('ir-capture restarted: node ' + argv.join(' ') + ' (log ' + logFile + ')')
  }
  C.infoAt = 0
  let i = await C.info()
  const ext = extDisk()
  if (i && i.mode === 'bridge') {
    for (let k = 0; k < 45 && !(i && typeof i.extension === 'string'); k++) { await sleep(1000); C.infoAt = 0; i = await C.info() }
    if (!(i && typeof i.extension === 'string')) log2.push('the extension did not connect to the bridge in 45 s — is the key in Mokt Options? Is Chrome open?')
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
          + 'the person updates it later (Chrome Web Store, or chrome://extensions → Load unpacked → ' + path.dirname(MANIFEST) + '). Do not call restart for this again')
      }
    } else log2.push('extension ' + i.extension + ' connected')
  }
  for (const n of [...told]) if (/перезапусти|restart|Обновить|reload/.test(n)) told.delete(n)
  return { ok: true, steps: log2, ircapture: i && i.version, extension: i && i.extension, disk: now, extensionDisk: extDisk() }
}

const ANN = (title, readOnlyHint, destructiveHint, openWorldHint = true, idempotentHint = readOnlyHint) =>
  ({ title, readOnlyHint, destructiveHint, idempotentHint, openWorldHint })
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
    return ptr.items.map((it, i) => {
      const fp = similarLib.pointerFingerprint(it), src = it.component && (it.component.name || it.component.file) ? Object.assign({ fw: 'dump', via: 'dump' }, it.component) : undefined
      const r = similarLib.searchSimilar(dir, fp, { limit: a.limit, source: src })
      r.header = { page: ptr.header.page, title: ptr.header.title, element: it.element }
      return (ptr.items.length > 1 ? (i + 1) + ') ' : '') + similarLib.similarText(fp, r)
    }).join('\n\n')
  }
  let tree, tabNote = ''
  if (a.dump) {
    tree = similarLib.parseDumpTree(a.dump)
    if (!tree) return 'similar: no nodes in the dump — pass the whole text from "=== MOKT v4" (or "Mokt pointer") on.'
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
  const left = () => {
    if (ctx.stopped) throw new Error(ctx.stopped)
    if (Date.now() - t0 > lim) throw new Error('time is up (' + (lim / 1000) + ' s)')
  }
  const opt = (o) => Object.assign({ tab }, vp !== undefined ? { viewport: vp } : {}, o || {})
  const api = {
    open: async (url, o = {}) => {
      left()
      const t = await aim(C, { url, tab })
      if (t.opened) own = tab = t.opened
      return C.call('/steps', { tab, steps: prepSteps([].concat(o.steps || [], o.idle === false ? [] : [{ idle: o.idle || 500 }])) })
    },
    spec: async (selectors, o = {}) => { left(); return (await doSpec(C, Object.assign({ tab, selectors }, vp !== undefined ? { viewport: vp } : {}, o))).spec },
    compare: async (o) => { left(); return doCompare(C, { viewport: vp, ...o }) },
    extract: async (select, o = {}) => { left(); const r = await doExtract(C, Object.assign({ tab, select }, o)); files.push(r.path); return r },
    steps: async (list, o = {}) => { left(); return C.call('/steps', { tab, steps: prepSteps(list, o.confirm) }) },
    click: async (target, o = {}) => { left(); const c = typeof target === 'string' && !/^[@.#\[]|^[a-z]+[.#\[:]/i.test(target) && !o.selector ? { text: target, within: o.within, role: o.role, nth: o.nth } : target
      return C.call('/steps', { tab, steps: prepSteps([Object.assign({ click: c }, o.cdp ? { input: 'cdp' } : {})].concat(o.expect ? [{ expect: typeof o.expect === 'string' ? { text: o.expect } : o.expect }] : [], o.idle ? [{ idle: o.idle }] : []), o.confirm) }) },
    expect: async (spec) => { left(); return C.call('/steps', { tab, steps: [{ expect: typeof spec === 'string' ? { text: spec } : spec }] }) },
    wait: async (x) => { left(); return C.call('/steps', { tab, steps: [{ wait: typeof x === 'string' ? REF(x) : x }] }) },
    idle: async (ms) => { left(); return C.call('/steps', { tab, steps: prepSteps([{ idle: ms || 500 }]) }) },
    evaluate: async (fn, ...args) => { left(); return C.call('/eval', { tab, js: typeof fn === 'function' ? '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')' : String(fn) }) },
    outline: async (o = {}) => { left(); return doOutline(C, opt(o)) },
    page: async (name, o = {}) => { left(); const r = await doPage(C, opt(Object.assign({ name }, o))); for (const x of [].concat(r.results || r).flatMap((y) => y.shots || [y])) { reports.push(x); if (x.path) files.push(x.path) } return r },
    shot: async (name, o = {}) => { left(); const r = await doShot(C, opt(Object.assign({ name }, o))); for (const x of [].concat(r.results || r)) files.push(x.path); return r },
    duo: async (select, o = {}) => { left(); const r = await doDuo(C, opt(Object.assign({ select, name: o.name || 'duo' }, o))); for (const x of [].concat(r.results || r)) if (x.dir) files.push(path.join(x.dir, 'block.png'), path.join(x.dir, 'screen.png')); return r },
    rects: async (map) => { left(); return C.call('/eval', { tab, js: '(' + ((m) => Object.fromEntries(Object.entries(m).map(([k, s]) => { const e = document.querySelector(s); if (!e) return [k, null]; const b = e.getBoundingClientRect(); return [k, { x: Math.round(b.left + scrollX), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height), radius: getComputedStyle(e).borderRadius }] }))).toString() + ')(' + JSON.stringify(Object.fromEntries(Object.entries(map).map(([k, s]) => [k, REF(s)]))) + ')' }) },
    freeze: async (on = true) => { left(); touched.add(tab); return C.call('/freeze', { tab, on }) },
    hotspots: async (o = {}) => { left(); return (await hotspotsFor(C, tab, o)).text },
    probe: async (o = {}) => { left(); const rec = await hotspotsFor(C, tab); return (await probeTargets(C, tab, rec, o)).lines },
    viewport: (v) => { vp = v },
    useTab: (t) => { tab = t },
    sleep: (ms) => sleep(Math.min(+ms || 0, 30000)),
    log: (...x) => { lines.push(x.map((y) => (typeof y === 'string' ? y : JSON.stringify(y))).join(' ')) },
    each: async (items, fn) => {
      for (let i = 0; i < items.length; i++) {
        const it = items[i], t1 = Date.now()
        if (Date.now() - t0 > lim) { rows.push({ item: it, ok: false, error: 'not started: time is up' }); continue }
        try { const r = await fn(it, i); rows.push(Object.assign({ item: it, ok: true }, r && typeof r === 'object' ? r : r === undefined ? {} : { value: r }, { ms: Date.now() - t1 })) }
        catch (e) { if (ctx.stopped) throw e; rows.push({ item: it, ok: false, error: String(e && e.message || e).slice(0, 300), ms: Date.now() - t1 }) }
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
  if (error) for (const t of new Set([tab, ...touched].filter((x) => x !== undefined && !(own && x === own && !a.keepTab)))) await C.call('/freeze', { tab: t, on: false }).catch(() => {})
  if (own && !a.keepTab) await C.call('/close', { tab: own, back: backOf.get(String(own)) }).catch(() => {})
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
  return { ok: !error && rows.every((r) => r.ok), error, result, tabId: a.keepTab ? own : undefined, rows, log: lines, failedAll: failed, sheet, files: files.length, s: Math.round((Date.now() - t0) / 1000) }
}

const CONFIRM = { type: 'boolean', description: 'Allow irreversible steps in this call.' }
const STEPS_FULL = {
  type: 'array',
  description: 'Ordered steps, one per object. {"click":".sel" | "@12" | {"text":"Analytics","within":"main","role":"tab"}} ("input":"cdp" for real mouse, text ties list candidates as errors), '
    + '{"submit":"form"}, {"hover":".sel"}, {"type":".sel","text":"…"} (real input replaces field text or inserts at editor caret, warns if rejected), {"key":"Enter" | "Control+a"} (real), '
    + '{"wait":".sel" | 500}, {"scroll":".sel" | "end"}, {"expect":{"selector":"…","text":"…"}} (error on mismatch), {"idle":500} (network quiet), {"eval":"js"}, {"hide":".sel"}, '
    + '{"freeze":true} (bridge, immediately after hover or click). @N from outline expires on reload. Multiple matches use first visible and report it.',
  items: { type: 'object' },
}
const STEPS = { type: 'array', description: 'Run first, as in act.steps: [{"click":"@12"},{"hover":".sel"}]', items: { type: 'object' } }
const TAB = { description: 'Tab id from tabs/open. Default: active tab.', anyOf: [{ type: 'string' }, { type: 'number' }] }
const URL_P = { type: 'string', description: 'New tab unless tab is set' }
const OUT_P = { type: 'string', description: 'File or folder; default ' + OUT.replace(os.homedir(), '~') }
const GUEST = { type: 'boolean', description: 'Signed out, cookie-free Chrome' }
const MOTION = { type: 'boolean', description: 'Default true: animation/transition duration, delay, easing, keyframes, target. false skips.' }
const VIEWPORT = {
  description: '{"width":1100,"height":900,"dpr":2} or widths [1000,1280]. Per-tab emulation. User window unchanged.',
  anyOf: [{ type: 'object', properties: { width: { type: 'number' }, height: { type: 'number' }, dpr: { type: 'number' } } }, { type: 'array', items: {} }, { type: 'number' }],
}
async function actRun(C, a, viaBridge, size) {
  const tag = (k, js) => ({ eval: '(async () => ({ __act: ' + JSON.stringify(k) + ', v: await ' + js + ' }))()' })
  const mine0 = prepSteps(a.steps).map((x) => (x.eval || x.pause !== undefined ? x : Object.assign({}, x, { pause: 0 })))
  const mine = [], clickAt = []
  for (const x of mine0) {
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
  let from = 0, retried = false, stop = null, tail = false
  if (viaBridge) { await ev(ACT_MARK_JS); got.st0 = await ev(ACT_STATE_JS); await ev(ACT_WATCH_JS) }
  for (;;) {
    try {
      if (viaBridge) {
        const r = await C.call('/steps', { tab: a.tab, steps: mine.slice(from).concat(tagB('wait', waitJs)), act: true, settle: false }); notes.push(...((r && r.warnings) || []))
        got.wait = await afterB(r, 'wait')
      } else {
        const r = await C.call('/steps', Object.assign({ tab: a.tab, settle: false, steps: (from ? [] : [tag('mark', ACT_MARK_JS), tag('st0', ST0_JS), { eval: ACT_WATCH_JS }])
          .concat(mine.slice(from), [tag('wait', waitJs), tag('diff', ACT_DIFF_JS), tag('st1', ACT_STATE_JS), tag('map', ACT_MAP_JS), tag('done', onPage(pageProbeDone))]) }, size))
        Object.assign(got, Object.fromEntries((r.evals || []).filter((x) => x && x.__act).map((x) => [x.__act, x.v])))
        notes.push(...(r.warnings || []))
        if (r.trace) log('act, ms per step:', r.trace.join(' '))
      }
      break
    } catch (e) {
      const miss = marked(e, MISSED), cov = marked(e, COVERED)
      if (!miss && !cov) { if (viaBridge) await ev(onPage(pageProbeDone)).catch(() => {}); throw e }
      if (miss && !retried) {
        retried = true; notes.push('the first click went elsewhere (' + miss.replace(/^.*?: the click went to |, not the target$/g, '') + ') — repeated once')
        from = clickAt[+/#(\d+)/.exec(miss)[1]]; continue
      }
      stop = cov || '⚠ the click did not reach the target twice: ' + miss.replace(/^.*?: /, '') + '. Something covers or moves it: outline or look:true'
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
  const changed = Object.keys(s1).filter((k) => k in s0 && s0[k] !== s1[k]).map((k) => '  ' + s0[k] + '  →  ' + s1[k])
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
  if (notes.length) out.push(...[...new Set(notes)].map((n) => '⚠ ' + n))
  const res = { text: out.join('\n') }
  if (a.look) { const sh = await doShot(C, { tab: a.tab, name: 'act', viewport: a.viewport, scale: a.scale || 1 }); res.images = [{ type: 'image', data: fs.readFileSync(sh.path).toString('base64'), mimeType: 'image/png' }] }
  return res
}

const TOOLS = [
  {
    name: 'tabs',
    description: 'List tabs, versions and mode (serve: Mokt Chrome, bridge: user\'s Chrome via extension).',
    inputSchema: { type: 'object', properties: { guest: GUEST } },
    run: async (a) => {
      const C = cap(a), tabs = await C.call('/tabs'), i = await C.info()
      const mode = (i && i.mode) || (C.child ? C.mode : '?')
      const note = mode === 'serve' ? 'own Chrome: Mokt\'s separate browser without the person\'s sign-ins and tabs. To work in the person\'s Chrome (their accounts, open tabs) — restart {"mode":"bridge"}'
        : mode === 'bridge' ? 'the person\'s Chrome through the extension: their sign-ins, their tabs' : undefined
      return { text: compact({ port: C.port, mode, note, started: C.child ? 'MCP' : 'already on the port', ircapture: i && i.version, extension: i && i.extension, mcp: VERSION, out: OUT, tabs }) }
    },
  },
  {
    name: 'open',
    description: 'Load URL in a new background tab by default. Wait for load. Returns tabId (pass as tab later; close with close) and hotspots. '
      + 'tab reuses that tab, sameTab uses the active one. Sign-in: the person signs in in Mokt\'s browser.',
    inputSchema: { type: 'object', properties: { url: { type: 'string' }, tab: TAB, sameTab: { type: 'boolean' }, foreground: { type: 'boolean', description: 'bridge: make it active' }, newWindow: { type: 'boolean', description: 'bridge: in its own background window' }, guest: GUEST }, required: ['url'] },
    run: async (a) => {
      const C = cap(a), t = await aim(C, a)
      let hot = ''
      try { const rec = await hotspotsFor(C, t.tab); hot = rec.total ? '\n' + hotHead(rec, 7) : '' } catch (_e) {  }
      return { text: compact({ tabId: t.opened || t.tab, note: t.note }) + hot }
    },
  },
  {
    name: 'close',
    description: 'Close a tab from open (never the person\'s) and restore the previously active tab.',
    inputSchema: { type: 'object', properties: { tab: TAB, guest: GUEST }, required: ['tab'] },
    run: async (a) => ({ text: compact(await cap(a).call('/close', { tab: a.tab, back: backOf.get(String(a.tab)) })) }),
  },
  {
    name: 'outline',
    description: 'Inspect structure, states, triggers and motion. Repeated names include context when available. Use @N in steps until reload. visible: on screen only. covered: expand occluded controls.',
    inputSchema: {
      type: 'object',
      properties: {
        url: URL_P, tab: TAB, steps: STEPS, guest: GUEST,
        select: { type: 'string', description: 'Only this block.' },
        exclude: { description: 'Skip selector list or "chrome" (header, nav, aside, footer)', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        visible: { type: 'boolean' }, covered: { type: 'boolean' },
        background: { type: 'boolean', description: 'Include page behind modal.' },
        max: { type: 'number', description: 'Line limit, default 400.' },
        selectors: { type: 'boolean', description: 'Print CSS selectors for buttons without unique text — for steps after a reload (page with url), where @N do not survive.' },
        viewport: { type: 'object', description: 'Own Chrome: default 1440×900. Bridge: actual window.', properties: { width: { type: 'number' }, height: { type: 'number' } } },
        full: { type: 'boolean', description: 'All hotspots and motion.' },
        motion: MOTION,
      },
    },
    run: async (a) => ({ text: await doOutline(cap(a), a) }),
  },
  {
    name: 'scan',
    description: 'List popup, menu and modal triggers, open layers, buttons and selectors.',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, steps: STEPS, guest: GUEST } },
    run: async (a) => { const C = cap(a), t = await aim(C, a); return { text: (t.opened ? 'tab ' + t.opened + '\n' : '') + scanText(await C.call('/scan', { tab: t.tab, steps: prepSteps(a.steps) })) } },
  },
  {
    name: 'page',
    description: 'Save the current tab (omit url) or a URL as offline HTML with CSS, fonts and images, no site scripts. shots: several states per load. out: absolute path (relative counts from the server folder). Keep resources beside the file. Also writes hotspots, .motion.txt and .losses.json (what differs from the live page).',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' }, url: { type: 'string' }, tab: TAB, reveal: { type: 'boolean', description: 'Default true: scroll to end and back for scroll reveals and lazy images. false captures as is.' }, steps: STEPS, viewport: VIEWPORT, guest: GUEST, shots: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, steps: STEPS }, required: ['name'] } }, assets: { type: 'string', enum: ['inline', 'files'], description: 'files: resources beside the HTML, smaller file' }, network: { type: 'boolean', description: 'log site requests to .network.json' }, motion: MOTION, out: OUT_P },
      required: ['name'],
    },
    run: async (a) => ({ text: compact(await doPage(cap(a), a)) }),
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
  {
    name: 'eval',
    description: 'Read tab data with JS as in DevTools (window, document, fetch, localStorage, sessionStorage); do not change the page unless asked. '
      + 'Returns awaited value, undefined as null. In own-Chrome mode (serve) the tab has none of the person\'s sign-ins or saved data — see tabs. '
      + 'Over 60,000 characters: saves raw result and returns path. Set out to your task folder.',
    inputSchema: { type: 'object', properties: { js: { type: 'string' }, tab: TAB, guest: GUEST, out: OUT_P }, required: ['js'] },
    run: async (a) => {
      const v = await doEval(cap(a), a), text = typeof v === 'string' ? v : JSON.stringify(v)
      if (text === undefined || text.length <= EVAL_INLINE) return { text: text === undefined ? 'null' : text }
      let json = typeof v !== 'string'; if (!json) try { JSON.parse(v); json = true } catch (_e) {  }
      const file = outFile(a.out, 'eval-' + new Date().toISOString().replace(/[:.]/g, '-'), json ? '.json' : '.txt')
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v, null, 1))
      return { text: 'result: ' + text.length.toLocaleString('en') + ' characters, saved as is to ' + file + (json ? ' (JSON — read it with JSON.parse once)' : '') + '\nstart: ' + text.slice(0, 1500) }
    },
  },
  {
    name: 'duo',
    description: 'Bridge only. Split screen.png into background.png (block removed, dimming kept), background-clean.png, modal.png (transparent with shadow) '
      + 'and block.png (box and radius crop, gaps filled with page color). layout.json: modal.box in screen CSS px, radii and inner buttons. viewport.dpr: 1–4.',
    inputSchema: { type: 'object', properties: { select: { type: 'string', description: 'Block CSS selector or @N from outline' }, name: { type: 'string' }, tab: TAB, steps: STEPS, viewport: VIEWPORT, scale: { type: 'string', description: '1x–4x; when viewport.dpr is not given' }, out: OUT_P }, required: ['select', 'name'] },
    run: async (a) => ({ text: compact(await doDuo(main, a)) }),
  },
  {
    name: 'hotspots',
    description: 'Mouse hotspots with @N: :hover/:focus CSS reveals, non-button pointers, tooltips (title, data-tooltip), disclosures (aria-haspopup, aria-expanded). '
      + 'Included in open, outline, page and extract. within limits to a block, styling adds color-only rules.',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, within: { type: 'string' }, styling: { type: 'boolean' }, max: { type: 'number' }, guest: GUEST } },
    run: async (a) => { const C = cap(a), t = await aim(C, a), rec = await hotspotsFor(C, t.tab, a); return { text: (t.opened ? 'tab ' + t.opened + '\n' : '') + (rec.text || 'no hotspots') + (rec.probed && !a.within ? '\n' + rec.probed.join('\n') : '') + (rec.file ? '\nfile: ' + rec.file : '') } },
  },
  {
    name: 'act',
    description: 'Click, hover or type, then report changes: new blocks (menus first, up to 3 with fresh @N), states, new URL. Nothing is undone. Waits for effects and loaders. Covered target: not clicked, overlay controls listed. look:true adds PNG.',
    inputSchema: { type: 'object', properties: { tab: TAB, url: URL_P, steps: STEPS_FULL, confirm: CONFIRM, viewport: VIEWPORT, look: { type: 'boolean' }, guest: GUEST }, required: ['steps'] },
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
  {
    name: 'probe',
    description: 'Real mouse hover on each "hover reveals" hotspot (limit 12). Reports what appeared. click:true also tests disclosures (risky ones like sign out, delete, buy are skipped; reopened state is closed). shots:true saves each PNG.',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, limit: { type: 'number' }, click: { type: 'boolean' }, shots: { type: 'boolean' }, guest: GUEST, out: OUT_P } },
    run: async (a) => {
      const C = cap(a)
      return keepScroll(C, a, async () => {
        const t = await aim(C, a), rec = await hotspotsFor(C, t.tab)
        const r = await probeTargets(C, t.tab, rec, a)
        return { text: (t.opened ? 'tab ' + t.opened + '\n' : '') + r.lines.join('\n') + (rec.file ? '\nfile: ' + rec.file : '') }
      })
    },
  },
  {
    name: 'freeze',
    description: 'Bridge only. Keep popups, tooltips and hover menus open. Block events and pause timers, rAF, animations and video. on:false releases. A setInterval started before the freeze is not stopped.',
    inputSchema: { type: 'object', properties: { tab: TAB, on: { type: 'boolean' } } },
    run: async (a) => ({ text: compact(await main.call('/freeze', { tab: a.tab, on: a.on !== false })) }),
  },
  {
    name: 'spec',
    description: 'Measure stand vs site at viewport size. One line per selector: box (x,y w×h), font (weight size/line-height family), color, background (hex colors), '
      + 'padding, border, radius, flex/grid, gap, alignment, shadow, opacity, text. selectors: list or {name: selector}. props: extra CSS properties.',
    inputSchema: { type: 'object', properties: { selectors: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'object' }] }, props: { type: 'array', items: { type: 'string' } }, url: URL_P, tab: TAB, steps: STEPS, viewport: VIEWPORT, guest: GUEST }, required: ['selectors'] },
    run: async (a) => { const r = await doSpec(cap(a), a); return { text: (r.tabId ? 'tab ' + r.tabId + '\n' : '') + specText(r.spec) } },
  },
  {
    name: 'compare',
    description: 'Compare site and local stand specs. a, b: {tab} or {url}. Different selectors: {name:["site","stand"]}. '
      + 'Score first, worst 20 differences ("selector.property: site → stand"). tolerance: 0.5 px. Box size only unless positions:true adds coordinates. '
      + 'shot: {select | from/to | full} saves both PNGs. pixels:true adds a diff PNG.',
    inputSchema: { type: 'object', properties: { a: { type: 'object' }, b: { type: 'object' }, selectors: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'object' }] }, props: { type: 'array', items: { type: 'string' } }, viewport: VIEWPORT, tolerance: { type: 'number' }, positions: { type: 'boolean' }, shot: { type: 'object' }, pixels: { type: 'boolean' }, full: { type: 'boolean', description: 'all differences and measurements' }, guest: GUEST, out: OUT_P }, required: ['a', 'b', 'selectors'] },
    run: async (a) => ({ text: compareText(await doCompare(cap(a), a), a.full) }),
  },
  {
    name: 'extract',
    description: 'Copy one block as editable HTML and matching CSS, including hover styles, fonts and animations. Asset URLs stay absolute. inline:true also returns both files.',
    inputSchema: { type: 'object', properties: { select: { type: 'string', description: 'Block CSS selector or @N' }, name: { type: 'string' }, url: URL_P, tab: TAB, reveal: { type: 'boolean', description: 'Default true: scroll to end and back for scroll reveals and lazy images. false captures as is.' }, steps: STEPS, viewport: VIEWPORT, inline: { type: 'boolean' }, guest: GUEST, motion: MOTION, out: OUT_P }, required: ['select'] },
    run: async (a) => ({ text: compact(await doExtract(cap(a), a)) }),
  },
  {
    name: 'try',
    description: 'Test stand CSS on the live page, capture PNG, restore CSS. css: text, cssFile: path. js — code (it cannot be undone — the page reloads after the shot, reload: false — keep it). '
      + 'shot: {select | from/to | full} as in shot. before:true adds a before shot. CSS-only pairs use one command and frame with animations paused, retrying if the feed changes.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' }, url: URL_P, tab: TAB, steps: STEPS, confirm: CONFIRM, css: { type: 'string' }, cssFile: { type: 'string' }, js: { type: 'string' }, reload: { type: 'boolean' }, shot: { type: 'object' }, before: { type: 'boolean' }, viewport: VIEWPORT, guest: GUEST, out: OUT_P } },
    run: async (a) => ({ text: compact(await doTry(cap(a), a)) }),
  },
  {
    name: 'restart',
    description: 'Restart ir-capture with unchanged port and options. Bridge also reloads a newer extension from disk. '
      + 'Call it when a response has ⚠ "restart it" or "the extension in Chrome is …". The MCP server itself is not restarted this way.',
    inputSchema: { type: 'object', properties: { guest: GUEST, mode: { type: 'string', enum: ['bridge', 'own'], description: '"bridge": user Chrome with sign-ins via extension. "own": separate Mokt Chrome.' } } },
    run: async (a) => ({ text: compact(await doRestart(cap(a), a.mode)) }),
  },
  {
    name: 'run',
    description: 'Batch similar pages after testing one manually. Async JS body, browser only (no require, files or network). Helpers: open(url) · click(text|sel|@N) · expect(text|{selector}) · wait(sel|ms) · steps([...]) · evaluate(fn) · outline() · page(name,{}) · shot(name,{}) · duo · rects · spec · compare · extract(sel) · hotspots() · probe · freeze · viewport({}) · useTab(id) · log · sleep(ms) · each(items, async (item,i) => ({...row})). click and steps take {confirm:true} for irreversible actions. Stops and timeouts return partial results.',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string' }, tab: TAB, viewport: VIEWPORT, guest: GUEST, keepTab: { type: 'boolean' }, timeout: { type: 'number', description: 'seconds, default 600' } },
      required: ['code'],
    },
    run: async (a) => ({ text: compact(await doRun(a)) }),
  },
  {
    name: 'similar',
    description: 'Find this element\'s component in the person\'s code to reuse, not rebuild ("I have this somewhere", "use our component"). Element: select (@N/selector) or dump (Mokt dump or pointer).',
    inputSchema: { type: 'object', properties: { dir: { type: 'string', description: 'Folder named, else your project' }, select: { type: 'string' }, dump: { type: 'string' }, tab: TAB, limit: { type: 'number' } } },
    run: async (a) => ({ text: await doSimilar(a) }),
  },
]

const COPY = new Set(['open', 'close', 'tabs', 'outline', 'page', 'shot', 'compare', 'restart'])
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
        instructions: 'Mokt («Мокт»; speech-to-text may write "mocked", «мокед»; «мокни сайт») — a design tool: local copies and screenshots of pages '
          + 'the user opens, to review a site, compare it with a layout or build a stand for developers. Copies stay on this machine; Mokt publishes nothing. '
          + 'A copy of a page — call page: its file is the finished copy, do not rebuild it with your own scripts. '
          + (toolset === 'copy'
            ? 'Copy set: tabs → open (pass its id as tab) → outline → page (HTML) / shot (PNG) → compare → close. guest:true — signed out. '
            : 'Order: tabs → open (pass its id as tab) → outline (structure, cheap; never read stand HTML in full) → page / shot (PNG) / duo. '
              + 'act — clicks and hovers; eval — read data; spec / compare — stand vs site; extract — a block with CSS; try — our CSS on the site; '
              + 'run — many pages in one call; close — your tab; similar — this element\'s component in the person\'s code, reuse it before writing new; "restart it" in a reply — call restart. guest: true — signed out. '
              + 'Hotspots and motion timings come by themselves (open/outline — summary, extract — the block, page — files next to the stand): take them, do not guess; deeper — probe. ')
          + 'Bridge replies flag person actions since your last call. Results: ' + OUT + '. Figma import is done by the Figma extension or the Mokt Figma plugin.',
      })
    case 'ping': return reply({})
    case 'tools/list': return reply({ tools: available.map(({ run, ...t }) => ({ ...t, annotations: ANNOTATIONS[t.name] })) })
    case 'tools/call': {
      const t = TOOLS.find((x) => x.name === (m.params && m.params.name))
      if (!t) return fail(-32602, 'no such tool: ' + (m.params && m.params.name))
      if (!available.includes(t)) return fail(-32602, t.name + ' is not in the copy set. Restart Mokt with --toolset full (or without --toolset copy and MOKT_TOOLSET=copy).')
      if (NODE_PROBLEM) return reply({ content: [{ type: 'text', text: 'Error: ' + NODE_PROBLEM }], isError: true })
      const a = (m.params && m.params.arguments) || {}
      let notes = []
      if (!(t.name === 'similar' && a.dump)) try { notes = await staleNotes(cap(a)) } catch (_e) {  }
      const head = notes.length ? '⚠ ' + notes.join('\n⚠ ') + '\n' : ''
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
        return reply({ content: [{ type: 'text', text: prefix() + 'Error: ' + msg }], isError: true })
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
