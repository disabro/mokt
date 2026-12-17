const SPEC_ORDER = ['n', 'vis', 'box', 'font', 'ls', 'case', 'color', 'bg', 'pad', 'margin', 'border', 'radius', 'layout', 'opacity', 'shadow', 'backdrop', 'text', 'error']
const specKeys = (r) => [...SPEC_ORDER.filter((k) => k in r), ...Object.keys(r).filter((k) => !SPEC_ORDER.includes(k))]
const DIFF_WEIGHT = { missing: 100, extra: 100, error: 100, box: 35, font: 16, text: 12, layout: 8, color: 4, bg: 4, other: 2 }
function specDiff(x, y, tol, positions) {
  const near = (p, q) => {
    const a = String(p).match(/-?\d+(\.\d+)?/g), b = String(q).match(/-?\d+(\.\d+)?/g)
    if (!a || !b || a.length !== b.length || String(p).replace(/-?\d+(\.\d+)?/g, '#') !== String(q).replace(/-?\d+(\.\d+)?/g, '#')) return false
    return a.every((v, i) => Math.abs(+v - +b[i]) <= tol)
  }
  const groups = [], counts = new Map(), unchecked = []
  const keys = new Set([...Object.keys(x), ...Object.keys(y)])
  const box = (v) => !positions && v ? v.replace(/^\S+\s/, '') : v
  for (const selector of keys) {
    const p = x[selector], q = y[selector], changes = []
    function add(property, category, line) {
      const weight = Object.hasOwn(DIFF_WEIGHT, property) ? DIFF_WEIGHT[property] : DIFF_WEIGHT.other
      changes.push({ property, weight, line })
      counts.set(category, (counts.get(category) || 0) + 1)
    }
    if (!p || !q) {
      if (p === q) { unchecked.push(selector); continue }
      const kind = p ? 'missing' : 'extra'
      add(kind, kind, selector + ': ' + (p ? 'present → missing' : 'missing → present'))
    } else {
      for (const f of new Set([...specKeys(p), ...specKeys(q)])) {
        if (f === 'n') continue
        const a = f === 'box' ? box(p[f]) : p[f], b = f === 'box' ? box(q[f]) : q[f]
        if (a === b || (a !== undefined && b !== undefined && f !== 'text' && near(a, b))) continue
        const category = f === 'box' ? (positions && a?.split(' ')[1] === b?.split(' ')[1] ? 'position' : 'wrong size')
          : f === 'text' || f === 'error' ? f : 'style'
        add(f, category, selector + '.' + f + ': ' + (a ?? '—') + ' → ' + (b ?? '—'))
      }
    }
    if (!changes.length) continue
    changes.sort((a, b) => b.weight - a.weight || a.property.localeCompare(b.property))
    groups.push({ selector, weight: changes[0].weight, penalty: Math.min(100, changes.reduce((n, c) => n + c.weight, 0)),
      diff: changes.map((c) => c.line) })
  }
  groups.sort((a, b) => b.weight - a.weight || b.penalty - a.penalty)
  const worst = groups.reduce((n, g) => Math.max(n, g.penalty), 0)
  const mean = groups.reduce((n, g) => n + g.penalty, 0) / Math.max(1, keys.size)
  const score = groups.length ? Math.min(99, Math.round(100 - (worst + 3 * mean) / 4)) : 100
  const verdict = score >= 95 ? 'match' : score >= 80 ? 'close' : score >= 50 ? 'partial' : 'different'
  return { same: !groups.length && !unchecked.length, unchecked, diff: groups.flatMap((g) => g.diff), groups, score, verdict,
    summary: ['missing', 'extra', 'error', 'wrong size', 'position', 'text', 'style'].filter((k) => counts.has(k)).map((k) => counts.get(k) + ' ' + k).join(', ') }
}

module.exports = { specDiff, specKeys, SPEC_ORDER, DIFF_WEIGHT }
