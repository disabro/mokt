'use strict'

const preorder = (n, out = []) => { out.push(n); for (const c of n.kids) preorder(c, out); return out }
const sums = (n) => { for (const c of n.kids) sums(c); n.shape = n.tag + '.' + n.cls + '(' + n.kids.map((c) => c.shape).join() + ')'; n.sig = n.tag + '.' + n.cls + '|' + n.t + '(' + n.kids.map((c) => c.sig).join() + ')'; return n }

function pair(o, r) {
  sums(o); sums(r)
  const O = preorder(o), R = preorder(r), to = new Map(), from = new Map()
  const join = (a, b) => { if (!from.has(a) && !to.has(b)) { from.set(a, b); to.set(b, a) } }
  const zip = (a, b) => { join(a, b); a.kids.forEach((c, i) => zip(c, b.kids[i])) }
  const unique = (list, key) => { const m = new Map(); for (const n of list) { const k = key(n); m.set(k, m.has(k) ? null : n) } return m }
  const whole = (key) => { const a = unique(O.filter((n) => !from.has(n)), key), b = unique(R.filter((n) => !to.has(n)), key); for (const n of R) { const x = !to.has(n) && b.get(key(n)) && a.get(key(n)); if (x && !from.has(x)) zip(x, n) } }
  const likeness = (a, b) => {
    if (from.get(a) === b) return 9
    if (from.has(a) || to.has(b) || a.tag !== b.tag) return 0
    const s = (a.cls === b.cls ? 3 : 0) + (a.t && a.t === b.t ? 2 : 0) + (a.shape === b.shape ? 1 : 0)
    return s || (a.cls && preorder(b).some((x) => x !== b && x.cls === a.cls && x.tag === a.tag) ? 0 : 1)
  }
  const down = (a, b) => {
    const A = a.kids, B = b.kids, L = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0)), W = A.map((x) => B.map((y) => likeness(x, y)))
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = Math.max(L[i + 1][j], L[i][j + 1], W[i][j] ? W[i][j] + L[i + 1][j + 1] : 0)
    for (let i = 0, j = 0; i < A.length && j < B.length;) { if (W[i][j] && L[i][j] === W[i][j] + L[i + 1][j + 1]) join(A[i++], B[j++]); else if (L[i][j] === L[i + 1][j]) i++; else j++ }
  }
  const root = (l) => l.find((n) => n.root)
  if (root(O) && root(R)) join(root(O), root(R))
  whole((n) => n.sig); whole((n) => n.shape)
  join(o, r)
  for (let was = -1; was !== to.size;) {
    was = to.size
    for (const n of O) if (from.has(n)) down(n, from.get(n))
    const k = (n) => n.tag + '.' + n.cls, a = unique(O.filter((n) => !from.has(n)), k), b = unique(R.filter((n) => !to.has(n)), k)
    for (const [key, n] of b) if (n && a.get(key)) join(a.get(key), n)
  }
  return new Map([...to].filter(([, a]) => a.id).map(([b, a]) => [b.k, a.id]))
}
module.exports = { pair }
