// Разведка страницы: что открывает попапы, что уже открыто, что закреплено.
// Общий код: tools/ir-capture.js выполняет его через DevTools, расширение Mokt — в вкладке.
// Функция самодостаточна: её исходник вставляется в страницу как есть.
function irScan() {
  const sel = (e) => {
    if (e.id) return '#' + CSS.escape(e.id)
    const parts = []; let n = e
    while (n && n.nodeType === 1 && n !== document.body && parts.length < 5) {
      let s = n.tagName.toLowerCase()
      const cls = [...n.classList].filter((c) => !/^(sc-|css-|jsx-)|[0-9a-f]{5,}/i.test(c)).slice(0, 2)
      if (cls.length) s += '.' + cls.map((c) => CSS.escape(c)).join('.')
      const sib = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : []
      if (sib.length > 1) s += ':nth-of-type(' + (sib.indexOf(n) + 1) + ')'
      parts.unshift(s)
      if (document.querySelectorAll(parts.join(' > ')).length === 1) break
      n = n.parentElement
    }
    return parts.join(' > ')
  }
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
  const text = (e) => (e.innerText || e.getAttribute('aria-label') || e.title || '').replace(/\s+/g, ' ').trim().slice(0, 50)
  const triggers = [...document.querySelectorAll('button, [role=button], a[href="#"], a:not([href]), [aria-haspopup], [aria-expanded], [data-toggle], [data-bs-toggle], summary')]
    .filter(vis).slice(0, 80).map((e) => ({ sel: sel(e), text: text(e), popup: e.getAttribute('aria-haspopup') || e.getAttribute('data-toggle') || e.getAttribute('data-bs-toggle') || '', expanded: e.getAttribute('aria-expanded') }))
  const layers = [...document.querySelectorAll('dialog[open], [role=dialog], [role=menu], [role=listbox], [role=tooltip], [aria-modal=true], [class*=modal], [class*=popup], [class*=dropdown], [class*=tooltip]')]
    .filter(vis).slice(0, 30).map((e) => { const r = e.getBoundingClientRect(); return { sel: sel(e), size: Math.round(r.width) + '×' + Math.round(r.height), text: text(e) } })
  const fixed = [...document.body.querySelectorAll('*')].filter((e) => { const p = getComputedStyle(e).position; return (p === 'fixed' || p === 'sticky') && vis(e) }).slice(0, 15)
    .map((e) => { const r = e.getBoundingClientRect(); return { sel: sel(e), size: Math.round(r.width) + '×' + Math.round(r.height) } })
  return { title: document.title, url: location.href, triggers, layers, fixed }
}
