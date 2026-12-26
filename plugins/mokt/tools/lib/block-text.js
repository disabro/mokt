'use strict'
function pageBlockText(o) {
  const el = document.querySelector(o.select)
  if (!el) return { error: 'extract: no "' + o.select + '" on the page' }
  const clean = (t) => String(t || '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  const all = [el, ...el.querySelectorAll('*')], roots = []
  for (let i = 0; i < all.length; i++) if (all[i].shadowRoot) { roots.push(all[i].shadowRoot); all.push(...all[i].shadowRoot.querySelectorAll('*')) }
  const text = [clean(el.innerText)].concat(roots.map((s) => clean([...s.children].filter((c) => !/^(style|script|template|slot)$/i.test(c.localName)).map((c) => c.innerText).join('\n')))).filter(Boolean).join('\n\n')
  const inner = (href) => {
    try { const u = new URL(href); if (/\/(redirect|url|l\.php|out|away(\.php)?)$/i.test(u.pathname)) for (const k of ['q', 'url', 'u', 'to', 'target']) { const v = u.searchParams.get(k); if (/^https?:\/\//.test(v || '')) return v } } catch (_e) {  }
    return href
  }
  const seen = new Set(), links = []
  for (const a of all) {
    if (a.localName !== 'a' || !a.href || !/^(https?|mailto|tel|file):/.test(a.href)) continue
    if (a.checkVisibility && !a.checkVisibility({ visibilityProperty: true })) continue
    const href = inner(a.href), label = clean(a.innerText || a.getAttribute('aria-label') || a.querySelector('img')?.alt).replace(/\s+/g, ' ').slice(0, 80)
    if (href.replace(/#.*$/, '') === location.href.replace(/#.*$/, '') && !label) continue
    const key = label + ' ' + href; if (seen.has(key)) continue; seen.add(key)
    links.push(label && label !== href ? label + ' → ' + href : href)
  }
  let next = 0
  for (const x of document.querySelectorAll('[data-mg]')) next = Math.max(next, +x.getAttribute('data-mg') || 0)
  const unread = []
  for (const e of all) {
    if (!/^(iframe|canvas|img)$/.test(e.localName) || !e.checkVisibility({ visibilityProperty: true })) continue
    const r = e.getBoundingClientRect(), frame = e.localName === 'iframe'
    if (frame ? r.width < 48 || r.height < 48 : r.width < 48 && r.height < 48) continue
    const name = clean(e.alt || e.getAttribute('aria-label') || e.title).replace(/\s+/g, ' ').slice(0, 40)
    if (e.localName === 'img' && name) continue
    let src = ''; if (frame) try { const u = new URL(e.src, location.href); if (/^http/.test(u.protocol)) src = (u.host + u.pathname).slice(0, 60) } catch (_e) {  }
    let at = e; while (at.getRootNode().host) at = at.getRootNode().host
    if (!at.hasAttribute('data-mg')) at.setAttribute('data-mg', ++next)
    unread.push({ kind: e.localName === 'img' ? 'img without alt' : e.localName, name: [name && '"' + name + '"', src].filter(Boolean).join(' '), w: Math.round(r.width), h: Math.round(r.height), ref: '@' + at.getAttribute('data-mg') })
  }
  return { url: location.href, title: document.title, text, links, unread }
}
const MAX = 20000
const SHOWN = 5
function unreadLine(list) {
  if (!list || !list.length) return ''
  const kind = (x) => (x.kind === 'closed' ? 'closed shadow DOM' : x.kind)
  const by = [...list].sort((a, b) => b.w * b.h - a.w * a.h), rest = new Map()
  for (const x of by.slice(SHOWN)) rest.set(kind(x), (rest.get(kind(x)) || 0) + 1)
  return '\nnot read, ' + list.length + ' (contents unknown; shot select:"@N" shows one): ' + by.slice(0, SHOWN).map((x) => kind(x) + (x.name ? ' ' + x.name : '') + ' ' + x.w + '×' + x.h + ' ' + x.ref).join(' · ')
    + (rest.size ? ' · … ' + (by.length - SHOWN) + ' more: ' + [...rest].map(([k, n]) => k + ' ×' + n).join(', ') : '')
}
function format(r) {
  return r.url + (r.title ? ' · "' + r.title.replace(/\s+/g, ' ').slice(0, 100) + '"' : '') + unreadLine(r.unread) + (r.note ? '\n' + r.note : '') + '\n\n' + (r.text || '(no visible text)') + (r.links.length ? '\n\nlinks (' + r.links.length + '):\n' + r.links.join('\n') : '') + '\n'
}
function clip(t, links, file) {
  const shown = t.slice(0, MAX), head = '\n\nlinks (', at = links ? t.lastIndexOf(head + links + '):\n') : -1
  const seen = at < 0 || at >= MAX ? 0 : Math.min(links, (shown.slice(at + head.length).match(/\n./g) || []).length)
  return shown + '\n… not shown: ' + (t.length - shown.length) + ' more characters' + (links - seen ? ', links ' + (links - seen) + ' of ' + links : '') + '; whole text and links: ' + file
}
module.exports = { clip, pageBlockText, format, unreadLine, MAX }
