'use strict'
const RAW = /^(script|style|xmp|iframe|noembed|noframes|noscript|plaintext)$/i
const JS = /(^|;)(javascript|vbscript):/i
const attr = (v) => v.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const plain = (v) => v.replace(/&#x([\da-f]+);?|&#(\d+);?/gi, (m, h, d) => { try { return String.fromCodePoint(h ? parseInt(h, 16) : +d) } catch (_e) { return '' } })
  .replace(/&(tab|newline);/gi, '').replace(/&colon;/gi, ':').replace(/&semi;/gi, ';').replace(/[\x00-\x20]/g, '')
function attrs(s, at) {
  const A = /[\s/]*(?:(>)|([^\s/>][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"'][^\s>]*)|(?=>)))?)/y
  let text = ''
  A.lastIndex = at
  for (;;) {
    const m = A.exec(s)
    if (!m) return { text, end: s.length }
    if (m[1]) return { text, end: A.lastIndex }
    const v = m[3] ?? m[4] ?? m[5]
    if (/^on|^srcdoc$|[<"'`]/i.test(m[2]) || (v !== undefined && JS.test(plain(v)))) continue
    text += ' ' + m[2] + (v === undefined ? '' : '="' + attr(v) + '"')
  }
}
const safeAttrs = (s) => (s ? attrs(s + '>', 0).text.trim() : '')
const safeCss = (css) => String(css || '').replace(/<\/(?=style)/gi, '<\\/')
const innerCss = (css) => css.replace(/@(?:media|container)[^{;]*/gi, (m) => m.replace(/<(?=[a-z])/gi, '< ')).replace(/<(?=[a-z!/?])/gi, '\\3c ')
function safeHtml(html) {
  const s = String(html || ''), T = /<(\/?)([a-zA-Z][^\s/>]*)/y
  let out = '', i = 0
  while (i < s.length) {
    const lt = s.indexOf('<', i)
    if (lt < 0) return out + s.slice(i)
    out += s.slice(i, lt)
    if (s.startsWith('<!--', lt)) { const e = s.indexOf('-->', lt + 4); i = e < 0 ? s.length : e + 3; continue }
    if (/[!?]/.test(s[lt + 1] || '')) { const e = s.indexOf('>', lt); i = e < 0 ? s.length : e + 1; continue }
    T.lastIndex = lt
    const m = T.exec(s)
    if (!m || !/^[a-zA-Z][\w:.-]*$/.test(m[2])) { out += '&lt;'; i = lt + 1; continue }
    const a = attrs(s, T.lastIndex), tag = m[2]
    i = a.end
    if (m[1]) { if (!RAW.test(tag)) out += '</' + tag + '>'; continue }
    if (!RAW.test(tag)) { out += '<' + tag + a.text + '>'; continue }
    const end = new RegExp('</' + tag + '(?=[\\s/>])', 'gi')
    end.lastIndex = i
    const z = end.exec(s), body = s.slice(i, z ? z.index : s.length)
    i = z ? attrs(s, end.lastIndex).end : s.length
    if (/^script$/i.test(tag)) continue
    out += '<' + tag + a.text + '>' + (/^style$/i.test(tag) ? innerCss(body) : /</.test(body) ? '' : body) + (/^plaintext$/i.test(tag) ? '' : '</' + tag + '>')
  }
  return out
}
function safeBlock(r) {
  r.html = safeHtml(r.html); r.css = safeCss(r.css)
  if (r.sprite) r.sprite = Object.fromEntries(Object.entries(r.sprite).map(([k, v]) => [k, safeHtml(v)]))
  for (const k of ['htmlAttrs', 'bodyAttrs']) if (r[k]) r[k] = safeAttrs(r[k])
  if (r.url) r.url = String(r.url).replace(/[<>\s]/g, encodeURIComponent)
  return r
}
const inScript = (v) => JSON.stringify(v).replace(/</g, '\\u003c')
module.exports = { safeHtml, safeCss, safeAttrs, safeBlock, inScript }
