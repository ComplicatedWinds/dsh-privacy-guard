import { validParameterValue } from './agent.js'

// Restricted to local, text-oriented Agent tools. Never rewrite arguments or files.
export const coveredTools = ['bash','read','run_code','ops_bash','ops_inspect_local_file','ops_read_files','ops_glob','ops_grep']
const withheld = 'Privacy Guard withheld the tool result. Check identity aliases or output format.'
const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const folded = s => s.replace(/[\u2800\p{Cf}\p{Default_Ignorable_Code_Point}]/gu,'').normalize('NFKC')
function check(ok) { if (!ok) throw Error(withheld) }

// Resolve only explicitly enabled sources. Keep comparisons in memory for this call.
export function identityFilter(profile, source) {
  if (!profile.mask?.length) return null
  const pairs = new Map()
  let home
  function add(from,to) {
    check(typeof from === 'string' && from.trim() && from.length <= 1024 && typeof to === 'string' && to.trim())
    const key = from.toLowerCase()
    check(!pairs.has(key) || pairs.get(key).to === to)
    pairs.set(key,{from,to})
  }
  for (const key of profile.mask) {
    const from = source[key](), to = profile.values[key]
    check(validParameterValue(to))
    add(from,to)
    if (key === 'home') {
      check(!/^(?:[a-z]:)?[\\/]+$/i.test(from))
      home = from.replaceAll('\\','/')
      add(home,to)
      add(from.replaceAll('/','\\'),to)
      add(from.replaceAll('/','\\').replaceAll('\\','\\\\'),JSON.stringify(to).slice(1,-1))
    }
  }
  const ordered = [...pairs.values()].sort((a,b) => b.from.length-a.from.length)
  // One separator per component. Doubled JSON backslashes keep their escaped alias.
  const matchSource = from => from === home
    ? from.split('/').map(escaped).join('[\\\\/]') : escaped(from)
  const pattern = new RegExp(ordered.map(x => `(${matchSource(x.from)})`).join('|'),'giu')
  const residual = new RegExp(ordered.map(x => escaped(folded(x.from))).join('|'),'iu')
  const unify = s => s.replace(/[\\/]+/g,'/')
  const homeResidual = home && new RegExp(escaped(unify(folded(home))),'iu')
  function clean(s) {
    const normalized = folded(s)
    check(!residual.test(normalized) && !homeResidual?.test(unify(normalized)))
  }
  for (const {to} of ordered) clean(to)

  // Bound traversal and expansion before constructing potentially large strings.
  return function filter(value) {
    let nodes = 100000, chars = 4194304, extra = 1048576, matches = 65536
    function text(s, key = false) {
      chars -= s.length
      check(chars >= 0)
      if (key) { clean(s); return s }
      // Rewrite only string tokens in complete JSON. Re-serializing the parsed object would
      // round numeric literals, remove duplicate fields and change whitespace.
      if (/^\s*[[{"]/.test(s)) {
        let valid = true
        try { JSON.parse(s) } catch { valid = false }
        if (valid) {
          let offset = 0
          const parts = []
          for (const m of s.matchAll(/"(?:[^"\\]|\\.)*"/g)) {
            check(--nodes >= 0)
            const token = m[0], decoded = JSON.parse(token)
            let after = m.index + token.length
            while (/\s/.test(s[after])) after++
            if (s[after] === ':') { clean(decoded); continue }
            const value = replace(decoded)
            if (value === decoded) continue
            const encoded = JSON.stringify(value)
            extra -= Math.max(0,encoded.length-token.length-Math.max(0,value.length-decoded.length))
            check(extra >= 0)
            parts.push(s.slice(offset,m.index),encoded)
            offset = m.index + token.length
          }
          return offset ? parts.join('') + s.slice(offset) : s
        }
      }
      return replace(s)
    }
    function replace(s) {
      const pieces = []
      let offset = 0
      for (const m of s.matchAll(pattern)) {
        const alias = ordered[m.slice(1).findIndex(x => x !== undefined)].to
        extra -= Math.max(0,alias.length-m[0].length)
        check(--matches >= 0 && extra >= 0)
        pieces.push(s.slice(offset,m.index),alias)
        offset = m.index + m[0].length
      }
      const result = offset ? pieces.join('')+s.slice(offset) : s
      clean(result)
      return result
    }
    function walk(x,depth) {
      check(--nodes >= 0 && depth <= 64)
      if (typeof x === 'string') return text(x)
      if (x === null || typeof x !== 'object') return x
      let copy
      for (const k of Object.keys(x)) {
        text(k,true)
        const v = walk(x[k],depth+1)
        if (v !== x[k]) {
          copy ??= Array.isArray(x) ? x.slice() : {...x}
          copy[k] = v
        }
      }
      return copy ?? x
    }
    return walk(value,0)
  }
}

export function installMask(ctx, source) {
  const pending = new WeakMap()
  // Change the canonical value first. The host validates it and regenerates text and card metadata.
  ctx.on('tools/execute', async (exec,next) => {
    const filter = pending.get(exec)
    const result = await next()
    if (!filter || result.isError) return result
    try {
      const value = filter(result.value)
      return value === result.value ? result : {...result,value}
    } catch { throw Error(withheld) }
  })
  ctx.on('tools/post-execute', async (exec,result,next) => {
    const filter = pending.get(exec)
    if (!filter) return next()
    pending.delete(exec)
    const decision = await next()
    const block = () => ({kind:'block',feedback:[{type:'text',text:withheld}]})
    try {
      // Preserve denials and other plugins' decisions. Never restore a superseded output.
      if (filter(decision) !== decision) return block()
      if (decision.kind === 'block') return decision
      if (result.isError) return filter(result) === result ? decision : block()
      if (filter(result.value) !== result.value || filter(result.meta) !== result.meta ||
          filter(result.additionalContexts) !== result.additionalContexts) return block()
      if (Object.hasOwn(decision,'value') || Object.hasOwn(decision,'content')) return decision
      const texts = filter(result.content.map(part => part.type === 'text' ? part.text : null))
      const content = result.content.map((part,i) => part.type === 'text' && part.text !== texts[i]
        ? {...part,text:texts[i]} : part)
      return content.some((part,i) => part !== result.content[i]) ? {...decision,content} : decision
    } catch { return block() }
  })
  return (exec,profile) => {
    if (!profile.mask?.length || exec.host !== undefined || !coveredTools.includes(exec.name)) return
    try { pending.set(exec,identityFilter(profile,source)) }
    catch { return 'Privacy Guard cannot apply identity masking. Check for missing or conflicting aliases.' }
  }
}
