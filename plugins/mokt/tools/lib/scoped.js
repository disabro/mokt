'use strict'
const { rules } = require('./snippet.js')
const PLAIN = /^@(media|supports|container)\b/
function scoped(css, id) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const names = new Set([...css.matchAll(/@(?:-webkit-)?keyframes\s+["']?([\w-]+)/g)].map((m) => m[1]))
  const anim = (b) => (names.size ? b.replace(/(animation(?:-name)?\s*:)([^;}]*)/g, (m, p, v) => p + v.replace(/[\w-]+/g, (w) => (names.has(w) ? id + '-' + w : w))) : b)
  const outside = [], order = []
  const layers = (l, inLayer) => l.split(',').map((x) => { x = x.trim(); if (inLayer || !x) return x; if (!order.includes(x)) order.push(x); return id + '-' + x }).join(', ')
  const sel = (h) => h.replace(/:root(?![\w-])/g, '.' + id + '-html').replace(/(^|[\s,(>+~])(html|body)(?![\w-])/g, '$1:where(.' + id + '-$2)')
  const walk = (list, inLayer) => list.map((r) => {
    const h = r.head.replace(/@layer([^{;]+);/g, (m, l) => { layers(l, inLayer); return '' }).trim()
    if (h === '@font-face') { outside.push('@font-face {' + r.body + '}'); return '' }
    if (/^@(-webkit-)?keyframes/.test(h)) { outside.push(h.replace(/(keyframes\s+)["']?([\w-]+)["']?/, '$1' + id + '-$2') + ' {' + r.body + '}'); return '' }
    if (h === 'body') return ''
    const layer = /^@layer\b([\s\S]*)/.exec(h)
    if (layer || PLAIN.test(h)) { const head = layer ? '@layer ' + layers(layer[1], inLayer) : h, x = walk(rules(r.body), inLayer || !!layer); return x ? head + ' {\n' + x + '\n}' : '' }
    return (h.startsWith('@') ? h : sel(h)) + ' {' + anim(r.body) + '}'
  }).filter(Boolean).join('\n')
  const inside = walk(rules(css), false)
  return [...(order.length ? ['@layer ' + order.map((l) => id + '-' + l).join(', ') + ';'] : []), ...outside, '@scope (.' + id + ') {', inside, '}'].join('\n') + '\n'
}
function pasteable(b) {
  const id = b.own + '-page'
  const stand = (part, attrs) => {
    const cls = (/(?:^|\s)class="([^"]*)"/.exec(attrs) || [])[1], rest = attrs.replace(/(^|\s)(class|style|id)="[^"]*"/g, '').trim()
    return '<div class="' + id + '-' + part + (cls ? ' ' + cls : '') + '"' + (rest ? ' ' + rest : '') + ' style="display: contents">'
  }
  return '<style>\n' + scoped(b.raw, id) + b.fonts + '\n</style>\n<div class="' + id + '" style="display: contents">' + stand('html', b.attrs) + stand('body', b.bodyAttrs)
    + '\n<div class="mg-extract ' + b.own + '">' + b.html + '</div>\n</div></div></div>\n'
}
module.exports = { scoped, pasteable }
