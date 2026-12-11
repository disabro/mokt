#!/usr/bin/env node
// Mokt MCP — снимки сайтов для ИИ-агента (Claude Code, Claude Desktop и любой клиент MCP):
// страница целиком в HTML для стенда, PNG страницы и блоков, серии состояний, разведка устройства сайта,
// скрипт по многим страницам за один вызов (run).
// Снимок элемента в дамп для Figma (/capture) сюда не выведен: в Figma переносит расширение Figma.
// stdio, без зависимостей (Node 22+). Работает поверх tools/ir-capture.js: команды идут на его
// HTTP-порт 127.0.0.1:8799; не запущен — MCP поднимает его сам.
//
// Подключить в Claude Code:
//   claude mcp add mokt -- node /путь/к/mokt/tools/mokt-mcp.js
// Claude Desktop — claude_desktop_config.json:
//   { "mcpServers": { "mokt": { "command": "node", "args": ["/путь/к/mokt/tools/mokt-mcp.js"] } } }
// Код MCP читается один раз при старте: после обновления — переподключить mokt в /mcp. MCP сам
// пишет об этом в ответах, как и о старом ir-capture на порту и старом расширении в Chrome.
//
// Режим — переменная MOKT_MODE:
//   auto   (по умолчанию) порт занят — работаем с тем, что там (свой Chrome или мост); свободен —
//          запускаем ir-capture --serve: отдельный Chrome с постоянным профилем ~/.mokt/chrome-profile,
//          в нём человек один раз входит на сайты, вход сохраняется между запусками;
//   bridge свободен — запускаем ir-capture --bridge: команды выполняет расширение Mokt в обычном
//          Chrome человека (нужен ключ моста в параметрах расширения);
//   attach только подключаться, ничего не запускать.
// "guest": true у инструментов — гостевой Chrome без входа (свой ir-capture --serve без окна на
// MOKT_GUEST_PORT 8796, временный профиль): страница, какой её видит человек без аккаунта.
// Ещё: MOKT_PORT (8799), MOKT_OUT (~/Downloads/mokt), MOKT_HEADLESS=1 — свой Chrome без окна,
// MOKT_PROFILE — папка профиля.
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), { spawn, execFileSync } = require('child_process')
const { pageSpec, pageExtract } = require('./lib/inspect.js')
const { pageHotspots, pageProbeMark, pageProbeDiff, pageProbeDone } = require('./lib/hotspots.js')
const { pageLossTag, pageLossCheck } = require('./lib/losses.js')
const onPage = (fn, arg) => '(' + fn.toString() + ')(' + JSON.stringify(arg) + ')'

const ROOT = path.join(__dirname, '..')
const MANIFEST = path.join(ROOT, 'extension/manifest.json')
const diskVersion = () => { try { return JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).version } catch (_e) { return '?' } }
const VERSION = diskVersion()
// настройки — переменные MOKT_*
const env = (k) => process.env['MOKT_' + k]
const PORT = +(env('PORT') || 8799)
const GUEST_PORT = +(env('GUEST_PORT') || 8796)
const MODE = env('MODE') || 'auto'
const tilde = (p) => p.replace(/^~(?=\/|$)/, os.homedir())
const OUT = path.resolve(tilde(env('OUT') || path.join(os.homedir(), 'Downloads', 'mokt')))
// постоянный профиль своего Chrome (там входы на сайты)
const PROFILE = tilde(env('PROFILE') || path.join(os.homedir(), '.mokt', 'chrome-profile'))

// stdout — канал протокола; всё остальное — в stderr
const log = (...a) => process.stderr.write('[mokt] ' + a.join(' ') + '\n')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── ir-capture на порту: найти или запустить. Основной (MOKT_MODE) и гостевой (свой, без входа)
const isTabId = (t) => typeof t === 'number' || /^\d+$/.test(t) || /^[0-9A-F]{32}$/i.test(t)
class Capture {
  constructor(o) { Object.assign(this, o); this.child = null; this.starting = null; this.infoAt = 0; this.infoV = null }
  get base() { return 'http://127.0.0.1:' + this.port }
  // жив ли сервер: любой HTTP-ответ. Не /tabs — мост отвечает на него, только когда к нему подключено
  // расширение (сразу после перезапуска — нет). GET /info: новый отвечает, старый — 405, оба быстро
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
      const fd = fs.openSync(logFile, 'a')
      log('starting', this.label + ':', args.slice(1).join(' '), '· log', logFile)
      const c = this.child = spawn(process.execPath, args, { stdio: ['ignore', fd, fd] })
      c.on('exit', (code) => { log('ir-capture (' + this.label + ') exited, code', code); if (this.child === c) this.child = null })
      for (let i = 0; i < 100; i++) {
        if (await this.alive()) return
        if (!this.child) throw new Error('ir-capture (' + this.label + ') did not start — see ' + logFile)
        await sleep(200)
      }
      throw new Error('ir-capture (' + this.label + ') did not answer in 20 s — see ' + logFile)
    })().finally(() => { this.starting = null })
    await this.starting
  }
  async call(route, body, minutes = 16) {
    await this.ensure()
    // tab: id из tabs / open (число у моста, 32 hex у своего Chrome) — устойчиво; иначе кусок адреса
    if (body && body.tab !== undefined && body.tab !== null && isTabId(body.tab)) body = Object.assign({}, body, { tabId: body.tab, tab: undefined })
    const r = await fetch(this.base + route, route === '/tabs' ? { signal: AbortSignal.timeout(10000) }
      : { method: 'POST', body: JSON.stringify(body || {}), signal: AbortSignal.timeout(minutes * 60000) })
    const t = await r.text()
    let v; try { v = JSON.parse(t) } catch (_e) { v = t }
    if (!r.ok) throw new Error((v && v.error) || ('HTTP ' + r.status + ' ' + t.slice(0, 200)))
    return v
  }
  // /info: режим и версии; у ir-capture до 05.12.2026 его нет — null
  async info() {
    if (Date.now() - this.infoAt < 30000) return this.infoV
    try { this.infoV = await this.call('/info') } catch (_e) { this.infoV = null }
    this.infoAt = Date.now(); return this.infoV
  }
  async isBridge() {
    if (this.child) return this.mode === 'bridge'
    const i = await this.info()
    if (i) return i.mode === 'bridge'
    const t = await this.call('/tabs')   // старый ir-capture: у моста у вкладок есть active
    return Array.isArray(t) && t.some((x) => 'active' in x)
  }
  // свой ir-capture — через /stop (тогда он закрывает и свой Chrome; от SIGTERM Chrome остался бы висеть)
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

// ── старые версии: MCP читает свой код один раз при старте, ir-capture и расширение — тоже. После
// обновления на диске они молча работали по-старому (параметра viewport не было, пути — прежние),
// пока их не перезапускали. Пишем об этом в ответе — один раз на каждую новую причину
const myFiles = [__filename, path.join(__dirname, 'lib/outline.js'), path.join(__dirname, 'lib/inspect.js'), path.join(__dirname, 'lib/hotspots.js'), path.join(__dirname, 'lib/losses.js')]
const mtimes = () => myFiles.map((f) => { try { return fs.statSync(f).mtimeMs } catch (_e) { return 0 } }).join()
const STARTED = mtimes()
const told = new Set()
async function staleNotes(C) {
  const now = diskVersion(), notes = []
  if (mtimes() !== STARTED || now !== VERSION) notes.push('the Mokt MCP server was updated on disk (' + VERSION + ' → ' + now + '), but the old process is answering: reconnect mokt in /mcp')
  try {
    const i = await C.info()
    if (!i && C.child === null) notes.push('ir-capture on port ' + C.port + ' is outdated (no /info) — restart it: the restart tool')
    if (i && i.version && !i.version.includes('v' + now)) notes.push('ir-capture on port ' + C.port + ' runs version ' + (/v[\d.]+/.exec(i.version) || [i.version])[0] + ', disk has v' + now + ' — restart it: the restart tool')
    if (i && i.mode === 'bridge' && typeof i.extension === 'string' && /^\d/.test(i.extension) && i.extension !== now) notes.push('the extension in Chrome is ' + i.extension + ', disk has ' + now + ': the restart tool (or chrome://extensions → Mokt → reload)')
    // мост настроен (есть ключ), а отвечает свой Chrome — агент иначе не замечал, что входов человека тут нет
    if (i && i.mode === 'serve' && C.port === PORT && C.mode !== 'serve' && fs.existsSync(path.join(os.homedir(), '.mokt', 'bridge-key'))) notes.push('Mokt is running its own Chrome (serve): the person\'s sign-ins and tabs are not here. To use their Chrome: restart {"mode":"bridge"}')
    if (i && i.mode === 'bridge' && i.extension === null) notes.push('the bridge is running, but the Mokt extension is not connected: ask the person to open Chrome with the Mokt extension (the bridge key goes into its Options); the bridge waits while Chrome is closed')
  } catch (_e) { /* ir-capture не поднялся — ошибка придёт из самого вызова */ }
  const fresh = notes.filter((n) => !told.has(n)); fresh.forEach((n) => told.add(n))
  return fresh
}

const OUTLINE_JS = fs.readFileSync(path.join(__dirname, 'lib/outline.js'), 'utf8')
// act: состояние кнопок до и после (нажата, открыта, подпись) — ключ data-mg, значение — строка для «было → стало»
const ACT_STATE_JS = `(() => { let n = 0; for (const x of document.querySelectorAll('[data-mg]')) n = Math.max(n, +x.getAttribute('data-mg') || 0)
  const o = {}; for (const e of document.querySelectorAll('button,a[href],[role=button],[role=tab],[role=switch],[role=checkbox],[role=menuitem],[role=option],summary,input,select')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue
    // скрытое (панель закрыта, visibility/opacity) — не в счёт: иначе каждое открытие панели — десятки «поменялось» с пустой подписью
    if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    if (!e.hasAttribute('data-mg')) e.setAttribute('data-mg', ++n)
    const t = (e.getAttribute('aria-label') || e.innerText || e.value || e.title || '').replace(/\\s+/g, ' ').trim().slice(0, 50)
    const st = ['aria-pressed', 'aria-expanded', 'aria-checked', 'aria-selected', 'aria-current'].map((k) => e.getAttribute(k) ? k.slice(5) + '=' + e.getAttribute(k) : '').filter(Boolean)
    const cm = (typeof e.className === 'string' ? e.className : '').match(/(^|\\s)(on|active|selected|current|open|checked)(\\s|$)/); if (cm) st.push(cm[2])
    if (e.disabled) st.push('disabled'); if (e.checked) st.push('checked')
    o[e.getAttribute('data-mg')] = e.tagName.toLowerCase() + ' «' + t + '»' + (st.length ? ' [' + st.join(', ') + ']' : '') + ' @' + e.getAttribute('data-mg') }
  return o })()`
// act: что видно до ввода — как pageProbeMark, но без CSS «переходы и анимации выключены». На 3D-плеере нулевая длительность
// бесконечной анимации заставляла сайт переключать класс у двух кнопок 30 раз в секунду: act принимал это за эффект и
// всегда ждал до потолка 1,5 с. Переход у появившегося не мешает: видимым считается уже с opacity > 0,01
const ACT_MARK_JS = `(() => { const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01 }
  window.__mgProbe = new Set([...(document.body || document.documentElement).querySelectorAll('*')].filter(vis)); window.__mgProbeUrl = location.href; return window.__mgProbe.size })()`
// act: ждём эффект, а не фиксированное время. Перед вводом агента — наблюдатель за DOM (свои data-mg* не в счёт).
// После ввода: первое изменение или 500 мс (подсказка с задержкой), затем тишина 2 кадра + 80 мс, всего не дольше 1,5 с.
// После клика, клавиши и текста — не меньше 350 мс: закрылась подсказка (первое изменение сразу), а панель
// открывается через 300 мс — без минимума act её не дожидался
// Кадры — rAF или 50 мс: во вкладке без кадров rAF не придёт
const ACT_WATCH_JS = `(() => { const w = window.__mgMut = { first: 0, last: 0, t0: performance.now() }
  w.obs && w.obs.disconnect()
  // в счёт — только то, что открывает и закрывает: узлы-элементы добавлены или убраны, class / hidden / open / aria-* /
  // data-state. Координаты, transform, style и текст таймера не в счёт: 3D-плеер меняет их непрерывно, «тишины» не было,
  // и act всегда упирался в потолок 1,5 с
  const ATTR = ['class', 'hidden', 'open', 'data-state', 'aria-expanded', 'aria-hidden', 'aria-pressed', 'aria-checked', 'aria-selected', 'aria-current', 'aria-label']
  const real = (r) => r.type === 'childList' ? [...r.addedNodes, ...r.removedNodes].some((n) => n.nodeType === 1 && n.tagName !== 'STYLE' && n.tagName !== 'SCRIPT') : true
  w.obs = new MutationObserver((rs) => { if (!rs.some(real)) return; const t = performance.now(); if (!w.first) w.first = t; w.last = t })
  w.obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ATTR }); return undefined })()`
const ACT_WAIT_JS = (min) => `(async (min) => { const w = window.__mgMut; if (!w) return 0
  const t0 = performance.now(), st = (window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout
  const tick = () => new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r() } }; requestAnimationFrame(f); st.call(window, f, 50) })
  while (!w.first && performance.now() - t0 < 500) await tick()
  if (w.first) for (let quiet = 0; (quiet < 2 || performance.now() - t0 < min) && performance.now() - t0 < 1500;) { const l = w.last; await tick(); quiet = w.last === l && performance.now() - w.last > 80 ? quiet + 1 : 0 }
  w.obs.disconnect(); return Math.round(performance.now() - w.t0) })(${min})`
// act: страница ещё грузится (после перехода или перезагрузки) — ждём body и конец разбора, ≤10 с.
// Иначе служебный код падал на document.body = null с непонятной для агента ошибкой
const ACT_READY_JS = `(async () => { const st = (window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout
  for (let i = 0; i < 100 && !(document.body && document.readyState !== 'loading'); i++) await new Promise((r) => st.call(window, r, 100))
  return !!document.body })()`
// act: сколько элементов находит каждый селектор шагов — больше одного: в ответ подсказка, какой взят
const ACT_COUNT_JS = (sels) => `(() => { const o = {}; for (const s of ${JSON.stringify(sels)}) { try { const all = [...document.querySelectorAll(s)]
  o[s] = [all.length, all.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }).length] } catch (_e) { o[s] = [0, 0] } } return o })()`
// служебные сбои во время перехода — понятным текстом: это не ошибка страницы
const PAGE_CHANGING = /Illegal invocation|Cannot read properties of null|Execution context was destroyed|Inspected target navigated|Cannot find context|frame was detached|No frame with/i
// act: появившееся — конспектом outline (до трёх кусков, с @N), чтобы следующий клик шёл по метке
const ACT_MAP_JS = '(() => { ' + OUTLINE_JS + `
  const els = [...document.querySelectorAll('[data-mg-appear]')].slice(0, 3)
  return els.length ? els.map((e) => irOutline({ select: '[data-mg-appear="' + e.getAttribute('data-mg-appear') + '"]', max: 40 }).split('\\n').slice(1).join('\\n')).join('\\n') : null })()`
// ответы агенту — без отступов, пустых полей и нулей: в форматированном JSON половина токенов — пробелы
// и ключи с пустыми значениями
// пустое и нули выкидываем только из полей самого ответа; данные внутри tabs, rows, result, log, evals — как есть
// (строка each с {hidStand: 0} теряла поле, пустой список вкладок пропадал совсем)
const RAW = new Set(['tabs', 'rows', 'result', 'log', 'evals', 'value'])
const compact = (v) => {
  const raw = new WeakSet()
  return JSON.stringify(v, function (k, x) {
    if (raw.has(this) || (this === v || this[''] === v) && RAW.has(k)) { if (x && typeof x === 'object') raw.add(x); return x }
    return x === '' || x === null || x === 0 || (Array.isArray(x) && !x.length) ? undefined : x
  })
}
// разведка — строками: «селектор | текст | попап | раскрыт», вдвое короче JSON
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
// одни и те же 404 у каждого снимка — одним списком сверху, у снимка только свои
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

// ── размер окна: шаг {width, height, dpr} — его понимают и мост (эмуляция через отладчик, окно человека
// не меняется), и свой Chrome. Один размер или список: «сними на 1000 / 1100 / 1280»
// размер окна держится за вкладкой: дали viewport один раз — следующие команды на этой вкладке берут его же.
// Раньше каждая команда без viewport возвращала 1440×900, агент замечал это и передавал размер в каждом вызове
const tabViewport = new Map()
function viewports(a, viaBridge) {
  let v = a.viewport !== undefined ? a.viewport : (a.width ? { width: a.width, height: a.height } : null)
  if (a.tab && v !== null && !Array.isArray(v)) tabViewport.set(String(a.tab), v)
  else if (a.tab && v === null && tabViewport.has(String(a.tab))) v = tabViewport.get(String(a.tab))
  if (v === null) return [viaBridge ? null : { width: 1440, height: 900 }]   // свой Chrome без окна — 756×413
  v = [].concat(v).map((x) => (typeof x === 'number' ? { width: x } : x))
  return v.map((x) => ({ width: x.width, height: x.height || 900, dpr: x.dpr }))
}
const sizeStep = (v) => (v ? [Object.assign({ width: v.width, height: v.height }, v.dpr ? { dpr: v.dpr } : {})] : [])
// несколько размеров — к имени файла -w<ширина>
const withW = (out, v, many) => (many && v ? out.replace(/(\.(html?|png))?$/i, (m) => '-w' + v.width + m) : out)

// ── шаги: клик по тексту — со своим выбором цели, «@N» из outline — селектор
// Клик {"click":{"text":"Аналитика"}} у моста и у своего Chrome берёт первое совпадение на странице — и
// попадал в пункт бокового меню вместо вкладки профиля. Здесь он превращается в два шага: eval ищет цель
// (within — где искать; среди совпадений сначала role, потом вкладки, кнопки, и в последнюю очередь —
// то, что в nav / aside; поровну — ошибка со списком) и метит её data-mg-pick, затем обычный клик по метке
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
    // within — все совпадения, не первое: «nav» на странице обычно несколько, и первый — шапка (бенчмарк t1: «Replay» в nav не находился)
    const scopes = o.within ? [...document.querySelectorAll(o.within)] : [document.body]
    let cands = []
    const hits = new Set()
    for (const scope of scopes) {
      const tw = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        // кусок текста цели целиком входит в искомое (или, с contains, наоборот) — остальные узлы не трогаем
        const t = norm(n.textContent)
        if (!t || !(want.includes(t) || (o.contains && t.includes(want)))) continue
        let e = n.parentElement
        // поднимаемся, пока текст элемента ещё не равен искомому (текст бывает разбит на несколько span)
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
    await new Promise((r) => ((window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout).call(window, r, 200))   // в заморозке таймеры страницы стоят
  }
})(${JSON.stringify(o)})`
// {"idle": 500} — сеть затихла: 500 мс без новых загрузок (картинки, fetch, XHR), но не дольше 15 с
const IDLE_JS = (q, lim) => `(async (q, lim) => {
  const t0 = Date.now()
  const wait = (ms) => new Promise((r) => ((window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout).call(window, r, ms))   // в заморозке таймеры страницы стоят
  while (document.readyState !== 'complete' && Date.now() - t0 < lim) await wait(100)
  let last = Date.now()
  const ob = new PerformanceObserver(() => { last = Date.now() }); ob.observe({ type: 'resource' })
  try { while (Date.now() - last < q && Date.now() - t0 < lim) await wait(100) } finally { ob.disconnect() }
})(${+q || 500}, ${+lim || 15000})`
const REF = (v) => (typeof v === 'string' && /^@\d+$/.test(v) ? '[data-mg="' + v.slice(1) + '"]' : v)
// прокрутка до конца перед снимком (page, extract): появления при прокрутке и ленивые картинки ниже первого экрана.
// Не нужна, если шаги уже докручивают сами ({"scroll":"end"} / {"reveal":true}) или reveal: false
const wantsReveal = (a) => a.reveal !== false && !(a.steps || []).some((s) => s && (s.scroll === 'end' || s.reveal))
function prepSteps(steps) {
  const out = []
  for (const s0 of steps || []) {
    const s = Object.assign({}, s0)
    if (s.idle !== undefined) { out.push({ eval: IDLE_JS(s.idle === true ? 500 : s.idle, s.timeout) }); continue }
    for (const k of ['click', 'hover', 'scroll', 'type', 'wait', 'hide']) if (s[k] !== undefined) s[k] = REF(s[k])
    if (s.expect && s.expect.selector) s.expect = Object.assign({}, s.expect, { selector: REF(s.expect.selector) })
    if (s.click && typeof s.click === 'object' && s.click.ref) s.click = REF('@' + s.click.ref)
    if (s.click && typeof s.click === 'object' && s.click.text && !s.click.selector) {
      const c = s.click
      out.push({ eval: PICK_JS({ text: c.text, within: REF(c.within), role: c.role, nth: c.nth, contains: c.contains, timeout: c.timeout || s.timeout }) })
      s.click = '[data-mg-pick]'
    }
    out.push(s)
  }
  return out
}

// ── PNG: что спрятать и что вырезать считает страница (CSS-пиксели документа), снимает исполнитель.
// select — один блок; from + to — «от вкладок до 5-й строки» (рамка вокруг обоих); full — страница целиком;
// ничего — видимое окно. padding — поля вокруг. hideFixed — спрятать закреплённое (шапку, кнопку чата),
// кроме того, в чём лежит вырез; hide — свои селекторы. rects — рамки названных блоков в ответ
const SHOT_PREP = (o) => `(async (o) => {
  const r1 = (v) => Math.round(v * 10) / 10
  // из нескольких совпадений — видимый (больше всего площади в окне), никто не виден — первый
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
  // в заморозке таймеры страницы стоят — ждём настоящим, который заморозка сохранила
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
  const k = o.scale || devicePixelRatio, lim = Math.floor(16000 / k)   // предел Chrome — 16 384 px по стороне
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

// ── адрес: по умолчанию — новая вкладка (вкладку человека не трогаем), её id — в ответе; tab — эта
// вкладка; sameTab — активная. Кто открыл, тот и закрывает: close (или run сам в конце)
const backOf = new Map()   // tabId → куда вернуть человека после close
async function aim(C, a) {
  if (!a.url) return a
  if (a.tab !== undefined || a.sameTab) { await C.call('/goto', { url: a.url, tab: a.tab }); return Object.assign({}, a, { url: undefined }) }
  let r
  try { r = await C.call('/open', { url: a.url, foreground: a.foreground, newWindow: a.newWindow }) } catch (e) {
    if (!/нет такой команды|no such command|unknown command/i.test(e.message)) throw e
    await C.call('/goto', { url: a.url })   // ir-capture до 1.26: новой вкладки не умеет
    return Object.assign({}, a, { url: undefined, note: 'outdated ir-capture: the address was opened in the active tab — restart it (restart)' })
  }
  backOf.set(String(r.tabId), r.back)
  if (a.viewport && !Array.isArray(a.viewport)) tabViewport.set(String(r.tabId), a.viewport)
  return Object.assign({}, a, { url: undefined, tab: r.tabId, opened: r.tabId })
}

// ── точки интереса — сами, без просьбы агента: open — короткая сводка, outline — карта, page — карта и обход
// наведением (что появляется) в файл рядом со стендом, extract — точки внутри блока. Последняя карта страницы —
// в памяти по адресу и в <OUT>/hotspots/<сайт>/<путь>.txt
const hotCache = new Map()   // адрес → { text, total, probe, probed }
const hotFile = (url) => {
  let u; try { u = new URL(url) } catch (_e) { return path.join(OUT, 'hotspots', 'page.txt') }
  const p = (u.pathname.replace(/\/+$/, '') || '/index').replace(/^\//, '').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 120) || 'index'
  return path.join(OUT, 'hotspots', u.host.replace(/[^\w.-]+/g, '_'), p + '.txt')
}
async function hotspotsFor(C, tab, o = {}) {
  const r = await C.call('/eval', { tab, js: onPage(pageHotspots, { within: REF(o.within), max: o.max, styling: o.styling }) })
  if (!r || r.error) return { text: '', total: 0, probe: [], error: r && r.error }
  if (o.within) return r
  const url = await C.call('/eval', { tab, js: 'location.href' })
  const prev = hotCache.get(url)
  // числа меряются «сейчас»: open — сразу после загрузки, outline и page — позже, когда страница догрузилась или сменила
  // состояние. Без пояснения 4 → 21 → 22 выглядело как ошибка (отзыв 06.12)
  if (prev && prev.total !== r.total && r.text) r.text = r.text.replace(/^[^\n]*/, (h) => h + ' · last time ' + prev.total + ': the page loaded more or changed state, counting what is visible now')
  const rec = Object.assign({ url, probed: prev && prev.probed }, r)
  hotCache.set(url, rec)
  try { const f = hotFile(url); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, url + '\n' + new Date().toISOString() + '\n\n' + r.text + (rec.probed ? '\n\n' + rec.probed.join('\n') : '') + '\n'); rec.file = f } catch (_e) { /* не мешаем */ }
  return rec
}
// обход наведением: для каждой точки «наведение показывает» — настоящая мышь, что появилось. Только наведение,
// ничего не нажимает; click — ещё и раскрывашки (aria-haspopup, aria-expanded), со страховкой
const RISKY = /выйти|выход|log ?out|sign ?out|удал|delete|remove|купить|оплат|buy|pay|order|заказ|отправ|submit|send|подтверд|confirm|сохран|save|подписат|subscribe/i
async function probeTargets(C, tab, rec, o = {}) {
  const limit = o.limit || 12, lines = [], states = []
  const targets = (rec.probe || []).filter((t) => t.kind === 'hover' || (o.click && t.kind === 'open')).slice(0, limit)
  for (const t of targets) {
    if (t.kind === 'open' && RISKY.test(t.name)) { lines.push('skipped (risky click): ' + t.name + ' ' + t.ref); continue }
    try {
      await C.call('/eval', { tab, js: onPage(pageProbeMark) })
      const act = t.kind === 'open' ? { click: REF(t.ref) } : { hover: REF(t.ref) }
      await C.call('/steps', { tab, steps: [act, { wait: 450 }] })
      const d = await C.call('/eval', { tab, js: onPage(pageProbeDiff) })
      const verb = t.kind === 'open' ? 'click on ' : 'hover on '
      if (d.appeared && d.appeared.length) {
        let shot = null
        if (o.shots) shot = (await doShot(C, { name: 'probe-' + t.ref.slice(1), tab, select: d.appeared[0].sel, padding: 12, steps: [act, { wait: 300 }], out: o.out })).path
        lines.push(verb + t.name + ' ' + t.ref + ' → appeared: ' + d.appeared.map((x) => x.el + ' ' + x.size + (x.text ? ' «' + x.text + '»' : '')).join('; ') + (d.more ? ' … ' + d.more + ' more' : '') + (shot ? ' · ' + shot : ''))
        states.push({ ref: t.ref, kind: t.kind, appeared: d.appeared, shot })
      }
      if (d.urlChanged) { lines.push('  ⚠ ' + verb + t.ref + ' changed the address to ' + d.urlChanged + ' — went back'); await C.call('/eval', { tab, js: 'history.back(), true' }); await sleep(1200) }
      else if (t.kind === 'open') await C.call('/steps', { tab, steps: [{ click: REF(t.ref) }, { wait: 300 }] }).catch(() => {})   // закрыть тем же кликом
    } catch (e) { lines.push('failed: ' + t.name + ' ' + t.ref + ' — ' + String(e.message).slice(0, 120)) }
  }
  await C.call('/eval', { tab, js: onPage(pageProbeDone) }).catch(() => {})
  rec.probed = lines.length ? ['what appears (walk over ' + targets.length + ' points):', ...lines.map((l) => '  ' + l)] : ['walk over ' + targets.length + ' points: nothing new appeared on hover']
  try { if (rec.file) fs.appendFileSync(rec.file, '\n' + rec.probed.join('\n') + '\n') } catch (_e) { /* не мешаем */ }
  return { lines: rec.probed, states }
}
const hotHead = (rec, n) => (rec && rec.text ? rec.text.split('\n').slice(0, n || 8).join('\n') + (rec.text.split('\n').length > (n || 8) ? '\n  … full list — outline or hotspots' : '') : '')

// ── сборщик потерь: стенд против живой страницы. Перед снимком — метки data-mg-l на заметных элементах и их
// вид; после — стенд открывается через свой локальный сервер (не file://: оттуда не грузятся шрифты) в той же
// вкладке-окне браузера, те же элементы сверяются по меткам. Итог — <стенд>.losses.json рядом и строка в
// ~/.mokt/losses.jsonl: какие потери повторяются от сайта к сайту — что чинить в Mokt
const standServers = new Map()   // папка → порт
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
    try { fs.mkdirSync(path.join(os.homedir(), '.mokt'), { recursive: true }); fs.appendFileSync(path.join(os.homedir(), '.mokt', 'losses.jsonl'), JSON.stringify({ taken: rec.taken, url: rec.url, stand: standPath, checked: rec.checked, found: rec.found, byCause: rec.byCause }) + '\n') } catch (_e) { /* журнал не обязателен */ }
    // метки в стенде больше не нужны
    try { const html = fs.readFileSync(standPath, 'utf8'); fs.writeFileSync(standPath, html.replace(/\sdata-mg-l="\d+"/g, '')) } catch (_e) { /* не мешаем */ }
    return { checked: r.checked, found: r.issues.length, byCause: r.byCause, warning: r.warning, file: f, examples: r.issues.slice(0, 5).map((i) => i.el + (i.text ? ' «' + i.text + '»' : '') + ': ' + i.prop + ' ' + i.live + ' → ' + i.stand) }
  } finally { if (t.opened) await C.call('/close', { tab: t.opened, back: backOf.get(String(t.opened)) }).catch(() => {}) }
}

// ── инструменты: сами действия (для вызова и для run) и описания
async function doOutline(C, a) {
  // свой Chrome без окна — 756×413, а размер ставится только на время команды: передаём его в каждую
  const viaBridge = await C.isBridge(), v = viewports(a, viaBridge)[0]
  const size = viaBridge || !v ? {} : { width: v.width, height: v.height }
  a = await aim(C, a)
  if (a.steps && a.steps.length) await C.call('/steps', Object.assign({ tab: a.tab, steps: prepSteps(a.steps) }, size))
  const js = '(() => { ' + OUTLINE_JS + '\nreturn irOutline(' + JSON.stringify({ select: REF(a.select), max: a.max, selectors: a.selectors, exclude: a.exclude }) + ') })()'
  const text = String(await C.call('/eval', Object.assign({ js, tab: a.tab }, size)))
  // точки интереса — сами (кроме outline по блоку: там их даёт extract)
  let hot = ''
  if (a.hotspots !== false && !a.select) { try { const rec = await hotspotsFor(C, a.tab); hot = rec.text ? '\n\n' + rec.text + (rec.probed ? '\n' + rec.probed.join('\n') : '') : '' } catch (_e) { /* карта не помешает конспекту */ } }
  return (a.opened ? 'tab ' + a.opened + ' (opened for you; close it with close)\n' : '') + (a.note ? '⚠ ' + a.note + '\n' : '') + text + hot
}
async function doPage(C, a) {
  const viaBridge = await C.isBridge()
  // с адресом — своя вкладка (её потом обойти наведением); network — по-старому: запись сети с первой загрузки
  let opened = null
  if (a.url && !a.network && a.hotspots !== false) { a = await aim(C, a); opened = a.opened }
  const vs = viewports(a, viaBridge), many = vs.length > 1
  const base = outFile(a.out, '_src-' + safe(a.name), '.html')
  const results = []
  // сборщик потерь: метки до снимка — только для одного снимка без серии (у серии состояния меняются)
  // почему сверки нет — всегда в ответе: молчание читалось как «потерь нет» (отзыв 06.12: серия shots, файла нет)
  // прокрутка до конца — до меток сверки: иначе и живая страница в момент меток «не проявлена», и потерю не видно
  let revealed = null
  if (wantsReveal(a) && a.tab && !a.shots) {
    try { revealed = await C.call('/steps', { tab: a.tab, settle: false, steps: sizeStep(vs[0]).concat([{ reveal: true }]) }); a = Object.assign({}, a, { reveal: false }) }
    catch (_e) { /* докрутит сама /page */ }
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
  for (const v of vs) {
    const b = Object.assign({}, a, { out: withW(base, v, many), viewport: undefined, width: undefined, height: undefined, guest: undefined })
    b.steps = prepSteps(b.steps)
    if (b.shots) b.shots = b.shots.map((sh) => Object.assign({}, sh, { steps: prepSteps(sh.steps) }))
    // размер — первым шагом: у моста он держится до конца команды (вся серия), у своего Chrome — на вызов
    if (!b.shots) b.steps = sizeStep(v).concat(b.steps)
    else if (viaBridge) b.shots = b.shots.map((sh, i) => (i ? sh : Object.assign({}, sh, { steps: sizeStep(v).concat(sh.steps) })))
    if (b.shots && !viaBridge) {
      // серию одной загрузки умеет только мост; своему Chrome — по вызову на снимок в той же вкладке, шаги подряд
      const dir = /\.html?$/i.test(b.out) ? path.dirname(b.out) : b.out
      const page = /\.html?$/i.test(b.out) ? path.basename(b.out).replace(/\.html?$/i, '').replace(/^_src-/, '') : safe(a.name)
      if (b.url) await C.call('/goto', Object.assign({ url: b.url, tab: b.tab }, v ? { width: v.width, height: v.height } : {}))
      const shots = []
      for (const sh of b.shots) {
        const t0 = Date.now()
        try {
          const r = await C.call('/page', { name: page + '-' + sh.name, tab: b.url ? undefined : b.tab, reveal: shots.length ? false : b.reveal, steps: sizeStep(v).concat(!shots.length ? b.steps : [], sh.steps), assets: b.assets, out: path.join(dir, '_src-' + page + '-' + safe(sh.name) + '.html') })
          shots.push(Object.assign({ name: sh.name, ok: !r.blocked }, r))
        } catch (e) { shots.push({ name: sh.name, ok: false, error: e.message, ms: Date.now() - t0 }) }
      }
      results.push({ viewport: v, shots })
    } else results.push(Object.assign({ viewport: v || undefined }, await C.call('/page', b)))
  }
  // 404 одним списком: общие для всех снимков и всех ширин
  const all = results.flatMap((r) => r.shots || [r])
  const failed = liftFailed(all)
  const out = many ? { results } : results[0]
  if (failed) out.failedAll = failed
  // точки интереса и обход наведением — после снимка (мышь не должна стоять над элементом в стенде);
  // в файл рядом со стендом: _src-<имя>.hotspots.txt
  if (a.hotspots !== false && (!a.url || opened)) {
    try {
      const rec = await hotspotsFor(C, a.tab)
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
// out: файл или папка — папка (есть на диске, кончается на / или без расширения) → <папка>/<имя><ext>.
// Раньше папка становилась именем файла без расширения, а существующая — давала EISDIR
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
async function doEval(C, a) { return C.call('/eval', { js: a.js, tab: a.tab }) }

// значение со страницы при нужном размере окна. Размер держится только внутри одной команды, поэтому
// с размером — через /shot: prep возвращает значение и вырез 1×1, картинку выбрасываем. Мост без
// viewport — окно человека как есть; свой Chrome без viewport — 1440×900 (без окна было бы 756×413)
async function evalSized(C, a, js) {
  const viaBridge = await C.isBridge()
  if (viaBridge && !a.viewport) {
    if (a.steps && a.steps.length) await C.call('/steps', { tab: a.tab, steps: prepSteps(a.steps) })
    return C.call('/eval', { tab: a.tab, js })
  }
  const v = viewports(a, viaBridge)[0]
  if (!viaBridge) {
    // свой Chrome: размер и значение одной /steps, без кадра (раньше — PNG 1×1 через /shot, бенчмарк B4)
    const r = await C.call('/steps', { tab: a.tab, settle: false, steps: sizeStep(v).concat(prepSteps(a.steps), [{ eval: '(async () => ({ __val: await ' + js + ' }))()' }]) })
    const hit = (r.evals || []).filter((x) => x && '__val' in x).pop()
    if (hit) return hit.__val
  }
  const prep = '(async () => ({ clip: { x: 0, y: 0, width: 1, height: 1 }, value: await ' + js + ' }))()'
  return (await C.call('/shot', { tab: a.tab, steps: sizeStep(v).concat(prepSteps(a.steps)), prep })).info.value
}
// spec: замер по селекторам
async function doSpec(C, a) {
  a = await aim(C, a)
  const arg = { selectors: Array.isArray(a.selectors) ? a.selectors.map(REF) : Object.fromEntries(Object.entries(a.selectors || {}).map(([k, v]) => [k, REF(v)])), props: a.props }
  return { tabId: a.opened, spec: await evalSized(C, a, onPage(pageSpec, arg)) }
}
// порядок свойств — свой: при передаче значения через отладчик порядок ключей не сохраняется
const SPEC_ORDER = ['n', 'box', 'font', 'ls', 'case', 'color', 'bg', 'pad', 'margin', 'border', 'radius', 'layout', 'opacity', 'shadow', 'backdrop', 'text', 'error']
const specKeys = (r) => [...SPEC_ORDER.filter((k) => k in r), ...Object.keys(r).filter((k) => !SPEC_ORDER.includes(k))]
const specText = (spec) => Object.entries(spec || {}).map(([k, r]) => k + ' | ' + (r ? specKeys(r).map((p) => p + ' ' + r[p]).join(' · ') : 'not on the page')).join('\n')
// разница двух замеров: числа в px — с допуском tol; у рамки по умолчанию только размер (на сайте и в
// стенде блок стоит в разных местах), positions — и координаты
function specDiff(x, y, tol, positions) {
  if (!positions) { const strip = (sp) => Object.fromEntries(Object.entries(sp || {}).map(([k, r]) => [k, r && r.box ? Object.assign({}, r, { box: r.box.replace(/^\S+\s/, '') }) : r])); x = strip(x); y = strip(y) }
  const lines = [], near = (p, q) => {
    const a = String(p).match(/-?\d+(\.\d+)?/g), b = String(q).match(/-?\d+(\.\d+)?/g)
    if (!a || !b || a.length !== b.length || String(p).replace(/-?\d+(\.\d+)?/g, '#') !== String(q).replace(/-?\d+(\.\d+)?/g, '#')) return false
    return a.every((v, i) => Math.abs(+v - +b[i]) <= tol)
  }
  for (const k of new Set([...Object.keys(x || {}), ...Object.keys(y || {})])) {
    const p = (x || {})[k], q = (y || {})[k]
    if (!p || !q) { if (p !== q) lines.push(k + ': ' + (p ? 'present' : 'missing') + ' → ' + (q ? 'present' : 'missing')); continue }
    // n — сколько элементов совпало: на сайте и в стенде естественно разное, это не отличие блока
    for (const f of new Set([...specKeys(p), ...specKeys(q)].filter((k) => k !== 'n'))) if (p[f] !== q[f] && !(f === 'box' ? near(p[f], q[f]) : false) && !(p[f] !== undefined && q[f] !== undefined && f !== 'text' && near(p[f], q[f]))) lines.push(k + '.' + f + ': ' + (p[f] === undefined ? '—' : p[f]) + ' → ' + (q[f] === undefined ? '—' : q[f]))
  }
  return lines
}
async function doCompare(C, a) {
  const tol = a.tolerance === undefined ? 0.5 : +a.tolerance
  // селекторы у сайта и стенда бывают разные (.info и .hlf-titlerow): {имя: [селектор a, селектор b]}
  const pickSel = (i) => (Array.isArray(a.selectors) ? a.selectors : Object.fromEntries(Object.entries(a.selectors || {}).map(([k, v]) => [k, Array.isArray(v) ? v[i] : v])))
  const side = async (s, label) => {
    if (!s || (!s.tab && !s.url)) throw new Error('compare: ' + label + ' needs tab or url')
    const r = await doSpec(C, Object.assign({ selectors: pickSel(label === 'a' ? 0 : 1), props: a.props, viewport: a.viewport, steps: s.steps }, s))
    let shot = null
    if (a.shot) shot = await doShot(C, Object.assign({ name: (a.name || 'compare') + '-' + label, viewport: a.viewport, out: a.out }, a.shot, { tab: r.tabId || s.tab }))
    return Object.assign(r, { shot: shot && shot.path })
  }
  const A = await side(a.a, 'a'), B = await side(a.b, 'b')
  const diff = specDiff(A.spec, B.spec, tol, a.positions)
  return { same: !diff.length, diff, a: { tabId: A.tabId, shot: A.shot }, b: { tabId: B.tabId, shot: B.shot }, aSpec: a.full ? A.spec : undefined, bSpec: a.full ? B.spec : undefined }
}
async function doExtract(C, a) {
  a = await aim(C, a)
  // блок ниже первого экрана мог ещё не «проявиться» (появление при прокрутке) — сначала докрутить страницу
  const first = wantsReveal(a) ? Object.assign({}, a, { steps: [{ reveal: true }].concat(a.steps || []) }) : a
  let r = await evalSized(C, first, onPage(pageExtract, { select: REF(a.select) }))
  // чужие листы (CDN без CORS) страница не отдаёт — скачиваем сами, как page, и разбираем второй раз
  const far = (r.stats.skippedSheets || []).filter((u) => /^https?:/.test(u))
  if (far.length) {
    const extra = []
    for (const href of far.slice(0, 40)) {
      try { const res = await fetch(href, { signal: AbortSignal.timeout(15000) }); if (res.ok) extra.push({ href, text: await res.text() }) } catch (_e) { /* останется в skippedSheets */ }
      if (extra.reduce((n, x) => n + x.text.length, 0) > 8e6) break   // 8 МБ CSS — хватит, дальше не тащим в страницу
    }
    if (extra.length) r = await evalSized(C, a, onPage(pageExtract, { select: REF(a.select), extra }))
  }
  const file = outFile(a.out, 'extract-' + safe(a.name || 'block'), '.html')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, '<!doctype html>\n<html' + (r.htmlAttrs ? ' ' + r.htmlAttrs : '') + '><meta charset=utf-8><title>' + safe(a.name || 'block') + '</title>\n<!-- Mokt extract · ' + r.url + ' · ' + a.select + ' · ' + new Date().toISOString() + ' -->\n<style>\n' + r.css + '\n</style>\n<body' + (r.bodyAttrs ? ' ' + r.bodyAttrs : '') + '>\n<div class="mg-extract">' + r.html + '</div>\n')
  const css = path.join(path.dirname(file), path.basename(file, '.html') + '.css')
  fs.writeFileSync(css, r.css + '\n')
  // точки интереса внутри блока — что в нём живое (наведение, раскрытие, подсказки)
  let hot = null
  try { const h = await hotspotsFor(C, a.tab, { within: a.select }); if (h && h.total) { hot = h.text; fs.appendFileSync(file, '<!-- block hotspots:\n' + h.text.replace(/--/g, '—') + '\n-->\n') } } catch (_e) { /* не мешаем */ }
  return Object.assign({ tabId: a.opened, path: file, css, size: r.size, bytes: { html: r.html.length, css: r.css.length } }, r.stats, hot ? { hotspots: hot } : {}, a.inline ? { html: r.html, cssText: r.css } : {})
}
// try: наш CSS (и JS) поверх живой страницы → PNG до и после → страница как была.
// Только CSS — одной командой /try: CSS-анимации на паузе, наш лист включается между кадрами, пара
// переснимается, если между кадрами DOM менялся (лента листает сама; её setInterval заморозка не берёт).
// С JS — по-старому: вставка, снимок, перезагрузка (JS не откатить)
async function doTry(C, a) {
  a = await aim(C, a)
  let css = a.css || ''
  if (a.cssFile) css += '\n' + fs.readFileSync(tilde(a.cssFile), 'utf8')
  if (!css && !a.js) throw new Error('try: needs css, cssFile or js')
  const name = safe(a.name || 'try'), sh = Object.assign({}, a.shot || {})
  const v = viewports(Object.assign({}, a, { viewport: a.viewport }), await C.isBridge())[0]
  const prep = SHOT_PREP({ select: REF(sh.select), from: REF(sh.from), to: REF(sh.to), full: sh.full, padding: sh.padding, hideFixed: sh.hideFixed,
    hide: [].concat(sh.hide || []).map(REF), rects: {}, scale: sh.scale })
  const file = (k) => outFile(a.out, name + '-' + k, '.png')
  if (!a.js) {
    // window.__mgTry: счётчик изменений DOM (кроме нашего листа), on/off нашего листа, done — всё вернуть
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
// restart: ir-capture на порту — заново с теми же параметрами (pid, argv, cwd из /info; у старого — lsof и ps),
// у моста потом расширение — chrome.runtime.reload() (/reload), если на диске версия новее
// ключ моста — в буфер обмена системными средствами; значение через Node проходит, но в ответ не попадает
function keyToClipboard() {
  const file = path.join(os.homedir(), '.mokt', 'bridge-key')
  let key; try { key = fs.readFileSync(file, 'utf8').trim() } catch (_e) { return false }
  const tries = process.platform === 'darwin' ? [['pbcopy', []]] : process.platform === 'win32' ? [['clip', []]]
    : [['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]]
  for (const [cmd, args] of tries) { try { execFileSync(cmd, args, { input: key, stdio: ['pipe', 'ignore', 'ignore'] }); return true } catch (_e) { /* следующий */ } }
  return false
}
async function doRestart(C, mode) {
  const now = diskVersion(), log2 = []
  // mode — переключить, где работает агент: "bridge" — обычный Chrome человека через расширение, "own" — свой Chrome
  // Mokt. Человеку не нужно знать про MOKT_MODE и ir-capture: он просит агента, агент зовёт restart с mode
  if (mode) {
    const want = mode === 'bridge' ? 'bridge' : 'auto'
    let i = null; if (await C.alive()) { try { i = await C.call('/info') } catch (_e) { /* старый */ } }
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
    } else log2.push(want === 'bridge' ? 'the bridge is already running' : 'Mokt\'s own Chrome is already running')
    // расширение ещё не подключено — ключ в буфер обмена человека: он вставит его в «Параметры». Кладёт сам код,
    // не агент: значение ключа не попадает ни в ответ, ни в контекст модели
    if (want === 'bridge') {
      let i2 = null; try { C.infoAt = 0; i2 = await C.info() } catch (_e) { /* нет */ }
      if (!(i2 && typeof i2.extension === 'string')) log2.push(keyToClipboard()
        ? 'the bridge key is on the person\'s clipboard (value not shown). Tell the person: right-click the Mokt icon → Options → paste the key → Save. Do not read or paste the key yourself'
        : 'could not put the key on the clipboard — ask the person to open Mokt Options and copy the key from ~/.mokt/bridge-key. Do not read the key yourself')
    }
  } else if (C.child) { await C.stop(); await C.ensure(); log2.push('own ir-capture restarted') }
  else if (!(await C.alive())) { await C.ensure(); log2.push('nothing was on port ' + C.port + ' — ir-capture started') }
  else {
    let i = null; try { i = await C.call('/info') } catch (_e) { /* старый */ }
    let argv = i && i.argv, cwd = i && i.cwd, pid = i && i.pid
    if (!argv) {
      pid = execFileSync('lsof', ['-nP', '-iTCP:' + C.port, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).trim().split('\n')[0]
      const cmd = execFileSync('ps', ['-o', 'args=', '-p', pid], { encoding: 'utf8' }).trim().split(/\s+/)
      argv = cmd.slice(1)   // без node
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
  if (i && i.mode === 'bridge') {
    // расширение переподключается раз в 30 с
    for (let k = 0; k < 45 && !(i && typeof i.extension === 'string'); k++) { await sleep(1000); C.infoAt = 0; i = await C.info() }
    if (!(i && typeof i.extension === 'string')) log2.push('the extension did not connect to the bridge in 45 s — is the key in Mokt Options? Is Chrome open?')
    else if (i.extension !== now) {
      try { await C.call('/reload'); log2.push('extension ' + i.extension + ' is reloading from disk') } catch (e) { log2.push('extension ' + i.extension + ' did not reload by itself: chrome://extensions → Mokt → reload, once') }
      for (let k = 0; k < 50; k++) { await sleep(1000); C.infoAt = 0; i = await C.info(); if (i && i.extension === now) break }
      log2.push(i && i.extension === now ? 'extension ' + now + ' connected' : 'extension is still ' + (i && i.extension))
    } else log2.push('extension ' + i.extension + ' connected')
  }
  for (const n of [...told]) if (/перезапусти|restart|Обновить|reload/.test(n)) told.delete(n)
  return { ok: true, steps: log2, ircapture: i && i.version, extension: i && i.extension, disk: now }
}

// Пометки инструментов для клиента и каталога плагинов: что только читает, что меняет страницу или пишет файлы.
// readOnly — ни страницу, ни диск не трогает; destructive — может сделать на сайте необратимое (клик, произвольный
// код); openWorld — ходит на сайты из интернета
const ANN = (title, readOnlyHint, destructiveHint, openWorldHint = true) => ({ title, readOnlyHint, destructiveHint, openWorldHint })
const ANNOTATIONS = {
  tabs: ANN('List tabs', true, false, false),
  open: ANN('Open a page in a new tab', false, false),
  close: ANN('Close Mokt\'s tab', false, false, false),
  outline: ANN('Page structure', true, false),
  scan: ANN('Scan a site', false, false),
  page: ANN('Save the page as an HTML stand', false, false),
  shot: ANN('PNG of a page or block', false, false),
  eval: ANN('Run JavaScript on the page', false, true),
  duo: ANN('Modal and background as separate PNGs', false, false),
  hotspots: ANN('What reacts to hover and clicks', true, false),
  act: ANN('Click, hover, type on the page', false, true),
  probe: ANN('Try hovers and safe clicks', false, false),
  freeze: ANN('Freeze or unfreeze the page', false, false),
  spec: ANN('Measure elements', true, false),
  compare: ANN('Compare a stand with the site', true, false),
  extract: ANN('Copy a block with its CSS', false, false),
  try: ANN('Try CSS on the live page', false, false),
  restart: ANN('Restart Mokt\'s Chrome or the bridge', false, false, false),
  run: ANN('Run a capture script over many pages', false, true),
}

// ── run: скрипт агента по многим страницам за один вызов (как Code Mode у Cloudflare: промежуточные
// ответы не идут через контекст модели, в ответ — итог). В контексте vm только API браузера ниже —
// без require, process, файлов и сети. vm — не граница безопасности (из функций API можно добраться до
// Node), но и запускает его агент, у которого в Claude Code и так есть терминал: узкое API — от ошибок. Ошибка в each() — строка с причиной, прогон идёт дальше; общая
// ошибка или время вышло — всё, что снято до неё, в ответе
async function doRun(a) {
  const C = cap(a), t0 = Date.now(), lim = (+a.timeout || 600) * 1000
  const lines = [], files = [], rows = [], reports = []
  let tab = a.tab, vp = a.viewport, own = null   // own — вкладка, которую run открыл сам: в конце закрывает
  const touched = new Set()   // вкладки, где скрипт замораживал: при ошибке — разморозить
  const left = () => { if (Date.now() - t0 > lim) throw new Error('time is up (' + (lim / 1000) + ' s)') }
  const opt = (o) => Object.assign({ tab }, vp !== undefined ? { viewport: vp } : {}, o || {})
  const api = {
    // первый open без tab — своя новая вкладка (вкладку человека не трогаем), дальше — в ней
    open: async (url, o = {}) => {
      left()
      const t = await aim(C, { url, tab })
      if (t.opened) own = tab = t.opened
      return C.call('/steps', { tab, steps: prepSteps([].concat(o.steps || [], o.idle === false ? [] : [{ idle: o.idle || 500 }])) })
    },
    spec: async (selectors, o = {}) => { left(); return (await doSpec(C, Object.assign({ tab, selectors }, vp !== undefined ? { viewport: vp } : {}, o))).spec },
    extract: async (select, o = {}) => { left(); const r = await doExtract(C, Object.assign({ tab, select }, o)); files.push(r.path); return r },
    steps: async (list) => { left(); return C.call('/steps', { tab, steps: prepSteps(list) }) },
    click: async (target, o = {}) => { left(); const c = typeof target === 'string' && !/^[@.#\[]|^[a-z]+[.#\[:]/i.test(target) && !o.selector ? { text: target, within: o.within, role: o.role, nth: o.nth } : target
      return C.call('/steps', { tab, steps: prepSteps([Object.assign({ click: c }, o.cdp ? { input: 'cdp' } : {})].concat(o.expect ? [{ expect: typeof o.expect === 'string' ? { text: o.expect } : o.expect }] : [], o.idle ? [{ idle: o.idle }] : [])) }) },
    expect: async (spec) => { left(); return C.call('/steps', { tab, steps: [{ expect: typeof spec === 'string' ? { text: spec } : spec }] }) },
    wait: async (x) => { left(); return C.call('/steps', { tab, steps: [{ wait: typeof x === 'string' ? REF(x) : x }] }) },
    idle: async (ms) => { left(); return C.call('/steps', { tab, steps: prepSteps([{ idle: ms || 500 }]) }) },
    evaluate: async (fn, ...args) => { left(); return C.call('/eval', { tab, js: typeof fn === 'function' ? '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')' : String(fn) }) },
    outline: async (o = {}) => { left(); return doOutline(C, opt(o)) },
    page: async (name, o = {}) => { left(); const r = await doPage(C, opt(Object.assign({ name }, o))); for (const x of [].concat(r.results || r).flatMap((y) => y.shots || [y])) { reports.push(x); if (x.path) files.push(x.path) } return r },
    shot: async (name, o = {}) => { left(); const r = await doShot(C, opt(Object.assign({ name }, o))); for (const x of [].concat(r.results || r)) files.push(x.path); return r },
    duo: async (select, o = {}) => { left(); const r = await doDuo(C, opt(Object.assign({ select, name: o.name || 'duo' }, o))); for (const x of [].concat(r.results || r)) if (x.dir) files.push(path.join(x.dir, 'block.png'), path.join(x.dir, 'screen.png')); return r },
    rects: async (map) => { left(); return C.call('/eval', { tab, js: '(' + ((m) => Object.fromEntries(Object.entries(m).map(([k, s]) => { const e = document.querySelector(s); if (!e) return [k, null]; const b = e.getBoundingClientRect(); return [k, { x: Math.round(b.left + scrollX), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height), radius: getComputedStyle(e).borderRadius }] }))).toString() + ')(' + JSON.stringify(Object.fromEntries(Object.entries(map).map(([k, s]) => [k, REF(s)]))) + ')' }) },
    freeze: async (on = true) => { left(); touched.add(tab); return C.call('/freeze', { tab, on }) },   // только мост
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
        catch (e) { rows.push({ item: it, ok: false, error: String(e && e.message || e).slice(0, 300), ms: Date.now() - t1 }) }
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
  // скрипт упал — заморозку со вкладок, где он работал, снимаем: иначе страница человека остаётся
  // замёрзшей (клики не доходят). Удачный прогон оставляет как есть — заморозку мог хотеть сам скрипт
  if (error) for (const t of new Set([tab, ...touched].filter((x) => x !== undefined && !(own && x === own && !a.keepTab)))) await C.call('/freeze', { tab: t, on: false }).catch(() => {})
  if (own && !a.keepTab) await C.call('/close', { tab: own, back: backOf.get(String(own)) }).catch(() => {})
  const failed = liftFailed(reports)
  // лист с превью: все PNG прогона и строки each — одним файлом, открыть глазами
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

// Общие куски схем — в каждом инструменте, где есть steps / viewport / tab: агент грузит схемы через ToolSearch,
// и каждый символ здесь едет во всех ходах. Коротко, без повторов (бенчмарк t1: длинные схемы стоили
// тысячи токенов на ход)
const STEPS_FULL = {
  type: 'array',
  description: 'Actions in order, one per object: {"click":".sel" | "@12" | {"text":"Analytics","within":"main","role":"tab"}} ("input":"cdp" — real mouse; '
    + 'a text tie is an error listing candidates), {"hover":".sel"}, {"type":".sel","text":"…"} (real typing; a field replaces its text, an editor gets it at the caret; a warning if the field did not take it), {"key":"Enter" | "Control+a"} (real key), {"wait":".sel" | 500}, {"scroll":".sel" | "end"}, '
    + '{"expect":{"selector":"…","text":"…"}} (wrong state → error), {"idle":500} (network quiet), {"eval":"js"}, {"hide":".sel"}, '
    + '{"freeze":true} (bridge: freeze right after a hover or click). @N — from outline, valid until the page reloads. A selector matching several elements takes the first visible one (the answer says so).',
  items: { type: 'object' },
}
// полный формат шагов — у act (его грузят почти всегда); остальным — пример и ссылка
const STEPS = { type: 'array', description: 'Actions before, as in act.steps: [{"click":"@12"}, {"hover":".sel"}, {"key":"Escape"}]', items: { type: 'object' } }
const TAB = { description: 'Tab id from tabs / open; omitted — the active tab', anyOf: [{ type: 'string' }, { type: 'number' }] }
const URL_P = { type: 'string', description: 'Without tab — opens a new tab' }
const OUT_P = { type: 'string', description: 'File or folder; default ' + OUT.replace(os.homedir(), '~') }
const GUEST = { type: 'boolean', description: 'Signed-out visitor (Chrome without cookies)' }
const VIEWPORT = {
  description: '{"width":1100,"height":900,"dpr":2} or widths [1000, 1280]; kept for the tab. Emulated: the person\'s window is untouched',
  anyOf: [{ type: 'object', properties: { width: { type: 'number' }, height: { type: 'number' }, dpr: { type: 'number' } } }, { type: 'array', items: {} }, { type: 'number' }],
}
async function actRun(C, a, viaBridge, size) {
  // всё одной командой /steps: между командами свой Chrome возвращает окно 1440 — снимок «до» и «после» при разной ширине дал бы шум
  const tag = (k, js) => ({ eval: '(async () => ({ __act: ' + JSON.stringify(k) + ', v: await ' + js + ' }))()' })
  // ввод агента — без постоянной паузы 250 мс: вместо неё ждём сам эффект (ACT_WAIT_JS)
  const mine = prepSteps(a.steps).map((x) => (x.eval || x.pause !== undefined ? x : Object.assign({}, x, { pause: 0 })))
  const waitJs = ACT_WAIT_JS(mine.some((x) => x.click || x.key || x.type) ? 350 : 0)
  const notes = []
  // страница могла ещё грузиться после прошлого перехода — сначала дождаться body
  await C.call('/eval', { tab: a.tab, js: ACT_READY_JS }).catch(() => {})
  // селекторы шагов, которые находят больше одного элемента: берётся первый видимый — скажем об этом
  const sels = [...new Set(mine.flatMap((x) => ['click', 'hover', 'type', 'scroll'].map((k) => x[k])).filter((v) => typeof v === 'string' && v !== 'end' && !/^\[data-mg(-pick)?(="\d+")?\]$/.test(v)))]
  if (sels.length) {
    const cnt = await C.call('/eval', { tab: a.tab, js: ACT_COUNT_JS(sels) }).catch(() => ({}))
    for (const [s, [all, vis]] of Object.entries(cnt || {})) if (all > 1) notes.push('selector "' + s + '" matched ' + all + ' elements (' + vis + ' visible) — the first visible one was used; narrow the selector or use @N from outline')
  }
  let got
  if (viaBridge) {
    // мост: /steps не отдаёт значения шагов eval — служебное отдельными /eval (они быстрые, окно человека не меняется)
    const ev = (js) => C.call('/eval', { tab: a.tab, js })
    await ev(ACT_MARK_JS); const st0 = await ev(ACT_STATE_JS); await ev(ACT_WATCH_JS)
    try { const r = await C.call('/steps', { tab: a.tab, steps: mine }); notes.push(...((r && r.warnings) || [])); await ev(waitJs)
      got = { st0, diff: await ev(onPage(pageProbeDiff)), st1: await ev(ACT_STATE_JS), map: await ev(ACT_MAP_JS) } } finally { await ev(onPage(pageProbeDone)).catch(() => {}) }
  } else {
    const r = await C.call('/steps', Object.assign({ tab: a.tab, settle: false, steps: [tag('mark', ACT_MARK_JS), tag('st0', ACT_STATE_JS), { eval: ACT_WATCH_JS }]
      .concat(mine, [tag('wait', waitJs), tag('diff', onPage(pageProbeDiff)), tag('st1', ACT_STATE_JS), tag('map', ACT_MAP_JS), tag('done', onPage(pageProbeDone))]) }, size))
    got = Object.fromEntries((r.evals || []).filter((x) => x && x.__act).map((x) => [x.__act, x.v]))
    notes.push(...(r.warnings || []))
    if (r.trace) log('act, ms per step (mark st0 watch ' + mine.map(() => 'input').join(' ') + ' wait diff st1 map done):', r.trace.join(' '))
  }
  const d = got.diff || {}, s0 = got.st0 || {}, s1 = got.st1 || {}, out = []
  if (a.opened) out.push('tab ' + a.opened)
  if (d.urlChanged) out.push('address: ' + d.urlChanged)
  const changed = Object.keys(s1).filter((k) => k in s0 && s0[k] !== s1[k]).map((k) => '  ' + s0[k] + '  →  ' + s1[k])
  if (changed.length) out.push('changed (' + changed.length + '):', ...changed.slice(0, 15), ...(changed.length > 15 ? ['  … ' + (changed.length - 15) + ' more'] : []))
  if (d.appeared && d.appeared.length) out.push('appeared (' + (d.appeared.length + (d.more || 0)) + '):', got.map || d.appeared.map((x) => '  ' + x.el + ' ' + x.size + ' «' + x.text + '»').join('\n'))
  if (d.gone) out.push('elements gone: ' + d.gone)
  if (out.length <= (a.opened ? 1 : 0)) out.push('no visible changes (what was under the cursor may have closed without hover)')
  if (notes.length) out.push(...[...new Set(notes)].map((n) => '⚠ ' + n))
  const res = { text: out.join('\n') }
  // look: картинка для глаз агента, а не для вёрстки — в CSS-пикселях (scale 1): на экране Retina было вдвое больше и дороже
  if (a.look) { const sh = await doShot(C, { tab: a.tab, name: 'act', viewport: a.viewport, scale: a.scale || 1 }); res.images = [{ type: 'image', data: fs.readFileSync(sh.path).toString('base64'), mimeType: 'image/png' }] }
  return res
}

const TOOLS = [
  {
    name: 'tabs',
    description: 'Open tabs of the browser Mokt drives, the mode (own Chrome — serve, the person\'s own Chrome through the extension — bridge) and versions.',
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
    description: 'Open a URL in a new background tab (the person keeps theirs) and wait for the load. Response: tabId (pass as tab later; close with close) and hotspots. '
      + 'tab — in that tab; sameTab — in the active one. Sign-in: the person signs in in Mokt\'s browser.',
    inputSchema: { type: 'object', properties: { url: { type: 'string' }, tab: TAB, sameTab: { type: 'boolean' }, foreground: { type: 'boolean', description: 'bridge: make it active' }, newWindow: { type: 'boolean', description: 'bridge: in its own background window' }, guest: GUEST }, required: ['url'] },
    run: async (a) => {
      const C = cap(a), t = await aim(C, a)
      let hot = ''
      try { const rec = await hotspotsFor(C, t.tab); hot = rec.total ? '\n' + hotHead(rec, 7) : '' } catch (_e) { /* сводка не обязательна */ }
      return { text: compact({ tabId: t.opened || t.tab, note: t.note }) + hot }
    },
  },
  {
    name: 'close',
    description: 'Close a tab (id from open) and return the person to the tab that was active before open.',
    inputSchema: { type: 'object', properties: { tab: TAB, guest: GUEST }, required: ['tab'] },
    run: async (a) => ({ text: compact(await cap(a).call('/close', { tab: a.tab, back: backOf.get(String(a.tab)) })) }),
  },
  {
    name: 'outline',
    description: 'Page outline instead of HTML (1–3k tokens): nesting, repeats (×N), what opens what (→), states ([active], [open]), fields, open layers. '
      + 'Buttons, links, fields, layers and aria-labelled marks get @N for steps ({"click":"@N"}; valid until reload). select — one block; exclude: "chrome" — no header, nav, sidebar, footer.',
    inputSchema: {
      type: 'object',
      properties: {
        url: URL_P, tab: TAB, steps: STEPS, guest: GUEST,
        select: { type: 'string', description: 'Only this block (a modal, a menu), not the whole page.' },
        exclude: { description: '"chrome" — without header, nav, aside, footer; or a list of selectors to skip', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        max: { type: 'number', description: 'Line limit, default 400.' },
        selectors: { type: 'boolean', description: 'Print CSS selectors for buttons without unique text — for steps after a reload (page with url), where @N do not survive.' },
        viewport: { type: 'object', description: 'Own Chrome: window size (1440×900 by default); bridge: the window as it is', properties: { width: { type: 'number' }, height: { type: 'number' } } },
      },
    },
    run: async (a) => ({ text: await doOutline(cap(a), a) }),
  },
  {
    name: 'scan',
    description: 'Page reconnaissance: what opens popups, menus and modals, what is already open, which buttons and selectors there are.',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, steps: STEPS, guest: GUEST } },
    run: async (a) => { const C = cap(a), t = await aim(C, a); return { text: (t.opened ? 'tab ' + t.opened + '\n' : '') + scanText(await C.call('/scan', { tab: t.tab, steps: prepSteps(a.steps) })) } },
  },
  {
    name: 'page',
    description: 'The whole page as one HTML file — the DOM as it is on screen now, all CSS, images and fonts inlined, open shadow DOM kept (declarative shadow DOM), scripts removed. '
      + 'A finished local copy for the user to view and review (what Save Page As gives, but complete); the base of a stand: the file opens without the site, you refine it and show it to developers. '
      + 'The user wants it at a given path — pass the absolute file path as out (e.g. /home/me/project/out/index.html; a relative path counts from the server folder, not yours): it is written under exactly that name, with its resources next to it and working links; '
      + 'do not move or rename the file or its resources afterwards (a bare folder as out gives _src-<name>.html). '
      + 'Without url — the tab as it is (the state you reached). '
      + '"shots": [{"name":"base","steps":[]},{"name":"menu-open","steps":[{"click":".burger"}]}] — a series of states from one load, a file for each; '
      + 'a state may change the URL without a reload (tabs, filters) — the series goes on; '
      + '"assets":"files" — resources as files next to it (a page with hundreds of images otherwise weighs 100 MB); "network": true — the site\'s requests into .network.json. '
      + 'Resources that failed in every shot are listed once in failedAll. After the capture, by itself: hotspots and a hover walk (hotspots), '
      + 'and a check of the stand against the live page (losses: what did not carry over and why — font, image, ::before, background…, file .losses.json next to it). Only for one capture without shots and with one width; otherwise losses.skipped says why.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' }, url: { type: 'string' }, tab: TAB, reveal: { type: 'boolean', description: 'Default true: scroll to the end and back first so appear-on-scroll content and lazy images are in the capture; false — capture as is' }, steps: STEPS, viewport: VIEWPORT, guest: GUEST, shots: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, steps: STEPS }, required: ['name'] } }, assets: { type: 'string', enum: ['inline', 'files'] }, network: { type: 'boolean' }, out: OUT_P },
      required: ['name'],
    },
    run: async (a) => ({ text: compact(await doPage(cap(a), a)) }),
  },
  {
    name: 'shot',
    description: 'PNG at a given width: full — whole page; select — a block; from + to — a box around both; none — the window. '
      + 'padding (px), hideFixed — hide fixed elements outside the crop, hide — selectors to hide. rects: {"name":"sel"} — block boxes in the response. '
      + 'Selectors: CSS or @N. The picture comes in the response.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' }, url: URL_P, tab: TAB, steps: STEPS, viewport: VIEWPORT, guest: GUEST,
        full: { type: 'boolean' }, select: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, padding: { type: 'number' },
        hideFixed: { type: 'boolean' }, hide: { type: 'array', items: { type: 'string' } }, rects: { type: 'object' },
        scale: { type: 'number', description: 'Image density, when viewport.dpr is not given' }, out: OUT_P,
        look: { type: 'boolean', description: 'The picture comes in the response (default). false — only the file, e.g. a batch of PNGs you do not need to see' },
      },
      required: ['name'],
    },
    run: async (a) => {
      // картинка сразу в ответе: без неё агент тратил отдельный ход на Read файла (бенчмарк t1 — 9 ходов из 36)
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
    description: 'Run JavaScript on the page and return the value (a promise is awaited). For reading texts, states, data; do not change the page unless asked. '
      + 'Runs in the page itself, like the DevTools console: window, document, fetch, localStorage and sessionStorage of that tab. undefined comes back as null. '
      + 'In own-Chrome mode (serve) the tab has none of the person\'s sign-ins or saved data — see tabs. A result over 60,000 characters is saved to a file as is (the path comes back).',
    inputSchema: { type: 'object', properties: { js: { type: 'string' }, tab: TAB, guest: GUEST }, required: ['js'] },
    run: async (a) => {
      const v = await doEval(cap(a), a), text = typeof v === 'string' ? v : JSON.stringify(v)
      if (text === undefined || text.length <= EVAL_INLINE) return { text: text === undefined ? 'null' : text }
      // большой ответ — файлом, без второй упаковки: клиент MCP сохранял его строкой внутри JSON, и агент распаковывал руками
      let json = typeof v !== 'string'; if (!json) try { JSON.parse(v); json = true } catch (_e) { /* текст */ }
      const file = path.join(OUT, 'eval-' + new Date().toISOString().replace(/[:.]/g, '-') + (json ? '.json' : '.txt'))
      fs.mkdirSync(OUT, { recursive: true })
      fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v, null, 1))
      return { text: 'result: ' + text.length.toLocaleString('en') + ' characters, saved as is to ' + file + (json ? ' (JSON — read it with JSON.parse once)' : '') + '\nstart: ' + text.slice(0, 1500) }
    },
  },
  {
    name: 'duo',
    description: 'Bridge mode only: a block apart from the background — screen.png (the screen), background.png (without the block, the dimming stays), background-clean.png, '
      + 'modal.png (the block on transparency, with its shadow), block.png (the block cut by its box and radius, page color under it — no see-through gaps between parts), '
      + 'layout.json: where the block is in screen CSS pixels (modal.box), radii, buttons inside. viewport — window size for the capture (dpr 1–4 — image density).',
    inputSchema: { type: 'object', properties: { select: { type: 'string', description: 'CSS selector of the block or @N from outline' }, name: { type: 'string' }, tab: TAB, steps: STEPS, viewport: VIEWPORT, scale: { type: 'string', description: '1x–4x; when viewport.dpr is not given' }, out: OUT_P }, required: ['select', 'name'] },
    run: async (a) => ({ text: compact(await doDuo(main, a)) }),
  },
  {
    name: 'hotspots',
    description: 'Page hotspots — what is "alive" but invisible without a mouse: :hover/:focus CSS rules (what they show on hover), pointer cursors on non-buttons, '
      + 'tooltips (title, data-tooltip), disclosure (aria-haspopup, aria-expanded). With @N numbers for steps. Usually not needed: open, outline, page and extract include it; '
      + 'within — only inside a block, styling — also rules that only change color.',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, within: { type: 'string' }, styling: { type: 'boolean' }, max: { type: 'number' }, guest: GUEST } },
    run: async (a) => { const C = cap(a), t = await aim(C, a), rec = await hotspotsFor(C, t.tab, a); return { text: (t.opened ? 'tab ' + t.opened + '\n' : '') + (rec.text || 'no hotspots') + (rec.probed && !a.within ? '\n' + rec.probed.join('\n') : '') + (rec.file ? '\nfile: ' + rec.file : '') } },
  },
  {
    name: 'act',
    description: 'Do steps (click, hover, type, key) and get back what changed, in one call: what appeared (outline with fresh @N), '
      + 'buttons whose state or label changed ("1x" → "2x"), how many elements went away, the new URL. Waits for the effect itself (≤1.5 s) — no {"wait": ms} needed. '
      + 'look: true — also a picture of the window. Nothing is undone.',
    inputSchema: { type: 'object', properties: { tab: TAB, url: URL_P, steps: STEPS_FULL, viewport: VIEWPORT, look: { type: 'boolean' }, guest: GUEST }, required: ['steps'] },
    run: async (a) => {
      const C = cap(a), viaBridge = await C.isBridge(), v = viewports(a, viaBridge)[0]
      const size = viaBridge || !v ? {} : { width: v.width, height: v.height }
      a = await aim(C, a)
      try { return await actRun(C, a, viaBridge, size) } catch (e) {
        if (PAGE_CHANGING.test(e.message)) throw new Error('the page was loading or changing while act ran (' + e.message.slice(0, 120) + '). This is not a page error: call act again; to wait for the page, start with {"idle":true}')
        throw e
      }
    },
  },
  {
    name: 'probe',
    description: 'Hover every "hover reveals" hotspot with the real mouse and report what appeared (tooltips, popups, hidden buttons). '
      + 'limit (12); click: true — also click disclosures (risky ones like sign out, delete, buy are skipped; reopened state is closed); shots: true — PNG of each.',
    inputSchema: { type: 'object', properties: { url: URL_P, tab: TAB, limit: { type: 'number' }, click: { type: 'boolean' }, shots: { type: 'boolean' }, guest: GUEST, out: OUT_P } },
    run: async (a) => {
      const C = cap(a), t = await aim(C, a), rec = await hotspotsFor(C, t.tab)
      const r = await probeTargets(C, t.tab, rec, a)
      return { text: (t.opened ? 'tab ' + t.opened + '\n' : '') + r.lines.join('\n') + (rec.file ? '\nfile: ' + rec.file : '') }
    },
  },
  {
    name: 'freeze',
    description: 'Bridge only: freeze the page — popups, tooltips and hover menus stay on screen, events do not reach the page, motion stops (timers, rAF, animations, video). '
      + 'on: false — release. A setInterval started before the freeze is not stopped.',
    inputSchema: { type: 'object', properties: { tab: TAB, on: { type: 'boolean' } } },
    run: async (a) => ({ text: compact(await main.call('/freeze', { tab: a.tab, on: a.on !== false })) }),
  },
  {
    name: 'spec',
    description: 'Measurements for "stand vs site": for each selector — box (x,y w×h), font (weight size/line-height family), color, background, '
      + 'padding, border, radius, layout (flex/grid, gap, alignment), shadow, opacity, text. Colors in hex. One line per selector. '
      + 'selectors — a list or {name: selector}; props — extra CSS properties; viewport — measure at this window size.',
    inputSchema: { type: 'object', properties: { selectors: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'object' }] }, props: { type: 'array', items: { type: 'string' } }, url: URL_P, tab: TAB, steps: STEPS, viewport: VIEWPORT, guest: GUEST }, required: ['selectors'] },
    run: async (a) => { const r = await doSpec(cap(a), a); return { text: (r.tabId ? 'tab ' + r.tabId + '\n' : '') + specText(r.spec) } },
  },
  {
    name: 'compare',
    description: 'Compare two tabs — site and stand (localhost): the same spec on both, only the differences in the response ("selector.property: site → stand"), '
      + 'px numbers within tolerance (0.5); for the box — size only (positions: true — coordinates too). a, b — {tab} or {url}. '
      + 'Different classes on site and stand — {name: ["site selector", "stand selector"]}. shot: {select | from/to | full} — also PNGs of both to look at.',
    inputSchema: { type: 'object', properties: { a: { type: 'object' }, b: { type: 'object' }, selectors: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'object' }] }, props: { type: 'array', items: { type: 'string' } }, viewport: VIEWPORT, tolerance: { type: 'number' }, positions: { type: 'boolean' }, shot: { type: 'object' }, full: { type: 'boolean', description: 'also return the measurements themselves' }, guest: GUEST, out: OUT_P }, required: ['a', 'b', 'selectors'] },
    run: async (a) => { const r = await doCompare(cap(a), a); return { text: (r.same ? 'identical' : 'differences:\n' + r.diff.join('\n')) + '\n' + compact({ a: r.a, b: r.b, aSpec: r.aSpec, bSpec: r.bSpec }) } },
  },
  {
    name: 'extract',
    description: 'A block from the site into a stand one-to-one: the block\'s HTML (open shadow DOM included) and only its CSS — rules matching the block and descendants (with :hover, ::before), '
      + 'inside their @media/@supports/@layer, @keyframes of used animations, @font-face of used fonts, CSS variable values and inherited styles from ancestors on a .mg-extract wrapper. '
      + 'Image and font URLs are absolute. Writes <out>/extract-<name>.html (opens on its own) and .css next to it; inline — return HTML and CSS in the response.',
    inputSchema: { type: 'object', properties: { select: { type: 'string', description: 'CSS selector of the block or @N' }, name: { type: 'string' }, url: URL_P, tab: TAB, reveal: { type: 'boolean', description: 'Default true: scroll to the end and back first so appear-on-scroll content and lazy images are in the capture; false — capture as is' }, steps: STEPS, viewport: VIEWPORT, inline: { type: 'boolean' }, guest: GUEST, out: OUT_P }, required: ['select'] },
    run: async (a) => ({ text: compact(await doExtract(cap(a), a)) }),
  },
  {
    name: 'try',
    description: 'Try our CSS (and JS) on the live site: apply the stand styles to the page, take a PNG, restore the page. css — text, cssFile — path to a file; '
      + 'js — code (it cannot be undone — the page reloads after the shot, reload: false — keep it). shot — what to capture ({select | from/to | full}, as in shot), '
      + 'before: true — also a shot before. CSS only — "before" and "after" are taken in one command from one frame: animations paused, and if a feed changed in between, the pair is retaken.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' }, url: URL_P, tab: TAB, css: { type: 'string' }, cssFile: { type: 'string' }, js: { type: 'string' }, reload: { type: 'boolean' }, shot: { type: 'object' }, before: { type: 'boolean' }, viewport: VIEWPORT, guest: GUEST, out: OUT_P } },
    run: async (a) => ({ text: compact(await doTry(cap(a), a)) }),
  },
  {
    name: 'restart',
    description: 'Restart ir-capture on its port with the same options, and in the bridge also the extension from disk (if the version on disk is newer). '
      + 'Call it when a response has ⚠ "restart it" or "the extension in Chrome is …". '
      + 'mode: "bridge" when the person wants you to work in their own Chrome (their sign-ins), "own" — back to Mokt\'s Chrome. The MCP server itself is not restarted this way.',
    inputSchema: { type: 'object', properties: { guest: GUEST, mode: { type: 'string', enum: ['bridge', 'own'], description: 'Switch: "bridge" — work in the person\'s own Chrome (their sign-ins) through the extension; "own" — Mokt\'s separate Chrome' } } },
    run: async (a) => ({ text: compact(await doRestart(cap(a), a.mode)) }),
  },
  {
    name: 'run',
    description: 'A script over many pages of the same kind in one call: intermediate results do not pass through the context, only the outcome comes back. '
      + 'Work out the first page step by step (outline, shot, look at it), the rest with a script. The code is the body of an async JS function; only these are available: '
      + 'open(url, {idle}) · click("Text" | ".sel" | "@N", {within, role, nth, expect, cdp}) · expect("text" | {selector, text}) · wait(".sel" | ms) · idle(ms) · steps([...]) · '
      + 'evaluate(fn, ...args) — fn runs on the page · outline({select, exclude}) · page(name, {...as in page}) · shot(name, {...as in shot}) · duo(select, {name, ...}) · '
      + 'rects({name: selector}) · spec(selectors) · extract(select, {name}) · hotspots() · probe({click, shots}) · freeze(true|false) — freeze (bridge) · viewport({width, height, dpr}) — for the following captures · useTab(id or part of URL) · log(...) · sleep(ms) · '
      + 'The first open goes to a new tab of its own, closed at the end (keepTab: true — keep it); run does not touch the person\'s tab. '
      + 'each(items, async (item, i) => ({...table row})) — an error in one item does not stop the run. return — what to return. '
      + 'Response: each rows (ok or the reason), result, log, failedAll (404s in one list), sheet — an HTML sheet with all PNGs and rows. '
      + 'No require, files or network — only the browser. Time limit — timeout, s (default 600); when it runs out, what was captured so far is returned. '
      + 'Example: await each(urls, async (u) => { await open(u); await expect({ selector: "h1" }); const s = await evaluate(() => document.querySelector(".rank").textContent); '
      + 'const p = await shot(u.split("/").pop(), { select: ".card", padding: 16, hideFixed: true }); return { rank: s, png: p.path, rect: p.clip } })',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string' }, tab: TAB, viewport: VIEWPORT, guest: GUEST, keepTab: { type: 'boolean' }, timeout: { type: 'number', description: 'seconds, default 600' } },
      required: ['code'],
    },
    run: async (a) => ({ text: compact(await doRun(a)) }),
  },
]

// ── JSON-RPC 2.0 по строкам stdin/stdout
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
        instructions: 'Mokt (in Russian «Мокт»; speech-to-text often writes it as "mocked", "mockt" or «мокед» — same thing; by voice «мокни сайт») is a design tool: it makes local working copies and screenshots of web pages the user opens — to review a site, compare it with a layout, '
          + 'or build a stand to refine and show to developers. A copy stays on the user\'s machine, like the browser\'s Save Page As; Mokt publishes nothing. '
          + 'It gives the whole page as HTML for a stand (page), PNGs of pages and blocks at the needed width (shot, duo), '
          + 'states after clicks and hovers, and helps work out how a site is built: buttons, modals, states, requests. '
          + 'Asked for a copy of a page — call page: its file is the finished copy, do not rebuild it with your own scripts. '
          + 'Order: tabs → open (a new tab, pass its id as tab after that) → outline (structure and relations, cheap) → page / shot; eval — read data; '
          + 'spec / compare — measure and check "stand vs site"; extract — a block with its CSS into a stand; try — try our CSS on the site; '
          + 'run — pages of the same kind with a script in one call; close — close your tab; ⚠ "restart it" in a response — call restart. '
          + 'Do not read the stand HTML in full — use outline to understand a page. guest: true — the page without signing in. '
          + 'Hotspots (what expands on hover, pointer cursors, tooltips, disclosures) come by themselves: open — a summary, outline — the map, '
          + 'page — the map and a hover walk in a file next to the stand, extract — hotspots inside the block. No need to ask separately; deeper — probe (click, shots). '
          + 'Results go to ' + OUT + '. Moving to Figma is done by the Figma extension or the Mokt Figma plugin, not by this server.',
      })
    case 'ping': return reply({})
    case 'tools/list': return reply({ tools: TOOLS.map(({ run, ...t }) => ({ ...t, annotations: ANNOTATIONS[t.name] })) })
    case 'tools/call': {
      const t = TOOLS.find((x) => x.name === (m.params && m.params.name))
      if (!t) return fail(-32602, 'no such tool: ' + (m.params && m.params.name))
      const a = (m.params && m.params.arguments) || {}
      let notes = []
      try { notes = await staleNotes(cap(a)) } catch (_e) { /* не мешаем вызову */ }
      const head = notes.length ? '⚠ ' + notes.join('\n⚠ ') + '\n' : ''
      try {
        const r = await t.run(a)
        return reply({ content: [{ type: 'text', text: head + r.text }].concat(r.images || []) })
      } catch (e) {
        // ошибка без текста (из расширения через мост, из страницы) — не пустая строка: агент видел голое «Error calling tool»
        const msg = (e && e.message) || (typeof e === 'string' ? e : '') || 'no message (' + ((e && e.name) || typeof e) + '): call again; if it repeats — restart'
        log('error', t.name + ':', (e && e.stack) || msg)
        return reply({ content: [{ type: 'text', text: head + 'Error: ' + msg }], isError: true })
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
    // сбой мимо обработчика — всё равно ответ на запрос: без него клиент ждёт и пишет пустое «Error calling tool»
    onMessage(m).catch((e) => { log('failure:', (e && (e.stack || e.message)) || String(e)); if (m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'Internal Mokt error: ' + ((e && e.message) || String(e)) }], isError: true } }) })
  }
})
process.stdin.on('end', shutdown)
