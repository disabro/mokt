//
function pageHotspots(o) {
  o = o || {}
  const MAX = o.max || 25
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

  const REVEAL = /^(opacity|visibility|display|transform|scale|translate|max-height|height|max-width|width|clip-path|clip|pointer-events|z-index|top|left|right|bottom|inset)$/
  const hover = new Map()
  const visit = (rules) => {
    for (const r of rules) {
      if (r.cssRules && !(r instanceof CSSStyleRule)) { try { visit(r.cssRules) } catch (_e) {  } continue }
      if (!(r instanceof CSSStyleRule) || !/:(hover|focus-within|focus-visible|focus)\b/.test(r.selectorText)) continue
      const props = [...r.style].filter((p) => !p.startsWith('--') && !/^transition/.test(p))
      if (!props.length) continue
      for (const part of r.selectorText.split(',')) {
        const m = /^(.*?:(?:hover|focus-within|focus-visible|focus)\b[^\s>+~]*)(.*)$/.exec(part.trim())
        if (!m) continue
        const state = /:hover/.test(m[1]) ? 'hover' : 'focus'
        const trig = m[1].replace(/:(hover|focus-within|focus-visible|focus)\b/g, '').replace(/::?[\w-]+(\([^)]*\))?$/, '').trim() || '*'
        const rest = m[2].trim().replace(/:(hover|focus-within|focus-visible|focus)\b/g, '')
        let trigEls = []
        try { trigEls = [...document.querySelectorAll(trig)].filter((e) => inScope(e) && vis(e)) } catch (_e) { continue }
        if (!trigEls.length) continue
        let targets = []
        if (rest) { try { targets = [...document.querySelectorAll(trig + ' ' + rest.replace(/^[>+~]\s*/, (x) => x))].filter(inScope) } catch (_e) {  } }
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
    ;(reveals ? showing : styling).push({ line, n: rec.els.length, hidden: rec.hiddenTargets })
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
  const cursors = [...cursorGroups.values()].sort((a, b) => b.els.length - a.els.length).map((g) => short(g.els[0]) + (g.els.length > 1 ? ' ×' + g.els.length : '') + ' ' + ref(g.els[0]) + ' · cursor ' + g.cursor + (label(g.els[0]) ? ' "' + label(g.els[0]) + '"' : '') + (g.els[0].hasAttribute('onclick') ? ' · onclick' : ''))

  const tips = []
  for (const e of scope.querySelectorAll('[title],[data-tooltip],[data-tip],[data-title],[data-original-title]')) {
    if (!vis(e) || e.tagName === 'IFRAME') continue
    const t = e.getAttribute('data-tooltip') || e.getAttribute('data-tip') || e.getAttribute('data-title') || e.getAttribute('data-original-title') || e.getAttribute('title')
    if (!t || clean(t) === clean(e.innerText)) continue
    tips.push(short(e) + ' ' + ref(e) + ' — "' + clean(t, 60) + '"')
  }

  const opens = []
  for (const e of scope.querySelectorAll('[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded],[aria-controls],details > summary')) {
    if (!vis(e)) continue
    const st = e.getAttribute('aria-expanded'), ctl = e.getAttribute('aria-controls'), hp = e.getAttribute('aria-haspopup')
    opens.push(short(e) + ' ' + ref(e) + (label(e) ? ' "' + label(e) + '"' : '') + (hp && hp !== 'true' ? ' → ' + hp : ctl ? ' → #' + ctl : ' → expands') + (st ? ' [' + (st === 'true' ? 'open' : 'closed') + ']' : ''))
  }

  const sec = (title, list) => (list.length ? [title + ' (' + list.length + '):', ...list.slice(0, MAX).map((x) => '  ' + (x.line || x)), ...(list.length > MAX ? ['  … ' + (list.length - MAX) + ' more'] : [])] : [])
  const total = showing.length + cursors.length + tips.length + opens.length
  const text = [
    'hotspots: ' + total + ' (hover shows ' + showing.length + ' · cursor ' + cursors.length + ' · tooltips ' + tips.length + ' · expands ' + opens.length + (styling.length ? ' · hover restyles ' + styling.length : '') + ')'
      + (foreign ? ' · stylesheets from other domains not read: ' + foreign : ''),
    ...sec('hover shows', showing),
    ...sec('expands', opens),
    ...sec('pointer cursor, not a button', cursors),
    ...sec('tooltips', tips),
    ...(o.styling ? sec('hover restyles', styling) : []),
  ].join('\n')
  const probe = [...hover.values()].filter((r) => r.state === 'hover' && r.rest && (r.hiddenTargets || r.reveal.size)).map((r) => ({ ref: ref(r.els[0]), kind: 'hover', name: short(r.els[0]) }))
    .concat([...scope.querySelectorAll('[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded]')].filter(vis).map((e) => ({ ref: ref(e), kind: 'open', name: short(e) + (label(e) ? ' "' + label(e) + '"' : '') })))
    .concat([...cursorGroups.values()].map((g) => ({ ref: ref(g.els[0]), kind: 'cursor', name: short(g.els[0]) })))
  return { text, total, probe }
}

function pageProbeMark() {
  if (!document.getElementById('mg-probe-css')) { const st = document.createElement('style'); st.id = 'mg-probe-css'; st.textContent = '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}'; document.documentElement.appendChild(st) }
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01 }
  window.__mgProbe = new Set([...(document.body || document.documentElement).querySelectorAll('*')].filter((e) => vis(e) && e.id !== 'mg-probe-css'))
  window.__mgProbeUrl = location.href
  return window.__mgProbe.size
}
function pageProbeDiff() {
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01 }
  const before = window.__mgProbe || new Set()
  const now = [...(document.body || document.documentElement).querySelectorAll('*')].filter(vis)
  const fresh = now.filter((e) => !before.has(e))
  const top = fresh.filter((e) => !fresh.some((x) => x !== e && x.contains(e)))
  for (const x of document.querySelectorAll('[data-mg-appear]')) x.removeAttribute('data-mg-appear')
  const out = top.slice(0, 8).map((e, i) => {
    e.setAttribute('data-mg-appear', i + 1)
    const r = e.getBoundingClientRect(), t = (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()
    return { el: e.tagName.toLowerCase() + ([...e.classList].slice(0, 2).map((c) => '.' + c).join('')), text: t.slice(0, 80), size: Math.round(r.width) + '×' + Math.round(r.height), at: Math.round(r.left + scrollX) + ',' + Math.round(r.top + scrollY), sel: '[data-mg-appear="' + (i + 1) + '"]' }
  })
  return { appeared: out, more: Math.max(0, top.length - 8), urlChanged: location.href !== window.__mgProbeUrl ? location.href : undefined, gone: [...before].filter((e) => !e.isConnected || !vis(e)).length }
}

function pageProbeDone() { const st = document.getElementById('mg-probe-css'); if (st) st.remove(); for (const x of document.querySelectorAll('[data-mg-appear]')) x.removeAttribute('data-mg-appear'); return true }

module.exports = { pageHotspots, pageProbeMark, pageProbeDiff, pageProbeDone }
