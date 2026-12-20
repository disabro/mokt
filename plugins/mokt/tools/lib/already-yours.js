const fs = require('fs'), path = require('path'), os = require('os')
const { execFile } = require('child_process')

const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|::1|0\.0\.0\.0|[\w.-]+\.localhost)$/i

function projectDir(cwd = process.cwd()) {
  const marked = (d) => ['package.json', '.git', 'src', 'index.html'].some((f) => fs.existsSync(path.join(d, f)))
  for (let d = cwd; d && d !== os.homedir() && d !== path.parse(d).root; d = path.dirname(d)) if (marked(d)) return d
  return null
}

const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 1500 }, (err, out) => resolve(err && !out ? '' : String(out || '')))
})

async function servedFrom(port) {
  if (process.platform === 'win32' || !port) return []
  const pids = (await run('lsof', ['-nP', '-iTCP:' + port, '-sTCP:LISTEN', '-Fp'])).split('\n')
    .filter((l) => /^p\d+$/.test(l)).map((l) => +l.slice(1)).filter((p) => p !== process.pid)
  const dirs = []
  for (const pid of [...new Set(pids)]) {
    const n = (await run('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'])).split('\n').find((l) => l[0] === 'n')
    const dir = n && n.slice(1)
    if (dir && dir !== os.homedir() && dir !== path.parse(dir).root && !dirs.includes(dir)) dirs.push(dir)
  }
  return dirs
}

const inside = (a, b) => a === b || a.startsWith(b + path.sep)

function gitRoot(dir) {
  for (let d = dir; d && d !== path.dirname(d); d = path.dirname(d)) if (fs.existsSync(path.join(d, '.git'))) return d
  return null
}

const seen = []
const LIVE = { yes: 10 * 60e3, no: 30e3 }
function recall(u) {
  const now = Date.now()
  for (let i = seen.length - 1; i >= 0; i--) if (now - seen[i].at > (seen[i].found ? LIVE.yes : LIVE.no)) seen.splice(i, 1)
  return seen.find((e) => e.origin === u.origin)
}

async function alreadyYours(url, opt = {}) {
  let u; try { u = new URL(url) } catch (_e) { return '' }
  if (!/^https?:$/.test(u.protocol) || !LOCAL.test(u.hostname)) return ''
  let known = recall(u)
  if (known && opt.fresh && Date.now() - known.at > opt.fresh) { seen.splice(seen.indexOf(known), 1); known = null }
  if (known) return !known.found ? '' : opt.full ? known.found.line : known.found.mark
  let project = opt.project !== undefined ? opt.project : projectDir()
  try { if (project) project = fs.realpathSync(project) } catch (_e) {  }
  const port = u.port || (u.protocol === 'https:' ? '443' : '80')
  const dirs = await servedFrom(port)
  const root = project && gitRoot(project)
  const mine = project && dirs.find((d) => inside(d, project) || (inside(project, d) && d === root))
  let found = null
  if (mine) found = { line: '⚠ this page is your project: the server on :' + port + ' runs from ' + mine + ' — likely your project: check, then change the code there rather than copying the page', mark: '(your project: ' + mine + ')' }
  else if (dirs.length) found = { line: '⚠ the server on :' + port + ' runs from ' + dirs[0] + ' — the code of this page is probably there: check it before copying', mark: '(server runs from ' + dirs[0] + ')' }
  seen.push({ origin: u.origin, found, at: Date.now() })
  return found ? found.line : ''
}

const beforeCopy = (url) => alreadyYours(url, { full: true, fresh: 60e3 }).then((l) => l ? l.replace(/^⚠ /, '⚠ copying it anyway? ') : '')

module.exports = { alreadyYours, beforeCopy, projectDir, servedFrom, gitRoot }
