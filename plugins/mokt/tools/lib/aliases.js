const ALIASES = {
  select: ['selector', 'sel', 'css', 'element'],
  url: ['href', 'link', 'address', 'uri'],
  tab: ['tabId', 'tab_id', 'tabID'],
  name: ['filename', 'fileName'],
}

const told = new Set()

function fixArgs(schema, a) {
  const props = (schema && schema.properties) || {}, notes = []
  if (!a || typeof a !== 'object') return { args: a, notes }
  const args = { ...a }
  for (const [real, wrong] of Object.entries(ALIASES)) {
    if (!(real in props) || args[real] !== undefined) continue
    const w = wrong.find((k) => args[k] !== undefined && !(k in props))
    if (!w) continue
    args[real] = args[w]; delete args[w]
    if (!told.has(w + '>' + real)) { told.add(w + '>' + real); notes.push('read ' + w + ' as ' + real + ' (next time pass ' + real + ')') }
  }
  return { args, notes }
}

module.exports = { fixArgs, ALIASES }
