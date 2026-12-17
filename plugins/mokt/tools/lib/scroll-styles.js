const { pageScrollSave, pageScrollBack } = require('./scroll.js')
async function pageScrollStyles(o) {
  const selected = o.select ? document.querySelector(o.select) : null
  const fixed = [...document.querySelectorAll('body *')].filter(e => /^(fixed|sticky)$/.test(getComputedStyle(e).position) && !e.closest('dialog[open],[role=dialog],[role=alertdialog]'))
  const bar = (e) => { const r = e.getBoundingClientRect(); return r.top < 150 && r.width >= innerWidth / 2 && r.height > 0 }
  const parents = selected ? fixed.filter(e => e === selected || e.contains(selected)) : fixed.filter(bar)
  if (!parents.length) return []
  const end = Math.min(innerHeight, document.documentElement.scrollHeight - innerHeight)
  if (end <= 0) return []
  const props = ['background-color','background-image','box-shadow','height','padding','color','border-bottom','backdrop-filter','opacity','transform','display','visibility']
  const els = [...new Set(parents.flatMap(e => [e, ...e.children]))]
  const sleep = () => new Promise(resolve => ((window.__irMove && window.__irMove.native && window.__irMove.native.st) || setTimeout).call(window, resolve, 55))
  const go = async y => { window.scrollTo({top:y,behavior:'instant'}); await sleep() }
  const snap = () => els.map(e => {
    const s = getComputedStyle(e), v = Object.fromEntries(props.map(p => [p, s.getPropertyValue(p)]))
    v.class = e.getAttribute('class') || ''
    v.data = [...e.attributes].filter(a => a.name.startsWith('data-') && !/^data-m(g|okt)/.test(a.name)).map(a=>a.name+'='+a.value).sort().join(' ')
    return v
  })
  const differs = (a,b) => Object.keys(a).some(k => a[k] !== b[k])
  const key = 'scrollstyles-' + Math.random().toString(36).slice(2)
  pageScrollSave(key)
  try {
    await go(0); const a = snap()
    const names = els.map(e => {
      const id = e.id ? '#' + CSS.escape(e.id) : ''
      const c = [...e.classList].slice(0,2).map(x => '.' + CSS.escape(x)).join('')
      let selector = id || e.localName + c
      if (document.querySelectorAll(selector).length !== 1 && e.parentElement) selector = e.parentElement.localName + (e.parentElement.id ? '#' + CSS.escape(e.parentElement.id) : [...e.parentElement.classList].slice(0,1).map(x=>'.'+CSS.escape(x)).join('')) + ' > ' + selector
      return { selector, ref: e.getAttribute('data-mg') }
    })
    await go(end); const b = snap()
    const changed = els.map((e,i)=>i).filter(i=>differs(a[i],b[i]))
    const result = []
    const found = new Map()
    for (const i of changed) {
      const owner=parents.find(p=>p===els[i]||p.contains(els[i]))
      if (!found.has(owner)) {
        let lo=0,hi=end
        for(let j=0;j<6 && hi-lo>10;j++){const mid=Math.floor((lo+hi)/2);await go(mid); const current=snap()[i];if(differs(a[i],current)) hi=mid;else lo=mid}
        found.set(owner, hi)
      }
      const diffs = Object.fromEntries(Object.keys(a[i]).filter(k=>a[i][k]!==b[i][k]).map(k=>[k,[a[i][k],b[i][k]]]))
      result.push({ ...names[i], owner:names[els.indexOf(owner)].selector, threshold:Math.round(found.get(owner)), diffs })
    }
    return result
  } finally { pageScrollBack(key); await sleep() }
}
const script = (opts) => `(() => { ${pageScrollSave.toString()}\n${pageScrollBack.toString()}\n${pageScrollStyles.toString()}\nreturn pageScrollStyles(${JSON.stringify(opts || {})}) })()`
const format = (items) => items.map(x => 'on scroll ≥' + x.threshold + 'px: ' + x.selector + (x.ref ? ' @' + x.ref : '') + ' — ' + Object.entries(x.diffs).map(([k,v]) => k + ' ' + (v[0] || 'none') + ' → ' + (v[1] || 'none')).join(', ')).join('\n')
const css = (items) => items.map(x => {
  const selector = x.selector === x.owner ? x.owner + '.is-scrolled' : x.owner + '.is-scrolled' + (x.selector.startsWith(x.owner + ' > ') ? x.selector.slice(x.owner.length) : ' ' + x.selector)
  const values = Object.entries(x.diffs).filter(([k]) => k !== 'class' && k !== 'data').map(([k,v]) => '  ' + k + ': ' + v[1] + ';')
  return values.length ? selector + ' {\n' + values.join('\n') + '\n} /* after scroll ≥' + x.threshold + 'px */' : ''
}).filter(Boolean).join('\n')
const hasFixed = `([...document.querySelectorAll('body *')].some(e => { if (!/^(fixed|sticky)$/.test(getComputedStyle(e).position) || e.closest('dialog[open],[role=dialog],[role=alertdialog]')) return false; const r = e.getBoundingClientRect(); return r.top < 150 && r.width >= innerWidth / 2 && r.height > 0 }))`
async function run(C, tab, opts) {
  const r = await C.call('/steps', { tab, act: true, settle: false, steps: [{ eval: script(opts), pause: 0 }] })
  return (r.evals || []).at(-1) || []
}
module.exports = { pageScrollStyles, script, hasFixed, run, format, css }
