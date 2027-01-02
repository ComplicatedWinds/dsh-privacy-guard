import { numberEdit, parseInput } from '../src/input.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { editHistory, revise, ruleSource, togglePurpose, loadWorkspace, visibleSelection, actions, builtins, fields, modes, uses, choices, resources, blank, change, importDraft, resolve, template, validate, workspace } from '../src/policy.js'
import { maskText, numericText, sampleType, sampleView, lineSelection, remainingTime, excerpts, outboundSample, execute, decide, expire, grantKey, issue, sampleOf, tableSample } from '../src/simulate.js'
import { workspaceSnapshot, workspaceRisks, rememberEditor, resumeEditor, decision, expansions, saveDraft } from '../src/review.js'
import { strings } from '../src/strings.js'
const resource = id => builtins.find(x => x.id === id)
const base = id => resolve(resource(id),blank())
const q = {workspace:'w1',task:'demo',tool:'reader',id:'docs',action:'read',target:null,purpose:null,part:null}
const send = {...q,action:'send',target:'demoA',purpose:'infer',part:'1'}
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
  assert.equal(pkg.version,'0.0.10')
  assert.equal(pkg.author,'bihongcue876')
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

test('undo and redo treat a batch as one edit and leave the saved layer alone', () => {
  const original = change(blank(),'docs','read','deny')
  const batch = ['docs','history'].reduce((d,id) => change(d,id,'read','ask'),original)
  const edited = revise(editHistory(original),'edit',batch)
  const back = revise(edited,'undo')
  assert.deepEqual(back.draft,original)
  assert.equal(back.draft.rules.docs.read,'deny')
  assert.equal(revise(back,'undo'),back)
  assert.deepEqual(revise(back,'redo').draft,batch)
  assert.equal(revise(back,'edit',original),back)
  assert.equal(revise(back,'edit',blank()).future.length,0)
  assert.deepEqual(editHistory(batch),{draft:batch,past:[],future:[]})
})

test('only the last 20 draft changes are kept', () => {
  let h = editHistory(blank())
  for (let i=0;i<25;i++) h = revise(h,'edit',change(h.draft,'docs','read',choices[i%3]))
  assert.equal(h.past.length,20)
  for (let i=0;i<21;i++) h = revise(h,'undo')
  assert.equal(h.draft.rules.docs.read,choices[4%3])
  assert.equal(h.future.length,20)
})

test('both sample documents share only selected lines in source order', () => {
  const doc = resource('docs'), demo = {...rule,view:'MOCK',send:'ask'}
  for (const lang of Object.values(strings)) {
    const raw = lang.exampleText
    const lines = excerpts(doc,demo,raw)
    assert.equal(lines.length,3)
    const empty = outboundSample(doc,demo,raw)
    assert.equal(decide(demo,{...send,part:empty.part},empty.sample),'needLines')
    assert.equal(issue(demo,{...send,part:empty.part},empty.sample,'once'),null)
    const {sample,part} = outboundSample(doc,demo,raw,[3,1,3,42])
    assert.equal(part,'1, 3')
    assert.equal(sample,lines[0].text+'\n'+lines[2].text)
    assert.ok(!sample.includes('B17'))
    const query = {...send,part}, g = issue(demo,query,sample,'once')
    assert.equal(decide(demo,query,sample,[g]),'granted')
    assert.equal(decide(demo,q,raw,[g]),'ask')
    assert.equal(decide(demo,{...query,part:'3'},sample,[g]),'ask')
    assert.equal(decide(demo,{...query,target:'proxy'},sample,[g]),'unknownTarget')
  }
})

test('blank lines keep their numbers and tables retain the share filter', () => {
  const doc = resource('docs'), r = {view:'MOCK'}
  const raw = 'A\r\n  \r\nB\rC'
  assert.deepEqual(outboundSample(doc,r,raw,[1,2,4]),{part:'1, 4',sample:'A\nC'})
  assert.deepEqual(outboundSample(doc,r,raw,[2]),{part:'',sample:null})
  assert.deepEqual(outboundSample(doc,r,'plain'),{part:null,sample:'plain'})
  const rows = [{name:'ok',view:'MOCK',type:'text',value:'A',share:true},{name:'omit',type:'text',view:'MOCK',value:'B17',share:false}]
  const table = {kind:'table'}, mock = JSON.stringify(rows,null,2)
  assert.deepEqual(excerpts(table,r,mock),[])
  assert.deepEqual(JSON.parse(outboundSample(table,r,mock,[1,2]).sample),{ok:'A'})
  assert.deepEqual(outboundSample(doc,{view:'HIDDEN'},raw,[1]),{part:null,sample:null})
})

test('approved samples and rules cannot be swapped after approval', () => {
  const granted = issue(rule,send,'selected','task')
  assert.equal(decide(rule,send,'replacement',[granted]),'deny')
  assert.equal(decide({...rule,send:'ask'},send,'selected',[granted]),'ask')
  assert.equal(decide({...rule,purposes:['infer','sync']},send,'selected',[granted]),'deny')
  assert.equal(decide({...rule,view:'MOCK'},send,'selected',[granted]),'deny')
  assert.equal(decide({...rule,hard:true},send,'selected',[granted]),'hard')
  assert.ok(!granted.key.includes('selected'))
  const read = issue(rule,q,'original','session')
  assert.equal(decide(rule,q,'other',[read]),'ask')
})

test('only a matching execution consumes a one-time grant', () => {
  const once = issue(rule,send,'A','once'), task = issue(rule,q,'A','task')
  const blocked = execute(rule,send,'B',[once,task])
  assert.deepEqual(blocked,{result:'deny',grants:[once,task],consumed:false})
  const run = execute(rule,send,'A',blocked.grants)
  assert.deepEqual(run,{result:'granted',grants:[task],consumed:true})
  assert.equal(execute(rule,send,'A',run.grants).result,'deny')
  assert.deepEqual(execute(rule,q,'A',run.grants),{...run,consumed:false})
})

test('locked documents require separate review for reading and sending', () => {
  const r = {...rule,view:'LOCKED',read:'allow',send:'allow'}
  const layer = {...blank(),rules:{docs:r}}
  const effective = resolve(resource('docs'),layer)
  assert.equal(effective.read,'ask')
  assert.equal(effective.send,'ask')
  assert.equal(decide(r,send,'test'),'ask')
  const approval = issue(effective,q,'test','session')
  assert.equal(decide(effective,send,'test',[approval]),'ask')
  assert.equal(decide(effective,q,'test',[approval]),'granted')
  assert.equal(resolve(resource('docs'),change(blank(),'docs','view','LOCKED')).send,undefined)
})

test('invalid sharing flags and unsafe integer fields stop sample preview', () => {
  const row = {name:'id',type:'number',value:1,view:'MOCK',share:true}
  for (const patch of [{value:2**53},{share:'true'},{type:'enum',value:'x',options:['x',2]}]) {
    assert.throws(() => tableSample(JSON.stringify([{...row,...patch}]),true))
  }
  const id = '9007199254740993'
  assert.deepEqual(JSON.parse(tableSample(JSON.stringify([{...row,type:'text',value:id}]),true)),{id})
})

test('the countdown and grant use the same deadline, including the final millisecond', () => {
  const now = 5000, g = issue(rule,q,'sample','minutes',now)
  assert.equal(remainingTime(g.until,now),'15:00')
  assert.equal(remainingTime(g.until,now+1000),'14:59')
  assert.equal(remainingTime(g.until,g.until-1),'00:01')
  assert.equal(remainingTime(g.until,g.until),'00:00')
  assert.equal(remainingTime(g.until,g.until+500),'00:00')
  assert.equal(remainingTime(Infinity,now),null)
  assert.equal(execute(rule,q,'sample',[g],g.until-1).result,'granted')
  assert.deepEqual(execute(rule,q,'sample',[g],g.until),{result:'ask',grants:[],consumed:false})
})

test('the quick start shares only lines one and three and prompts again after use', () => {
  const d = resource('docs'), raw = strings.zh.exampleText
  const saved = {...blank(),rules:{docs:{view:'MOCK',read:'ask',send:'ask',purposes:['infer']}}}
  const r = resolve(d,blank(),importDraft(template(saved),blank()))
  const {sample,part} = outboundSample(d,r,raw,[3,1])
  const query = {...send,part}
  assert.equal(Buffer.byteLength(sample),70)
  assert.equal(part,'1, 3')
  assert.doesNotMatch(sample,/B17/)
  assert.equal(decide(r,query,sample),'ask')
  const g = issue(r,query,sample,'once')
  assert.equal(decide(r,{...query,target:'proxy'},sample,[g]),'unknownTarget')
  const first = execute(r,query,sample,[g])
  assert.deepEqual(first,{result:'granted',grants:[],consumed:true})
  assert.equal(decide(r,query,sample,first.grants),'ask')
  assert.equal(execute({...r,send:'allow'},query,sample,[]).consumed,false)
})

test('ending a task keeps only the session approval even with a pending timer', () => {
  const g = ['task','session','minutes','once'].map((k,i)=>issue(rule,{...q,tool:'tool'+i},'text',k,100))
  const kept = expire(g,'task',110)
  assert.deepEqual(kept,[g[1]])
  assert.deepEqual(expire(kept,'session',111),[])
})

test('example read includes the internal note but cannot authorize any transfer', () => {
  const raw = strings.zh.exampleText, item = resource('docs')
  const r = {view:'MOCK',read:'ask',send:'ask',purposes:['infer']}
  const full = sampleOf(item,r,raw), {sample,part} = outboundSample(item,r,raw,[1,3])
  const g = issue(r,q,full,'session')
  assert.equal(decide(r,q,full,[g]),'granted')
  assert.match(full,/B17/)
  assert.doesNotMatch(sample,/B17/)
  assert.equal(decide(r,{...send,part},sample,[g]),'ask')
  assert.equal(decide(r,{...send,part:'1, 2, 3'},full,[g]),'ask')
})

test('a timed grant expiring on one service does not consume another approval', () => {
  const a = issue(rule,send,'sample','minutes',10)
  const query = {...send,target:'demoB'}
  const b = issue(rule,query,'sample','once',20)
  assert.deepEqual(expire([a,b],null,a.until),[b])
  assert.deepEqual(execute(rule,query,'sample',[a,b],a.until),{result:'granted',grants:[],consumed:true})
})

const docsLayer = docs => ({...blank(),rules:{docs}})

test('a local block survives template round trips under the same global block', () => {
  const local = docsLayer({send:'allow',hard:true})
  const general = docsLayer({...rule,hard:true})
  const copy = importDraft(template(local),local,general)
  assert.deepEqual(copy,local)
  const after = resolve(resource('docs'),docsLayer(rule),copy)
  assert.equal(decide(after,send,'text'),'hard')
  assert.equal(issue(after,send,'text','once'),null)
  assert.deepEqual(importDraft(template(local),blank(),general),docsLayer({hard:true}))
  assert.throws(() => importDraft(template(docsLayer({hard:false})),copy,general))
})

test('a matching template respects explicit overrides while new fields inherit', () => {
  const parent = docsLayer({read:'deny',purposes:[],list:'ask'})
  const local = docsLayer({read:'deny',purposes:[]})
  const copy = importDraft(template(parent),local,parent)
  assert.deepEqual(copy,local)
  const after = resolve(resource('docs'),docsLayer({read:'allow',purposes:['infer']}),copy)
  assert.equal(after.read,'deny')
  assert.deepEqual(after.purposes,[])
})

test('general changes identify actual workspace action expansions and respect local blocks', () => {
  const hidden = docsLayer({view:'HIDDEN'})
  const after = docsLayer({view:'REAL',read:'deny',send:'deny'})
  const a = docsLayer({read:'allow',send:'allow',purposes:['infer']})
  const b = docsLayer({read:'deny',send:'allow',hard:true})
  const rows = [[encodeURIComponent('项目/A'),JSON.stringify(a)],['b',JSON.stringify(b)]]
  const risks = workspaceRisks(rows,hidden,after).filter(x => actions.includes(x.field) && x.to === 'allow')
  assert.deepEqual(risks.map(x=>[x.workspaceId,x.item.id,x.field,x.from,x.to]),[
    ['项目/A','docs','read','deny','allow'],['项目/A','docs','send','deny','allow']
  ])
  assert.deepEqual(workspaceRisks(rows,after,hidden),[])
  assert.deepEqual(workspaceRisks(rows,after,after),[])
})

test('damaged workspace drafts are flagged without hiding other changes', () => {
  const rows = [['missing','{'],['bad%','{}'],['ok',JSON.stringify(docsLayer({send:'allow'}))]]
  const risks = workspaceRisks(rows,docsLayer({hard:true}),blank())
  assert.deepEqual(risks.slice(0,2).map(x=>x.field),['unreadable','unreadable'])
  assert.ok(risks.some(x=>x.workspaceId === 'ok' && x.field === 'send' && x.to === 'allow'))
})

test('saving general rules rechecks the exact workspace set and ignores unrelated storage', () => {
  const data = new Map([['g:z','{}'],['other','private'],['g:a','{}']])
  const storage = {get length(){return data.size}, key:i=>[...data.keys()][i],
    getItem:k=>{ assert.notEqual(k,'other'); return data.get(k) ?? null },setItem:(k,v)=>data.set(k,v)}
  const snapshot = workspaceSnapshot(storage,'g')
  assert.deepEqual(snapshot,[['a','{}'],['z','{}']])
  const save = () => saveDraft(storage,'g','g',{raw:null,text:null},blank(),snapshot)
  data.set('g:b','{}'); assert.equal(save(),null)
  data.delete('g:b'); data.delete('g:a'); assert.equal(save(),null)
  data.set('g:a','new'); assert.equal(save(),null); assert.ok(!data.has('g'))
  data.set('g:a','{}'); data.set('other','changed'); assert.ok(save())
  assert.equal(data.get('g'),JSON.stringify(blank()))
})

test('all six line endings isolate unselected internal notes, including mixed text', () => {
  const doc=resource('docs'), r={...rule,view:'MOCK'}
  for (const separator of ['\r\n','\r','\n','\u0085','\u2028','\u2029']) {
    const text='share'+separator+'B17\nlast'
    assert.deepEqual(outboundSample(doc,r,text,[1,3]),{part:'1, 3',sample:'share\nlast'})
    assert.deepEqual(outboundSample(doc,r,'share'+separator+'B17'),{part:'',sample:null})
  }
})

test('ranges accept Chinese commas, preserve source numbers and reject partial selections', () => {
  const doc=resource('docs'), r={...rule,view:'MOCK'}, raw='A\nB17\nC\n  \nE'
  const lines=excerpts(doc,r,raw)
  const selected=lineSelection('3 - 5， 1,3',lines)
  assert.deepEqual(selected,[1,3,5])
  assert.deepEqual(outboundSample(doc,r,raw,selected),{part:'1, 3, 5',sample:'A\nC\nE'})
  assert.deepEqual(lineSelection('  ',lines),[])
  for (const text of ['1,','1,2x','0','1, 5-3','1-4','4-5','1, 99','1-9999999999999999999']) {
    const value=lineSelection(text,lines)
    assert.equal(value,null)
    const {part,sample}=outboundSample(doc,r,raw,value ?? [])
    assert.equal(decide(r,{...send,part},sample),'needLines')
  }
})

test('restoring a boolean initializes false and never silently opts in to sharing', () => {
  const original={name:'flag',type:'boolean',view:'MOCK',value:true,share:true}
  for (const view of ['HIDDEN','EMPTY']) {
    const hidden = {...original,...sampleView(original,view)}
    assert.equal(hidden.value,undefined)
    const restored = {...hidden,...sampleView(hidden,'MOCK')}
    assert.equal(restored.share,false)
    assert.deepEqual(JSON.parse(tableSample(JSON.stringify([restored]),false)),{flag:false})
    assert.throws(()=>tableSample(JSON.stringify([restored]),true))
  }
})

test('a suspended session restores only its own draft, samples and undo state', () => {
  const panels = new Map(), saved={draft:blank(),raw:null,text:null}
  const history=revise(editHistory(saved.draft),'edit',docsLayer({read:'ask'}))
  const entry={tab:'local',saved,history,active:'docs',mocks:{docs:'demo'},text:'template',grants:['private']}
  rememberEditor(panels,'a/w',entry)
  for (const scope of ['a/x','b/w']) assert.deepEqual(resumeEditor(panels,scope,()=>saved),{tab:'global',saved})
  const resumed=resumeEditor(panels,'a/w',tab=>{assert.equal(tab,'local'); return saved})
  assert.ok(resumed.dirty && !resumed.conflict)
  assert.deepEqual(resumed.history,history); assert.equal(resumed.mocks.docs,'demo')
  assert.equal(resumed.text,'template'); assert.ok(!('grants' in resumed))
  for (const diff of [{text:'changed'},{raw:'changed'},{failed:'key'}]) {
    const stale=resumeEditor(panels,'a/w',()=>({...saved,...diff}))
    assert.ok(stale.conflict); assert.equal(stale.history,history)
  }
  rememberEditor(panels,'a/w',{...entry,history:editHistory(blank()),mocks:{},text:''})
  assert.equal(panels.size,0)
})

test('leaving a simulation retains only example inputs and reloads current policies', () => {
  const panels=new Map(), saved={draft:blank(),raw:null,text:null}
  rememberEditor(panels,'a',{tab:'grants',saved,history:editHistory(blank()),mocks:{docs:'demo'},grants:['never']})
  const current={...saved,text:'changed',draft:docsLayer({read:'deny'})}
  const resumed=resumeEditor(panels,'a',()=>current)
  assert.equal(resumed.tab,'local'); assert.equal(resumed.saved,current)
  assert.equal(resumed.mocks.docs,'demo'); assert.equal(resumed.grants,undefined)
})

test('dropping a workspace block requires review even under a general block', () => {
  const hard = docsLayer({hard:true})
  assert.deepEqual(expansions(hard,hard,blank()).map(x=>x.field),['hard'])
  assert.deepEqual(expansions(hard,hard,hard),[])
})

test('pasted line breaks or overlong ranges cannot silently select different rows', () => {
  const lines = Array.from({length:15},(_,i)=>({line:i+1}))
  for (const input of ['1\n3','1\r\n3','1\u20283','1,\u00853','1,'.repeat(17000)+'3']) {
    assert.equal(lineSelection(input,lines),null)
  }
  assert.deepEqual(lineSelection('13',lines),[13])
})

test('workspace review names newly retired overrides without repeating stale or unrelated entries', () => {
  const item = {id:'custom-12345678-1234-1234-1234-123456789012',kind:'folder',path:'team',title:'Team'}
  const old = 'custom-12345678-1234-1234-1234-123456789013'
  const other = {...item,id:'custom-12345678-1234-1234-1234-123456789014'}
  const before = validate({...blank(),custom:[item,other]})
  const after = validate({...blank(),custom:[other]})
  const local = change(change(blank(),old,'read','allow'),item.id,'read','deny')
  const rows = [['project%2FA',JSON.stringify(local)],['b',JSON.stringify(change(blank(),other.id,'read','ask'))],['c',JSON.stringify(blank())]]
  const copy = JSON.stringify(rows)
  assert.deepEqual(workspaceRisks(rows,before,after),[{workspaceId:'project/A',item,field:'overrideLost'}])
  assert.deepEqual(workspaceRisks(rows,after,after),[])
  assert.equal(JSON.stringify(rows),copy)
})

test('template import replaces named fields only and preserves a separate block', () => {
  const local = docsLayer({read:'allow',list:'ask',hard:true})
  const imported = importDraft(template(docsLayer({read:'deny'})),local)
  assert.deepEqual(imported,docsLayer({read:'deny',list:'ask',hard:true}))
  assert.equal(local.rules.docs.read,'allow')
})

test('template input alone survives a return from simulation with a clean draft', () => {
  const editors=new Map(), saved={draft:blank(),raw:null,text:null}
  const text=template(docsLayer({list:'ask'}))
  for (const tab of ['global','local','grants']) {
    rememberEditor(editors,'s',{tab,saved,history:editHistory(saved.draft),mocks:{},text})
    const resumed=resumeEditor(editors,'s',()=>saved)
    assert.equal(resumed.text,text)
    assert.equal(resumed.tab,tab === 'grants' ? 'local' : tab)
    assert.equal(resumed.dirty,false)
  }
})

test('masking the two localized examples replaces both occurrences only', () => {
  for (const lang of Object.values(strings)) {
    const result = maskText(lang.maskDemoText,'LAB-PC-17','DEMO-PC')
    assert.equal(result.status,'maskDone')
    assert.equal(result.count,2)
    assert.equal(result.output,lang.maskDemoText.replaceAll('LAB-PC-17','DEMO-PC'))
    assert.doesNotMatch(result.output,/LAB-PC-17/)
  }
})

test('local masking treats search and replacement as literal strings', () => {
  const masked = maskText('a.* A.* a.*','a.*','$&')
  assert.deepEqual(masked,{status:'maskDone',count:2,output:'$& A.* $&'})
  assert.deepEqual(maskText('ABC','X','XX'),{status:'maskNoMatch'})
  assert.deepEqual(maskText('abc','abc','xabc'),{status:'maskConflict'})
  assert.deepEqual(maskText('abb','ab','a'),{status:'maskConflict'})
})

test('masking never echoes input for bad controls or excessive output', () => {
  for (const [input,find,alias,status] of [
    ['test','test','\u200b','maskMissing'],['t\u202eest','t','a','maskInvalid'],
    ['test','t\ne','x','maskInvalid'],['xyz','x','z'.repeat(257),'maskInvalid'],
    ['x'.repeat(16385),'x','y','maskInvalid'],['x'.repeat(5000),'x','a'.repeat(14),'maskLimit']
  ]) assert.deepEqual(maskText(input,find,alias),{status})
})

test('invisible mock values cannot create read or send grants', () => {
  const r = {...rule,view:'MOCK'}
  for (const raw of ['\u0085','\u200b','\u2060','\u0000','\u202eABC','A\u0000B','\u200d\ufe0f']) {
    assert.equal(sampleOf(resource('computer'),r,raw),null)
    assert.equal(outboundSample(resource('docs'),r,raw).sample,null)
    for (const query of [q,send]) {
      assert.equal(decide(r,query,raw),'noSample')
      assert.equal(issue(r,query,raw,'once'),null)
    }
  }
  assert.equal(sampleOf(resource('docs'),r,'👩‍💻'),'👩‍💻')
})

test('page and vertical breaks keep a pasted private note out of line one', () => {
  const r = {...rule,view:'MOCK'}, doc = resource('docs')
  for (const sep of ['\v','\f','\r','\n','\r\n','\u0085','\u2028','\u2029']) {
    const raw = ['first','B17','last'].join(sep)
    assert.equal(outboundSample(doc,r,raw).sample,null)
    assert.deepEqual(outboundSample(doc,r,raw,[1,3]),{part:'1, 3',sample:'first\nlast'})
    assert.equal(lineSelection('1'+sep+'-3',excerpts(doc,r,raw)),null)
  }
})

test('bad selected lines can be deselected without losing safe content', () => {
  const doc=resource('docs'), r={...rule,view:'MOCK'}, raw='ok\n\u200b\nB\u202e17'
  assert.deepEqual(excerpts(doc,r,raw).map(e=>e.line),[1,3])
  assert.deepEqual(outboundSample(doc,r,raw,[1,3]),{part:'1, 3',sample:null})
  assert.deepEqual(outboundSample(doc,r,raw,[1]),{part:'1',sample:'ok'})
})

test('structured replacement rejects escaped controls even in list entries', () => {
  const table={kind:'table'}, r={view:'MOCK'}
  for (const [type,value] of [['text','a\u0000b'],['list',['\u2060']],['text','\u200b']]) {
    const raw = JSON.stringify([{type,name:'f',view:'MOCK',value,share:true}])
    assert.equal(sampleOf(table,r,raw,true),null)
  }
  assert.equal(sampleOf(table,{view:'EMPTY'},'ignored'),'{}')
  assert.equal(sampleOf({kind:'folder'},{view:'EMPTY'},'ignored'),'[]')
})

test('masking withholds a hidden or compatibility spelling even across replacement boundaries', () => {
  const key = 'LAB-PC-17'
  for (const variant of ['LAB-\u200bPC-17','LAB-\u2800PC-17','ＬＡＢ-PC-17','LAB-\ufeffPC-17','LAB-\ufe0fPC-17']) {
    assert.deepEqual(maskText(key,key,variant),{status:'maskVariant'})
    assert.deepEqual(maskText(key+' '+variant,key,'DEMO-PC'),{status:'maskVariant'})
    assert.deepEqual(maskText(variant,key,'DEMO-PC'),{status:'maskNoMatch'})
  }
  assert.deepEqual(maskText('ab\u200bb','ab','a'),{status:'maskVariant'})
  assert.equal(maskText('X 👩‍💻','X','OK').output,'OK 👩‍💻')
  assert.equal(maskText('LAB lab','LAB','PC').output,'PC lab')
})

test('blank braille cells cannot be masked, selected, previewed or approved', () => {
  const raw = ' \u2800\u200b', table = {kind:'table'}, r = {...rule,view:'MOCK'}
  assert.deepEqual(maskText('id','id',raw),{status:'maskMissing'})
  assert.equal(sampleOf(resource('docs'),r,raw),null)
  assert.equal(issue(r,q,raw,'once'),null)
  assert.deepEqual(excerpts(resource('docs'),r,'ok\n'+raw+'\nlast').map(x=>x.line),[1,3])
  assert.equal(sampleOf(table,r,JSON.stringify([{name:'v',type:'list',value:[raw],share:true,view:'MOCK'}]),true),null)
  assert.equal(sampleOf(resource('docs'),r,'⠁⠃'),'⠁⠃')
})

test('duplicate and escaped row keys block editing and all previews regardless of order', () => {
  for (const pair of ['"share":true,"share":false','"share":false,"sh\\u0061re":true','"share":true,"share":true','"v\\u0069ew":"HIDDEN","share":true']) {
    const text = `[{"name":"note","type":"text",${pair},"view":"MOCK","value":"B17"}]`
    assert.throws(() => parseInput(text),/duplicateKey/)
    for (const send of [true,false]) assert.equal(sampleOf({kind:'table'},{view:'MOCK'},text,send),null)
  }
})

test('token checks respect string boundaries, separate objects and nested duplicates', () => {
  const row = {name:"note",value:'"share":true, {"view":"MOCK"}, 1e-400 \\ "',nested:{share:true},share:false}
  assert.deepEqual(parseInput(JSON.stringify([row,row])),[row,row])
  assert.throws(() => parseInput('{"x":[{"id":1,"id":2}]}'),/duplicateKey/)
  assert.throws(() => parseInput('[1,]'),SyntaxError)
})

test('ambiguous settings cannot override a block through templates or saved workspace review', () => {
  const raw = '{"version":1,"rules":{"docs":{"send":"deny","s\\u0065nd":"allow"}},"custom":[]}' 
  assert.throws(() => importDraft(raw,blank()),/duplicateKey/)
  assert.deepEqual(workspaceRisks([['w',raw]],blank(),blank()),[{workspaceId:'w',field:'unreadable'}])
})

test('form and JSON reject precision loss, overflow and underflow before approval', () => {
  const r = {...rule,view:'MOCK'}, item = {kind:'table'}
  const base = {name:'amount',type:'number',view:'MOCK',share:true}
  for (const raw of ['9007199254740990.5','9007199254740993','1e-400','-1e-400','4e-324','1e400','0.10000000000000001']) {
    assert.equal(numberEdit(raw),raw)
    const form = JSON.stringify([{...base,value:numberEdit(raw)}])
    const advanced = form.replace(JSON.stringify(raw),raw)
    assert.throws(() => parseInput(advanced),/lossyNumber/)
    for (const text of [form,advanced]) {
      const {sample} = outboundSample(item,r,text)
      assert.equal(sample,null)
      assert.equal(issue(r,send,sample,'once'),null)
    }
  }
})

test('ordinary decimals and exponents round trip while unfinished entries stay editable', () => {
  for (const raw of ['-1.25','1.2300e2','0.1','0.000001','1e-7','5e-324','0e-400','9007199254740991']) {
    assert.equal(numberEdit(raw),Number(raw))
    assert.equal(parseInput(raw),Number(raw))
  }
  for (const raw of ['','-','1.','1e-','00123','0x10','Infinity']) assert.equal(numberEdit(raw),raw)
})

test('malformed JSON values cannot trigger object conversion in number fields', () => {
  for (const value of [{toString:1},[{toString:1}],null,true]) {
    assert.equal(numericText(value),'')
    const row = {name:'bad',type:'number',value,view:'MOCK',share:true}
    assert.equal(sampleOf({kind:'table'},{view:'MOCK'},JSON.stringify([row]),true),null)
    assert.deepEqual(sampleType(row,'text'),{type:'text',value:'',share:false})
  }
})

test('converting a rejected number to text retains its spelling but requires fresh opt-in', () => {
  for (const raw of ['00123','1e-400','9007199254740990.5','9007199254740993']) {
    const row = {name:'code',type:'number',view:'MOCK',value:numberEdit(raw),share:true}
    const converted = {...row,...sampleType(row,'text')}
    assert.equal(converted.value,raw)
    assert.equal(converted.share,false)
    assert.throws(() => tableSample(JSON.stringify([converted]),true))
    assert.equal(JSON.parse(tableSample(JSON.stringify([{...converted,share:true}]),true)).code,raw)
  }
  assert.equal(numericText(0),'0')
})

test('standalone combining marks do not become a sample, accented text and emoji remain intact', () => {
  const r = {view:'MOCK'}
  assert.equal(sampleOf(resource('docs'),r,'\u0301\u2800'),null)
  for (const text of ['e\u0301','👩‍💻','🧑🏽‍🔬','中文']) assert.equal(sampleOf(resource('docs'),r,text),text)
})
