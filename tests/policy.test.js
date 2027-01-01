import test from 'node:test'
import assert from 'node:assert/strict'
import { ruleSource, togglePurpose, loadWorkspace, visibleSelection, actions, builtins, fields, modes, uses, choices, resources, blank, change, importDraft, resolve, template, validate, workspace } from '../src/policy.js'
import { decide, expire, grantKey, issue, sampleOf, tableSample } from '../src/simulate.js'
import { decision, expansions, saveDraft } from '../src/review.js'
import { strings } from '../src/strings.js'
const resource = id => builtins.find(x => x.id === id)
const base = id => resolve(resource(id),blank())
const q = {workspace:'w1',task:'demo',tool:'reader',id:'docs',action:'read',target:null,purpose:null,part:null}
const send = {...q,action:'send',target:'demoA',purpose:'infer',part:'first'}
const rule = {view:'REAL',read:'ask',send:'deny',purposes:['infer']}

test('a view override cannot revive access hidden by the parent', () => {
  const item = resource('workspace')
  const parent = change(blank(),item.id,'view','HIDDEN')
  const real = change(blank(),item.id,'view','REAL')
  for (const field of actions) assert.equal(resolve(item,parent,real)[field],'deny')
  const ask = change(real,item.id,'read','ask')
  assert.deepEqual(expansions(parent,blank(),ask).map(x => x.field),['view','read'])
  const locked = change(change(blank(),item.id,'read','allow'),item.id,'view','LOCKED')
  assert.equal(resolve(item,locked,real).read,'ask')
  const mock = change(blank(),item.id,'view','MOCK')
  assert.equal(resolve(item,mock,real).write,'deny')
})

test('review covers the full action order, including reset and returning to inheritance', () => {
  const levels = ['deny','ask','allow']
  for (const field of actions) for (const [i,from] of levels.entries()) for (const [j,to] of levels.entries()) {
    const before = change(blank(),'workspace',field,from)
    const after = change(blank(),'workspace',field,to)
    const risks = expansions(blank(),before,after)
    assert.deepEqual(risks.map(x => [x.field,x.from,x.to]), j > i ? [[field,from,to]] : [])
  }
  const deny = change(blank(),'workspace','read','deny')
  assert.deepEqual(expansions(blank(),deny,blank()).map(x => x.field),['read'])
  assert.deepEqual(expansions(deny,blank(),deny),[])
  const batch = ['docs','history'].reduce((d,id) => change(d,id,'write','ask'),blank())
  assert.deepEqual(expansions(blank(),blank(),batch).map(x => x.item.id),['docs','history'])
})

test('review detects incomparable views, purpose additions, forbidden exceptions and removal', () => {
  const risks = (a,b) => expansions(blank(),a,b).map(x => x.field)
  assert.deepEqual(risks(blank(),change(blank(),'config','view','MINIMAL')),['view'])
  assert.deepEqual(risks(blank(),change(blank(),'workspace','view','HIDDEN')),[])
  assert.deepEqual(risks(blank(),change(blank(),'docs','purposes',['train'])),['purposes'])
  const hard = change(blank(),'workspace','hard',true)
  assert.deepEqual(risks(hard,blank()),['send','hard'])
  assert.deepEqual(risks(blank(),change(blank(),'secrets','send','allow')),[])
  const custom = {id:'custom-12345678-1234-1234-1234-123456789012',kind:'table',title:'Demo',path:''}
  assert.deepEqual(risks({...blank(),custom:[custom]},blank()),['remove'])
})

test('templates keep inheritance live and imported expansions require review', () => {
  const layer = change(blank(),'docs','write','ask')
  const copy = importDraft(template(layer),blank())
  assert.deepEqual(copy,layer)
  assert.deepEqual(expansions(blank(),blank(),copy).map(x => x.field),['write'])
  const legacy = {...blank(),rules:Object.fromEntries(builtins.map(x => [x.id,base(x.id)]))}
  assert.deepEqual(importDraft(JSON.stringify(legacy),blank()),blank())
  const parent = change(blank(),'docs','read','deny')
  assert.equal(resolve(resource('docs'),parent,copy).read,'deny')
  const hard = change(change(blank(),'workspace','send','allow'),'workspace','hard',true)
  assert.equal(resolve(resource('workspace'),importDraft(template(hard),blank())).send,'deny')
  assert.throws(() => importDraft(template(change(blank(),'workspace','send','allow')),hard))
})

test('reject, repeated answers and stale callbacks never commit a draft', async () => {
  const results = []
  const open = () => decision(() => results.push('allow'),() => results.push('reject'))
  const first = open()
  assert.equal(first.canAnswer(),true)
  await first.onReject(); await first.onAllow()
  assert.equal(first.canAnswer(),false)
  const stale = open()
  stale.cancel(); await stale.onAllow(); await stale.onReject()
  assert.deepEqual(results,['reject'])
  const next = open()
  await Promise.all([next.onAllow(),next.onAllow(),next.onReject()])
  assert.deepEqual(results,['reject','allow'])
})

test('save refuses changed general and workspace drafts, including after approval opens', async () => {
  const saved = {raw:null,text:null,common:blank()}
  const draft = change(blank(),'docs','write','ask')
  const data = new Map()
  const storage = {getItem:k => data.get(k) ?? null, setItem:(k,v) => data.set(k,v)}
  const commit = () => saveDraft(storage,'global','local',saved,draft)
  for (const key of ['global','local']) {
    const card = decision(() => assert.equal(commit(),null),assert.fail)
    data.set(key,'other')
    await card.onAllow()
    assert.deepEqual([...data],[[key,'other']])
    data.clear()
  }
  assert.equal(commit().text,JSON.stringify(draft))
  assert.deepEqual([...data],[['local',JSON.stringify(draft)]])
  const general = saveDraft(storage,'global','global',saved,draft)
  assert.equal(general.raw,JSON.stringify(draft))
  assert.deepEqual(general.common,draft)
})

test('catalog, fields, views and purposes have matching bilingual explanations', () => {
  assert.equal(new Set(builtins.map(x => x.id)).size,26)
  assert.deepEqual(Object.keys(strings.zh),Object.keys(strings.en))
  for (const id of [...builtins.map(x => x.id),'custom',...fields,...modes,...uses,...choices,'unset']) {
    for (const locale of Object.values(strings)) assert.ok(locale[id] && locale[id+'Help'],id)
  }
})
test('all resources start unset with no inferred actions, samples or temporary grants', () => {
  const custom = {id:'custom-12345678-1234-1234-1234-123456789012',kind:'folder',path:'demo',title:'Folder'}
  const layer = validate({...blank(),custom:[custom]})
  for (const item of resources(layer)) {
    const current = resolve(item,blank(),layer)
    assert.deepEqual(current,{})
    assert.equal(sampleOf(item,current,item.sample),null)
    for (const action of actions) {
      const request = {...send,id:item.id,action}
      assert.equal(decide(current,request,'demo'),'unset')
      assert.equal(issue(current,request,'demo','once'),null)
    }
  }
  assert.deepEqual(JSON.parse(template(layer)),blank())
  assert.deepEqual(expansions(blank(),blank(),layer),[])
})
test('editing one action leaves all unrelated fields absent, including outbound purposes', () => {
  const read = change(blank(),'docs','read','allow')
  const saved = validate(JSON.parse(JSON.stringify(read)))
  const partial = resolve(resource('docs'),saved)
  assert.deepEqual(partial,{read:'allow'})
  assert.equal(decide(partial,q,null),'needView')
  assert.equal(decide(partial,send,'demo'),'unset')
  assert.equal(decide({...partial,view:'REAL',send:'allow'},send,'demo'),'noPurpose')
  assert.equal(decide({...partial,view:'REAL',send:'allow',purposes:['infer']},send,'demo'),'allow')
  assert.deepEqual(expansions(blank(),blank(),read).map(c=>c.field),['read'])
  assert.deepEqual(expansions(blank(),blank(),change(blank(),'docs','read','deny')),[])
  assert.deepEqual(resolve(resource('docs'),change(read,'docs','read',undefined)),{})
  assert.deepEqual(importDraft(template(saved),blank(),saved),blank())
})
test('clearing purposes restores unset unless the workspace was overriding a selection', () => {
  const removed = togglePurpose(['infer'],undefined,'infer',false)
  assert.equal(removed,undefined)
  assert.deepEqual(change(change(blank(),'docs','purposes',['infer']),'docs','purposes',removed),blank())
  const excluded = togglePurpose(['infer'],['infer'],'infer',false)
  assert.deepEqual(excluded,[])
  const parent = {...blank(),rules:{docs:rule}}
  const local = change(blank(),'docs','purposes',excluded)
  assert.equal(decide(resolve(resource('docs'),parent,local),send,'demo'),'noPurpose')
  assert.deepEqual(togglePurpose([],undefined,'infer',true),['infer'])
})
test('source filters distinguish saved choices from pending edits', () => {
  const parent = change(blank(),'docs','read','ask')
  const saved = blank()
  const edited = change(saved,'docs','read','deny')
  assert.equal(ruleSource('docs',saved,blank(),false),'defaults')
  assert.equal(ruleSource('docs',saved,parent,true),'global')
  assert.equal(ruleSource('docs',edited,parent,true),'local')
  assert.equal(ruleSource('docs',saved,parent,true),'global')
})
test('protected items stay unset until an explicit rule, with no outbound simulation', () => {
  for (const id of ['secrets','serial','product','guid']) {
    const query = {...send,id}
    assert.equal(decide({},query,'sample'),'unset')
    assert.equal(decide({...rule,send:'allow'},query,'sample'),'noSendDemo')
    assert.equal(issue(rule,query,'sample','once'),null)
  }
})
test('saved choices override general fields until explicitly cleared', () => {
  const parent = change(blank(),'docs','read','ask')
  const prior = loadWorkspace({version:1,rules:{docs:{read:'deny',purposes:['index']}},custom:[]},parent).draft
  assert.deepEqual(resolve(resource('docs'),parent,prior),{read:'deny',purposes:['index']})
  const cleared = change(prior,'docs','read',undefined)
  assert.deepEqual(resolve(resource('docs'),parent,cleared),{read:'ask',purposes:['index']})
  assert.deepEqual(expansions(parent,prior,cleared).map(c=>c.field),['read'])
  assert.deepEqual(resolve(resource('docs'),blank(),cleared),{purposes:['index']})
})
test('workspace differences inherit per field, independently and reversibly', () => {
  const item = resource('workspace')
  const common = change(blank(),item.id,'write','deny')
  const local = change(blank(),item.id,'read','deny')
  assert.equal(resolve(item,common,local).write,'deny')
  assert.equal(resolve(item,common,local).read,'deny')
  assert.equal(resolve(item,common,blank()).read,undefined)
  assert.deepEqual(change(local,item.id,'read',undefined),blank())
  assert.equal(resolve(item,change(common,item.id,'write','ask'),local).write,'ask')
})
test('hard restrictions survive direct changes, imports and stale workspace overrides', () => {
  for (const id of ['secrets','serial','product','guid']) {
    const local = {version:1,custom:[],rules:{[id]:{view:'REAL',hard:false,send:'allow'}}}
    assert.equal(resolve(resource(id),blank(),local).send,'deny')
    assert.throws(() => importDraft(JSON.stringify(local),blank()))
  }
  const common = change(blank(),'docs','hard',true)
  const r = resolve(resource('docs'),common,change(blank(),'docs','send','allow'))
  assert.equal(issue(r,send,'test','once'),null)
  assert.equal(r.send,'deny')
})
test('template contains neither custom metadata nor samples and rejects unsafe shapes', () => {
  const c = {id:'custom-12345678-1234-1234-1234-123456789012',kind:'folder',title:'Confidential',path:'project/alpha'}
  const layer = validate({...blank(),custom:[c]})
  const text = template(layer)
  assert.doesNotMatch(text,/Confidential|project|WORKSPACE-PC|Developer|MODE=test/)
  assert.equal(template(importDraft(text,blank())),text)
  for (const path of ['../docs','a//b','C:/abc','a/NUL.txt','/root','foo.','a:b','foo\\bar']) {
    assert.throws(() => validate({...blank(),custom:[{...c,path}]}))
  }
  for (const entry of [{read:'yes'},{sample:'secret'},{purposes:['other']},{hard:1}]) {
    assert.throws(() => importDraft(JSON.stringify({...blank(),rules:{docs:entry}}),blank()))
  }
  assert.throws(() => importDraft('{"version":1,"rules":{"__proto__":{}},"custom":[]}',blank()))
})
test('mock sources do not fall back, hidden and read-only views remain restricted', () => {
  assert.equal(sampleOf(resource('computer'),{view:'MOCK'},''),null)
  assert.equal(sampleOf(resource('clipboard'),{view:'EMPTY'}),'""')
  for (const action of actions) assert.equal(issue({...rule,view:'HIDDEN'},{...q,action},'test','task'),null)
  for (const view of ['EMPTY','MINIMAL','MOCK']) assert.equal(decide({...rule,view},{...q,action:'write'},'test'),'readonly')
  assert.equal(decide(rule,q,null),'noSample')
})
test('field filtering preserves null, empty lists and hidden fields', () => {
  const text = JSON.stringify([
    {name:'x',type:'number',view:'MOCK',value:0,share:true},
    {name:'y',type:'list',view:'EMPTY'}, {name:'z',type:'date',view:'EMPTY'},
    {name:'token',view:'HIDDEN',value:'never',share:true}
  ])
  assert.deepEqual(JSON.parse(tableSample(text,false)),{x:0,y:[],z:null})
  assert.deepEqual(JSON.parse(tableSample(text,true)),{x:0})
  assert.throws(() => tableSample(text.replace('number','boolean')))
  assert.throws(() => tableSample(text.replace('true','false'),true))
})
test('grants cannot cross scope, recipient, purpose, excerpt, action or tool', () => {
  const g = issue(rule,send,'sample','once')
  assert.equal(decide(rule,send,'sample',[g]),'granted')
  for (const key of Object.keys(send)) assert.notEqual(decide(rule,{...send,[key]:'demoB'},'sample',[g]),'granted')
  assert.equal(decide(rule,send,'sample',[issue(rule,q,'sample','task')]),'deny')
  assert.equal(issue(rule,{...send,target:'proxy'},'sample','task'),null)
  assert.equal(issue(rule,{...send,purpose:'train'},'sample','session'),null)
  assert.deepEqual(expire([g],grantKey(send)),[])
})
test('expiry, task end and session end revoke applicable grants', () => {
  const g = issue(rule,q,'sample','minutes',100)
  const s = issue(rule,q,'sample','session',100)
  assert.equal(decide(rule,q,'sample',[g],900099),'granted')
  assert.equal(decide(rule,q,'sample',[g],900100),'ask')
  assert.deepEqual(expire([g,s],'task',101),[s])
  assert.deepEqual(expire([s],'session'),[])
})
test('session ownership must resolve uniquely, with loop protection', () => {
  const spaces = {phase:'ready',items:[{workspaceId:'w',sessionIds:['main']}]}
  const sessions = {byId:{main:{id:'main'},child:{id:'child',origin:'subagent',parentId:'main',retainedBy:{mainView:1}}}}
  assert.equal(workspace(sessions,spaces).workspaceId,'w')
  assert.equal(workspace(sessions,{...spaces,items:[...spaces.items,...spaces.items]}),null)
  sessions.byId.child.parentId = 'child'
  assert.equal(workspace(sessions,spaces),null)
})
test('retired global custom IDs do not invalidate unrelated local rules', () => {
  const old = 'custom-01234567-1234-1234-1234-123456789012'
  const layer = change(change(blank(),old,'read','allow'),'docs','read','deny')
  const {draft,stale} = loadWorkspace(layer,blank())
  assert.deepEqual(stale,[old])
  assert.deepEqual(draft.rules,{docs:{read:'deny'}})
  assert.throws(() => loadWorkspace(change(layer,'unknown','read','allow'),blank()))
  assert.ok(layer.rules[old])
})
test('filtered selection never edits invisible resources', () => {
  const doc = resource('docs')
  const selected = ['workspace','docs']
  assert.deepEqual(visibleSelection([doc],'workspace',selected),{current:doc,selected:['docs']})
  assert.deepEqual(visibleSelection([],'workspace',selected),{current:undefined,selected:[]})
})
test('a timed approval starts when issued, even after long idle time', () => {
  const clickedAt = 4000000
  const g = issue(rule,q,'sample','minutes',clickedAt)
  assert.equal(g.until,clickedAt + 15 * 60000)
  assert.equal(decide(rule,q,'sample',[g],clickedAt),'granted')
})
test('packaged entry points and metadata agree', async () => {
  const {readFile} = await import('node:fs/promises')
  const read = filename => readFile(new URL('../'+filename,import.meta.url),'utf8')
  const pkg = JSON.parse(await read('package.json'))
  const host = await import('../index.js')
  assert.equal(pkg.version,'0.0.1')
  assert.equal(host.name,pkg.name)
  assert.equal(typeof host.apply,'function')
  const patch = await read(pkg['dsh'].bundle.patch)
  assert.ok(patch.includes(`id: ${host.name}`) && patch.includes(`name: ${host.name}`))
  for (const lang of ['en','zh']) {
    const {meta} = JSON.parse(await read(`locale/${lang}.json`))
    assert.ok(meta.title && meta.description)
  }
  const client = await read(pkg.exports['./client'])
  for (const token of ['window.__ModuleLoader__.load',host.name,'sidebar.footer.action','plugins.bundle.config','settings.action','conversation.approval.card','privacy-guard.review',pkg.version]) assert.ok(client.includes(token),token)
  assert.doesNotMatch(client,/\bfetch\s*\(|XMLHttpRequest|WebSocket|dangerouslySetInnerHTML|@deepseek-ai\//)
  assert.match(await read(pkg.exports['./icon']),/^<svg/)
})
test('sample editor types preserve false, enumeration, date and list values', () => {
  const rows = [['boolean',false],['date','2027-01-01'],['enum','A'],['list',['test']]].map(([type,value]) => ({name:type,type,value,view:'MOCK',share:true,options:['A','B']}))
  assert.deepEqual(JSON.parse(tableSample(JSON.stringify(rows),true)),{boolean:false,date:'2027-01-01',enum:'A',list:['test']})
  for (const invalid of [{type:'unknown',view:'EMPTY'},{type:'date',value:'2027-02-30'},{type:'enum',value:'C'}]) {
    assert.equal(sampleOf({kind:'table'},{view:'MOCK'},JSON.stringify([{...rows[2],...invalid}])),null)
  }
})

test('README example requires approval for one read without setting outbound access', () => {
  const local = {...blank(),rules:{docs:{view:'MOCK',list:'allow',read:'ask'}}}
  const effective = resolve(resource('docs'),blank(),validate(local))
  const sample = sampleOf(resource('docs'),effective,'demo')
  assert.equal(decide(effective,{...q,action:'list'},sample),'allow')
  assert.equal(decide(effective,q,sample),'ask')
  const g = issue(effective,q,sample,'once')
  assert.equal(decide(effective,q,sample,[g]),'granted')
  assert.equal(decide(effective,q,sample,expire([g],g.key)),'ask')
  assert.equal(decide(effective,send,sample),'unset')
  assert.equal(issue(effective,send,sample,'once'),null)
})
