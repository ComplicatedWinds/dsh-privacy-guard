import { parseInput } from './input.js'
import { actions, blank, choices, equal, loadWorkspace, resolve, resources, validate } from './policy.js'

// Treat incomparable views as requiring a decision. Only known reductions skip it.
function widerView(from, to) {
  if (from === to || to === 'HIDDEN') return false
  return !(from === 'REAL' && ['LOCKED', 'EMPTY', 'MINIMAL', 'MOCK'].includes(to))
}

export function expansions(parent, saved, draft, nextParent = parent) {
  const changes = []
  const removed = saved.custom.filter(old => !draft.custom.some(item => item.id === old.id))
  for (const item of removed) changes.push({item, field: 'remove'})
  for (const item of resources(nextParent, draft)) {
    const before = resolve(item, parent, saved)
    const after = resolve(item, nextParent, draft)
    const add = field => changes.push({item, field, from:before[field], to:after[field]})
    if (widerView(before.view, after.view)) add('view')
    for (const field of actions) {
      const from = before[field], to = after[field]
      if (from === to || to === 'deny') continue
      // Clearing a rule returns control to an unknown host policy.
      if (to === undefined || choices.indexOf(to) > choices.indexOf(from)) add(field)
    }
    // An inherited block can mask the removal of a separate workspace block.
    if ((before.hard && !after.hard) || (saved.rules[item.id]?.hard && !draft.rules[item.id]?.hard)) add('hard')
    if (after.purposes?.some(p => !before.purposes?.includes(p)) || (before.purposes && !after.purposes)) add('purposes')
  }
  return changes
}

// One decision per mounted review. A stale card must never commit a later edit.
export function decision(allow, reject) {
  let pending = true
  const settle = callback => async () => {
    if (!pending) return
    pending = false
    callback()
  }
  return {
    canAnswer: () => pending,
    onAllow: settle(allow),
    onReject: settle(reject),
    cancel: () => { pending = false },
  }
}

// Enumerate only this plugin’s saved workspace layers. Never write them during review.
export function workspaceSnapshot(storage, globalKey) {
  const prefix = globalKey + ':'
  const rows = []
  for (let i=0; i<storage.length; i++) {
    const key = storage.key(i)
    if (key?.startsWith(prefix)) rows.push([key.slice(prefix.length),storage.getItem(key)])
  }
  return rows.sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)
}

export function workspaceRisks(rows, before, after) {
  const risks = []
  const oldResources = new Map(before.custom.map(item => [item.id,item]))
  for (const [encoded, text] of rows) {
    let workspaceId = encoded
    try {
      workspaceId = decodeURIComponent(encoded)
      const layer = parseInput(text)
      const {draft:oldLocal,stale:oldStale} = loadWorkspace(layer,before)
      const {draft:newLocal,stale:newStale} = loadWorkspace(layer,after)
      // Both resolved layers omit retired IDs, so report newly orphaned overrides separately.
      const alreadyStale = new Set(oldStale)
      for (const id of newStale) {
        if (alreadyStale.has(id)) continue
        risks.push({workspaceId,item:oldResources.get(id),field:'overrideLost'})
      }
      for (const change of expansions(before,oldLocal,newLocal,after)) {
        risks.push({...change,workspaceId})
      }
    } catch {
      risks.push({workspaceId,field:'unreadable'})
    }
  }
  return risks
}

// A suspended editor is scoped to its original session and workspace inside one open panel.
export function rememberEditor(editors, scope, {tab,saved,history,active,mocks,text}) {
  const dirty = !equal(saved.draft,history.draft)
  if (saved.failed || (!dirty && !Object.keys(mocks).length && !text)) {
    editors.delete(scope)
    return
  }
  editors.set(scope,{tab:tab === 'grants' ? 'local' : tab,saved,history,active,mocks,text,dirty})
}

export function resumeEditor(editors, scope, loadTab) {
  const prior = editors.get(scope)
  const tab = prior?.tab ?? 'global'
  const current = loadTab(tab)
  if (!prior) return {tab,saved:current}
  const changed = current.failed || prior.saved.raw !== current.raw || prior.saved.text !== current.text
  if (!prior.dirty) return {...prior,saved:current,history:undefined}
  return {...prior,conflict:Boolean(changed)}
}

// Recheck the exact set of reviewed drafts, including additions and removals.
export function saveDraft(storage, globalKey, key, saved, draft, snapshot) {
  if (snapshot && !equal(snapshot,workspaceSnapshot(storage,globalKey))) return null
  if (storage.getItem(globalKey) !== saved.raw || storage.getItem(key) !== saved.text) return null
  const local = key !== globalKey
  const text = JSON.stringify(validate(draft, local ? saved.common : blank()))
  storage.setItem(key, text)
  return {raw:local ? saved.raw : text, common:local ? saved.common : draft, text, draft, stale:[]}
}
