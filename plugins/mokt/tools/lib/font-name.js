'use strict'

function fontOf(e, cs) {
  const memo = fontOf.memo = fontOf.memo || new Map()
  const bare = (f) => f.replace(/^["']|["']$/g, '').trim()
  const list = (cs.fontFamily.match(/"[^"]*"|'[^']*'|[^,]+/g) || []).map((x) => x.trim()).filter(Boolean)
  if (!list.length) return ''
  const generic = (f) => /^(serif|sans-serif|monospace|cursive|fantasy|math|emoji|fangsong|system-ui|ui-[a-z-]+|-apple-system|BlinkMacSystemFont)$/i.test(f)
  if (generic(list[0])) return bare(list[0])
  let text = ''
  for (const x of e.childNodes) if (x.nodeType === 3) text += x.data
  if (!text.trim()) text = e.innerText || e.value || e.placeholder || ''
  const count = new Map()
  for (const c of text.slice(0, 2000)) if (!/[\s\p{C}\p{M}]/u.test(c)) count.set(c, (count.get(c) || 0) + 1)
  if (!count.size) for (const c of 'Hamburgefonstiv') count.set(c, 1)
  let left = [...count].sort((a, b) => b[1] - a[1]).slice(0, 60).map((x) => x[0])
  const pre = (cs.fontStyle === 'normal' ? '' : 'italic ') + cs.fontWeight + ' 40px ', key = pre + cs.fontFamily + '|' + left.join('')
  if (memo.has(key)) return memo.get(key)
  const cx = fontOf.cx = fontOf.cx || Object.assign(document.createElement('canvas'), { width: 80, height: 60 }).getContext('2d', { willReadFrequently: true })
  const wide = (f, c) => { cx.font = pre + f; return cx.measureText(c).width }
  const pixels = (f, c) => { cx.font = pre + f; cx.clearRect(0, 0, 80, 60); cx.fillText(c, 10, 45); return cx.getImageData(0, 0, 80, 60).data.join() }
  const draws = (f, c) => {
    if (/[!-~\p{sc=Latin}\p{sc=Cyrillic}\p{sc=Greek}]/u.test(c) && wide('monospace', c) !== wide('serif', c)) return wide(f + ', monospace', c) === wide(f + ', serif', c)
    const mine = pixels(f + ', serif', c)
    return ['serif', 'sans-serif', 'monospace'].every((g) => pixels(g, c) !== mine) || null
  }
  const faces = new Map()
  for (const x of document.fonts) { const k = bare(x.family).toLowerCase(); faces.set(k, (faces.get(k) || []).concat(x)) }
  const got = new Map(), add = (name, c) => got.set(name, (got.get(name) || 0) + count.get(c))
  const same = new Set(), maybe = new Set()
  const guess = (c) => same.has(c) && [...maybe].join(' or ') + ' (not certain)'
  for (const f of list) {
    if (!left.length) break
    if (generic(f)) { for (const c of left) add(guess(c) || bare(f), c); left = []; break }
    const own = faces.get(bare(f).toLowerCase())
    left = left.filter((c) => {
      if (own && !document.fonts.check(pre + f, c)) {
        if (own.every((x) => x.status === 'error')) return true
        add(bare(f) + ' (not loaded yet)', c); return false
      }
      const d = draws(f, c)
      if (d) add(bare(f), c)
      else if (d === null && !own && draws(f, 'H')) { same.add(c); maybe.add(bare(f)) }
      return !d
    })
  }
  for (const c of left) add(guess(c) || bare(list[0]) + ' (not available, browser fallback)', c)
  const name = [...got].sort((a, b) => b[1] - a[1])[0][0]
  memo.set(key, name)
  return name
}

module.exports = { fontOf }
