'use strict'

const TYPE = { align: 40, order: 80, shift: 60, shifted: 30, missing: 100, extra: 100, error: 100, box: 50, font: 40, text: 15, layout: 30, pad: 30, margin: 30, color: 20, bg: 20, radius: 10, shadow: 20, border: 20, opacity: 20 }
const typeOf = (prop) => TYPE[prop] ?? 10
function visWeight(site, stand) {
  const has = (v, w) => String(v || '').includes(w)
  if (has(stand, 'covered') && !has(site, 'covered')) return 100
  if ((has(stand, 'clipped') && !has(site, 'clipped')) || (has(stand, 'content cut') && !has(site, 'content cut'))) return 85
  return 0
}

function parseBox(s) {
  const m = /(?:(-?[\d.]+),(-?[\d.]+)\s+)?([\d.]+)×([\d.]+)/.exec(s || '')
  return m ? { x: m[1] == null ? null : +m[1], y: m[2] == null ? null : +m[2], w: +m[3], h: +m[4] } : null
}
const repeat = (rec) => { const m = /^(\d+)/.exec(String(rec?.n || '')); return m ? +m[1] : 1 }

function magnitude(prop, site, stand) {
  if (prop === 'box') {
    const a = parseBox(site), b = parseBox(stand)
    if (!a || !b) return 1
    const rel = Math.max(Math.abs(a.w - b.w) / Math.max(a.w, 1), Math.abs(a.h - b.h) / Math.max(a.h, 1))
    return Math.min(1, Math.max(0.2, rel * 4))
  }
  if (prop === 'opacity') {
    const op = (v) => (/^[\d.]+$/.test(String(v ?? '').trim()) ? +v : 1)
    if (op(stand) <= 0.4 && op(site) > 0.8) return 4
  }
  const num = (v) => (String(v ?? '').match(/-?\d+(\.\d+)?/g) || []).map(Number)
  const x = num(site), y = num(stand)
  if (x.length && x.length === y.length) {
    const rel = Math.max(...x.map((v, i) => Math.abs(v - y[i]) / Math.max(Math.abs(v), 1)))
    return Math.min(1, Math.max(0.2, rel * 3))
  }
  return 1
}

function entriesOf(g, site, stand) {
  const out = []
  for (const line of g.diff) {
    const m = /^(.*?)(?:\.(\w+))?: (.*) → (.*)$/.exec(line)
    if (!m) continue
    const whole = !site !== !stand && /^(present → missing|missing → present)$/.test(m[3] + ' → ' + m[4])
    const prop = whole ? (site ? 'missing' : 'extra') : m[2] || (site && !stand ? 'missing' : !site && stand ? 'extra' : 'error')
    const w = prop === 'vis' ? visWeight(m[3], m[4]) : typeOf(prop) * magnitude(prop, m[3], m[4])
    if (prop === 'vis' && !w) continue
    if (prop === 'anim') continue
    out.push({ prop, site: m[3], stand: m[4], w })
  }
  return out
}
const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim()
function noise(spec, siteSpec, standSpec) {
  const gone = [], extra = []
  for (const g of spec.groups) {
    const a = siteSpec[g.selector], b = standSpec[g.selector]
    if (a && !b && a.text) gone.push(norm(a.text))
    if (!a && b && b.text) extra.push(norm(b.text))
  }
  const strip = (t, list) => norm(list.reduce((x, w) => (w ? x.split(w).join(' ') : x), norm(t)))
  const shuffled = new Set()
  const bases = new Set(Object.keys(siteSpec).filter((k) => /\[\d+\]$/.test(k)).map((k) => k.replace(/\[\d+\]$/, '')))
  for (const b of bases) {
    const keys = Object.keys(siteSpec).filter((k) => k.startsWith(b + '['))
    const x = keys.map((k) => norm(siteSpec[k]?.text)), y = keys.map((k) => norm(standSpec[k]?.text))
    if (x.join('\n') !== y.join('\n') && [...x].sort().join('\n') === [...y].sort().join('\n')) shuffled.add(b)
  }
  return (sel, e) => {
    if (e.prop !== 'text') return false
    if (shuffled.has(sel.replace(/\[\d+\]$/, ''))) return true
    if (norm(e.site).replace(/\d/g, '0') === norm(e.stand).replace(/\d/g, '0') && CLOCK.test(e.site) && CLOCK.test(e.stand)) return true
    const both = gone.concat(extra)
    return both.length > 0 && strip(e.site, both) === strip(e.stand, both)
  }
}
const CLOCK = /\d{1,2}:\d{2}|\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./]\d{2,4}|\bago\b|назад|сегодня|today|yesterday|вчера/i
const CAUSE = ['font', 'pad', 'layout', 'margin']
function explains(c, box) {
  if (!CAUSE.includes(c.prop)) return false
  if (c.prop === 'font') return true
  const a = parseBox(box.site), b = parseBox(box.stand)
  if (!a || !b) return false
  if (c.prop === 'pad') {
    const sides = (v) => { const n = (String(v || '').match(/-?[\d.]+/g) || ['0']).map(Number); const [t, r = t, bt = t, l = r] = n; return { h: r + l, v: t + bt } }
    const x = sides(c.site), y = sides(c.stand)
    return Math.abs(a.w - b.w) <= Math.abs(x.h - y.h) + 2 && Math.abs(a.h - b.h) <= Math.abs(x.v - y.v) + 2
  }
  return Math.max(Math.abs(a.w - b.w) / Math.max(a.w, 1), Math.abs(a.h - b.h) / Math.max(a.h, 1)) < 0.25
}
function rank(spec, siteSpec, standSpec, view, isAcc = () => false) {
  const W = view?.w || 1440, H = view?.h || 900
  const issues = [], accepted = []
  const skip = noise(spec, siteSpec, standSpec)
  const changes = []
  for (const k of new Set([...Object.keys(siteSpec), ...Object.keys(standSpec)])) {
    const a = parseBox(siteSpec[k]?.box), b = parseBox(standSpec[k]?.box)
    if (a && !b) changes.push({ k, at: a, dh: a.h, dw: 0 }); else if (!a && b) changes.push({ k, at: b, dh: b.h, dw: 0 })
    else if (a && b && (Math.abs(a.h - b.h) > 1 || Math.abs(a.w - b.w) > 1)) changes.push({ k, at: a, dh: Math.abs(a.h - b.h), dw: Math.abs(a.w - b.w) })
    else if (a && b && a.x != null && b.x != null && (Math.abs(a.x - b.x) > 2 || Math.abs(a.y - b.y) > 2)) changes.push({ k, at: a, dh: 0, dw: 0, moved: true })
  }
  const byChild = (sel, e, text) => {
    const a = parseBox(text ? siteSpec[sel]?.box : e.site), b = parseBox(text ? standSpec[sel]?.box : e.stand)
    if (!a || !b || a.x == null || b.x == null || Math.abs(a.w - b.w) > 1) return false
    const big = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), r: Math.max(a.x + a.w, b.x + b.w), btm: Math.max(a.y + a.h, b.y + b.h) }
    return changes.some((c) => c.k !== sel && (c.dh > 1 || (text && c.moved)) && c.at.x != null && c.at.x >= big.x - 1 && c.at.y >= big.y - 1 && c.at.x + c.at.w <= big.r + 1 && c.at.y + c.at.h <= big.btm + 1)
  }
  for (const g of spec.groups) {
    const site = siteSpec[g.selector], stand = standSpec[g.selector]
    const textW = (e) => e.prop === 'box' && site?.text && stand?.text && norm(site.text) !== norm(stand.text) && (() => { const x = parseBox(e.site), y = parseBox(e.stand); return x && y && Math.abs(x.h - y.h) <= 1 })()
    const all = entriesOf(g, site, stand).filter((e) => !skip(g.selector, e) && !(e.prop === 'box' && sameSize(e.site, e.stand)) && !textW(e))
    if (!all.length) continue
    const base = g.selector.replace(/\[\d+\]$/, '')
    const open = all.filter((x) => !isAcc({ selector: base, ...x }))
    const pool = open.length ? open : all
    const inner = (e) => (e.prop === 'box' || e.prop === 'text') && byChild(g.selector, e, e.prop === 'text')
    const own = pool.filter((e) => !inner(e))
    const pool2 = own.length ? own : pool.map((e) => (inner(e) ? { ...e, w: e.w * 0.3 } : e))
    let best = pool2.reduce((p, q) => (q.w > p.w ? q : p))
    if (best.prop === 'box') {
      const c = pool2.filter((x) => explains(x, best)).sort((p, q) => CAUSE.indexOf(p.prop) - CAUSE.indexOf(q.prop))[0]
      if (c) best = { ...c, w: Math.max(c.w, best.w) }
    }
    const box = parseBox(site?.box) || parseBox(stand?.box)
    const share = box ? Math.min(1, (box.w * box.h) / (W * H)) : 0.05
    const area = 0.7 + 0.8 * Math.sqrt(share)            // 0,7–1,5
    const top = box && box.y != null && box.y < H ? 1.3 : 1
    const times = repeat(site) > 1 ? repeat(site) : 1
    const score = Math.round(best.w * area * top)
    const issue = { key: g.selector, selector: g.selector, n: site?.n || stand?.n, prop: best.prop, site: best.site, stand: best.stand, more: open.length - 1,
      acc: all.length - open.length, times, score, level: score >= 70 ? 'critical' : score >= 30 ? 'notable' : 'minor',
      siteBox: parseBox(site?.box), standBox: parseBox(stand?.box) }
    ;(open.length ? issues : accepted).push(issue)
  }
  for (const x of spatial(siteSpec, standSpec)) {
    const box = parseBox(siteSpec[x.selector]?.box)
    const share = box ? Math.min(1, (box.w * box.h) / (W * H)) : 0.05
    const score = Math.round(x.w * (0.7 + 0.8 * Math.sqrt(share)) * (box && box.y < H ? 1.3 : 1))
    const issue = { key: x.prop + ':' + [x.selector, ...(x.also || [])].join(','), ...x, more: 0, acc: 0, times: 1, score,
      level: score >= 70 ? 'critical' : score >= 30 ? 'notable' : 'minor', siteBox: box, standBox: parseBox(standSpec[x.selector]?.box) }
    ;(isAcc({ selector: x.selector, prop: x.prop, site: x.site, stand: x.stand }) ? accepted : issues).push(issue)
  }
  return { issues: same(instances(issues)).sort((a, b) => b.score - a.score), accepted: instances(accepted) }
}
const sameSize = (a, b) => { const x = parseBox(a), y = parseBox(b); return !!(x && y && Math.abs(x.w - y.w) <= 1 && Math.abs(x.h - y.h) <= 1) }
function spatial(siteSpec, standSpec) {
  const P = []
  for (const k of Object.keys(siteSpec)) {
    if (/\[\d+\]$/.test(k) || siteSpec[k]?.anim || standSpec[k]?.anim) continue
    const a = parseBox(siteSpec[k]?.box), b = parseBox(standSpec[k]?.box)
    if (!a || !b || a.x == null || b.x == null || !sameSize(siteSpec[k].box, standSpec[k].box)) continue
    if (!a.w || !a.h) continue
    P.push({ k, a, b, dx: b.x - a.x, dy: b.y - a.y })
  }
  if (P.length < 2) return []
  const ch = []
  for (const k of new Set([...Object.keys(siteSpec), ...Object.keys(standSpec)])) {
    const a = parseBox(siteSpec[k]?.box), b = parseBox(standSpec[k]?.box)
    if (a && !b) ch.push({ k, at: a, dh: -a.h, dw: -a.w }); else if (!a && b) ch.push({ k, at: b, dh: b.h, dw: b.w })
    else if (a && b && (Math.abs(a.h - b.h) > 1 || Math.abs(a.w - b.w) > 1)) ch.push({ k, at: a, dh: b.h - a.h, dw: b.w - a.w })
  }
  const inBox = (c, d) => c.at.x >= d.at.x - 1 && c.at.y >= d.at.y - 1 && c.at.x + c.at.w <= d.at.x + d.at.w + 1 && c.at.y + c.at.h <= d.at.y + d.at.h + 1
  const outerOf = (l) => l.filter((c) => !l.some((d) => d !== c && inBox(c, d) && !inBox(d, c)))
  for (const p of P) {
    const above = outerOf(ch.filter((c) => c.at.x != null && c.at.y != null && c.at.y + c.at.h <= p.a.y + 1))
    const left = outerOf(ch.filter((c) => c.at.x != null && c.at.x + c.at.w <= p.a.x + 1 && c.at.y < p.a.y + p.a.h && c.at.y + c.at.h > p.a.y))
    p.ey = above.reduce((n, c) => n + c.dh, 0); p.ex = left.reduce((n, c) => n + c.dw, 0)
    p.uy = p.dy - p.ey; p.ux = p.dx - p.ex
  }
  const med = (v) => { const s = [...v].sort((p, q) => p - q); return s[Math.floor(s.length / 2)] }
  const mx = med(P.map((p) => p.ux)), my = med(P.map((p) => p.uy))
  const out = [], done = new Set()
  const cy = (r) => r.y + r.h / 2, cx = (r) => r.x + r.w / 2
  const overlap = (p, q, ax) => (ax === 'x' ? Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) : Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y)) > 0
  const swaps = []
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const p = P[i], q = P[j]
    if (done.has(p.k) || done.has(q.k)) continue
    const vert = overlap(p.a, q.a, 'x') && Math.sign(cy(p.a) - cy(q.a)) * Math.sign(cy(p.b) - cy(q.b)) < 0 && Math.abs(cy(p.a) - cy(q.a)) > 4
    const hor = overlap(p.a, q.a, 'y') && Math.sign(cx(p.a) - cx(q.a)) * Math.sign(cx(p.b) - cx(q.b)) < 0 && Math.abs(cx(p.a) - cx(q.a)) > 4
    if (!vert && !hor) continue
    const [f, s2] = (vert ? cy(p.a) < cy(q.a) : cx(p.a) < cx(q.a)) ? [p, q] : [q, p]
    swaps.push({ f, s: s2, vert, v: Math.round(f.dy) + ',' + Math.round(f.dx) })
    done.add(p.k); done.add(q.k)
  }
  const byV = new Map()
  for (const w of swaps) { const k = w.v + (w.vert ? 'v' : 'h'); if (!byV.has(k)) byV.set(k, []); byV.get(k).push(w) }
  for (const ws of byV.values()) {
    const A = ws.map((w) => w.f.k), B = ws.map((w) => w.s.k), rel = ws[0].vert ? 'above' : 'before'
    const L = (x) => x.slice(0, 3).join(', ') + (x.length > 3 ? ' +' + (x.length - 3) : '')
    out.push({ selector: A[0], also: [...A.slice(1), ...B], prop: 'order', site: L(A) + ' ' + rel + ' ' + L(B), stand: L(B) + ' ' + rel + ' ' + L(A), w: TYPE.order })
  }
  const dir = (dx, dy) => [dy ? (dy > 0 ? 'down ' : 'up ') + Math.abs(dy) + 'px' : '', dx ? (dx > 0 ? 'right ' : 'left ') + Math.abs(dx) + 'px' : ''].filter(Boolean).join(', ')
  const real = (u, e) => Math.abs(u) > 2 && !(e && Math.sign(u) === Math.sign(e) && Math.abs(u) <= Math.max(Math.abs(e) * 0.35, Math.min(32, Math.abs(e))))
  const rest = P.filter((p) => !done.has(p.k)).map((p) => ({ ...p, rx: Math.round(p.ux - mx), ry: Math.round(p.uy - my) }))
    .filter((p) => real(p.rx, p.ex) || real(p.ry, p.ey))
  const groups = []
  for (const p of rest) {
    const g = groups.find((x) => Math.abs(x.rx - p.rx) <= 1 && Math.abs(x.ry - p.ry) <= 1)
    if (g) g.items.push(p); else groups.push({ rx: p.rx, ry: p.ry, items: [p] })
  }
  for (const g of groups) {
    const d = Math.max(Math.abs(g.rx), Math.abs(g.ry)), mag = Math.min(1, Math.max(0.2, d / 24))
    const ks = g.items.map((p) => p.k)
    const still = g.items.every((p) => Math.abs(p.dx) <= 1 && Math.abs(p.dy) <= 1)
    const st = dir(g.rx, g.ry) + (still ? ' vs the rest (itself in place; the rest moved ' + dir(Math.round(mx), Math.round(my)) + ')' : '')
    if (ks.length >= 2) out.push({ selector: ks[0], also: ks.slice(1), prop: 'shifted', site: '0', stand: st, w: TYPE.shifted * mag })
    else out.push({ selector: ks[0], prop: 'shift', site: '0', stand: st, w: TYPE.shift * Math.max(mag, 0.5) })
  }
  return out
}
function same(list) {
  const out = [], by = new Map()
  for (const i of list) {
    if (i.idx || i.also || !['bg', 'color', 'border', 'shadow', 'radius', 'font'].includes(i.prop)) { out.push(i); continue }
    const k = i.prop + '|' + i.site + '|' + i.stand
    if (!by.has(k)) { const x = { ...i, also: [] }; by.set(k, x); out.push(x); continue }
    const x = by.get(k)
    x.also.push(i.selector); x.top = Math.max(x.top ?? x.score, i.score); x.score = x.top + Math.min(15, 5 * x.also.length)
    x.key = [x.selector, ...x.also].join(',')
  }
  for (const x of out) { delete x.top; if (x.also && !x.also.length && !['order', 'shifted'].includes(x.prop)) delete x.also }
  return out
}
function instances(list) {
  const out = [], by = new Map()
  for (const i of list) {
    const m = /^(.*)\[(\d+)\]$/.exec(i.selector)
    if (!m) { out.push(i); continue }
    const k = m[1] + '|' + i.prop + '|' + i.site + '|' + i.stand
    if (!by.has(k)) { const x = Object.assign({}, i, { selector: m[1], idx: [] }); by.set(k, x); out.push(x) }
    const x = by.get(k)
    x.idx.push(+m[2]); x.score = Math.max(x.score, i.score); x.of = Math.max(+String(i.n || 0) || 0, x.of || 0)
  }
  for (const x of out) if (x.idx) {
    x.of = x.of || x.idx.length
    x.times = x.idx.length
    x.key = x.selector + '[' + (x.idx.length === x.of ? 'all' : x.idx.join(',')) + ']'
    x.level = x.score >= 70 ? 'critical' : x.score >= 30 ? 'notable' : 'minor'
  }
  return out
}

const memory = new Map()
const signature = (i) => JSON.stringify([i.prop, i.site, i.stand])
function number(pair, issues, check) {
  const prev = memory.get(pair) || { next: 1, ids: new Map(), vals: new Map() }
  const now = new Set(issues.map((i) => i.key))
  const fixed = [], dropped = [], changed = []
  const comparable = prev.scope === check?.scope
  for (const [k, id] of prev.ids) if (!now.has(k)) {
    if (comparable && check?.equal.has(k)) fixed.push(id)
    else dropped.push(id)
    prev.ids.delete(k)
    prev.vals.delete(k)
  }
  prev.scope = check?.scope
  let fresh = 0
  for (const i of issues) {
    if (!prev.ids.has(i.key)) { prev.ids.set(i.key, prev.next++); if (memory.has(pair)) fresh++ }
    i.id = prev.ids.get(i.key)
    const value = signature(i)
    if (comparable && prev.vals.has(i.key) && prev.vals.get(i.key) !== value) changed.push(i.id)
    prev.vals.set(i.key, value)
  }
  const first = !memory.has(pair)
  memory.set(pair, prev)
  return { fixed, fresh, first, changed, dropped }
}

const fs = require('fs'), path = require('path'), os = require('os')
const acceptedFile = (home) => path.join(home || os.homedir(), '.mokt', 'compare', 'accepted.json')
const sameDiff = (x, i) => x.selector === i.selector && x.prop === i.prop && x.stand === i.stand && x.site === i.site
function loadAccepted(pair, home) {
  try { return JSON.parse(fs.readFileSync(acceptedFile(home), 'utf8'))[pair] || [] } catch (_e) { return [] }
}
function accept(pair, acc, spec, siteSpec, standSpec, shown, home) {
  let list = loadAccepted(pair, home)
  const unknown = [], changed = []
  if (acc === undefined) return { list, unknown, changed }
  if (acc === 'none' || (Array.isArray(acc) && !acc.length)) list = []
  else for (const v of [].concat(acc)) {
    const byNum = typeof v === 'number' || /^#?\d+$/.test(v)
    const add = []
    if (byNum) {
      const i = shown.find((x) => x.id === +String(v).replace('#', ''))
      if (i && i.changed) { changed.push('#' + i.id); continue }
      if (i) add.push({ selector: i.selector, prop: i.prop, site: i.site, stand: i.stand })
    } else {
      for (const g of spec.groups.filter((x) => x.selector === v || x.selector.startsWith(v + '[')))
        for (const e of entriesOf(g, siteSpec[g.selector], standSpec[g.selector])) add.push({ selector: v, prop: e.prop, site: e.site, stand: e.stand })
    }
    if (!add.length) unknown.push(v)
    for (const x of add) if (!list.some((y) => sameDiff(y, x))) list.push({ ...x, at: new Date().toISOString().slice(0, 10) })
  }
  const file = acceptedFile(home), db = (() => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch (_e) { return {} } })()
  if (list.length) db[pair] = list; else delete db[pair]
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(db, null, 1))
  return { list, unknown, changed }
}
const isAccepted = (list) => (x) => list.some((y) => sameDiff(y, x))

function peek(pair, issues) {
  const prev = memory.get(pair)
  return issues.map((i) => Object.assign({}, i, { id: prev && prev.ids.get(i.key),
    changed: !!(prev && prev.vals.has(i.key) && prev.vals.get(i.key) !== signature(i)) }))
}

function short(prop, stand, site) {
  if (prop === 'text') return 'text «' + stand + '» → «' + site + '»'
  const a = String(stand).split(' '), b = String(site).split(' ')
  if (a.length < 3 || a.length !== b.length) return prop + ' ' + stand + ' → ' + site
  const idx = a.map((x, i) => (x !== b[i] ? i : -1)).filter((i) => i >= 0)
  if (!idx.length || idx.length > 2) return prop + ' ' + stand + ' → ' + site
  return idx.map((i) => {
    const label = i > 0 && !/\d/.test(a[i - 1]) && !idx.includes(i - 1) ? a[i - 1] : prop
    return label + ' ' + a[i] + ' → ' + b[i]
  }).join(', ')
}

function describe(i) {
  const what = i.prop === 'missing' ? 'missing on the stand'
    : i.prop === 'extra' ? 'extra on the stand (not on the site)'
      : i.prop === 'error' ? 'selector error'
        : i.prop === 'vis' ? i.stand + ' (not on the site)'
        : i.prop === 'order' ? (i.also.length > 1 ? 'rows swapped: ' : 'order swapped: ') + i.stand + ' (site: ' + i.site + ')'
        : i.prop === 'shift' ? 'moved ' + i.stand + ' against the rest (size the same)'
        : i.prop === 'shifted' ? 'shifted ' + i.stand + ' together with ' + i.also.slice(0, 3).join(', ') + (i.also.length > 3 ? ' +' + (i.also.length - 3) : '')
        : short(i.prop, i.stand, i.site)
  const inst = i.idx ? (i.times === 1 ? ' · #' + i.idx[0] + ' of ' + i.of : ' · ×' + i.times + (i.times < i.of ? ' of ' + i.of : '')) : i.times > 1 ? ' · ×' + i.times : ''
  const sel = i.also && i.also.length && !['order', 'shifted'].includes(i.prop) ? i.selector + ', ' + i.also.slice(0, 3).join(', ') + (i.also.length > 3 ? ' +' + (i.also.length - 3) : '') : i.selector
  return '#' + i.id + ' ' + sel + ' — ' + what + inst + (i.more ? ' · +' + i.more + ' more' : '') + (i.acc ? ' · ' + i.acc + ' accepted' : '')
}

function text(r, issues, memo, mapFile, view, acc = {}) {
  const crit = issues.filter((i) => i.level === 'critical').length
  const nAcc = (acc.accepted || []).length + issues.reduce((n, i) => n + (i.acc || 0), 0)
  const rating = acc.empty ? 'no pairs' : r.score + '/100' + (nAcc ? ' raw' : '') + ' · ' + r.verdict
  const head = rating + ' · ' + issues.length + ' issue' + (issues.length === 1 ? '' : 's')
    + (crit ? ' · ' + crit + ' critical' : '') + (nAcc ? ' · ' + nAcc + ' accepted' : '') + (view ? ' · ' + view.w + '×' + view.h : '')
  const lines = [head + (acc.coverage ? ' · ' + acc.coverage : '')]
  const ids = (label, list) => list?.length && label + ': #' + list.slice(0, 5).join(', #') + (list.length > 5 ? ' +' + (list.length - 5) : '')
  const delta = [ids('fixed', memo.fixed), ids('changed', memo.changed), ids('off map', memo.dropped), memo.fresh && 'new: ' + memo.fresh].filter(Boolean)
  if (delta.length) lines.push(delta.join(' · '))
  if (!issues.length && !acc.empty) lines.push(nAcc ? 'no open differences — only the accepted ones' : 'no differences in the measured selectors')
  for (const i of issues.slice(0, 5)) lines.push(describe(i))
  const tail = []
  if (issues.length > 5) tail.push(issues.length - 5 + ' more (full: true — all)')
  if (mapFile) tail.push('map: ' + mapFile)
  if (tail.length) lines.push(tail.join(' · '))
  const whole = acc.accepted || []
  if (whole.length) lines.push('accepted by the designer, leave as is: ' + whole.slice(0, 4).map((i) => '#' + i.id + ' ' + i.selector + ' ' + i.prop).join(', ') + (whole.length > 4 ? ' +' + (whole.length - 4) : ''))
  if (acc.unknown && acc.unknown.length) lines.push('accept: not on this map — ' + acc.unknown.join(', '))
  if (acc.changed && acc.changed.length) lines.push('accept: ' + acc.changed.join(', ') + ' changed since the last map — not accepted; look at the new values and accept again')
  if (acc.unchecked && acc.unchecked.length) lines.push('unchecked: ' + acc.unchecked.slice(0, 4).join(', ') + ' — matched neither side')
  if (issues.length) lines.push('values: stand → site. Intentional? accept: [N].')
  return lines.join('\n')
}

async function drawMap({ image, url, frames, k }) {
  if (location.href !== url) throw new Error('compare: the canvas tab navigated away')
  const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(image) : Uint8Array.from(atob(image), (c) => c.charCodeAt(0))
  const img = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0)
  const s = k || 1
  const col = (f) => (f.level === 'critical' ? '#ff3b30' : '#ff9500')
  const pad = 2 * s
  for (const f of frames.slice().reverse()) {
    ctx.lineWidth = 2 * s; ctx.strokeStyle = col(f); ctx.setLineDash(f.dashed ? [6 * s, 4 * s] : [])
    ctx.strokeRect(f.x * s - pad, f.y * s - pad, Math.max(4, f.w * s) + 2 * pad, Math.max(4, f.h * s) + 2 * pad)
  }
  ctx.setLineDash([])
  const fs = 13 * s, placed = []
  ctx.font = '600 ' + fs + 'px -apple-system, system-ui, sans-serif'; ctx.textBaseline = 'middle'
  const hit = (r) => placed.some((q) => r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h)
  for (const f of frames) {
    const label = String(f.id), tw = ctx.measureText(label).width + 10 * s, th = fs + 6 * s
    const x = f.x * s - pad, y = f.y * s - pad
    const r = { x: Math.max(0, Math.min(x, c.width - tw)), y: y - th >= 0 ? y - th : y, w: tw, h: th }
    for (let n = 0; hit(r) && n < 20; n++) r.x = Math.min(r.x + tw + 2 * s, c.width - tw)
    placed.push(r)
    ctx.fillStyle = col(f); ctx.fillRect(r.x, r.y, r.w, r.h)
    ctx.fillStyle = '#fff'; ctx.fillText(label, r.x + 5 * s, r.y + r.h / 2)
  }
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'))
  const buf = new Uint8Array(await blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
  return btoa(bin)
}

function frames(issues, clip) {
  const out = []
  for (const i of issues.slice(0, 5)) {
    const own = i.standBox && i.standBox.x != null ? i.standBox : null
    const b = own || (i.siteBox && i.siteBox.x != null ? i.siteBox : null)
    if (!b) continue
    const x = b.x - clip.x, y = b.y - clip.y
    if (x + b.w < 0 || y + b.h < 0 || x > clip.width || y > clip.height) continue
    out.push({ id: i.id, level: i.level, x, y, w: b.w, h: b.h, dashed: !own })
  }
  return out
}

module.exports = { rank, number, peek, accept, isAccepted, loadAccepted, text, frames, drawMap, parseBox, _memory: memory }
