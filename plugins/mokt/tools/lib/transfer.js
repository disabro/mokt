
function pageTransfer(o) {
  const root = document.querySelector(o.select)
  if (!root) throw new Error('compare transfer: no "' + o.select + '" on this page')
  const vw = document.documentElement.clientWidth, vh = innerHeight
  const raw = []
  for (const st of document.querySelectorAll('style')) {
    for (const m of st.textContent.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
      if (/(?:background(?:-image)?|mask(?:-image)?|border-image(?:-source)?)\s*:[^;]*url\(/i.test(m[2])) raw.push(m[1])
    }
  }
  const declared = (e, pseudo) => raw.some((sel) => sel.split(',').some((t) => {
    t = t.trim()
    const p = pseudo ? [pseudo, pseudo.slice(1)].find((x) => t.endsWith(x)) : null
    if (pseudo && !p) return false
    if (!pseudo && /::?(before|after)$/.test(t)) return false
    try { return e.matches(pseudo ? t.slice(0, -p.length) || '*' : t) } catch (_e) { return false }
  }))
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').replace(/\s+/g, ' ').trim()
  const clockOf = (t) => /^\d{1,3}:\d{2}(:\d{2})?$/.test(t) ? (t.split(':').length === 3 ? 'hh:mm:ss' : 'mm:ss') : null
  const sx = scrollX, sy = scrollY
  const items = []
  const add = (e, kind, isRoot) => {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none') return
    const it = { kind, root: !!isRoot, tag: e.localName, box: [r.x + sx, r.y + sy, r.width, r.height].map((v) => Math.round(v)), right: Math.round(r.right - vw), left: Math.round(r.left),
      font: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), size: cs.fontSize, radius: cs.borderRadius, paint: {} }
    for (const pseudo of ['', '::before', '::after']) {
      const s = pseudo ? getComputedStyle(e, pseudo) : cs
      if (pseudo && (s.content === 'none' || s.content === 'normal')) continue
      let any = false
      for (const k of ['backgroundImage', 'maskImage', 'borderImageSource']) if (s[k] && s[k] !== 'none') { it.paint[(pseudo || 'self') + ' ' + k] = 1; any = true }
      if (!any && declared(e, pseudo)) (it.unapplied = it.unapplied || []).push(pseudo || 'self')
    }
    if (kind === 'image') {
      it.label = it.alt = (e.getAttribute('alt') || e.getAttribute('aria-label') || e.getAttribute('title') || '').trim()
      if (e instanceof HTMLImageElement) it.failed = e.complete && !e.naturalWidth
    } else if (kind === 'text') {
      it.text = own(e).slice(0, 200)
      it.role = e.closest('h1,h2,h3,h4,h5,h6,[role=heading]') ? 'heading' : e.closest('button,[role=button]') ? 'button' : e.closest('a[href]') ? 'link' : 'text'
      it.clock = clockOf(it.text)
      const rg = document.createRange(); rg.selectNodeContents(e)
      const bands = []
      for (const q of rg.getClientRects()) {
        if (!q.width || !q.height) continue
        const c = q.y + q.height / 2
        if (!bands.some((y) => Math.abs(c - y) < q.height / 2)) bands.push(c)
      }
      it.lines = bands.length
    }
    items.push(it)
  }
  const selfKind = ['img', 'svg', 'canvas'].includes(root.localName) ? 'image' : own(root).length ? 'text' : 'root'
  add(root, selfKind, true)
  if (!items.length) {
    const r = root.getBoundingClientRect(), cs = getComputedStyle(root)
    throw new Error('compare transfer: "' + o.select + '" is ' + (cs.display === 'none' ? 'display: none' : cs.visibility === 'hidden' ? 'visibility: hidden' : 'zero size (' + Math.round(r.width) + '×' + Math.round(r.height) + ')') + ' here — nothing to measure; pick a visible block or open the state where it shows')
  }
  const head = root.querySelector('h1,h2,h3,h4,h5,h6,[role=heading]')
  if (selfKind === 'root') items[0].label = head ? head.innerText.trim().slice(0, 40) : o.select
  else if (selfKind === 'image' && !items[0].label) items[0].label = 'the selected image ' + items[0].box[2] + '×' + items[0].box[3]
  for (const e of root.querySelectorAll('*')) {
    if (e.closest('svg') && e.localName !== 'svg') continue
    if (e.localName === 'img' || e.localName === 'svg' || e.localName === 'canvas') { add(e, 'image'); continue }
    if (own(e).length) add(e, 'text')
    else if (['::before', '::after'].some((p) => { const s = getComputedStyle(e, p); return s.content !== 'none' && s.content !== 'normal' })) add(e, 'box')
  }
  for (const it of items) if (it.kind === 'image' && !it.label) {
    const near = items.filter((x) => x.kind === 'text' && x.text).map((x) => [Math.hypot(x.box[0] - it.box[0], x.box[1] - it.box[1]), x.text]).sort((p, q) => p[0] - q[0])[0]
    it.label = near ? 'image by «' + near[1].slice(0, 24) + '»' : 'image ' + it.box[2] + '×' + it.box[3]
  }
  return { vw, vh, items }
}

async function pagePairs(o) {
  const load = (b64) => createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }))
  const A = await load(o.a.png), B = await load(o.b.png)
  const ka = A.width / o.a.clip.width, kb = B.width / o.b.clip.width
  const cut = (im, k, clip, box, w, h) => {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h
    const x = (box[0] - clip.x) * k, y = (box[1] - clip.y) * k
    cv.getContext('2d').drawImage(im, x, y, box[2] * k, box[3] * k, 0, 0, w, h)
    return cv
  }
  const raster = (im, k, clip, box) => {
    if (box[0] < clip.x || box[1] < clip.y || box[0] + box[2] > clip.x + clip.width + 1 || box[1] + box[3] > clip.y + clip.height + 1) return null
    return [...cut(im, k, clip, box, 16, 16).getContext('2d', { willReadFrequently: true }).getImageData(0, 0, 16, 16).data]
  }
  const delta = o.images.map(([ba, bb]) => {
    const x = raster(A, ka, o.a.clip, ba), y = raster(B, kb, o.b.clip, bb)
    if (!x || !y) return null
    let n = 0; for (let i = 0; i < x.length; i++) if (i % 4 !== 3) n += Math.abs(x[i] - y[i])
    return n / (16 * 16 * 3 * 255)
  })
  const rows = o.places.filter((p) => p.a && p.b)
  let sheet = null
  if (rows.length) {
    const W = 560, PAD = 12, GAP = 24
    const pad = (b) => [b[0] - PAD, b[1] - PAD, b[2] + 2 * PAD, b[3] + 2 * PAD]
    const plan = rows.map((p) => {
      const a = pad(p.a), b = pad(p.b), s = Math.min(1, W / Math.max(a[2], b[2]), 220 / Math.max(a[3], b[3]))
      return { p, a, b, s, h: Math.max(a[3], b[3]) * s }
    })
    const cv = document.createElement('canvas')
    cv.width = 2 * W + 3 * GAP; cv.height = plan.reduce((n, r) => n + r.h + 28 + GAP, GAP)
    const g = cv.getContext('2d'); g.fillStyle = '#1b1d22'; g.fillRect(0, 0, cv.width, cv.height)
    g.font = '600 14px system-ui, sans-serif'; g.fillStyle = '#e8eaf0'
    g.fillText('reference (a)', GAP, 18); g.fillText('component (b)', 2 * GAP + W, 18)
    let y = 28
    for (const r of plan) {
      g.fillStyle = '#ffcc4d'; g.fillText(r.p.n + '  ' + r.p.title.slice(0, 90), GAP, y + 16)
      const top = y + 24
      g.drawImage(cut(A, ka, o.a.clip, r.a, Math.round(r.a[2] * ka), Math.round(r.a[3] * ka)), GAP, top, r.a[2] * r.s, r.a[3] * r.s)
      g.drawImage(cut(B, kb, o.b.clip, r.b, Math.round(r.b[2] * kb), Math.round(r.b[3] * kb)), 2 * GAP + W, top, r.b[2] * r.s, r.b[3] * r.s)
      y = top + r.h + GAP
    }
    sheet = cv.toDataURL('image/png').split(',')[1]
  }
  return { delta, sheet }
}

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()
function pairUp(A, B) {
  const pairs = [], unchecked = []
  pairs.push([A[0], B[0]])
  A = A.slice(1); B = B.slice(1)
  const texts = (L) => L.filter((x) => x.kind === 'text' && !x.clock && x.text)
  const ta = texts(A), tb = texts(B)
  for (const x of ta) {
    const k = norm(x.text), ya = ta.filter((t) => norm(t.text) === k), yb = tb.filter((t) => norm(t.text) === k)
    if (ya.length === 1 && yb.length === 1) pairs.push([x, yb[0]])
    else if (yb.length > 1 || ya.length > 1) unchecked.push('text «' + x.text.slice(0, 24) + '» (' + Math.max(ya.length, yb.length) + ' alike)')
  }
  const onlyB = tb.filter((y) => !ta.some((x) => norm(x.text) === norm(y.text)))
  if (onlyB.length) unchecked.push(onlyB.length + ' text(s) only in b, first «' + onlyB[0].text.slice(0, 24) + '»')
  const at = (x, b) => ' at ' + (b ? 'b ' : '') + x.box[0] + ',' + x.box[1]
  const ca = A.filter((x) => x.clock), cb = B.filter((x) => x.clock)
  if (ca.length === 1 && cb.length === 1) pairs.push([ca[0], cb[0]])
  else if (ca.length || cb.length) unchecked.push('time values (' + ca.length + ' and ' + cb.length + ')' + (ca.length ? ca.map((x) => at(x)).join(',') : cb.map((x) => at(x, true)).join(',')))
  const ia = A.filter((x) => x.kind === 'image'), ib = B.filter((x) => x.kind === 'image')
  const key = (x) => norm(x.alt || (/^image by /.test(x.label) ? x.label : ''))
  const used = new Set()
  if (ia.length === 1 && ib.length === 1) { pairs.push([ia[0], ib[0]]); used.add(ib[0]) }
  else {
    for (const x of ia) {
      const k = key(x), yb = k ? ib.filter((y) => key(y) === k) : []
      if (yb.length === 1 && ia.filter((z) => key(z) === k).length === 1) { pairs.push([x, yb[0]]); used.add(yb[0]) }
      else unchecked.push('image ' + (x.label ? '«' + x.label.slice(0, 30) + '»' : '') + at(x))
    }
  }
  for (const y of ib) if (!used.has(y)) unchecked.push('image ' + (y.label ? '«' + y.label.slice(0, 30) + '»' : '') + at(y, true))
  const da = A.filter((x) => x.kind === 'box'), db = B.filter((x) => x.kind === 'box')
  if (da.length === 1 && db.length === 1) pairs.push([da[0], db[0]])
  else if (da.length || db.length) unchecked.push('decorated boxes (' + da.length + ' and ' + db.length + ')' + (da[0] ? at(da[0]) : at(db[0], true)))
  return { pairs, unchecked: [...new Set(unchecked)] }
}

const nameOf = (x) => x.kind === 'root' || (x.root && x.kind === 'image') ? x.label : x.kind === 'image' ? x.label : x.text ? '«' + x.text.slice(0, 32) + (x.text.length > 32 ? '…' : '') + '»' : x.tag
const PSEUDO = (k) => k.split(' ')[0].replace('self', 'the element')
const PROP = { backgroundImage: 'background image', maskImage: 'mask', borderImageSource: 'border image' }

function observe(A, B, pairs, delta, vw) {
  const ev = []
  const add = (pri, x, y, text) => ev.push({ pri, a: x && x.box, b: y && y.box, title: nameOf(y || x) + ' · ' + text })
  const rb = B[0], ra = A[0]
  if (rb.right > 0 && rb.right > ra.right) add(100, ra, rb, 'past the right edge of the window by ' + rb.right + ' px · width ' + rb.box[2] + ' (reference ' + ra.box[2] + ')')
  if (rb.left < 0 && rb.left < ra.left) add(100, ra, rb, 'past the left edge of the window by ' + -rb.left + ' px')
  if (rb.right <= 0 && rb.left >= 0) {
    const out = B.find((x) => x !== rb && x.right > 0)
    if (out) add(95, null, out, 'past the right edge of the window by ' + out.right + ' px')
  }
  const kindName = (k) => k === 'root' ? 'a block' : k === 'image' ? 'an image' : 'a ' + k
  if (ra.kind !== rb.kind) add(99, ra, rb, 'the selected element is ' + kindName(rb.kind) + ' here, ' + kindName(ra.kind) + ' in the reference — select the same kind of element on both sides')
  let img = 0
  for (const [x, y] of pairs) {
    if (x.kind === 'image') {
      const d = delta[img++]
      const bits = []
      if (x.failed) bits.push('the reference image did not load — check the reference first')
      else if (y.failed) bits.push('did not load')
      else if (d != null && d > 0.025) bits.push('looks different — see the pair image')
      if (x.radius !== y.radius) bits.push('corner radius ' + y.radius + ' (reference ' + x.radius + ')')
      if (bits.length) add(x.failed || y.failed || (d != null && d > 0.025) ? 90 : 60, x, y, bits.join(' · '))
    }
    const gone = Object.keys(x.paint).filter((k) => !y.paint[k])
    if (gone.length) {
      const why = (y.unapplied || []).length ? ' · the CSS declares url(…) here, but it computes to none — an unquoted data: URL or a broken address?' : ''
      const ORD = ['the element', '::before', '::after']
      add(85, x, y, [...new Set(gone.map(PSEUDO))].sort((p, q) => ORD.indexOf(p) - ORD.indexOf(q)).join(' + ') + ': ' + [...new Set(gone.map((k) => PROP[k.split(' ')[1]]))].join(', ') + ' gone' + why)
    }
    if (x.clock && y.clock && x.clock !== y.clock) add(80, x, y, 'time format ' + y.clock + ' (reference ' + x.clock + ' «' + x.text + '»)')
    if (x.kind === 'text' && !x.clock && x.lines && y.lines && x.lines !== y.lines)
      add(75, x, y, y.lines + ' lines instead of ' + x.lines + (x.box[2] !== y.box[2] ? ' · width ' + y.box[2] + ' (reference ' + x.box[2] + ')' : ''))
    if (x.kind === 'text' && ['heading', 'button', 'link'].includes(x.role) && norm(x.font) !== norm(y.font))
      add(70, x, y, 'font ' + y.font + ' (reference ' + x.font + ')')
  }
  for (const y of B) if (y.unapplied && !ev.some((e) => e.b === y.box)) add(65, null, y, (y.unapplied.map((p) => p.replace('self', 'the element')).join(' + ')) + ': the CSS declares url(…), but it computes to none — an unquoted data: URL or a broken address?')
  ev.sort((p, q) => q.pri - p.pri)
  return ev
}

function text(r) {
  const top = r.places.slice(0, 6)
  const out = ['transfer · ' + r.window + ' · a = reference, b = component · ' + r.pairs + ' pairs' + (r.unchecked.length ? ' · unchecked: ' + r.unchecked.slice(0, 4).join(', ') + (r.unchecked.length > 4 ? ' +' + (r.unchecked.length - 4) + ' more' : '') : '')]
  if (!top.length && r.frameOnly) out.push('only the frame was checked: the selected block has no text, images or decoration inside — nothing else to measure here')
  else if (!top.length) out.push(r.unchecked.length ? 'no differences in the paired part — the unchecked places above were not compared' : 'nothing to check: no overflow, line count, time format, image or decoration differences in the paired places')
  for (const p of top) out.push(p.n + '  ' + p.title)
  if (r.places.length > top.length) out.push('+' + (r.places.length - top.length) + ' more (full: true)')
  if (r.sheet) out.push('pairs: ' + r.sheet + ' — each place side by side, same scale')
  if (top.length) out.push('Places to look, not verdicts: check each with the pair image, then compare again.')
  return out.join('\n')
}

module.exports = { pageTransfer, pagePairs, pairUp, observe, text }
