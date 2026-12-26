
function pageStateTargets(o) {
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' }
  let next = 0
  for (const x of document.querySelectorAll('[data-mg]')) next = Math.max(next, +x.getAttribute('data-mg') || 0)
  const ref = (e) => { if (!e.hasAttribute('data-mg')) e.setAttribute('data-mg', ++next); return '@' + e.getAttribute('data-mg') }
  if (!window.__mgStateGuard) { window.__mgStateGuard = (ev) => { if (ev.target.closest && ev.target.closest('a[href]')) { ev.preventDefault(); ev.stopImmediatePropagation() } }; addEventListener('click', window.__mgStateGuard, true) }
  const all = [...document.querySelectorAll('[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded],[role=tab]:not([aria-selected=true]),summary')]
    .filter((e) => vis(e) && !e.closest('a[href]') && !e.disabled && e.getAttribute('aria-disabled') !== 'true')
  const name = (e) => (e.getAttribute('aria-label') || e.innerText || e.title || '').replace(/\s+/g, ' ').trim().slice(0, 60)
  const dots = [...document.querySelectorAll('svg')].filter((s) => vis(s) && s.getBoundingClientRect().width >= 200).map((s) => {
    const p = [...s.querySelectorAll('[aria-label],[tabindex]')].filter((e) => vis(e) && !e.closest('[aria-hidden=true]')); return p.length > 2 ? p[Math.floor(p.length / 2)] : null }).filter(Boolean).slice(0, 8)
  return { total: all.length, hovers: dots.map((e) => ({ ref: ref(e), name: 'chart ' + (name(e) || 'point'), kind: 'hover' })), targets: all.slice(0, o.max).map((e) => ({ ref: ref(e), name: name(e) || e.tagName.toLowerCase(), kind: e.getAttribute('role') === 'tab' ? 'tab' : 'open' })) }
}

function pageStateMark() {
  const at = (e) => { const own = /^(passwords|tokens)$/.test(moktSecret(e)); let s = ''; for (const a of e.attributes) if (!/^data-(mg|mokt|base-ui-inert)/.test(a.name) && !(own && a.name === 'value')) s += a.name + '=' + JSON.stringify(a.value) + ' '; return s }
  const all = [...document.body.querySelectorAll('*')].filter((e) => !/^mg-probe/.test(e.id)), ids = new Map(), P = new Map([[document.body, 'body']]), nth = new Map()
  for (const e of all) if (e.id) ids.set(e.id, (ids.get(e.id) || 0) + 1)
  for (const e of all) {
    const u = e.parentElement; if (!nth.has(u)) nth.set(u, {})
    const n = nth.get(u); n[e.localName] = (n[e.localName] || 0) + 1
    P.set(e, e.id && ids.get(e.id) === 1 ? '#' + CSS.escape(e.id) : (P.get(u) || 'body') + ' > ' + CSS.escape(e.localName) + ':nth-of-type(' + n[e.localName] + ')')
  }
  window.__mgState = new Map(all.map((e) => [e, { a: at(e), p: P.get(e), u: e.parentElement, t: e.childElementCount ? null : e.textContent }]))
  window.__mgStateUrl = location.href
  return window.__mgState.size
}

function pageStateDiff(o) {
  o = o || {}
  const at = (e) => { const own = /^(passwords|tokens)$/.test(moktSecret(e)); let s = ''; for (const a of e.attributes) if (!/^data-(mg|mokt|base-ui-inert)/.test(a.name) && !(own && a.name === 'value')) s += a.name + '=' + JSON.stringify(a.value) + ' '; return s }
  const before = window.__mgState || new Map()
  const sel = (e) => {
    if (before.has(e)) return before.get(e).p
    const p = []
    for (; e && e !== document.body && e.nodeType === 1; e = e.parentElement) {
      if (e.id && document.querySelectorAll('#' + CSS.escape(e.id)).length === 1) { p.unshift('#' + CSS.escape(e.id)); return p.join(' > ') }
      p.unshift(e.localName + ':nth-of-type(' + (1 + (() => { let n = 0, x = e; while ((x = x.previousElementSibling)) if (x.localName === e.localName) n++; return n })()) + ')')
    }
    return ['body', ...p].join(' > ')
  }
  const clean = (e) => {
    const c = e.cloneNode(true); moktCleanCopy(e, c)
    for (const x of c.querySelectorAll('script,noscript')) x.remove()
    for (const x of [c, ...c.querySelectorAll('*')]) for (const a of [...x.attributes]) if (/^data-(mg|mokt)/.test(a.name)) x.removeAttribute(a.name); else if (/^(href|src|poster|action)$/.test(a.name) && !/^(#|data:|blob:|javascript:|mailto:|tel:|$)/.test(a.value)) try { x.setAttribute(a.name, new URL(a.value, document.baseURI).href) } catch (_e) {  }
    return c.outerHTML
  }
  const now = [...document.body.querySelectorAll('*')].filter((e) => !/^mg-probe/.test(e.id) && !/^(SCRIPT|STYLE|LINK)$/.test(e.tagName))
  const fresh = now.filter((e) => !before.has(e)), set = new Set(fresh), top = fresh.filter((e) => !set.has(e.parentElement))
  const rect = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round) }
  const box = (root) => [root, ...root.querySelectorAll('*')].find((e) => { const r = e.getBoundingClientRect(), p = getComputedStyle(e).position; return (p === 'absolute' || p === 'fixed') && r.width > 8 && r.height > 8 && !(r.width >= innerWidth * 0.95 && r.height >= innerHeight * 0.95) })
  const next = (e) => { while ((e = e.nextElementSibling)) if (before.has(e)) return before.get(e).p }
  const added = top.map((e) => { const b = box(e); return { into: sel(e.parentElement), before: next(e), at: rect(e), box: b && rect(b), html: clean(e) } }).filter((x) => x.html.length < 400000 && !/^<span[^>]*(data-base-ui-focus-guard|aria-owns)[^>]*><\/span>$/.test(x.html))
  const drift = o.svg ? new Set() : new Set(now.filter((e) => e.ownerSVGElement && before.has(e) && before.get(e).a !== at(e)))
  const changed = []
  for (const e of now) { const b = before.get(e); if (b === undefined) continue; const n = at(e), text = b.t !== null && !e.childElementCount && e.textContent !== b.t && e.textContent.length < 5000 ? [b.t, e.textContent] : undefined; if ((b.a !== n || text) && !(e.ownerSVGElement && drift.size > 12)) changed.push({ el: b.p, from: b.a.trim(), to: n.trim(), text }) }
  const gone = [...before].filter(([e, b]) => !e.isConnected && (!b.u || b.u.isConnected) && !/^(SCRIPT|STYLE|LINK)$/.test(e.tagName)).map(([, b]) => b.p)
  const btn = o.on ? document.querySelector(o.on) : null
  return { on: btn ? sel(btn) : undefined, rect: btn ? rect(btn) : undefined, added, gone: gone.length ? gone.slice(0, 80) : undefined, changed: changed.slice(0, 200), changedTotal: changed.length, svgSkipped: drift.size > 12 ? drift.size : undefined, removed: [...before.keys()].filter((e) => !e.isConnected).length, url: location.href !== window.__mgStateUrl ? location.href : undefined }
}
async function pageStateQuiet(o) {
  const t0 = Date.now(); let last = t0
  const w = new MutationObserver((l) => { if (l.some((m) => !(m.target.ownerSVGElement || m.target.localName === 'svg'))) last = Date.now() })
  w.observe(document.body, { subtree: true, attributes: true, childList: true })
  while (Date.now() - t0 < o.max && (Date.now() - t0 < o.min || Date.now() - last < 150)) await new Promise((r) => setTimeout(r, 40))
  w.disconnect(); return Date.now() - t0
}
function pageStateDone() { if (window.__mgStateGuard) removeEventListener('click', window.__mgStateGuard, true); delete window.__mgStateGuard; delete window.__mgState; delete window.__mgStateUrl; return true }

async function pageSource() {
  const abs = (u, base) => { try { return /^(data:|blob:|#|javascript:|mailto:|tel:|$)/.test(u) ? u : new URL(u, base).href } catch (_e) { return u } }
  const css = []
  for (const n of document.querySelectorAll('link[rel~=stylesheet],style')) {
    if (/^mg-probe/.test(n.id) || (n.media && !matchMedia(n.media).matches && !/\(/.test(n.media) && n.media === 'print')) continue
    const base = n.href || document.baseURI
    let text = ''
    try { if (n.href) text = await (await fetch(n.href, { signal: AbortSignal.timeout(8000) })).text(); else text = n.textContent } catch (_e) {  }
    if (!text.trim()) try { text = [...n.sheet.cssRules].map((r) => r.cssText).join('\n') } catch (_e) { css.push({ from: n.href || 'style', failed: true }); continue }
    css.push({ from: n.href || 'inline style', media: n.media || undefined, text: text.replace(/url\(\s*(["']?)(.*?)\1\s*\)/g, (_m, q, u) => 'url(' + q + abs(u, base) + q + ')') })
  }
  const used = new Set(performance.getEntriesByType('resource').map((r) => r.name)), fonts = []
  const urls = new Set(css.flatMap((c) => [...(c.text || '').matchAll(/url\((["']?)([^"')]+\.(?:woff2?|ttf|otf)(?:[?#][^"')]*)?)\1\)/gi)].map((m) => m[2])))
  for (const u of urls) {
    if (!used.has(u.split('#')[0]) || fonts.length >= 40) continue
    try {
      const b = new Uint8Array(await (await fetch(u, { signal: AbortSignal.timeout(8000) })).arrayBuffer())
      let bin = ''; for (let i = 0; i < b.length; i += 32768) bin += String.fromCharCode(...b.subarray(i, i + 32768))
      fonts.push({ url: u, b64: btoa(bin) })
    } catch (_e) { fonts.push({ url: u, failed: true }) }
  }
  let adopted = ''
  try { adopted = [...document.adoptedStyleSheets].flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join('\n') } catch (_e) {  }
  if (adopted) css.push({ from: 'adoptedStyleSheets', text: adopted })
  const root = document.documentElement.cloneNode(true); moktCleanCopy(document.documentElement, root)
  for (const x of root.querySelectorAll('meta[name]')) if (/csrf|xsrf|token/i.test(x.name)) x.setAttribute('content', '')
  for (const x of root.querySelectorAll('script,noscript,link[rel~=stylesheet],style,link[rel=preload],link[rel=modulepreload],link[rel=prefetch],#mg-probe-css,#mg-probe-rest')) x.remove()
  for (const x of [root, ...root.querySelectorAll('*')]) for (const a of [...x.attributes]) {
    if (/^data-(mg|mokt)/.test(a.name) || /^on/.test(a.name)) x.removeAttribute(a.name)
    else if (/^(src|href|poster|action)$/.test(a.name)) x.setAttribute(a.name, abs(a.value, document.baseURI))
    else if (a.name === 'srcset') x.setAttribute('srcset', a.value.split(/,\s+/).map((p) => { const [u, ...r] = p.trim().split(/\s+/); return [abs(u, document.baseURI), ...r].join(' ') }).join(', '))
  }
  const live = [...document.querySelectorAll('canvas')], copy = [...root.querySelectorAll('canvas')], pics = []
  live.forEach((c, i) => {
    const k = copy[i], r = c.getBoundingClientRect(), cs = getComputedStyle(c); if (!k) return
    let src = ''
    try { const b = document.createElement('canvas'); b.width = c.width; b.height = c.height; src = c.toDataURL(); if (src === b.toDataURL()) src = '' } catch (_e) { src = '' }
    if (!src) { pics.push({ blank: true, w: Math.round(r.width), h: Math.round(r.height) }); return }
    const n = 'canvas/' + String(i + 1).padStart(2, '0') + '.png', img = document.createElement('img')
    for (const a of k.attributes) if (!/^(width|height)$/.test(a.name)) img.setAttribute(a.name, a.value)
    img.setAttribute('src', n); img.setAttribute('data-was', 'canvas'); if (!img.hasAttribute('alt')) img.setAttribute('alt', '')
    if (!img.style.width) img.style.width = (c.offsetWidth || Math.round(r.width)) + 'px'
    if (!img.style.height) img.style.height = (c.offsetHeight || Math.round(r.height)) + 'px'
    for (const p of ['max-width', 'max-height']) img.style.setProperty(p, cs.getPropertyValue(p))
    k.replaceWith(img); pics.push({ file: n, b64: src.split(',')[1] })
  })
  return { html: '<!DOCTYPE html>\n' + root.outerHTML, css, pics, fonts, canvases: document.querySelectorAll('canvas').length, videos: document.querySelectorAll('video').length, scroll: document.documentElement.scrollHeight }
}

function canvasRules(css) {
  return css.replace(/[^{};]*\{/g, (sel) => (/^\s*@/.test(sel) ? sel : sel.replace(/(^|[\s>+~,(}])canvas(?![\w-])/gi, '$1:is(canvas, img:where([data-was="canvas"]))')))
}

const { withSecret } = require('./secret.js')
module.exports = { canvasRules, pageStateTargets, pageStateMark: withSecret(pageStateMark), pageStateDiff: withSecret(pageStateDiff), pageStateQuiet, pageStateDone, pageSource: withSecret(pageSource) }
