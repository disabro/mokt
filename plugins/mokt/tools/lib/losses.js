// Сборщик потерь: что не перенеслось из живой страницы в стенд и почему. Функции выполняются на странице
// (mokt-mcp шлёт их исходником), каждая самодостаточна.
//
// pageLossTag(o) — до снимка (после прокрутки reveal): метит до o.max заметных видимых элементов по всей высоте
// страницы — поровну с каждого экрана, а не только первые: иначе заголовки ниже, застывшие в стенде с opacity 0,
// сверка не видела (отзыв 10.12.2026, claude.com/product/claude-code). Метит атрибутом data-mg-l="N" (метка попадает
// в стенд вместе с DOM — по ней элемент находится там без угадывания путей) и запоминает их вид: размер, шрифт,
// цвета, фон и картинку фона, рамку, скругление, прозрачность, у <img> — загрузилась ли, у ::before/::after —
// content и фон. o.hide — селекторы шагов hide: их в стенде не будет, не метим.
// pageLossCheck(spec) — в стенде: те же элементы по меткам, расхождения с вероятной причиной.
function pageLossTag(o) {
  o = o || {}
  const MAX = o.max || 300
  for (const x of document.querySelectorAll('[data-mg-l]')) x.removeAttribute('data-mg-l')
  const hidden = o.hide && o.hide.length ? o.hide.join(',') : null
  const vis = (e, r, cs) => r.width >= 4 && r.height >= 4 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01
  // видимость с учётом предков: прозрачный родитель прячет и текст внутри, хотя у самого текста opacity 1
  const eop = (e) => { let v = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) v *= +getComputedStyle(n).opacity; return Math.round(v * 100) / 100 }
  const pseudo = (e, w) => { const p = getComputedStyle(e, w); return p.content && p.content !== 'none' && p.content !== 'normal' ? { content: p.content.slice(0, 40), bg: p.backgroundColor, bgImage: p.backgroundImage !== 'none' } : null }
  const cands = []
  for (const e of document.body.querySelectorAll('*')) {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|LINK|META|BR|WBR|svg|path|g|use|CANVAS)$/.test(e.tagName)) continue
    if (hidden) { try { if (e.closest(hidden)) continue } catch (_e) { /* кривой селектор */ } }
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
    if (!vis(e, r, cs)) continue
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    const bgImg = cs.backgroundImage !== 'none'
    const b = pseudo(e, '::before'), a = pseudo(e, '::after')
    // что важнее проверить: картинки, фоны-картинки, псевдоэлементы, текст, крупные блоки
    const score = (e.tagName === 'IMG' ? 50 : 0) + (bgImg ? 40 : 0) + (b || a ? 35 : 0) + (own ? 20 : 0) + Math.min(30, Math.sqrt(r.width * r.height) / 20)
    cands.push({ e, r, cs, own, bgImg, b, a, score, band: Math.max(0, Math.floor((r.top + scrollY) / innerHeight)) })
  }
  // поровну с каждого экрана: в каждой полосе высотой с окно — лучшие по score, по кругу, пока не наберём MAX
  const bands = new Map()
  for (const c of cands.sort((x, y) => y.score - x.score)) { if (!bands.has(c.band)) bands.set(c.band, []); bands.get(c.band).push(c) }
  const picked = [], lists = [...bands.keys()].sort((x, y) => x - y).map((b) => bands.get(b))
  for (let i = 0; picked.length < MAX && lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length && picked.length < MAX) picked.push(l[i])
  const spec = {}
  // холсты — всегда: 3D-сцена, график, игра. В стенде холст становится картинкой, и у WebGL она бывает пустой
  let k = 0
  for (const e of document.body.querySelectorAll('canvas')) {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
    if (!vis(e, r, cs) || r.width < 40 || r.height < 40) continue
    const id = 'c' + (++k)
    e.setAttribute('data-mg-l', id)
    spec[id] = { el: 'canvas' + (e.id ? '#' + e.id : ''), w: Math.round(r.width), h: Math.round(r.height), canvas: true, bg: cs.backgroundColor }
    if (k >= 10) break
  }
  picked.forEach((c, i) => {
    const id = String(i + 1)
    c.e.setAttribute('data-mg-l', id)
    spec[id] = {
      el: c.e.tagName.toLowerCase() + [...c.e.classList].filter((x) => !/[0-9a-f]{5,}|^(sc-|css-)/i.test(x)).slice(0, 2).map((x) => '.' + x).join(''),
      text: c.own ? (c.e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30) : undefined,
      w: Math.round(c.r.width), h: Math.round(c.r.height),
      font: c.own ? { family: c.cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), size: c.cs.fontSize, weight: c.cs.fontWeight, loaded: document.fonts ? document.fonts.check(c.cs.fontWeight + ' ' + c.cs.fontSize + ' ' + c.cs.fontFamily) : true } : undefined,
      color: c.own ? c.cs.color : undefined, bg: c.cs.backgroundColor, bgImage: c.bgImg ? (/url\(/.test(c.cs.backgroundImage) ? 'url' : 'gradient') : undefined,
      radius: c.cs.borderRadius !== '0px' ? c.cs.borderRadius : undefined,
      border: c.cs.borderTopWidth !== '0px' ? c.cs.borderTopWidth + ' ' + c.cs.borderTopColor : undefined,
      opacity: c.cs.opacity !== '1' ? c.cs.opacity : undefined,
      eo: c.own ? eop(c.e) : undefined,
      img: c.e.tagName === 'IMG' ? (c.e.complete && c.e.naturalWidth > 0) : undefined,
      before: c.b || undefined, after: c.a || undefined,
    }
  })
  return { spec, total: cands.length, window: innerWidth + '×' + innerHeight, cw: document.documentElement.clientWidth, height: document.documentElement.scrollHeight, screens: lists.length }
}

async function pageLossCheck(o) {
  const spec = o.spec || {}, issues = []
  if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))])
  // ленивые картинки ниже окна стенд сам не грузит — на живой они уже загрузились прокруткой. Грузим все сразу
  for (const i of document.images) if (i.loading === 'lazy') i.loading = 'eager'
  const imgs = [...document.images].filter((i) => !i.complete)
  await Promise.race([Promise.all(imgs.map((i) => new Promise((r) => { i.onload = i.onerror = r }))), new Promise((r) => setTimeout(r, 4000))])
  const near = (a, b, d) => Math.abs(a - b) <= d
  // полоса прокрутки: у живой страницы и стенда она может быть разной ширины (15 px) — на эту разницу
  // элементы во всю ширину и уже, и шире, это не потеря
  const sb = o.cw ? Math.abs(document.documentElement.clientWidth - o.cw) : 0
  const add = (id, s, prop, live, stand, cause) => issues.push({ id, el: s.el, text: s.text, prop, live, stand, cause })
  const bgLoads = async (url) => new Promise((r) => { const im = new Image(); const t = setTimeout(() => r(false), 3000); im.onload = () => { clearTimeout(t); r(true) }; im.onerror = () => { clearTimeout(t); r(false) }; im.src = url })
  for (const [id, s] of Object.entries(spec)) {
    const e = document.querySelector('[data-mg-l="' + id + '"]')
    if (!e) { add(id, s, 'element', 'present', 'missing', 'element did not make it into the stand (closed shadow DOM, iframe, canvas, or added by a script later)'); continue }
    const cs = getComputedStyle(e), r = e.getBoundingClientRect()
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.02) { add(id, s, 'visibility', 'visible', cs.display === 'none' ? 'display: none' : cs.visibility === 'hidden' ? 'visibility: hidden' : 'opacity ' + cs.opacity, 'element is hidden in the stand — wrong state (captured after duo, a closing class) or the rule that shows it did not carry over'); continue }
    if (s.eo !== undefined && s.eo > 0.5) {
      let v = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) v *= +getComputedStyle(n).opacity
      if (v < 0.05) { add(id, s, 'visibility', 'visible', 'opacity ' + Math.round(v * 100) / 100 + ' (with parents)', 'text is transparent in the stand — an appear-on-scroll animation (IntersectionObserver) did not run before the capture, or a parent froze mid-fade'); continue }
    }
    if (s.canvas) {
      // холст в стенде — <img> с кадром. Пустой (все точки прозрачные) — сцена не сохранилась
      let filled = null
      try {
        const src = e.tagName === 'IMG' ? e : e.tagName === 'CANVAS' ? e : null
        if (src && (src.tagName !== 'IMG' || src.complete)) {
          const c = document.createElement('canvas'); c.width = 48; c.height = 48
          const g = c.getContext('2d'); g.drawImage(src, 0, 0, 48, 48)
          const d = g.getImageData(0, 0, 48, 48).data
          filled = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) filled++
        }
      } catch (_e) { /* картинка с чужого домена — не прочитать */ }
      if (filled === 0) add(id, s, 'canvas', 'scene', 'empty', 'canvas is empty in the stand — WebGL without preserveDrawingBuffer, or the scene had not drawn yet')
      continue
    }
    if (s.img !== undefined && s.img && !(e.complete && e.naturalWidth > 0)) add(id, s, 'image', 'loaded', 'not loaded', 'image did not download (URL, CORS, lazy loading)')
    if (s.bgImage === 'url') {
      const m = /url\(["']?([^"')]+)/.exec(cs.backgroundImage)
      if (!m) add(id, s, 'background image', 'present', 'missing', 'background image lost (the rule did not carry over)')
      else if (!(await bgLoads(m[1]))) add(id, s, 'background image', 'present', 'not loaded', 'background file did not download or the path is wrong')
    } else if (s.bgImage === 'gradient' && cs.backgroundImage === 'none') add(id, s, 'gradient', 'present', 'missing', 'background gradient lost (the rule did not carry over)')
    if (s.font) {
      const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim()
      if (fam !== s.font.family) add(id, s, 'font', s.font.family, fam, 'different font family — the rule did not carry over')
      else if (s.font.loaded && document.fonts && !document.fonts.check(cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily)) add(id, s, 'font', s.font.family + ' loaded', 'not loaded', 'font file did not load (@font-face, CORS on file://)')
      if (cs.fontSize !== s.font.size || cs.fontWeight !== s.font.weight) add(id, s, 'font size', s.font.size + ' ' + s.font.weight, cs.fontSize + ' ' + cs.fontWeight, 'different text styles')
      if (s.color && cs.color !== s.color) add(id, s, 'text color', s.color, cs.color, 'text color: a rule or variable did not carry over')
    }
    if (cs.backgroundColor !== s.bg) add(id, s, 'background', s.bg, cs.backgroundColor, 'background color: a rule, variable or state (hover, active) did not carry over')
    if ((s.radius || '0px') !== cs.borderRadius && !(s.radius === undefined && cs.borderRadius === '0px')) add(id, s, 'radius', s.radius || '0px', cs.borderRadius, 'border radius did not carry over')
    if ((s.opacity || '1') !== cs.opacity) add(id, s, 'opacity', s.opacity || '1', cs.opacity, 'different opacity — an animation froze on another frame, or a different state')
    for (const w of ['before', 'after']) {
      const p = getComputedStyle(e, '::' + w), has = p.content && p.content !== 'none' && p.content !== 'normal'
      if (s[w] && !has) add(id, s, '::' + w, s[w].content, 'missing', '::' + w + ' lost — the pseudo-element rule did not carry over')
    }
    if (!near(r.width, s.w, Math.max(3, s.w * 0.03) + sb) || !near(r.height, s.h, Math.max(3, s.h * 0.03))) add(id, s, 'size', s.w + '×' + s.h, Math.round(r.width) + '×' + Math.round(r.height), 'different size — font, image or window width')
  }
  // причина → сколько; размер часто следствие другой причины — отдельно
  const byCause = {}
  for (const i of issues) { const k = i.cause.split(' — ')[0].split(' (')[0]; byCause[k] = (byCause[k] || 0) + 1 }
  const n = Object.keys(spec).length
  const out = { checked: n, issues, byCause, window: innerWidth + '×' + innerHeight }
  // почти нечего сверять: живая страница в момент снимка была пустой или скрытой — тишина тут не значит «всё хорошо»
  if (o.total !== undefined ? o.total < 10 : n < 10) out.warning = 'checked ' + n + ' elements — almost nothing was visible on the live page (empty, hidden, still loading?): open the stand and look'
  return out
}

module.exports = { pageLossTag, pageLossCheck }
