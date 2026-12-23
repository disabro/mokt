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
  return { url: location.href, title: document.title, text, links }
}
const MAX = 20000
function format(r) {
  return r.url + (r.title ? ' · "' + r.title.replace(/\s+/g, ' ').slice(0, 100) + '"' : '') + '\n\n' + (r.text || '(no visible text)') + (r.links.length ? '\n\nlinks (' + r.links.length + '):\n' + r.links.join('\n') : '') + '\n'
}
module.exports = { pageBlockText, format, MAX }
