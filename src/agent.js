import { groupKeys, mergeAccess } from './access.js'
import { parseInput } from './input.js'
import { builtins, noSendDemo } from './policy.js'

export const reader = 'privacy_guard_read'
export const identityKeys = ['computer','user','home']
export const staticKeys = builtins.filter(x => x.category !== 'file' && x.category !== 'out' && !noSendDemo(x.id) && !['clock','timezone'].includes(x.id)).map(x => x.id)
export const parameterKeys = [...staticKeys,'clock','timezone']
export const accessKeys = [...groupKeys,...parameterKeys]
export const emptyProfile = scope => ({scope, blocked:[], values:{}, clock:null})

function check(ok) { if (!ok) throw Error('invalidProfile') }
const object = x => x && typeof x === 'object' && !Array.isArray(x)
const shape = (x, names) => object(x) && Object.keys(x).length === names.length && names.every(k => Object.hasOwn(x,k))

export function zones() {
  return [...new Set(['UTC', ...(Intl.supportedValuesOf?.('timeZone') ?? ['Asia/Shanghai','Asia/Tokyo','Europe/London','America/New_York'])])]
}
function formatter(zone) {
  check(typeof zone === 'string' && /^[A-Za-z][A-Za-z0-9_+./-]{0,79}$/.test(zone))
  return new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
}
function local(fmt, instant) {
  const p = Object.fromEntries(fmt.formatToParts(instant).map(x => [x.type,x.value]))
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`
}
export const wallTime = (instant, zone) => local(formatter(zone),instant)

// Interpret the input in the selected zone, independent of the browser zone.
// Both offsets near a DST transition must be tested. Folds and gaps are ambiguous.
export function startClock(input, zone, at = Date.now()) {
  const fmt = formatter(zone)
  const text = input.length === 16 ? input + ':00' : input
  check(/^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(text))
  const nominal = Date.parse(text + 'Z')
  const possible = new Set()
  for (const delta of [-86400000,0,86400000]) {
    const probe = nominal + delta
    const candidate = nominal + probe - Date.parse(local(fmt,probe) + 'Z')
    if (local(fmt,candidate) === text) possible.add(candidate)
  }
  check(possible.size === 1)
  return {zone,start:[...possible][0],at}
}
export function clockText(clock, now = Date.now()) {
  const time = clock.start + (now - clock.at)
  return wallTime(time,clock.zone).replace('T',' ') + ' ' + clock.zone
}

export function validBlockedNames(names) {
  return Array.isArray(names) && names.length <= 128 &&
    names.every(k => typeof k === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(k))
}

export function readProfiles(raw) {
  check(typeof raw === 'string' && raw.length <= 65536)
  const rows = parseInput(raw)
  check(Array.isArray(rows) && rows.length <= 128)
  const seen = new Set()
  for (const row of rows) {
    const fields = ['scope','values','clock','blocked']
    check(object(row))
    for (const optional of ['mask','access']) if (Object.hasOwn(row,optional)) fields.push(optional)
    check(shape(row,fields))
    if (Object.hasOwn(row,'access')) {
      check(object(row.access) && Object.entries(row.access).every(([key,mode]) =>
        accessKeys.includes(key) && (mode === 'ask' || mode === 'deny')))
    }
    const {scope,blocked,values,clock} = row
    check(typeof scope === 'string' && scope.length <= 256 && !/[\x00-\x1f]/.test(scope) && !seen.has(scope))
    seen.add(scope)
    check(validBlockedNames(blocked))
    check(object(values))
    if (Object.hasOwn(row,'mask')) {
      check(Array.isArray(row.mask) && row.mask.length <= identityKeys.length)
      check(new Set(row.mask).size === row.mask.length)
      check(row.mask.every(k => identityKeys.includes(k) && Object.hasOwn(values,k)))
    }
    for (const [k,v] of Object.entries(values)) {
      check(staticKeys.includes(k) && typeof v === 'string' && v.length <= 512 && /[^\s\p{C}\p{M}\u2800]/u.test(v) && !/[\p{Cc}\p{Cf}]/u.test(v))
    }
    if (clock !== null) {
      check(shape(clock,['zone','start','at']) && Number.isSafeInteger(clock.at) && Number.isSafeInteger(clock.start))
      wallTime(clock.start,clock.zone)
      check(clock.at >= 0 && clock.at < 253402300800000 && Math.abs(clock.start) < 253402300800000)
    }
  }
  return rows
}

// Keep older settings editable, but do not save or activate invisible aliases.
export function validParameterValue(value) {
  return typeof value === 'string' && value.length <= 512 &&
    /[^\s\p{C}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u.test(value) &&
    !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value)
}

export function saveProfile(rows, row) {
  check(Object.values(row.values).every(validParameterValue))
  const next = rows.filter(x => x.scope !== row.scope)
  if (row.blocked.length || Object.keys(row.values).length || row.clock || row.access && Object.keys(row.access).length) next.push(row)
  const raw = JSON.stringify(next)
  readProfiles(raw)
  return raw
}

export function effectiveProfile(rows, scope) {
  const common = rows.find(x => x.scope === '') ?? emptyProfile('')
  const local = scope && rows.find(x => x.scope === scope)
  if (!local) return common
  const mask = [...new Set([...(common.mask ?? []),...(local.mask ?? [])])]
  const access = mergeAccess(common.access,local.access)
  return {scope, ...(Object.keys(access).length ? {access} : {}), ...(mask.length ? {mask} : {}), blocked:[...new Set([...common.blocked,...local.blocked])],
    values:{...common.values,...local.values},clock:local.clock ?? common.clock}
}

export function readParameter(profile, key, now = Date.now()) {
  if (profile.clock && key === 'clock') return clockText(profile.clock,now)
  if (profile.clock && key === 'timezone') return profile.clock.zone
  if (staticKeys.includes(key) && Object.hasOwn(profile.values,key) && validParameterValue(profile.values[key])) return profile.values[key]
  return null
}

// Fence the whole settings document. A host acceptance alone does not prove
// the current form still points at the value submitted by this editor.
export async function applyProfiles(form, raw, revision) {
  readProfiles(raw)
  const current = form.getSnapshot()
  if (!Number.isSafeInteger(revision) || current.revision !== revision || !current.writable || current.status !== 'ready') return false
  const ok = await form.mutate([{op:'set',path:['profiles'],value:raw}],revision)
  const accepted = form.getSnapshot()
  return ok && accepted.status === 'ready' && accepted.value?.profiles === raw
}

// Rebase only over unrelated scope edits. applyProfiles still fences the final write.
export function sameProfile(before, current) {
  return before.scope === current.scope && JSON.stringify(before) === JSON.stringify(current)
}
