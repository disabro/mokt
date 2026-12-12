
function pageScrollSave(key) {
  const keep = [], H = innerHeight
  const se = document.scrollingElement || document.documentElement
  keep.push([se, se.scrollLeft, se.scrollTop])
  for (const e of document.querySelectorAll('body *')) {
    if (e.scrollTop || e.scrollLeft) { keep.push([e, e.scrollLeft, e.scrollTop]); continue }
    if (e.scrollHeight > e.clientHeight + 1 && e.clientHeight >= H / 2 && /^(auto|scroll|overlay)$/.test(getComputedStyle(e).overflowY)) keep.push([e, 0, 0])
  }
  ;(window.__moktScroll = window.__moktScroll || {})[key] = keep
  return { x: se.scrollLeft, y: se.scrollTop, boxes: keep.length - 1 }
}

function pageScrollBack(key) {
  const all = window.__moktScroll, keep = all && all[key]
  if (!keep) return null
  delete all[key]
  let moved = 0
  for (const [e, x, y] of keep) {
    if (!e.isConnected || (Math.abs(e.scrollLeft - x) <= 1 && Math.abs(e.scrollTop - y) <= 1)) continue
    e.scrollTo({ left: x, top: y, behavior: 'instant' })
    moved++
  }
  return moved
}

module.exports = { pageScrollSave, pageScrollBack }
