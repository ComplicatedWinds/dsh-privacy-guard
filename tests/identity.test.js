import test from 'node:test'
import assert from 'node:assert/strict'
import {sameProfile, effectiveProfile, emptyProfile, readProfiles, saveProfile} from '../src/agent.js'
import {identityFilter, installMask, coveredTools} from '../src/identity.js'
import {strings} from '../src/strings.js'

const sources = {computer:() => 'PC.[17]+', user:() => 'MockAlice', home:() => 'C:/Users/MockAlice'}
const row = {...emptyProfile(''),mask:['user','computer','home'],values:{user:'Guest',computer:'LAB-$&',home:'D:/Demo'}}
const mask = identityFilter(row,sources)

test('old rows stay off and inactive fields never resolve machine data', () => {
  const previous = {...emptyProfile(''),values:row.values}
  const [loaded] = readProfiles(saveProfile([],previous))
  assert.equal(identityFilter(loaded,null),null)
  assert.equal(identityFilter({...row,mask:['user']},{user:sources.user})('MockAlice'),'Guest')
  for (const mask of [['user','user'],['clock'],['env'],['__proto__'],'user',null]) {
    assert.throws(()=>readProfiles(JSON.stringify([{...row,mask}])))
  }
  assert.throws(()=>readProfiles(JSON.stringify([{...row,values:{}}])))
})

test('workspace adds protection and can change aliases without disabling global selections', () => {
  const global = {...row,mask:['computer']}
  const local = {...emptyProfile('w'),mask:['user'],values:{computer:'OTHER',user:'Tester'}}
  const raw = saveProfile([global],local)
  assert.doesNotMatch(raw,/MockAlice|PC.[17]/)
  const rows = readProfiles(raw)
  assert.equal(identityFilter(effectiveProfile(rows,'w'),sources)('PC.[17]+ MockAlice'),'OTHER Tester')
  assert.equal(identityFilter(effectiveProfile(rows,'x'),sources)('PC.[17]+ MockAlice'),'LAB-$& MockAlice')
  assert.deepEqual(readProfiles(saveProfile(rows,emptyProfile('w'))),[global])
})

test('one pass handles literal replacements, repeated names, longest path, slash and JSON variants', () => {
  const win = sources.home().replaceAll('/','\\')
  for (const path of [win,sources.home(),win.toLowerCase()]) {
    assert.equal(mask(path+'/test MockAlice pc.[17]+ MockAlice'),'D:/Demo/test Guest LAB-$& Guest')
  }
  assert.equal(JSON.parse(mask(JSON.stringify({win}))).win,'D:/Demo')
  const special = identityFilter({...row,values:{...row.values,home:'D:\\Guest'}},sources)
  assert.equal(JSON.parse(special(JSON.stringify({win}))).win,'D:\\Guest')
})

test('copy-on-write preserves data types, own proto keys, unchanged branches and original object', () => {
  const base = Object.freeze({n:[true,42,null],nested:Object.freeze(['MockAlice'])})
  const out = mask(base)
  assert.equal(out.n,base.n)
  assert.deepEqual(out.nested,['Guest'])
  assert.equal(base.nested[0],'MockAlice')
  assert.equal(mask(out),out)
  const own = mask(JSON.parse('{"__proto__":"MockAlice"}'))
  assert.equal(own.__proto__,'Guest')
  assert.equal(Object.getPrototypeOf(own),Object.prototype)
})

test('ambiguous identities, sensitive keys, residual variants and excessive expansion are withheld', () => {
  assert.throws(()=>identityFilter(row,{...sources,user:sources.computer}))
  assert.throws(()=>identityFilter(row,{...sources,home:()=>'/'}))
  assert.throws(()=>identityFilter({...row,values:{...row.values,home:'xMOCKALICE'}},sources))
  for (const v of ['ＭockAlice','Mock\u200bAlice',{'MockAlice':0},'x'.repeat(4194305)]) {
    assert.throws(()=>mask(v),e => e.message.includes('withheld') && !e.message.includes('MockAlice'))
  }
  assert.throws(()=>mask(Array(66).fill(0).reduce(x=>[x],1)))
  const huge = identityFilter({...row,mask:['user'],values:{user:'z'.repeat(512)}},sources)
  assert.throws(()=>huge('MockAlice'.repeat(3000)))
  assert.throws(()=>mask('MockAlice'.repeat(65537)))
})

function hooks(source=sources) {
  const events = {}
  const prepare = installMask({on:(name,cb)=>{events[name]=cb}},source)
  const dispatch = (exec,result) => events['tools/execute'](exec,async()=>result)
  const post = (exec,result,d={kind:'accept'}) => events['tools/post-execute'](exec,result,async()=>d)
  return {prepare,dispatch,post}
}
const result = {isError:false,value:{logs:['MockAlice']},content:[{type:'text',text:'MockAlice'}]}
test('foreign and remote calls stay untouched and an unavailable local identity denies preparation', async () => {
  let calls = 0
  const {prepare,dispatch} = hooks({user:()=>{calls++;throw Error('private')}})
  for (const exec of [{name:'not_controlled'},{name:'bash',host:{id:'remote'}}]) {
    assert.equal(prepare(exec,row),undefined)
    assert.equal(await dispatch(exec,result),result)
  }
  assert.equal(calls,0)
  assert.match(prepare({name:'bash'},row),/cannot apply/)
  assert.equal(calls,1)
})

test('concurrent calls keep their own snapshots even for identical names and call IDs', async () => {
  const {prepare,dispatch,post} = hooks()
  await Promise.all(Array.from({length:80},async (_,i)=>{
    const exec = {name:coveredTools[i%coveredTools.length],callId:'same'}
    const user = 'Guest-'+i
    assert.equal(prepare(exec,{...row,values:{...row.values,user}}),undefined)
    const out = await dispatch(exec,result)
    assert.equal(out.value.logs[0],user)
    const d = await post(exec,out)
    assert.deepEqual(d,{kind:'accept',content:[{type:'text',text:user}]})
    assert.equal(await dispatch(exec,result),result)
  }))
})

test('sensitive errors, metadata, contexts and downstream replacements are never restored', async () => {
  const {prepare,post} = hooks()
  const ok = {...result,value:0}
  async function finish(res,d) {const e={name:'run_code'};prepare(e,row);return post(e,res,d)}
  for (const res of [result,{...ok,meta:{path:'MockAlice'}},{...ok,additionalContexts:['MockAlice']},{...ok,isError:true,error:{message:'MockAlice'}}]) {
    const d = await finish(res)
    assert.equal(d.kind,'block');assert.doesNotMatch(JSON.stringify(d),/MockAlice/)
  }
  assert.equal((await finish(ok,{kind:'accept',value:'MockAlice'})).kind,'block')
  for (const d of [{kind:'block',feedback:[]},{kind:'accept',content:[]},{kind:'accept',value:7}]) assert.equal(await finish(ok,d),d)
})

test('both languages describe verification and the limits of result masking', () => {
  for (const t of [strings.zh,strings.en]) {
    for (const k of ['guideTitle','guideScope','guideValues','guideClock','guideTest','guideDisable','guideLimits','maskHint','maskHeading','maskGlobal','maskConfirm']) assert.ok(t[k],k)
    assert.match(t.guideTest,/DEMO-PC/)
  }
})

test('saving one layer preserves drafts based on an unchanged layer and rejects competing edits', () => {
  const local = {...emptyProfile('dev'),values:{user:'Anon'}}
  const rows = readProfiles(saveProfile([local],row))
  assert.equal(sameProfile(local,rows.find(x=>x.scope==='dev')),true)
  assert.equal(sameProfile(local,{...local,mask:['user']}),false)
  assert.equal(sameProfile(local,{...local,values:{user:'Different'}}),false)
  assert.equal(sameProfile(local,{...local,scope:'other'}),false)
})

test('home-only masking recognizes mixed Windows separators and protects normalized path variants', () => {
  const slash = String.fromCharCode(92)
  const user = 'ExampleProfile'
  const source = {home:()=>['C:','Profiles',user].join(slash)}
  const profile = {mask:['home'],values:{home:'D:/Demo'}}
  const filter = identityFilter(profile,source)
  for (const left of [slash,'/']) for (const right of ['/',slash]) {
    const path = ['c:',left,'Profiles',right,user,'/test'].join('')
    assert.equal(filter(path),'D:/Demo/test')
    assert.throws(()=>filter({[path]:1}))
    assert.throws(()=>identityFilter({...profile,values:{home:path}},source))
  }
  for (const sep of [slash+'/',slash.repeat(3),'//','／']) {
    const path = 'C:'+sep+'Profiles/'+user
    assert.throws(()=>filter(path))
  }
})

test('home path residuals are checked even when another enabled source matches part of the path', () => {
  const filter = identityFilter({mask:['computer','home'],values:{computer:'Demo',home:'Z:/Public'}},
    {computer:()=> 'LAB',home:()=> 'C:/Profiles/Tester'})
  assert.throws(()=>filter('C:/Profiles/Te\u200bster LAB'))
})

test('blank-looking values never become new parameters or active aliases', () => {
  for (const value of ['\u1160','\u3164','\uffa0','\u115f','\u2800\u1160','\u0300\u3164','a\u2028b']) {
    const invalid = {...emptyProfile(''),values:{user:value},mask:['user']}
    assert.throws(()=>saveProfile([],invalid))
    assert.throws(()=>identityFilter(invalid,sources))
  }
})

test('serialized text preserves string escapes, whitespace, duplicate fields and exact number lexemes', () => {
  const alias = 'D:' + String.fromCharCode(92) + 'Test'
  const filter = identityFilter({mask:['home'],values:{home:alias}}, {home:()=> 'C:/Users/ExampleUser'})
  const token = JSON.stringify(alias)
  const prefix = ' { "id":90071992547409931234, "x":1.000e+4, '
  const value = prefix + '"p":"C:/Users/ExampleUser","p":"C:/Users/ExampleUser" } '
  assert.equal(filter(value),prefix + '"p":'+token+',"p":'+token+' } ')
  assert.equal(JSON.parse(filter(value)).p,alias)
  assert.equal(filter(filter(value)),filter(value))
  assert.throws(()=>filter('{"C:/Users/ExampleUser": 0}'))
})

test('masking encoded JSON string values cannot add fields or alter unrelated JSON', () => {
  const alias = 'Demo","extra":"field'
  const filter = identityFilter({mask:['user'],values:{user:alias}},{user:()=> 'ExampleUser'})
  const text = '{"owner":"ExampleUser","items":["Example\\u0055ser"]}'
  assert.deepEqual(JSON.parse(filter(text)),{owner:alias,items:[alias]})
  assert.equal(filter('prefix: ExampleUser'),'prefix: '+alias)
  assert.equal(filter('[1.00, 2.000, null]'),'[1.00, 2.000, null]')
  assert.equal(filter('{bad ExampleUser'),'{bad '+alias)
})
