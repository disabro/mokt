
function fitList({ boxes, max }) {
  const cut = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3], all = []
  for (const e of document.querySelectorAll('body *')) {
    if (all.length > 600) break
    if (e.childElementCount || !(e.textContent || '').trim() || /^(script|style|noscript|option|title)$/i.test(e.tagName) || e.closest('svg')) continue
    const g = document.createRange(); g.selectNodeContents(e)
    const rs = [...g.getClientRects()].filter((r) => r.width > 0.5), s = getComputedStyle(e); if (!rs.length) continue
    const r = g.getBoundingClientRect(); if (r.bottom <= 0 || r.top >= innerHeight || r.left >= innerWidth || r.right <= 0) continue
    all.push({ e, s, one: rs.length === 1, r: [r.left, r.top, r.width, r.height] })
  }
  const by = new Map()
  for (const t of all) {
    const { e, s, r } = t, text = s.whiteSpace.startsWith('pre') ? e.textContent : e.textContent.replace(/\s+/g, ' ').trim()
    if (!t.one || text.length < 2 || text.length > 60 || r[3] > 160 || s.writingMode !== 'horizontal-tb' || s.direction === 'rtl' || s.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth || !boxes.some((b) => cut([r[0] - 2, r[1] - 2, r[2] + 4, r[3] + 4], b))) continue
    let a = [r[0] - 6, r[1] - 8, r[0] + r[2] * 1.3 + 10, r[1] + r[3] + 8]
    const lim = (x0, y0, x1, y1) => { a = [Math.max(a[0], x0), Math.max(a[1], y0), Math.min(a[2], x1), Math.min(a[3], y1)] }
    for (let p = e, i = 0; p && p !== document.body && i < 4; p = p.parentElement, i++) { const q = getComputedStyle(p), b = p.getBoundingClientRect(); if (!/, 0\)$|transparent/.test(q.backgroundColor) || parseFloat(q.borderTopWidth) > 0) { const c = Math.min(4, b.height / 8) + parseFloat(q.borderTopWidth); lim(b.left + c, b.top + c, b.right - c, b.bottom - c); break } }
    for (const o of all) {
      if (o === t) continue
      const q = o.r, sameRow = q[1] < r[1] + r[3] && r[1] < q[1] + q[3]
      if (sameRow && q[0] >= r[0] + r[2] - 1) lim(-1e9, -1e9, q[0] - 3, 1e9)
      else if (sameRow && q[0] + q[2] <= r[0] + 1) lim(q[0] + q[2] + 3, -1e9, 1e9, 1e9)
      else if (q[0] < a[2] && a[0] < q[0] + q[2]) { if (q[1] >= r[1] + r[3] - 1) lim(-1e9, -1e9, 1e9, q[1]); else if (q[1] + q[3] <= r[1] + 1) lim(-1e9, q[1] + q[3], 1e9, 1e9) }
    }
    const css = {}
    for (const p of ['font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'letter-spacing', 'word-spacing', 'text-transform', 'text-rendering', 'font-variant', 'font-feature-settings', 'font-variation-settings', 'font-kerning', 'font-optical-sizing', '-webkit-font-smoothing', 'color']) css[p] = s.getPropertyValue(p)
    const cls = typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : '', tag = e.tagName.toLowerCase()
    const key = tag + cls + '|' + css['font-family'] + css['font-size'] + css['font-weight'] + css['letter-spacing'], was = by.get(key)
    const one = { e, key, tag, name: tag + (e.id ? '#' + e.id : cls) + ' «' + text.slice(0, 40) + '»', text, css, rect: r, area: [a[0], a[1], a[2] - a[0], a[3] - a[1]], n: 1 + (was ? was.n : 0) }
    if (!was || text.length > was.text.length) by.set(key, one); else was.n++
  }
  const out = [...by.values()].filter((t) => t.area[2] > 4 && t.area[3] > 4).sort((p, q) => parseFloat(q.css['font-size']) - parseFloat(p.css['font-size'])).slice(0, max)
  out.forEach((t, i) => { t.e.setAttribute('data-mg-fit', i); delete t.e })
  return out
}
async function fitSheet({ css, text, rows, bg, color }) {
  const st = (window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout, wait = (ms) => new Promise((r) => st.call(window, r, ms))
  const host = document.createElement('div'); host.setAttribute('style', 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;background:' + bg + '!important')
  const root = host.attachShadow({ mode: 'open' }); document.documentElement.append(host)
  window.__mgShotUndo = () => { host.remove(); delete window.__mgShotUndo }
  const spans = rows.map((v) => {
    const s = document.createElement('span'); for (const p in css) s.style.setProperty(p, css[p])
    s.style.cssText += ';position:absolute;white-space:pre;line-height:1.5;font-size:' + v.size + 'px;letter-spacing:' + v.ls + 'px;font-weight:' + v.weight + (color ? ';color:' + color : '')
    s.textContent = text; root.append(s); return s
  })
  await wait(30); if (document.fonts && document.fonts.status === 'loading') await Promise.race([document.fonts.ready, wait(1500)])
  let x = 12, y = 8, w = 0; const at = [], m = spans.map((s) => s.getBoundingClientRect())
  spans.forEach((s, i) => {
    const h = Math.ceil(m[i].height) + 6; if (y + h > innerHeight) { x += Math.ceil(w) + 24; y = 8; w = 0 }
    if (x + m[i].width + 12 > innerWidth) { s.remove(); return at.push(null) }
    s.style.left = x + rows[i].fx + 'px'; s.style.top = y + 'px'; at.push([x - 6, y - 2, m[i].width + 14, h - 2]); y += h; w = Math.max(w, m[i].width)
  })
  await wait(30)
  return { clip: { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight }, at }
}
async function fitOnElement({ i, v, area, color }) {
  const st = (window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout
  const e = document.querySelector('[data-mg-fit="' + i + '"]'), was = e.getAttribute('style')
  window.__mgShotUndo = () => { was === null ? e.removeAttribute('style') : e.setAttribute('style', was); delete window.__mgShotUndo }
  e.style.setProperty('transition', 'none', 'important')
  if (v) for (const [p, x] of [['font-size', v.size + 'px'], ['letter-spacing', v.ls + 'px'], ['font-weight', v.weight]]) e.style.setProperty(p, x, 'important')
  if (color) e.style.setProperty('color', color, 'important')
  await new Promise((r) => st.call(window, r, 40))
  return { clip: { x: area[0] + scrollX, y: area[1] + scrollY, width: area[2], height: area[3] } }
}
const fitClean = () => { document.querySelectorAll('[data-mg-fit]').forEach((e) => e.removeAttribute('data-mg-fit')) }
async function fitScore({ png, want, k, at }) {
  const grab = (c, r) => {
    const X = Math.max(0, Math.round(r[0] * k)), Y = Math.max(0, Math.round(r[1] * k)), W = Math.min(c.width - X, Math.round(r[2] * k)), H = Math.min(c.height - Y, Math.round(r[3] * k)); if (W < 2 || H < 2) return null
    const o = new OffscreenCanvas(W, H), g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, -X, -Y); const d = g.getImageData(0, 0, W, H).data, n = new Map()
    for (let i = 0; i < d.length; i += 4) { const v = d[i] << 16 | d[i + 1] << 8 | d[i + 2]; n.set(v, (n.get(v) || 0) + 1) }
    const bg = [...n].sort((p, q) => q[1] - p[1])[0][0], f = new Uint8Array(W * H); let best = 0, ink = bg, x0 = W, y0 = H, x1 = -1, y1 = -1
    for (let i = 0; i < f.length; i++) { const v = Math.max(Math.abs(d[i * 4] - (bg >> 16)), Math.abs(d[i * 4 + 1] - (bg >> 8 & 255)), Math.abs(d[i * 4 + 2] - (bg & 255))); f[i] = v; if (v > best) { best = v; ink = d[i * 4] << 16 | d[i * 4 + 1] << 8 | d[i * 4 + 2] } }
    if (best < 24) return null
    for (let i = 0; i < f.length; i++) if (f[i] > best * 0.08) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    return { f, W, best, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, X: X + x0, Y: Y + y0, edge: x0 === 0 || y0 === 0 || x1 === W - 1 || y1 === H - 1, bg, ink }
  }
  const p = grab(window.__design, want), hex = (v) => '#' + v.toString(16).padStart(6, '0')
  if (!p) return null
  const shot = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' }))
  let ink = 0; for (const v of p.f) if (v > p.best * 0.08) ink++
  const of = (q, X, Y) => (X < 0 || Y < 0 || X >= q.w || Y >= q.h ? 0 : q.f[(Y + q.y0) * q.W + X + q.x0] / q.best)
  return { ink, edge: p.edge, w: p.w / k, h: p.h / k, x: p.X / k, y: p.Y / k, bg: hex(p.bg), color: hex(p.ink), rows: at.map((r) => {
    const q = r && grab(shot, r); if (!q) return null
    let off = 0, sum = 0; const W = Math.max(p.w, q.w), H = Math.max(p.h, q.h)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = Math.abs(of(p, x, y) - of(q, x, y)); sum += d; if (d > 0.05) off++ }
    return { off, sum, w: q.w / k, h: q.h / k, x: q.X / k, y: q.Y / k, color: hex(q.ink) }
  }) }
}

const num = (v) => Math.round(v * 1000) / 1000, px = (v) => num(v) + 'px'
async function fitTexts({ page, shot, canvas, boxes, y, png, k, done, until }) {
  const out = [], list = (await page(fitList, { boxes, max: 24 })).filter((t) => !done.has(t.key))
  let skipped = 0; const unread = []
  try {
    for (const [i, t] of list.entries()) {
      if (Date.now() > until || done.size >= 24) { skipped++; continue }
      done.add(t.key)
      const want = [t.area[0], t.area[1] + y, t.area[2], t.area[3]]
      const look = async (v, color) => { const p = await shot(fitOnElement, { i, v, area: t.area, color }); return canvas(fitScore, { png: p.png, want, k, at: [[0, 0, t.area[2], t.area[3]]] }) }
      let was = await canvas(fitScore, { png, want, k, at: [t.area] })
      if (!was || !was.rows[0] || was.edge) { unread.push(t.name); continue }
      if (was.rows[0].off === 0) continue
      const far = [1, 3, 5].some((c) => Math.abs(parseInt(was.color.slice(c, c + 2), 16) - parseInt(was.rows[0].color.slice(c, c + 2), 16)) > 4), color = far ? was.color : null
      if (far) { was = await look(null, color); if (!was || !was.rows[0] || was.rows[0].off === 0) continue }
      const own = was.rows[0], cur = { size: parseFloat(t.css['font-size']), ls: parseFloat(t.css['letter-spacing']) || 0, weight: +t.css['font-weight'] || 400 }, fx = num(t.rect[0] - Math.floor(t.rect[0]))
      const tryAll = async (rows) => {
        const got = []
        for (let from = 0; from < rows.length;) {
          const part = rows.slice(from, from + 90), s = await shot(fitSheet, { css: t.css, text: t.text, rows: part, bg: was.bg, color }), n = s.info.at.findIndex((r) => !r), size = n < 0 ? part.length : n
          if (!size) break
          const r = await canvas(fitScore, { png: s.png, want, k, at: s.info.at.slice(0, size) })
          part.slice(0, size).forEach((v, q) => { if (r && r.rows[q]) got.push({ ...v, ...r.rows[q] }) })
          from += size
        }
        return got
      }
      const rank = (a) => a.sort((p, q) => p.off - q.off || p.sum - q.sum || diff(p) - diff(q)), diff = (v) => (v.size !== cur.size) + (v.weight !== cur.weight) + (Math.abs(v.ls - cur.ls) > 0.001)
      const chars = Math.max(1, [...t.text].length - 1), gap = (v) => v.ls + (was.w - v.w) / chars
      const g = Math.round(cur.size * was.h / own.h), sizes = [...new Set([cur.size, g - 2, g - 1, g, g + 1, g + 2])].filter((s) => s >= 6), weights = [...new Set([cur.weight, 400, 500, 600, 700, 800])]
      const first = await tryAll(sizes.flatMap((size) => weights.map((weight) => ({ size, weight, ls: cur.ls, fx }))))
      const tall = first.filter((v) => Math.abs(v.h - was.h) <= 1 / k + 0.01), base = [], seen = new Set()
      for (const v of tall) { const sign = v.size + '|' + v.w + '|' + v.sum; if (!seen.has(sign) || v.weight === cur.weight) { seen.add(sign); base.push(v) } }
      const second = await tryAll(base.slice(0, 14).flatMap((v) => {
        const e = gap(v), step = 1.2 / k / chars + 0.03, ls = new Set([cur.ls, 0].filter((x) => Math.abs(x - e) <= step))
        for (let q = Math.ceil((e - step) * 20); q <= (e + step) * 20; q++) ls.add(q / 20)
        for (let q = Math.ceil((e - step) / v.size * 200); q <= (e + step) / v.size * 200; q++) ls.add(num(q / 200 * v.size))
        return [...ls].slice(0, 9).map((x) => ({ size: v.size, weight: v.weight, ls: x, fx }))
      }))
      let all = rank(first.concat(second))
      if (all.length && all[0].off && Date.now() < until) all = rank(all.concat(await tryAll(all.slice(0, 8).flatMap((v) => [1, 2, 3].map((q) => ({ size: v.size, weight: v.weight, ls: v.ls, fx: num(fx + q / 4 / k) }))))))
      if (!all.length) continue
      const best = all[0], line = { name: t.name, n: t.n, was: cur, own: own.off, ink: was.ink }
      const ties = all.filter((v) => v.off === best.off && Math.abs(v.sum - best.sum) < 0.01), pick = ties.sort((p, q) => diff(p) - diff(q) || neat(p) - neat(q))[0]
      const end = await look(pick, color), r = end && end.rows[0]
      if (!r) continue
      const same = ties.filter((v) => v.weight !== pick.weight || v.size !== pick.size || Math.abs(v.ls - pick.ls) > 0.001)
      out.push({ ...line, to: { size: pick.size, ls: pick.ls, weight: pick.weight }, off: r.off, clone: pick.off, dx: num(r.x + t.area[0] - end.x), dy: num(r.y + t.area[1] + y - end.y), same: same.map((v) => ({ size: v.size, ls: v.ls, weight: v.weight })) })
    }
  } finally { await page(fitClean).catch(() => {}) }
  return { fits: out, skipped, unread }
}
const neat = (v) => (Number.isInteger(v.size) ? 0 : 1) + (Math.abs(v.ls * 10 - Math.round(v.ls * 10)) < 0.001 ? 0 : 1) + (v.weight % 200 ? 0.1 : 0)
function fitLine(f) {
  const ch = [], alt = [], a = f.was, b = f.to
  if (a.size !== b.size) ch.push('font-size ' + px(a.size) + ' → ' + px(b.size))
  if (Math.abs(a.ls - b.ls) > 0.001) ch.push('letter-spacing ' + px(a.ls) + ' → ' + px(b.ls))
  if (a.weight !== b.weight) ch.push('font-weight ' + a.weight + ' → ' + b.weight)
  for (const s of f.same.slice(0, 4)) alt.push([s.size !== b.size && px(s.size), Math.abs(s.ls - b.ls) > 0.001 && 'letter-spacing ' + px(s.ls), s.weight !== b.weight && 'weight ' + s.weight].filter(Boolean).join(' + '))
  const head = '· ' + f.name + (f.n > 1 ? ' and ' + (f.n - 1) + ' more like it' : '') + ': '
  if (f.off > f.ink / 6 || (!ch.length && f.off)) return head + 'no size, spacing or weight gives this text (closest: ' + (ch.join(', ') || 'what it has now') + ', ' + f.off + ' of ' + f.ink + ' px differ) — another font, text or rendering'
  const at = [Math.abs(f.dx) >= 0.5 && (f.dx > 0 ? '+' : '') + f.dx + ' px in x', Math.abs(f.dy) >= 0.5 && (f.dy > 0 ? '+' : '') + f.dy + ' px in y'].filter(Boolean)
  return head + ch.join(', ') + (f.off ? ' — closest, not exact: ' + f.off + ' of ' + f.ink + ' px still differ (now ' + f.own + ')' : ' — 0 px differ') + (at.length ? '; with it the text sits ' + at.join(' and ') + ' off (gap or line-height)' : '') + (alt.length ? '; same pixels: ' + alt.join(' / ') : '')
}
module.exports = { fitTexts, fitLine }
