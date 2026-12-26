//
function pageMotion(o) {
  o = o || {}
  const MAX = o.full ? Infinity : o.max || 40
  const scope = o.within ? document.querySelector(o.within) : document.documentElement
  if (!scope) return { error: 'no "' + o.within + '"' }
  const hashy = (c) => /^(sc-|css-|jsx-)|[0-9a-f]{5,}|^_/i.test(c) || /^(?=.*[a-z])(?=.*[A-Z])[a-zA-Z]{5,7}$/.test(c)
  const short = (e) => { const t = e.tagName.toLowerCase(), c = [...e.classList].find((x) => !hashy(x) && !/^(is-|has-|js-)/.test(x)); return t + (c ? '.' + c : '') + (e.id && /^[a-z][a-z-]{1,30}$/i.test(e.id) ? '#' + e.id : '') }
  let next = 0
  for (const x of document.querySelectorAll('[data-mg]')) next = Math.max(next, +x.getAttribute('data-mg') || 0)
  const ref = (e) => { if (!e.hasAttribute('data-mg')) e.setAttribute('data-mg', ++next); return '@' + e.getAttribute('data-mg') }
  const ours = (e) => !e || !e.tagName || /^mg-|^mokt/i.test(e.id || '') || /^MOKT-/.test(e.tagName)
  const ms = (v) => { if (typeof v === 'string') v = /ms$/.test(v) ? parseFloat(v) : parseFloat(v) * 1000; v = Math.round(v || 0); return v >= 1000 ? +(v / 1000).toFixed(2) + 's' : v + 'ms' }
  const ease = (s) => String(s || '').replace(/\s+/g, '').replace(/(^|[(,-])0\./g, '$1.')
  const val = (v) => { v = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); return v.length > 44 ? v.slice(0, 43) + '…' : v }
  const css = (n) => n.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())
  const frames = (kf) => {
    if (!kf || !kf.length) return ''
    const props = new Map()
    for (const k of kf) {
      const off = k.computedOffset != null ? k.computedOffset : k.offset
      for (const n of Object.keys(k)) {
        if (/^(offset|computedOffset|easing|composite)$/.test(n)) continue
        if (!props.has(n)) props.set(n, [])
        props.get(n).push([off, k[n]])
      }
    }
    const steps = kf.map((k) => k.easing).filter((e) => e && e !== 'linear')
    const out = [...props].slice(0, 4).map(([n, vs]) => css(n) + ' ' + vs.map(([off, v], i) => val(v) + (i && i < vs.length - 1 && off != null ? '@' + Math.round(off * 100) + '%' : '')).join(' → '))
    return out.join('; ') + (props.size > 4 ? '; +' + (props.size - 4) + ' more' : '') + (steps.length && new Set(steps).size === 1 && steps.length === kf.length - 1 ? ' (per-frame ' + ease(steps[0]) + ')' : '')
  }
  const timing = (t, c, tl) => {
    const p = [tl ? tl : ms(t.duration === 'auto' ? (c && c.duration) : t.duration)]
    if (t.easing && t.easing !== 'linear') p.push(ease(t.easing)); else p.push('linear')
    if (t.delay) p.push('delay ' + ms(t.delay))
    if (t.iterations !== 1) p.push(t.iterations === Infinity ? '∞' : '×' + t.iterations)
    if (t.direction && t.direction !== 'normal') p.push(t.direction)
    if (t.fill && t.fill !== 'none' && t.fill !== 'auto') p.push('fill ' + t.fill)
    return p.join(' ')
  }
  const groups = (list) => {
    const m = new Map()
    for (const x of list) { const g = m.get(x.key); if (g) g.els.push(x.el); else m.set(x.key, { head: x.head, tail: x.tail, els: [x.el], el: x.el }) }
    return [...m.values()]
  }
  const who = (els) => {
    const names = new Map()
    for (const e of els) { const s = short(e); names.set(s, (names.get(s) || 0) + 1) }
    const parts = [...names].slice(0, 3).map(([s, n]) => s + (n > 1 ? ' ×' + n : ''))
    return parts.join(', ') + (names.size > 3 ? ', …' : '') + ' ' + ref(els[0])
  }

  const running = []
  let anims = []
  try { anims = (o.within ? scope.getAnimations({ subtree: true }) : document.getAnimations()) } catch (_e) {  }
  for (const a of anims.slice(0, 600)) {
    const ef = a.effect, el = ef && ef.target
    if (!el || ours(el) || !scope.contains(el)) continue
    const t = ef.getTiming ? ef.getTiming() : {}, c = ef.getComputedTiming ? ef.getComputedTiming() : {}
    let kind, kf = ''
    try { kf = frames(ef.getKeyframes()) } catch (_e) {  }
    if (a.animationName) kind = 'animation ' + a.animationName
    else if (a.transitionProperty) kind = 'transition ' + a.transitionProperty
    else kind = 'script' + (a.id ? ' #' + a.id : '')
    const pseudo = ef.pseudoElement ? ef.pseudoElement : ''
    const state = a.playState === 'running' ? '' : ' [' + a.playState + ']'
    const tl = a.timeline && typeof DocumentTimeline !== 'undefined' && !(a.timeline instanceof DocumentTimeline) ? (a.timeline.constructor && /View/.test(a.timeline.constructor.name) ? 'view-driven' : 'scroll-driven') : ''
    const head = kind + ' ' + timing(t, c, tl) + state
    running.push({ key: head + '|' + kf + '|' + pseudo, head, tail: (pseudo ? pseudo + ' · ' : '') + kf, el })
  }

  const kfRules = new Map()
  let reduced = 0, unreadable = 0
  const visit = (rules) => {
    for (const r of rules) {
      if (r.type === 7 /* KEYFRAMES_RULE */) { if (!kfRules.has(r.name)) kfRules.set(r.name, r); continue }
      if (r.media && /prefers-reduced-motion/.test(r.media.mediaText)) reduced++
      if (r.cssRules) { try { visit(r.cssRules) } catch (_e) {  } }
    }
  }
  for (const sh of document.styleSheets) { try { visit(sh.cssRules) } catch (_e) { unreadable++ } }
  const kfText = (name) => {
    const r = kfRules.get(name)
    if (!r) return ''
    const kf = []
    for (const k of r.cssRules) for (const key of k.keyText.split(',')) {
      const obj = { offset: key.trim() === 'from' ? 0 : key.trim() === 'to' ? 1 : parseFloat(key) / 100 }
      for (const p of k.style) obj[p] = k.style.getPropertyValue(p)
      kf.push(obj)
    }
    kf.sort((a, b) => a.offset - b.offset)
    return frames(kf)
  }
  const isRunning = new Set(running.map((x) => x.el))
  const declared = []
  const all = o.within ? [scope, ...scope.querySelectorAll('*')] : [...document.querySelectorAll('*')]
  for (const e of all.slice(0, 8000)) {
    if (ours(e) || (e.closest && e.closest('[id^="mg-"]'))) continue
    const cs = getComputedStyle(e)
    const split = (s) => String(s || '').split(/,(?![^(]*\))/).map((x) => x.trim())
    const durs = split(cs.transitionDuration)
    if (durs.some((d) => parseFloat(d) > 0)) {
      const props = split(cs.transitionProperty), eases = split(cs.transitionTimingFunction), dels = split(cs.transitionDelay)
      const by = new Map()
      let vars = 0
      props.forEach((p, i) => {
        const d = durs[i % durs.length]
        if (!(parseFloat(d) > 0) || p === 'none') return
        if (p.startsWith('--')) { vars++; return }
        const dl = dels[i % dels.length], k = ms(d) + ' ' + ease(eases[i % eases.length]) + (parseFloat(dl) ? ' delay ' + ms(dl) : '')
        if (!by.has(k)) by.set(k, [])
        by.get(k).push(p)
      })
      const parts = [...by].map(([k, ps]) => ps.join(', ') + ' ' + k)
      if (vars && parts.length) parts[parts.length - 1] += ' (+' + vars + ' custom props)'
      if (parts.length) { const head = 'transition ' + parts.join(', '); declared.push({ key: head, head, tail: '', el: e }) }
    }
    if (cs.animationName && cs.animationName !== 'none' && !isRunning.has(e)) {
      const names = split(cs.animationName), ad = split(cs.animationDuration), ae = split(cs.animationTimingFunction), adl = split(cs.animationDelay), ai = split(cs.animationIterationCount), adir = split(cs.animationDirection), af = split(cs.animationFillMode)
      names.forEach((n, i) => {
        if (n === 'none') return
        const it = ai[i % ai.length], dir = adir[i % adir.length], fill = af[i % af.length], dl = adl[i % adl.length]
        const head = 'animation ' + n + ' ' + ms(ad[i % ad.length]) + ' ' + ease(ae[i % ae.length]) + (parseFloat(dl) ? ' delay ' + ms(dl) : '') + (it === 'infinite' ? ' ∞' : it !== '1' ? ' ×' + it : '') + (dir !== 'normal' ? ' ' + dir : '') + (fill !== 'none' ? ' fill ' + fill : '') + ' (not running)'
        declared.push({ key: head, head, tail: kfText(n), el: e })
      })
    }
  }

  const gsapLines = []
  const G = window.gsap
  if (G && G.globalTimeline && G.globalTimeline.getChildren) {
    let tw = []
    try { tw = G.globalTimeline.getChildren(true, true, false) } catch (_e) {  }
    for (const x of tw.slice(0, 300)) {
      const targets = (x.targets ? x.targets() : []).filter((e) => e && e.nodeType === 1 && scope.contains(e))
      if (!targets.length) continue
      const v = x.vars || {}
      const keys = Object.keys(v).filter((k) => !/^(duration|delay|ease|repeat|yoyo|stagger|onComplete|onStart|onUpdate|onRepeat|scrollTrigger|overwrite|immediateRender|paused|id|callbackScope|data|lazy|runBackwards|startAt|keyframes|inherit|repeatDelay|yoyoEase|onCompleteParams|onUpdateParams|onStartParams)$/.test(k))
      const head = 'gsap ' + ms((x.duration ? x.duration() : 0) * 1000) + ' ' + (typeof v.ease === 'string' ? v.ease : v.ease ? 'custom' : 'power1.out') + (v.delay ? ' delay ' + ms(v.delay * 1000) : '') + (v.repeat ? (v.repeat < 0 ? ' ∞' : ' repeat ' + v.repeat) : '') + (v.yoyo ? ' yoyo' : '') + (v.stagger ? ' stagger ' + (typeof v.stagger === 'number' ? ms(v.stagger * 1000) : 'obj') : '') + (v.scrollTrigger ? ' on scroll' : '')
      const tail = keys.slice(0, 5).map((k) => k + ' ' + (x._from || v.runBackwards ? 'from ' : '→ ') + val(v[k])).join('; ')
      for (const e of targets.slice(0, 20)) gsapLines.push({ key: head + '|' + tail, head, tail, el: e })
    }
  }

  const format = g => g.head + ' · ' + who(g.els) + (g.tail ? ' · ' + g.tail : '')
  const R = groups(running), D = groups(declared).sort((a, b) => b.els.length - a.els.length), S = groups(gsapLines)
  const lines = []
  const sum = 'motion: ' + R.length + ' running' + (R.length !== running.length ? ' (' + running.length + ' animations)' : '') + ', ' + D.length + ' declared' + (D.length !== declared.length ? ' (on ' + declared.length + ' elements)' : '')
    + (S.length ? ', ' + S.length + ' gsap tweens' : '') + (reduced ? ' · prefers-reduced-motion rules: ' + reduced : ' · no prefers-reduced-motion rules') + (unreadable ? ' · ' + unreadable + ' sheets unreadable (@keyframes from them missing)' : '')
  lines.push(sum)
  const unseen = [all.length > 8000 && 'transitions of ' + (all.length - 8000) + ' elements out of ' + all.length, anims.length > 600 && (anims.length - 600) + ' running animations'].filter(Boolean)
  if (unseen.length) lines.push('  not checked: ' + unseen.join(', ') + ' — narrow select')
  let more = 0
  for (const [kind, list, title] of [
    ['running', R, 'running now (duration easing [delay] [repeats] · target · keyframes):'],
    ['declared', D, 'declared — starts on hover / state change (most used first):'],
    ['gsap', S, 'gsap tweens:'],
  ]) {
    if (!list.length) continue
    if (o.compact) {
      lines.push('  ' + kind + ': ' + format(list[0]))
      more += list.length - 1
    } else {
      lines.push(title)
      for (const g of list.slice(0, MAX)) lines.push('  ' + format(g))
      if (list.length > MAX) lines.push('  … ' + (list.length - MAX) + ' more — outline with full:true' + (o.within ? ' and this select' : '') + ' lists all')
    }
  }
  if (more) lines.push('  … ' + more + ' more — full:true for all')
  return { text: lines.join('\n'), running: R.length, declared: D.length, gsap: S.length, total: R.length + D.length + S.length }
}

module.exports = { pageMotion }
