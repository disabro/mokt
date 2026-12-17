
function pageSpec(o) {
  const hex = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return c
    const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    if (a === 0) return 'transparent'
    const h = '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
    return a < 1 ? h + ' ' + Math.round(a * 100) + '%' : h
  }
  const n = (v) => String(v).replace(/(-?\d+\.\d+)px/g, (m, x) => +(+x).toFixed(1) + 'px')
  const colors = (v) => n(String(v).replace(/rgba?\([^)]+\)/g, (c) => hex(c)))
  const four = (cs, p, suf = '') => { const v = ['Top', 'Right', 'Bottom', 'Left'].map((s) => cs[p + s + suf]); return n(v.every((x) => x === v[0]) ? v[0] : v.join(' ')) }
  const short = (x) => x.id ? '#' + x.id : x.tagName.toLowerCase() + (x.classList[0] ? '.' + x.classList[0] : '')
  function visOf(e) {
    const out = []
    const r = e.getBoundingClientRect()
    if (!r.width || !r.height) return ''
    let l = r.left, t = r.top, rt = r.right, b = r.bottom, by = null
    for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const ps = getComputedStyle(p)
      if (ps.position === 'fixed') break
      const hid = (v) => v === 'hidden' || v === 'clip'
      if (!hid(ps.overflowX) && !hid(ps.overflowY)) continue
      const q = p.getBoundingClientRect()
      const nl = hid(ps.overflowX) ? Math.max(l, q.left + p.clientLeft) : l, nr = hid(ps.overflowX) ? Math.min(rt, q.left + p.clientLeft + p.clientWidth) : rt
      const nt = hid(ps.overflowY) ? Math.max(t, q.top + p.clientTop) : t, nb = hid(ps.overflowY) ? Math.min(b, q.top + p.clientTop + p.clientHeight) : b
      if (nl > l + 1 || nr < rt - 1 || nt > t + 1 || nb < b - 1) by ||= p
      l = nl; rt = nr; t = nt; b = nb
    }
    if (by) {
      const cut = rt <= l || b <= t ? 'hidden' : [['top', t - r.top], ['bottom', r.bottom - b], ['left', l - r.left], ['right', r.right - rt]].filter(([, v]) => v > 1).map(([k, v]) => k + ' ' + Math.round(v) + 'px').join(', ')
      out.push('clipped ' + cut + ' by ' + short(by))
    }
    const cs = getComputedStyle(e)
    if ((cs.textOverflow === 'ellipsis' || !e.childElementCount) && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') && !/auto|scroll/.test(cs.overflowX + cs.overflowY)
      && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)) out.push('content cut' + (cs.textOverflow === 'ellipsis' ? ' (ellipsis)' : ''))
    if (!by || (rt > l && b > t)) {
      const sx = scrollX, sy = scrollY
      let q = e.getBoundingClientRect()
      if (q.bottom < 0 || q.top > innerHeight || q.right < 0 || q.left > innerWidth) { e.scrollIntoView({ block: 'center', inline: 'center' }); q = e.getBoundingClientRect() }
      let n = 0, other = null
      for (const [x, y] of [[.5, .5], [.18, .18], [.82, .18], [.18, .82], [.82, .82]]) {
        const px = q.left + x * q.width, py = q.top + y * q.height
        if (px < 0 || py < 0 || px >= innerWidth || py >= innerHeight) continue
        const top = document.elementsFromPoint(px, py)[0]
        if (!top || e.contains(top) || top.contains(e)) continue
        n++; other ||= top
      }
      if (scrollX !== sx || scrollY !== sy) scrollTo(sx, sy)
      if (n >= 3) out.push('covered by ' + short(other) + ' (' + n + '/5 points)')
    }
    return out.join('; ')
  }
  const list = Array.isArray(o.selectors) ? o.selectors.map((s) => [s, s]) : Object.entries(o.selectors || {})
  const out = {}
  for (const [name, sel] of list) {
    let els = []
    try { els = [...document.querySelectorAll(sel)] } catch (e) { out[name] = { error: 'selector: ' + e.message }; continue }
    const measure = (e) => {
      const cs = getComputedStyle(e), r = e.getBoundingClientRect()
      const rec = {}
      if (els.length > 1) rec.n = els.length + (e !== els[0] ? ' (visible: #' + (els.indexOf(e) + 1) + ')' : '')
      rec.box = Math.round(r.left + scrollX) + ',' + Math.round(r.top + scrollY) + ' ' + +r.width.toFixed(1) + '×' + +r.height.toFixed(1)
      rec.font = cs.fontWeight + ' ' + n(cs.fontSize) + '/' + n(cs.lineHeight) + ' ' + cs.fontFamily.split(',')[0].replace(/["']/g, '').trim()
      if (cs.letterSpacing !== 'normal') rec.ls = n(cs.letterSpacing)
      if (cs.textTransform !== 'none') rec.case = cs.textTransform
      rec.color = hex(cs.color)
      const bg = hex(cs.backgroundColor) + (cs.backgroundImage !== 'none' ? ' + ' + colors(cs.backgroundImage).slice(0, 80) : '')
      if (bg !== 'transparent') rec.bg = bg
      const pad = four(cs, 'padding'); if (pad !== '0px') rec.pad = pad
      const mar = four(cs, 'margin'); if (mar !== '0px') rec.margin = mar
      const bw = four(cs, 'border', 'Width'); if (bw !== '0px') rec.border = bw + ' ' + cs.borderTopStyle + ' ' + hex(cs.borderTopColor)
      if (cs.borderRadius !== '0px') rec.radius = n(cs.borderRadius)
      if (/flex|grid/.test(cs.display)) rec.layout = cs.display + (cs.display.includes('flex') ? ' ' + cs.flexDirection : '') + ' gap ' + n(cs.rowGap) + (cs.columnGap !== cs.rowGap ? '/' + n(cs.columnGap) : '') + ' ' + cs.alignItems + '/' + cs.justifyContent
      if (cs.opacity !== '1') rec.opacity = cs.opacity
      if (!/^(start|left|-webkit-auto)$/.test(cs.textAlign) && (e.innerText || '').trim()) rec.align = cs.textAlign
      if (o.vis && e.getAnimations && e.getAnimations().some((x) => x.playState !== 'finished' && x.playState !== 'idle')) rec.anim = '1'
      if (cs.boxShadow !== 'none') rec.shadow = colors(cs.boxShadow)
      if (cs.backdropFilter && cs.backdropFilter !== 'none') rec.backdrop = cs.backdropFilter
      const t = (e.innerText || '').replace(/\s+/g, ' ').trim(); if (t) rec.text = t.slice(0, 40)
      if (o.props) for (const p of o.props) rec[p] = colors(cs.getPropertyValue(p))
      if (o.vis) { const v = visOf(e); if (v) rec.vis = v }
      return rec
    }
    if (o.vis && els.length > 1) { els.slice(0, 12).forEach((x, i) => { const rr = measure(x); rr.n = String(els.length); out[name + '[' + (i + 1) + ']'] = rr }); continue }
    const seen = (x) => { const q = x.getBoundingClientRect(); return Math.max(0, Math.min(q.right, innerWidth) - Math.max(q.left, 0)) * Math.max(0, Math.min(q.bottom, innerHeight) - Math.max(q.top, 0)) }
    const e = els.length > 1 ? els.map((x) => [x, seen(x)]).reduce((p, q) => (q[1] > p[1] ? q : p))[0] : els[0]
    if (!e) { out[name] = null; continue }
    out[name] = measure(e)
  }
  return out
}

function pageCanvasMark(o) {
  const seen = (x) => { const q = x.getBoundingClientRect(); return Math.max(0, Math.min(q.right, innerWidth) - Math.max(q.left, 0)) * Math.max(0, Math.min(q.bottom, innerHeight) - Math.max(q.top, 0)) }
  const all = [...document.querySelectorAll(o.select)]
  const root = all.length > 1 ? all.reduce((p, q) => (seen(q) > seen(p) ? q : p)) : all[0]
  if (!root) return []
  const out = []
  const list = [...(root.tagName === 'CANVAS' ? [root] : []), ...root.querySelectorAll('canvas')]
  list.forEach((c, i) => {
    const r = c.getBoundingClientRect()
    if (r.width < 40 || r.height < 40) return
    try { const b = document.createElement('canvas'); b.width = c.width; b.height = c.height; if (c.toDataURL() !== b.toDataURL()) return } catch (_e) { return }
    c.setAttribute('data-mg-cv', 's' + i); out.push('s' + i)
  })
  return out.slice(0, 10)
}

function pageExtract(o) {
  const seen = (x) => { const q = x.getBoundingClientRect(); return Math.max(0, Math.min(q.right, innerWidth) - Math.max(q.left, 0)) * Math.max(0, Math.min(q.bottom, innerHeight) - Math.max(q.top, 0)) }
  const all = [...document.querySelectorAll(o.select)]
  const root = all.length > 1 ? all.reduce((p, q) => (seen(q) > seen(p) ? q : p)) : all[0]
  if (!root) throw new Error('extract: no "' + o.select + '"')
  const subtree = [], shadows = []
  const walk = (n) => { for (const e of n.querySelectorAll('*')) { subtree.push(e); if (e.shadowRoot) { shadows.push(e.shadowRoot); walk(e.shadowRoot) } } }
  subtree.push(root); if (root.shadowRoot) { shadows.push(root.shadowRoot); walk(root.shadowRoot) }
  walk(root)
  const PSEUDO = /::?(hover|focus|focus-visible|focus-within|active|visited|link|checked|disabled|enabled|empty|target|placeholder-shown|before|after|placeholder|selection|marker|backdrop|first-line|first-letter|file-selector-button|-webkit-[\w-]+|-moz-[\w-]+)(\([^)]*\))?/g
  const hits = (sel) => {
    const base = sel.replace(PSEUDO, '').replace(/\(\s*\)/g, '')
    for (const part of base.split(',')) {
      const q = part.trim().replace(/[>+~]\s*$/, '').trim() || '*'
      try { if (subtree.some((e) => e.matches(q))) return true } catch (_e) {  }
      if (/:host/.test(part)) return true
    }
    return false
  }
  const navUrl = (performance.getEntriesByType('navigation')[0] || {}).name || location.href
  const baseEl = document.querySelector('base[href]')
  const docBase = baseEl ? new URL(baseEl.getAttribute('href'), navUrl).href : navUrl
  const abs = (text, base) => text.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) => { if (/^(data:|#|https?:|blob:)/.test(u)) return m; try { return 'url("' + new URL(u, base).href + '")' } catch (_e) { return m } })
  const kept = [], keyframes = new Map(), fonts = [], skipped = []
  const visit = (rules, base, out) => {
    for (const r of rules) {
      if (r instanceof CSSStyleRule) { if (hits(r.selectorText)) out.push(abs(r.cssText, base)) }
      else if (r instanceof CSSKeyframesRule) keyframes.set(r.name, abs(r.cssText, base))
      else if (r instanceof CSSFontFaceRule) fonts.push({ family: r.style.getPropertyValue('font-family').replace(/["']/g, '').trim(), css: abs(r.cssText, base) })
      else if (r instanceof CSSImportRule) { try { visit(r.styleSheet.cssRules, r.styleSheet.href || base, out) } catch (_e) { skipped.push(r.href) } }
      else if (r.cssRules) {
        const inner = []; visit(r.cssRules, base, inner)
        if (inner.length) {
          const head = r instanceof CSSMediaRule ? '@media ' + r.conditionText : r instanceof CSSSupportsRule ? '@supports ' + r.conditionText
            : (typeof CSSContainerRule !== 'undefined' && r instanceof CSSContainerRule) ? '@container ' + (r.containerName ? r.containerName + ' ' : '') + r.containerQuery
            : (typeof CSSLayerBlockRule !== 'undefined' && r instanceof CSSLayerBlockRule) ? '@layer ' + r.name : null
          if (head) out.push(head + ' {\n' + inner.join('\n') + '\n}'); else out.push(...inner)
        }
      }
    }
  }
  const sheets = [...document.styleSheets, ...(document.adoptedStyleSheets || [])]
  for (const sr of shadows) sheets.push(...sr.styleSheets, ...(sr.adoptedStyleSheets || []))
  const extra = new Map((o.extra || []).map((x) => [x.href, x.text]))
  for (const sh of sheets) {
    try { visit(sh.cssRules, sh.href || docBase, kept) } catch (_e) {
      if (sh.href && extra.has(sh.href)) { try { const c = new CSSStyleSheet(); c.replaceSync(extra.get(sh.href)); visit(c.cssRules, sh.href, kept); continue } catch (_e2) {  } }
      skipped.push(sh.href || 'inline stylesheet')
    }
  }
  const css = kept.join('\n')
  const anim = new Set(), fam = new Set()
  for (const e of subtree) { const cs = getComputedStyle(e); cs.animationName.split(',').forEach((x) => x.trim() !== 'none' && anim.add(x.trim())); cs.fontFamily.split(',').forEach((x) => fam.add(x.replace(/["']/g, '').trim().toLowerCase())) }
  for (const m of css.matchAll(/animation(?:-name)?\s*:\s*([^;}]+)/g)) for (const w of m[1].split(/[\s,]+/)) if (keyframes.has(w)) anim.add(w)
  const kf = [...anim].filter((x) => keyframes.has(x)).map((x) => keyframes.get(x))
  const ff = fonts.filter((f) => fam.has(f.family.toLowerCase())).map((f) => f.css)
  const rcs = getComputedStyle(root), vars = []
  for (const v of new Set([...(css + kf.join('')).matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]))) { const val = rcs.getPropertyValue(v).trim(); if (val) vars.push(v + ': ' + val) }
  const par = root.parentElement || root, pcs = getComputedStyle(par)
  const inh = ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'text-rendering', '-webkit-font-smoothing'].map((p) => p + ': ' + pcs.getPropertyValue(p)).filter((x) => !/:\s*$/.test(x))
  const r = root.getBoundingClientRect()
  const cv = new Map()
  subtree.filter((e) => e.tagName === 'CANVAS').forEach((c, i) => {
    let k = c.getAttribute('data-mg-cv'), src = k && o.canvases && o.canvases[k]
    try { if (!src) src = c.toDataURL('image/png') } catch (_e) { return }
    if (!k) { k = 'x' + i; c.setAttribute('data-mg-cv', k) }
    const q = c.getBoundingClientRect()
    cv.set(k, { src, w: +q.width.toFixed(1), h: +q.height.toFixed(1), shot: !!(o.canvases && o.canvases[k]) })
  })
  let html = root.getHTML ? root.getHTML({ shadowRoots: shadows }) : root.innerHTML
  const shell = root.cloneNode(false).outerHTML
  html = /<\/[\w-]+>$/.test(shell) ? shell.replace(/(<\/[\w-]+>)$/, html + '$1') : shell
  for (const e of subtree) if (e.tagName === 'CANVAS') e.removeAttribute('data-mg-cv')
  html = html.replace(/<canvas\b([^>]*?)\sdata-mg-cv="(\w+)"([^>]*)>[\s\S]*?<\/canvas>/g, (m, a, k, b) => {
    const c = cv.get(k); if (!c) return '<canvas' + a + b + '></canvas>'
    let at = (a + b).replace(/\s(width|height)="[^"]*"/g, '')
    const size = 'width: ' + c.w + 'px; height: ' + c.h + 'px'
    at = /\sstyle="/.test(at) ? at.replace(/\sstyle="([^"]*)"/, (x, v) => ' style="' + (/(^|;)\s*width\s*:/.test(v) ? v : size + '; ' + v) + '"') : at + ' style="' + size + '"'
    return '<img' + at + ' src="' + c.src + '" alt="">'
  })
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\s(data-mg(?:-pick|-shot-hide|-appear)?|data-mokt-[\w-]+)(="[^"]*")?/g, '')
    .replace(/\s(src|href|poster)="([^"]+)"/g, (m, a, u) => { if (/^(data:|#|javascript:|mailto:)/.test(u)) return m; try { return ' ' + a + '="' + new URL(u, docBase).href + '"' } catch (_e) { return m } })
    .replace(/\ssrcset="([^"]+)"/g, (m, v) => ' srcset="' + v.split(',').map((x) => { const [u, d] = x.trim().split(/\s+/); try { return new URL(u, docBase).href + (d ? ' ' + d : '') } catch (_e) { return x } }).join(', ') + '"')
  const pw = par.getBoundingClientRect().width - parseFloat(pcs.paddingLeft) - parseFloat(pcs.paddingRight) - parseFloat(pcs.borderLeftWidth) - parseFloat(pcs.borderRightWidth)
  let chain = 0
  for (let p = root.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const sh = p.cloneNode(false)
    for (const at of [...sh.attributes]) if (/^(on|style$|data-mg|data-mokt)/.test(at.name)) sh.removeAttribute(at.name)
    sh.setAttribute('style', 'display: contents')
    html = sh.outerHTML.replace(/(<\/[\w-]+>)$/, html + '$1'); chain++
  }
  const attrs = (e) => [...e.attributes].filter((at) => /^(class|id|lang|dir|data-[\w-]+)$/.test(at.name) && !/^data-(mg|mokt)/.test(at.name)).map((at) => at.name + '="' + at.value.replace(/"/g, '&quot;') + '"').join(' ')
  const wrap = '.mg-extract {\n  width: ' + +pw.toFixed(1) + 'px;\n  ' + inh.concat(vars).join(';\n  ') + ';\n}'
  return { html, css: [ff.join('\n'), kf.join('\n'), wrap, css].filter(Boolean).join('\n\n'), htmlAttrs: attrs(document.documentElement), bodyAttrs: attrs(document.body), stats: { ancestors: chain, rules: kept.length, keyframes: kf.length, fonts: ff.length, vars: vars.length, shadowRoots: shadows.length, elements: subtree.length, canvases: cv.size || undefined, canvasShots: [...cv.values()].filter((c) => c.shot).length || undefined, skippedSheets: skipped.filter(Boolean) }, url: location.href, size: +r.width.toFixed(1) + '×' + +r.height.toFixed(1) }
}

module.exports = { pageSpec, pageExtract, pageCanvasMark }
