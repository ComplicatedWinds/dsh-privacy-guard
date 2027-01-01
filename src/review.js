import { actions, blank, choices, resolve, resources, validate } from './policy.js'

// Treat incomparable views as requiring a decision. Only known reductions skip it.
function widerView(from, to) {
  if (from === to || to === 'HIDDEN') return false
  return !(from === 'REAL' && ['LOCKED', 'EMPTY', 'MINIMAL', 'MOCK'].includes(to))
}

export function expansions(parent, saved, draft) {
  const changes = []
  const removed = saved.custom.filter(old => !draft.custom.some(item => item.id === old.id))
  for (const item of removed) changes.push({item, field: 'remove'})
  for (const item of resources(parent, draft)) {
    const before = resolve(item, parent, saved)
    const after = resolve(item, parent, draft)
    const add = field => changes.push({item, field, from:before[field], to:after[field]})
    if (widerView(before.view, after.view)) add('view')
    for (const field of actions) {
      const from = before[field], to = after[field]
      if (from === to || to === 'deny') continue
      // Clearing a rule returns control to an unknown host policy.
      if (to === undefined || choices.indexOf(to) > choices.indexOf(from)) add(field)
    }
    if (before.hard && !after.hard) add('hard')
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

// Compare both loaded layers immediately before writing this browser’s draft.
export function saveDraft(storage, globalKey, key, saved, draft) {
  if (storage.getItem(globalKey) !== saved.raw || storage.getItem(key) !== saved.text) return null
  const local = key !== globalKey
  const text = JSON.stringify(validate(draft, local ? saved.common : blank()))
  storage.setItem(key, text)
  return {raw:local ? saved.raw : text, common:local ? saved.common : draft, text, draft, stale:[]}
}
