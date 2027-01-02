import { activeSession } from './compat.js'
import { parseInput } from './input.js'
export const actions = ['list', 'read', 'write', 'send']
export const modes = ['REAL','LOCKED','MOCK','EMPTY','HIDDEN','MINIMAL','ISOLATED']
export const choices = ['deny','ask','allow']
export const uses = ['infer','index','sync','diagnose','improve','train']
export const fields = ['view', ...actions, 'hard', 'purposes']

// The catalog describes resources only. Missing fields mean no plugin policy.
const catalog = [
  ["workspace","file"],
  ["docs","file"],
  ["history","file"],
  ["others","file"],
  ["config","file","MODE=test"],
  ["secrets","file"],
  ["computer","sys","WORKSPACE-PC"],
  ["user","sys","Developer"],
  ["home","sys","C:\\Workspace\\User"],
  ["lang","sys","zh-CN"],
  ["region","sys","CN"],
  ["timezone","sys","UTC+08:00"],
  ["clock","sys"],
  ["os","sys"],
  ["env","sys"],
  ["product","device"],
  ["guid","device"],
  ["serial","device"],
  ["capacity","device"],
  ["network","net"],
  ["endpoint","net"],
  ["browser","app"],
  ["clipboard","app"],
  ["registry","app"],
  ["context","out"],
  ["diagnostics","out"],
]
export const builtins = catalog.map(([id, category, sample]) => ({id, category, sample}))
export const blank = () => ({ version: 1, rules: {}, custom: [] })
export const resources = (...layers) => [...builtins, ...layers.flatMap(layer => layer.custom.map(item => ({...item, category: 'custom'})))]

// The simulator cannot demonstrate sending credentials or unique device IDs.
export const noSendDemo = id => ['secrets','product','guid','serial'].includes(id)

function check(ok) { if (!ok) throw new Error('invalid') }
const record = x => x && typeof x === 'object' && !Array.isArray(x)
const keys = (x, valid) => check(record(x) && Object.keys(x).every(k => valid.includes(k)))
const unique = a => new Set(a).size === a.length

export function validate(layer, parent = blank()) {
  keys(layer, ['version','rules','custom'])
  check(layer.version === 1 && Array.isArray(layer.custom) && layer.custom.length <= 64)
  for (const c of layer.custom) {
    keys(c, ['id','title','kind','path'])
    check(typeof c.id === 'string' && /^custom-[a-f0-9-]{36}$/.test(c.id))
    check(typeof c.title === 'string' && /^[^\x00-\x1f\/\\:]{1,48}$/.test(c.title) && c.title.trim())
    check(['document','folder','table'].includes(c.kind))
    check(typeof c.path === 'string' && c.path.length <= 180)
    if (c.kind === 'table') check(c.path === '')
    else check(c.path.split('/').every(p => /^[^<>:"|?*\\\x00-\x1f]+$/.test(p) && !/[ .]$/.test(p) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(p)))
  }
  const ids = resources(parent, layer).map(x => x.id)
  check(unique(ids))
  keys(layer.rules, ids)
  for (const rule of Object.values(layer.rules)) {
    keys(rule, fields)
    for (const [key, value] of Object.entries(rule)) {
      if (key === 'hard') check(typeof value === 'boolean')
      else if (key === 'purposes') check(Array.isArray(value) && unique(value) && value.every(v => uses.includes(v)))
      else check((key === 'view' ? modes : choices).includes(value))
    }
  }
  return layer
}
export const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b)
function applyLayer(item, base, patch) {
  const result = {...base, ...patch}
  // A protected outbound rule always wins, including over previously saved exceptions.
  if (base.hard) result.hard = true
  if (result.hard || (noSendDemo(item.id) && result.send !== undefined)) result.send = 'deny'
  if (result.view === 'HIDDEN') for (const key of actions) result[key] = 'deny'
  if (['EMPTY','MOCK','MINIMAL'].includes(result.view)) result.write = 'deny'
  if (result.view === 'LOCKED') {
    for (const key of ['read','send']) if (result[key] === 'allow') result[key] = 'ask'
  }
  if (result.purposes?.length === 0) result.send = 'deny'
  return result
}
export function resolve(item, common, local = blank()) {
  // A workspace inherits constrained values, never permissions masked by its parent.
  const inherited = applyLayer(item, {}, common.rules[item.id])
  return applyLayer(item, inherited, local.rules[item.id])
}
export function change(layer, id, key, value) {
  const rules = {...layer.rules}, rule = {...rules[id]}
  if (value === undefined) delete rule[key]
  else rule[key] = value
  if (Object.keys(rule).length) rules[id] = rule
  else delete rules[id]
  return {...layer, rules}
}
export function template(layer) {
  const result = blank()
  // Only explicit built-in fields travel. A snapshot would pin inherited defaults on import.
  for (const {id} of builtins) {
    const rule = layer.rules[id]
    if (!rule) continue
    result.rules[id] = {...rule}
    if (rule.hard || noSendDemo(id)) delete result.rules[id].send
  }
  return JSON.stringify(validate(result), null, 2)
}
export function importDraft(text, layer, parent = blank()) {
  check(text.length <= 65536)
  const incoming = validate(parseInput(text))
  check(!incoming.custom.length)
  let next = layer
  for (const [id, rule] of Object.entries(incoming.rules)) {
    const item = builtins.find(x => x.id === id)
    const inherited = resolve(item, parent)
    const hard = resolve(item, parent, layer).hard
    check(!(hard && rule.hard === false))
    check(!((hard || rule.hard || noSendDemo(id)) && rule.send && rule.send !== 'deny'))
    for (const [field, value] of Object.entries(rule)) {
      // Round trips must not turn a local restriction into an inherited one.
      const explicit = Object.hasOwn(layer.rules[id] ?? {}, field) || (field === 'hard' && value)
      if (explicit || !equal(value, inherited[field])) next = change(next, id, field, value)
    }
  }
  return validate(next, parent)
}
export function workspace(sessions, spaces) {
  return sessionScope(sessions, spaces).space
}

export function sessionScope(sessions, spaces) {
  const active = activeSession(sessions)
  return {session:active?.id, space:active ? owner(active,sessions.byId,spaces) : null}
}

function owner(s, entries, spaces) {
  if (spaces?.phase !== 'ready' || !Array.isArray(spaces.items)) return null
  const seen = new Set()
  while (['subagent','side'].includes(s.origin)) {
    if (seen.has(s.id) || typeof s.parentId !== 'string' || !Object.hasOwn(entries,s.parentId)) return null
    seen.add(s.id)
    s = entries[s.parentId]
  }
  let match = null
  for (const row of spaces.items) {
    if (!Array.isArray(row?.sessionIds)) return null
    if (!row.sessionIds.includes(s.id)) continue
    if (match || typeof row.workspaceId !== 'string' || !row.workspaceId) return null
    match = row
  }
  return match
}

// Deleted global custom resources may still have overrides in other workspaces.
// Only retire missing custom IDs. Unknown built-ins and malformed drafts still fail.
export function loadWorkspace(layer, parent) {
  check(record(layer) && Array.isArray(layer.custom) && record(layer.rules))
  const known = new Set(resources(parent,layer).map(x => x.id))
  const rules = {...layer.rules}
  const stale = Object.keys(rules).filter(k => /^custom-[a-f0-9-]{36}$/.test(k) && !known.has(k))
  for (const key of stale) delete rules[key]
  return {draft:validate({...layer,rules},parent),stale}
}

// A workspace can explicitly exclude all inherited purposes. Without a parent,
// removing the last selection simply restores the absence of a rule.
export function togglePurpose(current, inherited, purpose, checked) {
  const next = checked ? [...current,purpose] : current.filter(v => v !== purpose)
  return next.length || inherited?.length ? next : undefined
}

export function ruleSource(id, layer, parent, local) {
  if (Object.keys(layer.rules[id] || {}).length) return local ? 'local' : 'global'
  return local && Object.keys(parent.rules[id] || {}).length ? 'global' : 'defaults'
}

export function visibleSelection(rows, active, checked) {
  const ids = new Set(rows.map(x => x.id))
  return { current:rows.find(x => x.id === active) ?? rows[0], selected:checked.filter(k => ids.has(k)) }
}

// In-memory edits only. Loading or committing a layer starts a new history.
export function editHistory(draft) {
  return {past:[], draft, future:[]}
}
export function revise(history, action, next) {
  const {past, draft, future} = history
  if (action === 'undo') return past.length
    ? {past:past.slice(0,-1), draft:past.at(-1), future:[draft,...future]} : history
  if (action === 'redo') return future.length
    ? {past:[...past,draft], draft:future[0], future:future.slice(1)} : history
  if (action !== 'edit' || equal(draft,next)) return history
  return {past:[...past.slice(-19),draft], draft:next, future:[]}
}
