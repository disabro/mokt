//
function pageHotspots(o) {
  o = o || {}
  const MAX = o.full ? Infinity : o.max || 25
  const scope = o.within ? document.querySelector(o.within) : document.body
  if (!scope) return { error: 'no "' + o.within + '"' }
  const clean = (s, n) => { s = (s || '').replace(/\s+/g, ' ').trim(); return s.length > (n || 50) ? s.slice(0, (n || 50) - 1) + '…' : s }
  const hashy = (c) => /^(sc-|css-|jsx-)|[0-9a-f]{5,}|^_/i.test(c) || /^(?=.*[a-z])(?=.*[A-Z])[a-zA-Z]{5,7}$/.test(c)
  const short = (e) => { const t = e.tagName.toLowerCase(), c = [...e.classList].find((x) => !hashy(x) && !/^(is-|has-|js-)/.test(x)); return t + (c ? '.' + c : '') + (e.id && !hashy(e.id) ? '#' + e.id : '') }
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01 }
  const label = (e) => clean(e.getAttribute('aria-label') || e.innerText || e.getAttribute('title') || e.getAttribute('alt') || '', 40)
  let next = 0
  for (const x of document.querySelectorAll('[data-mg]')) next = Math.max(next, +x.getAttribute('data-mg') || 0)
  const ref = (e) => { if (!e.hasAttribute('data-mg')) e.setAttribute('data-mg', ++next); return '@' + e.getAttribute('data-mg') }
  const INTERACTIVE = 'a[href],button,input,select,textarea,summary,[role=button],[role=tab],[role=link],[role=menuitem],[role=option],[role=checkbox],[role=switch]'
  const inScope = (e) => scope.contains(e)

  const GROUP = '[role=tablist],[role=menu],[role=menubar],[role=listbox],[role=radiogroup],[role=toolbar],[role=tree],[role=treegrid],[role=grid]'
  const stops = new Set(), around = new Set(), reached = new Set()
  const gather = (root) => {
    for (const e of root.querySelectorAll('*')) {
      if (e.tabIndex >= 0 && !e.matches(':disabled') && !e.closest('[inert]') && e.checkVisibility({ visibilityProperty: true })) {
        stops.add(e); if (e.localName === 'a' && e.href) reached.add(e.href)
        for (let p = e.parentNode; p && !around.has(p); p = p.parentNode || p.host) around.add(p)
      }
      if (e.shadowRoot) gather(e.shadowRoot)
    }
  }
  gather(document)
  const isStop = (e) => stops.has(e), stopIn = (e) => around.has(e)
  const unknown = (e) => [e, ...e.querySelectorAll('*')].some((x) => x.localName.includes('-') && !x.shadowRoot && customElements.get(x.localName) && !x.childElementCount)
  const roving = (e) => {
    const item = e.closest('[tabindex]') || e, group = item.closest(GROUP)
    if (group && (stopIn(group) || isStop(group) || group.matches('[role=menu],[role=listbox]') || group.hasAttribute('aria-activedescendant'))) return true
    return item.hasAttribute('tabindex') && !!item.parentElement && [...item.parentElement.children].some((x) => x !== item && x.tagName === item.tagName && x.getAttribute('tabindex') === '0')
  }
  const skipped = (e) => {
    if (e.closest('[inert]') || e.matches(':disabled,[aria-disabled=true]')) return false
    if (!e.checkVisibility({ visibilityProperty: true })) return false
    for (let p = e; p && p !== document.body; p = p.parentElement) if (isStop(p) || (p.localName === 'label' && p.control && isStop(p.control))) return false
    if (stopIn(e) || unknown(e) || roving(e)) return false
    const a = e.closest('a[href]')
    return !(a && reached.has(a.href))
  }
  const noTab = (els) => { const bad = els.filter(skipped), n = bad.length; return !n ? '' : n === els.length ? ' · Tab skips it' + (n > 1 ? ' (all ' + n + ')' : '') : ' · Tab skips ' + n + ' of ' + els.length + ': ' + bad.slice(0, 3).map(ref).join(', ') + (n > 3 ? ', …' : '') }

  const REVEAL = /^(opacity|visibility|display|transform|scale|translate|max-height|height|max-width|width|clip-path|clip|pointer-events|z-index|top|left|right|bottom|inset)$/
  const hover = new Map()
  const STATE = /(?<!\\):(hover|focus-within|focus-visible|focus)(?![\w-])/
  const splitTop = (sel, isSep) => {
    const out = []
    let depth = 0, quote = '', cur = ''
    for (let i = 0; i < sel.length; i++) {
      const c = sel[i]
      if (c === '\\') { cur += c + (sel[i + 1] || ''); i++; continue }
      if (quote) { if (c === quote) quote = '' } else if (c === '"' || c === "'") quote = c
      else if (c === '(' || c === '[') depth++
      else if (c === ')' || c === ']') depth--
      else if (!depth && isSep(c)) { out.push(cur, c); cur = ''; continue }
      cur += c
    }
    out.push(cur)
    return out
  }
  const list = (sel) => splitTop(sel, (c) => c === ',').filter((_x, i) => !(i % 2)).map((x) => x.trim()).filter(Boolean)
  const compounds = (sel) => {
    const raw = splitTop(sel.trim(), (c) => /[\s>+~]/.test(c)), out = []
    let comb = ''
    raw.forEach((x, i) => { if (i % 2) comb += x; else if (x) { out.push({ comb: comb.trim() || (out.length ? ' ' : ''), sel: x }); comb = '' } })
    return out
  }
  const join = (cs) => cs.map((c, i) => (c.comb.trim() ? (i ? ' ' : '') + c.comb + ' ' : i ? ' ' : '') + c.sel).join('')
  const plain = (s) => s.replace(new RegExp(STATE.source, 'g'), ':is(*)').replace(/(?<!\\)(::[\w-]+(\([^)]*\))?|:(before|after)(?![\w-]))/g, '').trim()
  const valid = (s) => (!s || /[>+~]$/.test(s) ? (s + ' *').trim() : s)
  const parse = (part) => {
    if (!STATE.test(part)) return null
    const cs = compounds(part)
    for (let i = 0; i < cs.length; i++) {
      const open = /(?<!\\):(is|where)\(/g
      let m
      while ((m = open.exec(cs[i].sel))) {
        let depth = 1, j = m.index + m[0].length
        for (; j < cs[i].sel.length && depth; j++) { if (cs[i].sel[j] === '\\') j++; else if (cs[i].sel[j] === '(') depth++; else if (cs[i].sel[j] === ')') depth-- }
        const alt = list(cs[i].sel.slice(m.index + m[0].length, j - 1)).map(compounds).find((a) => a.length > 1 && a.slice(0, -1).some((c) => STATE.test(c.sel)))
        if (!alt) continue
        const last = alt[alt.length - 1], outer = cs[i].sel.slice(0, m.index) + cs[i].sel.slice(j)
        const target = (outer || '*') + (last.sel === '*' ? '' : ':is(' + last.sel + ')')
        const head = join(alt.slice(0, -1))
        return { state: /(?<!\\):hover(?![\w-])/.test(head) ? 'hover' : 'focus', trig: valid(plain(head)), rest: valid(plain((last.comb.trim() ? last.comb + ' ' : '') + join([{ comb: '', sel: target }, ...cs.slice(i + 1)]))) }
      }
      if (!STATE.test(cs[i].sel)) continue
      const head = join(cs.slice(0, i + 1)), tail = cs.slice(i + 1)
      return { state: /(?<!\\):hover(?![\w-])/.test(head) ? 'hover' : 'focus', trig: valid(plain(head)), rest: tail.length ? valid(plain((tail[0].comb.trim() ? tail[0].comb + ' ' : '') + join([{ comb: '', sel: tail[0].sel }, ...tail.slice(1)]))) : '' }
    }
    return null
  }
  const visit = (rules) => {
    for (const r of rules) {
      if (r.cssRules && !(r instanceof CSSStyleRule)) { try { visit(r.cssRules) } catch (_e) {  } continue }
      if (!(r instanceof CSSStyleRule) || !STATE.test(r.selectorText)) continue
      const props = [...r.style].filter((p) => !p.startsWith('--') && !/^transition/.test(p))
      if (!props.length) continue
      for (const part of list(r.selectorText)) {
        const p = parse(part)
        if (!p) continue
        const { state, trig, rest } = p
        let trigEls = []
        try { trigEls = [...document.querySelectorAll(trig)].filter((e) => inScope(e) && vis(e)) } catch (_e) { continue }
        if (!trigEls.length) continue
        let targets = []
        if (rest) { try { targets = [...document.querySelectorAll(trig + ' ' + rest)].filter(inScope) } catch (_e) {  } }
        const reveal = props.filter((p) => REVEAL.test(p))
        const key = trig + '|' + rest + '|' + state
        const prev = hover.get(key)
        const rec = prev || { state, trig, rest, els: trigEls, targets, props: new Set(), reveal: new Set(), hiddenTargets: 0 }
        props.forEach((p) => rec.props.add(p)); reveal.forEach((p) => rec.reveal.add(p))
        rec.hiddenTargets = Math.max(rec.hiddenTargets, targets.filter((t) => !vis(t)).length)
        hover.set(key, rec)
      }
    }
  }
  const sheets = [...document.styleSheets, ...(document.adoptedStyleSheets || [])]
  let foreign = 0
  for (const sh of sheets) { try { visit(sh.cssRules) } catch (_e) { foreign++ } }
  const showing = [], styling = []
  for (const rec of hover.values()) {
    const el = rec.els[0]
    const what = rec.rest ? (rec.targets[0] ? short(rec.targets[0]) + (rec.hiddenTargets ? ' (hidden now)' : '') : rec.rest) : 'itself'
    const line = short(el) + (rec.els.length > 1 ? ' ×' + rec.els.length : '') + ' ' + ref(el) + (label(el) ? ' "' + label(el) + '"' : '') + ' → ' + what + ' (' + [...(rec.reveal.size ? rec.reveal : rec.props)].slice(0, 4).join(', ') + ')' + (rec.state === 'focus' ? ' · focus' : '')
    const reveals = rec.rest && (rec.hiddenTargets || rec.reveal.size)
    const lost = rec.state === 'hover' && rec.rest && rec.hiddenTargets ? noTab(rec.els) : ''
    ;(reveals ? showing : styling).push({ line: line + lost, n: rec.els.length, hidden: rec.hiddenTargets })
  }
  showing.sort((a, b) => b.hidden - a.hidden || b.n - a.n)

  const NORMAL = /^(auto|default|text|inherit|initial|unset|vertical-text)$/
  const cursorGroups = new Map()
  for (const e of scope.querySelectorAll('*')) {
    if (!e.parentElement || e.matches(INTERACTIVE) || e.closest(INTERACTIVE)) continue
    const c = getComputedStyle(e).cursor
    if (NORMAL.test(c) || c === getComputedStyle(e.parentElement).cursor || !vis(e)) continue
    const key = short(e) + '|' + c.split(',').pop().trim()
    const g = cursorGroups.get(key) || { els: [], cursor: c.split(',').pop().trim() }
    g.els.push(e); cursorGroups.set(key, g)
  }
  const cursors = [...cursorGroups.values()].sort((a, b) => b.els.length - a.els.length).map((g) => short(g.els[0]) + (g.els.length > 1 ? ' ×' + g.els.length : '') + ' ' + ref(g.els[0]) + ' · cursor ' + g.cursor + (label(g.els[0]) ? ' "' + label(g.els[0]) + '"' : '') + (g.els[0].hasAttribute('onclick') ? ' · onclick' : '') + (/pointer$/.test(g.cursor) ? noTab(g.els) : ''))

  const tips = []
  for (const e of scope.querySelectorAll('[title],[data-tooltip],[data-tip],[data-title],[data-original-title]')) {
    if (!vis(e) || e.tagName === 'IFRAME') continue
    const t = e.getAttribute('data-tooltip') || e.getAttribute('data-tip') || e.getAttribute('data-title') || e.getAttribute('data-original-title') || e.getAttribute('title')
    if (!t || clean(t) === clean(e.innerText)) continue
    tips.push(short(e) + ' ' + ref(e) + ' — "' + clean(t, 60) + '"')
  }

  const opens = [], menus = []
  for (const e of scope.querySelectorAll('[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded],[aria-controls],details > summary')) {
    if (!vis(e)) continue
    const st = e.getAttribute('aria-expanded'), ctl = e.getAttribute('aria-controls'), hp = e.getAttribute('aria-haspopup')
    const list = o.compact && (hp === 'menu' || hp === 'true' || e.closest('nav,[role=navigation],[role=menubar]')) ? menus : opens
    list.push(short(e) + ' ' + ref(e) + (label(e) ? ' "' + label(e) + '"' : '') + (hp && hp !== 'true' ? ' → ' + hp : ctl ? ' → #' + ctl : ' → expands') + (st ? ' [' + (st === 'true' ? 'open' : 'closed') + ']' : '') + noTab([e]))
  }

  opens.unshift(...menus)

  const listed = new Set([...cursorGroups.values()].flatMap((g) => g.els))
  const lostGroups = new Map()
  for (const e of scope.querySelectorAll(INTERACTIVE + ',[onclick]')) {
    if (listed.has(e) || e.matches('[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded],[aria-controls],details > summary') || !vis(e) || !skipped(e)) continue
    if (e.parentElement && e.parentElement.closest('[aria-hidden=true]') && !label(e)) continue
    const k = short(e); (lostGroups.get(k) || lostGroups.set(k, []).get(k)).push(e)
  }
  const lostLines = [...lostGroups.values()].map((els) => short(els[0]) + (els.length > 1 ? ' ×' + els.length : '') + ' ' + ref(els[0]) + (label(els[0]) ? ' "' + label(els[0]) + '"' : ''))

  const PROPS = ['onMouseEnter', 'onPointerEnter', 'onMouseOver', 'onPointerOver']
  const listened = document.documentElement.hasAttribute('data-mg-ev-read')
  const jsGroups = new Map()
  const all = [...(scope === document.body ? [] : [scope]), ...scope.querySelectorAll('*')].slice(0, 30000)
  for (const e of all) {
    if (e === document.body || e.id === 'mokt-host') continue
    const keys = Object.keys(e), pk = keys.find((k) => k.startsWith('__reactProps$')), how = []
    let react = false
    if (e.hasAttribute('data-mg-ev') && !keys.some((k) => /^(__reactContainer\$|_reactListening)/.test(k))) how.push(...e.getAttribute('data-mg-ev').split(' '))
    if (pk && e[pk]) for (const p of PROPS) if (typeof e[pk][p] === 'function') { react = true; const t = p.slice(2).toLowerCase(); if (!how.includes(t)) how.push(t) }
    if (!how.length) continue
    const el = vis(e) ? e : [...e.querySelectorAll('*')].find(vis)
    if (!el) continue
    const r = el.getBoundingClientRect()
    if (r.width * r.height > 0.6 * innerWidth * innerHeight || r.right <= 0 || r.left >= document.documentElement.scrollWidth) continue
    const popup = el.matches('[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded]') || !!el.querySelector('[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded]')
    const link = !popup && !!el.closest('a[href]') && how.every((t) => t === 'mouseenter')
    const key = [short(el), how.join(), el.parentElement ? short(el.parentElement) : '', popup, Math.round(r.height / 8)].join('|')
    const g = jsGroups.get(key) || { els: [], how, react, popup, link }
    if (!g.els.includes(el)) g.els.push(el)
    jsGroups.set(key, g)
  }
  const jsHover = [...jsGroups.values()].sort((a, b) => b.popup - a.popup || a.link - b.link)
  const jsLines = jsHover.map((g) => short(g.els[0]) + (g.els.length > 1 ? ' ×' + g.els.length : '') + ' ' + ref(g.els[0]) + (label(g.els[0]) ? ' "' + label(g.els[0]) + '"' : '') + ' · ' + g.how.join(', ') + (g.react ? ' (React)' : ''))

  const sec = (title, list) => (list.length ? [title + ' (' + list.length + '):', ...list.slice(0, MAX).map((x) => '  ' + (x.line || x)), ...(list.length > MAX ? ['  … ' + (list.length - MAX) + ' more — hotspots with max:' + list.length] : [])] : [])
  const total = showing.length + jsLines.length + cursors.length + tips.length + opens.length + lostLines.length
  const text = [
    'hotspots: ' + total + ' (hover shows ' + showing.length + ' · js hover ' + jsLines.length + ' · cursor ' + cursors.length + ' · tooltips ' + tips.length + ' · expands ' + opens.length + (lostLines.length ? ' · Tab skips ' + lostLines.length : '') + (styling.length ? ' · hover restyles ' + styling.length : '') + ')'
      + (foreign ? ' · stylesheets from other domains not read: ' + foreign : '')
      + (listened ? '' : ' · event listeners not read (reload the Mokt extension), React handlers only'),
    ...sec('hover shows', showing),
    ...sec('js hover', jsLines),
    ...sec('expands', opens),
    ...sec('pointer cursor, not a button', cursors),
    ...sec('controls Tab skips', lostLines),
    ...sec('tooltips', tips),
    ...(o.styling ? sec('hover restyles', styling) : []),
  ].join('\n')
  const css = [...hover.values()].filter((r) => r.state === 'hover' && r.rest && (r.hiddenTargets || r.reveal.size))
  const asCss = (r) => ({ el: r.els[0], name: short(r.els[0]) })
  const asJs = (g) => ({ el: g.els[0], name: short(g.els[0]) + (label(g.els[0]) ? ' "' + label(g.els[0]) + '"' : '') })
  const queue = [...css.filter((r) => r.hiddenTargets).map(asCss), ...jsHover.filter((g) => g.popup).map(asJs), ...css.filter((r) => !r.hiddenTargets).map(asCss),
    ...jsHover.filter((g) => !g.popup && !g.link).map(asJs), ...jsHover.filter((g) => g.link).map(asJs)]
  const seen = new Set()
  const probe = queue.filter((q) => !seen.has(q.el) && seen.add(q.el)).map((q) => ({ ref: ref(q.el), kind: 'hover', name: q.name }))
    .concat([...scope.querySelectorAll('[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded]')].filter(vis).map((e) => ({ ref: ref(e), kind: 'open', name: short(e) + (label(e) ? ' "' + label(e) + '"' : '') })))
    .concat([...cursorGroups.values()].map((g) => ({ ref: ref(g.els[0]), kind: 'cursor', name: short(g.els[0]) })))
  if (o.compact) {
    const lines = []
    let shown = 0
    for (const [kind, items, limit] of [['expands', opens, 2], ['hover shows', showing, 1],
      ['js hover', jsLines, 1], ['cursor', cursors, 1], ['Tab skips', lostLines, 1], ['tooltips', tips, 1]]) {
      for (const item of items.slice(0, limit)) {
        lines.push('  ' + kind + ': ' + (item.line || item))
        shown++
      }
    }
    if (total > shown) lines.push('  … ' + (total - shown) + ' more — full:true for all')
    return { text, summary: lines, total, probe }
  }
  return { text, total, probe }
}

function pageProbeRest(o) {
  if (!document.getElementById('mg-probe-css')) { const st = document.createElement('style'); st.id = 'mg-probe-css'; st.textContent = '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}'; document.documentElement.appendChild(st) }
  if (!document.getElementById('mg-probe-rest')) { const d = document.createElement('div'); d.id = 'mg-probe-rest'; d.style.cssText = 'position:fixed;left:0;bottom:0;width:4px;height:4px;z-index:2147483647'; document.documentElement.appendChild(d) }
  const e = [...document.querySelectorAll(o.sel)].find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
  if (e) e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  return !!e
}

function pageProbeMark() {
  if (!document.getElementById('mg-probe-css')) { const st = document.createElement('style'); st.id = 'mg-probe-css'; st.textContent = '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}'; document.documentElement.appendChild(st) }
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01 }
  window.__mgProbe = new Set([...(document.body || document.documentElement).querySelectorAll('*')].filter((e) => vis(e) && e.id !== 'mg-probe-css' && e.id !== 'mg-probe-rest'))
  window.__mgProbeUrl = location.href
  return window.__mgProbe.size
}
function pageProbeDiff({ act = false } = {}) {
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01 }
  const before = window.__mgProbe || new Set()
  const now = [...(document.body || document.documentElement).querySelectorAll('*')].filter(vis)
  const fresh = now.filter((e) => !before.has(e))
  const top = fresh.filter((e) => !fresh.some((x) => x !== e && x.contains(e)))
  let candidates = top
  if (act && top.length > 1) {
    const panels = [...document.querySelectorAll('[aria-expanded=true][aria-controls]')]
      .flatMap(e => e.getAttribute('aria-controls').split(/\s+/).map(id => document.getElementById(id)))
      .filter(p => p && !before.has(p))
    const controls = 'a[href],button,input,select,textarea,summary,[role=menuitem],[role=button],[role=link]'
    const active = top.filter(e => e.matches(controls) || e.querySelector(controls))
    const linked = active.filter(e => panels.some(p => e.contains(p) || p.contains(e)))
    candidates = linked.length ? linked : [...new Set([...active, ...top])]
  }
  for (const x of document.querySelectorAll('[data-mg-appear]')) x.removeAttribute('data-mg-appear')
  const out = candidates.slice(0, 8).map((e, i) => {
    e.setAttribute('data-mg-appear', i + 1)
    const r = e.getBoundingClientRect(), t = (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()
    return { el: e.tagName.toLowerCase() + ([...e.classList].slice(0, 2).map((c) => '.' + c).join('')), text: t.slice(0, 80), size: Math.round(r.width) + '×' + Math.round(r.height), at: Math.round(r.left + scrollX) + ',' + Math.round(r.top + scrollY), sel: '[data-mg-appear="' + (i + 1) + '"]' }
  })
  return { appeared: out, more: top.length - out.length, urlChanged: location.href !== window.__mgProbeUrl ? location.href : undefined, gone: [...before].filter((e) => !e.isConnected || !vis(e)).length }
}

function pageProbeDone() { for (const id of ['mg-probe-css', 'mg-probe-rest']) { const x = document.getElementById(id); if (x) x.remove() }; for (const x of document.querySelectorAll('[data-mg-appear]')) x.removeAttribute('data-mg-appear'); return true }

module.exports = { pageHotspots, pageProbeRest, pageProbeMark, pageProbeDiff, pageProbeDone }
