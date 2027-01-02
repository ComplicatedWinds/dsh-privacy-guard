import { resolve } from './policy.js'

// These labels describe named calls, not all filesystem or process access.
export const toolGroups = {
  fileList: ['glob','ops_glob','ops_stat','grep','ops_grep'],
  fileRead: ['read','read_image','ops_inspect_local_file','ops_read_files','grep','ops_grep'],
  fileWrite: ['write','edit','apply_patch','ops_write_file','ops_edit_file','ops_remove'],
  commandRun: ['bash','ops_bash'],
  programRun: ['run_code'],
}
export const groupKeys = Object.keys(toolGroups)
const level = value => value === 'deny' ? 2 : value === 'ask' ? 1 : 0
export function stricter(a,b) { return level(a) > level(b) ? a : b }
export function mergeAccess(parent = {}, local = {}) {
  const result = {...parent}
  for (const [key,mode] of Object.entries(local)) result[key] = stricter(result[key],mode)
  return result
}

// Copy only restrictive decisions, never aliases, paths, custom resources or grants.
export function importRestrictions(saved, parameters) {
  if (!saved?.draft || !saved.common || saved.failed || saved.stale?.length) throw Error('invalidDraft')
  const restrictions = {}
  const keep = (key,value) => { if (level(value)) restrictions[key] = value }
  const file = resolve({id:'workspace'},saved.common,saved.draft)
  keep('fileList',file.list)
  keep('fileRead',file.read)
  keep('fileWrite',file.write)
  for (const id of parameters) keep(id,resolve({id},saved.common,saved.draft).read)
  return restrictions
}

export function accessFor(exec, profile, reader, parameters) {
  if (profile.blocked.includes(exec.name)) return {mode:'deny',keys:[]}
  if (!profile.access) return null
  let keys
  if (exec.name === reader) {
    const key = exec.arguments?.key
    if (!parameters.includes(key)) return {mode:'deny',keys:[]}
    keys = [key]
  } else keys = groupKeys.filter(k => toolGroups[k].includes(exec.name))
  const mode = keys.reduce((v,k) => stricter(v,profile.access[k]),undefined)
  return mode ? {mode,keys:keys.filter(k => profile.access[k] === mode)} : null
}

export const blockedNames = names => [...new Set(names.split(/[,，\s]+/u).filter(Boolean))]

// Preview uses the same per-call classifier, including intersecting search rules.
export function previewAccess(parent, row, reader, parameters) {
  const blocked = [...new Set([...(parent?.blocked ?? []),...blockedNames(row.names)])]
  const access = mergeAccess(parent?.access,row.access)
  const mode = (name,key) => accessFor({name,arguments:{key}},{access,blocked},reader,parameters)?.mode
  const tools = [...new Set(Object.values(toolGroups).flat())].map(name => ({name,mode:mode(name)}))
  const params = Object.fromEntries(parameters.map(key => [key,mode(reader,key)]))
  return {blocked,access,tools,params}
}

// Confirm additions and removals without exposing aliases or host identities.
export function protectionChanges(base, blocked, mask) {
  const changes = []
  for (const [field,before,after] of [['blocked',base.blocked,blocked],['mask',base.mask ?? [],mask]]) {
    const prior = new Set(before), next = new Set(after)
    for (const [label,items,other] of [['removed',prior,next],['added',next,prior]]) {
      const keys = [...items].filter(k => !other.has(k))
      if (keys.length) changes.push({field,label,keys})
    }
  }
  return changes
}
