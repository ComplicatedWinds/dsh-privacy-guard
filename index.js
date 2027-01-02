import { homedir, hostname, userInfo } from 'node:os'
import { installMask } from './src/identity.js'
import { createRequire } from 'node:module'
import { isAbsolute, join } from 'node:path'
import { effectiveProfile, readParameter, readProfiles, reader, staticKeys } from './src/agent.js'

export const name = 'dsh-privacy-guard'

// Use the current installation's Cordis schema and canonical tool contracts.
// Legacy hosts keep their client-only features and expose no live settings.
function runtime(dir) {
  if (!dir || !isAbsolute(dir)) return null
  try {
    const load = createRequire(join(dir,'package.json'))
    const z = load('@deepseek-ai/schemastery')
    const { ToolsService, defineTool } = load('@deepseek-ai/dsh-tools')
    const { scopeChainOf } = load('@deepseek-ai/dsh-scope')
    const workspace = load('@deepseek-ai/dsh-workspace').default
    if (!ToolsService?.prototype.guard || !defineTool || !scopeChainOf || !workspace?.prototype.resolveBySession) return null
    const schema = z.object({profiles:z.string().default('[]').volatile()})
    return {schema, defineTool, scopeChainOf}
  } catch { return null }
}
const host = runtime(process.env.DSH_INSTALL_DIR)
export const Config = host?.schema
export const inject = host ? ['tools','workspaceRegistry'] : []

export function apply(ctx, config) {
  if (!host) return
  let previous, rows
  function profile(agent) {
    const raw = config.profiles.get()
    if (raw !== previous) {
      rows = readProfiles(raw)
      previous = raw
    }
    let scope
    for (const owner of host.scopeChainOf(agent)) {
      if (typeof owner.id !== 'string') continue
      const space = ctx.workspaceRegistry.resolveBySession(owner.id)
      if (space) { scope = space.id; break }
    }
    return effectiveProfile(rows,scope)
  }
  const prepareMask = installMask(ctx,{computer:hostname,user:() => userInfo().username,home:homedir})
  ctx.tools.guard(exec => {
    if (!exec.agent) return
    try {
      const current = profile(exec.agent)
      if (current.blocked.includes(exec.name)) return 'Blocked by the Agent tool policy.'
      return prepareMask(exec,current)
    } catch { return 'Agent policy unavailable. Check the privacy guard settings.' }
  })
  ctx.tools.register(host.defineTool({
    name:reader,
    description:'Read one user-configured simulated Agent parameter. Never returns a real machine value. An unset key is unavailable.',
    parameters:{key:{type:'string',required:true,description:['clock','timezone',...staticKeys].join(', ')}},
    output:{schema:{type:'string'},render:(_args,value) => [{type:'text',text:value}]},
    async execute({key},exec) {
      if (!exec.agent) throw Error('Agent required')
      const value = readParameter(profile(exec.agent),key)
      if (value === null) throw Error('Parameter unavailable')
      return value
    },
  }))
}
