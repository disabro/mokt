'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')

const { safeHtml, safeCss, safeBlock, inScript } = require('./safe-html.js')
const PER_FILE = 4e6, TOTAL = 20e6

const MIME = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', ico: 'image/x-icon' }
const mimeOf = (url, type) => (type && !/octet-stream|text\/plain/.test(type) && /^[\w.+-]+\/[\w.+-]+$/.test(type.split(';')[0].trim()) ? type.split(';')[0].trim()
  : MIME[(/\.([a-z0-9]+)(?:[?#]|$)/i.exec(url) || [])[1]?.toLowerCase()] || 'application/octet-stream')

async function fetchAll(urls, fetcher) {
  const got = new Map(), skipped = []
  let total = 0
  for (const u of urls) {
    try {
      const r = await fetcher(u)
      if (!r || !r.buf) { skipped.push(u); continue }
      if (r.buf.length > PER_FILE || total + r.buf.length > TOTAL) { skipped.push(u + ' (too big)'); continue }
      total += r.buf.length
      got.set(u, 'data:' + mimeOf(u, r.type) + ';base64,' + r.buf.toString('base64'))
    } catch (_e) { skipped.push(u) }
  }
  return { got, skipped, bytes: total }
}

const defaultFetch = async (u) => {
  const res = await fetch(u, { signal: AbortSignal.timeout(15000) })
  if (!res.ok) return null
  return { buf: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') }
}

const cssUrls = (css) => [...css.matchAll(/url\(\s*(['"]?)(https?:[^'")]+)\1\s*\)/g)].map((m) => m[2])
function bestSrc(srcset) {
  const items = srcset.split(',').map((s) => s.trim().split(/\s+/)).filter((x) => x[0])
  const w = (x) => parseFloat(x[1]) || 1
  return items.sort((a, b) => w(b) - w(a))[0]?.[0]
}

function markIds(o) {
  let n = window.__mgSid || 0
  for (const root of document.querySelectorAll(o.select)) for (const e of [root, ...root.querySelectorAll('*')]) if (!e.hasAttribute('data-msid')) e.setAttribute('data-msid', String(++n))
  window.__mgSid = n
  return n
}
function unmarkIds() { for (const e of document.querySelectorAll('[data-msid]')) e.removeAttribute('data-msid'); delete window.__mgSid; return true }

function skeleton(o) {
  for (const e of document.querySelectorAll('[data-mskel]')) e.removeAttribute('data-mskel')
  let root
  if (o.root) root = document.querySelector(o.root)
  else {
    const seen = (x) => { const q = x.getBoundingClientRect(); return Math.max(0, Math.min(q.right, innerWidth) - Math.max(q.left, 0)) * Math.max(0, Math.min(q.bottom, innerHeight) - Math.max(q.top, 0)) }
    const all = [...document.querySelectorAll(o.select)]
    root = all.length > 1 ? all.reduce((p, q) => (seen(q) > seen(p) ? q : p)) : all[0]
  }
  if (!root) return null
  let k = 0
  const skip = /^(SCRIPT|STYLE|TEMPLATE|MOKT-BAR|MOKT-PART|NOSCRIPT)$/
  const walk = (e) => {
    e.setAttribute('data-mskel', String(++k))
    if (o.attr && o.fill && !e.getAttribute(o.attr)) e.setAttribute(o.attr, 'n' + k)
    const t = e.childElementCount ? '' : e.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)
    return { k, id: o.attr ? e.getAttribute(o.attr) : null, key: e.tagName.toLowerCase() + '.' + (e.classList[0] || ''), t, kids: [...e.children].filter((c) => !skip.test(c.tagName)).map(walk) }
  }
  return walk(root)
}
function align(a, b, out = new Map(), top = true) {
  if (!a || !b || (!top && a.key !== b.key)) return out
  out.set(a.k, b.id)
  const A = a.kids, B = b.kids, L = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0))
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i].key === B[j].key ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  for (let i = 0, j = 0; i < A.length && j < B.length;) {
    if (A[i].key === B[j].key) { align(A[i], B[j], out, false); i++; j++ } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++
  }
  return out
}
function tree() {
  for (const e of document.querySelectorAll('[data-mskel]')) e.removeAttribute('data-mskel')
  let k = 0
  const skip = /^(SCRIPT|STYLE|TEMPLATE|MOKT-BAR|MOKT-PART|NOSCRIPT)$/
  const walk = (e) => {
    e.setAttribute('data-mskel', String(++k))
    const t = [...e.childNodes].filter((x) => x.nodeType === 3).map((x) => x.data).join(' ').replace(/\s+/g, ' ').trim().slice(0, 60)
    return { k: String(k), id: e.getAttribute('data-mokt-id'), root: e.hasAttribute('data-mokt-snippet') && e !== document.documentElement, tag: e.localName, cls: [...e.classList].filter((c) => !/^mokt-/.test(c)).join(' '), t, kids: [...e.children].filter((c) => !skip.test(c.tagName)).map(walk) }
  }
  if (!document.querySelector('.mg-extract')) document.body.classList.add('mg-extract')
  return walk(document.querySelector('.mg-extract'))
}
function applyIds(o) {
  for (const e of document.querySelectorAll('[data-mskel]')) { const v = o.map[e.getAttribute('data-mskel')]; if (v) e.setAttribute(o.attr, v); if (!o.keep) e.removeAttribute('data-mskel') }
  return true
}
function idsInfo(o) {
  const box = document.querySelector(o.box)
  if (!box) return null
  const sel = {}, label = {}, leaf = {}, parent = {}
  const name = (e) => { const t = e.childElementCount ? '' : e.textContent.trim().replace(/\s+/g, ' ').slice(0, 24); return e.tagName.toLowerCase() + (e.classList[0] ? '.' + e.classList[0] : '') + (t ? ' «' + t + '»' : '') }
  const all = [...(box.matches('[' + o.attr + ']') ? [box] : []), ...box.querySelectorAll('[' + o.attr + ']')]
  for (const e of all) {
    const i = e.getAttribute(o.attr); sel[i] = '[' + o.attr + '="' + i + '"]'; label[i] = name(e); leaf[i] = ![...e.children].some((c) => c.tagName !== 'MOKT-PART')
    const p = e.parentElement && e.parentElement.closest('[' + o.attr + ']'); if (p && box.contains(p)) parent[i] = p.getAttribute(o.attr)
  }
  const wraps = new Set([box])
  for (let e = all[0] && all[0].parentElement; e && e !== box && box.contains(e); e = e.parentElement) if (e.style.display === 'contents' && all.every((x) => e.contains(x))) wraps.add(e)
  const added = [...box.querySelectorAll('*')].filter((e) => !e.hasAttribute(o.attr) && !wraps.has(e) && !/^(SCRIPT|STYLE|TEMPLATE|MOKT-BAR|MOKT-PART)$/.test(e.tagName)
    && (wraps.has(e.parentElement) || e.parentElement.hasAttribute(o.attr)))
    .map((e) => { const p = e.previousElementSibling, q = e.parentElement.getAttribute(o.attr); return { text: name(e), after: p && p.getAttribute(o.attr), in: q } })
  return { sel, label, leaf, parent, added }
}

function cleanHtml(html, base) {
  const abs = (u) => { try { return new URL(u, base).href } catch (_e) { return u } }
  let n = 0
  const marked = /\sdata-msid="/.test(html)
  let out = safeHtml(html)
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<(iframe|object|embed)\b[\s\S]*?(<\/\1>|\/?>)/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(\shref\s*=\s*)("|')\s*javascript:[^"']*\2/gi, '$1$2#$2')
    .replace(/(\s(?:src|poster|href|xlink:href)\s*=\s*)("|')([^"']*)\2/gi, (m, a, q, v) => (/^(data:|#|mailto:|tel:)/i.test(v) || !v ? m : a + q + abs(v) + q))
    .replace(/(\ssrcset\s*=\s*)("|')([^"']*)\2/gi, (m, a, q, v) => { const b = bestSrc(v); return b ? ' data-mokt-srcset=' + q + abs(b) + q : '' })
  if (marked) out = out.replace(/\sdata-msid="(\d+)"/g, ' data-mokt-id="$1"')
  else out = out.replace(/<([a-zA-Z][\w-]*)(?=[\s/>])/g, (m, tag) => (/^(br|wbr)$/i.test(tag) ? m : m + ' data-mokt-id="' + (++n) + '"'))
  out = out.replace(/<img\b[^>]*>/gi, (tag) => {
    const s = /data-mokt-srcset=("|')([^"']*)\1/.exec(tag)
    if (!s) return tag
    const t = tag.replace(/\sdata-mokt-srcset=("|')[^"']*\1/, '')
    return /\ssrc\s*=/.test(t) ? t.replace(/(\ssrc\s*=\s*)("|')[^"']*\2/, (m, a, q) => a + q + s[2] + q) : t.replace(/^<img/i, () => '<img src="' + s[2] + '"')
  })
  return { html: out, elements: new Set([...out.matchAll(/data-mokt-id="(\d+)"/g)].map((m) => m[1])).size }
}

function rules(css) {
  const out = []
  let i = 0
  while (i < css.length) {
    const open = css.indexOf('{', i)
    if (open < 0) break
    let depth = 1, j = open + 1
    for (; j < css.length && depth; j++) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; else if (css[j] === '"' || css[j] === "'") { const q = css[j]; j++; while (j < css.length && css[j] !== q) { if (css[j] === '\\') j++; j++ } } }
    const head = css.slice(i, open).trim()
    out.push({ head, body: css.slice(open + 1, j - 1), text: css.slice(i, j).trim() })
    i = j
  }
  return out
}
function unionCss(base, more) {
  const have = new Set(rules(base).map((r) => r.text))
  const add = []
  for (const css of more) for (const r of rules(css)) if (!have.has(r.text)) { have.add(r.text); add.push(r.text) }
  return add.length ? base + '\n\n/* only in other states */\n' + add.join('\n') : base
}
const FORCE = { hover: /:hover\b/g, focus: /:focus(-visible|-within)?\b/g, active: /:active\b/g }
function splitTop(head) {
  const out = ['']; let depth = 0
  for (const c of head) { if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--; if (c === ',' && !depth) out.push(''); else out[out.length - 1] += c }
  return out.map((s) => s.trim())
}
function forceCss(css, kinds) {
  if (!kinds.length) return ''
  const out = []
  for (const r of rules(css)) {
    if (/^@(media|supports|container|layer)\b/.test(r.head)) { const inner = forceCss(r.body, kinds); if (inner) out.push(r.head + ' {\n' + inner + '\n}') ; continue }
    if (r.head.startsWith('@')) continue
    if (r.body.includes('{') && !kinds.some((k) => r.head.search(FORCE[k]) >= 0)) { const inner = forceCss(r.body.replace(/^[^{}]*;/, '').replace(/\}[^{}]*;/g, '}'), kinds); if (inner) out.push(r.head + ' {\n' + inner + '\n}'); continue }
    const sels = splitTop(r.head).filter((s) => kinds.some((k) => FORCE[k].test(s) && !(FORCE[k].lastIndex = 0)))
    if (!sels.length) continue
    out.push(sels.map((s) => kinds.reduce((x, k) => x.replace(FORCE[k], '.mokt-' + k), s)).join(', ') + ' {' + r.body + '}')
  }
  return out.join('\n')
}

function barScript(states, note, bar = true) {
  return '<script>\n(() => {\n'
    + '  const S = ' + inScript(states) + ', NOTE = ' + inScript(note) + '\n'
    + '  const box = document.querySelector(".mg-extract"), nodes = new Map([[S[0].name, [...box.childNodes]]])\n'
    + '  let now = S[0].name\n'
    + '  const slug = (s) => s.toLowerCase().replace(/\\W+/g, "-")\n'
    + '  function set(name) {\n'
    + '    const st = S.find((x) => slug(x.name) === slug(name)) || S[0]\n'
    + '    const tpl = st.template && document.querySelector(\'template[data-mokt-state="\' + st.name + \'"]\')\n'
    + '    const key = tpl ? st.name : S[0].name\n'
    + '    if (!nodes.has(key)) nodes.set(key, [...document.adoptNode(tpl.content).childNodes])\n'
    + '    if (key !== now) { box.replaceChildren(...nodes.get(key)); now = key }\n'
    + '    for (const e of box.querySelectorAll(".mokt-hover,.mokt-focus,.mokt-active")) e.classList.remove("mokt-hover", "mokt-focus", "mokt-active")\n'
    + '    if (st.force) for (const e of box.querySelectorAll(st.select)) e.classList.add("mokt-" + st.force)\n'
    + '    if (window.__moktFill) window.__moktFill(box)\n'
    + (bar ? '    for (const b of chips) b.toggleAttribute("data-on", b.textContent === st.name)\n' : '')
    + '    document.documentElement.setAttribute("data-mokt-state", st.name)\n'
    + '  }\n'
    + (bar ? '  const host = document.createElement("mokt-bar"), sh = host.attachShadow({ mode: "open" })\n'
    + '  sh.innerHTML = "<style>:host{position:fixed;top:8px;right:8px;z-index:2147483647;font:12px/1 -apple-system,system-ui,sans-serif}'
    + 'div{display:flex;gap:2px;padding:3px;background:rgba(30,30,30,.85);border-radius:999px;align-items:center}'
    + 'button{all:unset;cursor:pointer;color:#ccc;padding:5px 9px;border-radius:999px}button[data-on]{background:#6080ff;color:#fff}'
    + 'p{margin:6px 0 0;max-width:280px;padding:8px 10px;background:rgba(30,30,30,.92);color:#ddd;border-radius:8px;line-height:1.4}</style><div></div>"\n'
    + '  const row = sh.querySelector("div"), chips = []\n'
    + '  if (S.length > 1) for (const st of S) { const b = document.createElement("button"); b.textContent = st.name; b.addEventListener("click", () => { location.hash = slug(st.name) }); row.append(b); chips.push(b) }\n'
    + '  const i = document.createElement("button"); i.textContent = "ⓘ"; i.title = "About this file"; row.append(i)\n'
    + '  i.addEventListener("click", () => { const p = sh.querySelector("p"); if (p) p.remove(); else { const q = document.createElement("p"); q.textContent = NOTE; sh.append(q) } })\n'
    + '  document.body.append(host)\n' : '')
    + '  addEventListener("hashchange", () => set(location.hash.slice(1)))\n'
    + '  set(location.hash.slice(1))\n'
    + '})()\n</script>\n'
}

const spriteSvg = (list) => (list.length ? '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true">\n' + list.join('\n') + '\n</svg>\n' : '')
const spriteOf = (r) => spriteSvg(Object.values(r.sprite || {}).map((x) => cleanHtml(x, r.url).html))
async function build(r, opt = {}) {
  r = safeBlock({ ...r })
  const when = opt.date || new Date()
  const id = crypto.randomBytes(4).toString('hex')
  const snap = (opt.states || []).filter((s) => s.html)
  const forced = (opt.states || []).filter((s) => s.force)
  const parts = [r.html, ...snap.map((s) => s.html)].map((h) => cleanHtml(h, r.url))
  let htmls = parts.map((p) => p.html.replace(/ data-mokt-id="/, ' data-mokt-snippet="' + id + '"$&'))
  const elements = parts[0].elements
  const EMBED = { img: ['src'], input: ['src'], video: ['poster'], use: ['href', 'xlink:href'], image: ['href', 'xlink:href'] }
  const eachRes = (html, fn) => html.replace(/<(img|input|video|use|image)\b[^>]*>/gi, (tag, name) => tag.replace(
    /(\s)(src|poster|href|xlink:href)(\s*=\s*)("|')(https?:[^"']+)\4/gi,
    (m, sp, attr, eq, q, u) => (EMBED[name.toLowerCase()].includes(attr.toLowerCase()) ? fn(m, sp, attr, eq, q, u) : m)))
  const htmlUrls = []
  const inStyles = (h, fn) => h.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, a, css, z) => a + fn(css) + z)
  for (const h of htmls) inStyles(h, (css) => { htmlUrls.push(...cssUrls(css)); return css })
  for (const h of htmls) eachRes(h, (m, sp, attr, eq, q, u) => { htmlUrls.push(u); return m })
  const allCss = safeCss(unionCss(r.css, snap.map((s) => s.css || '')))
  const faces = [], keep = []
  for (const x of rules(allCss)) { if (x.head !== '@font-face') keep.push(x.text); else { const f = oneFile(x.text); if (!faces.includes(f)) faces.push(f) } }
  let css = keep.join('\n')
  const kinds = [...new Set(forced.map((s) => s.force))]
  const forcedCss = forceCss(css, kinds)
  const bar = opt.switcher !== false && !!(opt.states || []).length
  if (forcedCss) css += '\n\n/* states without the mouse: .mokt-hover, .mokt-focus, .mokt-active' + (bar ? ' (switcher at the top right)' : '') + ' */\n' + forcedCss
  const urls = [...new Set([...cssUrls(css), ...cssUrls(faces.join('\n')), ...htmlUrls.map((u) => u.split('#')[0])])]
  const res = await fetchAll(urls, opt.fetcher || defaultFetch)
  const key = new Map(); let k = 0
  const varOf = (u) => { if (!key.has(u)) key.set(u, '--mokt-r' + (++k)); return key.get(u) }
  css = css.replace(/url\(\s*(['"]?)(https?:[^'")]+)\1\s*\)/g, (m, q, u) => (res.got.has(u) ? 'var(' + varOf(u) + ')' : m))
  htmls = htmls.map((h) => inStyles(h, (x) => x.replace(/url\(\s*(['"]?)(https?:[^'")]+)\1\s*\)/g, (m, q, u) => (res.got.has(u) ? 'var(' + varOf(u) + ')' : m))))
  const fontCss = faces.join('\n').replace(/url\(\s*(['"]?)(https?:[^'")]+)\1\s*\)/g, (m, q, u) => (res.got.has(u) ? 'url("' + res.got.get(u) + '")' : m))
  const imgKey = new Map(); let j = 0
  const symbols = new Map()
  const symbolOf = (bare, frag) => {
    const data = res.got.get(bare), sk = bare + '#' + frag
    if (symbols.has(sk)) return symbols.get(sk)
    let found = null
    if (data && data.startsWith('data:image/svg+xml;base64,')) {
      const svg = Buffer.from(data.slice(26), 'base64').toString('utf8')
      const m = new RegExp('<symbol\\b[^>]*\\bid=("|\')' + frag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\1[\\s\\S]*?</symbol>').exec(svg)
      if (m) found = { id: 'mokt-' + (symbols.size + 1) + '-' + frag.replace(/[^\w-]/g, ''), text: m[0] }
    }
    symbols.set(sk, found)
    return found
  }
  htmls = htmls.map((h) => eachRes(h, (m, sp, attr, eq, q, u) => {
    const bare = u.split('#')[0], frag = u.slice(bare.length)
    if (!res.got.has(bare)) return m
    if (frag && /href/i.test(attr)) {
      const sym = symbolOf(bare, frag.slice(1))
      if (sym) return sp + attr + eq + q + '#' + sym.id + q
    }
    if (!imgKey.has(bare)) imgKey.set(bare, 'i' + (++j))
    return sp + 'data-mokt-res-' + (attr.toLowerCase() === 'xlink:href' ? 'xhref' : attr.toLowerCase()) + eq + q + imgKey.get(bare) + frag + q
  }))
  const host = (() => { try { return new URL(r.url).host } catch (_e) { return r.url } })()
  const day = when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const credit = opt.credit === false ? '' : ' Made with Mokt MCP.'
  const stateNames = ['Default', ...snap.map((s) => s.name), ...forced.map((s) => s.name)]
  const withStates = stateNames.length > 1
  const note = 'Snippet — a lightweight copy of one block from ' + host + ', ' + day + (withStates ? ', with its states' : '') + '.' + credit
  const passport = [
    '<!-- ' + note.replace(/^Snippet —/, 'Snippet:'),
    '     Edit the styles and the component below' + (snap.length ? ' (other states are <template> copies after it — change them too)' : '')
      + '; resources (fonts, images) are at the end of the file. Send the file back as is.',
    '     mokt-snippet ' + id + ' · from ' + r.url + ' · block ' + opt.select + ' · ' + elements + ' elements'
      + (withStates ? ' · states: ' + stateNames.join(', ') : '') + ' · ' + when.toISOString()
      + (res.skipped.length ? ' · not embedded: ' + res.skipped.length : '') + ' -->',
  ].join('\n')
  const resources = []
  if (key.size) resources.push(':root {\n' + [...key].map(([u, v]) => '  ' + v + ': url("' + res.got.get(u) + '");').join('\n') + '\n}')
  if (fontCss) resources.push(fontCss)
  const imgs = [...imgKey].map(([u, v]) => [v, res.got.get(u)])
  const syms = [...symbols.values()].filter(Boolean)
    .map((x) => safeHtml(x.text).replace(/(<symbol\b[^>]*\bid=)("|')[^"']*\2/, '$1$2' + x.id + '$2'))
    .concat(Object.values(Object.assign({}, ...snap.map((s) => s.sprite), r.sprite)).map((x) => cleanHtml(x, r.url).html))
  const barStates = [{ name: 'Default' }, ...snap.map((s) => ({ name: s.name, template: true })), ...forced.map((s) => ({ name: s.name, force: s.force, select: s.select }))]
  const doc = '<!doctype html>\n' + passport + '\n<html' + (r.htmlAttrs ? ' ' + r.htmlAttrs : '') + '>\n<meta charset="utf-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + esc(opt.name || 'snippet') + '</title>\n'
    + '<!-- ── Design: styles of the block ── -->\n<style>\n' + css + '\n</style>\n'
    + '<!-- ── Component ── -->\n<body' + (r.bodyAttrs ? ' ' + r.bodyAttrs : '') + '>\n<div class="mg-extract">' + htmls[0] + '</div>\n'
    + (snap.length ? '<!-- ── States: the same block in other states ── -->\n' + snap.map((s, i) => '<template data-mokt-state="' + esc(s.name) + '">' + htmls[i + 1] + '</template>\n').join('') : '')
    + '<!-- ── Resources: embedded fonts and images (no network)' + (bar ? ', state switcher' : '') + ' ── -->\n'
    + (resources.length ? '<style>\n' + resources.join('\n') + '\n</style>\n' : '')
    + spriteSvg(syms)
    + (imgs.length ? '<script>\n(() => { const R = ' + inScript(Object.fromEntries(imgs)) + '\n'
      + 'window.__moktFill = (root) => { for (const e of root.querySelectorAll("*")) if (e.shadowRoot) window.__moktFill(e.shadowRoot)\n'
      + ' for (const a of ["src", "poster", "href", "xhref"]) for (const e of root.querySelectorAll("[data-mokt-res-" + a + "]")) {\n'
      + '  const [k, f] = e.getAttribute("data-mokt-res-" + a).split("#"); const v = R[k] + (f ? "#" + f : "")\n'
      + '  if (a === "xhref") e.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", v); else e.setAttribute(a, v) } }\n'
      + 'window.__moktFill(document) })()\n</script>\n' : '')
    + (bar || withStates ? barScript(barStates, note, bar) : '')
  const dir = path.dirname(opt.file)
  fs.mkdirSync(dir, { recursive: true })
  const clean = doc.replace(/ data-mokt-id="\d+"/g, '')
  fs.writeFileSync(opt.file, clean)
  const home = path.join(opt.home || os.homedir(), '.mokt', 'snippets', id)
  fs.mkdirSync(home, { recursive: true })
  fs.writeFileSync(path.join(home, 'original.html'), doc)
  fs.writeFileSync(path.join(home, 'meta.json'), JSON.stringify({ id, url: r.url, select: opt.select, name: opt.name, date: when.toISOString(), file: opt.file, viewport: opt.viewport, elements, states: stateNames, stateDefs: opt.stateDefs || [], block: opt.block || undefined }, null, 1))
  return { id, file: opt.file, original: path.join(home, 'original.html'), elements, states: withStates ? stateNames : undefined, embedded: res.got.size, notEmbedded: res.skipped.length ? res.skipped.slice(0, 5) : undefined, resourceBytes: res.bytes, bytes: Buffer.byteLength(clean), design: clean.slice(0, clean.indexOf('<!-- ── Resources')).split('\n').length - 1 }
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])) }

const FONTS_MAX = 3e6
const one = (f) => cssUrls(f).find((u) => !/\.(eot|svg)([?#]|$)/i.test(u))
const oneFile = (f) => { const u = one(f); return u && !/url\(\s*["']?data:/i.test(f) ? f.replace(/(\bsrc\s*:\s*)([^;}]+)/, (m, a, v) => a + (v.match(/(?:url|local)\((?:"[^"]*"|'[^']*'|[^)"']*)\)(?:\s*(?:format|tech)\([^)]*\))*/g) || [v]).filter((x) => /^local/.test(x) || x.includes(u)).join(', ')) : f }
async function embedFonts(css, fetcher) {
  const faces = [], keep = []
  for (const x of rules(css)) (x.head === '@font-face' ? faces : keep).push(x.text)
  const urls = [...new Set(faces.map(one).filter(Boolean))]
  if (!urls.length) return null
  const got = new Map(); let total = 0
  const all = await Promise.all(urls.map(async (u) => { try { return [u, await (fetcher || defaultFetch)(u)] } catch (_e) { return [u, null] } }))
  for (const [u, res] of all) if (res && res.buf && total + res.buf.length <= FONTS_MAX) { total += res.buf.length; got.set(u, 'data:' + mimeOf(u, res.type) + ';base64,' + res.buf.toString('base64')) }
  if (!got.size) return { css, fonts: '', embedded: 0, linked: urls.length }
  return { css: keep.join('\n'), fonts: faces.map((f) => { const u = one(f); return got.has(u) ? f.split(u).join(got.get(u)) : f }).join('\n'), embedded: got.size, linked: urls.length - got.size, bytes: total }
}
module.exports = { embedFonts, spriteOf, build, cleanHtml, bestSrc, mimeOf, markIds, unmarkIds, rules, unionCss, forceCss, skeleton, tree, align, applyIds, idsInfo }
