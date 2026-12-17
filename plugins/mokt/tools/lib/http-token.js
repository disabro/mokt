'use strict'
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto')

const HEADER = 'x-mokt-token'
const file = () => path.join(os.homedir(), '.mokt', 'http-token')

function read() {
  if (process.env.MOKT_HTTP_TOKEN) return process.env.MOKT_HTTP_TOKEN.trim()
  try { return fs.readFileSync(file(), 'utf8').trim() } catch (_e) { return '' }
}

function ensure() {
  const t = read()
  if (t) return t
  const fresh = crypto.randomBytes(24).toString('hex')
  fs.mkdirSync(path.dirname(file()), { recursive: true, mode: 0o700 })
  try { fs.writeFileSync(file(), fresh + '\n', { mode: 0o600, flag: 'wx' }); return fresh } catch (_e) { return read() }
}

function ok(got, want) {
  if (typeof got !== 'string' || !want) return false
  const a = Buffer.from(got), b = Buffer.from(want)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

const headers = (extra) => Object.assign({ [HEADER]: read() }, extra || {})

const CHALLENGE = 'x-mokt-challenge'
const proof = (token, nonce) => crypto.createHmac('sha256', token).update('mokt-info:' + nonce).digest('hex')
async function verify(base) {
  const nonce = crypto.randomBytes(16).toString('hex')
  let r, t
  try {
    r = await fetch(base + '/info', { headers: { [CHALLENGE]: nonce }, redirect: 'manual', signal: AbortSignal.timeout(3000) })
    t = await r.text()
  } catch (_e) { return 'down' }
  let j = null; try { j = JSON.parse(t) } catch (_e) {  }
  const want = read()
  if (want && j && typeof j.proof === 'string' && ok(j.proof, proof(want, nonce))) return 'mokt'
  if (/no Mokt token: send header X-Mokt-Token|commands are POST \(curl -d …\), except \/tabs/.test(t)) return 'old'
  return 'foreign'
}

module.exports = { HEADER, CHALLENGE, file, read, ensure, ok, headers, proof, verify }
