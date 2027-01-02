import test from 'node:test'
import assert from 'node:assert/strict'
import { registerEntries, registerReview, renderReview, activeSession, workspaceTitle, reviewPrefix } from '../src/compat.js'
import { sessionScope, workspace } from '../src/policy.js'
import { decision } from '../src/review.js'

// Grouped by the published Web components, not by lexicographic version order.
// Exercise the adapter contract without executing any host or browser code.
const releases = {
  settings: [
    '0.0.1-rc.1', '0.0.1-rc.2',
  ],
  sidebar: [
    '0.0.1-rc.5', '0.1.0-rc.2', '0.1.0-rc.3', '0.1.0-rc.6',
    '0.1.0-rc.7', '0.1.0-rc.8', '0.1.1-rc.1', '0.1.1-rc.2',
    '0.1.2-alpha.2', '0.1.2-alpha.3', '0.1.2-alpha.4', '0.1.2-alpha.5',
    '0.1.2-rc.1', '0.1.3-alpha.2', '0.1.5-alpha.1', '0.1.5-alpha.2',
    '0.1.5-rc.1', '0.1.5-rc.2', '0.1.6-alpha.1', '0.1.5-rc.3',
  ],
  factory: [
    '0.1.6-alpha.2', '0.1.7-alpha.1', '0.1.7-alpha.2', '0.1.7-rc.1',
    '0.1.7-rc.2', '0.2.0-rc.1', '0.2.0-rc.2', '0.2.1-alpha.1',
    '0.2.1-alpha.2', '0.2.1-alpha.3', '0.2.1-alpha.4', '0.2.1-alpha.5',
    '0.2.1-rc.1', '0.2.1-rc.2', '0.2.1-rc.3', '0.2.1-rc.4',
    '0.2.1-rc.5',
  ],
  card: [
    '0.2.2-alpha.2', '0.2.2-alpha.3', '0.2.2-rc.1', '0.2.2-rc.2',
    '0.2.2-rc.3', '0.2.2-rc.4', '0.2.2-rc.5', '0.2.3-alpha.1',
    '0.2.3-alpha.2', '0.2.3-alpha.3', '0.2.3-alpha.4', '0.3.0-alpha.1',
    '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4',
    '0.3.0-rc.5', '0.4.0-alpha.1', '0.4.0-alpha.2', '0.4.0-alpha.3',
    '0.4.0-rc.1', '0.4.0-rc.2', '0.4.1-alpha.1', '0.4.1-alpha.2',
  ],
}
const spaces = {phase:'ready',items:[{workspaceId:'w',sessionIds:['a','b']}]}
const entries = {a:{id:'a'},b:{id:'b'}}

test('release inventory covers each runnable host once', () => {
  const all = Object.values(releases).flat()
  assert.equal(all.length,63)
  assert.equal(new Set(all).size,63)
  assert.ok(!all.includes('0.0.0-stage.1'))
})

for (const [kind,versions] of Object.entries(releases)) {
  const modern = kind === 'factory' || kind === 'card'
  const sidebar = 'sidebar.footer.action', settings = 'settings.action', config = 'plugins.bundle.config'
  const available = new Set([settings])
  if (kind !== 'settings') available.add(sidebar)
  if (modern) available.add(config)
  for (const version of versions) test(`published interface profile ${version}`, () => {
    const seen = [], factories = []
    const slots = {
      spec: name => available.has(name),
      inject(name, register) { if (available.has(name)) register() },
      register(options, entry) { seen.push([options.name,entry]) },
    }
    if (modern) slots.registerFactory = options => factories.push(options)
    registerEntries(slots,'guard','config','launcher')
    assert.deepEqual(seen.filter(([,e]) => e === 'launcher'),[[kind === 'settings' ? settings : sidebar,'launcher']])
    assert.deepEqual(seen.filter(([,e]) => e === 'config'),modern ? [[config,'config']] : [])
    const registered = registerReview(slots,'review','reviewer')
    assert.equal(registered,modern)
    assert.deepEqual(factories,modern ? [{name:'review',scope:'session-maybe'}] : [])
    const render = registered ? (name,props,options) => kind === 'card' ? 'host' : options.fallback : undefined
    assert.equal(renderReview(render,'conversation.approval.card',{},'local'),kind === 'card' ? 'host' : 'local')
    for (const id of ['a','b']) {
      const list = modern ? {byId:{...entries,[id]:{id,retainedBy:{mainView:1}}}} : {byId:entries,current:id}
      assert.deepEqual(sessionScope({...list,phase:'ready'},spaces),{session:id,space:spaces.items[0]})
    }
  })
}

test('stale current cannot override a modern main view or revive a released one', () => {
  const list = {current:'a',byId:{...entries,b:{id:'b',retainedBy:{mainView:1}}}}
  assert.equal(activeSession(list).id,'b')
  list.byId.b.retainedBy.mainView = 0
  assert.equal(activeSession(list),null)
  list.byId.b.retainedBy.mainView = 1
  list.byId.a = {id:'a',retainedBy:{mainView:1}}
  assert.equal(activeSession(list),null)
  assert.equal(workspace(list,spaces),null)
})

test('unready, malformed and inherited session identifiers have no workspace', () => {
  const old = {byId:entries,current:'a'}
  for (const patch of [{phase:'pending'},{current:'constructor'},{current:'missing'},{current:undefined},
    {byId:{a:null}},{byId:{a:{id:'b'}}},{byId:{a:{id:'a',retainedBy:{mainView:'1'}}}}]) {
    assert.deepEqual(sessionScope({...old,...patch},spaces),{session:undefined,space:null})
  }
  for (const items of [null,[{}],[null],[{sessionIds:'a',workspaceId:'w'}],spaces.items.concat(spaces.items)]) {
    assert.equal(workspace(old,{...spaces,items}),null)
  }
  assert.equal(workspace(old,{...spaces,phase:'pending'}),null)
})

test('legacy child session keeps its own identity and follows a unique parent', () => {
  const child = {id:'c',origin:'subagent',parentId:'a'}
  const list = {current:'c',byId:{...entries,c:child}}
  assert.deepEqual(sessionScope(list,spaces),{session:'c',space:spaces.items[0]})
  for (const parentId of ['c','missing','toString']) {
    child.parentId = parentId
    assert.equal(workspace(list,spaces),null)
  }
})

test('missing card leaves the decision pending and local rejection is final', async () => {
  const events = []
  const request = decision(() => events.push('allow'),() => events.push('reject'))
  for (const render of [undefined,() => null,() => undefined,(_name,_props,opts) => opts.fallback]) {
    assert.equal(renderReview(render,'approval',request,'local'),'local')
    assert.equal(request.canAnswer(),true)
    assert.deepEqual(events,[])
  }
  await request.onReject()
  await request.onAllow()
  assert.deepEqual(events,['reject'])
})

test('workspace review skips absent rows and never coerces a malformed title', () => {
  const title = {toString:null,valueOf:null}
  const items = [null,{workspaceId:'w',title},{workspaceId:'z',title:' Hello '}]
  assert.equal(workspaceTitle(items[1]),'')
  assert.equal(reviewPrefix(items,'w','Local'),'w · ')
  assert.equal(reviewPrefix(items,'z','Local'),'Hello (z) · ')
  assert.equal(reviewPrefix(null,'w','Local'),'w · ')
  assert.equal(reviewPrefix(items,undefined,'Local'),'')
})
