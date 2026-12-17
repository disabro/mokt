'use strict'
const fs = require('fs'), path = require('path')

function pageSimilarTree(arg) {
  const root = document.querySelector(arg.sel)
  if (!root) return { error: 'element not found: ' + arg.sel }
  const hashy = (c) => /^(sc-|css-|jsx-)|[0-9a-f]{5,}|^_/i.test(c) || /^(?=.*[a-z])(?=.*[A-Z])[a-zA-Z]{5,7}$/.test(c)
  const hex = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number), a = p.length > 3 ? p[3] : 1
    if (!a) return null
    const h = '#' + p.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
    return a < 1 ? h + '@' + Math.round(a * 100) : h
  }
  const ACTIVE = /(^|[-_])(active|selected|current|checked|is-?active|on)($|[-_])/i
  let budget = 300
  const walk = (e, depth) => {
    const cs = getComputedStyle(e), r = e.getBoundingClientRect()
    if (cs.display === 'none' || cs.visibility === 'hidden' || r.width < 1 || r.height < 1) return null
    budget--
    const own = [...e.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join(' ').replace(/\s+/g, ' ').trim()
    const tag = e.localName, role = e.getAttribute('role') || undefined
    const n = { tag, role, inputType: e.getAttribute('type') || undefined, slot: e.getAttribute('data-slot') || undefined, popup: e.getAttribute('aria-haspopup') || undefined, checked: e.hasAttribute('aria-checked') || undefined, cls: [...e.classList].filter((c) => !hashy(c)), w: Math.round(r.width), h: Math.round(r.height) }
    if (own) {
      n.text = own.slice(0, 80)
      n.family = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim()
      n.weight = +cs.fontWeight || undefined
      n.size = Math.round(parseFloat(cs.fontSize))
      n.lh = cs.lineHeight === 'normal' ? undefined : Math.round(parseFloat(cs.lineHeight))
      n.color = hex(cs.color)
    }
    n.bg = hex(cs.backgroundColor) || undefined
    n.radius = Math.round(parseFloat(cs.borderTopLeftRadius)) || undefined
    if (/flex|grid/.test(cs.display)) {
      n.dir = /grid/.test(cs.display) ? 'grid' : /column/.test(cs.flexDirection) ? 'col' : 'row'
      n.gap = Math.round(parseFloat(n.dir === 'col' ? cs.rowGap : cs.columnGap)) || undefined
    }
    const pad = ['Top', 'Right', 'Bottom', 'Left'].map((s) => Math.round(parseFloat(cs['padding' + s])) || 0)
    if (pad.some(Boolean)) n.pad = pad
    const at = (k) => e.getAttribute(k)
    n.active = at('aria-selected') === 'true' || at('aria-pressed') === 'true' || at('aria-checked') === 'true'
      || (at('aria-current') && at('aria-current') !== 'false') || /^(active|checked|on)$/.test(at('data-state') || '') || at('data-active') === 'true'
      || [...e.classList].some((c) => ACTIVE.test(c)) || undefined
    n.clickable = /^(button|a|summary|label)$/.test(tag) || /^(tab|button|option|radio|menuitem|switch)$/.test(role || '') || cs.cursor === 'pointer' || undefined
    n.img = /^(img|svg|picture|video|canvas)$/.test(tag) || /url\(/.test(cs.backgroundImage) || undefined
    n.input = /^(input|textarea|select)$/.test(tag) || e.isContentEditable || undefined
    if (depth < 8 && budget > 0 && !/^(svg|select)$/.test(tag)) n.kids = [...e.children].map((c) => walk(c, depth + 1)).filter(Boolean)
    return n
  }
  const devSource = () => {
    for (let e = root, i = 0; e && i < 25; e = e.parentElement, i++) {
      try {
        const fk = Object.keys(e).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'))
        if (fk) {
          let file, line, name
          for (let f = e[fk], j = 0; f && j < 60 && !(file && name); f = f.return, j++) {
            if (!file && f._debugSource && f._debugSource.fileName) { file = f._debugSource.fileName; line = f._debugSource.lineNumber }
            const t = f.type, fn = typeof t === 'function' ? t : t && typeof t === 'object' ? t.render || t.type : null
            if (!name && fn) {
              const candidate = (t && t.displayName) || fn.displayName || fn.name || undefined
              if (candidate && !/^(?:Box|View|Slot|Fragment|Anonymous|div|span|Primitive(?:\..*)?|[A-Za-z]{1,2}|.*Provider)$/i.test(candidate.split('/').pop())) name = candidate
            }
          }
          if (file || name) return { fw: 'React', name, file, line }
        }
        if (e.__vueParentComponent) { const t = e.__vueParentComponent.type || {}; if (t.__file || t.__name || t.name) return { fw: 'Vue', name: t.__name || t.name, file: t.__file } }
        if (e.__vue__) { const o = e.__vue__.$options || {}; if (o.__file || o.name) return { fw: 'Vue', name: o.name, file: o.__file } }
        if (e.__svelte_meta && e.__svelte_meta.loc) { const l = e.__svelte_meta.loc; return { fw: 'Svelte', file: l.file, line: typeof l.line === 'number' ? l.line + 1 : undefined } }
        if (window.ng && typeof window.ng.getComponent === 'function') { const c = window.ng.getComponent(e); if (c) return { fw: 'Angular', name: c.constructor.name } }
      } catch (_e) {  }
    }
    return undefined
  }
  const tree = walk(root, 0)
  if (tree) tree.source = devSource()
  return tree
}

const WEIGHT = { thin: 100, hairline: 100, extralight: 200, ultralight: 200, light: 300, regular: 400, normal: 400, book: 400, medium: 500, semibold: 600, demibold: 600, bold: 700, extrabold: 800, ultrabold: 800, heavy: 900, black: 900 }
const normHex = (h) => {
  h = h.toLowerCase().replace(/^#/, '')
  if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('')
  if (h.length === 8) { const a = Math.round(parseInt(h.slice(6), 16) / 2.55); return '#' + h.slice(0, 6) + (a < 100 ? '@' + a : '') }
  return '#' + h.slice(0, 6)
}
function parseDumpTree(text) {
  const lines = String(text).replace(/\r/g, '').split('\n')
  const ids = {}
  const idsAt = lines.findIndex((l) => /^=== IDS ===/.test(l.trim()))
  if (idsAt >= 0) {
    for (const l of lines.slice(idsAt + 1)) {
      if (/^===/.test(l.trim())) break
      for (const m of l.matchAll(/#(\d+)\s+html:([a-z][\w-]*)(#[\w-]+)?((?:\.[\w-]+)*)/gi)) ids[m[1]] = { tag: m[2].toLowerCase(), cls: m[4] ? m[4].split('.').filter(Boolean) : [] }
    }
  }
  let start = lines.findIndex((l) => l.trim() === '---')
  const header = {}
  for (const l of lines.slice(0, start < 0 ? 0 : start)) {
    const m = /^(page|element|component):\s*(.+)$/.exec(l.trim()); if (!m) continue
    if (m[1] === 'page') { const u = /^(\S+)(?:\s*·\s*"(.*)")?/.exec(m[2]); header.page = u[1]; if (u[2]) header.title = u[2] }
    else if (m[1] === 'element') header.element = m[2].trim()
    else {
      const [name, where] = m[2].split(/\s*·\s*/), fl = /^(.+?)(?::(\d+))?(?::\d+)?$/.exec((where || '').trim())
      header.component = { name: name && !/[/\\.]/.test(name) ? name.trim() : undefined, file: fl && fl[1] ? fl[1] : /[/\\]/.test(name || '') ? name.trim() : undefined, line: fl && fl[2] ? +fl[2] : undefined }
    }
  }
  start = start < 0 ? 0 : start + 1
  const HEAD = /^(\s*)(?:⟡\s*)?([A-Z][A-Z_]{2,})\b\s*(.*)$/
  const stack = [], roots = []
  let skip = -1
  for (let i = start; i < lines.length; i++) {
    const l = lines[i]
    if (/^===/.test(l.trim())) break
    if (!l.trim()) continue
    const ind = l.length - l.trimStart().length
    if (skip >= 0) { if (ind > skip) continue; skip = -1 }
    if (/^Δ/.test(l.trim())) { skip = ind; continue }
    const h = HEAD.exec(l)
    if (h && !/^[a-z]/.test(h[2]) && (/^"/.test(h[3]) || /\[#\d+\]/.test(h[3]) || /\d+×\d+/.test(h[3]))) {
      const rest = h[3], name = (/"((?:[^"\\]|\\.)*)"/.exec(rest) || [])[1], id = (/\[#(\d+)\]/.exec(rest) || [])[1]
      const sz = /(\d+(?:\.\d+)?)×(\d+(?:\.\d+)?)/.exec(rest.replace(/"(?:[^"\\]|\\.)*"/g, ''))
      const n = { type: h[2], name, id, w: sz ? Math.round(+sz[1]) : undefined, h: sz ? Math.round(+sz[2]) : undefined, cls: [], kids: [], tokens: [] }
      const x = id && ids[id]
      if (x) { n.tag = x.tag; n.cls = x.cls }
      if (n.type === 'TEXT') n.tag = n.tag === 'text' ? undefined : n.tag
      if (/^(VECTOR|ICON|BOOLEAN_OPERATION|STAR|POLYGON)$/.test(n.type)) n.img = true
      while (stack.length && stack[stack.length - 1].ind >= ind) stack.pop()
      if (stack.length) stack[stack.length - 1].n.kids.push(n); else roots.push(n)
      stack.push({ ind, n })
      continue
    }
    const p = /^\s*([a-zA-Z]+):\s*(.*)$/.exec(l)
    if (!p || !stack.length) continue
    let k = stack.length - 1
    while (k > 0 && stack[k].ind >= ind) k--
    const n = stack[k].n, key = p[1], v = p[2]
    const tok = /→\s*([^\s·]+)/.exec(v); if (tok && /^(fill|color|stroke)$/.test(key)) n.tokens.push({ hex: (/#[0-9a-f]{3,8}\b/i.exec(v) || [])[0], name: tok[1] })
    if (key === 'text') { const m = /^"((?:[^"\\]|\\.)*)"/.exec(v); if (m) n.text = m[1].replace(/\\(.)/g, '$1').replace(/\\n/g, ' ') }
    else if (key === 'font') {
      const m = /^(.+?)\s+(\S+)\s+(\d+(?:\.\d+)?)px(?:\/(\d+(?:\.\d+)?)px)?/.exec(v)
      if (m) { n.family = m[1]; n.weight = WEIGHT[m[2].toLowerCase().replace(/[^a-z]/g, '')] || (/^\d+$/.test(m[2]) ? +m[2] : undefined); n.size = Math.round(+m[3]); n.lh = m[4] ? Math.round(+m[4]) : undefined }
    } else if (key === 'color') { const m = /#[0-9a-f]{3,8}\b/i.exec(v); if (m) { const a = /@\s*(\d+)%/.exec(v); n.color = normHex(m[0]) + (a && +a[1] < 100 && !/@/.test(normHex(m[0])) ? '@' + a[1] : '') } }
    else if (key === 'fill') {
      if (/IMAGE/.test(v)) n.img = true
      else { const m = /^#[0-9a-f]{3,8}\b/i.exec(v); if (m && !n.bg) { const a = /@\s*(\d+)%/.exec(v); n.bg = normHex(m[0]) + (a && +a[1] < 100 ? '@' + a[1] : '') } }
    } else if (key === 'layout') {
      n.dir = /HORIZONTAL/.test(v) ? 'row' : /VERTICAL/.test(v) ? 'col' : /GRID/.test(v) ? 'grid' : undefined
      const g = /gap (\d+)/.exec(v); if (g) n.gap = +g[1]
      const pd = /pad \[([\d.,\s]+)\]/.exec(v); if (pd) n.pad = pd[1].split(',').map((x) => Math.round(+x))
    } else if (key === 'radius') { const m = /\d+/.exec(v); if (m) n.radius = +m[0] }
    else if (key === 'component' || key === 'variant') {
      n.names = (n.names || []).concat(v.replace(/\[#\d+\].*$/, '').split(/[/=,·]+/).map((s) => s.trim()).filter(Boolean))
      if (/\b(active|selected|current|checked|on)\b/i.test(v)) n.active = true
    }
  }
  if (!roots.length) return null
  const root = roots.length === 1 ? roots[0] : { type: 'FRAME', kids: roots, cls: [], tokens: [] }
  if (Object.keys(header).length) root.header = header
  if (header.component && (header.component.name || header.component.file)) root.source = Object.assign({ fw: 'dump', via: 'dump' }, header.component)
  return root
}

const GENERIC = /^(frame|group|text|rectangle|vector|svg|div|span|ellipse|line|auto ?layout|container|wrapper|inner|content|icon|image|img|layer|component|instance|item|el|box|root|html|body|frame \d+|group \d+|rectangle \d+|\d+)$/i
const deep = (n, f, acc = []) => { if (!n) return acc; f(n) && acc.push(n); for (const k of n.kids || []) deep(k, f, acc); return acc }
const deepText = (n) => deep(n, (x) => x.text).map((x) => x.text).join(' ').trim()
const textNode = (n) => deep(n, (x) => x.text)[0]
const STATE = /(^|[-_])(active|selected|current|checked|is-?active|on|off|disabled)($|[-_])|^(is|has)-/i
const keyOf = (n) => (n.tag || n.type || '') + '.' + ((n.cls || []).find((c) => !STATE.test(c)) || (n.name && !GENERIC.test(n.name) && !STATE.test(n.name) ? n.name : '') || '')
const look = (n) => { const t = textNode(n) || {}; return [t.color, n.bg, t.weight].join('|') }

function shapeOf(n) {
  const kids = n.kids || []
  if (kids.length >= 2) {
    const groups = new Map()
    for (const k of kids) { const key = keyOf(k); groups.set(key, (groups.get(key) || []).concat(k)) }
    const items = [...groups.values()].sort((a, b) => b.length - a.length)[0]
    const texts = items.map(deepText)
    const short = texts.every((t) => t && t.length <= 30)
    if (items.length >= 2 && items.length >= kids.length * 0.7 && short) {
      let active = items.findIndex((k) => k.active || deep(k, (x) => x.active).length)
      if (active < 0) {
        const looks = items.map(look), count = (s) => looks.filter((x) => x === s).length
        const odd = looks.map((s, i) => [count(s), i]).filter(([c]) => c === 1)
        if (odd.length === 1 && items.length > 2) active = odd[0][1]
        else if (items.length === 2 && looks[0] !== looks[1] && !!items[0].bg !== !!items[1].bg) active = items[0].bg ? 0 : 1
      }
      const tabRole = items.some((k) => k.role === 'tab')
      const namedTabs = items.every(k => k.tag === 'button' && /(?:^|[-_])tab(?:[-_]|$)/i.test(k.name || ''))
      if ((n.dir === 'row' || n.dir === undefined) && items.length <= 8 && (active >= 0 || tabRole || namedTabs)) return { pattern: 'tabs', items, active }
      if (n.dir === 'row' && items.length <= 12 && items.every((k) => k.bg || k.radius)) return { pattern: 'chips', items, active }
      if (items.length >= 3) return { pattern: 'list', items, active }
    } else if (items.length >= 3 && items.length >= kids.length * 0.6) return { pattern: 'list', items, active: -1 }
  }
  return null
}
function semantic(n) {
  const roles = { tablist: 'tabs', tab: 'tabs', switch: 'switch', checkbox: 'checkbox', radio: 'radio', slider: 'slider', combobox: 'select', listbox: 'select', dialog: 'dialog', menu: 'menu' }
  const role = x => roles[x.role] || ({ checkbox: 'checkbox', radio: 'radio', range: 'slider' })[x.inputType] || (x.tag === 'select' || x.popup === 'listbox' ? 'select' : /^(?:menu|true)$/.test(x.popup || '') ? 'menu' : x.checked ? 'checkbox' : null)
  const pattern = x => {
    const slot = (x.slot || '').toLowerCase()
    const patterns = ['tabs','checkbox','switch','slider','select','avatar','badge','card','button']
    if (patterns.includes(slot)) return slot
    for (const raw of [x.name, ...(x.cls || [])].filter(Boolean)) for (const p of patterns) {
      const name = raw.replace(/([a-z])([A-Z])/g, '$1 $2')
      if (new RegExp('(?:^|[-_/\\s])' + p + '(?:root|thumb|indicator|track|range|[-_]root|\\s(?:Root|Thumb|Indicator|Track|Range)|$)', 'i').test(name)) return p
    }
    return null
  }
  const explicit = role(n) || pattern(n)
  if (explicit) return explicit
  const found = new Set(deep(n, x => role(x)).map(role))
  if (found.has('tabs')) return 'tabs'
  if (found.size === 1) return [...found][0]
  if (!deepText(n)) {
    const nested = new Set(deep(n, x => /^(switch|checkbox|slider)$/.test(pattern(x) || '')).map(pattern))
    if (nested.size === 1) return [...nested][0]
  }
  return null
}
function detect(n) {
  const named = semantic(n)
  if (named) {
    if (named === 'tabs') { let level = [n]; for (let d = 0; d < 4 && level.length; d++) { for (const x of level) { const z = shapeOf(x); if (z && z.pattern !== 'list') return Object.assign(z, { pattern: 'tabs', node: x }) } level = level.flatMap(x => x.kids || []) } }
    return { pattern: named }
  }
  let level = [n]
  for (let d = 0; d < 4 && level.length; d++) {
    for (const x of level) { const s = shapeOf(x); if (s && (s.pattern !== 'list' || x === n)) return Object.assign(s, { node: x }) }
    level = level.flatMap((x) => x.kids || [])
  }
  const texts = deep(n, (x) => x.text), w = n.w || 0, h = n.h || 0
  if (n.tag === 'span' && texts.length === 1 && h > 0 && h <= 28 && (n.bg || n.radius) && !n.clickable) return { pattern: 'badge' }
  if (n.input || n.tag === 'input' || deep(n, (x) => x.input).length === 1 && h <= 64) return { pattern: 'input' }
  if ((n.img || deep(n, (x) => x.img).length === 1) && texts.length === 0 && w && w <= 96 && (n.radius >= w / 2 - 1 || deep(n, (x) => x.radius >= (x.w || 0) / 2 - 1).length)) return { pattern: 'avatar' }
  if (n.tag === 'button' || n.role === 'button' || (texts.length <= 1 && (n.bg || n.clickable) && h && h <= 56 && w <= 400 && (n.kids || []).length <= 3 && n.tag !== 'span')) return { pattern: texts.length === 1 && h <= 24 && !n.clickable && n.tag !== 'button' ? 'badge' : 'button' }
  if ((n.bg || n.radius) && texts.length >= 2 && w >= 120) return { pattern: 'card' }
  return { pattern: 'block' }
}

function fingerprint(tree) {
  const all = deep(tree, () => true)
  const texts = [...new Set(all.filter((x) => x.text).map((x) => x.text.trim()).filter((t) => t.length >= 2 && t.length <= 40 && /\p{L}/u.test(t)))].slice(0, 12)
  const classes = [...new Set(all.flatMap((x) => x.cls || []).filter((c) => c.length > 2 && !/^(is-|has-|js-)/.test(c) && !GENERIC.test(c)))].slice(0, 12)
  const names = [...new Set(all.flatMap((x) => (x.names || []).concat(x.name && !x.tag && !GENERIC.test(x.name) && x.type !== 'TEXT' ? [x.name] : [])).map((s) => s.trim()).filter((s) => s.length > 2 && !GENERIC.test(s) && !classes.includes(s)))].slice(0, 8)
  const colors = new Map()
  const addC = (c, role) => { if (!c) return; const hex = c.split('@')[0], e = colors.get(hex) || { hex, alpha: c.includes('@') ? +c.split('@')[1] : 100, role, count: 0 }; e.count++; colors.set(hex, e) }
  const shape = detect(tree)
  if (shape.items && shape.active >= 0) addC((textNode(shape.items[shape.active]) || {}).color, 'text'), addC(shape.items[shape.active].bg, 'bg')
  for (const x of all) { addC(x.color, 'text'); addC(x.bg, 'bg') }
  const tokens = all.flatMap((x) => x.tokens || []).filter((t) => t.name)
  const fonts = new Map()
  for (const x of all.filter((y) => y.text && y.size)) { const k = [x.family, x.weight, x.size, x.lh].join('|'); fonts.set(k, (fonts.get(k) || 0) + 1) }
  const fk = [...fonts.entries()].sort((a, b) => b[1] - a[1])[0]
  const font = fk ? (([family, weight, size, lh]) => ({ family: family || undefined, weight: +weight || undefined, size: +size || undefined, lh: +lh || undefined }))(fk[0].split('|')) : {}
  const box = shape.items ? shape.items[0] : tree
  return {
    pattern: shape.pattern, items: shape.items ? shape.items.length : undefined, active: shape.items && shape.active >= 0 ? shape.active + 1 : undefined,
    texts, classes, names, colors: [...colors.values()].slice(0, 6), tokens, font,
    gap: (shape.node || tree).gap, pad: box.pad, h: box.h, w: box.w, radius: box.radius, tag: tree.tag, itemTag: shape.items ? shape.items[0].tag : undefined,
  }
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', 'out', 'public', '.nuxt', '.svelte-kit', '.turbo', '.cache', 'storybook-static', '.vercel', '.output'])
const TEXT_EXT = /\.(jsx?|tsx?|mjs|cjs|vue|svelte|html?|css|scss|sass|less|styl|json|ya?ml|md|mdx)$/i
const COMP_EXT = /\.(jsx|tsx|js|ts|mjs|vue|svelte|html?)$/i
const STYLE_EXT = /\.(css|scss|sass|less|styl)$/i
const MAX_FILE = 300 * 1024, MAX_FILES = 20000
const LOCALE = /(^|[/\\])(locales?|i18n|lang|langs|languages|translations?|messages|intl)([/\\]|$)|(^|[/\\])[a-z]{2}([-_][A-Za-z]{2})?\.(json|ya?ml)$/i
const PATTERN_WORDS = {
  tabs: ['tabs', 'tab', 'tablist', 'switcher', 'switch', 'segmented', 'segment', 'toggle', 'pills', 'chips', 'views', 'radiogroup'],
  chips: ['chips', 'chip', 'pills', 'pill', 'tags', 'filters', 'filter'],
  list: ['list', 'items', 'rows', 'menu', 'feed'],
  card: ['card', 'tile', 'panel'],
  button: ['button', 'btn'],
  input: ['input', 'field', 'textfield', 'search'],
  avatar: ['avatar', 'userpic'],
  badge: ['badge', 'tag', 'label', 'chip', 'pill'],
  switch: ['switch'], checkbox: ['checkbox'], radio: ['radio'], slider: ['slider'], select: ['select', 'combobox'], dialog: ['dialog', 'modal'], menu: ['menu'],
  block: [],
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const TW = { 12: 'xs', 14: 'sm', 16: 'base', 18: 'lg', 20: 'xl', 24: '2xl', 30: '3xl', 36: '4xl' }
const TWW = { 100: 'thin', 200: 'extralight', 300: 'light', 400: 'normal', 500: 'medium', 600: 'semibold', 700: 'bold', 800: 'extrabold', 900: 'black' }
const pxRe = (props, v, tw) => {
  const alt = [v + 'px', +(v / 16).toFixed(4) + 'rem'].map(esc).join('|')
  const parts = props.map((p) => `${p}\\s*:\\s*['"\`]?(?:${alt}|${v}(?![\\d.]))`)
  if (tw) parts.push(...tw.map((t) => `(?<![\\w-])${esc(t)}(?![\\w-])`))
  return new RegExp(parts.join('|'), 'i')
}
const camel = (p) => p.replace(/-([a-z])/g, (_m, c) => c.toUpperCase())
const propsOf = (...ps) => ps.flatMap((p) => [p, camel(p)])

const readCache = { dir: '', entries: new Map(), signature: '', tokens: null }
function walkDir(dir) {
  const files = [], stat = { dirs: 0, big: 0, capped: false }
  const go = (d) => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }) } catch (_e) { return }
    stat.dirs++
    for (const e of ents) {
      if (files.length >= MAX_FILES) { stat.capped = true; return }
      const p = path.join(d, e.name)
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) go(p) }
      else if (e.isFile() && TEXT_EXT.test(e.name) && !(/\.json$/i.test(e.name) && /(?:^|[/\\])registr(?:y|ies)(?:[/\\]|$)/i.test(p)) && !/\.min\.|(^|[-.])lock\.json$|\.map$|\.d\.ts$|registry.*\.json$/i.test(e.name)) {
        let st; try { st = fs.statSync(p) } catch (_e) { continue }
        if (st.size > MAX_FILE) { stat.big++; continue }
        files.push({ path: p, stamp: st.size + ':' + st.mtimeMs + ':' + st.ctimeMs })
      }
    }
  }
  go(dir)
  return { files, stat }
}

const CSS_PROP = /^(colou?r|background(-?colou?r)?|fill|stroke|border(-?\w+)?(-?colou?r)?|outline(-?colou?r)?|accent-?colou?r|caret-?colou?r|text-?decoration-?colou?r|stop-?colou?r|box-?shadow|shadow|bg)$/i
function tokenMap(docs) {
  const map = new Map()
  const add = (hex, name, kind) => { const h = normHex(hex).split('@')[0]; if (!map.has(h)) map.set(h, []); const l = map.get(h); if (!l.some((x) => x.name === name)) l.push({ name, kind }) }
  for (const d of docs) {
    const s = d.text
    if (!/#[0-9a-f]{3}/i.test(s)) continue
    for (const m of s.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-f]{3,8})\b/gi)) add(m[2], m[1], 'css')
    for (const m of s.matchAll(/([$@][\w-]+)\s*:\s*(#[0-9a-f]{3,8})\b/gi)) add(m[2], m[1], 'scss')
    if (/\.(jsx?|tsx?|mjs|json)$/i.test(d.rel)) for (const m of s.matchAll(/['"]?([A-Za-z_$][\w$-]*(?:[./][\w$-]+)*)['"]?\s*:\s*['"](#[0-9a-f]{3,8})['"]/gi)) if (m[1].length >= 3 && !CSS_PROP.test(m[1])) add(m[2], m[1], 'js')
    if (/\.mdx?$/i.test(d.rel)) for (const m of s.matchAll(/^\|\s*`?([\w][\w/.-]*[\w])`?\s*\|([^|\n]*)\|/gim)) for (const h of m[2].matchAll(/#[0-9a-f]{3,8}\b/gi)) add(h[0], m[1], 'md')
  }
  const rank = { md: 0, css: 1, js: 2, scss: 3 }
  for (const l of map.values()) l.sort((a, b) => rank[a.kind] - rank[b.kind])
  return map
}
function tokenForms(t) {
  if (t.kind === 'css') return [new RegExp(esc(t.name) + '(?![\\w-])')]
  if (t.kind === 'scss') return [new RegExp(esc(t.name) + '(?![\\w-])')]
  const parts = t.name.split(/[/.]/).filter(Boolean)
  if (parts.length < 2 && t.name.length < 6) return []
  const forms = new Set([t.name, parts.join('-'), parts.join('.'), parts.join('_'), parts[0] + parts.slice(1).map((p) => p[0].toUpperCase() + p.slice(1)).join('')])
  return [new RegExp('(?<![\\w-])(?:' + [...forms].map(esc).join('|') + ')(?![\\w-])')]
}

function i18nKeys(docs, texts) {
  const want = new Map(texts.map((t) => [t.toLowerCase(), t])), found = []
  const hit = (key, val) => { const t = want.get(String(val).trim().toLowerCase()); if (t && key) found.push({ text: t, key }) }
  for (const d of docs.filter((x) => LOCALE.test(x.rel))) {
    if (/\.json$/i.test(d.rel)) {
      let j; try { j = JSON.parse(d.text) } catch (_e) { continue }
      const go = (o, pre) => { for (const [k, v] of Object.entries(o || {})) { const key = pre ? pre + '.' + k : k; if (typeof v === 'string') { hit(key, v); if (pre && k.length >= 6) hit(k, v) } else if (v && typeof v === 'object') go(v, key) } }
      go(j, '')
    } else {
      const st = []
      for (const l of d.text.split('\n')) {
        const m = /^(\s*)([\w.-]+)\s*:\s*(.*)$/.exec(l); if (!m) continue
        const ind = m[1].length
        while (st.length && st[st.length - 1].ind >= ind) st.pop()
        const v = m[3].replace(/^['"]|['"]\s*$/g, '')
        if (v) { hit(st.map((x) => x.k).concat(m[2]).join('.'), v); if (st.length && m[2].length >= 6) hit(m[2], v) } else st.push({ ind, k: m[2] })
      }
    }
  }
  const keys = [...new Map(found.map((f) => [f.key, f])).values()]
  const leaf = keys.map((k) => k.key)
  let prefix = ''
  const cnt = new Map()
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    if (keys[i].text === keys[j].text) continue
    const a = leaf[i], b = leaf[j]; let k = 0; while (k < a.length && a[k] === b[k]) k++
    const p = a.slice(0, k).replace(/[^-_.:/]*$/, '')
    if (p.length >= 5) { const set = cnt.get(p) || new Set(); set.add(keys[i].text); set.add(keys[j].text); cnt.set(p, set) }
  }
  const top = [...cnt.entries()].sort((a, b) => b[1].size - a[1].size || b[0].length - a[0].length)[0]
  if (top) prefix = top[0]
  return { keys, prefix }
}

const SIZED = /^(tabs|chips|list|button|input|badge|avatar)$/
const W = { text: 5, key: 5, prefix: 3, cls: 3, name: 3, color: 2, size: 1, weight: 1, lh: 1, family: 0.5, gap: 1, h: 1, pad: 1, radius: 0.5, patFile: 6, patMarkup: 2, structure: 2, usage: 3 }

function features(fp, tokens, i18n) {
  const f = []
  const add = (kind, label, re, w) => f.push({ kind, label, re, w })
  const tw = fp.texts.length > 2 ? W.text * 2 / fp.texts.length : W.text
  for (const t of fp.texts) add('text', 'text "' + t + '"', new RegExp('(?<![\\p{L}\\p{N}_])' + esc(t).replace(/ /g, '\\s+') + '(?![\\p{L}\\p{N}_])', t.length >= 5 ? 'iu' : 'u'), tw)
  for (const k of i18n.keys) add('key', 'i18n ' + k.key, new RegExp(`['"\`]${esc(k.key)}['"\`]`), W.key)
  if (i18n.prefix) add('prefix', 'i18n ' + i18n.prefix + '*', new RegExp(`['"\`]${esc(i18n.prefix)}`), W.prefix)
  for (const c of fp.classes) add('cls', 'class .' + c, new RegExp(`\\.${esc(c)}(?![\\w-])|class(?:Name)?\\s*=\\s*[{"'\`][^"'\`}]*(?<![\\w-])${esc(c)}(?![\\w-])|styles\\[['"]${esc(c)}['"]\\]`), W.cls)
  for (const n of fp.names) add('name', 'name ' + n, new RegExp(`(?<![\\w-])${esc(n).replace(/\s+/g, '[\\s_-]?')}(?![\\w-])`, 'i'), W.name)
  for (const c of fp.colors) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.hex.slice(i, i + 2), 16))
    const named = (tokens.get(c.hex) || []).concat(fp.tokens.filter((t) => t.hex && normHex(t.hex).split('@')[0] === c.hex).map((t) => ({ name: t.name, kind: 'md' })))
    const forms = named.flatMap(tokenForms)
    const re = new RegExp([esc(c.hex) + '(?![0-9a-f])', `rgba?\\(\\s*${r}\\s*,\\s*${g}\\s*,\\s*${b}\\b`].concat(forms.map((x) => x.source)).join('|'), 'i')
    const tok = named[0] ? named[0].name.replace(/^(--|\$)/, '') : ''
    add('color', tok ? tok + ' (' + c.hex + ')' : c.hex, re, W.color)
    f[f.length - 1].hex = c.hex
  }
  const ft = fp.font
  if (ft.size) add('size', ft.size + 'px', pxRe(propsOf('font-size'), ft.size, TW[ft.size] ? ['text-' + TW[ft.size], `text-[${ft.size}px]`] : [`text-[${ft.size}px]`]), W.size)
  if (ft.weight) add('weight', 'weight ' + ft.weight, new RegExp(`font-?weight\\s*:\\s*['"]?${ft.weight}\\b|fontWeight\\s*:\\s*['"]?${ft.weight}\\b|(?<![\\w-])font-${TWW[ft.weight] || 'x'}(?![\\w-])`, 'i'), W.weight)
  if (ft.lh) add('lh', 'line-height ' + ft.lh, pxRe(propsOf('line-height'), ft.lh, ['leading-' + ft.lh / 4, `leading-[${ft.lh}px]`, ft.size && TW[ft.size] ? `text-${TW[ft.size]}/${ft.lh / 4}` : 'x-x']), W.lh)
  if (ft.family && !/^(system-ui|sans-serif|serif|-apple-system|inter|arial|helvetica)$/i.test(ft.family)) add('family', ft.family, new RegExp(esc(ft.family), 'i'), W.family)
  if (fp.gap) add('gap', 'gap ' + fp.gap, pxRe(propsOf('gap', 'column-gap', 'row-gap'), fp.gap, ['gap-' + fp.gap / 4, 'gap-x-' + fp.gap / 4, `gap-[${fp.gap}px]`, 'space-x-' + fp.gap / 4]), W.gap)
  if (fp.h && SIZED.test(fp.pattern)) add('h', 'height ' + fp.h, pxRe(propsOf('height', 'min-height'), fp.h, ['h-' + fp.h / 4, `h-[${fp.h}px]`]), W.h)
  if (fp.pad && fp.pad.some(Boolean)) {
    const [t, r, b, l] = fp.pad
    const css = t === b && r === l ? (t === r ? `${t}px` : `${t}px\\s+${r}px`) : `${t}px\\s+${r}px\\s+${b}px\\s+${l}px`
    add('pad', 'padding ' + (t === b && r === l ? t + '/' + r : fp.pad.join(' ')), new RegExp(`padding\\s*:\\s*['"\`]?${css}|(?<![\\w-])px-${r / 4}(?![\\w-])[^\\n]*(?<![\\w-])py-${t / 4}(?![\\w-])|(?<![\\w-])py-${t / 4}(?![\\w-])[^\\n]*(?<![\\w-])px-${r / 4}(?![\\w-])`, 'i'), W.pad)
  }
  if (fp.radius) add('radius', 'radius ' + fp.radius, pxRe(propsOf('border-radius'), fp.radius, [`rounded-[${fp.radius}px]`]), W.radius)
  const words = PATTERN_WORDS[fp.pattern] || []
  if (words.length) {
    const both = words.map((w) => `[${w[0]}${w[0].toUpperCase()}]${w.slice(1)}`).join('|'), cap = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('|')
    add('patFile', fp.pattern + ' in name', new RegExp(`(?:(?:^|[/\\\\._-])(?:${both})|(?<=[a-z])(?:${cap}))(?=$|[/\\\\._-]|[A-Z])`), W.patFile)
    const mk = fp.pattern === 'tabs' ? `role=["']tab(list)?["']|aria-selected|\\$?isActive|\\$active\\b|activeTab|activeIndex|selected(Index|Tab)|\\bv-model\\b` : `(?<![\\w-])(${words.join('|')})(?![\\w])`
    add('patMarkup', fp.pattern + ' markup', new RegExp(mk, 'i'), W.patMarkup)
    if (fp.items) add('structure', 'repeated items', /\.map\(\s*\(?[^)]*\)?\s*=>[\s\S]{0,400}?(<button|<a\b|onClick|<Tab|<li|\$active|active)|v-for=|\{#each\s|\*ngFor/, W.structure)
  }
  return f
}

function differs(fp, text, got) {
  const out = []
  for (const c of fp.colors.slice(0, 3)) if (![...got.values()].some((ft) => ft.kind === 'color' && ft.hex === c.hex)) out.push('no ' + c.hex)
  const nums = (re) => { const m = [...text.matchAll(re)].map((x) => +x[1]).filter((v) => v > 0 && v < 400); if (!m.length) return null; const cnt = new Map(); for (const v of m) cnt.set(v, (cnt.get(v) || 0) + 1); return [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0] }
  if (fp.h && SIZED.test(fp.pattern) && !got.has('height ' + fp.h)) { const v = nums(/(?<![\w-])(?:min-)?height\s*:\s*['"]?(\d+)(?:px)?\b/gi); if (v) out.push('height ' + v + ' vs ' + fp.h) }
  if (fp.gap && !got.has('gap ' + fp.gap)) { const v = nums(/(?<![\w-])gap\s*:\s*['"]?(\d+)(?:px)?\b/gi); if (v) out.push('gap ' + v + ' vs ' + fp.gap) }
  if (fp.font.size && !got.has(fp.font.size + 'px')) { const v = nums(/font-?size\s*:\s*['"]?(\d+)(?:px)?\b/gi); if (v) out.push('font ' + v + ' vs ' + fp.font.size) }
  if (/text-transform\s*:\s*uppercase|textTransform\s*:\s*['"]uppercase|(?<![\w-])uppercase(?![\w-])/.test(text) && fp.texts.some((t) => t !== t.toUpperCase())) out.push('uppercase')
  return out.slice(0, 4)
}

const stemOf = (f) => path.basename(f).replace(/\.(stories|story|test|spec|styles?|module|styled|css)(?=\.)/gi, '').replace(/\.[^.]+$/, '').replace(/\.(stories|story|test|spec|styles?|module|styled)$/i, '')
const isAux = (f) => /\.(stories|story|test|spec)\.[^.]+$/i.test(f)
const isStyleJs = (f) => /\.(styles?|styled)\.[jt]sx?$/i.test(f) || /^styles?\.[jt]sx?$/i.test(path.basename(f))

const usageFile = f => /(^|\/)(?:demos?|examples?|stories|storybook|docs?|tests?|__tests__|fixtures?|playground|sink|pages)(?:\/|$)|\.(?:demo|stories|story|test|spec)\.[^.]+$/i.test(f)
const isDefinition = d => {
  if (!COMP_EXT.test(d.rel) || isStyleJs(d.rel) || usageFile(d.rel)) return false
  if (/\.(?:vue|svelte|html?)$/i.test(d.rel)) return true
  return /\bexport\s+(?:(?:default\s+)?(?:const|let|function|class)\s+[A-Z]|default\s+(?:function|class|[A-Z])|\{[^}]*\b[A-Z][\w]*|\*\s+from)|module\.exports\s*=|\b(?:forwardRef|styled|defineComponent)\s*[<(]/s.test(d.text)
}
const internalFile = f => /(^|\/)(?:_internal|internal|primitives?)(?:\/|$)|(^|\/)base[-_.]/i.test(f)
const exactType = (rel, pattern) => {
  const stem = stemOf(rel).replace(/[^a-z0-9]/gi, '').toLowerCase()
  return ({ tabs: ['tabs', 'tab', 'tablist'], select: ['select', 'combobox'], switch: ['switch'], checkbox: ['checkbox'], slider: ['slider'], card: ['card'], badge: ['badge'], avatar: ['avatar'], button: ['button'], radio: ['radio'], dialog: ['dialog', 'modal'], menu: ['menu'] }[pattern] || [pattern]).includes(stem)
}
function searchSimilar(dir, fp, opt = {}) {
  const limit = Math.max(1, Math.min(20, +opt.limit || 5))
  const { files, stat } = opt.walk || walkDir(dir)
  if (readCache.dir !== dir) { readCache.dir = dir; readCache.entries = new Map(); readCache.signature = ''; readCache.tokens = null }
  const docs = [], fresh = new Map()
  let bytes = 0
  const signature = files.map(f => f.path + ':' + f.stamp).join('\n')
  for (const f of files) {
    let text = readCache.entries.get(f.path)?.stamp === f.stamp ? readCache.entries.get(f.path).text : null
    if (text === null) try { text = fs.readFileSync(f.path, 'utf8') } catch (_e) { continue }
    if (text.slice(0, 8000).includes('\u0000')) continue
    if (bytes + text.length * 2 <= 64 * 1024 * 1024) { fresh.set(f.path, { stamp: f.stamp, text }); bytes += text.length * 2 }
    docs.push({ path: f.path, rel: path.relative(dir, f.path).split(path.sep).join('/'), text })
  }
  readCache.entries = fresh
  const tokens = readCache.signature === signature && readCache.tokens ? readCache.tokens : tokenMap(docs)
  readCache.signature = signature; readCache.tokens = tokens
  const i18n = i18nKeys(docs, fp.texts)
  const feats = features(fp, tokens, i18n)
  const code = docs.filter((d) => (COMP_EXT.test(d.rel) || STYLE_EXT.test(d.rel)) && !LOCALE.test(d.rel))
  const N = code.length
  const baseStyles = code.filter(d => STYLE_EXT.test(d.rel) && internalFile(d.rel))
  const df = new Map()
  for (const d of code) {
    d.hits = new Map()
    for (const ft of feats) {
      if (usageFile(d.rel) && !/^(text|key|prefix)$/.test(ft.kind)) continue
      const on = ft.kind === 'patFile' ? ft.re.test(d.rel) : ft.re.test(d.text)
      if (on) { d.hits.set(ft.label, ft); df.set(ft.label, (df.get(ft.label) || 0) + 1) }
    }
  }
  const idf = (ft) => /^(text|key|prefix|cls|name|color)$/.test(ft.kind) ? Math.max(0.1, Math.min(1, Math.log((N + 1) / ((df.get(ft.label) || 0) + 0.5)) / Math.log(Math.max(N, 2) + 1) * 1.6)) : 1
  const byDir = new Map()
  for (const d of code) { const k = path.dirname(d.rel); if (!byDir.has(k)) byDir.set(k, []); byDir.get(k).push(d) }
  const groups = []
  for (const list of byDir.values()) {
    const comps = list.filter((d) => COMP_EXT.test(d.rel) && !isAux(d.rel) && !isStyleJs(d.rel))
    const used = new Set()
    for (const c of comps) {
      const stem = stemOf(c.rel).toLowerCase()
      const sib = list.filter((d) => d !== c && (stemOf(d.rel).toLowerCase() === stem || ((STYLE_EXT.test(d.rel) || isStyleJs(d.rel)) && /^(styles?|index)$/i.test(stemOf(d.rel)) && comps.length === 1)))
      sib.forEach((s) => used.add(s))
      groups.push({ main: c, sib })
    }
    for (const d of list) if (!comps.includes(d) && !used.has(d) && !isAux(d.rel)) groups.push({ main: d, sib: [] })
    for (const g of groups.filter((x) => /\.html?$/i.test(x.main.rel) && list.includes(x.main))) {
      for (const m of g.main.text.matchAll(/<link[^>]+href=["']([^"']+\.css)["']/gi)) {
        const rel = path.posix.normalize(path.posix.join(path.posix.dirname(g.main.rel), m[1]))
        const s = code.find((d) => d.rel === rel); if (s && !g.sib.includes(s)) g.sib.push(s)
      }
    }
  }
  for (const g of groups) {
    const members = [g.main, ...g.sib]
    g.got = new Map(); for (const m of members) for (const [k, v] of m.hits) if (m === g.main || v.kind !== 'patFile') g.got.set(k, v)
    g.raw = [...g.got.values()].reduce((s, ft) => s + ft.w * idf(ft), 0)
    const lines = g.main.text.split('\n').length
    g.raw *= 1 / (1 + Math.max(0, Math.log2(lines / 300)) * 0.25)
    if (/export\s+(default|const|function)|<template|<script|^<!doctype/im.test(g.main.text) && COMP_EXT.test(g.main.rel)) g.raw += 0.5
    if (g.raw > 0 && /(^|\/)(components?|ui|shared|primitives|design-?system|ds)\//i.test(g.main.rel)) g.raw += 1.5
  }
  const defs = new Map()
  for (const g of groups) {
    const names = new Set([path.basename(g.main.rel).replace(/\..*$/, '')])
    for (const m of g.main.text.matchAll(/export\s+(?:default\s+)?(?:const|function|class|let)\s+([A-Z]\w*)/g)) names.add(m[1])
    for (const n of names) { if (!defs.has(n)) defs.set(n, []); defs.get(n).push(g) }
  }
  const need = Math.min(2, fp.texts.length)
  const textual = groups.filter((g) => need && new Set([...g.got.values()].filter((ft) => /^(text|key|prefix)$/.test(ft.kind)).map((ft) => ft.kind === 'key' ? (i18n.keys.find((k) => 'i18n ' + k.key === ft.label) || {}).text : ft.label)).size >= need)
  for (const u of textual) {
    const imported = new Set()
    for (const m of u.main.text.matchAll(/import\s+(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*['"]([^'"]+)['"]/g)) {
      if (m[1]) imported.add(m[1] + '|' + m[3])
      for (const x of (m[2] || '').split(',')) { const nm = x.trim().split(/\s+as\s+/).pop(); if (nm) imported.add(nm + '|' + m[3]) }
    }
    for (const it of imported) {
      const [nm, from] = it.split('|')
      if (!/^[A-Z]/.test(nm) || !u.main.text.includes('<' + nm)) continue
      const cand = (defs.get(nm) || []).filter((g) => g !== u)
      const tail = from.split('/').pop().toLowerCase()
      const g = cand.length > 1 ? cand.find((x) => x.main.rel.toLowerCase().includes(tail)) || cand[0] : cand[0]
      if (!g || ![...g.got.values()].some((ft) => /^(patFile|patMarkup|cls|name)$/.test(ft.kind))) continue
      const tw = [...u.got.values()].filter((ft) => /^(text|key|prefix)$/.test(ft.kind)).reduce((s, ft) => s + ft.w * idf(ft), 0)
      const prior = g.usageScore || 0
      g.usageScore = Math.min(8, prior + Math.min(W.usage + tw * 0.5, 8))
      g.raw += g.usageScore - prior
      ;(g.usedIn = g.usedIn || []).push(u.main.rel)
      ;(u.uses = u.uses || []).push(g.main.rel)
    }
  }
  for (const u of textual) if (u.uses) u.raw *= 0.5
  const strong = (g) => [...g.got.values()].some((ft) => /^(text|key|prefix|cls|name|patFile|patMarkup|structure)$/.test(ft.kind)) || g.usedIn
  const reexport = (g) => !/(?:function|class|const|let)\s+[A-Z]\w*|\b(?:forwardRef|styled|defineComponent)\s*[<(]|<template/i.test(g.main.text) && g.main.text.split('\n').every((l) => !l.trim() || /^\s*(import|export\s*(\{|\*|const \w+ = \w+\s*;?$)|\/\/|\*|\/\*)/.test(l) || /^[\s\w,{}]*\}?\s*from\s/.test(l))
  const candidates = groups.filter(g => isDefinition(g.main) && !reexport(g))
  const bases = new Map(groups.filter(g => internalFile(g.main.rel) && g.raw > 0)
    .map(g => [g.main.rel.replace(/\.(?:tsx?|jsx?|mjs|css)$/, ''), g]))
  const wrapped = new Set()
  for (const g of candidates) {
    if (internalFile(g.main.rel) || !/[_/]internal|[/'"]base[-_.]/i.test(g.main.text)) continue
    for (const m of g.main.text.matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g)) {
      const key = path.posix.normalize(path.posix.join(path.posix.dirname(g.main.rel), m[1])).replace(/\.(?:js|mjs|css)$/, '')
      const base = bases.get(key)
      if (!base) continue
      g.raw = Math.max(g.raw, base.raw + 1)
      for (const [k, v] of base.got) if (!g.got.has(k) && v.kind !== 'patFile') g.got.set(k, v)
      ;(g.linkedBase = g.linkedBase || []).push(base.main.rel)
      wrapped.add(base)
    }
  }
  let best = candidates.filter(g => g.raw > 0 && strong(g) && !wrapped.has(g))
  for (const g of best) {
    if (exactType(g.main.rel, fp.pattern)) g.raw += 20
    if (internalFile(g.main.rel)) g.raw *= 0.45
  }
  best.sort((a, b) => b.raw - a.raw || a.main.rel.localeCompare(b.main.rel))
  const source = opt.source && (opt.source.file || (opt.source.name && !/^(?:Box|View|Slot|Fragment|Anonymous|div|span|Primitive(?:\..*)?|[A-Za-z]{1,2}|.*Provider)$/i.test(opt.source.name.split('/').pop()))) ? opt.source : null
  const foundSource = source && findSource(source, dir, best, defs)
  const src = foundSource && best.includes(foundSource) ? foundSource : null
  if (src) { best = [src].concat(best.filter((g) => g !== src)); src.sourceNote = 'source: ' + (opt.source.via === 'dump' ? 'dump (component' : 'dev build (' + opt.source.fw + ' component') + (opt.source.name ? ' ' + opt.source.name : '') + ')' }
  best = best.slice(0, limit)
  const lineRes = feats.filter((ft) => ft.kind !== 'patFile')
  for (const g of best) {
    const ls = g.main.text.split('\n')
    let bi = -1, bn = 0
    ls.forEach((l, i) => { if (l.length > 400) return; const n = lineRes.reduce((s, ft) => s + (g.got.has(ft.label) && ft.re.test(l) ? ft.w : 0), 0); if (n > bn) { bn = n; bi = i } })
    if (bi < 0) bi = Math.max(0, ls.findIndex((l) => /export\s+(default|const|function)|<template|<script/.test(l)))
    g.line = g === src && opt.source.line && sameFile(opt.source.file, g.main.rel) ? opt.source.line : bi + 1
    const discriminating = [...g.got.values()].filter(ft => ft.kind === 'cls' && !/^(?:class \.)?(?:flex|block|inline|relative|absolute|items|justify|gap|text|font|bg|border|rounded|w-|h-|size-|group|peer|dark|focus|hover|whitespace|shrink|grow|overflow|transition|outline|cursor|pointer|select)/i.test(ft.label) && /[-_]/.test(ft.label.replace(/^class \./, '')) && !/(?:^|[-_])(?:focus|reset)(?:[-_]|$)/i.test(ft.label.replace(/^class \./, '')))
    const exact = g === src && opt.source && opt.source.file && sameFile(opt.source.file, g.main.rel)
    const keys = [...g.got.values()].filter(ft => ft.kind === 'key')
    const named = [...g.got.values()].filter(ft => ft.kind === 'name')
    const colors = [...g.got.values()].filter(ft => ft.kind === 'color' && !/^#/.test(ft.label))
    const usage = g.usedIn && i18n.keys.length >= 2 && fp.texts.length >= 2
    g.score = exact || (g === src && opt.source?.name && (defs.get(opt.source.name) || []).length === 1) ? 0.95 : discriminating.length >= 2 ? 0.82 : discriminating.length === 1 || keys.length || usage || named.length && colors.length ? 0.62 : 0.25
    g.confidence = g.score >= 0.8 ? 'strong' : g.score >= 0.5 ? 'likely' : 'weak'
    g.differs = differs(fp, [g.main, ...g.sib].map((d) => d.text).join('\n'), g.got)
    g.base = [...(g.linkedBase || [])]
    for (const m of g.main.text.matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(g.main.rel), m[1])).replace(/\.(?:js|mjs)$/, '')
      const d = code.find(x => internalFile(x.rel) && x.rel.replace(/\.(?:tsx?|jsx?|mjs|css)$/, '') === target)
      if (d && !g.base.includes(d.rel)) g.base.push(d.rel)
    }
    const styleClasses = [...g.got.values()].filter(ft => ft.kind === 'cls')
      .map(ft => ft.label.replace(/^class \./, ''))
    for (const cls of styleClasses) {
      const selector = new RegExp('\\.' + esc(cls) + '(?![\\w-])')
      for (const d of baseStyles) if (selector.test(d.text) && !g.base.includes(d.rel)) g.base.push(d.rel)
    }
    for (const m of g.main.text.matchAll(/['"]([\w-]*[Bb]ase[\w-]+)['"]/g)) {
      const cls = m[1]
      const selector = new RegExp('\\.' + esc(cls) + '(?![\\w-])')
      for (const d of baseStyles) if (selector.test(d.text) && !g.base.includes(d.rel)) g.base.push(d.rel)
    }
    const name = stemOf(g.main.rel)
    const uniqueDef = (defs.get(name) || []).filter(x => isDefinition(x.main)).length === 1
    if (/^[A-Z]/.test(name) && (!g.usedIn || g.usedIn.length < 2)) for (const d of docs) {
      if (!usageFile(d.rel) || !d.text.includes(name) || (g.usedIn || []).includes(d.rel)) continue
      const local = [...d.text.matchAll(/import\s+([^;\n]+?)\s+from\s*['"]([^'"]+)['"]/g)]
      const hit = local.some(m => new RegExp('\\b' + esc(name) + '\\b').test(m[1]) &&
        (m[2].split('/').pop()?.toLowerCase() === name.toLowerCase() || uniqueDef))
      if (hit) { (g.usedIn = g.usedIn || []).push(d.rel); if (g.usedIn.length >= 2) break }
    }
    g.story = g.sib.find((d) => isAux(d.rel) && /stor(y|ies)/i.test(d.rel)) || docs.find((d) => /\.stor(y|ies)\.[^.]+$/i.test(d.rel) && stemOf(d.rel) === stemOf(g.main.rel))
  }
  let showcase = fs.existsSync(path.join(dir, '.storybook')) ? 'Storybook' : null
  if (!showcase) {
    const dirs = docs.map((d) => (/^(.*?(?:^|\/)(?:showcase|demos?|zoo|playground|examples|catalog|storybook))(?:\/|$)/i.exec(d.rel) || [])[1]).filter(Boolean).sort((a, b) => a.length - b.length)
    if (dirs[0]) showcase = dirs[0] + '/'
  }
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const palette = fp.colors.filter((c) => !/^#(f{6}|0{6})$/i.test(c.hex)).slice(0, 3).map((c) => {
    const exact = (tokens.get(c.hex) || [])[0]
    if (exact) return { hex: c.hex, name: exact.name }
    let near = null, best = 13
    for (const [h, l] of tokens) { if (!/^#[0-9a-f]{6}$/.test(h)) continue; const a = rgb(c.hex), b = rgb(h), d = Math.max(...a.map((x, i) => Math.abs(x - b[i]))); if (d < best) { best = d; near = { name: l[0].name, hex: h } } }
    return near ? { hex: c.hex, name: near.name, near: near.hex } : null
  }).filter(Boolean)
  if (best[0]) best[0].variants = variantsOf(best[0].main.text || '')
  return { dir, files: docs.length, stat, code: N, tokens: tokens.size, palette, i18n, feats, best, showcase, locales: docs.filter((d) => LOCALE.test(d.rel)).length, source, sourceFound: !!src }
}
function variantsOf(text) {
  const out = {}
  const add = (k, vals) => { vals = [...new Set(vals)].filter((v) => v && v.length < 24); if (vals.length >= 2 && !out[k]) out[k] = vals.slice(0, 8) }
  for (const m of text.matchAll(/\bvariants\s*:\s*\{/g)) {
    let i = m.index + m[0].length, depth = 1, key = null, keyStart = -1
    const top = []
    for (; i < text.length && depth > 0 && i - m.index < 20000; i++) {
      const ch = text[i]
      if (ch === '{') { depth++; if (depth === 2) { const k = /([\w$]+|['"][^'"]+['"])\s*:\s*$/.exec(text.slice(Math.max(0, i - 60), i)); key = k && k[1].replace(/['"]/g, ''); keyStart = i } }
      else if (ch === '}') { if (depth === 2 && key) { const body = text.slice(keyStart + 1, i); const inner = []; let d = 0, last = 0; for (let j = 0; j < body.length; j++) { if ('{[('.includes(body[j])) d++; else if ('}])'.includes(body[j])) d--; else if (body[j] === ',' && d === 0) { inner.push(body.slice(last, j)); last = j + 1 } } inner.push(body.slice(last)); top.push([key, inner.map((x) => (/^\s*([\w$-]+|['"][^'"]+['"])\s*:/.exec(x) || [])[1]).filter(Boolean).map((x) => x.replace(/['"]/g, ''))]); key = null } depth-- }
    }
    for (const [k, vals] of top) add(k, vals)
  }
  for (const m of text.matchAll(/\b(variant|size|color|intent|tone|kind|appearance|shape|type)\??\s*:\s*((?:['"][\w-]+['"]\s*\|\s*)+['"][\w-]+['"])/g)) add(m[1], [...m[2].matchAll(/['"]([\w-]+)['"]/g)].map((x) => x[1]))
  return out
}
const sameFile = (file, rel) => { if (!file) return false; const f = String(file).replace(/\\/g, '/').replace(/[?#].*$/, ''); return f === rel || f.endsWith('/' + rel) || rel.endsWith('/' + f.replace(/^\.?\//, '')) || rel === f.replace(/^\.?\//, '') }
function findSource(src, dir, groups, defs) {
  if (src.file) {
    let f = String(src.file).replace(/\\/g, '/').replace(/^file:\/\//, '').replace(/[?#].*$/, '')
    const d = dir.split(path.sep).join('/').replace(/\/$/, '')
    if (f.startsWith(d + '/')) f = f.slice(d.length + 1)
    const segs = f.replace(/^\.?\//, '').split('/').filter(Boolean)
    for (let i = 0; i < segs.length; i++) {
      const tail = segs.slice(i).join('/')
      if (i === segs.length - 1 && segs.length > 1) break
      const g = groups.find((x) => x.main.rel === tail || x.main.rel.endsWith('/' + tail) || x.sib.some((y) => y.rel === tail || y.rel.endsWith('/' + tail)))
      if (g) return g
    }
  }
  if (src.name && defs.has(src.name)) return defs.get(src.name).find(g => groups.includes(g)) || null
  return null
}

const WN = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' }
function summary(fp) {
  const p = [fp.pattern]
  if (fp.items) p.push(fp.items + ' items')
  if (fp.active) p.push('active #' + fp.active)
  const f = fp.font
  if (f.size) p.push([f.family, WN[f.weight] || f.weight, f.size + (f.lh ? '/' + f.lh : '')].filter(Boolean).join(' '))
  if (fp.colors.length) p.push(fp.colors.slice(0, 3).map((c) => c.hex + (c.alpha < 100 ? '@' + c.alpha : '')).join(' / '))
  if (fp.gap) p.push('gap ' + fp.gap)
  if (fp.h) p.push((fp.items ? 'item ' : '') + (fp.w ? fp.w + '×' : '') + fp.h)
  return 'element: ' + p.join(' · ')
}

function similarText(fp, r) {
  const s = r.source, h = r.header || {}
  const local = h.page && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[^/:]+\.localhost)(:\d+)?(\/|$)/i.test(h.page)
  const out = [summary(fp) + (s ? ' · ' + (s.via === 'dump' ? 'component' : s.fw) + (s.name ? ' ' + s.name : '') + (s.file ? ' (' + s.file + (s.line ? ':' + s.line : '') + ')' : '') + (r.sourceFound ? '' : ' — source unavailable') : '') + (local ? ' · from your local dev server' : '')]
  if (r.best.length && r.best[0].confidence === 'weak') out.unshift('weak evidence — verify #1–3 before building a new component')
  if (h.element) out.push('on page: ' + h.element + (h.page ? ' · ' + h.page : ''))
  if (fp.texts.length) out.push('texts: ' + fp.texts.slice(0, 6).map((t) => '"' + t + '"').join(', ') + (fp.texts.length > 6 ? ' +' + (fp.texts.length - 6) : ''))
  if (r.i18n.keys.length) out.push('i18n: ' + r.i18n.keys.slice(0, 4).map((k) => k.key).join(', ') + (r.i18n.keys.length > 4 ? ' +' + (r.i18n.keys.length - 4) : ''))
  const scope = r.files + ' files (' + r.code + ' code/style, ' + r.locales + ' locale, ' + r.tokens + ' color tokens)' + (r.stat.capped ? ' — capped at ' + MAX_FILES + ' files, pass a narrower dir' : '') + (r.stat.big ? ', ' + r.stat.big + ' files > 300 KB skipped' : '')
  if (!r.best.length) {
    out.push('nothing similar in ' + r.dir + ': searched ' + scope + '.')
    out.push(r.files ? 'try: the folder with components (src/components, ui, kit), a parent folder, or an element with visible texts and class names.' : 'no source files there (.jsx .tsx .vue .svelte .html .css …) — check the path.')
    return out.join('\n')
  }
  out.push('searched ' + scope)
  r.best.forEach((g, i) => {
    const m = [...g.got.values()].sort((a, b) => b.w - a.w).map((ft) => ft.kind === 'patFile' ? fp.pattern + ' pattern' : ft.label)
    const extra = g.sib.filter((d) => !isAux(d.rel)).map((d) => path.basename(d.rel))
    out.push((i + 1) + '. ' + g.main.rel + ':' + g.line + (g.sourceNote ? ' · ' + g.sourceNote : '') + ' · score ' + g.score.toFixed(2) + ' ' + g.confidence
      + (m.length ? ' · matches: ' + [...new Set(m)].slice(0, 8).join(', ') : '')
      + (g.usedIn ? ' · used in: ' + g.usedIn.slice(0, 2).join(', ') : '')
      + (g.uses ? ' · renders ' + g.uses.slice(0, 2).join(', ') : '')
      + (g.differs.length ? ' · differs: ' + g.differs.join(', ') : '')
      + (g.base.length ? ' · + base: ' + g.base.slice(0, 3).join(', ') : '')
      + (extra.length ? ' · + ' + extra.slice(0, 3).join(', ') : ''))
  })
  if (r.palette && r.palette.length) out.push('tokens: ' + r.palette.map((t) => t.hex + (t.near ? ' ≈ ' : ' = ') + t.name + (t.near ? ' (' + t.near + ')' : '')).join(', '))
  const vs = r.best[0].variants && Object.entries(r.best[0].variants)
  if (vs && vs.length) out.push('variants of #1: ' + vs.slice(0, 4).map(([k, v]) => k + ' ' + v.join('|')).join(' · '))
  const top = r.best[0], second = r.best[1]
  if (top.confidence !== 'weak') {
    const base = path.basename(top.main.rel).replace(/\.[^.]+$/, '')
    const name = /^index$/i.test(base) ? path.basename(path.dirname(top.main.rel)) : base
    const tie = second && second.confidence !== 'weak' && top.score - second.score < 0.05
    out.push('next: verify ' + name + (tie ? ' and #2 (scores are close)' : ''))
  }
  const story = r.best[0].story ? r.best[0] : null
  out.push('verify: ' + (story ? 'open its story (' + story.story.rel + ')' : r.showcase ? 'open the kit\'s demo (' + r.showcase + ')' : 'render the candidate') + ' and compare it with the original' + (top.confidence === 'weak' ? '; reuse it only if they match.' : '.'))
  return out.join('\n')
}

const POINT_PATTERN = { tab: 'tabs', 'menu item': 'menu', link: 'button', heading: 'block', text: 'block', nav: 'block', item: 'block', image: 'block', icon: 'block' }
function parsePointer(text) {
  const lines = String(text).replace(/\r/g, '').split('\n')
  const at = lines.findIndex((l) => /^\s*Mokt pointer\b/.test(l))
  if (at < 0) return null
  const h = /^\s*Mokt pointer\s*·\s*(\S+)(?:\s*·\s*"(.*?)")?(?:\s*·\s*tab\s+(\S+))?\s*$/.exec(lines[at]) || []
  const header = { page: h[1], title: h[2], tab: h[3] }
  const items = []
  for (const l of lines.slice(at + 1)) {
    const m = /^\s*\d+\.\s+([a-z][a-z ]*?)(?:\s+"(.*?)")?((?:\s*·\s*[^·]+)*)$/.exec(l)
    if (m) {
      const parts = m[3].split(/\s*·\s*/).map((s) => s.trim()).filter(Boolean), it = { kind: m[1].trim(), text: m[2] || '' }
      for (const p of parts) {
        let x
        if ((x = /^(\d+) items$/.exec(p))) it.items = +x[1]
        else if ((x = /^(\d+)×(\d+)$/.exec(p))) { it.w = +x[1]; it.h = +x[2] }
        else it.element = (it.element ? it.element + ' · ' : '') + p
      }
      items.push(it)
      continue
    }
    const c = /^\s+component:\s*(.+)$/.exec(l)
    if (c && items.length) {
      const [name, where] = c[1].split(/\s*·\s*/), fl = /^(.+?)(?::(\d+))?(?::\d+)?$/.exec((where || '').trim())
      items[items.length - 1].component = { name: name && !/[/\\.]/.test(name) ? name.trim() : undefined, file: fl && fl[1] ? fl[1] : /[/\\]/.test(name || '') ? name.trim() : undefined, line: fl && fl[2] ? +fl[2] : undefined }
    }
  }
  return items.length ? { header, items } : null
}
function pointerFingerprint(it) {
  let texts = it.text.split(/\s+\/\s+/).map((t) => t.trim()).filter(Boolean)
  if (texts.length && /…$/.test(texts[texts.length - 1])) {
    const tail = texts.pop().replace(/…$/, '').replace(/\s*\S*$/, '').trim()
    if (!texts.length && tail.length >= 3) texts.push(tail)
  }
  texts = [...new Set(texts.filter((t) => t.length >= 2 && t.length <= 40 && /\p{L}/u.test(t)))].slice(0, 12)
  const last = (it.element || '').split(/\s*>\s*/).pop() || ''
  const tag = (/^[a-z][\w-]*/.exec(last) || [])[0]
  const classes = [...last.matchAll(/\.((?:\\.|[\w-])+)/g)].map((m) => m[1].replace(/\\(.)/g, '$1')).filter((c) => c.length > 2 && !/^(is-|has-|js-)/.test(c) && !GENERIC.test(c))
  const comp = it.component || {}
  const pattern = PATTERN_WORDS[it.kind] ? it.kind : POINT_PATTERN[it.kind] || 'block'
  return {
    pattern, items: it.items, texts, classes, names: comp.name && !GENERIC.test(comp.name) ? [comp.name] : [], colors: [], tokens: [], font: {},
    h: it.items ? undefined : it.h, w: it.items ? undefined : it.w, tag,
  }
}

module.exports = { variantsOf, walkDir, pageSimilarTree, parseDumpTree, fingerprint, searchSimilar, similarText, parsePointer, pointerFingerprint }
