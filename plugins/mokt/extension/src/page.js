async function moktPage(opts) {
  opts = opts || {}
  const res = [], seen = new Map(), warnings = []
  const tok = (url, kind) => {
    const k = kind + ' ' + url
    if (!seen.has(k)) { seen.set(k, res.length); res.push({ url, kind }) }
    return '\uE000' + seen.get(k) + '\uE001'
  }
  const abs = (u, base) => { try { return new URL(u, base || document.baseURI).href } catch (_e) { return null } }
  const blobs = new Map()
  const toData = (u, base) => {
    if (!u) return u
    u = u.trim()
    if (/^(data|about|javascript):/i.test(u) || u[0] === '#') return u
    if (/^blob:/i.test(u)) return blobs.get(u) || u
    const a = abs(u, base)
    return a && /^https?:/i.test(a) ? tok(a, 'data') : u
  }
  const URL_RE = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)\s'"]*))\s*\)/g
  const cssUrls = (text, base) => text.replace(URL_RE, (m, a, b, c) => {
    const u = (a !== undefined ? a : b !== undefined ? b : c).replace(/\\(["'\\])/g, '$1')
    if (!u || u[0] === '#' || /^data:/i.test(u)) return m
    const r = toData(u, base)
    return r === u ? m : 'url("' + r + '")'
  })
  let ruleCount = 0
  const cssOf = (sheet, top) => {
    let rules
    try { rules = sheet.cssRules } catch (_e) { return null }
    if (!rules) return null
    if (top) ruleCount += rules.length
    const base = sheet.href || document.baseURI, out = []
    for (const r of rules) {
      if (r.type === 3 /* IMPORT */) {
        const inner = r.styleSheet && cssOf(r.styleSheet, false)
        if (inner === null || inner === undefined) { out.push(cssUrls(r.cssText, base)); continue }
        let t = inner
        if (r.media && r.media.mediaText) t = '@media ' + r.media.mediaText + ' {\n' + t + '\n}'
        if (r.supportsText) t = '@supports ' + r.supportsText + ' {\n' + t + '\n}'
        if (r.layerName !== null && r.layerName !== undefined) t = '@layer' + (r.layerName ? ' ' + r.layerName : '') + ' {\n' + t + '\n}'
        out.push(t)
      } else out.push(cssUrls(r.cssText, base))
    }
    return out.join('\n')
  }
  const styleText = (css) => '\n' + css.replace(/<\/(style)/gi, '<\\/$1') + '\n'

  for (const img of document.images) {
    const u = img.currentSrc || img.src
    if (/^blob:/i.test(u) && !blobs.has(u)) {
      try {
        const b = await (await fetch(u)).blob()
        blobs.set(u, await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ok(u); fr.readAsDataURL(b) }))
      } catch (_e) { warnings.push('blob image could not be read: ' + u) }
    }
  }

  const drop = new Set()
  for (const sel of opts.hide || []) {
    let n = 0
    try { for (const e of document.querySelectorAll(sel)) { drop.add(e); n++ } } catch (e) { warnings.push('hide «' + sel + '»: ' + e.message); continue }
    if (!n) warnings.push('hide "' + sel + '": nothing found')
  }
  for (const e of document.documentElement.children) if (e !== document.head && e !== document.body) drop.add(e)
  for (const id of ['mokt-host', 'figma-ir-host', 'mokt-shot', 'mokt-freeze']) { const e = document.getElementById(id); if (e) drop.add(e) }

  const root = document.documentElement, clone = root.cloneNode(true)
  const src = [root, ...root.querySelectorAll('*')], dst = [clone, ...clone.querySelectorAll('*')]
  const pair = new Map()
  for (let i = 0; i < src.length; i++) pair.set(src[i], dst[i])

  let sheets = 0, foreign = 0
  const replaced = new Set()
  const swapSheets = (list) => { for (const sheet of list) {
    const own = sheet.ownerNode, c = own && pair.get(own)
    if (!c || drop.has(own) || !own.closest || own.parentElement === root) continue
    const st = document.createElement('style')
    const media = sheet.media && sheet.media.mediaText
    if (media) st.setAttribute('media', media)
    if (sheet.disabled) st.setAttribute('media', 'not all')
    const css = cssOf(sheet, true)
    if (css === null) {
      if (!sheet.href) continue
      st.textContent = tok(sheet.href, 'css')
      foreign++
    } else st.textContent = styleText(css)
    st.setAttribute('data-mokt-css', sheet.href ? 'link' : 'style')
    c.replaceWith(st)
    replaced.add(own)
    sheets++
  } }
  swapSheets(document.styleSheets)
  let adopted = 0
  const adoptedCss = new Map()
  const adoptInto = (list, into) => {
    if (!into) return
    for (const sheet of list || []) {
      if (!adoptedCss.has(sheet)) adoptedCss.set(sheet, cssOf(sheet, false))
      const css = adoptedCss.get(sheet)
      if (css === null) continue
      adopted += sheet.cssRules.length
      const st = document.createElement('style')
      st.setAttribute('data-mokt-css', 'adopted')
      st.textContent = styleText(css)
      into.appendChild(st)
    }
  }
  adoptInto(document.adoptedStyleSheets, clone.querySelector('head'))

  const kill = []
  let shadows = 0, frames = 0, media = 0, canvases = 0, topLayer = 0, held = 0, scrolled = 0
  const defined = new Set()
  const shadowInto = (sr, c) => {
    const t = document.createElement('template')
    t.setAttribute('shadowrootmode', 'open')
    if (sr.delegatesFocus) t.setAttribute('shadowrootdelegatesfocus', '')
    if (sr.clonable) t.setAttribute('shadowrootclonable', '')
    for (const n of sr.childNodes) t.content.appendChild(n.cloneNode(true))
    const s = [...sr.querySelectorAll('*')], d = [...t.content.querySelectorAll('*')]
    for (let i = 0; i < s.length; i++) pair.set(s[i], d[i])
    swapSheets(sr.styleSheets)
    adoptInto(sr.adoptedStyleSheets, t.content)
    for (let i = 0; i < s.length; i++) fix(s[i], d[i])
    c.insertBefore(t, c.firstChild)
    shadows++
  }
  const fix = (o, c) => {
    if (drop.has(o)) { kill.push(c); return }
    if (replaced.has(o)) return
    if (o.shadowRoot) shadowInto(o.shadowRoot, c)
    const tag = o.localName
    if (tag.includes('-') && !o.getAttribute('is')) { try { if (o.matches(':defined')) defined.add(tag) } catch (_e) {  } }
    if (tag === 'script' || tag === 'noscript' || tag === 'base') { kill.push(c); return }
    if (tag === 'link') {
      const rel = (o.getAttribute('rel') || '').toLowerCase()
      if (/\b(preload|modulepreload|prefetch|preconnect|dns-prefetch|prerender)\b/.test(rel) || /\bstylesheet\b/.test(rel)) { kill.push(c); return }
      if (/\bicon\b/.test(rel) && o.href) c.setAttribute('href', toData(o.href))
      else if (o.getAttribute('href')) c.setAttribute('href', o.href)
      c.removeAttribute('integrity')
    }
    if (tag === 'meta') {
      const eq = (o.getAttribute('http-equiv') || '').toLowerCase()
      if (eq === 'content-security-policy' || eq === 'refresh') { kill.push(c); return }
      if (/csrf|xsrf|token/i.test(o.getAttribute('name') || '')) c.setAttribute('content', '')
      if ((o.getAttribute('charset') || '') && o.parentElement === document.head) { kill.push(c); return }
    }
    for (const a of [...c.attributes]) {
      const n = a.name.toLowerCase()
      if (n.startsWith('on') || n === 'nonce' || n.startsWith('data-mokt') || n === 'data-figma-ir') c.removeAttribute(a.name)
      else if ((n === 'href' || n === 'src' || n === 'action' || n === 'formaction' || n === 'xlink:href') && /^\s*javascript:/i.test(a.value)) c.removeAttribute(a.name)
    }
    if ((o.scrollTop || o.scrollLeft) && o !== root && o !== document.body) { c.setAttribute('data-mokt-scroll', Math.round(o.scrollLeft) + ',' + Math.round(o.scrollTop)); scrolled++ }
    if (c.hasAttribute('style')) c.setAttribute('style', cssUrls(c.getAttribute('style'), document.baseURI))
    if (tag === 'style' && c.localName === 'style' && !o.sheet) c.textContent = styleText(cssUrls(o.textContent, document.baseURI))
    if (tag === 'img') {
      let u = o.currentSrc || o.src
      if (!u && o.srcset) u = abs(o.srcset.split(',')[0].trim().split(/\s+/)[0])
      if (u) c.setAttribute('src', toData(u))
      c.removeAttribute('srcset'); c.removeAttribute('sizes')
      if (c.getAttribute('loading') === 'lazy') c.removeAttribute('loading')
    }
    if (tag === 'source' && o.parentElement && o.parentElement.localName === 'picture') { kill.push(c); return }
    if (tag === 'input') {
      const type = (o.type || '').toLowerCase()
      if (type === 'image' && o.src) c.setAttribute('src', toData(o.src))
      if (type === 'checkbox' || type === 'radio') { if (o.checked) c.setAttribute('checked', ''); else c.removeAttribute('checked') }
      else if (type === 'password') c.removeAttribute('value')
      else if (type === 'hidden' && /csrf|xsrf|token/i.test((o.name || '') + ' ' + (o.id || ''))) c.removeAttribute('value')
      else if (type !== 'file') c.setAttribute('value', o.value)
    }
    if (tag === 'textarea') c.textContent = o.value
    if (tag === 'option') { if (o.selected) c.setAttribute('selected', ''); else c.removeAttribute('selected') }
    if (tag === 'video') { media++; if (o.poster) c.setAttribute('poster', toData(o.poster)); c.removeAttribute('autoplay') }
    if (tag === 'audio') media++
    if (tag === 'iframe' || tag === 'frame' || tag === 'object' || tag === 'embed') frames++
    if (tag === 'canvas') {
      try {
        const img = document.createElement('img')
        for (const a of c.attributes) img.setAttribute(a.name, a.value)
        const shot = o.getAttribute('data-mokt-shot')
        img.setAttribute('src', shot || o.toDataURL('image/png'))
        if (shot) img.setAttribute('data-mokt-canvas', 'shot')
        if (!img.style.width) img.style.width = o.getBoundingClientRect().width + 'px'
        if (!img.style.height) img.style.height = o.getBoundingClientRect().height + 'px'
        const ocs = getComputedStyle(o)
        for (const p of ['max-width', 'max-height', 'min-width', 'min-height', 'object-fit']) img.style.setProperty(p, ocs.getPropertyValue(p))
        c.replaceWith(img)
        canvases++
      } catch (_e) { warnings.push('canvas could not be read (an image from another domain)') }
    }
    if (tag === 'image' || tag === 'feImage') {
      for (const n of ['href', 'xlink:href']) { const v = o.getAttribute(n); if (v) c.setAttribute(n, toData(v)) }
    }
    if (tag === 'use') {
      for (const n of ['href', 'xlink:href']) {
        const v = o.getAttribute(n)
        if (!v || v[0] === '#') continue
        const h = v.indexOf('#'), a = abs(h < 0 ? v : v.slice(0, h))
        if (a) c.setAttribute(n, tok(a, 'sprite') + (h < 0 ? '' : v.slice(h)))
      }
    }
    if ((tag === 'a' || tag === 'area') && c.getAttribute('href') && !/^\s*#/.test(c.getAttribute('href'))) c.setAttribute('href', o.href)
    if (tag === 'form' && o.getAttribute('action')) c.setAttribute('action', o.action)
    let top = false
    try { top = (o.hasAttribute && o.hasAttribute('popover') && o.matches(':popover-open')) || (o.localName === 'dialog' && o.open && o.matches(':modal')) } catch (_e) {  }
    if (top) {
      const r = o.getBoundingClientRect()
      c.removeAttribute('popover')
      if (o.localName === 'dialog') c.setAttribute('open', '')
      c.style.setProperty('display', getComputedStyle(o).display, 'important')
      for (const [k, v] of [['position', 'fixed'], ['inset', 'auto'], ['left', r.left + 'px'], ['top', r.top + 'px'], ['margin', '0'], ['width', r.width + 'px'], ['height', r.height + 'px'], ['z-index', '2147483000']]) c.style.setProperty(k, v, 'important')
      topLayer++
    }
    if (o.getAnimations) {
      const props = new Set()
      for (const a of o.getAnimations()) {
        if (a.effect && a.effect.target !== o) continue
        if (a.transitionProperty) { if (a.playState !== 'finished') props.add(a.transitionProperty) ; continue }
        const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming()
        const script = !a.animationName
        if ((a.playState !== 'paused' && !script) || !t || !isFinite(t.endTime)) continue
        for (const k of a.effect.getKeyframes()) for (const n of Object.keys(k)) if (!/^(offset|computedOffset|easing|composite)$/.test(n)) props.add(n.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()))
      }
      if (props.size) {
        const cs = getComputedStyle(o)
        for (const n of props) { if (n === 'all') continue; const v = cs.getPropertyValue(n); if (v) c.style.setProperty(n, v, 'important') }
        c.style.setProperty('transition', 'none', 'important'); c.style.setProperty('animation', 'none', 'important')
        held++
      }
    }
  }
  for (let i = 0; i < src.length; i++) fix(src[i], dst[i])
  if (topLayer) warnings.push('top layer (popover, modal <dialog>): ' + topLayer + ' — placed where they were on screen, without the dimming under them')
  if (held) warnings.push('frozen motion: ' + held + ' elements — the file has the on-screen values (a transition or animation paused)')
  for (const c of kill) c.remove()
  if (scrolled) {
    const sc = document.createElement('script')
    sc.textContent = 'addEventListener("load",function(){(function f(r){r.querySelectorAll("[data-mokt-scroll]").forEach(function(e){var p=e.getAttribute("data-mokt-scroll").split(",");e.scrollLeft=+p[0];e.scrollTop=+p[1]});r.querySelectorAll("*").forEach(function(e){if(e.shadowRoot)f(e.shadowRoot)})})(document)});'
    ;(clone.querySelector('body') || clone).appendChild(sc)
  }
  if (defined.size) {
    const sc = document.createElement('script')
    sc.textContent = JSON.stringify([...defined].sort()) + '.forEach(function(n){try{customElements.get(n)||customElements.define(n,class extends HTMLElement{})}catch(e){}});'
    const h = clone.querySelector('head') || clone
    h.insertBefore(sc, h.firstChild)
  }

  if (frames) warnings.push('frames and embedded objects: ' + frames + ' — not embedded')
  if (media) warnings.push('video and audio: ' + media + ' — not embedded (only the video poster is)')

  const bodyText = (document.body && document.body.innerText || '').slice(0, 3000)
  const blocked = /^(access denied|just a moment|attention required)/i.test(document.title.trim()) || /you are being rate limited|checking your browser|error 1015|verify you are human/i.test(bodyText)
    ? (document.title.trim() + ' · ' + ((bodyText.match(/[^\n]*(rate limited|checking your browser|error 10\d\d|verify you are human)[^\n]*/i) || [''])[0]).trim()).slice(0, 160) : null

  const dt = document.doctype
  const doctype = dt ? '<!DOCTYPE ' + dt.name + (dt.publicId ? ' PUBLIC "' + dt.publicId + '"' : '') + (!dt.publicId && dt.systemId ? ' SYSTEM' : '') + (dt.systemId ? ' "' + dt.systemId + '"' : '') + '>' : ''
  const now = new Date(), off = -now.getTimezoneOffset(), p2 = (n) => String(n).padStart(2, '0')
  const when = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate()) + ' ' + p2(now.getHours()) + ':' + p2(now.getMinutes())
    + ' ' + (off < 0 ? '-' : '+') + p2(Math.floor(Math.abs(off) / 60)) + (Math.abs(off) % 60 ? p2(Math.abs(off) % 60) : '')
  return {
    doctype, html: clone.outerHTML, res, warnings,
    meta: { url: location.href, title: document.title, when, vw: innerWidth, vh: innerHeight, dpr: Math.round(devicePixelRatio * 100) / 100, blocked, build: await moktBuild() },
    stats: { cssRules: ruleCount, sheets, foreignSheets: foreign, adoptedRules: adopted, canvases, shadowRoots: shadows, customElements: defined.size },
  }
}

async function moktBuild() {
  const base = location.hostname.split('.').slice(-2).join('.')
  const srcs = [...document.scripts].map((s) => s.src).filter(Boolean).filter((u) => { try { const h = new URL(u).hostname; return h === base || h.endsWith('.' + base) } catch (_e) { return false } })
    .map((u) => u.split('?')[0])
  if (!srcs.length || !(window.crypto && crypto.subtle)) return null
  const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode([...new Set(srcs)].sort().join('\n')))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 8)
}

function moktScroller(sel) {
  if (sel) return document.querySelector(sel)
  const go = (e, top) => e.scrollTo({ top, behavior: 'instant' })
  const can = (e) => { const t = e.scrollTop; go(e, t > 0 ? t - 1 : t + 1); const ok = e.scrollTop !== t; go(e, t); return ok }
  const se = document.scrollingElement || document.documentElement
  if (se.scrollHeight > se.clientHeight + 1 && can(se)) return se
  let best = null, area = 0
  for (const e of document.querySelectorAll('body *')) {
    if (e.scrollHeight <= e.clientHeight + 1 || !/(auto|scroll|overlay)/.test(getComputedStyle(e).overflowY)) continue
    const r = e.getBoundingClientRect(), a = r.width * r.height
    if (a > area && can(e)) { area = a; best = e }
  }
  return best || se
}
const moktSleep = (t) => new Promise((r) => ((window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout).call(window, r, t))
async function moktQuiet(max, quiet) {
  const t0 = Date.now(), q = quiet || 80
  let last = t0
  const mo = new MutationObserver(() => { last = Date.now() })
  mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
  const busy = () => {
    for (const a of document.getAnimations ? document.getAnimations() : []) {
      if (a.playState !== 'running') continue
      const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming()
      if (t && isFinite(t.endTime) && t.progress !== null && t.progress < 1) return true
    }
    for (const i of document.images) {
      if (i.complete || i.loading === 'lazy') continue
      const r = i.getBoundingClientRect()
      if (r.width && r.height && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) return true
    }
    return false
  }
  try {
    if (document.fonts && document.fonts.status !== 'loaded') await Promise.race([document.fonts.ready, moktSleep(max)])
    for (;;) {
      const now = Date.now()
      if (now - t0 >= max) return { ms: now - t0, quiet: false }
      if (now - last >= q && !busy()) return { ms: now - t0, quiet: true }
      await moktSleep(Math.min(20, Math.max(1, max - (now - t0))))
    }
  } finally { mo.disconnect() }
}
async function moktScrollEnd(sel, ms) {
  const sleepA = moktSleep
  const el = moktScroller(sel)
  if (!el) throw new Error('scroll end: no "' + sel + '"')
  const to = (top) => el.scrollTo({ top, behavior: 'instant' })
  let last = -1, stable = 0, n = 0
  const t0 = Date.now()
  while (Date.now() - t0 < (ms || 60000)) {
    const max = el.scrollHeight - el.clientHeight
    if (el.scrollTop >= max - 1) {
      if (el.scrollHeight === last) { if (++stable >= 2) break } else { stable = 0; last = el.scrollHeight }
      await moktQuiet(500, 150)
      continue
    }
    to(Math.min(max, el.scrollTop + Math.max(200, el.clientHeight * 0.8))); n++
    await Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), sleepA(400)])
    await moktQuiet(200, 50)
  }
  const height = el.scrollHeight
  to(0)
  await moktQuiet(300, 80)
  return { steps: n, height, timeout: Date.now() - t0 >= (ms || 60000) }
}

async function moktReveal(ms) {
  const el = moktScroller(null)
  if (!el || el.scrollHeight <= el.clientHeight + 1) return { steps: 0 }
  const was = new Set(document.getAnimations ? document.getAnimations() : [])
  const hist = new Map()
  let waiting = false, last = 0
  const ticker = (h) => h.n >= 3 && (h.last - h.first) / (h.n - 1) >= 100
  const mo = new MutationObserver((rs) => {
    const now = Date.now()
    for (const x of rs) {
      const h = hist.get(x.target) || { n: 0, first: now, last: now }
      h.n++; h.last = now; hist.set(x.target, h)
      if (waiting && !ticker(h)) last = now
    }
  })
  mo.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['style', 'class'] })
  try {
    const r = await moktScrollEnd(null, ms || 15000)
    let finished = 0
    for (const a of document.getAnimations ? document.getAnimations() : []) {
      if (was.has(a)) continue
      const t = a.effect && a.effect.getComputedTiming && a.effect.getComputedTiming()
      if (!t || !isFinite(t.endTime)) continue
      try { a.finish(); finished++ } catch (_e) {  }
    }
    waiting = true; last = Date.now()
    const t0 = Date.now()
    while (Date.now() - last < 200 && Date.now() - t0 < 2000) await moktSleep(50)
    return Object.assign(r, { finished })
  } finally { mo.disconnect() }
}

const moktT = (e) => (e.textContent || '').trim().replace(/\s+/g, ' ')
function moktVisible(e) {
  const r = e.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'
}
function moktFind(spec) {
  if (typeof spec === 'string') spec = { selector: spec }
  const want = spec.text !== undefined ? String(spec.text).trim().replace(/\s+/g, ' ') : null
  const part = spec.contains !== undefined ? String(spec.contains) : null
  const ok = (e) => (want === null || moktT(e) === want) && (part === null || moktT(e).includes(part))
  if (spec.selector) {
    for (const e of document.querySelectorAll(spec.selector)) if (moktVisible(e) && ok(e)) return e
    return null
  }
  if (want === null && part === null) return null
  const needle = want !== null ? want : part
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.data.trim().replace(/\s+/g, ' ')
    if (!t || (want !== null ? !want.includes(t) : !t.includes(part) && !part.includes(t))) continue
    for (let e = n.parentElement; e && e !== document.body; e = e.parentElement) {
      const et = moktT(e)
      if (et.length > needle.length * 3 + 40) break
      if (ok(e) && moktVisible(e)) return e
    }
  }
  return null
}
const moktSpecText = (spec) => typeof spec === 'string' ? spec : [spec.selector, spec.text !== undefined && '"' + spec.text + '"', spec.contains !== undefined && '…' + spec.contains + '…'].filter(Boolean).join(' ')
async function moktWait(spec, ms) {
  const t0 = Date.now()
  for (;;) {
    const e = moktFind(spec)
    if (e) return e
    if (Date.now() - t0 > (ms || 8000)) throw new Error('timed out waiting for ' + moktSpecText(spec) + ' after ' + Math.round((ms || 8000) / 1000) + ' s')
    await new Promise((r) => setTimeout(r, 100))
  }
}
async function moktCenter(spec, ms) {
  const e = await moktWait(spec, ms)
  let r = e.getBoundingClientRect()
  if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) { e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); r = e.getBoundingClientRect() }
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}
