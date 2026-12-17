
function pageSkeleton(o) {
  const root = o.select ? document.querySelector(o.select) : document.body
  if (!root) throw new Error('compare map: no "' + o.select + '" on this page — nothing compared; check select')
  const MAX = o.max || 250, SCAN = 4000
  const clip = (s, n = 64) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
  const ownText = (el) => { let t = ''; for (const n of el.childNodes) if (n.nodeType === 3) t += n.nodeValue; return clip(t) }
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return null
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || +cs.opacity === 0) return null
    return r
  }
  const ARIA = { link: 'link', button: 'button', tab: 'button', menuitem: 'button', switch: 'button', img: 'img', heading: 'heading',
    dialog: 'dialog', alertdialog: 'dialog', navigation: 'nav', banner: 'header', contentinfo: 'footer', main: 'main',
    checkbox: 'input', radio: 'input', textbox: 'input', combobox: 'input', searchbox: 'input', slider: 'input' }
  const roleOf = (el) => {
    const t = el.tagName.toLowerCase(), ar = el.getAttribute('role')
    if (ar && ARIA[ar]) return ARIA[ar]
    if (/^h[1-6]$/.test(t)) return 'heading'
    if (t === 'button' || (t === 'input' && /^(submit|button|reset)$/i.test(el.type))) return 'button'
    if (t === 'a' && el.hasAttribute('href')) return 'link'
    if (t === 'input' || t === 'select' || t === 'textarea') return 'input'
    if (t === 'img' || t === 'picture' || t === 'video' || t === 'canvas') return 'img'
    if (t === 'svg') return el.parentElement && el.parentElement.closest('button,a,[role=button],picture,svg') ? null : 'img'
    if (['header', 'nav', 'main', 'footer', 'dialog'].includes(t)) return t
    if (ownText(el).length >= 2 && !el.parentElement.closest('button,a,h1,h2,h3,h4,h5,h6,label,[role=button],[role=link],[role=heading]')) return 'text'
    return null
  }
  const inline = (u, el) => {
    let h = 0x811c9dc5
    for (let i = 0; i < u.length; i++) { h ^= u.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
    const kind = (/^data:image\/([a-z0-9.+-]+)/i.exec(u) || [, 'data'])[1].replace(/\+xml$/, '')
    const w = el && el.naturalWidth, hh = el && el.naturalHeight
    return kind + (w ? ' ' + w + '×' + hh : '') + ' #' + h.toString(16).padStart(8, '0')
  }
  const media = (el) => {
    const t = el.tagName.toLowerCase()
    if (t === 'img') { const src = el.getAttribute('src') || ''; return /^data:/i.test(src) ? inline(src, el) : src.split(/[?#]/)[0].split('/').pop() }
    if (t === 'svg') { const u = el.querySelector('use'); return u ? (u.getAttribute('href') || u.getAttribute('xlink:href') || '').split('/').pop() : '' }
    const bg = getComputedStyle(el).backgroundImage
    if (!bg || bg === 'none' || !/url\(/.test(bg)) return ''
    const u = bg.replace(/^.*?url\(["']?|["']?\).*$/g, '')
    return /^data:/i.test(u) ? inline(u) : u.split(/[?#]/)[0].split('/').pop()
  }
  const nameOf = (el, role) => {
    const aria = el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title')
    if (aria) return clip(aria)
    if (role === 'input') return clip((el.labels && el.labels[0] && el.labels[0].innerText) || el.getAttribute('placeholder') || el.getAttribute('name') || '')
    if (role === 'text') return ownText(el)
    if (role === 'img') return clip((el.querySelector && el.querySelector('title') || {}).textContent || '')
    if (['header', 'nav', 'main', 'footer', 'dialog'].includes(role)) return ''
    return clip(el.innerText || el.textContent)
  }
  const head = (el) => { const h = el.querySelector('h1,h2,h3,h4,h5,h6,[role=heading]'); return h ? clip(h.innerText, 40) : '' }
  const secOf = (el) => {
    const s = el.parentElement && el.parentElement.closest('header,nav,main,footer,section,article,aside,dialog,[role=dialog],[role=navigation],[role=banner],[role=contentinfo]')
    return s ? s.tagName.toLowerCase() + (head(s) ? ' ' + head(s) : '') : ''
  }
  const recOf = (el) => {
    const r = el.parentElement && el.parentElement.closest('li,article,tr,[class*=card],[class*=item],[class*=row]')
    if (!r || r === el) return ''
    const k = r.querySelector('h1,h2,h3,h4,h5,h6,strong,b,td,a[href]')
    return k && k !== el ? clip(k.innerText, 40) : ''
  }
  const path = (el) => {
    const parts = []
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      if (e.id && /^[A-Za-z][\w-]*$/.test(e.id) && document.querySelectorAll('#' + e.id).length === 1) { parts.unshift('#' + e.id); break }
      const t = e.tagName.toLowerCase()
      if (t === 'body') { parts.unshift('body'); break }
      const same = e.parentElement ? [...e.parentElement.children].filter((x) => x.tagName === e.tagName) : [e]
      parts.unshift(same.length > 1 ? t + ':nth-of-type(' + (same.indexOf(e) + 1) + ')' : t)
    }
    return parts.join(' > ')
  }
  const PRI = { dialog: 0, header: 0, nav: 0, main: 0, footer: 0, heading: 1, button: 2, input: 2, link: 3, img: 4, text: 5 }
  const found = []
  let scanned = 0
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
  for (let el = root; el && scanned < SCAN; el = walk.nextNode(), scanned++) {
    if (el.namespaceURI === 'http://www.w3.org/2000/svg' && el.tagName.toLowerCase() !== 'svg') continue
    const role = roleOf(el)
    if (!role) continue
    const r = shown(el)
    if (!r) continue
    found.push({ role, name: nameOf(el, role), sec: secOf(el), rec: recOf(el), media: role === 'img' ? media(el) : '',
      box: [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)], sel: path(el), i: found.length })
  }
  const nodes = found.length > MAX ? found.slice().sort((a, b) => PRI[a.role] - PRI[b.role] || a.i - b.i).slice(0, MAX).sort((a, b) => a.i - b.i) : found
  return { nodes: nodes.map(({ i, ...n }) => n), total: found.length, scanned, partial: scanned >= SCAN || found.length > MAX,
    page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight] }
}

const W = { name: 35, role: 20, ctx: 20, media: 10, place: 10, ratio: 5 }
const PASS = 78, MARGIN = 18
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()
const shape = (s) => norm(s).replace(/\d[\d\s.,]*/g, '#')
const ROLE_NEAR = { button: 'link', link: 'button' }

function nameSim(a, b) {
  if (!a || !b) return null
  if (norm(a) === norm(b)) return 1
  if (shape(a) === shape(b)) return 0.8
  const x = norm(a), y = norm(b)
  if (x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x))) return 0.5
  return 0
}

function score(u, v, A, B) {
  if (u.role !== v.role && ROLE_NEAR[u.role] !== v.role) return null
  let got = 0, avail = 0
  const add = (w, s) => { if (s === null || s === undefined) return; avail += w; got += w * s }
  add(W.name, nameSim(u.name, v.name))
  add(W.role, u.role === v.role ? 1 : 0.5)
  const rec = u.rec && v.rec
  add(W.ctx, rec ? nameSim(u.rec, v.rec) || 0 : u.sec || v.sec ? (norm(u.sec) === norm(v.sec) ? 1 : 0) : null)
  add(W.media, u.media || v.media ? (u.media && u.media === v.media ? 1 : 0) : null)
  const cx = (n, P) => [(n.box[0] + n.box[2] / 2) / (P.page[0] || 1), (n.box[1] + n.box[3] / 2) / (P.page[1] || 1)]
  const [ax, ay] = cx(u, A), [bx, by] = cx(v, B)
  add(W.place, rec ? null : Math.max(0, 1 - Math.hypot(ax - bx, ay - by) * 3))
  const ra = u.box[2] / Math.max(1, u.box[3]), rb = v.box[2] / Math.max(1, v.box[3])
  add(W.ratio, Math.min(ra, rb) / Math.max(ra, rb))
  return avail ? (got / avail) * 100 : 0
}

function anchored(u, v, A, B) {
  if (u.media && u.media === v.media) return true
  if (u.rec && v.rec && norm(u.rec) === norm(v.rec) && nameSim(u.name, v.name) >= 0.8) return true
  if (!u.name || !v.name || nameSim(u.name, v.name) < 0.8) return ['header', 'nav', 'main', 'footer', 'dialog'].includes(u.role) && u.role === v.role
    && A.nodes.filter((n) => n.role === u.role).length === 1 && B.nodes.filter((n) => n.role === v.role).length === 1
  const uniq = (P, n) => P.nodes.filter((x) => x.role === n.role && shape(x.name) === shape(n.name) && (norm(x.sec) === norm(n.sec))).length === 1
  return uniq(A, u) && uniq(B, v)
}

function matchPairs(A, B) {
  const sc = A.nodes.map((u) => B.nodes.map((v) => score(u, v, A, B)))
  const bestOf = (row) => { let i = -1, s = -1, s2 = -1; row.forEach((x, j) => { if (x === null) return; if (x > s) { s2 = s; s = x; i = j } else if (x > s2) s2 = x }); return { i, s, s2 } }
  const colBest = B.nodes.map((_v, j) => bestOf(A.nodes.map((_u, i) => sc[i][j])))
  const pairs = [], usedB = new Set(), ambiguous = [], missing = [], extra = []
  A.nodes.forEach((u, i) => {
    const r = bestOf(sc[i])
    if (r.i < 0) { if (u.name || u.media) missing.push(u); return }
    const c = colBest[r.i]
    const ok = c.i === i && r.s >= PASS && r.s - Math.max(r.s2, 0) >= MARGIN && r.s - Math.max(c.s2, 0) >= MARGIN && anchored(u, B.nodes[r.i], A, B)
    if (ok) { pairs.push([u, B.nodes[r.i], Math.round(r.s)]); usedB.add(r.i); return }
    const similar = B.nodes.some((v) => v.role === u.role && (nameSim(u.name, v.name) || 0) >= 0.5 || (u.media && u.media === v.media))
    if (!similar && (u.name || u.media) && u.role !== 'text') missing.push(u)
    else if (u.name || u.media) ambiguous.push(u)
  })
  B.nodes.forEach((v, j) => {
    if (usedB.has(j) || !(v.name || v.media) || v.role === 'text') return
    const similar = A.nodes.some((u) => u.role === v.role && (nameSim(u.name, v.name) || 0) >= 0.5 || (v.media && u.media === v.media))
    if (!similar) extra.push(v)
  })
  return { pairs, ambiguous, missing, extra }
}

const NONE = ':not(*)'
function toSelectors(m, limit = 120) {
  const out = {}, seen = new Map()
  const label = (n) => {
    const base = n.role + (n.name ? ' «' + n.name.slice(0, 40) + '»' : n.media ? ' ' + n.media : '') + (n.rec ? ' · ' + n.rec.slice(0, 24) : n.sec ? ' · ' + n.sec.slice(0, 24) : '')
    const k = seen.get(base) || 0; seen.set(base, k + 1)
    return k ? base + ' (' + (k + 1) + ')' : base
  }
  const PRI = { header: 0, nav: 0, main: 0, footer: 0, dialog: 0, heading: 1, button: 2, input: 2, link: 3, img: 4, text: 5 }
  const mi = m.missing.slice(0, 15), ex = m.extra.slice(0, 15)
  for (const u of mi) out[label(u)] = [u.sel, NONE]
  for (const v of ex) out[label(v)] = [NONE, v.sel]
  const ps = m.pairs.slice().sort((x, y) => PRI[x[0].role] - PRI[y[0].role])
  const take = ps.slice(0, Math.max(0, limit - Object.keys(out).length))
  for (const [u, v] of take) out[label(u)] = [u.sel, v.sel]
  m.skipped = { pairs: ps.length - take.length, missing: m.missing.length - mi.length, extra: m.extra.length - ex.length }
  return out
}

module.exports = { pageSkeleton, matchPairs, toSelectors, score, nameSim, NONE }
