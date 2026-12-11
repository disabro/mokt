#!/usr/bin/env node
// Снимок состояний сайта для Mokt — инструмент на стороне агента.
// Chrome по протоколу DevTools, без зависимостей (Node 22+: глобальные fetch и WebSocket).
// На каждое состояние (попап, модалка, открытое меню) — дамп (v4) ТОЛЬКО нужного элемента,
// его ассеты и скриншот элемента. Страница целиком одним HTML — команда /page (ниже).
//
//   node tools/ir-capture.js states.json [--out dir] [--headful] [--profile dir]
//   node tools/ir-capture.js <url> <selector> [--name имя] [--width 1440]      — одно состояние
//   node tools/ir-capture.js --scan <url> [--steps '[…]']                      — разведка страницы
//
// states.json:
//   { "url": "https://site/", "width": 1440, "height": 900,
//     "states": [
//       { "name": "paywall", "url": "?state=paywall", "select": ".sc-eIvWMf" },
//       { "name": "menu", "steps": [{ "click": ".burger" }, { "wait": ".menu" }], "select": ".menu" } ] }
// Шаги: click, hover, type {type, text}, key, wait (селектор или мс), scroll (селектор), eval (JS).
// Каждое состояние начинается с чистой загрузки адреса; "keep": true — продолжить с предыдущего.
// Результат: <out>/<name>/dump.txt, figma-assets/, shot.png; <out>/<name>.zip — для плагина.
//
// Постоянный режим — Chrome с профилем открыт, инструмент ждёт команд на 127.0.0.1:8799:
//   node tools/ir-capture.js --serve [--port 8799] [--profile ~/.ir-profile] [--out dir] [--headless] [--idle-exit 20]
//   Без работы 20 мин (ни команд, ни смены вкладок) закрывается вместе с Chrome; 0 — не закрываться
//   Пользователь ходит по сайтам сам; агент снимает активную вкладку как есть или гоняет сценарий:
//   curl -s localhost:8799/tabs
//   curl -s localhost:8799/scan    -d '{}'                                  — активная вкладка как есть
//   curl -s localhost:8799/capture -d '{"name":"menu","select":".menu"}'   — снять, не перезагружая
//   curl -s localhost:8799/capture -d @states.json                         — сценарий (с url — в новой вкладке)
//   curl -s localhost:8799/goto    -d '{"url":"https://…"}'
//   curl -s localhost:8799/eval    -d '{"tab":"…","js":"document.title"}'  — значение выражения (до 50 МБ)
//   curl -s localhost:8799/page    -d '{"name":"surf-top","tab":"leaderboard/surf","steps":[{"scroll":"end"}],"out":"…/_src-surf-top.html"}'
//   curl -s localhost:8799/page    -d '{"name":"configs","url":"…","network":true,"shots":[{"name":"base","steps":[…]},{"name":"dd-open","steps":[{"click":{"selector":".select-button"},"input":"cdp"},{"expect":{"text":"PRO-игроки"}}]}]}'
//                                  — серия снимков одной загрузки: _src-configs-base.html, _src-configs-dd-open.html (+ .network.json)
//   без "out" файлы /page и /duo — в ~/Downloads/mokt/ (не в --out), путь — в warnings
//   curl -s localhost:8799/duo     -d '{"tab":"…","select":"[role=dialog]","scale":"2x","name":"login-modal","out":"…"}'   — только мост:
//                                  модалка отдельно от фона: screen / background / background-clean / modal.png + layout.json
//   curl -s localhost:8799/info    -d '{}'                                  — режим (bridge/serve), версии, pid и argv для перезапуска
//   curl -s localhost:8799/open    -d '{"url":"https://…"}'                 — новая вкладка, в ответе tabId (дальше "tabId": …)
//   curl -s localhost:8799/close   -d '{"tabId":…,"back":…}'               — закрыть свою вкладку, вернуть человека на back
//   curl -s localhost:8799/reload  -d '{}'                                  — только мост: перезагрузить расширение с диска
//   curl -s localhost:8799/steps   -d '{"tab":"…","steps":[…]}'            — шаги без снимка (для run в mokt-mcp)
//   curl -s localhost:8799/shot    -d '{"tab":"…","steps":[…],"prep":"JS"}' — PNG; prep считает вырез (его пишет mokt-mcp)
//   curl -s -X POST localhost:8799/stop
// Справочник для людей и агентов — extension/README.md и extension/docs/.
//
// /page — страница целиком одним HTML-файлом для стендов: DOM как сейчас на
// экране, CSS полностью из CSSOM (с правилами insertRule и теми, что сейчас не действуют),
// картинки, фоны, шрифты и SVG-спрайты вшиты data-URI, скрипты убраны, своя CSP страницы-архива,
// шапка-комментарий с адресом, временем, окном и шагами. С "url" — в новой вкладке, без — "tab"
// или активная как есть. Без "out" — <--out>/_src-<name>.html. Ответ: путь, размер, число правил
// CSS, вшитых ресурсов и что не загрузилось. Код: extension/src/page.js + extension/page-assemble.js.
// Шаги для /page и /capture, кроме перечисленных выше: {"scroll":"end"} — докрутить главную
// прокрутку до конца, пока подгружается, и вернуться наверх ("in": селектор — своя область);
// {"width":1920,"height":1080} — размер окна страницы до конца команды; {"hide":".sel"} — убрать
// узел из файла /page (баннер cookie, виджет поддержки).
//
// Ещё в /page: "assets":"files" — ресурсы файлами в _src-<name>_files/ рядом, в HTML относительные
// пути (страница с сотнями превью иначе 100 МБ base64); "keepTab":true — вкладку с "url" не
// закрывать, дальше /eval, /capture, /page по "tabId" из ответа. Заглушка защиты от ботов
// (Cloudflare 1015, «Just a moment») — "blocked" в ответе, файл в _blocked/, хороший не затирается.
// Значения шагов eval — "evals" в ответе.
// Шаги click / wait / expect по тексту: {"click":{"text":"WR","timeout":10000}} — ждёт, пока
// сайт дорисует; {"expect":{"selector":"button.active","text":"WR"}} — состояние не то → ошибка,
// а не снимок исходной страницы; "contains" — подстрока вместо точного текста.
//
// Пакетный снимок страниц: pages.json — массив { name, url, steps, assets? } или
// { pause, assets, pages: [...] }; каждая — в новой вкладке, между ними пауза (по умолчанию 30 с,
// --pause N), на заглушке — стоп. Итог — <out>/_src-<name>.html и <out>/pages-report.json.
// Уже запущенный мост на порту подхватывается.
//   node tools/ir-capture.js --bridge pages.json --out ~/…/work [--pause 30]
//
// Мост к основному Chrome — без своего браузера и без флага автоматизации:
//   node tools/ir-capture.js --bridge [--port 8799] [--out dir]
//   Те же команды выполняет расширение Mokt в твоём обычном Chrome (оно само подключается
//   к 127.0.0.1:8799/ext).
// Защита: запросы со страниц браузера (с заголовком Origin, кроме расширения) отклоняются —
// чужой сайт не сможет через localhost кликать в твоих вкладках.
//   "tab": "кусок адреса" в теле — выбрать вкладку; иначе — последняя активная.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process')
const crypto = require('crypto')
const ROOT = path.join(__dirname, '..')

// ── аргументы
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
// ключ моста: общий с расширением (его параметры), здесь — ~/.mokt/bridge-key, создаётся при первом запуске
const KEY_FILE = path.join(os.homedir(), '.mokt', 'bridge-key')
let KEY = '', KEY_NEW = false
if (BRIDGE_MODE) {
  try { KEY = fs.readFileSync(KEY_FILE, 'utf8').trim() } catch (_e) { /* ещё нет */ }
  if (!KEY) {
    KEY = crypto.randomBytes(16).toString('hex'); KEY_NEW = true
    fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true, mode: 0o700 })
    fs.writeFileSync(KEY_FILE, KEY + '\n', { mode: 0o600 })
  }
}
const hmac = (text) => crypto.createHmac('sha256', KEY).update(text).digest('hex')
const SERVE = bool('--serve') || BRIDGE_MODE
const HEADLESS = bool('--headless')
const PORT = +(flag('--port') || 8799)
const PAUSE = flag('--pause')
const IDLE_FLAG = flag('--idle-exit')   // минут без работы до закрытия (serve); 0 — не закрываться   // пакет: секунд между страницами

let plan, BATCH = null
if (SERVE && argv[0] && /\.json$/i.test(argv[0])) BATCH = JSON.parse(fs.readFileSync(argv[0], 'utf8'))
if (SERVE) plan = { serve: true }
else if (SCAN) plan = { url: argv[0], width: WIDTH || 1440, scan: true, steps: STEPS ? JSON.parse(STEPS) : [] }
else if (argv[0] && /\.json$/i.test(argv[0])) plan = JSON.parse(fs.readFileSync(argv[0], 'utf8'))
else if (argv[0] && argv[1]) plan = { url: argv[0], width: WIDTH || 1440, states: [{ name: NAME || 'state', select: argv[1], steps: STEPS ? JSON.parse(STEPS) : [] }] }
else { console.error(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 20).join('\n')); process.exit(1) }

const SNAPSHOT = fs.readFileSync(path.join(ROOT, 'dist/html-snapshot.js'), 'utf8')
const PAGE_JS = fs.readFileSync(path.join(ROOT, 'extension/src/page.js'), 'utf8')
const { moktAssemble } = require(path.join(ROOT, 'extension/page-assemble.js'))
const VERSION = 'ir-capture (Mokt v' + JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/manifest.json'), 'utf8')).version + ')'

// ── Chrome
function findChrome() {
  // macOS, Windows (обычная установка — Program Files; без прав администратора — в профиле пользователя), Linux
  const win = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'))
  const c = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    '/Applications/Chromium.app/Contents/MacOS/Chromium', ...win,
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'].filter(Boolean)
  const f = c.find((p) => fs.existsSync(p)); if (!f) throw new Error('Chrome not found — install Google Chrome or set its path in the CHROME environment variable'); return f
}
// Брошенные Chrome от прошлых запусков: ir-capture убили жёстко (kill -9, падение) — его Chrome остался сиротой
// (родитель — launchd, PID 1) и висит с сотнями МБ. Перед запуском своего гасим такие: только главный процесс Chrome
// с нашим профилем или с временным профилем Mokt (ir-capture-*, mokt-guest-*) и только сирот — живой Chrome другого
// ir-capture (у него родитель жив) не трогаем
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
    if (d && ours(d)) { try { process.kill(+m[1], 'SIGTERM'); n++ } catch (_e) { /* уже закрыт */ } }
  }
  if (n) console.error('ir-capture: closed orphaned Chrome processes from earlier runs: ' + n)
  return n
}
async function launch(visible) {
  const dir = PROFILE ? path.resolve(PROFILE.replace(/^~(?=\/)/, os.homedir())) : fs.mkdtempSync(path.join(os.tmpdir(), 'ir-capture-'))
  fs.mkdirSync(dir, { recursive: true })
  const portFile = path.join(dir, 'DevToolsActivePort')
  if (sweepOrphans(PROFILE && dir)) await sleep(800)   // профиль освобождается не сразу
  fs.rmSync(portFile, { force: true })   // от прошлого запуска с тем же профилем — порт уже чужой
  // без связки ключей macOS: иначе каждый новый Chrome спрашивает «Chrome Safe Storage» в Keychain (окно с паролем).
  // Куки профиля шифруются своим ключом — вход сохраняется, пока Chrome запускается с этими флагами
  const args = ['--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--use-mock-keychain', '--password-store=basic']
  // размер окна — сразу при запуске: без него Chrome без окна живёт в 756×469, и между командами (после сброса
  // viewport команды) сайт перестраивается под узкое окно — панели прячутся, @N теряются (замер mokt-bench, B1)
  const [ww, wh] = (process.env.MOKT_WINDOW || '1440x900').split(/[x×,]/).map(Number)
  args.push('--window-size=' + (ww || 1440) + ',' + (wh || 900))
  if (!visible) args.push('--headless=new', '--hide-scrollbars')
  args.push('about:blank')
  const proc = spawn(findChrome(), args, { stdio: 'ignore' })
  let exited = false; proc.on('exit', () => { exited = true })
  for (let i = 0; i < 150 && !fs.existsSync(portFile) && !exited; i++) await sleep(100)
  if (!fs.existsSync(portFile)) throw new Error(exited ? 'Chrome closed right away — is profile ' + dir + ' already open in another Chrome? Close that window' : 'Chrome did not respond in 15 s')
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
  // тайм-аут на каждую команду: зависшая вкладка не должна подвешивать очередь постоянного режима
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

// ── страница
async function evaluate(cdp, expr) {
  const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text)
  return r.result.value
}
// выражение в REPL-режиме (let/const заново, await сверху). Промис, который вернуло выражение, REPL не
// ждёт и отдаёт сам Promise ({} по значению) — дожидаемся отдельно; Error в итоге — ошибка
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
async function goto(cdp, url) {
  let h
  const loaded = new Promise((res) => { h = (m) => { if (m.method === 'Page.loadEventFired') res() }; cdp.on(h) })
  await cdp.send('Page.navigate', { url })
  await Promise.race([loaded, sleep(20000)])
  cdp.off(h)   // соединение живёт между командами — обработчики не копим
  await settle(cdp)
}
async function settle(cdp) {
  await evaluate(cdp, 'document.fonts ? document.fonts.ready.then(() => 1) : 1')
  await sleep(350)   // анимации появления
}
const q = (sel) => JSON.stringify(sel)
// первое видимое совпадение селектора (как в расширении): первым часто стоит скрытый двойник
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
// элемент по тексту или селектору с ожиданием (extension/src/page.js, moktCenter)
// код page.js — внутри функции: на верхнем уровне второй вызов споткнулся бы о повторный const
const pageCall = (cdp, expr) => evaluate(cdp, '(() => {\n' + PAGE_JS + '\nreturn ' + expr + '\n})()')
const centerBy = (cdp, spec, ms) => pageCall(cdp, 'moktCenter(' + JSON.stringify(spec) + ', ' + (+ms || 0) + ')')
// клавиша для Input.dispatchKeyEvent: "Enter", "a", "Control+a", "Shift+Tab" (как keyEvents в background.js)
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
// куда вводить (как typeTarget в extension/src/agent.js): { x, y, kind: field | editor } или { error }
const TYPE_TARGET_JS = (sel) => `(() => { const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const NOT = /^(checkbox|radio|button|submit|reset|file|image|range|color|hidden)$/
  const isField = (x) => x instanceof HTMLTextAreaElement || (x instanceof HTMLInputElement && !NOT.test(x.type))
  let e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(vis)
  if (e && !isField(e) && !e.isContentEditable) e = [...e.querySelectorAll('input,textarea,[contenteditable]:not([contenteditable=false]),[role=textbox]')].find((x) => vis(x) && (isField(x) || x.isContentEditable || x.getAttribute('role') === 'textbox'))
  if (!e) return { error: 'type: ' + ${JSON.stringify(JSON.stringify(sel))} + ' is not a text field and has none inside (input, textarea or contenteditable)' }
  e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, kind: isField(e) ? 'field' : 'editor' } })()`
// принял ли сайт текст (как TYPED_JS в background.js)
const TYPED_JS = (text) => `(() => { const t = ${JSON.stringify(text)}; if (!t) return ''
  let e = document.activeElement; while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement
  if (!e || e === document.body) return 'type: no field has focus after typing — the text may have gone nowhere'
  const v = typeof e.value === 'string' ? e.value : e.isContentEditable ? e.innerText : ''
  return v.includes(t) ? '' : 'type: the field does not contain the typed text afterwards — the site may have ignored the input' })()`
async function step(cdp, s) {
  if (s.click) {
    const p = typeof s.click === 'string' && !s.timeout ? await center(cdp, s.click) : await centerBy(cdp, s.click, s.click.timeout || s.timeout || 10000)
    await mouse(cdp, 'mouseMoved', p); await mouse(cdp, 'mousePressed', p); await mouse(cdp, 'mouseReleased', p)
  }
  else if (s.expect) { await centerBy(cdp, s.expect, s.expect.timeout || s.timeout || 5000).catch((e) => { throw /timed out waiting/.test(e.message) ? new Error('expect: not found ' + JSON.stringify(s.expect)) : e }) }
  else if (s.wait !== undefined && typeof s.wait === 'object') { await centerBy(cdp, s.wait, s.wait.timeout || 10000) }
  else if (s.hover) { await mouse(cdp, 'mouseMoved', await center(cdp, s.hover)) }
  else if (s.type) {
    // поле: сам элемент или поле внутри (селектор часто попадает в обёртку редактора); обычное поле — текст заменяется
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
  else if (s.eval) { const v = await evaluate(cdp, s.eval); if (v !== undefined) (cdp.evals = cdp.evals || []).push(v) }
  else if (s.width || s.height) {
    const [vw, vh] = await evaluate(cdp, '[innerWidth, innerHeight]')
    cdp.metrics = { width: s.width || vw, height: s.height || vh, deviceScaleFactor: s.dpr || 1, mobile: false }
    if (!(await setMetrics(cdp, cdp.metrics))) return   // размер тот же — ни перестановки, ни паузы
  }
  else if (s.freeze !== undefined) {
    // свой Chrome: мышь человека не уходит и окно не теряет фокус, держать нужно только движение —
    // анимации на паузу и фокус для :focus. Действует до конца команды (сессия отладчика своя у команды)
    cdp.frozen = !!s.freeze
    if (s.freeze) { await cdp.send('Animation.enable').catch(() => {}); await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 }).catch(() => {}); await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {}) }
    else await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 }).catch(() => {})   // фокус остаётся: на нём держится отрисовка (tabConn)
  }
  else if (s.hide) { return }   // список «убрать из файла» для /page
  else if (s.wait !== undefined) { if (typeof s.wait === 'number') await sleep(s.wait); else await waitFor(cdp, s.wait) }
  else throw new Error('unknown step ' + JSON.stringify(s))
  // пауза — после ввода и размера окна (страница отвечает на них не сразу). После eval, expect и wait ждать нечего:
  // раньше 250 мс были после каждого шага, и act из восьми служебных шагов спал ≈2 с впустую (бенчмарк B4)
  const quick = s.eval || s.expect || s.wait !== undefined || s.reveal
  await sleep(s.pause ?? (quick ? 0 : 250))
}

// Картинки с чужих доменов: страница зовёт привязку, Node качает (без CORS, с куками страницы),
// ответ возвращается в страницу; там байты пересобираются в PNG тем же путём, что в плагине
const FETCH_PRELUDE = `(() => {
  const pending = new Map(); let seq = 0
  window.__irFetchDone = (id, b64, type) => { const p = pending.get(id); pending.delete(id); p && p(b64 ? { b64, type } : null) }
  window.__irSetFetch(async (url) => {
    const r = await new Promise((res) => { const id = ++seq; pending.set(id, res); window.irFetch(JSON.stringify({ id, url })) })
    if (!r) return null
    const bin = atob(r.b64), raw = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i)
    // анимированная GIF — самым заполненным кадром, как в плагине (первый бывает пустым)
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

// Снимок: дамп и файлы уходят из страницы в Node base64-строкой
async function capture(cdp, sel) {
  await waitFor(cdp, sel)
  await inject(cdp)
  const r = await evaluate(cdp, `(async () => {
    const el = document.querySelector(${q(sel)})
    // ленивые картинки вне экрана или в фоновой вкладке не грузятся — узлы 0×0 выпали бы из дампа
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

// Страница целиком (/page) через DevTools: шаги, снимок во вкладке, ресурсы качает Node с куками страницы
// {"reveal": true} — после шагов размера окна, перед остальными: появления при прокрутке (page.js, moktReveal).
// Не вставляем, если reveal: false или шаги уже докручивают сами. Общая для своего Chrome и моста (background.js)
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
  const page = await pageCall(cdp, 'moktPage(' + JSON.stringify({ hide }) + ')')
  return moktAssemble(page, async (url) => {
    const { cookies } = await cdp.send('Network.getCookies', { urls: [url] })
    const r = await fetch(url, { headers: cookies.length ? { cookie: cookies.map((c) => c.name + '=' + c.value).join('; ') } : {}, signal: AbortSignal.timeout(30000) })
      .catch((e) => { throw new Error(e.name === 'TimeoutError' ? 'no response in 30 s' : e.message) })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    return { type: r.headers.get('content-type') || '', b64: Buffer.from(await r.arrayBuffer()).toString('base64') }
  }, { version: VERSION, steps, evals: cdp.evals, assets: body.assets, assetsDir: body.assetsDir })
}
// Файл страницы: в указанный out; без него — ~/Downloads/mokt/, а не --out прошлого запуска моста
// (тот мог стоять неделю для другого проекта — дамп уезжал туда незаметно), и об этом — warnings
const DEFAULT_OUT = path.join(os.homedir(), 'Downloads', 'mokt')
const tilde = (p) => p.replace(/^~(?=\/|$)/, os.homedir())
function pageOut(body) {
  return path.resolve(body.out ? tilde(body.out) : path.join(DEFAULT_OUT, '_src-' + safeName(body.name || 'page') + '.html'))
}
// снимок серии: _src-<страница>-<снимок>.html рядом с out страницы (out — файл .html или папка)
function shotOut(body, shot) {
  const base = body.out ? tilde(body.out) : null
  const dir = base ? (/\.html?$/i.test(base) ? path.dirname(base) : base) : DEFAULT_OUT
  const page = base && /\.html?$/i.test(base) ? path.basename(base).replace(/\.html?$/i, '').replace(/^_src-/, '') : safeName(body.name || 'page')
  return path.resolve(dir, '_src-' + page + '-' + safeName(shot) + '.html')
}
// Заглушка защиты от ботов (Cloudflare 1015 и т. п.) — не поверх хорошего дампа, а в _blocked/
function writePage(body, got, ms) {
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
  // запросы сайта за сценарий ("network": true) — рядом: _src-<имя>.network.json
  let network = null
  if (got.network) { network = file.replace(/\.html?$/i, '') + '.network.json'; fs.writeFileSync(network, JSON.stringify(got.network, null, 1) + '\n') }
  const warnings = [...(got.report.warnings || [])]
  if (!body.out) warnings.push('out not given — file saved to ' + file)
  return Object.assign({ path: file, bytes: Buffer.byteLength(got.html) }, files ? { assetsBytes: files } : {}, got.report, network ? { network, requests: got.network.length } : {}, { warnings, ms })
}
// пути «<старая папка>/файл» в HTML и CSS → «<новая папка>/файл»; только как начало пути (после кавычки,
// скобки url(, пробела или запятой srcset), чтобы не задеть такое же имя внутри чужого адреса
function moveAssetsDir(html, from, to) {
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return html.replace(new RegExp('(^|["\'(\\s,=])' + esc + '/', 'g'), '$1' + to + '/')
}
// папка ресурсов для assets: "files" — рядом с файлом: _src-surf-maps.html → _src-surf-maps_files/
const withAssetsDir = (body) => body.assets === 'files' ? Object.assign({}, body, { assetsDir: path.basename(pageOut(body)).replace(/\.html?$/i, '') + '_files' }) : body
const EVAL_MAX = 50 * 1024 * 1024
function evalOut(v) {
  const n = v === undefined ? 0 : Buffer.byteLength(JSON.stringify(v))
  if (n > EVAL_MAX) throw new Error('response is ' + Math.round(n / 1048576) + ' MB — over 50 MB')
  return v === undefined ? null : v
}

// zip без сжатия — тот же формат, что у плагина (он его и читает)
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

// Разведка: что на странице открывает попапы и что уже открыто — агенту для сценария
const SCAN_JS = fs.readFileSync(path.join(__dirname, 'lib/scan.js'), 'utf8') + '\nirScan()'

// Соединение с вкладкой держится между командами своего Chrome: новое на каждую команду (подключение, Page/Runtime/
// Network.enable, привязка) на тяжёлой странице — 3D-плеер, главный поток занят — стоило 0,8–5 с на вызов (бенчмарк B4).
// Состояние команды (evals, metrics, frozen) сбрасывается в начале каждой
const conns = new Map()
async function tabConn(t) {
  let c = conns.get(t.id)
  if (!c || c.closed) {
    c = await openTab(t.webSocketDebuggerUrl); conns.set(t.id, c)
    // эмуляция фокуса живёт, пока открыто соединение: фоновая вкладка рисуется и не тормозит таймеры, вперёд не выходит
    await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {})
  }
  c.evals = undefined; c.metrics = null; c.frozen = false
  return c
}
// Размер окна вкладки своего Chrome держится между командами (как viewport за вкладкой в MCP) и ставится, только
// если поменялся. Раньше каждая команда ставила 1800 и в конце сбрасывала на 1440 (outline — ещё и с плотностью 2):
// 3D-плеер на каждый рывок перестраивал сцену, act шёл 2–5 с. true — размер поменялся
async function setMetrics(cdp, m) {
  const key = JSON.stringify(m)
  if (cdp.appliedMetrics === key) return false
  await cdp.send('Emulation.setDeviceMetricsOverride', m); cdp.appliedMetrics = key
  return true
}
function dropConn(id) { const c = conns.get(id); conns.delete(id); if (c) c.close() }

// Вкладка: соединение + привязка irFetch для картинок с чужих доменов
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

// Снимок состояния на диск: dump.txt, figma-assets/, shot.png, warnings.txt и <name>.zip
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

// Состояния → папки; без url у плана и состояния — снимается страница как есть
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
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: r.rect.x, y: r.rect.y, width: Math.max(1, r.rect.w), height: Math.max(1, r.rect.h), scale: 1 } })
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

// ── WebSocket-сервер без зависимостей: только то, что нужно мосту с расширением
function wsAccept(req, socket, onMessage, onClose) {
  const key = req.headers['sec-websocket-key']
  const accept = require('crypto').createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n')
  socket.setNoDelay(true)
  // кадры копим списком и склеиваем один раз, когда пришёл целиком: ответ /page бывает в десятки МБ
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

// ── постоянный режим: свой Chrome (--serve) или мост к расширению Mokt (--bridge); команды по HTTP
async function serve() {
  const http = require('http')
  let chrome = BRIDGE_MODE ? null : await launch(!HEADLESS)
  let busy = Promise.resolve()
  // Без работы — закрыться. ir-capture общий для всех сессий агента и переживает их: раньше он и его Chrome жили, пока
  // человек не перезагрузит компьютер (страница с анимацией в фоне — десятки процентов ЦП). Работа — команда по HTTP
  // или смена вкладок в окне (человек сам ходит по сайтам в окне своего Chrome). mokt-mcp запустит заново по первой
  // команде; вход на сайты в профиле сохраняется, закрываются только вкладки. --idle-exit <мин>, 0 — не закрываться
  const IDLE_MIN = IDLE_FLAG !== null ? +IDLE_FLAG : +(process.env.MOKT_IDLE_EXIT || 20)
  let lastWork = Date.now(), tabsSeen = '', inflight = 0
  const touch = () => { lastWork = Date.now() }
  if (!BATCH && !BRIDGE_MODE && IDLE_MIN > 0) setInterval(async () => {
    if (inflight) return touch()   // долгая команда (серия страниц) идёт — это работа
    if (chrome && chrome.alive()) { try { const t = JSON.stringify((await pages(chrome.port)).map((p) => p.url)); if (t !== tabsSeen) { tabsSeen = t; touch() } } catch (_e) { /* Chrome занят */ } }
    if (Date.now() - lastWork > IDLE_MIN * 60000) { say('idle for ' + IDLE_MIN + ' min — shutting down (Chrome too); the next Mokt command starts it again'); if (chrome) chrome.proc.kill(); process.exit(0) }
  }, Math.min(60000, IDLE_MIN * 60000 / 4)).unref()
  const say = (t) => console.log(new Date().toTimeString().slice(0, 8) + ' ' + t)

  // расширение: одно соединение, запросы по id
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
  setInterval(() => { if (ext) ext.send('{"type":"ping"}') }, 20000)   // держит фон расширения живым

  // вкладка: по id (устойчиво — адрес сайт меняет сам: лента переписывает его на текущий клип) или по
  // куску адреса (запасной путь); без них — первая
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
    // новая вкладка с адресом — остаётся открытой, дальше по tabId; /close — закрыть
    if (route === '/open') {
      const { t } = await tab(null, true)
      const cdp = await tabConn(t)
      await goto(cdp, body.url); return { tabId: t.id, url: await evaluate(cdp, 'location.href') }
    }
    // заморозка отдельной командой — только в мосте (Chrome человека): здесь мышь не уходит, а держать движение
    // можно только внутри одной команды — шагом {"freeze": true}
    if (route === '/freeze') return { on: !!body.on, note: 'Mokt\'s own Chrome: a separate freeze is not needed and does not persist between commands — put {"freeze": true} in the steps of the command that captures (animations pause)' }
    if (route === '/close') {
      const { t } = await tab(body.tab, false, body.tabId)
      dropConn(t.id)
      await fetch('http://127.0.0.1:' + chrome.port + '/json/close/' + t.id).catch(() => {})
      return { closed: t.id }
    }
    // сценарий с адресом — в отдельной вкладке, чтобы не сбить то, что открыто у пользователя
    const scenario = (route === '/capture' && body.states && body.url) || (route === '/page' && body.url)
    const { t, fresh } = await tab(body.tab, scenario, body.tabId)
    const cdp = await tabConn(t)
    const back = fresh ? (await pages(chrome.port)).find((p) => p.id !== t.id) : null
    // Фоновой вкладке Chrome не даёт кадров и будит таймеры раз в секунду — setTimeout(300) у сайта срабатывал почти
    // через секунду, act не дожидался панели, а интерфейс на rAF (3D-плеер) мог не дорисоваться. Раньше вкладку выводили
    // вперёд (Page.bringToFront), и окно своего Chrome всплывало над всеми. Теперь эмуляция фокуса на соединении
    // (tabConn): для страницы вкладка видима и в фокусе, кадры и таймеры как у передней, окно на месте
    try {
      if (body.width) await setMetrics(cdp, { width: body.width, height: body.height || 900, deviceScaleFactor: body.dpr || 1, mobile: false })
      if (route === '/goto') { await goto(cdp, body.url); return { url: await evaluate(cdp, 'location.href') } }
      if (route === '/eval') return evalOut(await evalRepl(cdp, body.js || body.eval || ''))
      // шаги без снимка: клики, ожидания, проверки — для run в mokt-mcp
      if (route === '/steps') {
        if (body.url) await goto(cdp, body.url)
        // trace — время каждого шага в мс (act пишет его в журнал MCP): где тормозит на тяжёлой странице
        const trace = []
        for (const s of body.steps || []) { const t0 = Date.now(); await step(cdp, s); trace.push(Date.now() - t0) }
        if (body.settle !== false) await settle(cdp)   // act ждёт эффект сам — шрифты и 350 мс ему не нужны
        return { url: await evaluate(cdp, 'location.href'), title: await evaluate(cdp, 'document.title'), evals: cdp.evals, trace, warnings: cdp.warnings }
      }
      // «до» и «после» нашего CSS одной командой с одного кадра (см. /try в background.js): анимации на паузе,
      // пара кадров переснимается, если между ними DOM менялся
      if (route === '/try') {
        if (body.url) await goto(cdp, body.url)
        for (const s of body.steps || []) await step(cdp, s)
        await settle(cdp)
        if (cdp.metrics) await setMetrics(cdp, cdp.metrics)
        const info = await evalRepl(cdp, body.prep || 'null')
        try {
          const dpr = await evaluate(cdp, 'devicePixelRatio'), c = info && info.clip
          const cap = async () => (await cdp.send('Page.captureScreenshot', Object.assign({ format: 'png', captureBeyondViewport: true, fromSurface: true },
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
      // PNG: шаги → prep (JS от mokt-mcp: прячет закреплённое, считает вырез и рамки блоков) → кадр.
      // Вырез — в CSS-пикселях документа; плотность — из размера окна (шаг dpr) или scale
      if (route === '/shot') {
        if (body.url) await goto(cdp, body.url)
        for (const s of body.steps || []) await step(cdp, s)
        await settle(cdp)
        if (cdp.metrics) await setMetrics(cdp, cdp.metrics)
        const info = await evalRepl(cdp, body.prep || 'null')
        try {
          const dpr = await evaluate(cdp, 'devicePixelRatio'), c = info && info.clip
          const shot = await cdp.send('Page.captureScreenshot', Object.assign({ format: 'png', captureBeyondViewport: true, fromSurface: true },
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
    } finally {
      // заморозка шагом действует до конца команды — соединение теперь живёт дольше, снимаем явно
      if (cdp.frozen) await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 }).catch(() => {})
      if (fresh) dropConn(t.id)
      if (fresh) {
        await fetch('http://127.0.0.1:' + chrome.port + '/json/close/' + t.id).catch(() => {})
        if (back) await fetch('http://127.0.0.1:' + chrome.port + '/json/activate/' + back.id).catch(() => {})   // вернуть пользователю его вкладку
      }
    }
  }
  async function viaExtension(route, body) {
    const t0 = Date.now()
    if (route === '/page') body = withAssetsDir(body)   // и путь проверяем до съёмки
    // /page: прокрутка до конца до минуты + сотни ресурсов — даём 15 минут
    const r = await extCall(route, body, route === '/page' ? 900000 : undefined)
    if (route === '/page' && r.shots) {
      // серия одной загрузки: файл на снимок, упавший — ok:false с причиной
      const shots = r.shots.map((sh) => {
        if (!sh.ok) { say('/page · ' + sh.name + ' · ERROR: ' + sh.error); return { name: sh.name, ok: false, error: sh.error, ms: sh.ms } }
        const b = Object.assign({}, body, { out: shotOut(body, sh.name) })
        // папка ресурсов — своя у каждого снимка (_src-<страница>-<снимок>_files/), а расширение собрало
        // HTML с путями в папку страницы: пути переписываем под настоящую папку, иначе файл без шрифтов
        // и картинок (было: в HTML bhop-robo_files/, на диске _src-bhop-robo-1-maps_files/)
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
      // дуо: папка <out>/<name>/ — screen, background, background-clean, modal, layout.json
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
    // режим — для mokt-mcp: мост или свой Chrome (по вкладкам не угадать — у моста их может не быть)
    // pid, argv, cwd — чтобы mokt-mcp мог перезапустить этот процесс с теми же параметрами
    if (route === '/info') return { mode: BRIDGE_MODE ? 'bridge' : 'serve', version: VERSION, extension: BRIDGE_MODE ? (ext ? extVersion || 'connected' : null) : undefined, pid: process.pid, argv: process.argv.slice(1), cwd: process.cwd() }
    return BRIDGE_MODE ? viaExtension(route, body) : viaChrome(route, body)
  }

  // Запросы со страниц браузера несут Origin; curl — нет, расширение — chrome-extension://.
  // Всё остальное отклоняем: иначе любой открытый сайт мог бы командовать вкладками через localhost.
  // Host проверяем против подмены DNS (rebinding).
  // HTTP-команды — только не из браузера (curl, mokt-mcp). Браузер шлёт Origin или Sec-Fetch-*: страница сайта, а
  // раньше и любое другое расширение (исключение для chrome-extension://) могли бы управлять мостом без ключа.
  // Mokt по HTTP не ходит — только WebSocket /ext с ключом. Host — защита от DNS rebinding
  const trusted = (req) => {
    const h = req.headers
    const hostOk = new RegExp('^(127\\.0\\.0\\.1|localhost):' + PORT + '$').test(h.host || '')
    return hostOk && !h.origin && !h['sec-fetch-site']   // Sec-Fetch-Mode не годится: fetch в Node шлёт его сам
  }
  // команды по очереди: две параллельные съёмки одной вкладки мешают друг другу
  const queued = (route, body) => { const p = busy.then(() => handle(route, body)); busy = p.catch(() => {}); return p }
  const server = http.createServer((req, res) => {
    const route = req.url.split('?')[0]
    if (route !== '/info') touch()
    if (!trusted(req)) { res.writeHead(403); res.end('{"error":"request from a browser page rejected"}\n'); return }
    if (req.method !== 'POST' && route !== '/tabs') { res.writeHead(405); res.end('{"error":"commands are POST (curl -d …), except /tabs"}\n'); return }
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      ;(async () => {
        try {
          const body = raw.trim() ? JSON.parse(raw) : {}
          if (route !== '/tabs') say(route + ' ' + raw.slice(0, 120))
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
  // Расширение подключается только с ключом и сначала проверяет нас: hello{nonce} → auth{mac(srv:nonce),
  // наш nonce} → auth{mac(ext:наш nonce)}. Команды идут только после того, как и оно доказало ключ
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
          return
        }
        say('Mokt failed the key check — disconnecting'); conn.close(); return
      }
      if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.ok ? w.res(m.result) : w.rej(new Error(m.error)) }
    }, () => { if (ext === conn) { ext = null; say('Mokt disconnected') } })
  })
  server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? 'port ' + PORT + ' is busy — is ir-capture already running? curl localhost:' + PORT + '/tabs' : e.message); if (chrome) chrome.proc.kill(); process.exit(1) })
  server.listen(PORT, '127.0.0.1', () => {
    if (BRIDGE_MODE) {
      say('ir-capture --bridge is waiting for commands on http://127.0.0.1:' + PORT + ' · captures go to ' + path.resolve(OUT))
      say('not starting Chrome: commands run through the Mokt extension in your own Chrome — it connects by itself within 30 s')
      say('bridge key: ' + KEY + (KEY_NEW ? '  ← new: paste it once into the Mokt options (right-click the icon → Options)' : '  (same as in the Mokt options)'))
    } else {
      say('ir-capture is waiting for commands on http://127.0.0.1:' + PORT + ' · profile ' + chrome.dir + ' · captures go to ' + path.resolve(OUT))
      say('browse sites in the open Chrome window; to stop — Ctrl+C or curl -X POST localhost:' + PORT + '/stop')
    }
    if (BATCH) (async () => {
      if (BRIDGE_MODE) {
        for (let i = 0; i < 90 && !ext; i++) await sleep(1000)
        if (!ext) throw new Error('Mokt extension did not connect in 90 s: is your Chrome with the extension open?')
      }
      await runBatch(queued)
    })().catch((e) => console.error('ir-capture:', e.message)).finally(() => { if (chrome) chrome.proc.kill(); process.exit(0) })
  })
  // свой Chrome гасим при любом выходе: раньше только по Ctrl+C, а mokt-mcp и проверки останавливают ir-capture
  // SIGTERM-ом — Chrome без окна оставался сиротой (у человека копились по 3 штуки, сотни МБ и проценты ЦП)
  process.on('exit', () => { if (chrome) try { chrome.proc.kill() } catch (_e) { /* уже закрыт */ } })
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { if (chrome) chrome.proc.kill(); process.exit(0) })
}

// ── пакетный снимок страниц: pages.json → _src-<name>.html + pages-report.json
// Пауза между страницами: без неё Cloudflare отдаёт 1015 после ~8 страниц, и бан ложится на IP
// пользователя. Заглушка вместо страницы — стоп пакета, остальные в отчёте как skipped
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
        // серия снимков одной загрузки: файл на снимок, паузы между снимками не нужны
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
// мост уже запущен на порту — пакет идёт через него
async function batchViaRunning() {
  try { await fetch('http://127.0.0.1:' + PORT + '/tabs', { signal: AbortSignal.timeout(3000) }) } catch (_e) { return false }
  console.log('ir-capture is already running on ' + PORT + ' — running the batch through it')
  await runBatch(async (route, body) => {
    const r = await fetch('http://127.0.0.1:' + PORT + route, { method: 'POST', body: JSON.stringify(body) })
    const j = await r.json()
    if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status)
    return j
  })
  return true
}

;(SERVE ? (BATCH ? batchViaRunning().then((done) => done || serve()) : serve()) : once()).catch((e) => { console.error('ir-capture:', e.message); process.exit(1) })
