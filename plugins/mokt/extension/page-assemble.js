// Mokt: сборка HTML-файла страницы из того, что отдал moktPage (extension/src/page.js).
// Метки \uE000N\uE001 → data-URI; чужие листы — текстом в <style>, их url() тоже вшиваются;
// внешние SVG-спрайты для <use> — в начало body, ссылка становится #id. Сверху — шапка-комментарий,
// charset и CSP страницы-архива (на них рассчитаны _inline.py и new-stand.py стендов).
// Один код для фона расширения (importScripts) и для tools/ir-capture.js (require).
// fetcher(url) → { type, b64 } или бросает ошибку с причиной.

// CSP архива: всё своё вшито data-URI, сеть закрыта; стили и (для стендов) встроенные скрипты разрешены
const MOKT_CSP = ["default-src 'none'", "style-src 'unsafe-inline'", "script-src 'unsafe-inline' data:",
  ...['img', 'font', 'media', 'frame', 'object'].map(t => t + "-src data: 'self'")].join('; ')
const MOKT_MIME = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', ico: 'image/x-icon',
  woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', eot: 'application/vnd.ms-fontobject', css: 'text/css', mp4: 'video/mp4', webm: 'video/webm' }

function moktMime(url, type) {
  type = (type || '').split(';')[0].trim().toLowerCase()
  const ext = ((url.split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase()
  // шрифты и SVG часто отдают как octet-stream или text/plain — тип по расширению надёжнее
  if (!type || type === 'application/octet-stream' || type === 'binary/octet-stream' || type === 'text/plain') return MOKT_MIME[ext] || type || 'application/octet-stream'
  return type
}
function moktText(b64) {
  const bin = atob(b64), u8 = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
  return new TextDecoder('utf-8').decode(u8)
}
// шаги для шапки: длинное (код eval с якорями — килобайты) обрезаем, иначе шапку ловят регулярки
const moktShort = (v) => {
  const t = (typeof v === 'string' ? v : JSON.stringify(v)).replace(/\s+/g, ' ').trim()
  return t.length > 80 ? t.slice(0, 60) + ' … [' + (t.length > 2048 ? Math.round(t.length / 1024) + ' KB' : t.length + ' chars') + ']' : t
}
const moktSteps = (steps) => (steps || []).map((s) => {
  if (s.width || s.height) return 'width ' + (s.width || '?') + '×' + (s.height || '?') + (s.dpr ? '@' + s.dpr : '')
  const k = Object.keys(s).find((x) => x !== 'pause' && x !== 'in' && x !== 'text' && x !== 'timeout')
  return k ? k + ' ' + moktShort(s[k]) + (s.in ? ' in ' + s.in : '') : moktShort(s)
}).join(', ')

async function moktAssemble(page, fetcher, info) {
  info = info || {}
  const cache = new Map(), failed = [], inlined = new Set()
  // не больше 8 загрузок сразу: у страницы их сотни, сайт и браузер не любят залп
  let active = 0
  const queue = []
  const limited = async (url) => {
    if (active >= 8) await new Promise((r) => queue.push(r))
    active++
    try { return await fetcher(url) } finally { active--; if (queue.length) queue.shift()() }
  }
  const get = (url) => {
    if (!cache.has(url)) cache.set(url, limited(url).then((r) => ({ ok: true, type: moktMime(url, r.type), b64: r.b64 }), (e) => ({ ok: false, reason: String(e && e.message || e) })))
    return cache.get(url)
  }
  const fail = (url, reason) => { if (!failed.some((f) => f.url === url)) failed.push({ url, reason }) }
  // assets: "files" — ресурсы файлами в папке рядом (<assetsDir>/), в HTML относительные пути:
  // страница с сотнями превью иначе весит 100 МБ base64
  const asFiles = info.assets === 'files', dir = info.assetsDir || 'files', files = [], names = new Map(), used = new Set()
  const fileName = (url, type) => {
    let base = decodeURIComponent((url.split(/[?#]/)[0].split('/').pop() || 'file')).replace(/[^\w.-]+/g, '-').replace(/^[-.]+/, '').slice(-60) || 'file'
    if (!/\.[a-z0-9]{2,5}$/i.test(base)) {
      const ext = Object.keys(MOKT_MIME).find((k) => MOKT_MIME[k] === type)
      if (ext) base += '.' + ext
    }
    let name = base, i = 1
    while (used.has(name.toLowerCase())) name = base.replace(/(\.[^.]*)?$/, '-' + ++i + '$1')
    used.add(name.toLowerCase())
    return name
  }
  const dataUri = async (url) => {
    const r = await get(url)
    if (!r.ok) { fail(url, r.reason); return url }
    inlined.add(url)
    if (!asFiles) return 'data:' + r.type + ';base64,' + r.b64
    if (!names.has(url)) { const n = fileName(url, r.type); names.set(url, n); files.push({ name: n, b64: r.b64 }) }
    return dir + '/' + encodeURIComponent(names.get(url))
  }
  // текст чужого листа: url() — от адреса листа, @import — содержимым
  const URL_RE = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)\s'"]*))\s*\)/g
  const absUrl = (u, base) => { try { return new URL(u, base).href } catch (_e) { return null } }
  const css = async (text, base, depth) => {
    const imports = [], parts = []
    text = text.replace(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?\s*([^;]*);/gi, (m, u, media) => { imports.push({ u: absUrl(u, base), media: media.trim() }); return '\uE002' + (imports.length - 1) + '\uE003' })
    const urls = []
    text.replace(URL_RE, (m, a, b, c) => { const u = (a !== undefined ? a : b !== undefined ? b : c).replace(/\\(["'\\])/g, '$1'); if (u && u[0] !== '#' && !/^data:/i.test(u)) urls.push(absUrl(u, base)); return m })
    const map = new Map()
    await Promise.all(urls.filter(Boolean).map(async (u) => { map.set(u, await dataUri(u)) }))
    text = text.replace(URL_RE, (m, a, b, c) => {
      const u = (a !== undefined ? a : b !== undefined ? b : c).replace(/\\(["'\\])/g, '$1')
      const full = u && u[0] !== '#' && !/^data:/i.test(u) && absUrl(u, base)
      return full && map.has(full) ? 'url("' + map.get(full) + '")' : m
    })
    for (const im of imports) {
      let inner = ''
      if (im.u && depth < 4) {
        const r = await get(im.u)
        if (r.ok) { inlined.add(im.u); inner = await css(moktText(r.b64), im.u, depth + 1) } else fail(im.u, r.reason)
      }
      parts.push(im.media && inner ? '@media ' + im.media + ' {\n' + inner + '\n}' : inner)
    }
    return text.replace(/\uE002(\d+)\uE003/g, (m, i) => parts[+i])
  }

  const values = await Promise.all(page.res.map(async (r) => {
    if (r.kind === 'data') return dataUri(r.url)
    const got = await get(r.url)
    if (!got.ok) { fail(r.url, got.reason); return r.kind === 'css' ? '' : r.url }
    inlined.add(r.url)
    if (r.kind === 'css') return '\n' + (await css(moktText(got.b64), r.url, 0)).replace(/<\/(style)/gi, '<\\/$1') + '\n'
    return ''   // sprite: ссылка становится #id, сам SVG — в начало body
  }))
  const sprites = []
  for (let i = 0; i < page.res.length; i++) {
    const r = page.res[i]
    if (r.kind !== 'sprite' || !inlined.has(r.url)) continue
    const t = moktText((await get(r.url)).b64)
    const a = t.search(/<svg[\s>]/i), b = t.toLowerCase().lastIndexOf('</svg>')
    if (a < 0 || b < 0) { fail(r.url, 'not SVG'); continue }
    // не display:none — градиенты и маски из скрытого SVG Chrome не рисует
    sprites.push(t.slice(a, b + 6).replace(/^<svg/i, '<svg data-mokt-sprite="' + r.url.replace(/"/g, '&quot;') + '" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden"'))
  }

  let html = page.html.replace(/\uE000(\d+)\uE001/g, (m, i) => values[+i])
  if (sprites.length) html = html.replace(/<body[^>]*>/i, (m) => m + sprites.join(''))
  // charset и CSP — первыми в <head>
  html = html.replace(/<head[^>]*>/i, (m) => m + '<meta charset="utf-8"><meta http-equiv="content-security-policy" content="' + MOKT_CSP + '">')

  const m = page.meta
  // в комментарии нельзя только «-->» (и «--!>») — их в адресе и шагах гасим
  const body = (' mokt page · ' + m.url + ' · ' + m.when + ' · ' + m.vw + '×' + m.vh + '@' + m.dpr + (m.build ? ' · build ' + m.build : '') + ' · ' + (info.version || '?')
    + ' · steps: ' + (moktSteps(info.steps) || 'none') + ' ').replace(/--(!?)>/g, '--$1&gt;')
  const file = '<!--' + body + '-->\n' + (page.doctype ? page.doctype + '\n' : '') + html + '\n'
  const report = Object.assign({}, page.stats, { resources: inlined.size, failed, warnings: page.warnings, url: m.url, title: m.title, viewport: m.vw + '×' + m.vh + '@' + m.dpr })
  if (m.blocked) report.blocked = m.blocked
  report.build = m.build || null
  if (info.evals && info.evals.length) report.evals = info.evals
  if (asFiles) report.assetsDir = dir
  return { html: file, report, files: asFiles ? files : undefined }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { moktAssemble, moktSteps, MOKT_CSP }
