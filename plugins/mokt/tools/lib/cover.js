
const COVERED = '⚠ not clicked: '
const MISSED = '⚠ click missed #'

async function pageCoverCheck(o, mark) {
  const timer = window.__irMove?.native?.st || setTimeout
  const size = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  let e
  const fixed = /^\[data-mg(-pick|="\d+")\]$/.test(o.sel)
  for (const t0 = Date.now(); !(e = [...document.querySelectorAll(o.sel)].find(size)) && !fixed && Date.now() - t0 < 8000;) await new Promise((r) => timer.call(window, r, 100))
  window.__mgHit?.off?.(); window.__mgHit = null
  if (!e) return
  const w = window.__mgMut, a = e.closest('a[href]')
  if (w && a && (!a.target || a.target === '_self') && /^https?:$/.test(a.protocol) && a.href.split('#')[0] !== location.href.split('#')[0]) {
    w.link = a.href; w.url0 = location.href
    if (window.navigation && !w.navOn) { w.navOn = true; navigation.addEventListener('navigate', (ev) => { if (ev.destination && !ev.destination.sameDocument) w.leaving = true }) }
  }
  const r0 = e.getBoundingClientRect(), cs = getComputedStyle(e)
  if (r0.width < 4 || r0.height < 4 || +cs.opacity < 0.05) return listen(e)
  const off = (r) => r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth
  if (o.center || off(r0)) e.scrollIntoView({ block: 'center', inline: 'center' })
  const at = () => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
    return x < 0 || y < 0 || x >= innerWidth || y >= innerHeight ? null : document.elementsFromPoint(x, y)[0] || null
  }
  const area = (x) => { const r = x.getBoundingClientRect(); return r.width * r.height }
  const ok = (t) => {
    if (!t || t === e || e.contains(t) || t.contains(e)) return true
    if ([...(e.labels || [])].some((l) => l.contains(t))) return true
    let p = e.parentElement; while (p && !p.contains(t)) p = p.parentElement
    return !!p && p !== document.body && p !== document.documentElement && area(p) <= area(e) * 4
  }
  let top = at()
  if (!ok(top)) { e.scrollIntoView({ block: 'center', inline: 'center' }); top = at() }
  for (const t0 = Date.now(); !ok(top) && Date.now() - t0 < 600;) { await new Promise((r) => timer.call(window, r, 100)); top = at() }
  if (ok(top)) return listen(e)

  const clean = (s, n) => { s = (s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
  const hashy = (c) => /^(sc-|css-|jsx-)|[0-9a-f]{5,}|^_/i.test(c) || /^(?=.*[a-z])(?=.*[A-Z])[a-zA-Z]{5,7}$/.test(c)
  const short = (x) => x.id && !hashy(x.id) ? '#' + x.id : x.localName + ([...(x.classList || [])].filter((c) => !hashy(c) && c.length > 2).slice(0, 1).map((c) => '.' + c).join(''))
  let layer = top
  while (layer.parentElement && layer.parentElement !== document.body && !layer.parentElement.contains(e)) layer = layer.parentElement
  const name = layer.getAttribute('aria-label') || (layer.getAttribute('aria-labelledby') && document.getElementById(layer.getAttribute('aria-labelledby'))?.innerText)
  let next = 0
  for (const x of document.querySelectorAll('[data-mg]')) next = Math.max(next, +x.getAttribute('data-mg') || 0)
  const ref = (x) => { if (!x.hasAttribute('data-mg')) x.setAttribute('data-mg', ++next); return '@' + x.getAttribute('data-mg') }
  const SEL = 'button, [role=button], input[type=button], input[type=submit], a[href], [role=link], [role=menuitem], [role=tab], [role=checkbox], [role=switch], summary'
  const found = []
  const walk = (root) => { for (const x of root.querySelectorAll('*')) { if (x.matches(SEL)) found.push(x); if (x.shadowRoot) walk(x.shadowRoot) } }
  if (layer.matches(SEL)) found.push(layer)
  walk(layer); if (layer.shadowRoot) walk(layer.shadowRoot)
  const seen = (x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !off(r) && (!x.checkVisibility || x.checkVisibility({ visibilityProperty: true, opacityProperty: true })) }
  const label = (x) => clean(x.getAttribute('aria-label') || x.innerText || moktValue(x) || x.title || (x.getRootNode().host && x.getRootNode().host.innerText) || '', 40)
  const btn = (x) => !x.matches('a[href], [role=link]')
  let over = layer.matches('dialog, [role=dialog], [role=alertdialog], [aria-modal=true]')
  for (let x = top; x && !over; x = x === layer ? null : x.parentElement) over = /fixed|sticky/.test(getComputedStyle(x).position)
  const picked = !over ? [] : found.filter((x) => seen(x) && label(x)).sort((p, q) => btn(q) - btn(p)).slice(0, 5)
  const list = picked.map((x) => (x.getRootNode() === document ? ref(x) + ' ' : '') + '«' + label(x) + '»')
  if (picked.some((x) => x.getRootNode() !== document)) list.push('(no @N: in shadow DOM, click with eval)')
  window.__mgCovered = o.i
  const what = /^\[data-mg="(\d+)"\]$/.exec(o.sel) ? '@' + /\d+/.exec(o.sel)[0] : o.sel === '[data-mg-pick]' ? '«' + label(e) + '»' : o.sel
  const frame = top.localName === 'iframe' ? top : layer.querySelector('iframe')
  let host = ''; try { host = frame ? new URL(frame.src, location.href).host : '' } catch (_e) {  }
  if (frame && !list.length) throw new Error(mark + what + ' is covered by ' + short(layer) + (name ? ' «' + clean(name, 40) + '»' : '') + ' with an iframe' + (host ? ' from ' + host : '')
    + ': its controls are not reachable by @N. A person can answer it in the browser, or {"key":"Escape"}')
  throw new Error(mark + what + ' is covered by ' + short(layer) + (name ? ' «' + clean(name, 40) + '»' : '')
    + (list.length ? ' · its controls: ' + list.join(' · ') + '. Click one of them first, then repeat' : over ? '. Close it first (Escape or its close control), then repeat' : '. Scroll or pick another target (outline)'))

  function listen(el) {
    const h = window.__mgHit = { el, sel: o.sel, got: false, by: null, n: 0 }
    const f = (ev) => {
      const p = ev.composedPath(); h.n++
      if (p.includes(h.el) || p.some((x) => x.matches && (x.matches(h.sel) || [...(h.el.labels || [])].includes(x)))) h.got = true
      else if (!h.by) h.by = p[0]
    }
    const types = ['pointerdown', 'mousedown', 'click']
    for (const t of types) addEventListener(t, f, true)
    h.off = () => { for (const t of types) removeEventListener(t, f, true) }
  }
}

function pageCoverReached(o, mark) {
  const h = window.__mgHit
  if (!h) return
  h.off(); window.__mgHit = null
  if (h.got) return
  const x = h.by
  const who = !x ? 'nothing on the page' : x.nodeType === 1 ? x.localName + (x.id ? '#' + x.id : x.classList && x.classList[0] ? '.' + x.classList[0] : '') : 'window'
  throw new Error(mark + o.i + ': the click went to ' + who + ', not the target')
}

const { SECRET_JS } = require('./secret.js')
module.exports = { COVERED, MISSED, pageCoverCheck: { toString: () => '(o, mark) => { ' + SECRET_JS + '\nreturn (' + pageCoverCheck + ')(o, mark) }' }, pageCoverReached }
