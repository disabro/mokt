const fs = require('fs'), path = require('path'), os = require('os')

function nodeProblem(version = process.versions.node, exe = process.execPath) {
  if (+String(version).split('.')[0] >= 22) return null
  return 'Mokt needs Node.js 22 or newer — this is ' + version + ' (' + exe + '). Update Node (nvm install 22 / nodejs.org) and restart the agent'
}

const isWsl = (text) => /microsoft|wsl/i.test(String(text || ''))
function wsl() {
  if (process.platform !== 'linux') return false
  try { return isWsl(fs.readFileSync('/proc/version', 'utf8')) } catch (_e) { return false }
}

function puppeteerChrome(home = os.homedir()) {
  const base = path.join(home, '.cache', 'puppeteer', 'chrome')
  let vers = []
  try { vers = fs.readdirSync(base) } catch (_e) { return [] }
  const num = (v) => (v.match(/\d+(\.\d+)*/) || ['0'])[0]
  vers.sort((a, b) => num(b).localeCompare(num(a), undefined, { numeric: true }))
  const rel = ['chrome-linux64/chrome', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-win64/chrome.exe', 'chrome-win32/chrome.exe']
  return vers.flatMap((v) => rel.map((r) => path.join(base, v, r)))
}

const WSL_CHROME = 'In WSL Mokt needs Chrome inside Linux: npx @puppeteer/browsers install chrome@stable --path ~/.cache/puppeteer (Mokt finds it there), or run the agent in Windows. A path to chrome.exe in CHROME does not work from WSL'
function chromeMissing(inWsl) {
  return inWsl ? 'Chrome not found. ' + WSL_CHROME : 'Chrome not found — install Google Chrome or set its path in the CHROME environment variable'
}
const windowsChrome = (p) => /\.exe$/i.test(String(p || '')) || /^\/mnt\/[a-z]\//i.test(String(p || ''))

function fetchReason(e) {
  if (!e) return 'unknown error'
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return 'no response in 30 s'
  const c = e.cause
  const code = (c && (c.code || (c.cause && c.cause.code))) || e.code
  if (code) return String(code)
  return (c && c.message) || e.message || String(e)
}
const CERT = /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER|ERR_TLS|SSL/i
const certProblem = (reason) => CERT.test(String(reason || ''))
const CERT_HINT = 'Node does not trust the site\'s certificate (the browser does): start the agent with NODE_EXTRA_CA_CERTS=/path/to/rootCA.pem (mkcert: "$(mkcert -CAROOT)/rootCA.pem")'

module.exports = { nodeProblem, isWsl, wsl, puppeteerChrome, chromeMissing, windowsChrome, WSL_CHROME, fetchReason, certProblem, CERT_HINT }
