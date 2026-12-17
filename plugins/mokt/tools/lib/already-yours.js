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

const DOCKER = /docker|vpnkit|com\.docke|orbstack|colima|limactl|podman|gvproxy|containerd/i
async function dockerHolds(port) {
  if (process.platform === 'win32' || !port) return false
  const out = await run('lsof', ['-nP', '-iTCP:' + port, '-sTCP:LISTEN', '-Fc'])
  return out.split('\n').some((l) => l[0] === 'c' && DOCKER.test(l.slice(1)))
}
function dockerPublishes(dir, port) {
  for (const f of ['compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml', 'docker-compose.dev.yml', 'docker-compose.override.yml']) {
    const t = read(path.join(dir, f))
    if (t && (new RegExp('["\'\\s-](?:[\\d.]+:)?' + port + ':\\d+').test(t) || new RegExp('published:\\s*["\']?' + port + '\\b').test(t))) return f
  }
  const d = read(path.join(dir, 'Dockerfile'))
  if (d && new RegExp('^\\s*EXPOSE\\s+(?:\\d+\\s+)*' + port + '\\b', 'mi').test(d)) return 'Dockerfile'
  return ''
}

function projectNames(dir) {
  const n = new Set()
  const add = (x) => { x = String(x || '').toLowerCase().replace(/^@[^/]+\//, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); if (x.length >= 4) n.add(x) }
  try { add(JSON.parse(read(path.join(dir, 'package.json')) || '{}').name) } catch (_e) {  }
  try { add(JSON.parse(read(path.join(dir, '.vercel', 'project.json')) || '{}').projectName) } catch (_e) {  }
  add((read(path.join(dir, 'wrangler.toml')).match(/^\s*name\s*=\s*["']([^"']+)/m) || [])[1])
  const origin = (gitConfig(dir).match(/\[remote "origin"\]([^[]*)/) || [])[1] || ''
  for (const m of origin.matchAll(/url\s*=\s*\S*[:/]([\w.-]+?)(?:\.git)?\s*$/gim)) add(m[1])
  add(path.basename(dir))
  return [...n]
}
function previewOf(host, dir) {
  host = host.toLowerCase()
  const names = projectNames(dir)
  const has = (...f) => f.some((x) => fs.existsSync(path.join(dir, x)))
  let m
  if ((m = /^([a-z0-9-]+)\.vercel\.app$/.exec(host))) {
    const n = names.find((x) => m[1] === x || m[1].startsWith(x + '-'))
    return n && { name: n, where: 'Vercel', sure: has('.vercel', 'vercel.json') }
  }
  if ((m = /^([a-z0-9-]+)\.netlify\.app$/.exec(host))) {
    const site = m[1].split('--').pop(), n = names.find((x) => site === x)
    return n && { name: n, where: 'Netlify', sure: has('netlify.toml', '.netlify') }
  }
  if ((m = /^(?:[a-z0-9-]+\.)?([a-z0-9-]+)\.pages\.dev$/.exec(host))) {
    const n = names.find((x) => m[1] === x)
    return n && { name: n, where: 'Cloudflare Pages', sure: has('wrangler.toml', 'wrangler.json', 'wrangler.jsonc', '.wrangler') }
  }
  return null
}

const inside = (a, b) => a === b || a.startsWith(b + path.sep)
const read = (f) => { try { return fs.readFileSync(f, 'utf8') } catch (_e) { return '' } }

function gitConfig(dir) {
  let g = path.join(dir, '.git')
  const link = read(g).match(/^gitdir:\s*(.+)$/m)
  if (link) { g = path.resolve(dir, link[1].trim()); const common = read(path.join(g, 'commondir')).trim(); if (common) g = path.resolve(g, common) }
  return read(path.join(g, 'config'))
}

function gitRoot(dir) {
  for (let d = dir; d && d !== path.dirname(d); d = path.dirname(d)) if (fs.existsSync(path.join(d, '.git'))) return d
  return null
}

function projectSites(dir) {
  const out = []
  for (const d of ['', 'public', 'docs', 'static']) {
    const host = read(path.join(dir, d, 'CNAME')).trim().split(/\s+/)[0]
    if (host) out.push({ host: host.toLowerCase(), how: path.join(d, 'CNAME') })
  }
  try {
    const home = JSON.parse(read(path.join(dir, 'package.json')) || '{}').homepage
    if (home) out.push({ host: new URL(home).hostname.toLowerCase(), path: new URL(home).pathname, how: 'package.json homepage' })
  } catch (_e) {  }
  for (const f of ['astro.config.mjs', 'astro.config.ts', 'astro.config.js', 'docusaurus.config.js', 'docusaurus.config.ts',
    'nuxt.config.ts', 'nuxt.config.js', 'next.config.js', 'next.config.mjs', 'next.config.ts', 'svelte.config.js', 'gatsby-config.js', 'gatsby-config.ts', '.env', '.env.production']) {
    const text = read(path.join(dir, f))
    if (!text) continue
    const base = (text.match(/\bbaseUrl\s*:\s*['"`]([^'"`]+)['"`]/) || [])[1]
    for (const m of text.matchAll(/(?:\b(?:site|siteUrl|url)\s*:\s*['"`]|^\s*(?:PUBLIC_|NEXT_PUBLIC_|NUXT_PUBLIC_|VITE_)?SITE_URL\s*=\s*['"]?)(https?:\/\/[^'"`\s]+)/gm)) {
      try {
        const u = new URL(m[1])
        if (LOCAL.test(u.hostname)) continue
        const p = (u.pathname.replace(/\/+$/, '') + (base && f.startsWith('docusaurus') ? '/' + base.replace(/^\/+|\/+$/g, '') : '')).replace(/\/+$/, '')
        if (!out.some((x) => x.host === u.hostname.toLowerCase() && (x.path || '') === p)) out.push({ host: u.hostname.toLowerCase(), path: p, how: f })
      } catch (_e) {  }
    }
  }
  const origin = (gitConfig(dir).match(/\[remote "origin"\]([^[]*)/) || [])[1] || ''
  for (const m of origin.matchAll(/url\s*=\s*\S*github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\s*$/gim)) {
    const user = m[1].toLowerCase(), repo = m[2]
    out.push(repo.toLowerCase() === user + '.github.io' ? { host: repo.toLowerCase(), how: 'git remote origin' } : { host: user + '.github.io', path: '/' + repo, how: 'git remote origin' })
  }
  return out
}

const host0 = (h) => h.toLowerCase().replace(/^www\./, '')
const underPath = (pathname, p) => { const q = (p || '').replace(/\/+$/, ''); return !q || pathname === q || pathname.startsWith(q + '/') }

const seen = []
const LIVE = { yes: 10 * 60e3, no: 30e3 }
function recall(u, local) {
  const now = Date.now()
  for (let i = seen.length - 1; i >= 0; i--) if (now - seen[i].at > (seen[i].found ? LIVE.yes : LIVE.no)) seen.splice(i, 1)
  return seen.find((e) => e.local === local && (local ? e.origin === u.origin
    : e.protocol === u.protocol && e.host === host0(u.hostname) && e.port === u.port && underPath(u.pathname, e.path)))
}

async function alreadyYours(url, opt = {}) {
  let u; try { u = new URL(url) } catch (_e) { return '' }
  if (!/^https?:$/.test(u.protocol)) return ''
  const local = LOCAL.test(u.hostname)
  let known = recall(u, local)
  if (known && opt.fresh && Date.now() - known.at > opt.fresh) { seen.splice(seen.indexOf(known), 1); known = null }
  if (known) return !known.found ? '' : opt.full ? known.found.line : known.found.mark
  let project = opt.project !== undefined ? opt.project : projectDir()
  try { if (project) project = fs.realpathSync(project) } catch (_e) {  }
  let found = null
  if (local) {
    const port = u.port || (u.protocol === 'https:' ? '443' : '80')
    const dirs = await servedFrom(port)
    const root = project && gitRoot(project)
    const mine = project && dirs.find((d) => inside(d, project) || (inside(project, d) && d === root))
    if (mine) found = { line: '⚠ this page is your project: the server on :' + port + ' runs from ' + mine + ' — read and change the code there, do not copy the page', mark: '(your project: ' + mine + ')' }
    else if (dirs.length) found = { line: '⚠ the server on :' + port + ' runs from ' + dirs[0] + ' — the code of this page is probably there: check it before copying', mark: '(server runs from ' + dirs[0] + ')' }
    else if (project && await dockerHolds(port)) {
      const f = dockerPublishes(project, port)
      found = f ? { line: '⚠ this page is your project: port ' + port + ' is published by Docker from ' + f + ' in ' + project + ' — read and change the code there, do not copy the page', mark: '(your project: ' + project + ')' }
        : { line: '⚠ port ' + port + ' is held by Docker — the code of this page may be in a container of a local project: check before copying', mark: '(Docker on :' + port + ')' }
    }
    seen.push({ local, origin: u.origin, found, at: Date.now() })
  } else if (project) {
    const hit = projectSites(project).find((s) => host0(s.host) === host0(u.hostname) && underPath(u.pathname, s.path))
    if (hit) {
      found = { line: '⚠ this site is listed in your project (' + hit.how + ' in ' + project + ') — check the local sources before copying it', mark: '(listed in your project: ' + project + ')' }
      seen.push({ local, protocol: u.protocol, host: host0(u.hostname), port: u.port, path: hit.path || '', found, at: Date.now() })
    } else if (previewOf(u.hostname, project)) {
      const pv = previewOf(u.hostname, project)
      found = pv.sure
        ? { line: '⚠ this site is a ' + pv.where + ' deploy of your project (' + pv.name + ' in ' + project + ') — check the local sources before copying it', mark: '(listed in your project: ' + project + ')' }
        : { line: 'note: ' + u.hostname + ' looks like a ' + pv.where + ' deploy of ' + pv.name + ' from your project — the code may be local', mark: '(' + pv.where + ' deploy of a project?)' }
      seen.push({ local, protocol: u.protocol, host: host0(u.hostname), port: u.port, path: '', found, at: Date.now() })
    } else {
      const m = /^(app|staging|stage|demo|dev|preview|beta)\.(.+)$/i.exec(host0(u.hostname))
      const near = m && projectSites(project).find((s) => host0(s.host) === m[2].toLowerCase())
      if (near) {
        found = { line: 'note: ' + u.hostname + ' looks like a ' + m[1].toLowerCase() + ' version of ' + near.host + ' from your project (' + near.how + ') — the code may be local', mark: '(' + m[1].toLowerCase() + ' of a project site?)' }
        seen.push({ local, protocol: u.protocol, host: host0(u.hostname), port: u.port, path: '', found, at: Date.now() })
      }
    }
  }
  return found ? found.line : ''
}

const beforeCopy = (url) => alreadyYours(url, { full: true, fresh: 60e3 }).then((l) => l ? l.replace(/^⚠ /, '⚠ copying it anyway? ') : '')


module.exports = { previewOf, dockerPublishes, projectNames, alreadyYours, beforeCopy, projectDir, projectSites, servedFrom, gitRoot }
