function irOutline(o) {
  o = o || {}
  const MAX = o.max || 400, DEPTH = o.depth || 12
  const selected = o.select ? document.querySelector(o.select) : document.body
  if (!selected) return 'no element ' + o.select
  const EXCL = o.exclude ? [].concat(o.exclude).map((x) => (x === 'chrome' ? 'header,nav,aside,footer,[role=banner],[role=navigation],[role=contentinfo],[role=complementary]' : x)).join(',') : null
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META', 'BR', 'WBR'])
  const LAND = { HEADER: 'header', NAV: 'nav', MAIN: 'main', ASIDE: 'aside', FOOTER: 'footer', SECTION: 'section', ARTICLE: 'article', FORM: 'form', DIALOG: 'dialog', UL: 'list', OL: 'list', TABLE: 'table', FIELDSET: 'fieldset' }
  const ROLE = { dialog: 'dialog', alertdialog: 'dialog', menu: 'menu', menubar: 'menu', listbox: 'listbox', tablist: 'tabs', tabpanel: 'tabpanel', navigation: 'nav', banner: 'header', contentinfo: 'footer', main: 'main', tooltip: 'tooltip', list: 'list', grid: 'table', radiogroup: 'radiogroup', toolbar: 'toolbar' }
  const clean = (s, n) => { s = (s || '').replace(/\s+/g, ' ').trim(); return s.length > (n || 60) ? s.slice(0, (n || 60) - 1) + '…' : s }
  const q = (s) => '"' + s.replace(/"/g, "'") + '"'
  const styles = new Map(), rects = new Map()
  const cs = (e) => styles.get(e) || styles.set(e, getComputedStyle(e)).get(e)
  const rect = (e) => rects.get(e) || rects.set(e, e.getBoundingClientRect()).get(e)
  const visible = (e) => {
    const r = rect(e), s = cs(e)
    return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.01 && (r.width > 1 && r.height > 1 || s.display === 'contents')
  }
  const hashy = (c) => /^(sc-|css-|jsx-)|[0-9a-f]{5,}|^_/i.test(c) || /^(?=.*[a-z])(?=.*[A-Z])[a-zA-Z]{5,7}$/.test(c)
  const goodClass = (e) => [...(e.classList || [])].find((c) => !hashy(c) && !/^(is-|has-|js-)/.test(c) && /[a-z]/.test(c) && c.length > 2) || ''
  function sel(e) {
    if (e.id && !hashy(e.id)) return '#' + CSS.escape(e.id)
    for (const a of ['data-testid', 'data-test', 'data-qa', 'name', 'aria-label']) {
      const v = e.getAttribute(a); if (v && v.length < 40) { const s = e.tagName.toLowerCase() + '[' + a + '=' + JSON.stringify(v) + ']'; if (document.querySelectorAll(s).length === 1) return s }
    }
    const parts = []; let n = e
    while (n && n.nodeType === 1 && n !== document.body && parts.length < 4) {
      let s = n.tagName.toLowerCase()
      const c = [...n.classList].filter((x) => !hashy(x)).slice(0, 2)
      if (c.length) s += '.' + c.map((x) => CSS.escape(x)).join('.')
      const sib = n.parentElement ? [...n.parentElement.children].filter((x) => x.tagName === n.tagName) : []
      if (sib.length > 1) s += ':nth-of-type(' + (sib.indexOf(n) + 1) + ')'
      parts.unshift(s)
      if (document.querySelectorAll(parts.join(' > ')).length === 1) break
      n = n.parentElement
    }
    return parts.join(' > ')
  }
  const ownText = (e) => clean([...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '))
  function iconWords(raw) {
    const parts = raw.split(/[._-]+/).filter(Boolean)
    while (parts.length) {
      const end = parts.at(-1)
      const hash = /^[a-f\d]{6,}$/i.test(end) || (/\d/.test(end) &&
        (end.length >= 8 || end.length >= 5 && /[A-Z]/.test(end)))
      if (!hash && !/^(?:color|light|dark|svg|png|webp|avif|gif|jpe?g|\d+x)$/i.test(end)) break
      parts.pop()
    }
    const name = parts.join(' ')
    return /\p{L}/u.test(name) && !/^(?:fa|ico|icon|css|jsx|sc)$/i.test(name) ? clean(name, 40) : ''
  }
  function iconName(e) {
    if (o.appeared) {
      const use = e.querySelector('use')
      const href = use && (use.getAttribute('href') || use.getAttribute('xlink:href'))
      if (href) return href.split('#').pop()
      const img = e.querySelector('img[alt],img[src]')
      if (img) return img.alt || (img.getAttribute('src') || '').split('/').pop().split('?')[0].replace(/\.\w+$/, '')
      return goodClass(e)
    }
    for (const cls of e.classList) {
      if (/^(?:is-|has-|js-|css-|sc-|jsx-|_)/.test(cls)) continue
      const name = iconWords(cls)
      if (name.length > 2 && !hashy(name)) return name
    }
    return ''
  }
  function iconHint(e) {
    const data = e.getAttribute('data-icon') || e.querySelector('[data-icon]')?.getAttribute('data-icon')
    if (data) return clean(data, 40)
    const use = e.querySelector('use')
    const href = use && (use.getAttribute('href') || use.getAttribute('xlink:href'))
    if (href?.includes('#')) return iconWords(href.split('#').pop())
    for (const node of [e, ...e.querySelectorAll('[class]')]) {
      for (const cls of node.classList) {
        const m = /^(?:fa|icon|ico)-([\w.-]+)$/.exec(cls)
        if (m && !/^(?:solid|regular|brands|fw|lg|sm|spin|\d+x)$/.test(m[1])) return iconWords(m[1])
      }
    }
    const img = e.querySelector('img[alt],img[src]')
    return img ? clean(img.alt, 40) || iconWords((img.getAttribute('src') || '').split(/[?#]/)[0].split('/').pop()) : ''
  }

  function neighbor(e) {
    const r = rect(e)
    for (const dir of ['nextSibling', 'previousSibling']) {
      let n = e[dir]
      while (n && (n.nodeType === 8 || n.nodeType === 3 && !n.textContent.trim())) n = n[dir]
      if (!n || n.nodeType === 1 && !visible(n)) continue
      const t = clean(n.nodeType === 3 ? n.textContent : n.innerText)
      if (!t || t.length > 24) continue
      const range = document.createRange()
      range.selectNodeContents(n)
      const b = range.getBoundingClientRect()
      const side = r.bottom <= b.top ? 'above' : r.top >= b.bottom ? 'below' : r.left < b.left ? 'left of' : 'right of'
      return '(no name, ' + side + ' ' + q(t) + ')'
    }
    return ''
  }

  const item = 'article,li,tr,[role=article],[role=listitem],[role=row],.card,.row'
  function context(e) {
    const card = e.parentElement?.closest(item)
    let fallback = ''
    for (let p = e.parentElement; p && root.contains(p) && !p.matches('body,main,nav,ul,ol,table,footer'); p = p.parentElement) {
      const headings = p.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')
      if (!card && (headings.length > 1 || p.querySelector(item))) break
      if (headings.length > 1 && p.querySelector('section,article')) break
      let title = ''
      for (const h of headings) {
        if (e.contains(h) || h.closest(item) !== card || !visible(h) || h.closest('button') || (EXCL && h.closest(EXCL))) continue
        const before = h.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING
        if (!before && title) break
        title = clean(h.innerText, 40)
        if (!before) break
      }
      if (title) return title
      if (!fallback) {
        const blocks = 'label,caption,figcaption,td,th,dt,[role=cell],[role=rowheader],div,span'
        for (const block of p.querySelectorAll(blocks)) {
          if (block.contains(e) || e.contains(block) || block.closest(item) !== card ||
              block.closest('p,dd,pre,code,button,a[href],[role=button],[role=link]') ||
              block.querySelector('p,dd,pre,button,a[href],input,select,textarea,[role=button],[role=link]') ||
              (EXCL && block.closest(EXCL)) || !visible(block)) continue
          if (block.matches('span') && cs(block).display === 'inline') continue
          const t = clean(block.innerText)
          if (!t || t.length > 40) continue
          fallback = t
          break
        }
      }
      if (p === card || !card && (fallback || p.matches('section,p,pre,code'))) break
    }
    return fallback
  }

  const captions = new Map()
  function label(e) {
    if (!captions.has(e)) {
      const text = e.getAttribute('aria-label') || e.innerText || moktValue(e) || e.getAttribute('title') ||
        e.getAttribute('placeholder') || e.getAttribute('alt')
      captions.set(e, clean(text, 50))
    }
    return captions.get(e)
  }
  let next = 0
  for (const x of document.querySelectorAll('[data-mg]')) next = Math.max(next, +x.getAttribute('data-mg') || 0)
  const stamp = (e) => { if (!e.hasAttribute('data-mg')) e.setAttribute('data-mg', ++next); return ' @' + e.getAttribute('data-mg') }
  const out = [], lost = new Map(), rows = new Map(), shadows = [], T0 = performance.now()
  let total = 0, cap = Infinity, capped = 0, inside = 0, deeper = 0, folded = 0, small = 0, late = false
  const full = () => inside > 0 || total >= cap || out.length >= MAX
  const add = (m, k, n) => m.set(k, (m.get(k) || 0) + n)
  const KIND = /^(link|button|tab|menuitem|option|toggle|summary|field|text|img|svg|canvas|video|iframe|label|section|list|table)\b/
  const kindOf = (s) => (/^h[1-6] /.test(s) ? 'heading' : (KIND.exec(s) || ['', 'other'])[1])
  const push = (d, s) => {
    if (inside) deeper++
    else if (total >= cap) capped++
    else { total++; if (out.length < MAX) out.push('  '.repeat(d) + s); else { add(lost, kindOf(s), 1); if (performance.now() - T0 > 3000) late = true } }
  }
  const ref = (e) => (full() && !e.hasAttribute('data-mg') ? ' @0' : stamp(e))
  const textCount = new Map()
  const controls = 'a[href], button, [role=button], [role=tab], [role=menuitem], [role=option], [role=link], [role=checkbox], [role=switch], summary, input, select, textarea, [onclick], [tabindex="0"]'
  const interactive = (e) => e.matches(controls)

  function states(e) {
    const s = []
    if (e.disabled || e.getAttribute('aria-disabled') === 'true') s.push('disabled')
    if (e.checked || e.getAttribute('aria-checked') === 'true') s.push('checked')
    if (e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-current') || /(^|[\s_-])(active|selected|current)($|[\s_-])/i.test(e.className && e.className.baseVal === undefined ? e.className : '')) s.push('active')
    const ex = e.getAttribute('aria-expanded'); if (ex) s.push(ex === 'true' ? 'open' : 'closed')
    return s.length ? ' [' + s.join(', ') + ']' : ''
  }
  function relation(e) {
    const r = []
    const ctl = e.getAttribute('aria-controls') || e.getAttribute('aria-owns')
    if (ctl) r.push('→ #' + ctl.split(' ')[0])
    const hp = e.getAttribute('aria-haspopup'); if (hp && hp !== 'false') r.push('→ ' + (hp === 'true' ? 'popup' : hp))
    const t = e.getAttribute('data-bs-target') || e.getAttribute('data-target'); if (t) r.push('→ ' + t)
    return r.length ? ' ' + r.join(' ') : ''
  }
  function line(e) {
    const tag = e.tagName
    const role = e.getAttribute('role')
    if (/^H[1-6]$/.test(tag)) return tag.toLowerCase() + ' ' + q(clean(e.innerText, 80))
    if (tag === 'A' && e.hasAttribute('href') || role === 'link') {
      const t = label(e)
      let href = e.getAttribute('href') || ''; try { const u = new URL(href, location.href); href = u.origin === location.origin ? u.pathname + u.search + u.hash : u.host + u.pathname } catch (_e) {}
      return 'link ' + caption(e, 'link', t) + (href && href !== '#' ? ' ' + clean(href, 50) : '') + states(e) + relation(e) + ref(e)
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      const type = tag === 'INPUT' ? (e.type || 'text') : tag.toLowerCase()
      const lab = (e.labels && e.labels[0] && clean(e.labels[0].innerText, 40)) || e.getAttribute('aria-label') || e.placeholder || e.name || ''
      const val = clean(tag === 'SELECT' ? (e.selectedOptions[0] || {}).text || '' : moktValue(e), 30)
      return 'field:' + type + ' ' + q(lab) + (val ? ' = ' + q(val) : '') + states(e) + ref(e)
    }
    if (modalOnly && (e === modal || e.matches('[tabindex="0"],[onclick]') && e.querySelector(controls))) {
      const text = ownText(e)
      return text ? 'text ' + q(text) : null
    }
    if (interactive(e)) {
      const t = label(e)
      const kind = role === 'tab' ? 'tab' : role === 'menuitem' ? 'menuitem' : role === 'option' ? 'option' : role === 'checkbox' || role === 'switch' ? 'toggle' : tag === 'SUMMARY' ? 'summary' : 'button'
      const byText = t && textCount.get(t) === 1
      return kind + ' ' + caption(e, kind, t) + states(e) + relation(e) + ref(e) + (byText || !o.selectors ? '' : ' ' + sel(e))
    }
    if (tag === 'IMG' || tag === 'svg' || tag === 'VIDEO' || tag === 'CANVAS' || tag === 'PICTURE') {
      const r = rect(e)
      if (r.width < 48 && r.height < 48) return null
      const pic = tag === 'PICTURE' ? e.querySelector('img') || e : e, img = tag === 'IMG' || tag === 'PICTURE'
      const name = pic.alt || pic.getAttribute('aria-label') || pic.getAttribute('title') || ''
      return (img ? 'img' : tag.toLowerCase()) + (name ? ' ' + q(clean(name, 40)) : '') + ' ' + Math.round(r.width) + '×' + Math.round(r.height)
        + (tag === 'CANVAS' ? ' — not read' + ref(e) : img && !name ? ' — no alt' + ref(e) : '')
    }
    if (tag === 'IFRAME') {
      const r = rect(e); if (r.width < 48 || r.height < 48) return null
      let src = ''; try { const u = new URL(e.src, location.href); if (/^http/.test(u.protocol)) src = ' ' + clean(u.host + u.pathname, 60) } catch (_e) {}
      return 'iframe' + (e.title ? ' ' + q(clean(e.title, 40)) : '') + src + ' ' + Math.round(r.width) + '×' + Math.round(r.height) + ' — a page inside, not read' + ref(e)
    }
    const land = (role && ROLE[role]) || LAND[tag]
    const t = ownText(e)
    if (land) { const r = rect(e); return land + (goodClass(e) ? ' .' + goodClass(e) : '') + (e.getAttribute('aria-label') ? ' ' + q(clean(e.getAttribute('aria-label'), 40)) : '') + ' ' + Math.round(r.width) + '×' + Math.round(r.height) + states(e) + (e.id && !hashy(e.id) ? ' #' + e.id : '') }
    if (tag === 'LABEL' && e.control) return null
    if (t) return 'text ' + q(t)
    const al = e.getAttribute('aria-label')
    if (al && e.getAttribute('aria-hidden') !== 'true') { const r = rect(e); return 'label ' + q(clean(al, 60)) + ' ' + Math.round(r.width) + '×' + Math.round(r.height) + ref(e) }
    return null
  }
  const W = innerWidth, H = innerHeight, clips = new Map(), scrolls = new Map()
  function bounds(e) {
    if (!e || e === document.documentElement) return null
    if (clips.has(e)) return clips.get(e)
    const s = cs(e), parent = s.position === 'fixed' ? null : bounds(e.parentElement)
    const x = s.overflowX !== 'visible', y = s.overflowY !== 'visible'
    const mask = /^inset\(([^)]*)\)/.exec(s.clipPath)
    let box = parent
    if (x || y || mask) {
      const r = rect(e), sx = r.width / e.offsetWidth || 1, sy = r.height / e.offsetHeight || 1
      const left = r.left + e.clientLeft * sx, top = r.top + e.clientTop * sy
      box = { parent, e, l: x ? left : -Infinity, r: x ? left + e.clientWidth * sx : Infinity,
        t: y ? top : -Infinity, b: y ? top + e.clientHeight * sy : Infinity }
      if (mask) {
        const [a, b = a, c = a, d = b] = mask[1].split(' round ')[0].split(/\s+/)
        const px = (v, h) => parseFloat(v) * (v.endsWith('%') ? (h ? r.height : r.width) / 100 : h ? sy : sx)
        box.l = Math.max(box.l, r.left + px(d)); box.r = Math.min(box.r, r.right - px(b))
        box.t = Math.max(box.t, r.top + px(a, true)); box.b = Math.min(box.b, r.bottom - px(c, true))
      }
      if (/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) {
        scrolls.set(e, ' scrolls ' + (e.scrollTop > 1 ? '↑' : '') + (e.scrollTop + e.clientHeight < e.scrollHeight - 1 ? '↓' : ''))
      }
    }
    clips.set(e, box)
    return box
  }
  const area = new Map()
  function view(e) {
    if (area.has(e)) return area.get(e)
    const r = rect(e)
    let l = r.left, t = r.top, b = r.bottom, right = r.right, by
    const fixed = cs(e).position === 'fixed' || e.matches(':modal')
    for (let p = fixed ? null : bounds(e.parentElement); p; p = p.parent) {
      if (l < p.l || right > p.r || t < p.t || b > p.b) {
        by ||= p.e
        l = Math.max(l, p.l); right = Math.min(right, p.r); t = Math.max(t, p.t); b = Math.min(b, p.b)
      }
    }
    const a = { l: Math.max(0, l), t: Math.max(0, t), r: Math.min(W, right), b: Math.min(H, b), by }
    a.on = a.r > a.l && a.b > a.t
    a.cut = a.on ? (t < 0 ? '↑' : '') + (b > H ? '↓' : '') + (l < 0 ? '←' : '') + (right > W ? '→' : '') : ''
    area.set(e, a)
    return a
  }
  const modalSelector = 'dialog[open],[role="dialog"],[aria-modal="true"]'
  function topLayer() {
    const candidates = [...document.querySelectorAll(modalSelector)].reverse()
    for (const e of candidates) if (visible(e) && view(e).on && e.matches(':modal')) return e
    const big = (e) => { const a = view(e); return (a.r - a.l) * (a.b - a.t) >= W * H / 2 }
    for (const e of candidates) {
      if (!visible(e) || !view(e).on) continue
      if (e.matches('dialog[open],[aria-modal=true]') || big(e)) return e
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (cs(p).position === 'fixed' && big(p)) return e
    }
    for (const [x, y] of [[.5, .5], [.25, .25], [.75, .75], [.75, .25], [.25, .75]]) {
      for (let e = document.elementFromPoint(W * x, H * y); e && e !== document.body; e = e.parentElement) {
        if (cs(e).position !== 'fixed') continue
        const a = view(e)
        if ((a.r - a.l) * (a.b - a.t) >= W * H / 2) return e
      }
    }
  }
  const modal = topLayer(), under = new Set(), hits = new Map()
  const modalOnly = modal && !o.background && !o.appeared
  const root = modalOnly && !modal.contains(selected) ? modal : selected
  const unfold = modalOnly ? controls : o.appeared ? 'a[href],button,[role=menuitem],[role=link]' : null
  if (o.selectors) for (const e of root.querySelectorAll('a[href], button, [role=button], [role=tab], [role=menuitem], summary')) { const t = label(e); if (t) textCount.set(t, (textCount.get(t) || 0) + 1) }
  function cover(e) {
    if (hits.has(e)) return hits.get(e)
    const a = view(e)
    let other = null, blocked = 0
    if (a.on && cs(e).pointerEvents !== 'none') {
      for (const [x, y] of [[.5, .5], [.18, .18], [.82, .18], [.18, .82], [.82, .82]]) {
        const top = document.elementsFromPoint(a.l + x * (a.r - a.l), a.t + y * (a.b - a.t))[0]
        if (!top || e.contains(top) || top.contains(e)) continue
        blocked++
        if (modal && (modal.contains(top) || top.contains(modal) || (cs(top).position === 'fixed' && (view(top).r - view(top).l) * (view(top).b - view(top).t) >= W * H / 2))) { other = modal; under.add(e) }
        else other ||= top
      }
    }
    const hit = { other, full: blocked === 5 }
    hits.set(e, hit)
    return hit
  }
  const short = (e) => e.id ? '#' + CSS.escape(e.id) : e.tagName.toLowerCase() + (goodClass(e) ? '.' + CSS.escape(goodClass(e)) : '')
  const cuttable = (e) => { const a = view(e), r = rect(e); return a.cut && r.height <= H && r.width <= W }
  const cutHere = (e) => { const p = e.parentElement; return cuttable(e) && !(p && p !== document.documentElement && cuttable(p) && view(p).cut === view(e).cut) }
  const clipHere = (e) => { const a = view(e), p = e.parentElement; return a.by && !(p && p !== document.documentElement && view(p).by === a.by) }
  function annotate(e, text, control) {
    const a = view(e)
    if (cutHere(e)) {
      text += ' ⚠ cut ' + a.cut
      if (/^(text|h[1-6]) /.test(text) && e.childNodes.length === 1 && e.firstChild.nodeType === 3 && e.firstChild.length <= 512) {
        const range = document.createRange()
        range.selectNodeContents(e)
        let total = 0, shown = 0
        for (const r of range.getClientRects()) {
          total += r.width
          if (r.bottom > a.t && r.top < a.b) shown += Math.max(0, Math.min(r.right, a.r) - Math.max(r.left, a.l))
        }
        if (total && shown < total) text += ' (~' + Math.round(shown / total * e.firstChild.length) + ' chars visible)'
      }
    }
    if (clipHere(e)) text += ' ⚠ clipped by ' + short(a.by)
    if (control && a.on) {
      const { other } = cover(e)
      if (other) text += ' ⚠ covered by ' + short(other) + ref(other)
    }
    return text + (scrolls.get(e) || '')
  }

  const closed = window.__mgClosed
  const target = (text) => / @\d+/.test(text) && !/^(img|canvas) /.test(text)
  const labels = new Map()
  function describe(e) {
    if (labels.has(e)) return labels.get(e) || (scrolls.has(e) ? short(e) : null)
    let base = line(e)
    if (closed && closed.has(e)) {
      const r = rect(e)
      base = (base || short(e) + ' ' + Math.round(r.width) + '×' + Math.round(r.height)).replace(/( @\d+)?$/, (at) => ' — closed shadow DOM, not read' + (at || ref(e)))
    }
    const text = base || (scrolls.has(e) ? short(e) : null)
    labels.set(e, text)
    return text
  }
  function keep(e) {
    if (SKIP.has(e.tagName) || !visible(e) || (EXCL && e !== root && e.matches(EXCL))) return false
    if (e === modal && e !== root) return false
    if (!o.visible && !modal) return true
    const a = view(e)
    if (o.visible && !a.on && (!e.children.length || interactive(e))) return false
    if (o.visible && modal && !modal.contains(e) && !e.contains(modal) && !interactive(e)) {
      const m = view(modal)
      if (modal.matches(':modal') || a.l >= m.l && a.r <= m.r && a.t >= m.t && a.b <= m.b && !e.children.length) return false
    }
    if (a.on && (interactive(e) || e.hasAttribute('aria-label') && target(describe(e) || ''))) {
      const hit = cover(e)
      if ((o.visible && hit.full) || (!o.covered && under.has(e))) return false
    }
    return true
  }
  const repeated = new Set()
  if (!o.appeared) {
    const first = new Map()
    for (const e of root.querySelectorAll('a[href],button,[role=button],[role=link],[onclick],[tabindex="0"]')) {
      if (e.matches('input,textarea,select,summary,[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=switch]') ||
          (EXCL && e.closest(EXCL)) || !keep(e)) continue
      const kind = e.matches('a[href],[role=link]') ? 'link' : 'button'
      const t = label(e) || iconHint(e)
      if (!t) continue
      const key = kind + ' ' + t
      if (first.has(key)) {
        repeated.add(first.get(key))
        repeated.add(e)
      } else first.set(key, e)
    }
  }
  function caption(e, kind, t) {
    if (t) return q(t)
    if (!o.appeared && (kind === 'button' || kind === 'link')) {
      const hint = iconHint(e)
      if (hint) return q(hint + ' (icon)')
      const near = neighbor(e)
      if (near) return near
    }
    const name = iconName(e)
    return kind === 'link' && (name || o.appeared) ? q(name) : '(icon ' + (name || '?') + ')'
  }
  function format(e, s) {
    if (full()) return s
    if (repeated.has(e)) {
      const title = context(e)
      if (title) s = s.replace(/^(button|link) "[^"]*"/, part => part + ' (in: ' + title + ')')
    }
    return annotate(e, s, target(s))
  }
  const shape = (e) => e.tagName + '.' + goodClass(e) + '(' + [...e.children].slice(0, 6).map((c) => c.tagName + '.' + goodClass(c)).join(',') + ')'
  const layers = []
  function walk(e, d, inLayer) {
    if (late || SKIP.has(e.tagName) || !visible(e) || (EXCL && e !== root && e.matches(EXCL))) return
    const s = cs(e)
    if (e !== root && !inLayer && (s.position === 'fixed' || (s.position === 'absolute' && +s.zIndex >= 100)) && rect(e).width > 40) {
      layers.push(e); return
    }
    bounds(e)
    let base = describe(e)
    if (!base && e !== root && e.tagName === 'DIV' && (e.id || goodClass(e)) && (cutHere(e) || clipHere(e))) base = short(e)
    const l = base && (!o.visible || view(e).on) ? format(e, base) : null
    const nd = l ? d + 1 : d
    if (l) push(d, l)
    if (!base && !full() && /^(IMG|svg|CANVAS|VIDEO|PICTURE)$/.test(e.tagName)) small++
    if (e.shadowRoot && !full() && [...e.shadowRoot.querySelectorAll('*')].some((x) => !SKIP.has(x.tagName) && x.tagName !== 'SLOT' && (ownText(x) || x.matches(controls + ',img,svg,canvas,video,iframe')) && visible(x))) shadows.push(e)
    if (l && !(modalOnly && e.querySelector(controls)) && /^((link|button|tab|menuitem|option|toggle|summary|h[1-6]|img|text) |field:)/.test(l)) return
    if (d > DEPTH && !inside) {
      deeper = 0; inside++; kidsOf(e, nd, inLayer); inside--
      if (deeper) push(nd, '… ' + deeper + ' more lines inside — select:"' + ref(e).trim() + '"')
      return
    }
    kidsOf(e, nd, inLayer)
  }
  function kidsOf(e, nd, inLayer) {
    const kids = [...e.children].filter(keep)
    for (let i = 0; i < kids.length; i++) {
      let j = i + 1; const sh = shape(kids[i])
      while (j < kids.length && shape(kids[j]) === sh) j++
      const run = kids.slice(i, j)
      if (!o.covered && !o.visible && !modal && run.length > 60 && /^(BUTTON|A|INPUT)$/.test(run[0].tagName) &&
        (run[0].tagName !== 'A' || run.every((k) => k.hasAttribute('href')))) {
        if (!full()) add(rows, { BUTTON: 'button', A: 'link', INPUT: 'field' }[run[0].tagName], run.length - 8)
        push(nd, run.slice(0, 8).map((k) => format(k, describe(k))).join(' · ') + ' · … ' + (run.length - 8) + ' more')
        i = j - 1
        continue
      }
      const simple = run.map((k) => { const x = describe(k); return x && !k.children.length || (x && /^(link|button|tab|menuitem|option|toggle) /.test(x)) ? x : null })
      if (run.length >= 2 && simple.every(Boolean) && (!o.visible || run.every((k) => view(k).on))) {
        const count = simple.join(' · ').length > 600 && !o.covered && !modalOnly ? 8 : simple.length
        const joined = simple.slice(0, count).map((x, n) => format(run[n], x)).join(' · ')
        if (!full()) for (const x of simple.slice(count)) add(rows, kindOf(x), 1)
        push(nd, joined + (count < simple.length ? ' · … ' + (simple.length - count) + ' more' : ''))
      } else if (run.length >= 3 && !o.visible && !(unfold && run.some(k => k.querySelector(unfold)))) {
        walk(kids[i], nd, inLayer)
        const texts = run.slice(1).map((k) => [clean(k.innerText, 24), k]).filter((x) => x[0]).slice(0, 7).map(([t, k], n) => (n < 6 ? q(t) + ref(k) : ''))
        if (!full()) folded += run.length - 1
        push(nd, '… ×' + (run.length - 1) + ' more like this' + (kids[i].hasAttribute('data-mg') ? '' : ' (first' + ref(kids[i]) + ')') + (goodClass(kids[i]) ? ' .' + goodClass(kids[i]) : '') + (texts.length ? ': ' + texts.slice(0, 6).join(', ') + (texts.length > 6 ? ', …' : '') : ''))
      } else for (const k of run) walk(k, nd, inLayer)
      i = j - 1
    }
  }
  const de = document.documentElement
  push(0, 'page ' + q(clean(document.title, 70)) + ' ' + location.href.slice(0, 100) + ' · window ' + innerWidth + '×' + innerHeight + ' · height ' + de.scrollHeight + (scrollY ? ' · scrolled ' + Math.round(scrollY) : ''))
  const height = de.scrollHeight, space = height - H, screens = Math.max(1, Math.ceil(height / H))
  out[0] += ' · ' + (scrollY <= 1 ? 'top' : scrollY >= space - 1 ? 'bottom' : '~' + Math.round(scrollY * 100 / space) + '%') + ' · ~' + screens + (screens === 1 ? ' screen' : ' screens')
  if (modal && root.contains(modal)) walk(modal, 0, true)
  if (root !== modal && keep(root)) walk(root, 0, modal?.contains(root))

  if (layers.length) {
    push(0, 'layers over the page:')
    let n = 0; const rest = []
    for (let i = 0; i < layers.length; i++) {
      const e = layers[i], r = rect(e)
      if (n >= 15) { if (!o.visible || view(e).on) rest.push(e); continue }
      n++
      const l = (line(e) || 'layer ' + Math.round(r.width) + '×' + Math.round(r.height))
      if (o.visible && !view(e).on) continue
      if (modal && !e.contains(modal) && (() => { const a = view(e); return (a.r - a.l) * (a.b - a.t) >= W * H / 2 })()) continue
      push(1, annotate(e, l, true) + ' · ' + cs(e).position + ' z=' + cs(e).zIndex + ' at ' + Math.round(r.left) + ',' + Math.round(r.top) + (/ @\d+$/.test(l) ? '' : ref(e)))
      cap = total + 60; capped = 0
      for (const k of [...e.children].filter(keep)) walk(k, 2, true)
      cap = Infinity
      if (capped) push(2, '… ' + capped + ' more lines in this layer — select:"' + ref(e).trim() + '"')
    }
    if (rest.length) push(1, '… ' + rest.length + ' more layers' + (full() ? '' : ' — select:' + rest.slice(0, 5).map((e) => '"' + stamp(e).trim() + '"').join(', ') + (rest.length > 5 ? ', …' : '')))
  }
  if (modal && (!o.appeared || root.contains(modal))) {
    const title = modal.getAttribute('aria-label') || document.getElementById(modal.getAttribute('aria-labelledby') || '')?.innerText
      || modal.querySelector('h1,h2,h3,[role="heading"]')?.innerText
      || (modalOnly && modal.querySelector('input[type=search]')?.getAttribute('aria-label')) || short(modal)
    if (modalOnly) {
      let behind = 0
      for (const e of document.body.querySelectorAll(controls)) {
        if (!modal.contains(e) && !e.contains(modal) && visible(e)) behind++
      }
      out.splice(1, 0, 'modal ' + q(clean(title, 50)) + ' is open — showing only it · ' + behind + ' controls behind · background:true for all')
    } else out.splice(1, 0, 'modal open: ' + clean(title, 50) + ' · ' + under.size + ' controls under it are covered' + (under.size && !o.covered ? ' (covered:true lists them)' : ''))
  }
  const list = (m) => [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => k + ' ' + n).join(', ')
  if (lost.size) {
    const n = [...lost.values()].reduce((x, y) => x + y, 0)
    out.push('… ' + (late ? 'over ' : '') + n + ' more lines not shown (' + list(lost) + ') — ' + (o.appeared ? 'outline select:"' + stamp(root).trim() + '"' : (late ? '' : 'max:' + total + ' shows all, or ') + 'narrow select'))
  }
  const hid = [folded && folded + ' folded into "×N more like this" (select one by @N)', rows.size && list(rows) + ' in rows ending "… N more" (covered:true lists them)',
    small && small + ' pictures under 48 px (extract the block)',
    shadows.length && shadows.length + ' open shadow DOM (extract view:"text" reads it): ' + shadows.slice(0, 3).map((e) => short(e) + stamp(e)).join(', ') + (shadows.length > 3 ? ', …' : '')].filter(Boolean)
  if (hid.length && !o.appeared) out.push('not shown: ' + hid.join(' · '))
  return out.join('\n')
}
