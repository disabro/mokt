
function livePlayer(S) {
  const parse = (s) => { const m = new Map(); for (const x of (s || '').matchAll(/([^\s=]+)=("(?:[^"\\]|\\.)*")/g)) { try { m.set(x[1], JSON.parse(x[2])) } catch (_e) {  } } return m }
  const find = (s) => { if (!s) return null; try { return document.querySelector(s) } catch (_e) { return null } }
  const put = (e, a, b) => {
    for (const [k] of a) if (!b.has(k)) { if (k === 'open' && e.localName === 'dialog' && e.close) e.close(); e.removeAttribute(k) }
    for (const [k, v] of b) if (a.get(k) !== v) {
      if (k === 'open' && e.localName === 'dialog' && e.showModal && !e.open) { try { e.showModal(); continue } catch (_e) {  } }
      e.setAttribute(k, v); if (k === 'value' && 'value' in e) e.value = v
    }
  }
  const box = (root) => [root, ...root.querySelectorAll('*')].find((e) => { const r = e.getBoundingClientRect(), p = getComputedStyle(e).position; return (p === 'absolute' || p === 'fixed') && r.width > 8 && r.height > 8 && !(r.width >= innerWidth * 0.95 && r.height >= innerHeight * 0.95) })
  const L = S.map((s) => ({ s, btn: find(s.on), open: false, nodes: [], add: (s.added || []).map((a) => ({ a, into: find(a.into), before: a.before ? find(a.before) : null })), gone: (s.gone || []).map((p) => ({ e: find(p) })).filter((x) => x.e),
    ch: (s.changed || []).map((c) => ({ e: find(c.el), from: parse(c.from), to: parse(c.to), text: c.text })).filter((c) => c.e) })).filter((x) => x.btn)
  for (const x of L) {
    x.list = x.btn.closest('[role=tablist]'); x.tab = x.s.kind === 'tab'
    const pop = x.btn.getAttribute('aria-haspopup')
    x.popup = !x.tab && ((pop && pop !== 'false') || x.add.some((y) => y.into === document.body))
  }
  const place = (x) => {
    const at = x.s.rect, r = x.btn.getBoundingClientRect(); if (!at) return
    x.add.forEach((y, i) => { const n = x.nodes[i], b = n && y.a.box && box(n); if (!b) return
      const q = b.getBoundingClientRect(), dx = (r.left - at[0]) - (q.left - y.a.box[0]), dy = (r.top - at[1]) - (q.top - y.a.box[1])
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) b.style.translate = dx + 'px ' + dy + 'px' })
  }
  const show = (x) => {
    if (x.open) return; x.open = true
    for (const g of x.gone) { g.mark = document.createComment(''); g.e.replaceWith(g.mark) }
    for (const c of x.ch) { put(c.e, c.from, c.to); if (c.text) c.e.textContent = c.text[1] }
    x.nodes = x.add.map((y) => { if (!y.into) return null; const t = document.createElement(y.into.localName === 'svg' || y.into.ownerSVGElement ? 'div' : 'template'); let n
      if (t.localName === 'template') { t.innerHTML = y.a.html; n = t.content.firstElementChild } else { t.innerHTML = '<svg>' + y.a.html + '</svg>'; n = t.firstChild.firstElementChild }
      if (n) y.into.insertBefore(n, y.before && y.before.parentNode === y.into ? y.before : null); return n })
    place(x)
  }
  const hide = (x) => {
    if (!x.open) return; x.open = false
    for (const n of x.nodes) if (n) n.remove()
    x.nodes = []
    for (const c of x.ch) { put(c.e, c.to, c.from); if (c.text) c.e.textContent = c.text[0] }
    for (const g of x.gone) g.mark.replaceWith(g.e)
  }
  const inside = (x, t) => {
    const own = [...x.nodes.filter(Boolean), ...x.ch.filter((c) => c.from.has('hidden') && !c.to.has('hidden')).map((c) => c.e), document.getElementById(x.btn.getAttribute('aria-controls') || '')].filter(Boolean)
    return own.some((n) => { if (!n.contains(t)) return false; const p = t.closest('[role=menu],[role=dialog],[role=listbox],dialog'); if (p && n.contains(p)) return true; const b = box(n); return b ? b.contains(t) : n !== t })
  }
  const closing = /^(close|dismiss|закрыть|×|✕)\b/i
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest ? ev.target : null; if (!t) return
    const x = L.find((y) => y.btn.contains(t)), tab = t.closest('[role=tab]')
    for (const y of L) if (y.open && y.popup && y !== x) {
      const c = t.closest('button,[role=button]'), name = c ? (c.getAttribute('aria-label') || c.textContent || '').trim() : ''
      if (!inside(y, t) || closing.test(name)) hide(y)
    }
    if (x && x.tab) { if (!x.open) { for (const y of L) if (y.open && y.tab && y.list === x.list) hide(y); show(x) } }
    else if (x) { x.open ? hide(x) : show(x); if (x.btn.localName === 'summary') ev.preventDefault() }
    else if (tab) { const l = tab.closest('[role=tablist]'); for (const y of L) if (y.open && y.tab && y.list === l && y.ch.some((c) => c.e === tab)) { const same = S0.get(l) === tab; if (same) hide(y) } }
  })
  const S0 = new Map([...document.querySelectorAll('[role=tablist]')].map((l) => [l, l.querySelector('[role=tab][aria-selected=true]')]))
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { const y = L.filter((z) => z.open && z.popup).pop(); if (y) { hide(y); if (y.btn.focus) y.btn.focus({ preventScroll: true }) } } })
}

function liveHtml(page, states) {
  const S = states.filter((s) => s.on && (s.kind === 'open' || s.kind === 'tab')).map((s) => ({ on: s.on, kind: s.kind, rect: s.rect, added: s.added, gone: s.gone, changed: s.changed }))
  const code = '<script>(' + livePlayer.toString() + ')(' + JSON.stringify(S).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + ')</script>'
  return page.replace(/<meta[^>]+http-equiv=["']?content-security-policy[^>]*>/gi, '').replace(/<\/body>(?![\s\S]*<\/body>)/i, () => code + '</body>')
}

module.exports = { livePlayer, liveHtml }
