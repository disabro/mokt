'use strict'

function refTools() {
  const norm = (s) => String(s || '').slice(0, 3000).replace(/\s+/g, ' ').trim().slice(0, 200)
  const print = (s) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) } return s && s.length + '-' + (a >>> 0).toString(36) + (b >>> 0).toString(36) }
  const textOf = new Map(), known = (e) => { if (!textOf.has(e)) { const s = norm(e.textContent); textOf.set(e, [s.length, print(s)]) } return textOf.get(e) }, text = (e) => known(e)[1]
  const path = (e) => { const p = []; for (; e.parentElement; e = e.parentElement) p.unshift([].indexOf.call(e.parentElement.children, e)); return p }
  const at = (p) => p.reduce((e, i) => e && e.children[i], document.documentElement)
  const sig = (e) => [e.localName, e.id, ...['href', 'src', 'name', 'type', 'role', 'aria-label', 'alt', 'title', 'placeholder'].map((k) => e.getAttribute(k) || ''), text(e)].join('|')
  const cls = (e) => [...e.classList].sort().join(' ')
  const around = (e) => { const own = known(e)[0]; for (let p = e.parentElement; p; p = p.parentElement) if (known(p)[0] > own) return text(p); return '' }
  const note = (e) => ({ path: path(e), tag: e.localName, id: e.id, sig: sig(e), cls: cls(e), around: around(e) })
  let bySig = null, byCls = null
  const index = () => {
    if (bySig) return
    bySig = new Map(); byCls = new Map()
    const put = (m, k, e) => { const l = m.get(k); if (l) l.push(e); else m.set(k, [e]) }
    for (const e of document.querySelectorAll('*')) { put(bySig, sig(e), e); put(byCls, e.localName + ' ' + cls(e), e) }
  }
  const same = (r) => {
    index()
    const twins = bySig.get(r.sig) || [], here = at(r.path)
    if (twins.length === 1 && !r.twins) return twins[0]
    const near = twins.filter((e) => around(e) === r.around)
    if (near.includes(here)) return here
    if (near.length === 1 && !r.nearTwins) return near[0]
    if (here && here.localName === r.tag && ((r.id && here.id === r.id) || (r.cls && cls(here) === r.cls && !r.clsTwins && byCls.get(r.tag + ' ' + r.cls).length === 1))) return here
    return null
  }
  const full = (e) => { index(); const r = note(e); const l = bySig.get(r.sig); r.twins = l.length > 1; r.nearTwins = l.length > 1 && l.filter((x) => around(x) === r.around).length > 1; r.clsTwins = byCls.get(r.tag + ' ' + r.cls).length > 1; return r }
  const shape = (e) => [...e.children].map((c) => c.localName).join(' ')
  return { at, cls, text, same, full, shape, all: () => { index(); return { bySig, byCls } } }
}
const withTools = (fn) => ({ toString: () => '(o) => { const T = (' + refTools + ')()\nreturn (' + fn + ')(o, T) }' })

const save = withTools((o, T) => [...document.querySelectorAll('[data-mg]')].map((e) => Object.assign(T.full(e), { n: e.getAttribute('data-mg') })))
const restore = withTools((o, T) => {
  const lost = [], found = []
  for (const r of o.refs) { if (document.querySelector('[data-mg="' + r.n + '"]')) continue; const e = T.same(r); if (e && !e.hasAttribute('data-mg')) found.push([e, r.n]); else lost.push(r.n) }
  for (const [e, n] of found) if (e.hasAttribute('data-mg')) lost.push(n); else e.setAttribute('data-mg', n)
  return lost
})
const noteBlock = withTools((o, T) => { const e = document.querySelector(o.select); return e ? Object.assign(T.full(e), { text: T.text(e), shape: T.shape(e) }) : null })
const findBlock = withTools((o, T) => {
  for (const x of document.querySelectorAll('[' + o.mark + ']')) x.removeAttribute(o.mark)
  const r = o.block, here = T.at(r.path), only = (l) => (l && l.length === 1 ? l[0] : null)
  let e = T.same(r)
  if (!e && here && here.localName === r.tag && ((r.id && here.id === r.id) || (r.cls && T.cls(here) === r.cls) || (r.text && T.text(here) === r.text) || (r.shape && T.shape(here) === r.shape))) e = here
  if (!e && r.text) e = only([...document.getElementsByTagName(r.tag)].filter((x) => T.text(x) === r.text))
  if (!e && r.cls && !r.clsTwins) e = only(T.all().byCls.get(r.tag + ' ' + r.cls))
  if (e) e.setAttribute(o.mark, '')
  return !!e
})

module.exports = { save, restore, noteBlock, findBlock }
