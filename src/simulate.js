import { actions, noSendDemo, uses } from './policy.js'

function assert(ok) { if (!ok) throw new Error('invalidSample') }
export function tableSample(text, outbound) {
  assert(typeof text === 'string' && text.length <= 32768)
  const rows = JSON.parse(text)
  assert(Array.isArray(rows) && rows.length && rows.length <= 32)
  const out = Object.create(null), names = new Set()
  for (const row of rows) {
    assert(row && typeof row.name === 'string' && /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(row.name) && !names.has(row.name))
    names.add(row.name)
    assert(['MOCK','EMPTY','HIDDEN'].includes(row.view))
    if (row.view === 'HIDDEN') continue
    assert(['number','boolean','date','enum','text','list'].includes(row.type))
    let value = row.value
    if (row.view === 'EMPTY') value = row.type === 'text' ? '' : row.type === 'list' ? [] : null
    else {
      switch (row.type) {
        case 'number': assert(Number.isFinite(value)); break
        case 'boolean': assert(typeof value === 'boolean'); break
        case 'date': assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toISOString().slice(0,10) === value); break
        case 'enum': assert(Array.isArray(row.options) && typeof value === 'string' && row.options.includes(value)); break
        case 'text': assert(typeof value === 'string'); break
        case 'list': assert(Array.isArray(value) && value.every(x => typeof x === 'string')); break
        default: assert(false)
      }
    }
    if (!outbound || row.share === true) out[row.name] = value
  }
  assert(Object.keys(out).length > 0)
  return JSON.stringify(out)
}
export function sampleOf(item, rule, mock, outbound = false) {
  if (rule.view === 'HIDDEN') return null
  if (rule.view === 'EMPTY') return ['browser','folder'].includes(item.kind || item.id) ? '[]' : '""'
  if (rule.view === 'MOCK') {
    try {
      if (!mock?.trim()) return null
      return item.kind === 'table' ? tableSample(mock, outbound) : mock
    } catch { return null }
  }
  return {REAL:'[example]',LOCKED:'[example]',MINIMAL:'[summary]',ISOLATED:'[sandbox]'}[rule.view] ?? null
}

export const grantKey = q => JSON.stringify([q.workspace,q.task,q.tool,q.id,q.action,q.target,q.purpose,q.part])
export function decide(rule, q, sample, grants = [], now = Date.now()) {
  if (!actions.includes(q.action) || rule.view === 'HIDDEN') return 'unavailable'
  if (q.action === 'write' && ['EMPTY','MINIMAL','MOCK'].includes(rule.view)) return 'readonly'
  if (q.action === 'send') {
    if (rule.hard) return 'hard'
    if (noSendDemo(q.id) && rule.send !== undefined) return 'noSendDemo'
  }
  if (rule[q.action] === undefined) return 'unset'
  if (q.action === 'send') {
    if (!uses.includes(q.purpose) || !rule.purposes?.includes(q.purpose)) return 'noPurpose'
    if (!['demoA','demoB'].includes(q.target)) return 'unknownTarget'
  }
  if (['read','send'].includes(q.action) && !rule.view) return 'needView'
  if (['read','send'].includes(q.action) && sample == null) return 'noSample'
  if (grants.some(g => g.key === grantKey(q) && g.until > now)) return 'granted'
  return rule[q.action]
}

export const durations = { once: 0, task: 0, session: 0, minutes: 15 }
export function issue(rule, q, sample, duration, now = Date.now()) {
  if (!Object.hasOwn(durations,duration) || !['ask','deny'].includes(decide(rule,q,sample))) return null
  return {key: grantKey(q), q, duration, until: duration === 'minutes' ? now + 900000 : Infinity}
}
export function expire(grants, event, now = Date.now()) {
  return grants.filter(g => g.until > now && g.key !== event &&
    event !== 'session' && !(event === 'task' && g.duration !== 'session'))
}
