import { accessFor } from './access.js'
import { parameterKeys, reader, sameProfile } from './agent.js'
import { strings } from './strings.js'

const blocked = 'Blocked by the Agent tool policy.'
const unavailable = 'Agent policy unavailable. Check the privacy guard settings.'
const rejected = 'Privacy Guard requires approval for this call. Approval was not granted.'
const denied = reason => ({kind:'deny',reason})

export function installPermissions(ctx, profile, prepareMask) {
  // The final guard is authoritative even if another listener skips our pre-execute hook.
  const started = new WeakMap()
  const approved = new WeakSet()
  const permitted = new WeakMap()
  ctx.on('tools/pre-execute',async (exec,next) => {
    if (!exec.agent) return next()
    let before,rule
    try {
      before = profile(exec.agent)
      rule = accessFor(exec,before,reader,parameterKeys)
    } catch { return denied(unavailable) }
    if (rule?.mode === 'deny') return denied(blocked)
    // Host-only approval may pause after this hook has returned. Keep its original scope too.
    started.set(exec,before)
    const decision = await next()
    if (rule?.mode !== 'ask' || !['allow','ask'].includes(decision.kind)) return decision
    if (exec.signal.aborted) return {kind:'cancel'}
    try {
      const approval = ctx.get('approval')
      if (!approval || !sameProfile(before,profile(exec.agent))) return denied(rejected)
      const labels = t => rule.keys.map(k => t[k]).join(' · ')
      const en = `Privacy Guard · ${labels(strings.en)} · ${exec.name}. Allow this call once?`
      const zh = `信息安全中心 · ${labels(strings.zh)} · ${exec.name}。仅允许本次调用？`
      const result = await approval.request({agent:exec.agent,toolName:exec.name,callId:exec.callId,
        reason:en,displayReason:{en,zh},signal:exec.signal})
      if (result === 'cancelled' || exec.signal.aborted) return {kind:'cancel'}
      if (result !== 'allowed-once') return denied(rejected)
      approved.add(exec)
      return decision
    } catch { return denied(rejected) }
  })
  ctx.tools.guard(exec => {
    if (!exec.agent) return
    const before = started.get(exec)
    started.delete(exec)
    const ticket = approved.has(exec)
    approved.delete(exec)
    try {
      const current = profile(exec.agent)
      const rule = accessFor(exec,current,reader,parameterKeys)
      if (rule?.mode === 'deny') return blocked
      if (before && !sameProfile(before,current)) return rejected
      if (rule?.mode === 'ask' && !ticket) return rejected
      const failure = prepareMask(exec,current)
      if (failure) return failure
      permitted.set(exec,current)
    } catch { return unavailable }
  })
  // An exclusive call may have waited in the scheduler after approval.
  function checkedProfile(exec) {
    const snapshot = permitted.get(exec)
    if (!snapshot || !sameProfile(snapshot,profile(exec.agent))) throw Error(unavailable)
    return snapshot
  }
  ctx.on('tools/execute',async (exec,next) => {
    if (exec.agent) checkedProfile(exec)
    return next()
  })
  return checkedProfile
}
