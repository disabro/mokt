const risky = /(?:^|[^\p{L}\p{N}])(?:delete|remove|pay|buy|place[\s-]+order|checkout|check out|publish|post|send|submit|confirm|transfer|unsubscribe|purchase|удалить|оплатить|купить|заказать|оформить заказ|перевести|отправить|опубликовать|подтвердить|отписаться)(?![\p{L}\p{N}])/iu
const probeRisk = /выйти|выход|log ?out|sign ?out|удал|delete|remove|купить|оплат|buy|pay|order|заказ|отправ|submit|send|подтверд|confirm|сохран|save|подписат|subscribe/i
const stop = '⚠ stopped before an irreversible step: '

async function checkStep({ click, submit, timeout, confirmed, pin }, risky, stop, find) {
  const clean = s => (s || '').replace(/\s+/g, ' ').trim()
  const enter = !click && !submit
  let target = document.activeElement
  while (target?.shadowRoot?.activeElement) target = target.shadowRoot.activeElement
  const spec = click || submit
  if (spec && spec !== true) {
    if (typeof spec === 'object' || timeout) target = await find(spec, spec.timeout || timeout || 10000)
    else {
      const start = Date.now()
      const timer = window.__irMove?.native?.st || setTimeout
      for (;;) {
        target = [...document.querySelectorAll(spec)].find(e => {
          const r = e.getBoundingClientRect()
          return r.width > 0 && r.height > 0
        })
        if (target) break
        const ref = /^\[data-mg="(\d+)"\]$/.exec(spec)
        if (ref) throw new Error('@' + ref[1] + ' is gone or hidden. Step skipped. Call outline for fresh references.')
        if (Date.now() - start > 8000) throw new Error('timed out waiting for ' + spec)
        await new Promise(r => timer.call(window, r, 100))
      }
    }
  }
  if (!target) throw new Error('no target for input')
  const control = target.closest('button,a[href],input,select,textarea,[role=button],[role=link],[role=menuitem],label')
  const el = control?.control || control || target
  const form = el.form || el.closest('form')
  if (enter && !control && !form && !el.isContentEditable) return
  const submitter = e => e && /^(submit|image)$/.test(e.type)
  const button = submitter(el) ? el : enter && form ? [...form.elements].find(submitter) : null
  const titles = e => [e.getAttribute('aria-label'), e.title, e.alt,
    e.matches('input,textarea,select,form') || e.isContentEditable ? '' : e.innerText || e.textContent,
    e.localName === 'input' && (submitter(e) || e.type === 'button') ? e.value : ''].map(clean).filter(Boolean)
  const sensitive = e => e.type === 'password' || /(?:cc[-_ ]?(?:num|exp|name|csc)|card|cvc|cvv|expiry|payment|карт[аы])/i.test(
    [e.autocomplete, e.name, e.id, e.placeholder, e.getAttribute('aria-label')].join(' '))
  const labels = el === target ? titles(el) : titles(el).concat(titles(target))
  const navigation = !form && el.matches('a[href]:not([role="button" i])') && el.protocol !== 'javascript:'
  const pattern = navigation
    ? /(?:^|[^\p{L}\p{N}])(?:delete|remove|unsubscribe|log[\s-]*out|sign[\s-]*out|удалить|отписаться|выйти)(?![\p{L}\p{N}])/iu
    : risky
  const consent = !form && el.matches('button,[role="button" i],input[type=button],input[type=submit],input[type=image]') &&
    el.parentElement?.closest(['cookie', 'consent', 'onetrust', 'didomi', 'cmp', 'gdpr']
      .map(key => '[id*="' + key + '" i],[class*="' + key + '" i]').join(','))
  const word = !consent && [...labels, ...(button && button !== el ? titles(button) : [])].find(t => pattern.test(t))
  let reason = submit ? 'submit' : word
  if (!reason && !navigation && !consent && (enter || button)) {
    if (sensitive(el) || (form && [...form.elements].some(sensitive))) reason = 'payment or password field'
    else if (form) {
      const method = button?.hasAttribute('formmethod') ? button.formMethod : form.method
      const action = button?.hasAttribute('formaction') ? button.formAction : form.action
      if (method === 'post' && new URL(action, location.href).origin !== location.origin) reason = 'cross-origin POST'
    }
  }
  if (reason && !confirmed) {
    if (!/^\d+$/.test(el.getAttribute('data-mg'))) {
      let n = 0
      for (const x of document.querySelectorAll('[data-mg]')) n = Math.max(n, +x.getAttribute('data-mg') || 0)
      el.setAttribute('data-mg', ++n)
    }
    const name = (word || labels[0] || el.type || el.localName).slice(0, 70)
    const where = location.host || location.protocol.slice(0, -1) + ' page'
    const action = enter ? 'Enter on' : submit ? 'submit' : 'click'
    const why = word || submit ? '' : ' (' + reason + ')'
    throw new Error(stop + action + ' ' + el.localName + ' «' + name + '» @' + el.getAttribute('data-mg') +
      ' on ' + where + why + '. To run it, repeat with confirm:true')
  }
  if (submit) {
    if (!form) throw new Error('submit: no form')
    form.requestSubmit(submitter(el) ? el : undefined)
  } else if (pin) {
    for (const x of document.querySelectorAll('[data-mg-pick]')) x.removeAttribute('data-mg-pick')
    target.setAttribute('data-mg-pick', '')
  }
}

module.exports = { risky, probeRisk, stop, checkStep }
