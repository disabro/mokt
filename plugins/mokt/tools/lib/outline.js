// Конспект страницы для агента: строение и связи вместо HTML (стенд главной — 324 КБ, ~100 тыс. токенов;
// конспект — 1–3 тыс.). Что чему принадлежит — отступом (2 пробела на уровень), обёртки без смысла
// схлопываются, одинаковые соседи сворачиваются в «×N», простые соседи (ссылки меню, вкладки) — в одну
// строку через « · ». Связи: кнопка → что открывает (aria-controls, aria-haspopup, aria-expanded),
// подпись поля, состояние (active, disabled, checked, current). Открытые слои — отдельным разделом.
// У кнопок, ссылок, полей и слоёв — номер @N (метка data-mg в DOM): шаг {"click":"@N"} в mokt-mcp
// превращается в селектор [data-mg="N"]. Селекторы — только с o.selectors (для шагов после перезагрузки).
// Самодостаточна: исходник вставляется в страницу как есть (tools/mokt-mcp.js, инструмент outline).
function irOutline(o) {
  o = o || {}
  const MAX = o.max || 400, DEPTH = o.depth || 12
  const root = o.select ? document.querySelector(o.select) : document.body
  if (!root) return 'no element ' + o.select
  // exclude: "chrome" — без шапки, меню, боковой панели и подвала (повторяются на каждой странице); или свои селекторы
  const EXCL = o.exclude ? [].concat(o.exclude).map((x) => (x === 'chrome' ? 'header,nav,aside,footer,[role=banner],[role=navigation],[role=contentinfo],[role=complementary]' : x)).join(',') : null
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META', 'BR', 'WBR'])
  const LAND = { HEADER: 'header', NAV: 'nav', MAIN: 'main', ASIDE: 'aside', FOOTER: 'footer', SECTION: 'section', ARTICLE: 'article', FORM: 'form', DIALOG: 'dialog', UL: 'list', OL: 'list', TABLE: 'table', FIELDSET: 'fieldset' }
  const ROLE = { dialog: 'dialog', alertdialog: 'dialog', menu: 'menu', menubar: 'menu', listbox: 'listbox', tablist: 'tabs', tabpanel: 'tabpanel', navigation: 'nav', banner: 'header', contentinfo: 'footer', main: 'main', tooltip: 'tooltip', list: 'list', grid: 'table', radiogroup: 'radiogroup', toolbar: 'toolbar' }
  const clean = (s, n) => { s = (s || '').replace(/\s+/g, ' ').trim(); return s.length > (n || 60) ? s.slice(0, (n || 60) - 1) + '…' : s }
  const q = (s) => '"' + s.replace(/"/g, "'") + '"'
  const cs = (e) => getComputedStyle(e)
  const visible = (e) => {
    const r = e.getBoundingClientRect(), s = cs(e)
    return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.01 && (r.width > 1 && r.height > 1 || s.display === 'contents')
  }
  // класс без хэшей (styled-components, CSS-модули) — по нему видно, что это за блок
  // хэш styled-components — 5–7 букв вперемешку регистров (fsUWtn, iuKvRn)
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
  const iconName = (e) => {
    const u = e.querySelector && e.querySelector('use'); const h = u && (u.getAttribute('href') || u.getAttribute('xlink:href'))
    if (h) return h.split('#').pop()
    const i = e.querySelector && e.querySelector('img[alt], img[src]'); if (i) return i.alt || (i.getAttribute('src') || '').split('/').pop().split('?')[0].replace(/\.\w+$/, '')
    return goodClass(e) || ''
  }
  const label = (e) => clean(e.getAttribute('aria-label') || e.innerText || e.value || e.getAttribute('title') || e.getAttribute('placeholder') || e.getAttribute('alt') || '', 50)
  // номера @N: кнопкам, ссылкам, полям и слоям — метка data-mg="N" в DOM, шаг {"click":"@N"} попадает
  // точно в этот элемент (живёт до перезагрузки). Номер не меняется, пока элемент в DOM: уже выданный
  // остаётся (повторный outline, hotspots, probe — те же @N), новым элементам — следующие после наибольшего
  let next = 0
  for (const x of document.querySelectorAll('[data-mg]')) next = Math.max(next, +x.getAttribute('data-mg') || 0)
  const ref = (e) => { if (!e.hasAttribute('data-mg')) e.setAttribute('data-mg', ++next); return ' @' + e.getAttribute('data-mg') }
  const textCount = new Map()
  const interactive = (e) => e.matches('a[href], button, [role=button], [role=tab], [role=menuitem], [role=option], [role=link], [role=checkbox], [role=switch], summary, input, select, textarea, [onclick], [tabindex="0"]')
  for (const e of root.querySelectorAll('a[href], button, [role=button], [role=tab], [role=menuitem], summary')) { const t = label(e); if (t) textCount.set(t, (textCount.get(t) || 0) + 1) }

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
  // строка про один элемент; null — элемент без собственного смысла (обёртка)
  function line(e) {
    const tag = e.tagName
    const role = e.getAttribute('role')
    if (/^H[1-6]$/.test(tag)) return tag.toLowerCase() + ' ' + q(clean(e.innerText, 80))
    if (tag === 'A' && e.hasAttribute('href') || role === 'link') {
      const t = label(e) || iconName(e)
      let href = e.getAttribute('href') || ''; try { const u = new URL(href, location.href); href = u.origin === location.origin ? u.pathname + u.search + u.hash : u.host + u.pathname } catch (_e) {}
      return 'link ' + q(t) + (href && href !== '#' ? ' ' + clean(href, 50) : '') + states(e) + relation(e) + ref(e)
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      const type = tag === 'INPUT' ? (e.type || 'text') : tag.toLowerCase()
      const lab = (e.labels && e.labels[0] && clean(e.labels[0].innerText, 40)) || e.getAttribute('aria-label') || e.placeholder || e.name || ''
      const val = type === 'password' ? '' : clean(tag === 'SELECT' ? (e.selectedOptions[0] || {}).text || '' : e.value, 30)
      return 'field:' + type + ' ' + q(lab) + (val ? ' = ' + q(val) : '') + states(e) + ref(e)
    }
    if (interactive(e)) {
      const t = label(e)
      const kind = role === 'tab' ? 'tab' : role === 'menuitem' ? 'menuitem' : role === 'option' ? 'option' : role === 'checkbox' || role === 'switch' ? 'toggle' : tag === 'SUMMARY' ? 'summary' : 'button'
      const byText = t && textCount.get(t) === 1
      return kind + ' ' + (t ? q(t) : '(icon ' + (iconName(e) || '?') + ')') + states(e) + relation(e) + ref(e) + (byText || !o.selectors ? '' : ' ' + sel(e))
    }
    if (tag === 'IMG' || tag === 'svg' || tag === 'VIDEO' || tag === 'CANVAS' || tag === 'PICTURE') {
      const r = e.getBoundingClientRect()
      if (r.width < 48 && r.height < 48) return null   // иконки — подписью у кнопки, не строкой
      return (tag === 'IMG' || tag === 'PICTURE' ? 'img' : tag.toLowerCase()) + (e.alt ? ' ' + q(clean(e.alt, 40)) : '') + ' ' + Math.round(r.width) + '×' + Math.round(r.height)
    }
    const land = (role && ROLE[role]) || LAND[tag]
    const t = ownText(e)
    if (land) { const r = e.getBoundingClientRect(); return land + (goodClass(e) ? ' .' + goodClass(e) : '') + (e.getAttribute('aria-label') ? ' ' + q(clean(e.getAttribute('aria-label'), 40)) : '') + ' ' + Math.round(r.width) + '×' + Math.round(r.height) + states(e) + (e.id && !hashy(e.id) ? ' #' + e.id : '') }
    if (tag === 'LABEL' && e.control) return null
    if (t) return 'text ' + q(t)
    // подпись без текста и без роли — отметка на шкале, область, индикатор («Freeze time at round start» у плеера):
    // автор назвал её словами — показываем, иначе её не видно ни в outline, ни в act (бенчмарк t1). С номером @n:
    // без него агент читал строку как подпись, а не как элемент, и не наводил на неё (t1: «Pause after the round»)
    const al = e.getAttribute('aria-label')
    if (al && e.getAttribute('aria-hidden') !== 'true') { const r = e.getBoundingClientRect(); return 'label ' + q(clean(al, 60)) + ' ' + Math.round(r.width) + '×' + Math.round(r.height) + ref(e) }
    return null
  }
  // «форма» узла для свёртки одинаковых соседей: теги и классы до двух уровней
  const shape = (e) => e.tagName + '.' + goodClass(e) + '(' + [...e.children].slice(0, 6).map((c) => c.tagName + '.' + goodClass(c)).join(',') + ')'
  const out = []; let cut = false
  const push = (d, s) => { if (out.length >= MAX) { cut = true; return false } out.push('  '.repeat(d) + s); return true }
  const layers = []
  // inLayer — обход уже внутри слоя: вложенный fixed (оболочка модалки, плеер поверх страницы) показываем на месте.
  // Раньше он уходил в список слоёв, который к тому времени уже пройден, — и содержимое слоя пропадало целиком.
  function walk(e, d, inLayer) {
    if (cut || SKIP.has(e.tagName) || !visible(e) || (EXCL && e !== root && e.matches(EXCL))) return
    const s = cs(e)
    // слой поверх страницы (модалка, меню, тултип через портал) — в раздел «слои», а не в поток
    if (e !== root && !inLayer && (s.position === 'fixed' || (s.position === 'absolute' && +s.zIndex >= 100)) && e.getBoundingClientRect().width > 40) {
      layers.push(e); return
    }
    const l = line(e)
    const nd = l ? d + 1 : d
    if (l && !push(d, l)) return
    if (d > DEPTH) return
    // у кнопки, ссылки, поля и заголовка содержимое уже в подписи
    if (l && /^((link|button|tab|menuitem|option|toggle|summary|h[1-6]|img|text) |field:)/.test(l)) return
    const kids = [...e.children].filter((c) => !SKIP.has(c.tagName) && visible(c))
    for (let i = 0; i < kids.length; i++) {
      // одинаковые соседи — первый целиком, остальные числом и текстами
      let j = i + 1; const sh = shape(kids[i])
      while (j < kids.length && shape(kids[j]) === sh) j++
      const run = kids.slice(i, j)
      const simple = run.map((k) => { const x = line(k); return x && !k.children.length || (x && /^(link|button|tab|menuitem|option|toggle) /.test(x)) ? x : null })
      if (run.length >= 2 && simple.every(Boolean)) {
        // простые соседи — одной строкой: меню, вкладки, ряд кнопок
        const joined = simple.join(' · ')
        if (!push(nd, joined.length > 600 ? simple.slice(0, 8).join(' · ') + ' · … ' + (simple.length - 8) + ' more' : joined)) return
      } else if (run.length >= 3) {
        walk(kids[i], nd, inLayer)
        const texts = run.slice(1).map((k) => clean(k.innerText, 24)).filter(Boolean)
        if (!push(nd, '… ×' + (run.length - 1) + ' more like this' + (goodClass(kids[i]) ? ' .' + goodClass(kids[i]) : '') + (texts.length ? ': ' + texts.slice(0, 6).map(q).join(', ') + (texts.length > 6 ? ', …' : '') : ''))) return
      } else for (const k of run) walk(k, nd, inLayer)
      i = j - 1
    }
  }
  const de = document.documentElement
  out.push('page ' + q(clean(document.title, 70)) + ' ' + location.href.slice(0, 100) + ' · window ' + innerWidth + '×' + innerHeight + ' · height ' + de.scrollHeight + (scrollY ? ' · scrolled ' + Math.round(scrollY) : ''))
  walk(root, 0)
  if (layers.length && !cut) {
    out.push('layers over the page:')
    for (const e of layers.slice(0, 15)) {
      const r = e.getBoundingClientRect()
      const l = (line(e) || 'layer ' + Math.round(r.width) + '×' + Math.round(r.height))
      push(1, l + ' · ' + cs(e).position + ' z=' + cs(e).zIndex + ' at ' + Math.round(r.left) + ',' + Math.round(r.top) + (/ @\d+$/.test(l) ? '' : ref(e)))
      const before = out.length
      for (const k of [...e.children]) walk(k, 2, true)
      if (out.length - before > 60) out.splice(before + 60, out.length - before - 60, '    …')
    }
  }
  if (cut) out.push('… cut at ' + MAX + ' lines — narrow select or raise max')
  return out.join('\n')
}
