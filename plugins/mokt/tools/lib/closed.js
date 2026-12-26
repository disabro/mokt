'use strict'
function pageClosed(o) {
  const el = document.querySelector(o.select) || document.body, known = window.__mgClosed
  const all = [el, ...el.querySelectorAll('*')]
  for (let i = 0; i < all.length; i++) if (all[i].shadowRoot) all.push(...all[i].shadowRoot.querySelectorAll('*'))
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ visibilityProperty: true }) }
  const maybe = (e) => e.localName.includes('-') && !e.shadowRoot && !e.childElementCount && !e.textContent.trim()
  let next = 0
  for (const x of document.querySelectorAll('[data-mg]')) next = Math.max(next, +x.getAttribute('data-mg') || 0)
  const list = all.filter((e) => (known ? known.has(e) : maybe(e)) && shown(e)).map((e) => {
    let at = e; while (at.getRootNode().host) at = at.getRootNode().host
    if (!at.hasAttribute('data-mg')) at.setAttribute('data-mg', ++next)
    const r = e.getBoundingClientRect()
    return { kind: 'closed', name: '<' + e.localName + '>', w: Math.round(r.width), h: Math.round(r.height), ref: '@' + at.getAttribute('data-mg') }
  })
  return { checked: !!known, list }
}
const unchecked = (c) => (!c || c.checked || !c.list.length ? '' : 'closed shadow DOM: not checked (reload the Mokt extension); may be in ' + c.list.slice(0, 3).map((x) => x.name + ' ' + x.ref).join(', ') + (c.list.length > 3 ? ' and ' + (c.list.length - 3) + ' more' : ''))
module.exports = { pageClosed, unchecked }
