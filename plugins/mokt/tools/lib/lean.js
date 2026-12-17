'use strict'

const SVG_MIN = 300
const DATA_MIN = 100
const URL_MAX = 80

const kb = (n) => (n / 1024 < 10 ? (n / 1024).toFixed(1) : Math.round(n / 1024)) + ' KB'

function svgSpans(html) {
  const re = /<svg(?=[\s>/])|<\/svg\s*>/gi
  const out = []; let depth = 0, start = -1, n = 0, first = 0, m
  while ((m = re.exec(html))) {
    if (m[0][1] !== '/') {
      n++
      const end = html.indexOf('>', m.index)
      const selfClosed = end > 0 && html[end - 1] === '/'
      if (depth === 0) { start = m.index; first = n }
      if (selfClosed) { if (depth === 0) out.push({ start, end: end + 1, n: first }); continue }
      depth++
    } else if (depth > 0) {
      depth--
      if (depth === 0) out.push({ start, end: m.index + m[0].length, n: first })
    }
  }
  return { spans: out, total: n }
}

const attrOf = (tag, name) => { const m = new RegExp('\\s' + name + '="([^"]*)"', 'i').exec(tag); return m ? m[1] : undefined }

const round = (v) => String(v).replace(/-?\d+\.\d{3,}/g, (x) => String(+(+x).toFixed(2)))

function svgInfo(s) {
  const tag = s.slice(0, s.indexOf('>') + 1)
  const w = attrOf(tag, 'width'), h = attrOf(tag, 'height'), vb = attrOf(tag, 'viewBox')
  const parts = []
  if (w && h) parts.push(round(w) + '×' + round(h))
  if (vb) parts.push('viewBox ' + round(vb))
  const paint = []
  if (/currentColor/i.test(s)) paint.push('currentColor')
  if (/<(linearGradient|radialGradient)\b/i.test(s)) paint.push('gradient')
  const colors = [...new Set((s.match(/\s(?:fill|stroke|stop-color)="(#[0-9a-f]{3,8}|rgba?\([^"]*\))"/gi) || []).map((x) => x.split('"')[1].toLowerCase()))]
  if (colors.length) paint.push(colors.slice(0, 3).join(' ') + (colors.length > 3 ? ' +' + (colors.length - 3) : ''))
  if (paint.length) parts.push(paint.join(' · '))
  const shapes = (s.match(/<(path|circle|rect|ellipse|line|polyline|polygon|use|image|text)\b/gi) || []).length
  if (shapes) parts.push(shapes + (shapes === 1 ? ' shape' : ' shapes'))
  const use = /<use\b[^>]*\s(?:xlink:)?href="([^"]*)"/i.exec(s)
  if (use) parts.push('use ' + shortUrl(use[1]))
  const keep = (tag.match(/\s(?:class|id|role|aria-[\w-]+|width|height|viewBox|focusable)="[^"]*"/gi) || []).join('')
  const style = attrOf(tag, 'style')
  return { text: parts.join(' · '), open: '<svg' + keep + (style && style.length <= 80 ? ' style="' + style + '"' : '') }
}

function shortUrl(u, force) {
  if ((!force && u.length <= URL_MAX) || /^data:/i.test(u) || !/\//.test(u)) return u
  const m = /^([^?#]*)([?#].*)?$/.exec(u)
  const inner = /[?&](?:amp;)?url=([^&]+)/.exec(m[2] || '')
  if (inner) { let x = inner[1]; try { x = decodeURIComponent(x) } catch (_e) {  } return '…/' + (x.split('?')[0].split('/').filter(Boolean).pop() || x).slice(0, 60) + ' (resized)' }
  const name = (m[1].split('/').filter(Boolean).pop() || m[1]).slice(0, 60)
  return '…/' + name + (m[2] ? m[2][0] + '…' : '')
}

function leanView(html, css = '', where = {}) {
  const refs = [], counts = new Map()
  let cut = 0
  const note = (id) => counts.set(id, (counts.get(id) || 0) + 1)

  // 1. SVG
  const { spans, total } = svgSpans(html)
  const svgIds = new Map()
  let out = '', at = 0
  for (const sp of spans) {
    const s = html.slice(sp.start, sp.end)
    if (s.length <= SVG_MIN) continue
    let id = svgIds.get(s)
    const info = svgInfo(s)
    if (!id) {
      id = 'V' + (svgIds.size + 1); svgIds.set(s, id)
      refs.push({ id, line: id + ' svg #' + sp.n + ' of ' + total + (where.file ? ' in the file' : '') + (info.text ? ' · ' + info.text : '') + ' · ' + kb(s.length) })
    }
    note(id)
    const short = info.open + ' data-lean="' + id + '"></svg>'
    out += html.slice(at, sp.start) + short; at = sp.end; cut += s.length - short.length
  }
  html = out + html.slice(at)

  const dataIds = new Map()
  const dataRef = (d) => {
    let id = dataIds.get(d)
    if (!id) {
      id = 'I' + (dataIds.size + 1); dataIds.set(d, id)
      const type = (/^data:([^;,]*)/i.exec(d) || [])[1] || 'data'
      refs.push({ id, line: id + ' ' + type + ' · ' + kb(d.length) })
    }
    note(id)
    const short = 'data:' + ((/^data:([^;,]*)/i.exec(d) || [])[1] || '') + ',…' + id
    cut += d.length - short.length
    return short
  }
  const DATA_IN_ATTR = /data:[^\s"]*?(?=&quot;|\s|"|$|\)(?![^\s"]*\)))/gi
  html = html.replace(/(\s(?:src|srcset|href|xlink:href|poster|style|data-src|data-srcset)=")([^"]*)"/gi, (all, head, val) => {
    let v = val.replace(DATA_IN_ATTR, (d) => (d.length >= DATA_MIN ? dataRef(d) : d))
    v = longUrls(head, v)
    return head + v + '"'
  })

  function longUrls(head, v) {
    const name = head.trim().replace(/=".*/, '').toLowerCase()
    if (name === 'srcset' || name === 'data-srcset') {
      if (v.length <= URL_MAX) return v
      const items = v.split(/,\s+/).map((x) => x.trim()).filter(Boolean)
      const desc = items.map((x) => x.split(/\s+/)[1]).filter(Boolean)
      const first = items[0] ? items[0].split(/\s+/)[0] : ''
      const s = items.length + ' variants' + (desc.length ? ' ' + desc[0] + '–' + desc[desc.length - 1] : '') + ': ' + shortUrl(first, true)
      cut += v.length - s.length
      return s
    }
    if (name === 'style') return v.replace(/url\(&quot;(.*?)&quot;\)|url\(([^)&]*)\)/gi, (m, a, b) => { const u = a || b; const s = shortUrl(u); if (s === u) return m; cut += u.length - s.length; return m.replace(u, s) })
    const s = shortUrl(v); cut += v.length - s.length; return s
  }

  css = css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]*))\s*\)/gi, (m, a, b, c) => {
    const u = a !== undefined ? a : b !== undefined ? b : c
    if (/^data:/i.test(u)) return u.length >= DATA_MIN ? 'url(' + dataRef(u) + ')' : m
    const s = shortUrl(u); if (s === u) return m
    cut += u.length - s.length
    return 'url(' + s + ')'
  })

  const lines = refs.map((r) => r.line + (counts.get(r.id) > 1 ? ' · ×' + counts.get(r.id) : ''))
  return { html, cssText: css, refs: lines, cut }
}

module.exports = { leanView, svgSpans, shortUrl }
