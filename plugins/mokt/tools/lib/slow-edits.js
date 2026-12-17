const WINDOW = 10 * 60e3
const CHECKS = new Set(['shot', 'spec', 'compare', 'outline'])

function create(now = () => Date.now()) {
  const events = []   // { at, key, kind: 'load' | 'act' | 'check', n }
  let told = false
  const keyOf = (url) => { try { const u = new URL(url); return u.origin + u.pathname } catch (_e) { return '' } }
  const prune = () => { const t = now(); while (events.length && t - events[0].at > WINDOW) events.shift() }

  function note(tool, url, a = {}) {
    const key = keyOf(url)
    if (!key) return
    prune()
    const steps = Array.isArray(a.steps) ? a.steps : []
    if (tool === 'open' || steps.some((s) => s && (s.reload || s.goto || s.navigate))) events.push({ at: now(), key, kind: 'load', n: 0 })
    const acts = steps.filter((s) => s && !(s.reload || s.goto || s.navigate)).length + (tool === 'act' && !steps.length ? 1 : 0)
    if (acts && (tool === 'act' || tool === 'run')) events.push({ at: now(), key, kind: 'act', n: acts })
    if (CHECKS.has(tool)) events.push({ at: now(), key, kind: 'check', n: 0 })
  }

  function score(url) {
    const key = keyOf(url)
    prune()
    const ev = events.filter((e) => e.key === key)
    const checks = ev.filter((e) => e.kind === 'check')
    let s = 0, paths = 0, run = null
    if (checks.length >= 3) s += 2
    for (const e of ev) {
      if (e.kind === 'load') run = 0
      else if (e.kind === 'act' && run !== null) run += e.n
      else if (e.kind === 'check' && run !== null) { if (run >= 3) paths++; run = null }
    }
    if (paths >= 2) s += 3
    let gaps = 0
    for (let i = 1; i < checks.length; i++) { const d = checks[i].at - checks[i - 1].at; if (d >= 30e3 && d <= 120e3) gaps++ }
    if (gaps >= 2) s += 1
    if (ev.filter((e) => e.kind === 'load').length >= 3) s += 1
    return { score: s, checks: checks.length, paths }
  }

  function offer(url, mine) {
    if (told || !mine) return ''
    const r = score(url)
    if (r.score < 5 || r.checks < 2) return ''
    told = true
    return 'note: this window of the person\'s project was reached ' + (r.paths || 'several') + ' times for small visual edits. ' +
      'Offer once: "I can take this view out as one HTML file, we polish it without rebuilds and bring it back in one go" — ' +
      'extract {"select": <block>, "snippet": true} (recipe 15). Do not offer it again.'
  }

  return { note, score, offer, _events: events }
}

module.exports = { create, WINDOW }
