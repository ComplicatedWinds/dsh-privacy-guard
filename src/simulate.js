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
    assert(row.share === undefined || typeof row.share === 'boolean')
    assert(['number','boolean','date','enum','text','list'].includes(row.type))
    let value = row.value
    if (row.view === 'EMPTY') value = row.type === 'text' ? '' : row.type === 'list' ? [] : null
    else {
      switch (row.type) {
        case 'number': assert(Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value))); break
        case 'boolean': assert(typeof value === 'boolean'); break
        case 'date': assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toISOString().slice(0,10) === value); break
        case 'enum': assert(Array.isArray(row.options) && row.options.every(x => typeof x === 'string') && typeof value === 'string' && row.options.includes(value)); break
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

export function sampleView(row, view) {
  return {view,share:false,value:view === 'MOCK' && row.type === 'boolean' ? false : undefined}
}

// Invalid input never falls back to a previous selection or the full document.
export function lineSelection(text, lines) {
  if (!text.trim()) return []
  if (text.length > 32768 || /[\r\n\u0085\u2028\u2029]/.test(text)) return null
  const valid = new Set(lines.map(row => row.line)), selected = new Set()
  for (const token of text.split(/[,，]/)) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(token.trim())
    if (!match) return null
    const start = Number(match[1]), end = Number(match[2] ?? match[1])
    if (!valid.has(start) || !valid.has(end) || start > end) return null
    if (start === end) selected.add(start)
    else for (const line of valid) if (line >= start && line <= end) selected.add(line)
  }
  return [...selected].sort((a,b) => a-b)
}

// Multi-line text is opt-in. Structured samples already use field-level sharing.
export function excerpts(item, rule, mock) {
  if (rule.view !== 'MOCK' || item.kind === 'table' || typeof mock !== 'string') return []
  const lines = mock.split(/\r\n|[\r\n\u0085\u2028\u2029]/)
  if (lines.length < 2) return []
  return lines.flatMap((text,i) => text.trim() ? [{line:i+1,text}] : [])
}
export function outboundSample(item, rule, mock, selected = []) {
  const lines = excerpts(item,rule,mock)
  if (!lines.length) return {part:null, sample:sampleOf(item,rule,mock,true)}
  const included = new Set(selected)
  const chosen = lines.filter(row => included.has(row.line))
  return {
    part:chosen.map(row => row.line).join(', '),
    sample:chosen.length ? chosen.map(row => row.text).join('\n') : null,
  }
}

// Keep the exact approved payload in this panel only. Never put it in the UI key.
function snapshot(rule,sample) {
  return JSON.stringify([rule.view,rule.list,rule.read,rule.write,rule.send,rule.hard,rule.purposes,sample])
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
  if (q.action === 'send' && q.part === '') return 'needLines'
  if (['read','send'].includes(q.action) && sample == null) return 'noSample'
  const key = grantKey(q)
  if (grants.some(g => g.key === key && g.until > now && g.snapshot === snapshot(rule,sample))) return 'granted'
  if (rule.view === 'LOCKED' && ['read','send'].includes(q.action) && rule[q.action] === 'allow') return 'ask'
  return rule[q.action]
}

export const durations = { once: 0, task: 0, session: 0, minutes: 15 }
export function issue(rule, q, sample, duration, now = Date.now()) {
  if (!Object.hasOwn(durations,duration) || !['ask','deny'].includes(decide(rule,q,sample))) return null
  return {key: grantKey(q), q:{...q}, snapshot:snapshot(rule,sample), duration, until: duration === 'minutes' ? now + durations.minutes * 60000 : Infinity}
}
export function expire(grants, event, now = Date.now()) {
  return grants.filter(g => g.until > now && g.key !== event &&
    event !== 'session' && !(event === 'task' && g.duration !== 'session'))
}

export function remainingTime(until, now = Date.now()) {
  if (!Number.isFinite(until)) return null
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2,'0')).join(':')
}

export function execute(rule,query,sample,grants,now = Date.now()) {
  const live = expire(grants,null,now)
  const result = decide(rule,query,sample,live,now)
  if (result !== 'granted') return {result,grants:live,consumed:false}
  const key = grantKey(query)
  const remaining = live.filter(g => g.key !== key || g.duration !== 'once')
  return {result, grants:remaining, consumed:remaining.length < live.length}
}
