
function pageUseMark() {
  const ATTR = 'data-mg-use'
  const mark = (u) => {
    const v = u.getAttribute('href') || u.getAttribute('xlink:href')
    if (!v || v[0] === '#') { u.removeAttribute(ATTR); return }
    const h = v.indexOf('#')
    try { u.setAttribute(ATTR, new URL(h < 0 ? v : v.slice(0, h), document.baseURI).href) } catch (_e) {  }
  }
  const walk = (root) => {
    let n = 0
    for (const u of root.querySelectorAll('use')) { mark(u); n++ }
    for (const e of root.querySelectorAll('*')) if (e.shadowRoot) n += walk(e.shadowRoot)
    return n
  }
  const n = walk(document)
  if (!window.__moktUseMo) {
    const mo = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'attributes') { if (m.target.localName === 'use' && m.attributeName !== ATTR) mark(m.target); continue }
        for (const e of m.addedNodes) {
          if (e.nodeType !== 1) continue
          if (e.localName === 'use') mark(e)
          else if (e.querySelectorAll) for (const u of e.querySelectorAll('use')) mark(u)
        }
      }
    })
    mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['href', 'xlink:href'] })
    window.__moktUseMo = mo
  }
  return n
}

function pageUseDone() {
  if (window.__moktUseMo) { window.__moktUseMo.disconnect(); delete window.__moktUseMo }
  const walk = (root) => {
    for (const u of root.querySelectorAll('[data-mg-use]')) u.removeAttribute('data-mg-use')
    for (const e of root.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot)
  }
  walk(document)
  return true
}

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const ID_RE = /(\sid\s*=\s*)(["'])([^"']*)\2/g
const idsOf = (text) => { const s = new Set(); text.replace(ID_RE, (m, p, q, id) => { s.add(id); return m }); return s }

function sprites(html) {
  const out = [], head = /<svg\b[^>]*\sdata-mokt-sprite="([^"]*)"[^>]*>/gi
  let m
  while ((m = head.exec(html))) {
    const tag = /<(\/?)svg\b[^>]*?(\/?)>/gi
    tag.lastIndex = m.index
    let depth = 0, end = -1, t
    while ((t = tag.exec(html))) {
      if (t[1]) { if (--depth === 0) { end = tag.lastIndex; break } } else if (!t[2]) depth++
    }
    if (end < 0) break
    out.push({ start: m.index, end, url: decode(m[1]) })
    head.lastIndex = end
  }
  return out
}

const HREF_RE = /(\s(?:xlink:)?href\s*=\s*)(["'])#([^"']*)\2/g
const renameHref = (text, map) => text.replace(HREF_RE, (m, p, q, id) => (map.has(id) ? p + q + '#' + map.get(id) + q : m))
function renameIn(text, map) {
  return renameHref(text
    .replace(ID_RE, (m, p, q, id) => (map.has(id) ? p + q + map.get(id) + q : m))
    .replace(/url\(\s*(&quot;|["']?)#([^"')\s&]+)\1\s*\)/g, (m, q, id) => (map.has(id) ? 'url(' + q + '#' + map.get(id) + q + ')' : m)), map)
}

function fixSpriteIds(html) {
  const sp = sprites(html)
  const marked = /\sdata-mg-use="/.test(html)
  const strip = (h) => h.replace(/\sdata-mg-use="[^"]*"/g, '')
  if (!sp.length) return { html: marked ? strip(html) : html, renamed: 0 }
  const ids = sp.map((s) => idsOf(html.slice(s.start, s.end)))
  let rest = '', at = 0
  for (const s of sp) { rest += html.slice(at, s.start); at = s.end }
  rest += html.slice(at)
  const outside = idsOf(rest)
  const maps = sp.map((s, i) => {
    const map = new Map()
    for (const id of ids[i]) if (outside.has(id) || ids.some((o, j) => j !== i && o.has(id))) map.set(id, 'mokt' + (i + 1) + '-' + id)
    return map
  })
  const clash = [...new Set(maps.flatMap((m) => [...m.keys()]))]
  if (!clash.length) return { html: marked ? strip(html) : html, renamed: 0 }
  if (!marked) return { html, renamed: 0, clash }
  const byUrl = new Map(sp.map((s, i) => [s.url, i]))
  const fixUse = (part) => part.replace(/<use\b[^>]*>/gi, (tag) => {
    const m = tag.match(/\sdata-mg-use="([^"]*)"/)
    if (!m) return tag
    const i = byUrl.get(decode(m[1]))
    return strip(i === undefined ? tag : renameHref(tag, maps[i]))
  })
  let out = '', pos = 0
  sp.forEach((s, i) => { out += fixUse(html.slice(pos, s.start)) + renameIn(html.slice(s.start, s.end), maps[i]); pos = s.end })
  out += fixUse(html.slice(pos))
  return { html: strip(out), renamed: maps.reduce((n, m) => n + m.size, 0), sprites: maps.filter((m) => m.size).length }
}

module.exports = { pageUseMark, pageUseDone, fixSpriteIds }
