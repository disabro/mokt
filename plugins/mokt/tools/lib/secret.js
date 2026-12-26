'use strict'
function moktSecret(e) {
  if (e.localName !== 'input') return ''
  if (e.type === 'hidden') return /csrf|xsrf|token/i.test((e.name || '') + ' ' + (e.id || '')) ? 'tokens' : 'hidden'
  const seen = window.__mgSecret || (window.__mgSecret = new WeakSet())
  if (e.type === 'password' || /(?:current|new)-password/i.test(e.getAttribute('autocomplete') || '')) { seen.add(e); return 'passwords' }
  return seen.has(e) ? 'passwords' : ''
}
function moktValue(e) { return moktSecret(e) === 'passwords' ? '' : e.value }
function moktCleanCopy(live, copy) {
  const list = (r) => [r, ...r.querySelectorAll('input')], from = list(live)
  list(copy).forEach((c, i) => { if (/^(passwords|tokens)$/.test(moktSecret(from[i]))) c.removeAttribute('value') })
}
const quiet = (body) => JSON.stringify(body, (k, v) => (typeof v === 'string' && /^(text|js|eval|css)$/.test(k) ? '… ' + v.length + ' chars' : v))
const SECRET_JS = [moktSecret, moktValue, moktCleanCopy].join('\n')
const withSecret = (fn) => ({ toString: () => '(o) => { ' + SECRET_JS + '\nreturn (' + fn + ')(o) }' })
module.exports = { SECRET_JS, withSecret, quiet }
