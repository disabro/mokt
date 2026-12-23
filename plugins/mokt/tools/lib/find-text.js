function words(select) {
  const s = String(select == null ? '' : select).trim()
  const m = /^text\s*=\s*(.+)$/i.exec(s) || /:(?:has-text|text|text-is|contains)\(\s*(.+?)\s*\)/i.exec(s)
  if (m) return m[1].replace(/^["'«]|["'»]$/g, '').trim()
  return /^[\p{L}\p{N}$€£][^.#>[\]{}=:*@~+|]*$/u.test(s) && /\p{Lu}|\s/u.test(s) ? s.replace(/\s+/g, ' ') : ''
}
function pageFindText(o) {
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(), want = norm(o.text)
  if (!want) return { total: 0, hits: [] }
  const starts = (a, b) => a === b || a.startsWith(b) && !/[\p{L}\p{N}]/u.test(a[b.length])
  const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.opacity !== '0' }
  const exact = [], loose = [], tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n; (n = tw.nextNode());) {
    const t = norm(n.nodeValue); let e = n.parentElement
    if (!t || !e || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.tagName) || !(starts(t, want) || starts(want, t))) continue
    if (!seen(e)) continue
    for (let i = 0; i < 6 && e && e !== document.body && !starts(norm(e.innerText), want); i++) e = e.parentElement
    if (!e || e === document.body || !starts(norm(e.innerText), want) || exact.includes(e) || loose.includes(e)) continue
    ;(norm(e.innerText) === want ? exact : loose).push(e)
  }
  const head = (e) => (e.closest('h1,h2,h3,h4,h5,h6,[role="heading"]') ? 0 : 1)
  const found = exact.concat(loose).sort((a, b) => exact.includes(b) - exact.includes(a) || head(a) - head(b))
  let next = 0
  for (const x of document.querySelectorAll('[data-mg]')) next = Math.max(next, +x.getAttribute('data-mg') || 0)
  const ref = (e) => { if (!e.hasAttribute('data-mg')) e.setAttribute('data-mg', ++next); return '@' + e.getAttribute('data-mg') }
  const page = document.documentElement.scrollHeight * innerWidth
  const hits = found.slice(0, 3).map((e) => {
    const rows = []; let last = null
    for (let k = e; k && k !== document.body && rows.length < 6; k = k.parentElement) {
      const r = k.getBoundingClientRect()
      if (r.width * r.height > page * 0.5) break
      const alike = k.parentElement ? [...k.parentElement.children].filter((x) => x.tagName === k.tagName && x.className === k.className).length : 1
      if (last && Math.abs(last.w - r.width) < 4 && Math.abs(last.h - r.height) < 4) { if (alike > 1 && last.alike < 2) { last.alike = alike; last.ref = ref(k) } continue }
      last = { ref: ref(k), tag: k.tagName.toLowerCase(), w: Math.round(r.width), h: Math.round(r.height), alike }
      rows.push(last)
    }
    return { text: String(e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40), rows }
  })
  return { total: found.length, hits }
}
function hint(select, text, res) {
  if (!text) return 'extract: no "' + select + '" on this page. Take @N from outline, or look the block up by words in it: select "text=Pricing"'
  if (!res || !res.total) return 'extract: no visible text "' + text + '" on this page. Take @N from outline'
  return 'extract: "' + select + '" is not one block. Text "' + text + '" is on the page' + (res.total > res.hits.length ? ' ' + res.total + ' times, first ' + res.hits.length : '') + '. Call extract again with the @N of the size you need:\n'
    + res.hits.map((h) => '"' + h.text + '": ' + h.rows.map((r) => r.ref + ' ' + r.tag + ' ' + r.w + '×' + r.h + (r.alike > 1 ? ' (one of ' + r.alike + ' alike)' : '')).join(' ⊂ ')).join('\n')
}
module.exports = { words, pageFindText, hint }
