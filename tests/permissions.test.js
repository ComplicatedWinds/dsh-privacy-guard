import test from 'node:test'
import assert from 'node:assert/strict'
import { protectionChanges, previewAccess, accessFor, groupKeys, importRestrictions, mergeAccess, toolGroups } from '../src/access.js'
import { accessKeys, parameterKeys, effectiveProfile, emptyProfile, reader, readProfiles, saveProfile } from '../src/agent.js'
import { installPermissions } from '../src/permissions.js'
import { blank } from '../src/policy.js'
import { strings } from '../src/strings.js'

const row = (access,scope = '') => ({...emptyProfile(scope),access})
const call = (name='read',key) => ({name,agent:{id:'a'},arguments:{key},signal:new AbortController().signal,callId:'repeat'})
const rule = (exec,settings) => accessFor(exec,settings,reader,parameterKeys)?.mode
const allow = async () => ({kind:'allow'})

test('only named operations and restrictive modes are accepted, old profiles stay inactive', () => {
  const original = {...emptyProfile(''),mask:['computer'],values:{computer:'PC'}}
  assert.deepEqual(readProfiles(saveProfile([],original)),[original])
  assert.equal(rule(call(),original),undefined)
  for (const access of [null,[],{fileList:'allow'},{fileRead:'ask '},{fileWrite:true},{unknown:'deny'},{send:'deny'},{user:null}]) {
    assert.throws(()=>readProfiles(JSON.stringify([row(access)])))
  }
  const active = {...original,access:{user:'ask'}}
  assert.deepEqual(readProfiles(saveProfile([],active)),[active])
  assert.deepEqual(readProfiles(saveProfile([],row({fileList:'deny'}))),[row({fileList:'deny'})])
  assert.deepEqual(readProfiles(saveProfile([active],row({}))),[])
})

test('all resource decisions merge monotonically for every scope and action', () => {
  const modes = [undefined,'ask','deny']
  const layer = (key,mode,scope) => row(mode ? {[key]:mode} : {},scope)
  for (const key of accessKeys) for (const outer of modes) for (const inner of modes) {
    const rows = [layer(key,outer,''),layer(key,inner,'w')]
    const expected = modes[Math.max(modes.indexOf(outer),modes.indexOf(inner))]
    const actions = toolGroups[key]?.map(name=>call(name)) ?? [call(reader,key)]
    for (const exec of actions) {
      assert.equal(rule(exec,effectiveProfile(rows,'w')),expected)
      assert.equal(rule(exec,effectiveProfile(rows,'other')),outer)
    }
  }
})

test('search counts as both listing and reading, blocked tool names always win', () => {
  const settings = row({fileRead:'ask',fileList:'deny',fileWrite:'deny',commandRun:'ask'})
  assert.equal(rule(call('ops_grep'),settings),'deny')
  assert.equal(rule(call('read'),settings),'ask')
  assert.equal(rule(call('write'),settings),'deny')
  assert.equal(rule(call('ops_bash'),settings),'ask')
  assert.equal(rule(call('run_code'),settings),undefined)
  assert.equal(rule(call('read'),{...settings,blocked:['read']}),'deny')
  assert.equal(rule(call('read_other'),settings),undefined)
  assert.equal(rule(call(reader,'__proto__'),settings),'deny')
})

test('copy saved restrictions respects hidden and locked rules without importing grants or unrelated values', () => {
  const common = {...blank(),rules:{workspace:{read:'ask',write:'deny',send:'deny'},user:{view:'HIDDEN'},clock:{read:'allow',view:'LOCKED'}}}
  const draft = {...blank(),rules:{workspace:{list:'deny'},computer:{read:'allow'},home:{send:'deny'},docs:{read:'deny'}}}
  const copied = importRestrictions({common,draft},parameterKeys)
  assert.deepEqual(copied,{fileRead:'ask',fileList:'deny',fileWrite:'deny',user:'deny',clock:'ask'})
  assert.equal(mergeAccess({fileRead:'deny'},copied).fileRead,'deny')
  assert.throws(()=>importRestrictions({failed:'bad'},parameterKeys))
  assert.throws(()=>importRestrictions({common,draft,stale:['unknown']},parameterKeys))
})

function gate(initial,request) {
  let current = initial, guarded, prepared = 0
  const events = {}
  const ctx = {tools:{guard:fn=>{guarded=fn}},get:name=>name==='approval' && request ? {request}:undefined,
    on:(key,fn)=>{events[key]=fn}}
  const checked = installPermissions(ctx,()=>current,()=>{prepared++})
  return {pre:events['tools/pre-execute'],dispatch:events['tools/execute'],guard:guarded,checked,
    prepared:()=>prepared,update:next=>{current=next}}
}

test('asks once per execution, gives no transferable grant and keeps native decisions', async () => {
  const questions=[]
  const g = gate(row({fileRead:'ask'}), async req=>{questions.push(req);return 'allowed-once'})
  const exec = call()
  assert.equal((await g.pre(exec,allow)).kind,'allow')
  assert.equal(g.guard(call()) !== undefined,true)
  assert.equal(g.guard(exec),undefined)
  assert.equal(await g.dispatch(exec,async()=>42),42)
  assert.equal(g.prepared(),1)
  assert.match(g.guard(exec),/approval/)
  assert.equal(questions.length,1)
  assert.equal(questions[0].signal,exec.signal)
  assert.equal(questions[0].agent,exec.agent)
  assert.ok(questions[0].displayReason.zh.includes(strings.zh.fileRead))
  for (const kind of ['deny','cancel']) {
    assert.equal((await g.pre(call(),async()=>({kind}))).kind,kind)
  }
  assert.equal(questions.length,1)
  const other = {kind:'ask',reason:'additional approval'}
  assert.equal(await g.pre(call(),async()=>other),other)
})

test('absent, failed, rejected and cancelled approvals never reach execution', async () => {
  for (const answer of [undefined,'rejected','unavailable','cancelled','unexpected','throws']) {
    const g = gate(row({fileRead:'ask'}),answer && (async()=>{if(answer==='throws') throw Error('private');return answer}))
    const exec = call()
    const decision = await g.pre(exec,allow)
    assert.equal(decision.kind,answer==='cancelled'?'cancel':'deny')
    assert.doesNotMatch(JSON.stringify(decision),/private/)
    assert.match(g.guard(exec),/approval/)
    assert.equal(g.prepared(),0)
  }
})

test('a changed profile invalidates a pending question or scheduled dispatch', async () => {
  const g = gate(row({fileRead:'ask'},'a'),async()=>{g.update(row({fileRead:'ask'},'b'));return 'allowed-once'})
  const exec = call()
  await g.pre(exec,allow)
  assert.match(g.guard(exec),/approval/)
  g.update(row({fileRead:'deny'}))
  assert.match(g.guard(call()),/Blocked/)
  const scheduled = call('write')
  assert.equal(g.guard(scheduled),undefined)
  g.update(row({fileWrite:'deny'}))
  await assert.rejects(g.dispatch(scheduled,async()=>assert.fail('unexpected execution')),/unavailable/)
  assert.throws(()=>g.checked(scheduled),/unavailable/)
})

test('both locales describe covered groups and explain how to verify approval rules', () => {
  for (const locale of Object.values(strings)) {
    for(const k of [...groupKeys,...parameterKeys,'accessCheck','accessCopyNote','accessScope','accessHint']) assert.ok(locale[k],k)
    assert.match(locale.accessCheck,/privacy_guard_read/)
  }
})

test('the preview and the execution guard agree even when a tool belongs to several groups', () => {
  const parent = {...row({fileList:'deny'}),blocked:[reader]}
  const local = {...row({fileRead:'ask',user:'ask'},'w'),blocked:['write','bash']}
  const merged = effectiveProfile([parent,local],'w')
  const preview = previewAccess(parent,{...local,names:'write， bash,write'},reader,parameterKeys)
  for (const {name,mode} of preview.tools) assert.equal(mode,rule(call(name),merged))
  for (const key of parameterKeys) assert.equal(preview.params[key],'deny')
  assert.equal(preview.tools.find(x=>x.name==='ops_grep').mode,'deny')
  assert.equal(preview.tools.find(x=>x.name==='read').mode,'ask')
  assert.deepEqual(preview.blocked,[reader,'write','bash'])
})

test('host-only approval cannot move a call into another workspace or a different policy', async () => {
  for (const changed of [row({},'two'),row({fileWrite:'deny'},'one')]) {
    const gateForScope = gate(row({},'one'))
    const exec = call()
    const decision = await gateForScope.pre(exec,async()=>({kind:'ask'}))
    assert.equal(decision.kind,'ask')
    gateForScope.update(changed)
    assert.ok(gateForScope.guard(exec))
    assert.equal(gateForScope.prepared(),0)
  }
})

test('a native approval does not replace required plugin approval when an upstream hook skips the plugin', () => {
  const guarded = gate(row({fileRead:'ask'}))
  assert.ok(guarded.guard(call()))
  assert.equal(guarded.prepared(),0)
})

test('same-scope host decisions still pass and rejected decisions do not mint permission', async () => {
  const g = gate(row({},'one'))
  const exec = call()
  assert.equal((await g.pre(exec,async()=>({kind:'ask'}))).kind,'ask')
  g.update(row({},'one'))
  assert.equal(g.guard(exec),undefined)
  assert.equal(await g.dispatch(exec,async()=>7),7)
})

test('confirmation shows revoked blocks and masks even when the final selection is empty', () => {
  const base = {...row({}),blocked:['bash','write'],mask:['home'],values:{home:'PrivateAlias'}}
  assert.deepEqual(protectionChanges(base,[],[]),[
    {field:'blocked',label:'removed',keys:['bash','write']},
    {field:'mask',label:'removed',keys:['home']},
  ])
  assert.deepEqual(protectionChanges(base,['write','bash'],['home']),[])
  assert.deepEqual(protectionChanges(row({}),['ops_bash'],['computer']),[
    {field:'blocked',label:'added',keys:['ops_bash']},
    {field:'mask',label:'added',keys:['computer']},
  ])
  for(const t of Object.values(strings)) for(const k of ['invalidInherited','inheritsClock','protectionRemoved','protectionAdded','clockRequired','toolNameHint','parameterHint']) assert.ok(t[k],k)
})
