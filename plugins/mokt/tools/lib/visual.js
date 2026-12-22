
async function pageAnchors() {
  const st = (window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout, wait = (ms) => new Promise((r) => st.call(window, r, ms))
  const H = () => Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)
  for (let y = 0, n = 0; y < H() && n < 80; y += innerHeight * 0.8, n++) { scrollTo({ top: y, behavior: 'instant' }); await wait(70) }
  await wait(300); scrollTo({ top: 0, behavior: 'instant' }); await wait(200)
  const seen = new Map()
  for (const e of document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,button,a,td,th,dt,figcaption,label,span,div')) {
    if (e.children.length > 3 || seen.size > 4000) continue
    const t = (e.textContent || '').replace(/\s+/g, ' ').trim()
    if (t.length < 4) continue
    const k = t.slice(0, 80), r = e.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) continue
    const was = seen.get(k)
    if (was && !was.e.contains(e) && !e.contains(was.e)) { was.dup = true; continue }
    seen.set(k, { e, y: Math.round(r.top + scrollY), dup: was && was.dup })
  }
  const stuck = (e) => { for (; e && e !== document.body; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) return true; return false }
  return { h: H(), w: innerWidth, vh: innerHeight, anchors: [...seen].filter(([, v]) => !v.dup && !stuck(v.e)).slice(0, 1500).map(([k, v]) => [k, v.y]) }
}
async function pageStop({ y, pause, flat, fast }) {
  const st = (window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout, wait = (ms) => new Promise((r) => st.call(window, r, ms))
  if (flat && !window.__mgFlat) {
    const st = document.createElement('style'), done = []
    st.textContent = '[data-mg-flat=s]{position:relative!important;inset:auto!important}.mg-flat-low [data-mg-flat=f]{visibility:hidden!important}'
    for (const e of document.querySelectorAll('body *')) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') { e.setAttribute('data-mg-flat', p[0]); done.push(e) } }
    document.head.append(st)
    window.__mgFlat = () => { st.remove(); done.forEach((e) => e.removeAttribute('data-mg-flat')); document.documentElement.classList.remove('mg-flat-low'); delete window.__mgFlat }
  }
  if (flat) document.documentElement.classList.toggle('mg-flat-low', y > 0)
  scrollTo({ top: y, behavior: 'instant' }); await wait((fast ? 120 : 350) + (pause || 0))
  const inView = (e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0 }
  for (let i = 0; i < 12 && [...document.images].some((m) => !m.complete && inView(m)); i++) await wait(100)
  for (const v of document.querySelectorAll('video')) { try { v.pause(); if (v.currentTime) v.currentTime = 0 } catch (_e) {  } }
  for (const n of document.getAnimations ? document.getAnimations() : []) try { if (n.effect.getComputedTiming().endTime === Infinity) { n.pause(); n.currentTime = 0 } else n.finish() } catch (_e) {  }
  for (let i = 0; i < 12 && [...document.querySelectorAll('video')].some((v) => v.seeking && inView(v)); i++) await wait(100)
  await wait(fast ? 60 : 120)
  const els = []
  for (const e of document.querySelectorAll('body *')) {
    if (els.length >= 500) break
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' ').replace(/\s+/g, ' ').trim(), tag = e.dataset && e.dataset.was === 'canvas' ? 'canvas' : e.tagName.toLowerCase()
    const small = flat && !own && e.offsetWidth < 400 && e.offsetHeight < 200 && !/, 0\)$|transparent/.test(getComputedStyle(e).backgroundColor)
    if (!own && !small && !/^(img|svg|canvas|video|button|input|textarea|select|iframe|header|nav|thead|figure|footer)$/.test(tag)) continue
    let r = e.getBoundingClientRect(); const s = getComputedStyle(e), box = !/, 0\)$|transparent/.test(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0
    if (own && !box) { const g = document.createRange(); g.selectNodeContents(e); const q = g.getBoundingClientRect(); if (q.width > 1) r = q }
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth || r.width < 2 || r.height < 2) continue
    if (e.parentElement && e.parentElement.closest('svg')) continue
    if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    els.push([tag, own.slice(0, 40) || e.getAttribute('aria-label') || '', Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), (e.id ? '#' + e.id : typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : ''), e.tagName === 'IMG' ? 'pic' : tag === 'video' && e.readyState < 2 && !e.poster ? 'empty' : ''])
  }
  return { clip: { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight }, y: Math.round(scrollY), els }
}
async function diffStop({ images, url, keep, k = 1 }) {
  if (location.href !== url) throw new Error('compare: the canvas tab navigated away')
  const bmp = await Promise.all(images.map((s) => createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: 'image/png' }))))
  const W = Math.round(Math.min(bmp[0].width, bmp[1].width) / k), H = Math.round(Math.min(bmp[0].height, bmp[1].height) / k), C = 8
  const px = bmp.map((b) => { const c = new OffscreenCanvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, b.width / k, b.height / k); return x.getImageData(0, 0, W, H).data })
  const cw = Math.ceil(W / C), ch = Math.ceil(H / C), n = new Uint16Array(cw * ch); let total = 0
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4)
    if (Math.abs(px[0][i] - px[1][i]) > 10 || Math.abs(px[0][i + 1] - px[1][i + 1]) > 10 || Math.abs(px[0][i + 2] - px[1][i + 2]) > 10) { n[(y >> 3) * cw + (x >> 3)]++; total++ }
  const on = n.map((v) => (v >= 4 ? 1 : 0)), boxes = []
  for (let s = 0; s < on.length; s++) {
    if (on[s] !== 1) continue
    let x0 = cw, y0 = ch, x1 = 0, y1 = 0, cells = 0; const q = [s]; on[s] = 2
    while (q.length) {
      const c = q.pop(), cx = c % cw, cy = (c / cw) | 0; cells++
      x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy)
      for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) { const X = cx + dx, Y = cy + dy; if (X >= 0 && Y >= 0 && X < cw && Y < ch && on[Y * cw + X] === 1) { on[Y * cw + X] = 2; q.push(Y * cw + X) } }
    }
    boxes.push([x0 * C, y0 * C, Math.min(W, (x1 + 1) * C) - x0 * C, Math.min(H, (y1 + 1) * C) - y0 * C, cells])
  }
  if (keep !== undefined) {
    const c = new OffscreenCanvas(W, H / 2), x = c.getContext('2d'); x.drawImage(bmp[0], 0, 0, W / 2, H / 2); x.drawImage(bmp[1], W / 2, 0, W / 2, H / 2)
    ;(window.__pairs = window.__pairs || {})[keep] = c
  }
  const top = boxes.sort((a, b) => b[4] - a[4]).slice(0, 40)
  const span = (d, b) => { let lo = 255, hi = 0; for (let y = b[1]; y < b[1] + b[3]; y += 2) for (let x = b[0]; x < b[0] + b[2]; x += 2) { const v = d[(y * W + x) * 4 + 1]; if (v < lo) lo = v; if (v > hi) hi = v } return hi - lo }
  for (const b of top) b.push(span(px[1], b) <= 6 && span(px[0], b) > 40 ? 1 : 0)
  return { ratio: total / (W * H), boxes: top }
}
async function loadPicture({ image }) {
  const b = await createImageBitmap(new Blob([Uint8Array.from(atob(image), (c) => c.charCodeAt(0))], { type: 'image/png' }))
  window.__design = b
}
function slicePicture({ y, h, k }) {
  const c = document.createElement('canvas'); c.width = window.__design.width; c.height = Math.round(h * k)
  c.getContext('2d').drawImage(window.__design, 0, -Math.round(y * k)); return c.toDataURL('image/png').split(',')[1]
}
function composePairs({ rows }) {
  const all = rows.map((r) => window.__pairs[r.keep]), W = Math.max(...all.map((c) => c.width)), H = all.reduce((s, c) => s + c.height + 26, 0)
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d'); x.fillStyle = '#1b1b1b'; x.fillRect(0, 0, W, H); let y = 0
  all.forEach((p, i) => {
    x.fillStyle = '#fff'; x.font = '14px sans-serif'; x.fillText('a · y ' + rows[i].ya, 8, y + 18); x.fillText('b · y ' + rows[i].yb, W / 2 + 8, y + 18); y += 26
    x.drawImage(p, 0, y); x.strokeStyle = '#ff2d2d'; x.lineWidth = 2
    for (const b of rows[i].boxes) for (const o of [0, W / 2]) x.strokeRect(o + b[0] / 2 + 1, y + b[1] / 2 + 1, Math.max(4, b[2] / 2 - 2), Math.max(4, b[3] / 2 - 2))
    y += p.height
  })
  return c.toDataURL('image/png').split(',')[1]
}

function shifts(A, B) {
  const b = new Map(B.anchors), both = A.anchors.filter(([k]) => b.has(k)).map(([k, y]) => ({ k, y, d: b.get(k) - y })).sort((p, q) => p.y - q.y)
  const at = (y, vh) => {
    const here = both.filter((p) => p.y >= y && p.y < y + vh)
    if (here.length) { const n = {}; for (const p of here) n[p.d] = (n[p.d] || 0) + 1; return +Object.entries(n).sort((p, q) => q[1] - p[1])[0][0] }
    const up = both.filter((p) => p.y < y); return up.length ? up[up.length - 1].d : 0
  }
  return { both, at }
}
const over = (p, q) => Math.max(0, Math.min(p[0] + p[2], q[0] + q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[1] + p[3], q[1] + q[3]) - Math.max(p[1], q[1]))
const nameOf = (e) => e[0] + e[6] + (e[1] ? ' «' + e[1] + '»' : '')
function label(box, a, b) {
  const r = (e) => [e[2], e[3], e[4], e[5]], best = (els) => els.map((e) => [over(box, r(e)) / (box[2] * box[3] + e[4] * e[5] - over(box, r(e))), e]).sort((p, q) => q[0] - p[0])[0]
  let p = best(a); const q = best(b)
  const near = (m, n) => [2, 3, 4, 5].every((i) => Math.abs(m[i] - n[i]) <= 2), film = (e) => e[0] === 'video' || (e[0] === 'canvas' && e[7] !== 'pic')
  if (!p || p[0] < 0.15) { const m = a.find((e) => (film(e) || e[0] === 'canvas') && over(box, [e[2] - 8, e[3] - 8, e[4] + 16, e[5] + 16]) >= 0.9 * box[2] * box[3]); if (m && !(q && q[0] >= 0.15 && !/^(video|canvas)$/.test(q[1][0]))) p = [1, m] }
  if (p && p[0] >= 0.05 && /^(video|canvas)$/.test(p[1][0])) {
    const e = p[1], t = b.find((x) => near(x, e) && (x[0] === e[0] || (e[0] === 'canvas' && x[0] === 'img')))
    if (t && t[7] === 'empty' && e[7] !== 'empty') return { what: nameOf(e), how: 'not loaded in b', tag: e[0] }
    if (t && e[0] === 'canvas' && box[5]) return { what: nameOf(e), how: 'blank in b', tag: e[0] }
    if (t && film(e) && film(t)) return { what: nameOf(e), how: 'another frame', tag: e[0], moves: 'film' }
    if (t) return { what: nameOf(e), how: (t[7] === 'pic' && e[7] !== 'pic' ? 'a picture in b, ' : '') + 'looks different', tag: e[0] }
  }
  if (q && q[0] >= 0.15 && (!p || q[0] > p[0] * 1.5) && !a.some((e) => e[0] === q[1][0] && e[1] === q[1][1])) return { what: nameOf(q[1]), how: 'only in b', tag: q[1][0] }
  if (!p || p[0] < 0.05) { const inside = a.filter((e) => over(box, r(e)) > 0.6 * e[4] * e[5] && e[1]); return { what: 'area' + (inside.length ? ' with «' + inside.slice(0, 3).map((e) => e[1]).join('», «') + '»' + (inside.length > 3 ? ' +' + (inside.length - 3) : '') : ''), how: 'looks different', tag: '' } }
  const e = p[1], t = b.filter((x) => x[0] === e[0] && x[1] === e[1]).sort((m, n) => Math.abs(m[2] - e[2]) + Math.abs(m[3] - e[3]) - Math.abs(n[2] - e[2]) - Math.abs(n[3] - e[3]))[0]
  if (!t) return { what: nameOf(e), how: 'not visible in b', tag: e[0] }
  const dx = t[2] - e[2], dy = t[3] - e[3], dw = t[4] - e[4], dh = t[5] - e[5], how = []
  const sg = (n) => (n > 0 ? '+' : '') + n
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) how.push('moved ' + sg(dx) + ',' + sg(dy))
  if (Math.abs(dw) > 1 || Math.abs(dh) > 1) how.push('size ' + e[4] + '×' + e[5] + ' → ' + t[4] + '×' + t[5])
  return { what: nameOf(e), how: how.join(', ') || 'looks different', tag: e[0], dy: how.length === 1 && Math.abs(dx) <= 1 && Math.abs(dy) > 1 && !/size/.test(how[0]) ? dy : 0 }
}
function textsOver(box, a, b) {
  const out = []
  for (const e of a) {
    if (!e[1] || /^(video|canvas|img|svg)$/.test(e[0]) || over(box, [e[2], e[3], e[4], e[5]]) < 0.6 * e[4] * e[5] || e[4] * e[5] > 0.5 * box[2] * box[3]) continue
    const t = b.filter((x) => x[1] === e[1]).sort((m, n) => Math.abs(m[2] - e[2]) + Math.abs(m[3] - e[3]) - Math.abs(n[2] - e[2]) - Math.abs(n[3] - e[3]))[0], r = [e[2], e[3], e[4], e[5]]
    if (!t) out.push({ box: r, what: nameOf(e), how: 'not visible in b', tag: e[0] })
    else if (Math.abs(t[2] - e[2]) > 2 || Math.abs(t[3] - e[3]) > 2) out.push({ box: r, what: nameOf(e), how: 'moved ' + (t[2] - e[2]) + ',' + (t[3] - e[3]), tag: e[0] })
  }
  return out.slice(0, 6)
}
function findings(boxes, a, b, own) {
  return boxes.flatMap((box) => { const l = label(box, a, b), f = { box, ...l, moves: l.moves || own(box) }; return /^(video|canvas)$/.test(l.tag) ? [f, ...textsOver(box, a, b)] : [f] })
}
async function measureStop({ images, rects, k }) {
  const px = await Promise.all(images.map(async (s) => { const b = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: 'image/png' })), c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); return x }))
  const hex = (n) => '#' + n.toString(16).padStart(6, '0')
  return rects.map(([x, y, w, h, text]) => px.map((c) => {
    const X = Math.max(0, Math.round((x - 6) * k)), Y = Math.max(0, Math.round((y - 6) * k)), W = Math.min(c.canvas.width - X, Math.round((w + (text ? 18 : 12)) * k)), H = Math.min(c.canvas.height - Y, Math.round((h + 12) * k))
    if (W < 2 || H < 2) return null
    const d = c.getImageData(X, Y, W, H).data, n = new Map()
    for (let i = 0; i < d.length; i += 4) { const v = d[i] << 16 | d[i + 1] << 8 | d[i + 2]; n.set(v, (n.get(v) || 0) + 1) }
    const bg = [...n].sort((p, q) => q[1] - p[1])[0][0], far = (v) => Math.max(Math.abs((v >> 16) - (bg >> 16)), Math.abs((v >> 8 & 255) - (bg >> 8 & 255)), Math.abs((v & 255) - (bg & 255)))
    const rowN = new Uint16Array(H), colN = new Uint16Array(W)
    for (let yy = 0, i = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++, i += 4) if (far(d[i] << 16 | d[i + 1] << 8 | d[i + 2]) > 6) { rowN[yy]++; colN[xx]++ }
    let x0 = W, y0 = H, x1 = -1, y1 = -1, ink = bg, best = 0
    const lim = 14
    for (let yy = 0, i = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++, i += 4) { const v = d[i] << 16 | d[i + 1] << 8 | d[i + 2], f = far(v); if (rowN[yy] > W * 0.9 || colN[xx] > H * 0.9) continue; if (f > lim) { x0 = Math.min(x0, xx); x1 = Math.max(x1, xx); y0 = Math.min(y0, yy); y1 = Math.max(y1, yy) } if (f > best) { best = f; ink = v } }
    const r = (v) => Math.round(v / k * 10) / 10
    const m = new Map(), q = c.getImageData(Math.max(0, Math.round((x + 1) * k)), Math.max(0, Math.round((y + 1) * k)), Math.max(1, Math.round((w - 2) * k)), Math.max(1, Math.round((h - 2) * k))).data
    for (let i = 0; i < q.length; i += 4) { const v = q[i] << 16 | q[i + 1] << 8 | q[i + 2]; m.set(v, (m.get(v) || 0) + 1) }
    const own = [...m].sort((p, q) => q[1] - p[1])[0][0]
    return { bg: hex(own), out: hex(bg), ink: hex(ink), x: r(X + x0), y: r(Y + y0), w: r(x1 - x0 + 1), h: r(y1 - y0 + 1), none: x1 < 0, edge: x0 === 0 || y0 === 0 || x1 === W - 1 || y1 === H - 1 }
  }))
}
function measured(p, q) {
  if (!p || !q || p.none || q.none) return null
  const near = (m, n) => [1, 3, 5].every((i) => Math.abs(parseInt(m.slice(i, i + 2), 16) - parseInt(n.slice(i, i + 2), 16)) <= 4), how = [], sg = (v) => (v > 0 ? '+' : '') + Math.round(v * 10) / 10
  const size = !p.edge && !q.edge && (Math.abs(p.w - q.w) >= 1 || Math.abs(p.h - q.h) >= 1)
  if (size) how.push('drawn size ' + p.w + '×' + p.h + ' → ' + q.w + '×' + q.h)
  const dx = q.x - p.x, dy = q.y - p.y, moved = !p.edge && !q.edge && (Math.abs(dx) >= 1 || Math.abs(dy) >= 1)
  if (moved) how.push('moved ' + sg(dx) + ',' + sg(dy))
  if (!near(p.bg, q.bg) && !(near(p.bg, p.out) && !near(q.bg, q.out))) how.push('background ' + p.bg + ' → ' + q.bg)
  if (!near(p.ink, q.ink)) how.push('color ' + p.ink + ' → ' + q.ink)
  return how.length ? { how: how.join(', '), still: how.filter((x) => !/^moved/.test(x)).join(', '), move: moved ? [dx, dy] : null, dy: how.length === 1 && moved && Math.abs(dx) < 1 ? Math.round(dy * 10) / 10 : 0 } : null
}
const touched = (boxes, els) => els.filter((e) => e[4] <= 700 && e[5] <= 200 && boxes.some((b) => over(b, [e[2] - 2, e[3] - 2, e[4] + 4, e[5] + 4]) > 0)).slice(0, 200)
function pictureFindings(boxes, els, got) {
  const found = [], hit = []
  els.forEach((e, i) => {
    const m = measured(got[i][0], got[i][1]), r = [e[2], e[3], e[4], e[5]]
    if (!m) return
    hit.push(r)
    if (m.still) found.push({ box: r, what: nameOf(e), kind: e[0] + e[6], how: m.still, tag: e[0] })
    const inside = m.move && els.some((o, n) => n !== i && o[4] * o[5] > e[4] * e[5] * 1.5 && o[2] <= e[2] + 1 && o[3] <= e[3] + 1 && o[2] + o[4] >= e[2] + e[4] - 1 && o[3] + o[5] >= e[3] + e[5] - 1 && (measured(got[n][0], got[n][1])?.move || []).every((v, q) => Math.abs(v - m.move[q]) <= 1.1) && measured(got[n][0], got[n][1])?.move)
    if (m.move && !inside) found.push({ box: r, what: nameOf(e), kind: e[0] + e[6], how: 'moved ' + m.move.map((v) => (v > 0 ? '+' : '') + Math.round(v * 10) / 10).join(','), tag: e[0], dy: Math.abs(m.move[0]) < 1 ? Math.round(m.move[1] * 10) / 10 : 0 })
  })
  for (const b of boxes) if (!hit.some((r) => over(b, [r[0] - 10, r[1] - 10, r[2] + 20, r[3] + 20]) > 0.3 * Math.min(b[2] * b[3], r[2] * r[3]))) { const l = label(b, els, els); found.push({ box: b, what: l.what, how: b[2] <= 16 && b[3] <= 16 ? 'corner or edge differs' : 'looks different', tag: l.tag }) }
  return found
}
function visualText(v) {
  const out = [], bad = v.stops.filter((s) => s.found.some((f) => !f.moves)), same = v.stops.length - bad.length
  out.push((v.a.h === v.b.h ? 'height ' + v.a.h + ' px, same' : 'height ' + v.a.h + ' → ' + v.b.h + ' px') + ' · ' + v.stops.length + ' screens of ' + v.a.w + '×' + v.a.vh + ' compared' + (v.cut ? ' (first ' + v.cut + ' px)' : '') + ' · ' + same + ' match, ' + bad.length + ' differ')
  let was = 0; const jumps = []
  for (const s of v.stops) { const d = s.yb - s.ya; if (Math.abs(d - was) > 1) { jumps.push('y ' + s.ya + ': ' + (d > 0 ? '+' : '') + d); was = d } }
  if (jumps.length) out.push('content in b is shifted, px (lined up before comparing) — ' + jumps.slice(0, 8).join(', ') + (jumps.length > 8 ? ' +' + (jumps.length - 8) : ''))
  const by = new Map()
  for (const s of v.stops) for (const f of s.found) { const k = (f.kind && !f.dy ? f.kind : f.what) + '|' + f.how; const g = by.get(k) || { ...f, ys: [], area: 0, n: 0 }; g.n++; if (!g.ys.includes(s.ya)) g.ys.push(s.ya); g.area += f.box[2] * f.box[3]; by.set(k, g) }
  const all = [...by.values()].sort((p, q) => q.area - p.area), slid = all.filter((g) => !g.moves && g.dy), many = slid.length > 3, firm = all.filter((g) => !g.moves && !(many && g.dy)), own = all.filter((g) => g.moves && g.moves !== 'film'), film = all.filter((g) => g.moves === 'film')
  for (const g of firm.slice(0, 20)) out.push('· y ' + g.ys.slice(0, 3).join(', ') + (g.ys.length > 3 ? ' +' + (g.ys.length - 3) : '') + ' at ' + g.box.slice(0, 4).join(',') + ' — ' + g.what + (g.kind && g.n > 1 ? ' and ' + (g.n - 1) + ' more ' + g.kind : '') + ': ' + g.how)
  if (firm.length > 20) out.push('… ' + (firm.length - 20) + ' more')
  if (many) { const t = slid.sort((p, q) => p.ys[0] + p.box[1] - q.ys[0] - q.box[1]), d = t.map((g) => g.dy); out.push('· ' + t.length + ' elements only moved vertically, ' + Math.max(...d.map((x) => x)) + '…' + Math.min(...d) + ' px, from y ' + (t[0].ys[0] + t[0].box[1]) + ' (' + t[0].what + ') to y ' + (t[t.length - 1].ys[0] + t[t.length - 1].box[1]) + ' — likely one height or gap above') }
  if (v.fits && v.fits.length) out.push('text of b tried against the picture, b now → picture:', ...v.fits)
  if (own.length) out.push('changes by itself, so a different frame is expected: ' + own.slice(0, 6).map((g) => g.what + ' (y ' + g.ys[0] + ')').join(', ') + (own.length > 6 ? ' +' + (own.length - 6) : ''))
  if (film.length) out.push('moving, not compared — same place and size, the frame differs: ' + film.slice(0, 6).map((g) => g.what + ' (y ' + g.ys.join(', ') + ')').join(', ') + (film.length > 6 ? ' +' + (film.length - 6) : ''))
  if (v.file) out.push('side by side, a | b: ' + v.file)
  for (const n of v.notes) out.push('! ' + n)
  if (bad.length) out.push('values: a → b; "at" is x,y,w,h on that screen. ' + (v.a.anchors.length ? 'CSS values: compare with map: true. ' : '') + 'Not checked: hover, menus, other widths')
  else out.push('Not checked: hover, menus, other widths')
  return out.join('\n')
}
module.exports = { measureStop, touched, pictureFindings, loadPicture, slicePicture, pageAnchors, pageStop, diffStop, composePairs, shifts, label, findings, over, visualText }
