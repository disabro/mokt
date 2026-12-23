
function reelText(host) {
  const sr = host.shadowRoot
  if (!sr || sr.querySelector('a[href], button, input, select, textarea, img, picture, svg, video, canvas, table, p, ul, ol, h1, h2, h3, h4, h5, h6')) return null
  const all = [...sr.querySelectorAll('*')]
  if (all.some((e) => e.shadowRoot || (e.localName === 'slot' && e.assignedNodes().some((n) => n.textContent.trim())))) return null
  const live = (e) => !e.closest('[inert]')
  const drawn = host.checkVisibility()
  const seen = (e) => live(e) && (!drawn || e.checkVisibility({ visibilityProperty: true }))
  const mid = (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
  const off = new Set()
  let digit = null
  for (const p of [sr, ...all]) {
    const kids = [...p.children]
    if (kids.length < 2 || !kids.every((k) => !k.childElementCount && /^\d$/.test(k.textContent.trim()))) continue
    let on = kids.filter((k) => seen(k) && getComputedStyle(k).opacity !== '0')
    if (!on.length) on = kids.filter(live)
    if (on.length > 1) {
      if (!drawn) continue
      let clip = p === sr ? host : p
      while (clip !== host && getComputedStyle(clip).overflowY === 'visible' && getComputedStyle(clip).clipPath === 'none') clip = clip.parentElement || host
      const q = clip.getBoundingClientRect(), x = mid(on[0]).x, far = (k) => Math.abs(mid(k).y - q.top - q.height / 2)
      if (on.some((k) => Math.abs(mid(k).x - x) > 1) || on.filter((k) => far(k) < q.height / 2).length > 1) continue
      on.sort((a, b) => far(a) - far(b))
    }
    if (!on.length) continue
    digit = digit || on[0]
    for (const k of kids) if (k !== on[0]) off.add(k)
  }
  if (!digit) return null
  const cs = getComputedStyle(host), style = {}
  const own = (e) => { const ds = getComputedStyle(e), o = {}; for (const p of ['font-family', 'font-size', 'font-weight', 'letter-spacing', 'color', 'font-variant-numeric']) if (ds.getPropertyValue(p) !== cs.getPropertyValue(p)) o[p] = ds.getPropertyValue(p); return o }
  let parts = []
  const w = document.createTreeWalker(sr, NodeFilter.SHOW_TEXT), range = document.createRange()
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const e = n.parentElement
    if (!e || off.has(e) || /^(style|script|template)$/.test(e.localName) || !(e === digit || seen(e))) continue
    if (!n.data.trim() && drawn) { range.selectNodeContents(n); if (!range.getBoundingClientRect().width) continue }
    const st = own(e), last = parts[parts.length - 1]
    if (last && JSON.stringify(last.style) === JSON.stringify(st)) last.text += n.data; else parts.push({ text: n.data, style: st })
  }
  for (const p of parts) p.text = p.text.replace(/[ \t\r\n]+/g, ' ')
  const text = parts.map((p) => p.text).join('').trim() || host.getAttribute('aria-label') || ''
  if (!text) return null
  for (const sh of [...sr.styleSheets, ...(sr.adoptedStyleSheets || [])]) for (const x of sh.cssRules) {
    if (x.selectorText && /^:host/.test(x.selectorText)) for (const p of x.style) if (!/^--|^(will-change|contain|isolation|animation|transition)/.test(p)) style[p] = cs.getPropertyValue(p)
  }
  const lh = parseFloat(cs.lineHeight), top = parseFloat(cs.paddingTop), bottom = parseFloat(cs.paddingBottom)
  const extra = (host.getBoundingClientRect().height - lh - top - bottom) / 2
  if (cs.display !== 'inline' && !style.height && extra > 0.25 && extra < lh) { style['padding-top'] = +(top + extra).toFixed(2) + 'px'; style['padding-bottom'] = +(bottom + extra).toFixed(2) + 'px' }
  if (parts.length === 1) { Object.assign(style, parts[0].style); parts = [] }
  return { text, style, parts }
}
const withReel = (fn) => ({ toString: () => '(o) => { const reelText = ' + reelText + '\nreturn (' + fn + ')(o) }' })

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
      const r = e.getBoundingClientRect()
      const reel = e.shadowRoot && reelText(e), own = getComputedStyle(e)
      const cs = reel ? new Proxy(own, { get: (t, k) => reel.style[String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())] ?? (typeof t[k] === 'function' ? t[k].bind(t) : t[k]) }) : own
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
      const t = (reel ? reel.text : e.innerText || '').replace(/\s+/g, ' ').trim(); if (t) rec.text = t.slice(0, 40)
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
  const subtree = [], shadows = [], reels = []
  const add = (e) => {
    subtree.push(e)
    if (!e.shadowRoot) return
    const v = reelText(e)
    if (v) reels.push({ host: e, ...v }); else { shadows.push(e.shadowRoot); walk(e.shadowRoot) }
  }
  const walk = (n) => { for (const e of n.querySelectorAll('*')) add(e) }
  add(root)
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
  const rootVars = new Set()
  const kept = [], keyframes = new Map(), fonts = [], skipped = []
  const alien = (s) => /-extension:\/\//i.test(s || '')
  const layerOrder = new Set(), layerUsed = new Set(), full = (pre, n) => (pre ? pre + '.' : '') + n
  const visit = (rules, base, out, pre) => {
    for (const r of rules) {
      if (typeof CSSLayerStatementRule !== 'undefined' && r instanceof CSSLayerStatementRule) { for (const n of r.nameList) layerOrder.add(full(pre, n)); continue }
      const lay = (typeof CSSLayerBlockRule !== 'undefined' && r instanceof CSSLayerBlockRule) ? r.name : null
      if (lay) layerOrder.add(full(pre, lay))
      if (r instanceof CSSStyleRule) { if (hits(r.selectorText) && !alien(r.cssText)) { out.push(abs(r.cssText, base)); let top = false; try { top = document.documentElement.matches(r.selectorText) } catch (_e) { /* :host */ } if (top) for (const p of r.style) if (p.startsWith('--')) rootVars.add(p) } }
      else if (r instanceof CSSKeyframesRule) { if (!alien(r.cssText)) keyframes.set(r.name, abs(r.cssText, base)) }
      else if (r instanceof CSSFontFaceRule) { if (!alien(r.cssText)) fonts.push({ family: r.style.getPropertyValue('font-family').replace(/["']/g, '').trim(), css: abs(r.cssText, base) }) }
      else if (r instanceof CSSImportRule) { if (!alien(r.href)) try {
        if (r.layerName) { layerOrder.add(full(pre, r.layerName)); const inner = []; visit(r.styleSheet.cssRules, r.styleSheet.href || base, inner, full(pre, r.layerName)); if (inner.length) { layerUsed.add(full(pre, r.layerName)); out.push('@layer ' + r.layerName + ' {\n' + inner.join('\n') + '\n}') } }
        else visit(r.styleSheet.cssRules, r.styleSheet.href || base, out, pre)
      } catch (_e) { skipped.push(r.href) } }
      else if (r.cssRules) {
        const inner = []; visit(r.cssRules, base, inner, lay ? full(pre, lay) : pre)
        if (inner.length) {
          if (lay) layerUsed.add(full(pre, lay))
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
    if (alien(sh.href)) continue
    try { visit(sh.cssRules, sh.href || docBase, kept) } catch (_e) {
      if (sh.href && extra.has(sh.href)) { try { const c = new CSSStyleSheet(); c.replaceSync(extra.get(sh.href)); visit(c.cssRules, sh.href, kept); continue } catch (_e2) {  } }
      skipped.push(sh.href || 'inline stylesheet')
    }
  }
  const last = new Map(kept.map((x, i) => [x, i])), once = []
  let repeats = 0
  kept.forEach((x, i) => {
    if (last.get(x) === i) return once.push(x)
    const layer = /^@layer ([^{;]*\S)\s*\{/.exec(x)
    if (!/@layer/.test(x)) repeats++
    else if (layer && x.indexOf('@layer', 1) < 0) { repeats++; const d = '@layer ' + layer[1] + ';'; if (!once.includes(d)) once.push(d) }
    else once.push(x)
  })
  const layers = [...layerOrder].filter((n) => layerUsed.has(n))
  if (layers.length > 1) once.unshift('@layer ' + layers.join(', ') + ';')
  const css = once.join('\n')
  const anim = new Set(), fam = new Set()
  for (const e of subtree) { const cs = getComputedStyle(e); cs.animationName.split(',').forEach((x) => x.trim() !== 'none' && anim.add(x.trim())); cs.fontFamily.split(',').forEach((x) => fam.add(x.replace(/["']/g, '').trim().toLowerCase())) }
  for (const m of css.matchAll(/animation(?:-name)?\s*:\s*([^;}]+)/g)) for (const w of m[1].split(/[\s,]+/)) if (keyframes.has(w)) anim.add(w)
  const kf = [...anim].filter((x) => keyframes.has(x)).map((x) => keyframes.get(x))
  const ff = fonts.filter((f) => fam.has(f.family.toLowerCase())).map((f) => f.css)
  const rcs = getComputedStyle(root), vars = [], blank = []
  for (const v of new Set([...(css + kf.join('')).matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]))) { const val = rcs.getPropertyValue(v).trim(); if (val) vars.push(v + ': ' + val); else blank.push(v) }
  if (blank.length && root.parentElement) {
    const t = document.createElement('i')
    blank.forEach((v, i) => t.style.setProperty('--mokt-blank-' + i, 'var(' + v + ', mokt-unset)'))
    root.parentElement.appendChild(t)
    const tcs = getComputedStyle(t)
    blank.forEach((v, i) => { if (!tcs.getPropertyValue('--mokt-blank-' + i).includes('mokt-unset')) vars.push(v + ': ') })
    t.remove()
  }
  const par = root.parentElement || root, pcs = getComputedStyle(par)
  const inh = ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color', 'text-rendering', '-webkit-font-smoothing'].map((p) => p + ': ' + pcs.getPropertyValue(p)).filter((x) => !/:\s*$/.test(x))
  const lhAt = inh.findIndex((x) => /^line-height: [\d.]+px$/.test(x))
  if (lhAt >= 0) {
    const t = document.createElement('mokt-part'); t.style.cssText = 'all: initial; line-height: inherit !important; font-size: 100px !important; position: absolute !important; visibility: hidden !important'
    par.appendChild(t); const k = parseFloat(getComputedStyle(t).lineHeight) / 100; t.remove()
    if (k > 0 && Math.abs(k * parseFloat(pcs.fontSize) - parseFloat(pcs.lineHeight)) < 0.05 && Math.abs(k * 100 - parseFloat(pcs.lineHeight)) > 0.05) inh[lhAt] = 'line-height: ' + +k.toFixed(4)
  }
  const r = root.getBoundingClientRect()
  const cv = new Map()
  subtree.filter((e) => e.tagName === 'CANVAS').forEach((c, i) => {
    let k = c.getAttribute('data-mg-cv'), src = k && o.canvases && o.canvases[k]
    try { if (!src) src = c.toDataURL('image/png') } catch (_e) { return }
    if (!k) { k = 'x' + i; c.setAttribute('data-mg-cv', k) }
    const q = c.getBoundingClientRect()
    cv.set(k, { src, w: +q.width.toFixed(1), h: +q.height.toFixed(1), shot: !!(o.canvases && o.canvases[k]) })
  })
  reels.forEach((v, i) => {
    v.host.setAttribute('data-mreel', String(i))
  })
  let html = root.getHTML ? root.getHTML({ shadowRoots: shadows }) : root.innerHTML
  const shell = root.cloneNode(false).outerHTML
  const into = (sh, inner) => sh.replace(/<\/[\w-]+>$/, (end) => inner + end)
  html = /<\/[\w-]+>$/.test(shell) ? into(shell, html) : shell
  for (const e of subtree) if (e.tagName === 'CANVAS') e.removeAttribute('data-mg-cv')
  for (const v of reels) v.host.removeAttribute('data-mreel')
  html = html.replace(/\sstyle="([^"]*)"/g, (m, s) => (alien(s) ? ' style="' + s.replace(/&quot;/g, "'").replace(/[\w-]+\s*:[^;]*-extension:\/\/[^;]*;?\s*/g, '') + '"' : m))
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
  const cssText = (o) => Object.entries(o).map(([p, x]) => p + ': ' + x).join('; ').replace(/&/g, '&amp;').replace(/"/g, "'")
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  html = html.replace(/<([\w-]+)((?:\s+[^\s=>]+(?:="[^"]*")?)*?)\sdata-mreel="(\d+)"((?:"[^"]*"|[^">])*)>[\s\S]*?<\/\1>/g, (m, tag, a, i, b) => {
    const v = reels[+i], at = a + b, css = cssText(v.style)
    const attrs = !css ? at : /\sstyle="/.test(at) ? at.replace(/\sstyle="([^"]*?);?\s*"/, (x, s) => ' style="' + (s ? s + '; ' : '') + css + '"') : at + ' style="' + css + '"'
    return '<' + tag + attrs + '>' + (v.parts.length ? '<mokt-part>' + v.parts.map((p) => (Object.keys(p.style).length ? '<mokt-part style="' + cssText(p.style) + '">' + esc(p.text) + '</mokt-part>' : esc(p.text))).join('') + '</mokt-part>' : esc(v.text)) + '</' + tag + '>'
  })
  const outside = []
  for (const e of subtree) {
    if (e.getAttribute('aria-expanded') !== 'true') continue
    const id = (e.getAttribute('aria-controls') || '').split(/\s+/)[0], m = id && document.getElementById(id)
    if (!m || root.contains(m)) continue
    const q = m.getBoundingClientRect()
    if (q.width && q.height) outside.push('open «' + (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 40) + '» is outside this block, not in the file — extract it too: select "#' + CSS.escape(id) + '"')
  }
  let back = ''
  for (let p = root.parentElement; p; p = p.parentElement) {
    const b = getComputedStyle(p), c = b.backgroundColor
    if (b.backgroundImage !== 'none') break
    if (!/^(transparent|rgba\(.*, 0\))$/.test(c)) { if (!/^rgba|\//.test(c) && c !== 'rgb(255, 255, 255)') back = c; break }
  }
  const lines = (() => {
    const q = root.getBoundingClientRect(), NEAR = 48, found = new Map()
    const add = (x0, y0, x1, y1, color, who) => {
      if (!color || /^(transparent|rgba\(.*, 0\))$/.test(color)) return
      const v = x1 - x0 <= 2.5 && y1 - y0 > 24, h = y1 - y0 <= 2.5 && x1 - x0 > 24
      const lap = v ? Math.min(y1, q.bottom) - Math.max(y0, q.top) : h ? Math.min(x1, q.right) - Math.max(x0, q.left) : 0
      if (lap < 0.6 * (v ? q.height : q.width)) return
      const at = v ? [['left', q.left - x1], ['right', x0 - q.right]] : [['top', q.top - y1], ['bottom', y0 - q.bottom]]
      for (const [side, gap] of at) {
        const was = found.get(side)
        if (gap >= -2.5 && gap <= NEAR && (!was || gap < was.gap)) found.set(side, { side, gap, x0, y0, x1, y1, color, text: side + ': ' + +(v ? x1 - x0 : y1 - y0).toFixed(1) + 'px ' + color + ', ' + (Math.abs(gap) < 1.5 ? 'at the edge' : Math.round(gap) + 'px away') + ' (' + who + ')' })
      }
    }
    const look = (e, who) => {
      const b = e.getBoundingClientRect(), s = getComputedStyle(e)
      const edges = (x0, y0, x1, y1, s, who) => {
        const w = (k) => (s['border' + k + 'Style'] === 'none' ? 0 : parseFloat(s['border' + k + 'Width']) || 0)
        if (w('Left')) add(x0, y0, x0 + w('Left'), y1, s.borderLeftColor, who)
        if (w('Right')) add(x1 - w('Right'), y0, x1, y1, s.borderRightColor, who)
        if (w('Top')) add(x0, y0, x1, y0 + w('Top'), s.borderTopColor, who)
        if (w('Bottom')) add(x0, y1 - w('Bottom'), x1, y1, s.borderBottomColor, who)
      }
      if (e !== root) { edges(b.left, b.top, b.right, b.bottom, s, who); add(b.left, b.top, b.right, b.bottom, s.backgroundColor, who) }
      for (const ps of ['::before', '::after']) {
        const t = getComputedStyle(e, ps), n = (k) => parseFloat(t[k]) || 0
        if (t.content === 'none' || t.content === 'normal' || t.position !== 'absolute' || t.visibility === 'hidden' || t.opacity === '0') continue
        let cb = e; while (cb && cb !== document.documentElement && getComputedStyle(cb).position === 'static') cb = cb.parentElement
        const cr = cb.getBoundingClientRect(), cs = getComputedStyle(cb), box = t.boxSizing === 'border-box'
        const w = n('width') + (box ? 0 : n('paddingLeft') + n('paddingRight') + n('borderLeftWidth') + n('borderRightWidth')), h = n('height') + (box ? 0 : n('paddingTop') + n('paddingBottom') + n('borderTopWidth') + n('borderBottomWidth'))
        const g = /grid$/.test(cs.display), px = (k) => parseFloat(cs[k]) || 0
        const low = (k) => g && !/^(auto|1)$/.test(t[k + 'Start']) && /^(auto|-1)$/.test(t[k + 'End'])
        const pad = (k, end, side) => (g && t[k + end] !== 'auto' ? px('padding' + side) : 0)
        const x = low('gridColumn') ? cr.right - px('borderRightWidth') - pad('gridColumn', 'End', 'Right') - n('right') - n('marginRight') - w : cr.left + px('borderLeftWidth') + pad('gridColumn', 'Start', 'Left') + n('left') + n('marginLeft')
        const y = low('gridRow') ? cr.bottom - px('borderBottomWidth') - pad('gridRow', 'End', 'Bottom') - n('bottom') - n('marginBottom') - h : cr.top + px('borderTopWidth') + pad('gridRow', 'Start', 'Top') + n('top') + n('marginTop')
        edges(x, y, x + w, y + h, t, who + ' ' + ps); add(x, y, x + w, y + h, t.backgroundColor, who + ' ' + ps)
      }
    }
    const own = css.split('\n').some((x) => /[+~][^{]*::?(before|after)[^{]*\{/.test(x) && [...root.classList].some((c) => x.includes('.' + CSS.escape(c))))
    if (own) look(root, 'the block after its neighbor')
    for (const e of par.children) if (e !== root) look(e, 'neighbor')
    look(par, 'parent')
    if (par.parentElement && par.parentElement !== document.documentElement) look(par.parentElement, 'grandparent')
    return ['left', 'right', 'top', 'bottom'].filter((k) => found.has(k)).map((k) => found.get(k))
  })()
  const pw = par.getBoundingClientRect().width - parseFloat(pcs.paddingLeft) - parseFloat(pcs.paddingRight) - parseFloat(pcs.borderLeftWidth) - parseFloat(pcs.borderRightWidth)
  let chain = 0
  for (let p = root.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const sh = p.cloneNode(false)
    for (const at of [...sh.attributes]) if (/^(on|style$|data-mg|data-mokt)/.test(at.name)) sh.removeAttribute(at.name)
    sh.setAttribute('style', 'display: contents')
    html = into(sh.outerHTML, html); chain++
  }
  const attrs = (e) => [...e.attributes].filter((at) => /^(class|id|lang|dir|data-[\w-]+)$/.test(at.name) && !/^data-(mg|mokt)/.test(at.name)).map((at) => at.name + '="' + at.value.replace(/"/g, '&quot;') + '"').join(' ')
  const hcs = getComputedStyle(document.documentElement)
  const rootCss = [...rootVars].map((v) => [v, hcs.getPropertyValue(v).trim()]).filter((x) => x[1]).map(([v, x]) => '  ' + v + ': ' + x + ' !important;')
  let box = 'width: ' + +pw.toFixed(1) + 'px', place = ''
  const rs = getComputedStyle(root)
  if (/^(inline-)?(grid|flex)$/.test(pcs.display) && !/^(absolute|fixed)$/.test(rs.position)) {
    const num = (...k) => k.reduce((n, x) => n + (parseFloat(rs[x]) || 0), 0)
    let w = root.offsetWidth + num('marginLeft', 'marginRight')
    try {
      const v = root.computedStyleMap().get('width')
      if (v && v.unit === 'percent' && v.value > 0) w = (root.offsetWidth - (rs.boxSizing === 'border-box' ? 0 : num('paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'))) * 100 / v.value
    } catch (_e) {  }
    box = 'display: grid;\n  width: ' + +w.toFixed(1) + 'px;\n  min-height: ' + +(root.offsetHeight + num('marginTop', 'marginBottom')).toFixed(1) + 'px'
    if (/grid$/.test(pcs.display)) {
      const pb = par.getBoundingClientRect(), rb = root.getBoundingClientRect()
      const taken = (tpl, gap, from, to) => {
        const out = []; let at = 0, i = 0, names = ''
        for (const t of tpl.match(/\[[^\]]*\]|[^\s\[]+/g) || []) {
          if (t[0] === '[') { if (out.length && out[out.length - 1].i === i - 1) out[out.length - 1].end = t; names = t; continue }
          const px = parseFloat(t); if (!(px >= 0)) return []
          if (at >= from - 1 && at + px <= to + 1) out.push({ i, names, css: 'minmax(' + +px.toFixed(3) + 'px, auto)' })
          at += px + gap; i++; names = ''
        }
        return out
      }
      const y0 = pb.top + parseFloat(pcs.borderTopWidth) + parseFloat(pcs.paddingTop), x0 = pb.left + parseFloat(pcs.borderLeftWidth) + parseFloat(pcs.paddingLeft)
      const rows = taken(pcs.gridTemplateRows, parseFloat(pcs.rowGap) || 0, rb.top - y0, rb.bottom - y0), cols = taken(pcs.gridTemplateColumns, parseFloat(pcs.columnGap) || 0, rb.left - x0, rb.right - x0)
      const list = (l) => l.map((t) => (t.names ? t.names + ' ' : '') + t.css).join(' ') + (l[l.length - 1].end ? ' ' + l[l.length - 1].end : '')
      const subR = /^subgrid/.test(rs.gridTemplateRows) && rows.length, subC = /^subgrid/.test(rs.gridTemplateColumns) && cols.length
      if (subR) box += ';\n  grid-template-rows: ' + list(rows) + ';\n  row-gap: ' + pcs.rowGap
      if (subC) box += ';\n  grid-template-columns: ' + list(cols) + ';\n  column-gap: ' + pcs.columnGap
      const areas = [...pcs.gridTemplateAreas.matchAll(/"([^"]*)"/g)].map((m) => m[1].trim().split(/\s+/))
      if ((subR || subC) && areas.length) {
        const r2 = subR ? rows.map((t) => areas[t.i]).filter(Boolean) : [areas[0]], c2 = (subC ? cols : cols.slice(0, 1)).map((t) => t.i)
        if (r2.length && c2.length) box += ';\n  grid-template-areas: ' + r2.map((r) => '"' + c2.map((i) => r[i] || '.').join(' ') + '"').join(' ')
      }
      if (subR || subC || [rs.gridRowStart, rs.gridRowEnd, rs.gridColumnStart, rs.gridColumnEnd].some((x) => x !== 'auto')) {
        place = '\n.mg-extract' + ' > *'.repeat(chain + 1) + ' {\n  grid-row: ' + (subR ? '1 / -1' : 'auto') + ' !important;\n  grid-column: ' + (subC ? '1 / -1' : 'auto') + ' !important;\n}'
      }
    }
  }
  const rt = root.getBoundingClientRect().top
  let gap = 0
  for (const e of subtree) {
    const s = getComputedStyle(e)
    if (s.position === 'sticky' && parseFloat(s.top) > 0) gap = Math.max(gap, parseFloat(s.top) - Math.max(0, e.getBoundingClientRect().top - rt))
  }
  let drawn = ''
  const band = (() => {
    let lo = 0, hi = Infinity
    const put = (v, unit, up) => { v = parseFloat(v) * (unit === 'px' ? 1 : 16); if (up) { if (v <= innerWidth) lo = Math.max(lo, v); else hi = Math.min(hi, v - 0.02) } else if (v < innerWidth) lo = Math.max(lo, v + 0.02); else hi = Math.min(hi, v) }
    for (const m of css.matchAll(/@media[^{]*/g)) {
      for (const x of m[0].matchAll(/(min|max)-width:\s*([\d.]+)(px|r?em)/g)) put(x[2], x[3], x[1] === 'min')
      for (const x of m[0].matchAll(/width\s*([<>])=?\s*([\d.]+)(px|r?em)/g)) put(x[2], x[3], x[1] === '>')
    }
    return [lo && '(min-width: ' + +lo.toFixed(2) + 'px)', hi < Infinity && '(max-width: ' + +hi.toFixed(2) + 'px)'].filter(Boolean).join(' and ')
  })()
  if (lines.length && !/^(absolute|fixed)$/.test(rs.position)) {
    const q = root.getBoundingClientRect(), pb = par.getBoundingClientRect(), n1 = (v) => +v.toFixed(2)
    const inGrid = /^display: grid/.test(box)
    const ox = inGrid ? parseFloat(rs.marginLeft) || 0 : q.left - pb.left - parseFloat(pcs.borderLeftWidth) - parseFloat(pcs.paddingLeft), oy = inGrid ? parseFloat(rs.marginTop) || 0 : 0
    const by = Object.fromEntries(lines.map((l) => [l.side, l]))
    const L = Math.min(q.left, by.left ? by.left.x0 : q.left), R = Math.max(q.right, by.right ? by.right.x1 : q.right), T = Math.min(q.top, by.top ? by.top.y0 : q.top), B = Math.max(q.bottom, by.bottom ? by.bottom.y1 : q.bottom)
    const bg = lines.map((l) => {
      const v = l.side === 'left' || l.side === 'right'
      const x0 = v ? l.x0 : Math.max(l.x0, L), x1 = v ? l.x1 : Math.min(l.x1, R), y0 = v ? Math.max(l.y0, T) : l.y0, y1 = v ? Math.min(l.y1, B) : l.y1
      return 'linear-gradient(' + l.color + ', ' + l.color + ') ' + n1(x0 - L) + 'px ' + n1(y0 - T) + 'px / ' + n1(x1 - x0) + 'px ' + n1(y1 - y0) + 'px no-repeat'
    })
    drawn = '\n/* lines around the block: on the site its neighbors draw them. Not needed — delete this rule */\n.mg-extract {\n  position: relative;\n}\n.mg-extract::after {\n  content: "";\n  position: absolute;\n  left: ' + n1(ox + L - q.left) + 'px;\n  top: ' + n1(oy + T - q.top)
      + 'px;\n  width: ' + n1(R - L) + 'px;\n  height: ' + n1(B - T) + 'px;\n  pointer-events: none;\n  background: ' + bg.join(',\n    ') + ';\n}'
    const room = [q.left - L - ox, q.top - T - oy].map((v) => Math.max(0, Math.ceil(v)))
    if (room[0] || room[1]) drawn += '\n/* only for this file: room for these lines */\nbody {\n' + (room[0] ? '  padding-left: ' + room[0] + 'px;\n' : '') + (room[1] > gap ? '  padding-top: ' + room[1] + 'px;\n' : '') + '}'
    if (band) drawn = '\n@media ' + band + ' {' + drawn + '\n}'
  }
  const wrap = (rootCss.length ? ':root {\n' + rootCss.join('\n') + '\n}\n' : '') + '.mg-extract {\n  ' + box + ';\n  ' + inh.concat(vars).join(';\n  ') + ';\n}' + place + drawn
  const behind = (back || gap) && '/* only for this file: ' + [back && 'the page color behind the block', gap && 'room for its sticky parts'].filter(Boolean).join(', ') + ' */\nbody {\n' + (back ? '  background: ' + back + ';\n' : '') + (gap ? '  padding-top: ' + Math.ceil(gap) + 'px;\n' : '') + '}'
  return { html, css: [ff.join('\n'), kf.join('\n'), behind, wrap, css].filter(Boolean).join('\n\n'), htmlAttrs: attrs(document.documentElement), bodyAttrs: attrs(document.body), stats: { ancestors: chain, rules: kept.length, keyframes: kf.length, fonts: ff.length, vars: vars.length, shadowRoots: shadows.length, elements: subtree.length, canvases: cv.size || undefined, canvasShots: [...cv.values()].filter((c) => c.shot).length || undefined, skippedSheets: skipped.filter(Boolean), repeats: repeats || undefined, outside: outside.length ? outside : undefined, around: lines.length ? (drawn ? 'lines around the block, already in the file (.mg-extract::after; on the site its neighbors draw them) — ' : 'lines next to the block, drawn outside it, not in the file — ') + lines.map((l) => l.text).join('; ') : undefined }, url: location.href, size: +r.width.toFixed(1) + '×' + +r.height.toFixed(1) }
}

module.exports = { pageSpec: withReel(pageSpec), pageExtract: withReel(pageExtract), pageCanvasMark }
