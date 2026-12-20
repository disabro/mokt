const fs = require('fs'), path = require('path')
const CYR = /[А-Яа-яЁё]/

function lex(src) {
  const out = [], n = src.length, stack = []
  let i = 0, last = ''
  const push = (type, s) => { out.push({ type, s }); if (type !== 'comment' && type !== 'ws') last = s }
  const reAllowed = () => {
    const t = last.trim(); if (!t) return true
    if (/[(\[{,;:!&|?=+\-*%<>~^]$/.test(t)) return true
    return /(?:^|[^\w$.])(return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/.test(t)
  }
  while (i < n) {
    const c = src[i], d = src[i + 1]
    if (c === '/' && d === '/') { let j = src.indexOf('\n', i); if (j < 0) j = n; push('comment', src.slice(i, j)); i = j; continue }
    if (c === '/' && d === '*') { let j = src.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; push('comment', src.slice(i, j)); i = j; continue }
    if (c === '"' || c === "'") {
      let j = i + 1
      while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1
      push('str', src.slice(i, j + 1)); i = j + 1; continue
    }
    if (c === '`' || (c === '}' && stack.length && stack[stack.length - 1] === 0)) {
      if (c === '}') stack.pop()
      let j = i + 1
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue }
        if (src[j] === '`') { j++; break }
        if (src[j] === '$' && src[j + 1] === '{') { j += 2; stack.push(0); break }
        j++
      }
      push('tpl', src.slice(i, j)); i = j; continue
    }
    if (c === '{' && stack.length) { stack[stack.length - 1]++; push('code', c); i++; continue }
    if (c === '}' && stack.length) { stack[stack.length - 1]--; push('code', c); i++; continue }
    if (c === '/' && reAllowed()) {
      let j = i + 1, cls = false
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue }
        if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break
        j++
      }
      j++; while (j < n && /[a-z]/.test(src[j])) j++
      push('re', src.slice(i, j)); i = j; continue
    }
    if (/\s/.test(c)) { let j = i; while (j < n && /\s/.test(src[j])) j++; push('ws', src.slice(i, j)); i = j; continue }
    let j = i; while (j < n && !/[\s'"`\/{}]/.test(src[j])) j++
    if (j === i) j++
    push('code', src.slice(i, j)); i = j
  }
  return out
}

function stripInTemplate(s) {
  return s
    .replace(/\/\*(?:(?!\*\/)[\s\S])*?[А-Яа-яЁё][\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/[^\n]*[А-Яа-яЁё][^\n]*\n/gm, '')
    .replace(/([^\s:'"\\])[ \t]+\/\/ [^\n'"`]*[А-Яа-яЁё][^\n'"`]*$/gm, '$1')
}

function stripJs(src) {
  const t = lex(src)
  if (t.map((x) => x.s).join('') !== src) throw new Error('лексер потерял текст')
  const own = t.map((x, k) => x.type === 'comment' && (k === 0 || (t[k - 1].type === 'ws' && /\n[ \t]*$/.test(t[k - 1].s)) || (k === 1 && t[0].type === 'ws')))
  for (let k = 0; k < t.length; k++) {
    const x = t[k]
    if ((x.type === 'tpl' || x.type === 'str') && CYR.test(x.s)) x.s = stripInTemplate(x.s)
    if (x.type !== 'comment' || !CYR.test(x.s)) continue
    const prev = t[k - 1], next = t[k + 1]
    x.s = ''
    if (own[k]) {
      if (prev && prev.type === 'ws') prev.s = prev.s.replace(/[ \t]*$/, '')
      if (next && next.type === 'ws') next.s = next.s.replace(/^[ \t]*\n/, '')
    } else if (prev && prev.type === 'ws' && !/\n/.test(prev.s)) {
      if (!next || (next.type === 'ws' && /^[ \t]*\n/.test(next.s))) prev.s = ''
    }
  }
  return t.map((x) => x.s).join('')
}

const stripMarkup = (src) => src
  .replace(/^[ \t]*\/\*(?:(?!\*\/)[\s\S])*?[А-Яа-яЁё][\s\S]*?\*\/[ \t]*\n/gm, '')
  .replace(/[ \t]*\/\*(?:(?!\*\/)[\s\S])*?[А-Яа-яЁё][\s\S]*?\*\//g, '')
  .replace(/^[ \t]*<!--(?:(?!-->)[\s\S])*?[А-Яа-яЁё][\s\S]*?-->[ \t]*\n/gm, '')
  .replace(/<!--(?:(?!-->)[\s\S])*?[А-Яа-яЁё][\s\S]*?-->/g, '')

const codeTokens = (src) => lex(src).filter((x) => x.type !== 'ws' && x.type !== 'comment' && x.type !== 'tpl')
  .map((x) => (x.type === 'str' ? stripInTemplate(x.s) : x.s))

function cleanFile(f) {
  const ext = path.extname(f), src = fs.readFileSync(f, 'utf8')
  if (!CYR.test(src)) return 0
  let out
  if (ext === '.js' || ext === '.mjs') {
    out = stripJs(src)
    const a = codeTokens(src), b = codeTokens(out)
    if (a.length !== b.length || a.some((s, i) => s !== b[i])) throw new Error(f + ': вырезано больше, чем комментарии')
  } else if (ext === '.html' || ext === '.css' || ext === '.svg') {
    out = stripMarkup(src).replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/g, (m, a, js, b) => a + stripJs(js) + b)
  } else return 0
  if (out !== src) fs.writeFileSync(f, out)
  return src.length - out.length
}

function cleanDir(dir) {
  let n = 0
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) { if (e.name !== 'node_modules' && !e.name.startsWith('.git')) walk(p) } else n += cleanFile(p)
  } }
  walk(dir); return n
}

function ruComments(f) {
  const src = fs.readFileSync(f, 'utf8')
  return lex(src).filter((x) => x.type === 'comment' && CYR.test(x.s)).length
}

module.exports = { lex, stripJs, cleanFile, cleanDir, ruComments }

if (require.main === module) process.stdout.write(stripJs(fs.readFileSync(process.argv[2], 'utf8')))
