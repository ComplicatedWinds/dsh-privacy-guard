import { coveredTools } from './identity.js'
import { protectionChanges, blockedNames, previewAccess, groupKeys, importRestrictions, mergeAccess, toolGroups } from './access.js'
import { validBlockedNames, validParameterValue, reader, accessKeys, parameterKeys, sameProfile, identityKeys, applyProfiles, clockText, emptyProfile, readProfiles, saveProfile, startClock, staticKeys, wallTime, zones } from './agent.js'
import { workspaceTitle } from './compat.js'

export function workComponents(React, Button) {
  const {useState,useEffect,useMemo,useSyncExternalStore} = React
  function useClock(clock) {
    const [,tick] = useState(0)
    useEffect(() => {
      if (!clock) return
      const timer = setInterval(() => tick(x => x+1),1000)
      return () => clearInterval(timer)
    },[clock])
    return clock ? clockText(clock) : ''
  }
  function ClockFields({t,data,change}) {
    const list = useMemo(zones,[])
    const zone = data?.zone || 'UTC'
    const current = useClock(data?.clock)
    function edit(input, zone) {
      let clock = null
      try { clock = startClock(input,zone) } catch {}
      change({input,zone,clock})
    }
    return <div className="pg-clock">
      <label>{t('timezone')}<select value={zone} onChange={e => edit(data?.input || '',e.target.value)}>
        {!list.includes(zone) && <option value={zone}>{zone}</option>}
        {list.map(z => <option key={z}>{z}</option>)}</select></label>
      <label>{t('startTime')}<input type="datetime-local" step="1" value={data?.input ?? ''}
        onChange={e => edit(e.target.value,zone)}/></label>
      {current ? <span className="pg-time">{current}</span> : <span role="status">{t(data?.input ? 'invalidClock' : 'clockRequired')}</span>}
    </div>
  }
  function Instructions({t}) {
    return <details className="pg-instructions">
      <summary>{t('guideTitle')}</summary>
      <ol>{['guideScope','guideValues','guideTest','guideClock','accessGuide','accessCheck','guideDisable'].map(key => <li key={key}>{t(key)}</li>)}</ol>
      <div>{t('guideLimits')}</div>
      <div>{t('maskTools')} · <code>{coveredTools.join(', ')}</code></div>
    </details>
  }
  function Inherited({t,common,row}) {
    const clock = useClock(!row.time && common.clock)
    const values = Object.entries(common.values).filter(([key]) => !Object.hasOwn(row.values,key))
    if (!values.length && !common.blocked.length && !clock) return null
    return <details className="pg-inherited">
      <summary>{t('inherited')}{common.blocked.length ? ` · ${t('blockedTools')} (${common.blocked.length})` : ''}</summary>
      <dl>
        {values.map(([key,value]) => <div key={key}><dt>{t(key)}</dt><dd>{validParameterValue(value) ? value : t('invalidInherited')}</dd></div>)}
        {clock && <div><dt>{t('clock')}</dt><dd>{clock}</dd></div>}
        {!!common.blocked.length && <div><dt>{t('blockedTools')}</dt><dd>{common.blocked.join(', ')}</dd></div>}
      </dl>
    </details>
  }
  function Permissions({t,row,parent,local,patch,copy}) {
    const inherited = local ? parent?.access : undefined
    const {access,blocked,tools,params} = previewAccess(local ? parent : null,row,reader,parameterKeys)
    const effective = {...access,...params}
    const count = keys => keys.filter(k => effective[k]).length
    function choose(key,mode) {
      const access = {...row.access}
      if (mode) access[key] = mode
      else delete access[key]
      patch({access})
    }
    function matrix(keys) {
      return <div className="pg-matrix">
        <div className="pg-permission pg-columns" aria-hidden="true"><span>{t('accessItem')}</span><span>{t('accessChosen')}</span><span>{t('accessAfter')}</span></div>
        {keys.map(key => <label key={key} className="pg-permission">
          <span>{t(key)}</span>
          <select value={row.access[key] ?? ''} onChange={e => choose(key,e.target.value)}>
            <option value="">{t(local ? 'inherit' : 'accessHost')}</option>
            <option value="ask">{t('ask')}</option><option value="deny">{t('deny')}</option>
          </select>
          <span className="pg-after">{t(effective[key] || 'accessHost')}{inherited?.[key] && inherited[key] === effective[key] ? ` · ${t('agentGlobal')}` : ''}</span>
        </label>)}
      </div>
    }
    return <div className="pg-access">
      <strong>{t('liveHeading')}</strong>
      <div>{t('accessHint')}</div>
      {matrix(groupKeys)}
      {!!blocked.length && <div>{t('accessBlockInfo')} · <code>{blocked.join(', ')}</code></div>}
      <details><summary>{t('accessNames')}</summary>
        {groupKeys.map(k => <div key={k}>{t(k)} · <code>{toolGroups[k].join(', ')}</code></div>)}
        <div className="pg-by-tool"><b>{t('accessPreview')}</b>
          {tools.map(({name,mode}) => <div key={name}><code>{name}</code><span>{t(mode || 'accessHost')}</span></div>)}
        </div>
      </details>
      <div>{t('accessScope')}</div>
      <details><summary>{t('accessParams')} ({count(parameterKeys)}/{parameterKeys.length})</summary>
        <div>{t('accessParamHint')}</div>{matrix(parameterKeys)}
      </details>
      <div><Button onClick={copy}>{t('accessCopy')}</Button></div>
      <div>{t('accessSource')}</div>
    </div>
  }
  function WorkPanel({t,form,space,loadSaved}) {
    const watch = useMemo(() => [fn => form.subscribe(fn),() => form.getSnapshot()],[form])
    const state = useSyncExternalStore(...watch)
    const [local,choose] = useState(false)
    const scope = local ? space?.workspaceId : ''
    // A pending write belongs to the editor that started it.
    const [edits,update] = useState(() => new Map())
    const {draft,notice} = edits.get(scope) ?? {}
    function record(draft,notice = '') {
      update(before => {
        const next = new Map(before)
        if (draft || notice) next.set(scope,{draft,notice})
        else next.delete(scope)
        return next
      })
    }
    const [busy,wait] = useState(false)
    const rows = useMemo(() => {
      try { return readProfiles(state.value?.profiles) } catch { return null }
    },[state.value])
    if (state.status === 'ready' && !rows) return <p role="alert">{t('workInvalid')}</p>
    if (state.status !== 'ready' || !Number.isSafeInteger(state.revision) || typeof form.mutate !== 'function') {
      return <p role="status">{t(state.status === 'loading' ? 'workLoading' : 'workMissing')}</p>
    }
    const base = rows.find(x => x.scope === scope) ?? emptyProfile(scope)
    const row = draft ?? {scope,base,access:base.access ?? {},values:base.values,mask:base.mask ?? [],names:base.blocked.join(', '),
      time:base.clock && {zone:base.clock.zone,input:wallTime(base.clock.start,base.clock.zone),clock:base.clock}}
    const stale = row.scope !== scope || !sameProfile(row.base,base)
    const patch = fields => record({...row,...fields})
    const blocked = blockedNames(row.names)
    const badNames = !validBlockedNames(blocked)
    const invalid = Object.keys(row.values).filter(key => !validParameterValue(row.values[key]))
    const invalidTime = !!row.time && !row.time.clock
    const canApply = scope !== undefined && !busy && draft && !stale && state.writable &&
      !invalid.length && !badNames && !invalidTime
    const common = rows.find(x => x.scope === '')
    const label = local ? `${t('local')} · ${workspaceTitle(space) || scope || t('noWorkspace')}` : t('agentGlobal')
    function changes(before,after) {
      const missing = local ? 'inherit' : 'accessHost'
      return accessKeys.filter(k => before[k] !== after[k]).map(k =>
        `${t(k)} · ${t(before[k] || missing)} → ${t(after[k] || missing)}`)
    }
    function copy() {
      if (scope === undefined || busy || stale || !state.writable) return
      try {
        const imported = importRestrictions(loadSaved(scope),parameterKeys)
        const access = mergeAccess(row.access,imported)
        const lines = changes(row.access,access)
        if (!lines.length) { record(draft,'accessEmpty'); return }
        if (window.confirm([label,t('accessCopyNote'),...lines].join('\n'))) patch({access})
      } catch { record(draft,'accessFailed') }
    }
    async function apply() {
      if (!canApply) return
      let raw
      try {
        raw = saveProfile(rows,{scope,blocked,values:row.values,clock:row.time?.clock ?? null,
          ...(row.mask.length ? {mask:row.mask} : {}),
          ...(Object.keys(row.access).length ? {access:row.access} : {})})
      } catch { record(row,'invalidProfile'); return }
      const warning = row.mask.length || (local && common?.mask?.length) ? '\n'+t('maskConfirm') : ''
      const lines = changes(base.access ?? {},row.access)
      for (const {field,label,keys} of protectionChanges(base,blocked,row.mask)) {
        const names = field === 'mask' ? keys.map(k => t(k)) : keys
        lines.push(`${t(label === 'added' ? 'protectionAdded' : 'protectionRemoved')} · ${t(field === 'mask' ? 'maskHeading' : 'blockedTools')} · ${names.join(', ')}`)
      }
      const summary = lines.length ? [t('accessDiff'),...lines] : []
      if (!window.confirm([label,t('workConfirm')+warning,...summary].join('\n'))) return
      wait(true)
      try {
        const ok = await applyProfiles(form,raw,state.revision)
        record(ok ? null : row,ok ? 'workSaved' : 'workFailed')
      } catch { record(row,'workFailed') } finally {wait(false)}
    }
    const available = staticKeys.filter(key => !Object.hasOwn(row.values,key))
    return <section className="pg-work">
      <div className="pg-line"><strong>{t('workSettings')}</strong><span className="pg-grow"/>
        <Button active={!local} disabled={busy} aria-pressed={!local} onClick={() => choose(false)}>{t('agentGlobal')}</Button>
        <Button active={local} disabled={!space || busy} aria-pressed={local} onClick={() => choose(true)}>{t('local')}</Button></div>
      <p>{t('boundary')}</p>
      {local && scope && <strong>{workspaceTitle(space) || scope}</strong>}
      {local && scope && common && Object.entries(common.values).some(([k,v]) => !Object.hasOwn(row.values,k) && !validParameterValue(v)) &&
        <p role="alert">{t('invalidInherited')}</p>}
      {local && scope && common && <Inherited key={scope} t={t} common={common} row={row}/>}
      <fieldset key={scope} disabled={!state.writable || busy || stale || scope === undefined}>
        <legend>{t('agentParams')}</legend>
        {Object.entries(row.values).map(([key,value]) => <div key={key} className="pg-value">
          <label>{t(key)}<input value={value} aria-invalid={invalid.includes(key)} maxLength={512} autoComplete="off" spellCheck={false}
            onChange={e => patch({values:{...row.values,[key]:e.target.value}})}/></label>
          <Button aria-label={t('remove')+' '+t(key)} onClick={() => {const values = {...row.values};delete values[key];patch({values,mask:row.mask.filter(k => k !== key)})}}>{t('remove')}</Button>
        </div>)}
        {!!invalid.length && <span role="status">{t('parameterHint')} · {invalid.map(tKey => t(tKey)).join(', ')}</span>}
        {!!available.length && <select aria-label={t('addParam')} value="" onChange={e => patch({values:{...row.values,[e.target.value]:''}})}>
          <option disabled value="">{t('addParam')}</option>{available.map(k => <option key={k} value={k}>{t(k)}</option>)}</select>}
        <div className="pg-masking" role="group" aria-label={t('maskHeading')}>
          <strong>{t('maskHeading')}</strong>
          <div>{t('maskHint')}</div>
          {identityKeys.map(key => {
            const inherited = local && common?.mask?.includes(key)
            const enabled = row.mask.includes(key)
            if (!inherited && !Object.hasOwn(row.values,key)) return null
            return <div key={key} className="pg-line">
              {inherited && <span>{t(key)} · {t('maskGlobal')}</span>}
              {Object.hasOwn(row.values,key) && <label><input type="checkbox" checked={enabled}
                onChange={e => patch({mask:e.target.checked ? [...row.mask,key] : row.mask.filter(k => k !== key)})}/>
                {t(inherited ? 'maskKeepLocal' : 'maskOpt')} · {t(key)}</label>}
            </div>
          })}
          {!!(row.mask.length || (local && common?.mask?.length)) && <div>{t('maskConflictHelp')}</div>}
        </div>
        <label><input type="checkbox" checked={!!row.time} onChange={e => patch({time:e.target.checked ? {zone:'UTC',input:'',clock:null} : null})}/>{t('autoClock')}</label>
        {local && common?.clock && !row.time && <span>{t('inheritsClock')}</span>}
        {row.time && <ClockFields t={t} data={row.time} change={time => patch({time})}/>}
      </fieldset>
      <fieldset disabled={!state.writable || busy || stale || scope === undefined}>
        <legend>{t('accessTools')}</legend>
        <Permissions key={scope} {...{t,row,local,patch,copy}} parent={common}/>
        <label>{t('blockedTools')}<input value={row.names} aria-invalid={badNames} autoComplete="off" placeholder={t('blockedHint')} onChange={e => patch({names:e.target.value})}/></label>
        {badNames && <span role="status">{t('toolNameHint')}</span>}
      </fieldset>
      <div className="pg-line"><b>{label}</b><Button active disabled={!canApply} onClick={apply}>{t('workApply')}</Button>
        {draft && <Button disabled={busy} onClick={() => record(null)}>{t('cancel')}</Button>}
        <span role="status">{t(scope === undefined ? 'noWorkspace' : stale ? 'workConflict' : !state.writable ? 'readOnly' : notice || (draft ? 'dirty' : 'workReady'))}</span>
      </div>
    </section>
  }
  return {Instructions,WorkPanel,ClockFields,useClock}
}
