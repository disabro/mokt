// СГЕНЕРИРОВАНО tools/build-extension.js из ui.html — не править руками
// window.__irSnapshot(el) → { text, files, warnings, nodes }; window.__irZip(files) → Blob
(() => {
  // ── HTML → дамп. Рендер в скрытом iframe — это настоящий браузер: getComputedStyle и
  // getBoundingClientRect дают то, что видит пользователь, а не то, что написано в CSS.
  const WEIGHTS = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' }
  const INLINE = new Set(['B', 'I', 'STRONG', 'EM', 'SPAN', 'A', 'BR', 'U', 'S', 'SMALL', 'SUP', 'SUB', 'CODE', 'LABEL'])
  const r2 = (v) => Math.round(v * 100) / 100
  // расширение браузера подставляет сюда загрузчик картинок через фоновый скрипт: чужой домен
  // портит canvas (CORS), а фону с host_permissions CORS не мешает. В плагине — null
  let IR_FETCH = null
  // В окне плагина картинки с домена проекта качаем fetch'ем (CORS на сервере обязателен):
  // canvas с картинкой из iframe чужого домена браузер не отдаёт
  // Анимированная GIF в Figma — первым кадром, а он бывает пустым: конфетти flittis — 175 видимых
  // пикселей в кадре 0 и 24 000 к кадру 30. Запекаем самый заполненный кадр (по непрозрачным
  // пикселям на уменьшенной копии). Нет ImageDecoder или кадр один — null, дальше как было
  async function gifBestFrame(bytes) {
    if (typeof ImageDecoder === 'undefined' || !(bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46)) return null
    let dec = null
    try {
      dec = new ImageDecoder({ data: bytes, type: 'image/gif' })
      await dec.tracks.ready
      // число кадров GIF известно только после полного разбора
      await dec.completed
      const n = (dec.tracks.selectedTrack && dec.tracks.selectedTrack.frameCount) || 1
      if (n <= 1) return null
      const c = document.createElement('canvas'), s = document.createElement('canvas')
      let best = -1, bestFrame = 0
      for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 32))) {
        const { image } = await dec.decode({ frameIndex: i })
        s.width = 96; s.height = Math.max(1, Math.round(96 * image.displayHeight / image.displayWidth))
        const sc = s.getContext('2d', { willReadFrequently: true }); sc.clearRect(0, 0, s.width, s.height); sc.drawImage(image, 0, 0, s.width, s.height)
        const d = sc.getImageData(0, 0, s.width, s.height).data
        let score = 0; for (let p = 3; p < d.length; p += 4) if (d[p] > 20) score++
        if (score > best) { best = score; bestFrame = i }
        image.close()
      }
      const { image } = await dec.decode({ frameIndex: bestFrame })
      c.width = image.displayWidth; c.height = image.displayHeight; c.getContext('2d').drawImage(image, 0, 0); image.close()
      const png = await new Promise((res) => c.toBlob(res, 'image/png'))
      return png ? new Uint8Array(await png.arrayBuffer()) : null
    } catch (_e) { return null } finally { try { dec && dec.close() } catch (_e) { /* ignore */ } }
  }
  async function fetchAsPng(url) {
    const r = await fetch(url)
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const blob = await r.blob()
    const baked = await gifBestFrame(new Uint8Array(await blob.arrayBuffer()))
    if (baked) return baked
    let src
    try { src = await createImageBitmap(blob) } catch (_e) {
      const img = new Image(); img.src = URL.createObjectURL(blob); await img.decode(); src = img   // SVG картинкой
    }
    const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height
    const c = document.createElement('canvas'); c.width = Math.max(1, W); c.height = Math.max(1, H)
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height)
    const png = await new Promise((res) => c.toBlob(res, 'image/png'))
    return png ? new Uint8Array(await png.arrayBuffer()) : null
  }
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) IR_FETCH = fetchAsPng   // в расширении своя загрузка
  const px = (v) => r2(parseFloat(v) || 0)
  function cssColor(str) {
    const hx = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((str || '').trim())
    if (hx) { const h = hx[1].length === 3 ? hx[1].split('').map((c) => c + c).join('') : hx[1]; return '#' + h.toLowerCase() + ' ←raw' }
    const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s\/]+([\d.]+%?))?\s*\)/.exec(str || '')
    if (!m) return null
    let a = m[4] === undefined ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]))
    if (a <= 0) return null
    const hex = '#' + [m[1], m[2], m[3]].map((c) => (+c).toString(16).padStart(2, '0')).join('')
    return hex + (a < 1 ? ' @ ' + Math.round(a * 100) + '%' : '') + ' ←raw'
  }
  const ALIGN_MAIN = { 'flex-start': 'MIN', start: 'MIN', normal: 'MIN', center: 'CENTER', 'flex-end': 'MAX', end: 'MAX', 'space-between': 'SPACE_BETWEEN', 'space-around': 'SPACE_BETWEEN', 'space-evenly': 'SPACE_BETWEEN' }
  const ALIGN_CROSS = { 'flex-start': 'MIN', start: 'MIN', normal: 'MIN', stretch: 'MIN', center: 'CENTER', 'flex-end': 'MAX', end: 'MAX', baseline: 'BASELINE' }

  async function htmlToDump(html, width, base) {
    let doc = /<html[\s>]/i.test(html) ? html : '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0}</style></head><body>' + html + '</body></html>'
    // ширина окна рендера — из страницы, если она её знает: <meta name="figma-width" content="390">.
    // Медиазапросы и vw зависят от ширины, а ссылок через пробел может быть несколько — у каждой своя
    // (телефон 390 и десктоп 1440 за один заход). Поле «ширина» — для страниц без метки
    const fwTag = /<meta\b[^>]*\bname\s*=\s*["']?figma-width\b[^>]*>/i.exec(doc)
    const fwVal = fwTag && /\bcontent\s*=\s*["']?\s*(\d{2,5})/i.exec(fwTag[0])
    if (fwVal && +fwVal[1] >= 200 && +fwVal[1] <= 8000) width = +fwVal[1]
    // адрес страницы на сервере — из неё самой: <meta name="figma-base" content="https://…/стенд/figma.html">. Брошенный файл,
    // не связавшийся со ссылкой (имя «figma (1).html», в поле старая ссылка), иначе собирался без
    // адреса: все картинки — заглушки (flittis-registration, 06.10.2026)
    if (!base) {
      const fbTag = /<meta\b[^>]*\bname\s*=\s*["']?figma-base\b[^>]*>/i.exec(doc)
      const fbVal = fbTag && /\bcontent\s*=\s*["']([^"']+)["']/i.exec(fbTag[0])
      if (fbVal && /^https?:\/\//i.test(fbVal[1])) base = fbVal[1]
    }
    // своя CSP страницы-архива (бывает img-src 'self' data:, base-uri 'none') рассчитана на другой
    // адрес: в окне плагина она отрежет картинки и <base> — снимаем, рендер всё равно без скриптов
    if (base) doc = doc.replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, '')
    // страница с сервера: относительные адреса стилей и картинок — от её адреса
    if (base) doc = /<head[^>]*>/i.test(doc) ? doc.replace(/<head[^>]*>/i, (h) => h + '<base href="' + base.replace(/"/g, '&quot;') + '">') : '<base href="' + base.replace(/"/g, '&quot;') + '">' + doc
    const fr = document.createElement('iframe')
    fr.setAttribute('sandbox', 'allow-same-origin')
    fr.style.cssText = 'position:fixed;left:-100000px;top:0;width:' + width + 'px;height:4000px;border:0;visibility:hidden'
    document.body.appendChild(fr)
    await new Promise((res) => { fr.onload = res; fr.srcdoc = doc })
    await new Promise((res) => setTimeout(res, 60))
    const problems = base ? await settleFrame(fr.contentDocument) : []
    try {
      const d = fr.contentDocument, roots = [...d.querySelectorAll('[data-figma-root]')]
      if (!roots.length) { const one = await snapshot(d, fr.contentWindow); one.problems = problems; return one }
      // несколько размеченных блоков — дамп на каждый; имена файлов с префиксом, чтобы не пересеклись
      const all = []
      for (let i = 0; i < roots.length; i++) {
        const r = await snapshot(d, fr.contentWindow, roots[i], roots.length > 1 ? 'b' + (i + 1) + '-' : '')
        r.label = roots[i].getAttribute('data-figma-root') || ''
        all.push(r)
      }
      if (all.length === 1) { all[0].problems = problems; return all[0] }
      return { multi: all, problems }
    } finally { fr.remove() }
  }
  // шрифты и картинки с сервера грузятся дольше локальных — ждём, но не дольше 10 с
  async function settleFrame(d) {
    const imgs = [...d.images].filter((i) => !i.complete)
    for (const i of imgs) i.loading = 'eager'
    await Promise.race([
      Promise.all([d.fonts ? d.fonts.ready : null, ...imgs.map((i) => i.decode().catch(() => {}))]),
      new Promise((res) => setTimeout(res, 10000)),
    ])
    const rescued = await rescueStyles(d)
    return rescued.concat(await loadProblems(d))
  }
  // Листы стилей страницы с сервера — всегда текстом. postmatch, 09.10.2026: дамп в Times Italic и
  // кадр 4000 px, хотя <base> стоял. Применился ли <link> с другого адреса, изнутри не узнать
  // (правила чужого листа не читаются), а причин не примениться несколько: ответ не text/css
  // (Chrome такой лист отбрасывает), CSP окна плагина. Качаем сами и ставим <style> на место <link>,
  // адреса внутри — от адреса листа. Не скачался — <link> остаётся, причина — в замечаниях
  async function rescueStyles(d) {
    const notes = []
    let changed = false
    for (const l of [...d.querySelectorAll('link[rel~="stylesheet"][href]')].slice(0, 30)) {
      const href = l.href
      try {
        const r = await fetch(href, { cache: 'no-store' })
        if (!r.ok) { notes.push('styles ' + href + ' — server responded ' + r.status + ': the page will be built without them'); l.setAttribute('data-figma-rescued', ''); continue }
        const type = r.headers.get('content-type') || 'no type'
        const css = (await r.text()).replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (m0, q, u) => /^(data:|#)/.test(u) ? m0 : 'url("' + new URL(u, href).href + '")')
          .replace(/@import\s+(["'])([^"']+)\1/g, (m0, q, u) => '@import "' + new URL(u, href).href + '"')
        const st = d.createElement('style')
        if (l.media) st.media = l.media
        st.textContent = css
        l.replaceWith(st)
        changed = true
        if (!/text\/css/i.test(type)) notes.push('styles ' + href + ': the server sends them as “' + type + '”, which the browser does not apply — the plugin inlined them itself; fix the type on the server (text/css)')
      } catch (e) {
        // fetch упёрся в CORS или CSP окна — <link> мог и примениться, оставляем; без CORS у CSS проверить нельзя
        l.setAttribute('data-figma-rescued', '')
        let ok = false
        try { ok = !!(l.sheet && l.sheet.cssRules.length) } catch (_e) { ok = null }
        if (ok !== true) notes.push('styles ' + href + ' not downloaded (' + ((e && e.message) || e) + ')' + (ok === null ? ' — cannot tell whether they applied; if the dump is in Times, serve the CSS with CORS or inline it into the page' : ' — the page will be built without them'))
      }
    }
    if (changed) {
      if (d.fonts) await Promise.race([d.fonts.ready, new Promise((res) => setTimeout(res, 5000))])
      await new Promise((res) => setTimeout(res, 100))
    }
    return notes
  }
  // Что не загрузилось — по хостам. CSP окна плагина режет всё, чего нет в manifest
  // (стили, шрифты, картинки), а шрифтам и fetch ещё нужен CORS. Без стилей и шрифтов
  // размеры снимутся с запасных шрифтов — такую сборку лучше не делать вслепую
  async function loadProblems(d) {
    const bad = new Map()
    const add = (url, what) => { let h; try { h = new URL(url, d.baseURI).origin } catch (_e) { return } const e = bad.get(h) || { n: 0, what: new Set() }; e.n++; e.what.add(what); bad.set(h, e) }
    // у упавшего стиля Chrome всё равно отдаёт объект sheet — проверяем запросом: он упирается
    // в те же CSP и CORS, что и страница, и при ответе даёт код сервера
    for (const l of [...d.querySelectorAll('link[rel~="stylesheet"][href]:not([data-figma-rescued])')].slice(0, 20)) {
      try { const r = await fetch(l.href, { cache: 'force-cache' }); if (!r.ok) add(l.href, 'styles (HTTP ' + r.status + ')') }
      catch (_e) { add(l.href, 'styles') }
    }
    for (const i of d.images) { if (i.currentSrc && i.complete && !i.naturalWidth) add(i.currentSrc, 'images') }
    try { if (d.fonts) d.fonts.forEach((f) => { if (f.status === 'error') { const m = /url\(["']?([^"')]+)/.exec(f.src || ''); add(m ? m[1] : d.baseURI, 'font ' + f.family.replace(/["']/g, '')) } }) } catch (_e) { /* ignore */ }
    return [...bad].map(([h, e]) => {
      const what = [...e.what], onlyHttp = what.every((w) => /HTTP \d/.test(w))
      return h + ' — not loaded: ' + what.join(', ') + ' (' + e.n + '): ' + (onlyHttp
        ? 'the server responded but the files are missing — check that the upload is complete'
        : 'check that ' + h + ' is in manifest.json → networkAccess.devAllowedDomains, the files are uploaded and the server sends CORS')
    })
  }

  // pick — корень, выбранный пользователем (расширение); без него — единственный ребёнок body
  async function snapshot(d, w, pick, prefix) {
    const pre = prefix || ''
    const files = {}, warnings = [], ids = []
    let n = 0, svgN = 0, imgN = 0
    const alias = (real) => { ids.push('#' + (n + 1) + ' ' + real); return '#' + (++n) }
    const body = d.body
    const tops = [...body.children].filter((e) => !['SCRIPT', 'STYLE', 'LINK', 'META'].includes(e.tagName))
    const rootEl = pick || (tops.length === 1 ? tops[0] : body)
    const bodyBg = cssColor(w.getComputedStyle(body).backgroundColor)
    const nameOf = (el) => el.getAttribute('data-figma-name') || el.id || (el.classList && el.classList[0]) || el.tagName.toLowerCase()
    const isTexty = (el) => {
      if (!el.childNodes.length || pseudoModels.has(el)) return false
      // у flex и grid дети — отдельные блоки раскладки, а не куски одной строки
      // («Уровень 19» слева и «478 000 XP» справа в space-between слипались в одну)
      const disp = w.getComputedStyle(el).display
      if (/flex|grid/.test(disp) && el.children.length) return false
      let text = false
      for (const c of el.childNodes) {
        if (c.nodeType === 3) { if (c.textContent.trim()) text = true }
        else if (c.nodeType === 1) {
          if (!INLINE.has(c.tagName) || c.children.length) return false
          if (c.textContent.trim()) { text = true; continue }
          // строчный элемент без текста, но со своим размером — иконка (<i class="mp-ico">), а не
          // курсив: такой блок не текст, иначе иконка выпадает
          const rr = c.getBoundingClientRect()
          if (rr.width > 0 && rr.height > 0 && c.tagName !== 'BR') return false
        }
      }
      return text
    }
    // Части текста разного вида («Подписчик с » серым + дата светлой): текст и диапазоны [начало,
    // конец) с отличиями от основы. Основа — самый длинный кусок. Пробелы схлопываются как в браузере
    const textRuns = (el, cs0) => {
      const segs = []
      for (const c of el.childNodes) {
        if (c.nodeType === 3) segs.push({ text: c.textContent, cs: cs0 })
        else if (c.nodeType === 1) segs.push(c.tagName === 'BR' ? { text: '\n', cs: cs0 } : { text: c.textContent, cs: w.getComputedStyle(c) })
      }
      let out = ''
      const runs = []
      for (const sg of segs) {
        let t = sg.text === '\n' ? '\n' : sg.text.replace(/\s+/g, ' ')
        if ((out === '' || /[ \n]$/.test(out)) && t.startsWith(' ')) t = t.slice(1)
        runs.push({ start: out.length, end: out.length + t.length, cs: sg.cs })
        out += t
      }
      const text = out.replace(/\s+$/, '')
      const kept = runs.map((r) => ({ start: r.start, end: Math.min(r.end, text.length), cs: r.cs })).filter((r) => r.end > r.start)
      const look = (c) => [c.color, c.fontFamily, c.fontWeight, c.fontSize, c.fontStyle, c.textDecorationLine].join('|')
      if (new Set(kept.map((r) => look(r.cs))).size < 2) return null
      const base = kept.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a)).cs
      const font = (c) => fontOf(c).replace(/\/.*$/, '')
      const ranges = []
      for (const r of kept) {
        if (look(r.cs) === look(base)) continue
        const parts = []
        const c = cssColor(r.cs.color); if (c && c !== cssColor(base.color)) parts.push('color ' + c)
        if (font(r.cs) !== font(base)) parts.push('font ' + font(r.cs))
        const dec = /underline|line-through/.exec(r.cs.textDecorationLine || '')
        if (dec && !(base.textDecorationLine || '').includes(dec[0])) parts.push(dec[0] === 'underline' ? 'underline' : 'strikethrough')
        if (parts.length) ranges.push('[' + r.start + ', ' + r.end + ') · ' + parts.join(' · '))
      }
      return { text, base, ranges }
    }
    const fontOf = (cs) => {
      const fam = (cs.fontFamily.split(',')[0] || 'Inter').replace(/["']/g, '').trim()
      let style = WEIGHTS[Math.round(parseInt(cs.fontWeight) / 100) * 100] || 'Regular'
      if (cs.fontStyle === 'italic') style = style === 'Regular' ? 'Italic' : style + ' Italic'
      const lh = cs.lineHeight === 'normal' ? r2(parseFloat(cs.fontSize) * 1.2) + 'px (resolved from auto)' : px(cs.lineHeight) + 'px'
      return fam + ' ' + style + ' ' + px(cs.fontSize) + 'px/' + lh
    }

    // Картинка, вшитая в страницу (data:), — байтами прямо из адреса, без отрисовки: политика
    // безопасности окна Figma может не дать ей загрузиться, а JPEG так и останется JPEG
    function dataUriBytes(u) {
      const m = /^data:([^;,]*)((?:;[^;,]*)*),([\s\S]*)$/.exec(u)
      if (!m) return null
      try {
        if (/;base64/i.test(m[2])) { const bin = atob(m[3].replace(/\s+/g, '')); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b }
        return new TextEncoder().encode(decodeURIComponent(m[3]))
      } catch (_e) { return null }
    }
    const RASTER_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif' }
    async function imageBytes(img, name) {
      const src = img.currentSrc || img.src || (img.getAttribute && img.getAttribute('src')) || ''
      const dm = /^data:(image\/[a-z]+)/i.exec(src)
      if (dm && RASTER_EXT[dm[1].toLowerCase()]) {
        const b = dataUriBytes(src)
        const baked = b && b.length ? await gifBestFrame(b) : null
        if (baked) { files[name + '.png'] = { bytes: baked }; return true }
        if (b && b.length) { files[name + '.' + RASTER_EXT[dm[1].toLowerCase()]] = { bytes: b }; return true }
      }
      // GIF по адресу — сразу качаем и запекаем кадр: canvas нарисовал бы тот кадр, что идёт сейчас
      if (IR_FETCH && /\.gif(?:[?#]|$)/i.test(src)) {
        try { const bytes = await IR_FETCH(src); if (bytes) { files[name + '.png'] = { bytes }; return true } } catch (_e) { /* ниже — обычный путь */ }
      }
      try {
        // не загрузилась — не рисуем пустой холст 1×1, а идём качать или в замечания
        if (!img.naturalWidth) throw new Error('image did not load')
        const c = document.createElement('canvas')
        const k = Math.min(1, 4096 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))   // лимит createImage — 4096
        c.width = Math.max(1, Math.round((img.naturalWidth || 1) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 1) * k))
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
        const blob = await new Promise((res) => c.toBlob(res, 'image/png'))
        if (!blob) throw new Error('empty')
        files[name + '.png'] = { bytes: new Uint8Array(await blob.arrayBuffer()) }
        return true
      } catch (e) {
        if (IR_FETCH && src) {
          try { const bytes = await IR_FETCH(src); if (bytes) { files[name + '.png'] = { bytes }; return true } } catch (_e) {}
        }
        warnings.push('image ' + src.slice(0, 60) + ' could not be read (external address or CORS) — placeholder'); return false
      }
    }
    // SVG, раскрашенный из CSS (fill: currentColor, классы), вне страницы теряет цвет:
    // вычисленные fill/stroke переносим в атрибуты копии
    const PAINTED = new Set(['path', 'circle', 'rect', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'use'])
    const SVG_DEFAULT = { stroke: 'none', 'stroke-width': '1', 'fill-opacity': '1', 'stroke-opacity': '1', opacity: '1', 'fill-rule': 'nonzero', 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter' }
    function svgWithPaint(el) {
      const copy = el.cloneNode(true)
      const src = [el, ...el.querySelectorAll('*')], dst = [copy, ...copy.querySelectorAll('*')]
      for (let i = 0; i < src.length; i++) {
        if (!PAINTED.has(src[i].tagName.toLowerCase())) continue
        const cs = w.getComputedStyle(src[i])
        for (const k of ['fill', 'stroke', 'stroke-width', 'fill-opacity', 'stroke-opacity', 'opacity', 'fill-rule', 'stroke-linecap', 'stroke-linejoin']) {
          const v = cs.getPropertyValue(k).replace(/^([\d.]+)px$/, '$1')
          if (!v || /^url\(/.test(v) || SVG_DEFAULT[k] === v) continue
          dst[i].setAttribute(k, v)
        }
      }
      // currentColor на корне и группах (fill="none" stroke="currentColor") — тоже цветом элемента
      for (let i = 0; i < src.length; i++) for (const k of ['fill', 'stroke', 'color']) {
        if (/^currentcolor$/i.test(dst[i].getAttribute(k) || '')) dst[i].setAttribute(k, w.getComputedStyle(src[i]).color)
      }
      const rr = el.getBoundingClientRect()
      if (!copy.getAttribute('width')) copy.setAttribute('width', Math.round(rr.width))
      if (!copy.getAttribute('height')) copy.setAttribute('height', Math.round(rr.height))
      if (!copy.getAttribute('xmlns')) copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      for (const n of [copy, ...copy.querySelectorAll('*')]) for (const a of [...n.attributes]) if (a.name.startsWith('data-figma-')) n.removeAttribute(a.name)
      return copy.outerHTML
    }

    // SVG из data-URI или по адресу — текстом (для маски-иконки и <img src="….svg">)
    async function svgText(u) {
      try {
        if (/^data:image\/svg\+xml/i.test(u)) {
          const i = u.indexOf(','), meta = u.slice(0, i), body = u.slice(i + 1)
          if (/;base64/i.test(meta)) return decodeURIComponent(escape(atob(body.replace(/\s+/g, ''))))
          // «100%» в незакодированном SVG ломает decodeURIComponent — одиночный % экранируем
          try { return decodeURIComponent(body) } catch (_e) { return decodeURIComponent(body.replace(/%(?![0-9a-f]{2})/gi, '%25')) }
        }
        if (/\.svg(?:[?#]|$)/i.test(u)) { const r = await fetch(u); if (r.ok) return await r.text() }
      } catch (_e) { /* ниже — null */ }
      return null
    }
    // адрес из url(…) вычисленного стиля целиком: data:-SVG внутри несёт кавычки и скобки
    // (fill='rgb(…)'), прежний разбор обрывался на первой — маска не читалась, иконка шла цветным квадратом
    function cssUrl(v) {
      const m = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)\s]*))\s*\)/.exec(v || '')
      if (!m) return null
      return (m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]).replace(/\\(.)/g, '$1')
    }
    // иконка = цветной блок, обрезанный CSS-маской по SVG: в Figma — сам SVG, перекрашенный в цвет блока.
    // Внутренние <mask>, <clipPath> и градиенты не трогаем — там важна яркость, а не цвет
    // currentColor в SVG-файле (<img src="….svg">, файл архива): импорт Figma делает из него «нет
    // заливки / обводки» — иконка невидима (K/D у profile-page). Подставляем цвет, который у элемента
    // прозрачность цвета из getComputedStyle: rgb() — 1, rgba(…, a) — a, transparent — 0
    function alphaOf(c) {
      if (!c || c === 'transparent') return 0
      const m = /rgba\([^)]*,\s*([\d.]+)\s*\)$/.exec(c) || /\/\s*([\d.]+)\s*\)$/.exec(c)
      return m ? parseFloat(m[1]) : 1
    }
    function withCurrent(text, css) {
      if (!/currentcolor/i.test(text)) return text
      const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(css || '')
      const hex = m ? '#' + [m[1], m[2], m[3]].map((c) => (+c).toString(16).padStart(2, '0')).join('') : '#000000'
      return text.replace(/currentcolor/gi, hex)
    }
    function recolorSvg(text, css) {
      const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s\/]+([\d.]+%?))?/.exec(css || '')
      if (!m) return text
      const hex = '#' + [m[1], m[2], m[3]].map((c) => (+c).toString(16).padStart(2, '0')).join('')
      const a = m[4] === undefined ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]))
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement
      if (!svg || svg.nodeName.toLowerCase() !== 'svg') return text
      // fill у корня — только если он не «none»: иначе контурная иконка (кружок обводкой)
      // заливалась целиком и превращалась в сплошную точку
      const rootFill = svg.getAttribute('fill')
      if (rootFill !== 'none') svg.setAttribute('fill', hex)
      const rootStroke = svg.getAttribute('stroke')
      if (rootStroke && rootStroke !== 'none') svg.setAttribute('stroke', hex)
      if (a < 1) svg.setAttribute('opacity', String(a))
      for (const n of svg.querySelectorAll('path, circle, rect, ellipse, polygon, polyline, line, text, use, g')) {
        if (n.closest('mask, clipPath, pattern, linearGradient, radialGradient, defs, symbol')) continue
        for (const k of ['fill', 'stroke']) {
          const v = n.getAttribute(k)
          if (v && v !== 'none' && !/^url\(/.test(v)) n.setAttribute(k, hex)
        }
        const st = n.getAttribute('style')
        if (st) n.setAttribute('style', st.replace(/(fill|stroke)\s*:\s*(?!none|url)[^;]+/g, '$1:' + hex))
      }
      return new XMLSerializer().serializeToString(svg)
    }
    // Отражение из CSS (scaleX(-1), scaleY(-1)): у SVG запекаем в сам файл — Figma получит уже
    // отражённый рисунок. Поворот берёт rotation; здесь только чистые отражения
    function flipOf(cs) {
      const m = /matrix\(([-\d.e]+),\s*([-\d.e]+),\s*([-\d.e]+),\s*([-\d.e]+)/.exec(cs.transform || '')
      if (!m) return null
      const a = +m[1], b = +m[2], c = +m[3], dd = +m[4]
      if (Math.abs(b) > 1e-3 || Math.abs(c) > 1e-3) return null
      if (a < 0 && dd < 0) return null   // rotate(180deg): поворот, а не отражение — ляжет rotation
      return a < 0 || dd < 0 ? { x: a < 0, y: dd < 0 } : null
    }
    function flipSvg(text, f) {
      if (!f) return text
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement
      if (!svg || svg.nodeName.toLowerCase() !== 'svg') return text
      let vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number)
      if (vb.length !== 4 || vb.some(isNaN)) vb = [0, 0, parseFloat(svg.getAttribute('width')) || 0, parseFloat(svg.getAttribute('height')) || 0]
      const g = doc.createElementNS('http://www.w3.org/2000/svg', 'g')
      const tx = f.x ? 2 * vb[0] + vb[2] : 0, ty = f.y ? 2 * vb[1] + vb[3] : 0
      g.setAttribute('transform', 'translate(' + tx + ' ' + ty + ') scale(' + (f.x ? -1 : 1) + ' ' + (f.y ? -1 : 1) + ')')
      for (const n of [...svg.childNodes]) { if (n.nodeType === 1 && /^(defs|style|title|desc)$/i.test(n.nodeName)) continue; g.appendChild(n) }
      svg.appendChild(g)
      return new XMLSerializer().serializeToString(svg)
    }
    // архиваторы страниц кладут в src прозрачную SVG-заглушку, а настоящую картинку — фоном того же <img>
    // (background-image: var(--sf-img-N)). Видно фон — его и берём
    function isPlaceholderSvg(text) {
      return text.length < 400 && !/<(path|circle|ellipse|polygon|polyline|line|image|text|use)\b/i.test(text.replace(/<rect[^>]*fill-opacity=["']?0["']?[^>]*>/gi, ''))
        && !/<rect(?![^>]*fill-opacity=["']?0)/i.test(text)
    }

    // Отпечаток геометрии SVG: контуры, фигуры и viewBox, без форматирования и цветов. Одинаков у
    // файла архива и у той же картинки, вшитой в карточку, — по нему иконка карточки становится
    // инстансом компонента из архива
    function svgKey(text) {
      try {
        const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), svg = doc.documentElement
        if (!svg || svg.nodeName.toLowerCase() !== 'svg') return null
        const parts = [(svg.getAttribute('viewBox') || '').trim().replace(/[\s,]+/g, ' ')]
        for (const n of svg.querySelectorAll('path, circle, ellipse, rect, polygon, polyline, line')) {
          const g = ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'points', 'x1', 'y1', 'x2', 'y2'].map((k) => n.getAttribute(k) || '').join(',')
          parts.push(n.nodeName + ':' + g.replace(/\s+/g, ' ').trim())
        }
        if (parts.length < 2) return null
        const str = parts.join('|')
        let h1 = 0x811c9dc5, h2 = 0x01000193
        for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ c ^ (i & 255), 2246822519) >>> 0 }
        return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
      } catch (_e) { return null }
    }

    // CSS-градиент фона → заливка Figma «GRADIENT_LINEAR 90° · #a (0%) > #b (100%)»; не разобран — null
    // Фон из нескольких слоёв («linear-gradient(…), none», градиент поверх картинки) — берём первый
    // слой-градиент целиком, по скобкам. Раньше разбор ждал градиент в конце строки и такие фоны
    // молча терял (вуаль закрытого хайлайта на profile-page)
    function gradSpec(bgi) {
      const at = (bgi || '').search(/(linear|radial)-gradient\(/)
      if (at < 0) return null
      let depth = 0, end = -1
      for (let i = bgi.indexOf('(', at); i < bgi.length; i++) { if (bgi[i] === '(') depth++; else if (bgi[i] === ')' && --depth === 0) { end = i; break } }
      if (end < 0) return null
      const gm = /^(linear|radial)-gradient\(([^]*)\)$/.exec(bgi.slice(at, end + 1))
      if (!gm) return null
      // CSS: угол от «вверх» по часовой; у Figma угла нет, есть матрица — её считает плагин при сборке
      const TO_DEG = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270, 'to top right': 45, 'to bottom right': 135, 'to bottom left': 225, 'to top left': 315 }
      let body = gm[2], angle = 180
      const head = body.split(',')[0].trim()
      const dm = /^(-?[\d.]+)deg$/.exec(head)
      if (dm) { angle = parseFloat(dm[1]); body = body.slice(body.indexOf(',') + 1) }
      else if (TO_DEG[head] !== undefined) { angle = TO_DEG[head]; body = body.slice(body.indexOf(',') + 1) }
      else if (/^(circle|ellipse|closest|farthest|at )/.test(head)) { body = body.slice(body.indexOf(',') + 1) }
      const raw = [...body.matchAll(/(rgba?\([^)]*\)|#[0-9a-f]{3,8})\s*(-?[\d.]+%)?/gi)]
      const stops = raw.map((sm, i) => {
        // cssColor отбрасывает полностью прозрачный цвет; стоп «в прозрачность» нужен градиенту
        let c = cssColor(sm[1])
        if (!c) { const z = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(sm[1]); if (!z) return null; c = '#' + [z[1], z[2], z[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('') + ' @ 0%' }
        const hex = c.split(' ')[0]
        const am = /@ (\d+)%/.exec(c)
        const pos = sm[2] !== undefined ? Math.max(0, Math.min(100, Math.round(parseFloat(sm[2])))) : Math.round(i / Math.max(1, raw.length - 1) * 100)
        return hex + (am ? ' @ ' + am[1] + '%' : '') + ' (' + pos + '%)'
      }).filter(Boolean)
      return stops.length >= 2 ? (gm[1] === 'radial' ? 'GRADIENT_RADIAL' : 'GRADIENT_LINEAR ' + r2(angle) + '°') + ' · ' + stops.join(' > ') : null
    }

    // text-shadow: первая тень — DROP_SHADOW слоя текста (в Figma тень текста рисуется по глифам)
    function textShadow(cs) {
      const v = cs.textShadow
      if (!v || v === 'none') return null
      const first = v.split(/,(?![^(]*\))/)[0]
      const col = (first.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}/i) || ['rgb(0, 0, 0)'])[0]
      const nums = first.replace(col, '').match(/-?[\d.]+px/g) || []
      const c = cssColor(col) || '#000000'
      const hex = c.split(' ')[0], op = /@ (\d+)%/.test(c) ? /@ (\d+)%/.exec(c)[1] : '100'
      return 'DROP_SHADOW r=' + px(nums[2] || 0) + ' offset=(' + px(nums[0] || 0) + ',' + px(nums[1] || 0) + ') spread=0 color=' + hex + '@' + op + '%'
    }

    // data-figma-component="Имя": узел станет компонентом (строка asComponent в дампе). Обёртка над
    // разбором: у walk много выходов, метка нужна у всех
    // ---- CSS grid → сетка Figma (layoutMode GRID; поведение проверено агентом Figma 05.10.2026)
    // Дорожки: вычисленные px — точный снимок; fr из авторского CSS — FLEX, если Figma поделит
    // свободное место так же, как браузер (иначе minmax/auto всё перекроили — тогда px).
    // auto/min-content — пока px: HUG Figma и auto CSS считают по-разному (у auto растягиваются дети)
    const pxList = (v) => String(v || '').replace(/\[[^\]]*\]/g, ' ').trim().split(/\s+/).filter((t) => /px$/.test(t)).map(parseFloat)
    function authoredValue(el, prop) {
      const own = el.style && el.style.getPropertyValue(prop); if (own) return own
      let best = null
      const visit = (rules) => {
        for (const ru of rules) {
          if (ru.selectorText !== undefined) { try { if (el.matches(ru.selectorText)) { const v = ru.style.getPropertyValue(prop); if (v) best = v } } catch (_e) { /* ignore */ } }
          else if (ru.cssRules && (!ru.media || w.matchMedia(ru.media.mediaText).matches)) visit(ru.cssRules)
        }
      }
      for (const sh of d.styleSheets) { try { visit(sh.cssRules) } catch (_e) { /* чужой домен */ } }
      return best
    }
    function trackKinds(text) {
      if (!text || /var\(|auto-fill|auto-fit|subgrid|masonry/.test(text)) return null
      const toks = []; let depth = 0, cur = ''
      for (const ch of text.replace(/\[[^\]]*\]/g, ' ')) {
        if (ch === '(') depth++
        if (ch === ')') depth--
        if (/\s/.test(ch) && !depth) { if (cur) toks.push(cur); cur = '' } else cur += ch
      }
      if (cur) toks.push(cur)
      const out = []
      for (const t of toks) {
        const rp = /^repeat\(\s*(\d+)\s*,\s*(.+)\)$/.exec(t)
        if (rp) { const inner = trackKinds(rp[2]); if (!inner) return null; for (let i = 0; i < +rp[1]; i++) out.push(...inner); continue }
        const fr = /^([\d.]+)fr$/.exec(t) || /^minmax\(.+,\s*([\d.]+)fr\s*\)$/.exec(t)
        out.push(fr ? { type: 'FLEX', value: +fr[1] } : { type: 'FIXED' })
      }
      return out
    }
    // одна ось: px из браузера + виды из CSS → «200 1fr 1fr»; FLEX проверяется пересчётом Figma
    function gridAxis(el, cs, prop, autoProp, sizes, content, gap, name, axis) {
      let kinds = trackKinds(authoredValue(el, prop))
      if (kinds && kinds.length > sizes.length) kinds = null
      if (kinds) { const extra = trackKinds(cs[autoProp]) || [{ type: 'FIXED' }]; while (kinds.length < sizes.length) kinds.push(extra[0]) }
      if (!kinds) kinds = sizes.map(() => ({ type: 'FIXED' }))
      const flex = kinds.map((k, i) => k.type === 'FLEX' ? i : -1).filter((i) => i >= 0)
      if (flex.length) {
        const fixed = sizes.reduce((a, v, i) => a + (kinds[i].type === 'FLEX' ? 0 : v), 0)
        const free = content - fixed - gap * (sizes.length - 1), sum = flex.reduce((a, i) => a + kinds[i].value, 0)
        const ok = free > 0 && flex.every((i) => Math.abs(free * kinds[i].value / sum - sizes[i]) <= 1)
        if (!ok) { warnings.push('“' + name + '”: the browser laid out ' + axis + ' fr differently from Figma (minmax, auto or content) — taken in px'); flex.forEach((i) => { kinds[i] = { type: 'FIXED' } }) }
      }
      return kinds.map((k, i) => k.type === 'FLEX' ? r2(k.value) + 'fr' : String(r2(sizes[i])))
    }
    // ячейка ребёнка по геометрии: начало — дорожка, где лежит левый/верхний край; span — из CSS
    // («span 2» или номера линий), иначе по правому/нижнему краю. Растянут на область — FILL
    function gridCell(el, rect, g) {
      const ccs = w.getComputedStyle(el)
      const axis = (lo, hi, starts, sizes, gap, endProp, startProp) => {
        let i = 0
        while (i < sizes.length - 1 && lo >= starts[i] + sizes[i] + gap / 2 - 0.5) i++
        let span = 0
        const se = /span (\d+)/.exec(ccs[endProp]) || /span (\d+)/.exec(ccs[startProp])
        if (se) span = +se[1]
        else if (/^-?\d+$/.test(ccs[startProp]) && /^-?\d+$/.test(ccs[endProp]) && +ccs[endProp] > +ccs[startProp]) span = +ccs[endProp] - +ccs[startProp]
        if (!span) { let j = i; while (j < sizes.length - 1 && hi - 0.5 > starts[j] + sizes[j] + gap / 2) j++; span = j - i + 1 }
        span = Math.max(1, Math.min(span, sizes.length - i))
        const a0 = starts[i], a1 = starts[i + span - 1] + sizes[i + span - 1]
        const len = hi - lo, area = a1 - a0, off = lo - a0
        const al = Math.abs(len - area) <= 1 ? 'FILL' : Math.abs(off) <= 1 ? 'MIN' : Math.abs(off - (area - len) / 2) <= 1 ? 'CENTER' : Math.abs(off - (area - len)) <= 1 ? 'MAX' : 'MIN'
        return { i, span, al }
      }
      const c = axis(rect.left, rect.left + rect.width, g.colStarts, g.cols, g.gapC, 'gridColumnEnd', 'gridColumnStart')
      const r = axis(rect.top, rect.top + rect.height, g.rowStarts, g.rows, g.gapR, 'gridRowEnd', 'gridRowStart')
      return { row: r.i, col: c.i, rs: r.span, cs: c.span, h: c.al, v: r.al }
    }

    // Прямоугольник Range — высота букв (у Roboto 11px это 13), а слой текста в Figma — строки по
    // line-height (24). Без поправки текст в кнопке высотой 24 съезжал на 6 px вниз
    function lineBox(tr, cs) {
      const L = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2
      if (!L) return { top: tr.top, h: Math.round(tr.height) }
      // n строк: (n−1)·L + высота букв; line-height меньше букв — оставляем как есть
      const n = Math.max(1, Math.round(tr.height / L + 0.4)), h = n * L
      if (h < tr.height) return { top: tr.top, h: Math.round(tr.height) }
      return { top: tr.top - (h - tr.height) / 2, h: Math.round(h) }
    }
    async function walk(el, parentRect, parentFlex) {
      const m = await walkNode(el, parentRect, parentFlex)
      if (m) {
        const ecs = w.getComputedStyle(el)
        const pos = ecs.position
        // вне потока — в auto-layout absolute в любой ветке (раньше только у фреймов: <img> слоя
        // --layer вставал в раскладку и сдвигал соседей)
        if ((pos === 'absolute' || pos === 'fixed') && parentFlex && !m.props.some((p) => p[0] === 'absolute')) {
          if (!m.props.some((p) => p[0] === 'position')) { const er = el.getBoundingClientRect(); m.props.push(['position', '(' + Math.round(er.left - parentRect.left) + ', ' + Math.round(er.top - parentRect.top) + ')']) }
          m.props.push(['absolute', 'true'])
        }
        // поворот у иконок и картинок (их ветки выходят раньше общего): связь с компонентом по рисунку
        // остаётся, поворот ложится на инстанс
        const tm = /matrix\(([-\d.e]+),\s*([-\d.e]+)/.exec(ecs.transform)
        const deg = tm ? r2(Math.atan2(+tm[2], +tm[1]) * 180 / Math.PI) : 0
        if (Math.abs(deg) >= 0.5 && !flipOf(ecs) && !m.props.some((p) => p[0] === 'rotation')) m.props.push(['rotation', r2(-deg) + '°'])
        // Figma ставит x, y повёрнутого слоя в его повёрнутый левый верхний угол, а не в угол бокса
        const ri = m.props.findIndex((p) => p[0] === 'rotation'), pi = m.props.findIndex((p) => p[0] === 'position')
        if (ri >= 0 && pi >= 0) {
          const th = -parseFloat(m.props[ri][1]) * Math.PI / 180, er = el.getBoundingClientRect()
          const cx = er.left + er.width / 2 - parentRect.left, cy = er.top + er.height / 2 - parentRect.top
          const ox = cx + (-m.w / 2) * Math.cos(th) - (-m.h / 2) * Math.sin(th), oy = cy + (-m.w / 2) * Math.sin(th) + (-m.h / 2) * Math.cos(th)
          m.props[pi] = ['position', '(' + Math.round(ox) + ', ' + Math.round(oy) + ')']
        }
        // filter: drop-shadow — та же тень, что box-shadow, только по форме содержимого
        for (const ds of (ecs.filter || '').matchAll(/drop-shadow\(\s*(rgba?\([^)]*\)|#[0-9a-f]{3,8})?\s*(-?[\d.]+)px\s+(-?[\d.]+)px(?:\s+([\d.]+)px)?\s*(rgba?\([^)]*\)|#[0-9a-f]{3,8})?\s*\)/gi)) {
          const sc = cssColor(ds[1] || ds[5] || ecs.color)
          if (!sc) continue
          const op = /@ (\d+)%/.exec(sc)
          m.props.push(['effect', 'DROP_SHADOW r=' + px(ds[4] || 0) + ' offset=(' + px(ds[2]) + ',' + px(ds[3]) + ') color=' + sc.split(' ')[0] + '@' + (op ? op[1] : '100') + '%'])
        }
        // порядок слоёв по z-index: отрицательный — под потоком, позиционированный — над, больше — выше
        const zi = ecs.zIndex === 'auto' ? null : parseInt(ecs.zIndex)
        const positioned = pos !== 'static' || (parentFlex && zi !== null)
        m._z = !positioned ? 0 : zi === null || zi === 0 ? 0.5 : zi < 0 ? zi - 1e6 : 1 + zi
        m._zset = zi !== null && zi !== 0
        m._abs = m.props.some((p) => p[0] === 'absolute') || (!parentFlex && (pos === 'absolute' || pos === 'fixed'))
      }
      // ребёнок сетки: ячейка, span, выравнивание; растянутый на область — FILL по этой оси
      if (m && parentFlex && parentFlex.grid && !m.props.some((p) => p[0] === 'absolute')) {
        const ecs = w.getComputedStyle(el)
        if (ecs.position !== 'absolute' && ecs.position !== 'fixed') {
          const c = gridCell(el, el.getBoundingClientRect(), parentFlex.grid)
          const cells = parentFlex.grid.taken
          let clash = false
          for (let a = c.row; a < c.row + c.rs; a++) for (let b = c.col; b < c.col + c.cs; b++) { if (cells.has(a + ':' + b)) clash = true }
          if (clash) {
            // две области в одной ячейке Figma запрещает — наложение остаётся абсолютным слоем
            warnings.push('“' + m.name + '”: cell ' + (c.row + 1) + '/' + (c.col + 1) + ' is already taken — placed on top as an absolute layer')
            const er = el.getBoundingClientRect()
            m.props = m.props.filter((p) => p[0] !== 'position')
            m.props.push(['position', '(' + Math.round(er.left - parentRect.left) + ', ' + Math.round(er.top - parentRect.top) + ')'], ['absolute', 'true'])
          } else {
            for (let a = c.row; a < c.row + c.rs; a++) for (let b = c.col; b < c.col + c.cs; b++) cells.add(a + ':' + b)
            const parts = ['row ' + (c.row + 1), 'col ' + (c.col + 1)]
            if (c.rs > 1) parts.push('rowspan ' + c.rs)
            if (c.cs > 1) parts.push('colspan ' + c.cs)
            const ah = c.h === 'FILL' ? 'AUTO' : c.h, av = c.v === 'FILL' ? 'AUTO' : c.v
            // по растянутой оси — AUTO (размер задаёт FILL)
            if (ah !== 'AUTO' || av !== 'AUTO') parts.push('align ' + ah + '/' + av)
            m.props.push(['cell', parts.join(' · ')])
            const si = m.props.findIndex((p) => p[0] === 'sizing')
            const cur = si >= 0 ? String(m.props[si][1]).split(' × ') : ['FIXED', 'FIXED']
            if (c.h === 'FILL') cur[0] = 'FILL'
            if (c.v === 'FILL' && m.type !== 'TEXT') cur[1] = 'FILL'
            if (si >= 0) m.props[si] = ['sizing', cur.join(' × ')]; else m.props.push(['sizing', cur.join(' × ')])
          }
        }
      }
      if (m && el.hasAttribute && el.hasAttribute('data-figma-component')) {
        const nm = el.getAttribute('data-figma-component'); if (nm) m.name = nm
        m.props.push(['asComponent', 'true'])
      }
      // data-figma-instance-of="profile/mini-profile/action" + data-figma-variant="State=Default": элемент карточки
      // собирается инстансом этого варианта набора; поддерево остаётся — из него правки подписи и иконки
      if (m && el.hasAttribute && el.hasAttribute('data-figma-instance-of')) {
        m.props.push(['instanceOf', el.getAttribute('data-figma-instance-of')])
        if (el.getAttribute('data-figma-variant')) m.props.push(['variant', el.getAttribute('data-figma-variant')])
      }
      // data-figma-set="profile/badges/levels": набор вариантов; дети с data-figma-component="Level=19" — варианты
      if (m && el.hasAttribute && el.hasAttribute('data-figma-set')) {
        m.type = 'COMPONENT_SET'
        const nm = el.getAttribute('data-figma-set'); if (nm) m.name = nm
      }
      return m
    }
    // CSS outline (кольцо подписки вокруг аватара: 2 px через зазор 2) — отдельным слоем рядом
    // с элементом, а не внутри: аватар обрезает своё содержимое по кругу, кольцо внутри пропало бы.
    // У обводки Figma нет отступа, поэтому слой больше элемента на ширину и отступ с каждой стороны
    function outlineRing(c, parentRect, parentFlex) {
      const cs = w.getComputedStyle(c)
      const ow = px(cs.outlineWidth), oo = px(cs.outlineOffset)
      if (!ow || cs.outlineStyle === 'none') return null
      const col = cssColor(cs.outlineColor)
      if (!col) return null
      const cr = c.getBoundingClientRect(), grow = ow + oo
      const ring = { type: 'FRAME', name: 'Обводка', alias: alias('html:outline'), w: Math.round(cr.width + 2 * grow), h: Math.round(cr.height + 2 * grow), props: [], children: [] }
      ring.props.push(['position', '(' + Math.round(cr.left - parentRect.left - grow) + ', ' + Math.round(cr.top - parentRect.top - grow) + ')'])
      if (parentFlex) ring.props.push(['absolute', 'true'])
      const rr = cs.borderTopLeftRadius
      const rad = /%$/.test(rr) && parseFloat(rr) >= 50 ? Math.max(ring.w, ring.h) / 2 : (px(rr) ? px(rr) + grow : 0)
      if (rad) ring.props.push(['radius', r2(rad)])
      ring.props.push(['stroke', col + ' w=' + ow + ' INSIDE'])
      return ring
    }

    // модель ноды: { type, name, alias, w, h, props: [[k, v]], children }
    async function walkNode(el, parentRect, parentFlex) {
      const cs = w.getComputedStyle(el)
      if (cs.display === 'none' || ['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName)) return null
      // служебное на странице проекта (переключатели состояний, дебаг) — не переносим
      if (el.hasAttribute('data-figma-skip')) return null
      let r = el.getBoundingClientRect()
      if (r.width === 0 && r.height === 0 && el.tagName !== 'BR') return null
      // у повёрнутого элемента getBoundingClientRect — описанный прямоугольник; берём layout-бокс,
      // а положение восстанавливаем от центра: центр AABB и центр бокса совпадают
      const tm0 = /matrix\(([-\d.e]+),\s*([-\d.e]+)/.exec(cs.transform)
      const rotated = tm0 && Math.abs(Math.atan2(+tm0[2], +tm0[1])) > 0.005
      const ow = el.offsetWidth || (el.tagName === 'svg' ? parseFloat(cs.width) : 0), oh = el.offsetHeight || (el.tagName === 'svg' ? parseFloat(cs.height) : 0)
      if (rotated && ow) {
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2
        r = { left: cx - ow / 2, top: cy - oh / 2, width: ow, height: oh }
      }
      // data-figma-node — id узла в этом файле; data-figma-key — ключ компонента или набора из
      // библиотеки (Elements 2026): в IDS пишется «lib key …», сборщик импортирует по ключу
      const figmaKey = el.getAttribute('data-figma-key')
      const figmaId = el.getAttribute('data-figma-node') || (figmaKey ? 'lib key ' + figmaKey : null)
      // data-figma-image="stripes.png": блок переносится картинкой — заготовленным файлом проекта
      const asImage = el.getAttribute('data-figma-image')
      if (asImage) {
        const m = { type: 'RECTANGLE', name: nameOf(el), alias: alias('html:' + el.tagName.toLowerCase() + '[data-figma-image]'), w: Math.round(r.width), h: Math.round(r.height), props: [], children: [] }
        const x = Math.round(r.left - parentRect.left), y = Math.round(r.top - parentRect.top)
        const absI = cs.position === 'absolute' || cs.position === 'fixed'
        if (!parentFlex || absI) m.props.push(['position', '(' + x + ', ' + y + ')'])
        // слой поверх фона (--layer у figma-page.py) внутри auto-layout — вне потока, иначе сдвинет соседей
        if (absI && parentFlex) m.props.push(['absolute', 'true'])
        const uniq = pre + asImage.split('/').pop().replace(/\.[a-z0-9]+$/i, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 40)
        let ok = false, why = IR_FETCH ? 'empty response' : 'no loader'
        const full = new URL(asImage, d.baseURI).href
        try { const bytes = IR_FETCH && await IR_FETCH(full); if (bytes) { files[uniq + '.png'] = { bytes }; ok = true } } catch (e) { why = (e && e.message) || String(e) }
        // <img data-figma-image> — у него своя загруженная картинка: берём её
        if (!ok && el.tagName === 'IMG' && el.naturalWidth) ok = await imageBytes(el, uniq)
        if (!ok) warnings.push('“' + m.name + '”: data-figma-image not downloaded — ' + full + ' (' + why + '); grey placeholder in Figma')
        m.props.push(['fill', 'IMAGE (scaleMode: FILL)' + (ok ? ' · asset ' + uniq : '')], ['sizing', 'FIXED × FIXED'])
        const rad = px(cs.borderTopLeftRadius); if (rad) m.props.push(['radius', rad])
        if (cs.opacity !== '1') m.props.push(['opacity', Math.round(parseFloat(cs.opacity) * 100) + '%'])
        return m
      }
      const m = { type: 'FRAME', name: nameOf(el), alias: alias(figmaId || (el.tagName === 'FIGMA-PSEUDO' ? 'html:' + el.getAttribute('data-figma-name') : 'html:' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList[0] ? '.' + el.classList[0] : ''))), w: Math.round(r.width), h: Math.round(r.height), props: [], children: [] }
      const P = (k, v) => m.props.push([k, v])
      const x = Math.round(r.left - parentRect.left), y = Math.round(r.top - parentRect.top)
      const abs = cs.position === 'absolute' || cs.position === 'fixed'
      if (!parentFlex || abs) P('position', '(' + x + ', ' + y + ')')

      // отражённый блок с содержимым Figma не повторит (у SVG и картинок — свои ветки ниже)
      if (flipOf(cs) && el.children.length && el.tagName.toLowerCase() !== 'svg') warnings.push('“' + m.name + '”: block is flipped (scaleX/scaleY −1) — it arrives unflipped in Figma; flip the layer by hand or do the flip in SVG')

      // CSS-маска: иконка без детей — вектором из SVG маски; маска на блоке с содержимым в Figma
      // не переносится — замечание (figma-page.py --bake запекает такой блок картинкой)
      const maskImg = cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : (cs.webkitMaskImage && cs.webkitMaskImage !== 'none' ? cs.webkitMaskImage : '')
      if (maskImg && !el.hasAttribute('data-figma-image')) {
        const mu = cssUrl(maskImg)
        const text = mu && !el.children.length ? await svgText(new URL(mu, d.baseURI).href) : null
        if (text) {
          m.type = 'VECTOR'
          const name = pre + 'mask-' + (++svgN)
          files[name + '.svg'] = { text: flipSvg(recolorSvg(text, cs.backgroundColor), flipOf(cs)) }
          // отражённую не связываем с компонентом: инстанс отражения не повторит
          const mk = !flipOf(cs) && svgKey(text)
          if (mk) { P('svgKey', mk); const tc = cssColor(cs.backgroundColor); if (tc) P('tint', tc.replace(/ ←raw$/, '')) }
          const paths = (text.match(/<path/g) || []).length
          P('shape', 'vector · ' + paths + ' path' + (paths === 1 ? '' : 's') + ' · ' + name + '.svg')
          P('sizing', 'FIXED × FIXED')
          if (cs.opacity !== '1') P('opacity', Math.round(parseFloat(cs.opacity) * 100) + '%')
          return m
        }
        // иконка, маску которой не прочитали, приходит квадратом своего цвета — без замечания это
        // выглядело заглушкой «#e54d4d @ 25%» (postmatch)
        if (!el.children.length) warnings.push('“' + m.name + '”: icon mask could not be read (' + (mu ? mu.slice(0, 60) : 'not url() but ' + maskImg.slice(0, 40)) + ') — arrives as a square filled with ' + (cssColor(cs.backgroundColor) || 'the background color') + '; use <img src="….svg"> or inline <svg>')
        else warnings.push('“' + m.name + '”: CSS mask on a block with content — lost in Figma; bake the block into an image (figma-page.py --bake)')
      }

      // тип
      const tag = el.tagName
      if (tag === 'svg') {
        m.type = 'VECTOR'
        const name = pre + 'svg-' + (++svgN)
        const painted = svgWithPaint(el)
        files[name + '.svg'] = { text: flipSvg(painted, flipOf(cs)) }
        const sk = !flipOf(cs) && svgKey(el.outerHTML); if (sk) P('svgKey', sk)
        // иконка на currentColor станет инстансом компонента архива — цвет карточки передаём
        // перекраской (tint), иначе инстанс возьмёт цвет файла. Только одноцветная: tint красит все
        // сплошные цвета инстанса, у двухцветной он залил бы и второй
        if (sk && /currentcolor/i.test(el.outerHTML)) {
          const cols = new Set([...painted.matchAll(/\b(?:fill|stroke)="([^"]+)"/g)].map((x) => x[1].replace(/\s+/g, '')).filter((v) => !/^(none|transparent|url\()/i.test(v)))
          const tc = cols.size === 1 && cssColor(cs.color); if (tc) P('tint', tc.replace(/ ←raw$/, ''))
        }
        const paths = el.querySelectorAll('path').length
        P('shape', 'vector · ' + paths + ' path' + (paths === 1 ? '' : 's') + ' · ' + name + '.svg')
        P('sizing', 'FIXED × FIXED')
        return m
      }
      if (tag === 'IMG') {
        const srcAttr = el.getAttribute('src') || ''
        const full = el.currentSrc || el.src || ''
        // <img> с SVG — вектором: значок останется резким в любом масштабе. Свои id градиентов у каждого
        // файла не мешают — Figma импортирует каждый SVG отдельно
        let bgUrl = null
        if (/^data:image\/svg\+xml/i.test(full) || /\.svg(?:[?#]|$)/i.test(full)) {
          const text = await svgText(full)
          const bm = cssUrl(cs.backgroundImage)
          if (text && bm && isPlaceholderSvg(text)) bgUrl = bm
          else if (text) {
            m.type = 'VECTOR'
            const base = srcAttr.startsWith('data:') ? 'svg' : (srcAttr.split('/').pop().split('?')[0].replace(/\.svg$/i, '').replace(/[^\w-]+/g, '-').slice(0, 40) || 'svg')
            const name = pre + base + '-' + (++svgN)
            files[name + '.svg'] = { text: flipSvg(withCurrent(text, cs.color), flipOf(cs)) }
            const ik = !flipOf(cs) && svgKey(text); if (ik) P('svgKey', ik)
            const paths = (text.match(/<path/g) || []).length
            P('shape', 'vector · ' + paths + ' path' + (paths === 1 ? '' : 's') + ' · ' + name + '.svg')
            P('sizing', 'FIXED × FIXED')
            if (cs.opacity !== '1') P('opacity', Math.round(parseFloat(cs.opacity) * 100) + '%')
            return m
          }
        }
        m.type = 'RECTANGLE'
        const name = srcAttr.startsWith('data:') ? 'img' : (srcAttr.split('/').pop().split('?')[0].replace(/\.[a-z]+$/i, '').replace(/[^\w-]+/g, '-').slice(0, 40) || 'img')
        const uniq = pre + (bgUrl ? 'ava' : name) + '-' + (++imgN)
        // заглушка архиватора: настоящая картинка — фон <img>, её размер — background-size
        const ok = await imageBytes(bgUrl ? { src: bgUrl, naturalWidth: 0 } : el, uniq)
        const mode = bgUrl ? (cs.backgroundSize === 'contain' ? 'FIT' : 'FILL') : cs.objectFit === 'contain' ? 'FIT' : cs.objectFit === 'none' ? 'CROP' : 'FILL'
        if (flipOf(cs)) warnings.push('“' + m.name + '”: image is flipped (scaleX/scaleY −1) — it arrives unflipped in Figma')
        P('fill', 'IMAGE (scaleMode: ' + mode + ')' + (ok ? ' · asset ' + uniq : ''))
        if (px(cs.borderRadius)) P('radius', px(cs.borderRadius))
        P('sizing', 'FIXED × FIXED')
        return m
      }
      if (figmaId) {
        m.type = 'INSTANCE'; P('component', m.name + ' [' + m.alias + ']')
        // data-figma-variant="Align=Center" — какой вариант набора библиотеки взять (иначе вариант по умолчанию)
        if (!el.hasAttribute('data-figma-instance-of') && el.getAttribute('data-figma-variant')) P('variant', el.getAttribute('data-figma-variant'))
      }

      const flex = cs.display === 'flex' || cs.display === 'inline-flex'
      const gridBox = cs.display === 'grid' || cs.display === 'inline-grid'
      let myGrid = null, wrapMulti = false
      // background-clip: text — фон рисуется буквами: это заливка текста, а не рамка вокруг него
      // (ник с градиентом, «Разблокировать хайлайт»). Иначе градиент уходил в рамку, а текст — чёрный
      const clipText = /\btext\b/.test(cs.backgroundClip || '') || /\btext\b/.test(cs.webkitBackgroundClip || '')
      // фон буквами рисует и текст потомков, если их буквы прозрачные (ник: градиент на обёртке,
      // текст во вложенном span). Прозрачными буквы делает color или -webkit-text-fill-color (у сайта
      // так: color золотой, text-fill — transparent) — ищем такой фон у себя и выше
      const glyph = (c) => alphaOf(c.webkitTextFillColor || c.color)
      let textFill = null
      if (clipText || glyph(cs) === 0) {
        for (let n = el, k = 0; n && n.nodeType === 1 && k < 6; n = n.parentElement, k++) {
          const c = n === el ? cs : w.getComputedStyle(n)
          if (/\btext\b/.test(c.backgroundClip || '') || /\btext\b/.test(c.webkitBackgroundClip || '')) { if (glyph(cs) === 0) textFill = gradSpec(c.backgroundImage) || cssColor(c.backgroundColor); break }
          if (n !== el && glyph(c) !== 0) break
        }
      }
      const hasBox = (!clipText && (!!cssColor(cs.backgroundColor) || cs.backgroundImage !== 'none')) || (px(cs.borderTopWidth) && cs.borderTopStyle !== 'none')
        || [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].some(px) || px(cs.borderTopLeftRadius) || cs.boxShadow !== 'none' || flex
      // текст внутри инстанса (подсказка библиотеки по data-figma-key) — ребёнком TEXT: ляжет правкой текста
      const texty = (m.type !== 'INSTANCE' || !!figmaId) && isTexty(el)
      if (texty && (hasBox || m.type === 'INSTANCE')) {
        // кнопка, бейдж, подпись с фоном: бокс остаётся фреймом, текст — его единственный ребёнок
        const range = d.createRange(); range.selectNodeContents(el); const tr = range.getBoundingClientRect()
        const lb2 = lineBox(tr, cs)
        const t = { type: 'TEXT', name: 'text', alias: alias('html:text'), w: Math.round(tr.width), h: lb2.h, props: [], children: [] }
        if (!flex) t.props.push(['position', '(' + Math.round(tr.left - r.left) + ', ' + Math.round(lb2.top - r.top) + ')'])
        const runs = textRuns(el, cs), bcs = runs ? runs.base : cs
        // несколько строк — ширина фиксирована, высота по тексту; иначе Figma вытянет абзац в одну строку
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2
        const multi = tr.height > lh * 1.5
        t.props.push(['sizing', multi ? 'FIXED × HUG' : 'HUG × HUG'], ['text', '"' + (runs ? runs.text : el.innerText.replace(/\s+/g, ' ').trim()) + '"'], ['font', fontOf(bcs).replace(/\/.*$/, '') + fontOf(cs).slice(fontOf(cs).indexOf('/'))])
        if (multi) t.props.push(['autoResize', 'HEIGHT, fixedWidth: ' + Math.ceil(tr.width)])
        const col = textFill || cssColor(bcs.color); if (col) t.props.push(['color', col])
        if (runs) for (const rg of runs.ranges) t.props.push(['range', rg])
        const ta = { center: 'CENTER', right: 'RIGHT', end: 'RIGHT', justify: 'JUSTIFIED' }[cs.textAlign]; if (ta) t.props.push(['textAlign', ta])
        const tsh = textShadow(cs); if (tsh) t.props.push(['effect', tsh])
        m.children.push(t)
        el._textDone = true
      }
      if (texty && !hasBox && m.type !== 'INSTANCE') {
        m.type = 'TEXT'
        const runs = textRuns(el, cs)
        const text = runs ? runs.text : el.innerText.replace(/\s+\n/g, '\n').replace(/[ \t]+/g, ' ').trim()
        const bcs = runs ? runs.base : cs
        P('sizing', 'HUG × HUG')
        P('text', '"' + text + '"')
        const fb = fontOf(bcs), fp = fontOf(cs)
        P('font', fb.replace(/\/.*$/, '') + fp.slice(fp.indexOf('/')))
        const col = textFill || cssColor(bcs.color); if (col) P('color', col)
        if (runs) for (const rg of runs.ranges) P('range', rg)
        const ta = { center: 'CENTER', right: 'RIGHT', end: 'RIGHT', justify: 'JUSTIFIED' }[cs.textAlign]; if (ta) P('textAlign', ta)
        const lines = Math.round(r.height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2))
        if (lines > 1 || el.scrollWidth > el.clientWidth + 1) { m.props = m.props.filter((p) => p[0] !== 'sizing'); P('sizing', 'FIXED × HUG'); P('autoResize', 'HEIGHT, fixedWidth: ' + m.w) }
        if (cs.letterSpacing !== 'normal' && px(cs.letterSpacing)) P('letterSpacing', px(cs.letterSpacing) + 'px')
        if (cs.textTransform === 'uppercase') P('textCase', 'UPPER'); else if (cs.textTransform === 'lowercase') P('textCase', 'LOWER')
        if (cs.textOverflow === 'ellipsis') P('truncation', 'ENDING')
        if (cs.opacity !== '1') P('opacity', Math.round(parseFloat(cs.opacity) * 100) + '%')
        const tsh = textShadow(cs); if (tsh) P('effect', tsh)
        return m
      }

      // раскладка
      if (flex) {
        const col = cs.flexDirection.startsWith('column')
        if (cs.flexDirection.endsWith('reverse')) warnings.push('“' + m.name + '”: flex-direction reverse — children are in normal order in Figma')
        const parts = [col ? 'VERTICAL' : 'HORIZONTAL']
        let gap = px(col ? cs.rowGap : cs.columnGap)
        // стопка аватаров: у всех детей, кроме первого, одинаковый отрицательный margin — в Figma это
        // отрицательный itemSpacing
        {
          const flow = [...el.children].filter((c) => { const k = w.getComputedStyle(c); return k.display !== 'none' && k.position !== 'absolute' && k.position !== 'fixed' })
          const ms = flow.slice(1).map((c) => px(w.getComputedStyle(c)[col ? 'marginTop' : 'marginLeft']))
          if (ms.length && ms.some((v) => v < 0)) {
            if (ms.every((v) => v === ms[0])) gap = r2(gap + ms[0])
            else warnings.push('“' + m.name + '”: children have different negative margins — Figma has one gap, taken without them')
          }
        }
        if (gap) parts.push('gap ' + gap)
        const pad = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(px); if (pad.some(Boolean)) parts.push('pad [' + pad.join(', ') + ']')
        const main = ALIGN_MAIN[cs.justifyContent] || 'MIN', cross = ALIGN_CROSS[cs.alignItems] || 'MIN'
        if (main !== 'MIN' || cross !== 'MIN') parts.push('align ' + main + '/' + cross)
        // перенос: в одну строку — обычный ряд (у ряда с переносом Figma растягивает детей по
        // высоте непредсказуемо: кнопки 64 становились 32); строк несколько — перенос, а растянутым
        // детям ниже ставится их высота, не FILL
        if (cs.flexWrap === 'wrap') {
          const lines = new Set()
          for (const c of el.children) {
            const ccs = w.getComputedStyle(c)
            if (ccs.display === 'none' || ccs.position === 'absolute' || ccs.position === 'fixed') continue
            const cr = c.getBoundingClientRect(); lines.add(Math.round(col ? cr.left : cr.top))
          }
          wrapMulti = lines.size > 1
          if (wrapMulti) { const cg = px(col ? cs.columnGap : cs.rowGap); parts.push('wrap' + (cg ? ' ' + cg : '')) }
        }
        P('layout', parts.join(' · '))
      } else if (gridBox) {
        const parts = ['GRID']
        const gr = px(cs.rowGap), gc = px(cs.columnGap); if (gr || gc) parts.push('gap ' + gr + '/' + gc)
        const pad = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(px); if (pad.some(Boolean)) parts.push('pad [' + pad.join(', ') + ']')
        P('layout', parts.join(' · '))
        const cols = pxList(cs.gridTemplateColumns), rows = pxList(cs.gridTemplateRows)
        const bl = px(cs.borderLeftWidth), bt = px(cs.borderTopWidth)
        const contentW = r.width - bl - px(cs.borderRightWidth) - pad[1] - pad[3], contentH = r.height - bt - px(cs.borderBottomWidth) - pad[0] - pad[2]
        if (cols.length && rows.length) {
          const starts = (o, list, gap) => { const out = []; let p = o; for (const v of list) { out.push(p); p += v + gap } return out }
          myGrid = { cols, rows, gapR: gr, gapC: gc, colStarts: starts(r.left + bl + pad[3], cols, gc), rowStarts: starts(r.top + bt + pad[0], rows, gr), taken: new Set() }
          P('grid', 'cols ' + gridAxis(el, cs, 'grid-template-columns', 'gridAutoColumns', cols, contentW, gc, m.name, 'columns').join(' ')
            + ' · rows ' + gridAxis(el, cs, 'grid-template-rows', 'gridAutoRows', rows, contentH, gr, m.name, 'rows').join(' '))
        } else warnings.push('“' + m.name + '”: grid without tracks in the computed style — children placed absolutely')
      }
      else if (!abs && el.children.length && !flex) {
        // обычный поток: дети встанут по position, как во фрейме без auto-layout
      }
      // sizing: главная ось — FILL при flex-grow, поперечная — FILL при stretch
      let sh = 'FIXED', sv = 'FIXED'
      if (parentFlex) {
        const grow = parseFloat(cs.flexGrow) > 0
        const stretch = cs.alignSelf === 'stretch' || (cs.alignSelf === 'auto' && (parentFlex.alignItems === 'stretch' || parentFlex.alignItems === 'normal'))
        // в ряду с переносом на несколько строк растяжение по поперечной оси — высотой строки, FIXED
        const cross = stretch && !parentFlex.wrapMulti
        if (parentFlex.column) { if (grow) sv = 'FILL'; if (cross) sh = 'FILL' } else { if (grow) sh = 'FILL'; if (cross) sv = 'FILL' }
      }
      if (flex && !parentFlex) { /* корень или ребёнок потока: размеры фиксированные */ }
      // data-figma-hug (или ="v" / "h"): автолейаут по содержимому — блок вырастет, если в Figma
      // допишут текст (заметки figma-page.py --notes). FILL остаётся FILL
      // перенос в одну строку у блока шириной по содержимому (inline-flex, absolute, ребёнок ряда без
      // grow, ширина не задана) — HUG: FIXED не даст ряду вырасти, если в Figma допишут текст
      if (flex && cs.flexWrap === 'wrap' && !wrapMulti && sh === 'FIXED') {
        const fit = cs.display === 'inline-flex' || abs || cs.cssFloat !== 'none'
          || (parentFlex && !parentFlex.grid && (parentFlex.column ? cs.alignSelf !== 'stretch' && parentFlex.alignItems !== 'stretch' && parentFlex.alignItems !== 'normal' : !(parseFloat(cs.flexGrow) > 0)))
        const aw = fit && authoredValue(el, 'width')
        if (fit && (!aw || /^(auto|fit-content|max-content|min-content)$/.test(aw.trim()))) sh = 'HUG'
      }
      const hug = el.getAttribute && el.getAttribute('data-figma-hug')
      if (hug !== null && hug !== undefined && flex) {
        if (hug !== 'v' && sh === 'FIXED') sh = 'HUG'
        if (hug !== 'h' && sv === 'FIXED') sv = 'HUG'
      }
      P('sizing', sh + ' × ' + sv)
      if (abs && parentFlex) P('absolute', 'true')
      const rad = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(px)
      if (rad.some(Boolean)) P('radius', rad.every((v) => v === rad[0]) ? rad[0] : '[' + rad.join(', ') + ']')
      if (cs.overflow !== 'visible' && cs.overflow !== '') P('clip', 'true')
      if (cs.opacity !== '1') P('opacity', Math.round(parseFloat(cs.opacity) * 100) + '%')
      if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') P('blend', cs.mixBlendMode.toUpperCase().replace('-', '_'))
      const tm = /matrix\(([-\d.e]+),\s*([-\d.e]+)/.exec(cs.transform)
      if (tm) { const deg = r2(Math.atan2(+tm[2], +tm[1]) * 180 / Math.PI); if (Math.abs(deg) >= 0.5) P('rotation', r2(-deg) + '°') }
      // заливки: цвет, градиент, картинка фона
      const bg = !clipText && cssColor(cs.backgroundColor); if (bg) P('fill', bg)
      const gm = /(linear|radial)-gradient\(/.test(cs.backgroundImage)
      if (gm && clipText) { /* фон — заливка текста (background-clip: text), у рамки его нет */ }
      else if (gm) {
        const gs = gradSpec(cs.backgroundImage)
        if (gs) P('fill', gs)
        else warnings.push('“' + m.name + '”: gradient not parsed — ' + cs.backgroundImage.slice(0, 60))
      } else if (/^url\(/.test(cs.backgroundImage)) {
        const um = [null, cssUrl(cs.backgroundImage) || '']
        // фон, вшитый data:, — сразу байтами, без загрузки картинки
        if (/^data:image\//i.test(um[1])) {
          const uniq = pre + 'bg-' + (++imgN)
          const ok = await imageBytes({ src: um[1], naturalWidth: 0 }, uniq)
          P('fill', 'IMAGE (scaleMode: ' + (cs.backgroundSize === 'contain' ? 'FIT' : 'FILL') + ')' + (ok ? ' · asset ' + uniq : ''))
          if (!ok) warnings.push('“' + m.name + '”: data: background could not be parsed — placeholder')
        } else {
        const img = new Image(); img.src = um[1]
        try { await img.decode(); const uniq = pre + 'bg-' + (++imgN); const ok = await imageBytes(img, uniq); P('fill', 'IMAGE (scaleMode: ' + (cs.backgroundSize === 'contain' ? 'FIT' : 'FILL') + ')' + (ok ? ' · asset ' + uniq : '')) }
        catch (_e) { warnings.push('“' + m.name + '”: background image did not load — skipped') }
        }
      }
      // обводка: CSS border лежит внутри бокса
      const bw = px(cs.borderTopWidth)
      if (bw && cs.borderTopStyle !== 'none') {
        const sc = cssColor(cs.borderTopColor); if (sc) P('stroke', sc + ' w=' + bw + ' INSIDE')
        if ([cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].some((v) => px(v) !== bw)) warnings.push('“' + m.name + '”: border sides have different widths — the top one used')
      }
      // эффекты. Браузер пишет тень цветом вперёд и «inset» в конце: «rgb(…) 0px 0px 0px 1px inset»;
      // теней может быть несколько через запятую
      const hasBorder = !!(bw && cs.borderTopStyle !== 'none')
      for (const one of cs.boxShadow === 'none' ? [] : cs.boxShadow.split(/,(?![^(]*\))/)) {
        const inset = /\binset\b/.test(one)
        const nums = (one.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px/g) || []).map(px)
        if (nums.length < 2) continue
        const [ox, oy, blur = 0, spread = 0] = nums
        const sc = cssColor((one.match(/rgba?\([^)]*\)/) || [''])[0])
        if (!sc) continue
        const hex = sc.split(' ')[0], op = /@ (\d+)%/.test(sc) ? /@ (\d+)%/.exec(sc)[1] : '100'
        // кольцо без размытия и сдвига (контурная кнопка: inset 0 0 0 1px) — это обводка: тень у фрейма
        // без заливки Figma не рисует вовсе
        if (!ox && !oy && !blur && spread > 0 && !hasBorder && !m.props.some((p) => p[0] === 'stroke')) { P('stroke', sc + ' w=' + spread + (inset ? ' INSIDE' : ' OUTSIDE')); continue }
        P('effect', (inset ? 'INNER_SHADOW' : 'DROP_SHADOW') + ' r=' + blur + ' offset=(' + ox + ',' + oy + ')' + (spread ? ' spread=' + spread : '') + ' color=' + hex + '@' + op + '%')
      }
      const bb = /blur\(([\d.]+)px\)/.exec(cs.backdropFilter || cs.webkitBackdropFilter || '')
      if (bb) P('effect', 'BACKGROUND_BLUR r=' + r2(+bb[1] * 2) + ' figma · css blur(' + bb[1] + 'px)')
      const lb = /blur\(([\d.]+)px\)/.exec(cs.filter || '')
      if (lb) P('effect', 'LAYER_BLUR r=' + r2(+lb[1] * 2) + ' figma · css blur(' + lb[1] + 'px)')

      // дети: элементы и голые текстовые узлы
      const myFlex = flex ? { column: cs.flexDirection.startsWith('column'), alignItems: cs.alignItems, wrapMulti } : myGrid ? { grid: myGrid } : null
      const pz = pseudoModels.get(el)
      if (pz && pz.before) m.children.push(pz.before)
      for (const c of el.childNodes) {
        if (c.nodeType === 1) {
          if (el._textDone) continue
          const cm = await walk(c, r, myFlex)
          if (cm) { m.children.push(cm); const ring = outlineRing(c, r, myFlex); if (ring) m.children.push(ring) }
        }
        else if (c.nodeType === 3 && c.textContent.trim() && (el.children.length || pz) && !el._textDone) {
          const range = d.createRange(); range.selectNodeContents(c); const tr = range.getBoundingClientRect()
          const lb3 = lineBox(tr, cs)
          const t = { type: 'TEXT', name: 'text', alias: alias('html:text'), w: Math.round(tr.width), h: lb3.h, props: [], children: [] }
          if (!myFlex) t.props.push(['position', '(' + Math.round(tr.left - r.left) + ', ' + Math.round(lb3.top - r.top) + ')'])
          t.props.push(['sizing', 'HUG × HUG'], ['text', '"' + c.textContent.replace(/\s+/g, ' ').trim() + '"'], ['font', fontOf(cs)])
          const col = textFill || cssColor(cs.color); if (col) t.props.push(['color', col])
          const tsh = textShadow(cs); if (tsh) t.props.push(['effect', tsh])
          m.children.push(t)
        }
      }
      if (pz && pz.after) m.children.push(pz.after)
      // z-index детей — порядком слоёв (в Figma выше тот, кто позже). Только если z-index кто-то задал.
      // В auto-layout двигаем лишь абсолютных: порядок остальных — это раскладка
      if (m.children.some((c) => c._zset)) {
        const key = (c) => (c._z === undefined ? 0 : c._z)
        if (!myFlex) m.children = m.children.map((c, i) => [c, i]).sort((a, b) => key(a[0]) - key(b[0]) || a[1] - b[1]).map((x) => x[0])
        else {
          const below = m.children.filter((c) => c._abs && key(c) < 0).sort((a, b) => key(a) - key(b))
          const above = m.children.filter((c) => c._abs && key(c) > 0.5).sort((a, b) => key(a) - key(b))
          m.children = [...below, ...m.children.filter((c) => !below.includes(c) && !above.includes(c)), ...above]
        }
      }
      return m
    }

    // ::before / ::after: обход видит только настоящие узлы, а точки, полоски, значки сайты рисуют
    // псевдоэлементами — в дампе их не было. Каждый видимый псевдоэлемент по одному становится
    // настоящим <figma-pseudo> с его вычисленными стилями (inline !important), с копии снимается
    // узел дампа, копия сразу убирается. Основной обход идёт по нетронутой странице и ставит готовый
    // узел первым (::before) или последним (::after) ребёнком. Нетронутой — потому что вставка
    // меняет соседям :first-child и подобные: «первый» в списке терял свой цвет
    const pseudoModels = new Map()   // элемент → { before, after }
    async function pseudoPass() {
      const sheet = new w.CSSStyleSheet()
      sheet.replaceSync('[data-figma-pseudo="before"]::before,[data-figma-pseudo="after"]::after{content:none!important;display:none!important}')
      d.adoptedStyleSheets = [...d.adoptedStyleSheets, sheet]
      const SKIP = /^(content|transition|animation|will-change|counter-)/
      const unesc = (t) => t.replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi, (_m, h, c) => h ? String.fromCodePoint(parseInt(h, 16)) : c)
      const visual = (pcs) => !!(cssColor(pcs.backgroundColor) || pcs.backgroundImage !== 'none' || pcs.boxShadow !== 'none'
        || ([pcs.borderTopWidth, pcs.borderRightWidth, pcs.borderBottomWidth, pcs.borderLeftWidth].some((v) => parseFloat(v)) && pcs.borderTopStyle !== 'none')
        || (pcs.maskImage && pcs.maskImage !== 'none') || (pcs.webkitMaskImage && pcs.webkitMaskImage !== 'none'))
      const label = (el, which) => (el.classList[0] || el.tagName.toLowerCase()) + '::' + which
      try {
        for (const el of [rootEl, ...rootEl.querySelectorAll('*')]) {
          if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || /^(IMG|INPUT|TEXTAREA|SELECT|IFRAME|VIDEO|CANVAS|BR|HR|SCRIPT|STYLE)$/.test(el.tagName)) continue
          if (w.getComputedStyle(el).display === 'none') continue
          for (const which of ['before', 'after']) {
            const pcs = w.getComputedStyle(el, '::' + which)
            const content = pcs.content
            if (!content || content === 'none' || content === 'normal' || pcs.display === 'none' || pcs.visibility === 'hidden') continue
            // текст и картинка из content; counter() не считаем — замечание
            let text = '', url = null
            for (const t of content.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|attr\(\s*([\w-]+)\s*\)|url\(\s*["']?([^"')]+)["']?\s*\)|counters?\(/g)) {
              if (t[1] !== undefined || t[2] !== undefined) text += unesc(t[1] !== undefined ? t[1] : t[2])
              else if (t[3]) text += el.getAttribute(t[3]) || ''
              else if (t[4]) url = t[4]
              else warnings.push('“' + label(el, which) + '”: counter in content — text not transferred')
            }
            if (!text.trim() && !url && !visual(pcs)) continue   // clearfix, невидимая зона клика
            const sibs = [...el.children].map((c) => c.getBoundingClientRect()), box = el.getBoundingClientRect()
            const p = d.createElement('figma-pseudo')
            for (let i = 0; i < pcs.length; i++) { const k = pcs[i]; if (!SKIP.test(k)) p.style.setProperty(k, pcs.getPropertyValue(k), 'important') }
            p.setAttribute('data-figma-name', (el.getAttribute('data-figma-name') || el.classList[0] || el.tagName.toLowerCase()) + '::' + which)
            if (url) { const img = d.createElement('img'); img.src = url; img.setAttribute('style', 'display:block;width:100%;height:100%'); p.appendChild(img); try { await img.decode() } catch (_e) { /* пустая картинка — замечание даст обход */ } }
            else if (text) p.textContent = text
            el.setAttribute('data-figma-pseudo', which)
            if (which === 'before') el.prepend(p); else el.append(p)
            try {
              // копия должна встать ровно на место псевдоэлемента: соседи и сам элемент не двигаются
              const moved = [...el.children].filter((c) => c !== p).some((c, i) => { const a = sibs[i], b = c.getBoundingClientRect(); return Math.abs(a.left - b.left) > 0.5 || Math.abs(a.top - b.top) > 0.5 || Math.abs(a.width - b.width) > 0.5 || Math.abs(a.height - b.height) > 0.5 })
                || ['left', 'top', 'width', 'height'].some((k) => Math.abs(box[k] - el.getBoundingClientRect()[k]) > 0.5)
              if (moved) { warnings.push('“' + label(el, which) + '”: pseudo-element not transferred — its copy shifted the siblings'); continue }
              const ecs = w.getComputedStyle(el), er = el.getBoundingClientRect()
              const flexP = /flex/.test(ecs.display) ? { column: ecs.flexDirection.startsWith('column'), alignItems: ecs.alignItems, wrapMulti: false } : null
              const pm = await walk(p, { left: er.left, top: er.top }, flexP)
              if (!pm) continue
              // в сетке ячейку псевдоэлементу не считаем — кладём абсолютно по месту
              if (/grid/.test(ecs.display) && !pm.props.some((q) => q[0] === 'absolute')) pm.props.push(['absolute', 'true'])
              const slot = pseudoModels.get(el) || {}
              slot[which] = pm; pseudoModels.set(el, slot)
            } finally { p.remove(); el.removeAttribute('data-figma-pseudo') }
          }
        }
      } finally { d.adoptedStyleSheets = d.adoptedStyleSheets.filter((x) => x !== sheet) }
    }

    await pseudoPass()
    const rootRect = rootEl.getBoundingClientRect()
    const root = await walk(rootEl, { left: rootRect.left, top: rootRect.top }, null)
    if (root && pick && pick.getAttribute && pick.getAttribute('data-figma-root')) root.name = pick.getAttribute('data-figma-root')
    if (!root) throw new Error('no visible elements in the HTML')
    root.props = root.props.filter((p) => p[0] !== 'position')
    // номера #n — по порядку дерева: узлы псевдоэлементов снимались раньше остальных
    {
      const real = new Map(ids.map((x) => { const i = x.indexOf(' '); return [x.slice(0, i), x.slice(i + 1)] }))
      ids.length = 0; let k = 0
      ;(function re(m) { const nw = '#' + (++k); ids.push(nw + ' ' + real.get(m.alias)); m.alias = nw; m.children.forEach(re) })(root)
    }

    // сериализация — тот же вид, что печатает code.js
    const lines = []
    // иерархия — отступом в 2 пробела, без линий дерева: свойства и дети на колонку глубже заголовка
    const render = (m, prefix) => {
      lines.push(prefix + (m.type === 'INSTANCE' ? '⟡ ' : '') + m.type + ' "' + m.name + '" [' + m.alias + '] ' + m.w + '×' + m.h)
      for (const [k, v] of m.props) lines.push(prefix + '  ' + k + ': ' + v)
      m.children.forEach((c) => render(c, prefix + '  '))
    }
    render(root, '')
    let count = 0; (function cnt(m) { count++; m.children.forEach(cnt) })(root)
    const text = '=== MOKT v4 · "' + root.name + '" ===\n'
      + 'resolvedBackground: ' + (bodyBg ? bodyBg.split(' ←')[0] : '#FFFFFF (page default)') + '\n'
      + 'source: html · width ' + w.innerWidth + ' · ' + count + ' nodes\n'
      + '---\n' + lines.join('\n') + '\n\n=== IDS ===\n' + ids.join('\n') + '\n'
      // замечания — в самом дампе: в окне плагина их легко не заметить (подсказка «наведи»)
      + (warnings.length ? '\n=== WARNINGS ===\n' + warnings.map((x) => '- ' + x).join('\n') + '\n' : '')
    return { text, files, warnings, nodes: count }
  }


  // Zip без сжатия (store): достаточно для десятка SVG, библиотек не нужно
  const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0 } return t })()
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0 }
  function buildZip(files) {
    const enc = new TextEncoder()
    const parts = [], central = []
    let offset = 0
    for (const f of files) {
      const name = enc.encode(f.name)
      const data = f.bytes ? new Uint8Array(f.bytes) : enc.encode(f.text)
      const crc = crc32(data)
      const local = new DataView(new ArrayBuffer(30))
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true)
      local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true)
      local.setUint16(26, name.length, true)
      parts.push(new Uint8Array(local.buffer), name, data)
      const cd = new DataView(new ArrayBuffer(46))
      cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true)
      cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true)
      cd.setUint16(28, name.length, true); cd.setUint32(42, offset, true)
      central.push(new Uint8Array(cd.buffer), name)
      offset += 30 + name.length + data.length
    }
    const cdSize = central.reduce((n, p) => n + p.length, 0)
    const end = new DataView(new ArrayBuffer(22))
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true)
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true)
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' })
  }


window.__irSnapshot = (el) => snapshot(document, window, el)
window.__irZip = buildZip
window.__irSetFetch = (f) => { IR_FETCH = f }
window.__irGifBest = gifBestFrame
})();
