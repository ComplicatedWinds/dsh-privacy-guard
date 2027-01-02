import { approvedClock, decide, execute, issue } from '../src/simulate.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {validBlockedNames, applyProfiles, clockText, emptyProfile, effectiveProfile, readParameter, readProfiles, saveProfile, startClock, staticKeys, wallTime, zones} from '../src/agent.js'
import {strings} from '../src/strings.js'

test('settings and key labels are available in both languages', () => {
  for (const lang of [strings.zh,strings.en]) {
    for (const key of [...staticKeys,'clock','timezone','exitHint','agentParams','workApply']) assert.ok(lang[key],key)
  }
  assert.equal(strings.zh.boundary,'此效果仅在Agent全局或工作区中生效，不改变真实的环境。')
  assert.match(strings.zh.exitHint,/Esc/)
})

test('stored clock advances after reopening and crosses midnight without affecting real time', () => {
  const start = startClock('2028-02-29T23:59:58','Asia/Shanghai',10000)
  assert.equal(start.start,Date.UTC(2028,1,29,15,59,58))
  const row = {...emptyProfile(''),clock:start}
  const [again] = readProfiles(saveProfile([],row))
  assert.equal(readParameter(again,'clock',13000),'2028-03-01 00:00:01 Asia/Shanghai')
  assert.equal(readParameter(again,'timezone'),'Asia/Shanghai')
  assert.equal(clockText(start,10000),'2028-02-29 23:59:58 Asia/Shanghai')
})

test('local dates reject gaps, folds, invalid zones and normalized calendar dates', () => {
  for (const text of ['2027-03-14T02:30','2027-11-07T01:30','2027-02-29T00:00','2027-04-31T12:00','']) assert.throws(()=>startClock(text,'America/New_York'))
  assert.throws(()=>startClock('2027-03-14T01:30','Fake/Zone'))
  assert.equal(clockText(startClock('2027-03-14T01:59:59','America/New_York',0),1000),'2027-03-14 03:00:00 America/New_York')
  assert.equal(clockText(startClock('2027-10-03T01:59:59','Australia/Lord_Howe',0),1000),'2027-10-03 02:30:00 Australia/Lord_Howe')
  assert.ok(zones().includes('UTC'))
  assert.equal(wallTime(Date.UTC(2027,0,1),'Asia/Kathmandu'),'2027-01-01T05:45:00')
})

test('workspace values override global values and local denials cannot lift a global denial', () => {
  const global = {...emptyProfile(''),blocked:['global'],values:{computer:'TEST',lang:'zh-CN'}}
  const local = {...emptyProfile('one'),blocked:['local'],values:{computer:'MOCK'}}
  const rows = readProfiles(saveProfile([global],local))
  const scoped = effectiveProfile(rows,'one')
  assert.deepEqual(scoped.blocked,['global','local'])
  assert.equal(readParameter(scoped,'computer'),'MOCK')
  assert.equal(readParameter(scoped,'lang'),'zh-CN')
  for (const key of ['user','clock','timezone','guid','__proto__','toString']) assert.equal(readParameter(scoped,key),null)
  for (const scope of ['two',undefined,'']) assert.deepEqual(effectiveProfile(rows,scope),global)
  assert.deepEqual(readProfiles(saveProfile(rows,emptyProfile('one'))),[global])
  assert.deepEqual(readProfiles(saveProfile([],emptyProfile(''))),[])
})

test('only explicit supported parameters are disclosed by the reader', () => {
  for (const key of staticKeys) {
    const row = {...emptyProfile(''),values:{[key]:'sample-'+key}}
    assert.equal(readParameter(readProfiles(saveProfile([],row))[0],key),'sample-'+key)
  }
  for (const key of ['secrets','serial','guid','product','workspace','docs','context','diagnostics']) {
    assert.throws(()=>saveProfile([],{...emptyProfile(''),values:{[key]:'x'}}))
  }
})

test('reject ambiguous or malformed profiles before activation', () => {
  const base = emptyProfile('w')
  for (const bad of [{blocked:['']},{blocked:['*']},{blocked:[' a']},{clock:{}},{values:{computer:'\u2800'}},{scope:null},{values:{user:'x'.repeat(513)}},{extra:true}]) {
    assert.throws(()=>readProfiles(JSON.stringify([{...base,...bad}])))
  }
  assert.throws(()=>readProfiles(JSON.stringify([base,base])))
  assert.throws(()=>readProfiles('[{"scope":"a","scope":"b","blocked":[],"values":{},"clock":null}]'))
  assert.throws(()=>readProfiles(' '.repeat(65536)+'[]'))
})

test('supported time zones round trip ordinary winter and summer instants', () => {
  for (const zone of zones()) {
    for (const instant of [Date.UTC(2027,0,15,13),Date.UTC(2027,6,15,13)]) {
      assert.equal(startClock(wallTime(instant,zone),zone).start,instant,zone)
    }
  }
})

test('live writes are revision-fenced, reject missing authority and verify readback', async () => {
  const raw = saveProfile([],{...emptyProfile(''),values:{user:'Alice'}})
  let state = {status:'ready',writable:true,revision:4,value:{profiles:'[]'}}, calls = 0
  const form = {getSnapshot:()=>state,mutate:async(ops,rev)=>{
    calls++
    assert.equal(rev,4)
    assert.deepEqual(ops,[{op:'set',path:['profiles'],value:raw}])
    if (calls === 1) return false
    if (calls === 3) state = {...state,revision:5,value:{profiles:raw}}
    return true
  }}
  for (const revision of [undefined,3,5]) assert.equal(await applyProfiles(form,raw,revision),false)
  state.writable = false
  assert.equal(await applyProfiles(form,raw,4),false)
  state.writable = true
  await assert.rejects(applyProfiles(form,'bad',4))
  assert.equal(calls,0)
  for (const expected of [false,false,true]) assert.equal(await applyProfiles(form,raw,4),expected)
  assert.equal(await applyProfiles(form,raw,4),false)
  assert.equal(calls,3)
})

test('clock approval pins only the exact instant for the approved request', () => {
  const rule = {view:'MOCK',read:'ask',send:'ask',purposes:['infer']}
  const now = 1500, grantTime = '2030-01-01 00:00:00 UTC', nextTime = '2030-01-01 00:00:01 UTC'
  for (const action of ['read','send']) {
    const q = {workspace:'one',id:'clock',tool:'reader',action,target:'demoA',purpose:'infer',part:null}
    const g = issue(rule,q,grantTime,'once',now)
    assert.equal(decide(rule,q,nextTime,[g],now+1000),'ask')
    const frozen = approvedClock(rule,q,nextTime,[g],now+1000)
    assert.equal(frozen,grantTime)
    const result = execute(rule,q,frozen,[g],now+1000)
    assert.ok(result.consumed)
    assert.equal(approvedClock(rule,q,nextTime,result.grants,now+1001),nextTime)
    assert.equal(approvedClock(rule,{...q,workspace:'two'},nextTime,[g]),nextTime)
    assert.equal(approvedClock({...rule,hard:true},q,nextTime,[g]),nextTime)
    assert.equal(approvedClock(rule,q,null,[g]),null)
    assert.equal(approvedClock(rule,q,nextTime,[{...g,until:now}],now),nextTime)
  }
})

test('old filler aliases remain editable but are unavailable until corrected', () => {
  const profile = {...emptyProfile(''),values:{user:'\u3164'},mask:['user']}
  const [loaded] = readProfiles(JSON.stringify([profile]))
  assert.equal(readParameter(loaded,'user'),null)
  assert.throws(()=>saveProfile([],loaded))
  const fixed = {...loaded,values:{user:'Guest'}}
  assert.equal(readParameter(readProfiles(saveProfile([],fixed))[0],'user'),'Guest')
})

test('settings and host reject the same invalid tool names and preserve valid exact names', () => {
  for (const names of [['*'],['bad/name'],['a'.repeat(129)],Array.from({length:129},(_,i)=>`n${i}`)]) {
    assert.equal(validBlockedNames(names),false)
    assert.throws(()=>saveProfile([],{...emptyProfile(''),blocked:names}))
  }
  assert.equal(validBlockedNames(['a'.repeat(128),'ops_a.b:c-d']),true)
})
