import { workComponents } from './work.jsx'
import { registerEntries, registerReview, renderReview, reviewPrefix, workspaceTitle } from './compat.js'
import { parseInput, numberEdit } from './input.js'
import { editHistory, revise, ruleSource, togglePurpose, noSendDemo, visibleSelection, loadWorkspace, actions, modes, choices, uses, fields, blank, resources, validate, equal, change, resolve, template, importDraft, sessionScope } from './policy.js'
import { approvedClock, maskText, numericText, sampleType, sampleView, lineSelection, remainingTime, execute, excerpts, outboundSample, decide, durations, sampleOf, issue, expire } from './simulate.js'
import { workspaceSnapshot, workspaceRisks, rememberEditor, resumeEditor, expansions, decision, saveDraft } from './review.js'
import { strings } from './strings.js'
import css from './style.css' with { type: 'text' }

const id = 'dsh-privacy-guard'
const globalKey = id + ':draft:1'
const sampleTable = JSON.stringify([
  {name:'customer', type:'text', view:'MOCK', value:'Demo', share:true},
  {name:'amount', type:'number', view:'MOCK', value:1200, share:false},
  {name:'token', type:'text', view:'HIDDEN'}
],null,2)

const draftKey = scope => scope ? globalKey + ':' + encodeURIComponent(scope) : globalKey
const loadSaved = scope => load(draftKey(scope))
function load(key) {
  let target = globalKey
  try {
    const raw = localStorage.getItem(target)
    const common = raw === null ? blank() : validate(parseInput(raw))
    target = key
    const text = key === globalKey ? raw : localStorage.getItem(key)
    const {draft,stale} = key === globalKey ? {draft:common} : loadWorkspace(text === null ? blank() : parseInput(text),common)
    return {raw, common, text, draft, stale}
  } catch { return {failed:target} }
}
const nameOf = (item,t) => item.title || t(item.id)
function format(value,t,missing = "unset") {
  if (Array.isArray(value)) return value.map(k => t(k)).join(" · ") || t("purposeEmpty")
  if (typeof value === "boolean") return t(value ? "hardOn" : "hardOff")
  return t(value ?? missing)
}

window.__ModuleLoader__.load({
  id,
  factory(require) {
    const React = require('react')
    const {useState, useEffect, useRef, useSyncExternalStore} = React
    function Pick({t, options, value, set, label, disabled, empty}) {
      return <select aria-label={label} value={value ?? ""} disabled={disabled} onChange={e => set(e.target.value || undefined)}>
        {empty && <option value="">{empty}</option>}
        {options.map(k => <option key={k} value={k}>{t(k)}</option>)}
      </select>
    }
    function Button({children, active, ...props}) {
      return <button type="button" className={active ? "pg-btn pg-active" : "pg-btn"} {...props}>{children}</button>
    }
    const {Instructions,WorkPanel,ClockFields,useClock} = workComponents(React,Button)
    function NumberField({t,value,change}) {
      // Preserve intermediate typing such as 1.0 and 1e- until blur.
      const [typing,setTyping] = useState(null)
      const text = typing && Object.is(typing.value,value) ? typing.text : numericText(value)
      const invalid = typeof value !== "number"
      return <>
        <input type="text" aria-label={t("sampleValue")} aria-invalid={invalid}
          placeholder={t("sampleValue")} value={text} maxLength={512} onBlur={() => setTyping(null)}
          onChange={e => {
            const text = e.target.value, next = numberEdit(text)
            setTyping({text,value:next}); change(next)
          }}/>
        {invalid && <small role="status">{t("numberHint")}</small>}
      </>
    }
    function SampleFields({t, mock, setMock}) {
      let rows
      try {
        rows = parseInput(mock)
        if (!Array.isArray(rows) || rows.length > 32 || !rows.every(row => row && typeof row.name === "string" &&
            (row.type === undefined || typeof row.type === "string") && ["MOCK","EMPTY","HIDDEN"].includes(row.view))) {
          return <p role="alert">{t("badTableShape")}</p>
        }
      } catch (error) {
        const reason = ["duplicateKey","lossyNumber"].includes(error.message) ? error.message : "badTableJson"
        return <p role="alert">{t(reason)}</p>
      }
      const numberError = rows.some(row => row.view === "MOCK" && row.type === "number" && typeof row.value !== "number")
      const save = next => setMock(JSON.stringify(next,null,2))
      function editRow(i,changes) {
        save(rows.map((r,j) => i === j ? {...r,...changes} : r))
      }
      return <div className="pg-samples">
        {!numberError && sampleOf({kind:"table"},{view:"MOCK"},mock) === null && <p role="alert">{t("mockError")}</p>}
        {rows.map((row,i) => {
          const type = row.type === "list" ? "array" : row.type || "text"
          const options = Array.isArray(row.options) ? row.options.filter(o => typeof o === "string") : []
          const value = ["string","boolean","number"].includes(typeof row.value) ? String(row.value) : ""
          return <fieldset key={i}><legend>{i+1}</legend>
            <input value={row.name} aria-label={t("field")} placeholder={t("field")} maxLength={40} onChange={e => editRow(i,{name:e.target.value})}/>
            <Pick t={t} label={t("view")} options={["MOCK","EMPTY","HIDDEN"]} value={row.view} set={view => editRow(i,sampleView(row,view))}/>
            {row.view !== "HIDDEN" && <>
              <Pick t={t} label={t("sampleKind")} options={["text","number","boolean","date","enum","array"]} value={type} set={k => editRow(i,sampleType(row,k))}/>
              {row.view === "MOCK" && (type === "boolean" ?
                <Pick t={t} label={t("sampleValue")} options={["yes","no"]} empty={typeof row.value === "boolean" ? undefined : "—"} value={typeof row.value !== "boolean" ? "" : row.value ? "yes" : "no"} set={v => editRow(i,{value:v === undefined ? undefined : v === "yes"})}/> :
                type === "enum" ? <>
                  <input aria-label={t("options")} placeholder={t("options")} value={options.join(",")} onChange={e => editRow(i,{options:e.target.value.split(","),value:undefined})}/>
                  <select aria-label={t("sampleValue")} value={value} onChange={e => editRow(i,{value:e.target.value})}><option value="">—</option>{options.map((o,j) => <option key={j} value={o}>{o}</option>)}</select>
                </> : type === "array" ? <small>{t("listValue")}</small> :
                type === "number" ? <NumberField t={t} value={row.value} change={value => editRow(i,{value})}/> :
                <input aria-label={t("sampleValue")} type={type === "date" ? type : "text"} placeholder={t("sampleValue")} value={value} maxLength={512} onChange={e => editRow(i,{value:e.target.value})}/>)}
              <label><input type="checkbox" checked={row.share === true} onChange={e => editRow(i,{share:e.target.checked})}/>{t("share")}</label>
            </>}
            <Button onClick={() => save(rows.filter((_,j) => i!==j))}>{t("remove")}</Button>
          </fieldset>
        })}
        <Button disabled={rows.length >= 32} onClick={() => save([...rows,{name:"",type:"text",view:"MOCK",value:"",share:false}])}>{t("addField")}</Button>
      </div>
    }
    function Editor({t, item, parent, rule, result, patch, restore, mock, clockData, setMock, test, remove, local}) {
      const fixed = noSendDemo(item.id)
      const purposes = result.purposes ?? []
      return <aside>
        <div className="pg-line pg-resource-title"><strong>{nameOf(item,t)}</strong><small>{item.kind && t(item.kind)} {item.path}</small></div>

        <div className="pg-rule pg-columns"><span>{t("fieldLabel")}</span><span>{t("currentValue")}</span><span>{t("effective")}</span></div>
        {["view", ...actions].map(k => {
          const disabled = k === "send" && (fixed || result.hard)
          return <div key={k} className="pg-setting">
            <label className="pg-rule"><span>{t(k)}</span>
              <Pick t={t} label={t(k)} disabled={disabled} options={k === "view" ? modes : choices} value={rule[k]}
                empty={local ? t("inherit") + " · " + format(parent[k],t) : t("unset")} set={v => patch(k,v)}/>
              <b>{format(result[k],t)}</b></label>
            {k === "send" && fixed && <small>{t("noSendDemo")}</small>}
            {(k === "read" || k === "send") && !disabled && result[k] && result[k] !== "deny" && !result.view && <small>{t("needView")}</small>}
            {k === "send" && !disabled && result.send && result.send !== "deny" && !purposes.length && <small>{t("needsPurpose")}</small>}

          </div>
        })}
        {!fixed && <>
          <label><input type="checkbox" disabled={!!parent.hard} checked={!!result.hard} onChange={e => patch("hard",e.target.checked || undefined)}/>{t("hard")}</label>
          {parent.hard && <small>{t("blocked")}</small>}
          <fieldset disabled={!!result.hard}><legend>{t("purposes")} · {format(result.purposes,t)}</legend>
            {local && rule.purposes?.length === 0 && <small>{t("excludePurposes")}</small>}
            {uses.map(u => <label key={u} title={t(u+"Help")}><input type="checkbox" checked={purposes.includes(u)} onChange={e => patch("purposes",togglePurpose(purposes,parent.purposes,u,e.target.checked))}/>{t(u)}</label>)}
            {rule.purposes && <Button onClick={() => patch("purposes",undefined)}>{t(local ? "inherit" : "unsetPurpose")}</Button>}
          </fieldset>
        </>}
        {result.view === "MOCK" && <div className="pg-stack">{t("mock")}
          {item.id === "clock" ? <ClockFields t={t} data={clockData} change={setMock}/> : item.kind === "table" ? <>
            <p>{t("tableHelp")}</p><SampleFields {...{t,mock,setMock}}/>
            <details><summary>{t("raw")}</summary><textarea aria-label={t("raw")} rows={10} maxLength={8192} value={mock} onChange={e => setMock(e.target.value)}/></details>
          </> : <textarea aria-label={t("mock")} rows={2} maxLength={8192} value={mock} onChange={e => setMock(e.target.value)}/>}
        </div>}
        <small>{t("previewHint")} · {format(result.view,t)}</small>
        <pre>{result.read === "allow" ? !result.view ? t("needView") : sampleOf(item,result,mock) ?? t("noSample") : format(result.read,t)}</pre>
        <div className="pg-line"><Button onClick={restore}>{t(local ? "restore":"revert")}</Button>
          {test && <Button onClick={test}>{t("test")}</Button>}
          {remove && <Button onClick={remove}>{t("remove")}</Button>}</div>
      </aside>
    }
    function SettingGuide({t}) {
      const describe = keys => <dl>{keys.map(k => <div key={k}><dt>{t(k)}</dt><dd>{t(k+"Help")}</dd></div>)}</dl>
      return <details className="pg-guide pg-box"><summary>{t("helpTitle")}</summary>
        {describe(["unset",...choices])}
        <strong>{t("viewOptions")}</strong>{describe(modes)}
        <strong>{t("purposeHint")}</strong>{describe(uses)}
      </details>
    }
    function MaskPanel({t,close,hasInput}) {
      const [input,setInput] = useState("")
      const [target,setTarget] = useState("")
      const [alias,setAlias] = useState("")
      const [result,showResult] = useState(null)
      React.useLayoutEffect(() => {
        hasInput.current = Boolean(input || target || alias)
        return () => { hasInput.current = false }
      },[input,target,alias,hasInput])
      function field(label,value,set,rows) {
        return <label>{t(label)}<textarea rows={rows} value={value} autoComplete="off" spellCheck={false} autoCorrect="off" autoCapitalize="off"
          onChange={e => { set(e.target.value); showResult(null) }}/></label>
      }
      function loadExample() {
        if ((input || target || alias) && !window.confirm(t("maskReplace"))) return
        setInput(t("maskDemoText")); setTarget("LAB-PC-17"); setAlias("DEMO-PC"); showResult(null)
      }
      return <section className="pg-box pg-example" aria-label={t("maskTitle")}>
        <div className="pg-line"><strong>{t("maskTitle")}</strong><span className="pg-grow"/>
          <Button onClick={close}>{t("maskClose")}</Button></div>
        <p>{t("maskHelp")}</p>
        <Button onClick={loadExample}>{t("maskExample")}</Button>
        {field("maskInput",input,setInput,4)}
        <div className="pg-line pg-mask-fields">{field("maskTarget",target,setTarget,1)}{field("maskAlias",alias,setAlias,1)}</div>
        <div className="pg-line"><Button active onClick={() => showResult(maskText(input,target,alias))}>{t("maskRun")}</Button>
          <Button onClick={() => {setInput("");setTarget("");setAlias("");showResult(null)}}>{t("maskClear")}</Button></div>
        <div role="status">{result && t(result.status)}{result?.count && " · " + result.count}</div>
        {result?.output && <><pre tabIndex={0}>{result.output}</pre><small>{t("maskReview")}</small></>}
      </section>
    }
    function Example({t,close}) {
      const doc = {id:"docs"}
      const result = {view:"MOCK",read:"ask",send:"ask",purposes:["infer"]}
      return <section className="pg-box pg-example">
        <div className="pg-line"><strong>{t("tryDocs")}</strong><span className="pg-grow"/>
          <Button onClick={close}>{t("endExample")}</Button></div>
        <Grants t={t} items={[doc]} item={doc} result={result} mock={t("exampleText")} space="example" demo/>
      </section>
    }
    function Grants({t, items, item, select, result, mock, space, configure, demo = false}) {
      const [q,set] = useState({tool:'reader',action:demo?'send':'read',target:demo?'demoA':'proxy',purpose:'infer',duration:'once'})
      const [selected,setSelected] = useState([])
      const [range,setRange] = useState("")
      function pickLines(next) {
        setRange(next.join(", ")); setSelected(next); show(null)
      }
      const [grants,update] = useState([])
      const [receipt,show] = useState(null)
      const [,tick] = useState(0)
      const [expired,noteExpiry] = useState(false)
      useEffect(() => {
        if (!grants.some(g => Number.isFinite(g.until))) return
        const timer = setInterval(() => {
          const live = expire(grants,null)
          if (live.length !== grants.length) {
            update(current => expire(current,null)); noteExpiry(true)
          } else tick(n => n+1)
        },1000)
        return () => clearInterval(timer)
      },[grants])
      const outbound = q.action === "send"
      const lines = outbound ? excerpts(item,result,mock) : []
      const {part,sample:live} = outbound ? outboundSample(item,result,mock,selected) : {part:null,sample:sampleOf(item,result,mock)}
      const query = {workspace:space,task:'demo',id:item.id,tool:q.tool,action:q.action,
        target:outbound?q.target:null,purpose:outbound?q.purpose:null,part}
      const sample = approvedClock(result,query,live,grants)
      const decision = decide(result,query,sample,grants)
      const eligible = ["deny","ask"].includes(decision)
      const permitted = ["allow","granted"].includes(decision)
      const selectedLines = new Set(selected)
      const invalidRange = range.trim() && !selected.length
      const showLines = lines.length > 0 && (eligible || permitted || decision === "needLines" || decision === "noSample")
      function run() {
        const next = execute(result,query,sample,grants)
        update(next.grants)
        show(next.consumed ? "usedOnce" : ["allow","granted"].includes(next.result) ? "completed" : "notExecuted")
      }
      function approve() {
        const grant = issue(result,query,sample,q.duration)
        if (grant) { update([...expire(grants,grant.key),grant]);noteExpiry(false);show(null) }
      }
      const control = (key,options) => <label>{t(key)}<Pick t={t} label={t(key)} options={options} value={q[key]} set={v => {
        show(null); set({...q,[key]:v})
        if (key !== "duration") pickLines([])
      }}/></label>
      return <section className="pg-grants">
        <p>{t(demo ? (outbound ? "exampleHelp" : "exampleReadHelp") : "grantsHelp")}</p>
        <div className="pg-line">{!demo && <label>{t("resource")}<select value={item.id} onChange={e => {select(e.target.value);pickLines([]);show(null)}}>
          {items.map(x => <option key={x.id} value={x.id}>{nameOf(x,t)}</option>)}
        </select></label>}{control("tool",["reader","editor"])}{control("action",demo?["read","send"]:actions)}
        {outbound && <>{control("target",["proxy","demoA","demoB"])}{control("purpose",demo?["infer"]:uses)}</>}
        </div>
        {showLines && <fieldset className="pg-excerpts"><legend>{t("chooseLines")} · {selected.length} / {lines.length}</legend>
          <label className="pg-range">{t("rangeLabel")}<textarea rows={1} value={range} placeholder={demo ? "1, 3" : lines.slice(0,2).map(row => row.line).join(", ")} aria-invalid={!!invalidRange}
            onChange={e => {
              const text = e.target.value
              setRange(text); setSelected(lineSelection(text,lines) ?? []); show(null)
            }}/></label>
          {invalidRange && <small role="alert">{t("rangeInvalid")}</small>}
          <div>{lines.map(({line,text}) => <label key={line}>
            <input type="checkbox" checked={selectedLines.has(line)} onChange={e => {
              pickLines(e.target.checked ? [...selected,line].sort((a,b) => a-b) : selected.filter(n => n !== line))
            }}/><span>{line} · {text}</span>
          </label>)}</div>
          <Button disabled={!range} onClick={() => pickLines([])}>{t("clearSelection")}</Button>
        </fieldset>}
        <div className="pg-box">
          <div role="status" aria-atomic="true">
            {receipt && <div className="pg-review">{t(receipt)}</div>}
            <strong>{t("nextDecision")} · {t(decision)}</strong>
          </div>
          {decision === "unknownTarget" && <p>{t("chooseDemo")}</p>}
          {decision === "granted" && <p>{t(item.id === "clock" && result.view === "MOCK" && ["read","send"].includes(q.action) ? "clockSnapshot" : "executeHint")}</p>}
          {decision === "unset" && <p>{t("unsetHelp")}</p>}
          {eligible && <p>{t(decision === "ask" ? "approveHere" : "denyHelp")}</p>}
          {outbound && (eligible || permitted) && <>
            <p>{t("payload")} · {t(q.target)} · {t(q.purpose)} · {part && t("lineNumbers") + " " + part + " · "}{new TextEncoder().encode(sample).length} {t("previewSize")}</p>
            <pre tabIndex={0}>{sample}</pre></>}
          {!outbound && permitted && q.action === "read" && <pre tabIndex={0}>{sample}</pre>}
          <div className="pg-line">
            {eligible && <>{control("duration",Object.keys(durations))}<Button active onClick={approve}>{t("approve")}</Button></>}
            <Button disabled={!permitted} active={permitted} onClick={run}>{t("execute")}</Button>
            {configure && !permitted && <Button onClick={configure}>{t("editRule")}</Button>}
          </div>
        </div>
        <h3>{t("grants")} · {grants.length}</h3>
        {expired && <p role="status">{t("elapsed")}</p>}
        {!grants.length && <p>{t("noGrants")}</p>}
        {grants.map(g => <div className="pg-line pg-box" key={g.key}>
          <strong>{nameOf(items.find(x => x.id === g.q.id),t)}</strong>
          {[g.q.tool,g.q.action,g.q.target,g.q.purpose,g.duration].filter(Boolean).map(k => t(k)).join(" · ")}
          {g.q.part && <span>{t("lineNumbers")} {g.q.part}</span>}
          {Number.isFinite(g.until) && <span>{t("remaining")} {remainingTime(g.until)}</span>}
          <Button onClick={() => {update(expire(grants,g.key));noteExpiry(false);show("revoked")}}>{t("revoke")}</Button></div>)}
        <div className="pg-line">{["task","session"].map(k => <Button key={k} disabled={!grants.some(g => k === "session" || g.duration !== "session")} onClick={() => {update(expire(grants,k));noteExpiry(false);show(k === "task" ? "taskEnded" : "sessionEnded")}}>{t(k === "task" ? "endTask" : "endSession")}</Button>)}</div>
      </section>
    }
    // The host card requires an actual scope binding, even when launched from a root slot.
    const reviewSlot = "privacy-guard.review"
    function ScopedReview({sessionId, expectedSession, request, backup, renderFactorySlot}) {
      if (!sessionId || sessionId !== expectedSession) return backup
      return renderReview(renderFactorySlot,"conversation.approval.card",request,backup)
    }
    let sequence = 0
    function Review({t, session, renderFactorySlot, subject, local, allow, reject}) {
      const [requestKey] = useState(() => id + ":review:" + ++sequence)
      const current = useRef(null)
      React.useLayoutEffect(() => {
        const answer = decision(allow, reject)
        current.current = answer
        return answer.cancel
      }, [requestKey])
      const request = {
        requestKey, subject:{name:subject}, title:t("riskPrompt"),
        description:t(local ? "riskLocal" : "riskGlobal") + " " + t("riskDetail"),
        allowLabel:t("riskAllow"),
        canAnswer:() => current.current?.canAnswer() === true,
        onAllow:async () => current.current?.onAllow(),
        onReject:async () => current.current?.onReject(),
      }
      const backup = <div>
        <strong>{subject}</strong> · <small>{t("riskFallback")}</small>
        <p>{request.title} {request.description}</p>
        <div className="pg-line"><Button onClick={request.onReject}>{t("riskReject")}</Button>
          <Button active onClick={request.onAllow}>{request.allowLabel}</Button></div>
      </div>
      return session
        ? renderReview(renderFactorySlot,reviewSlot,{expectedSession:session,request,backup},backup)
        : backup
    }
    function Center({t, space, onClose, modal, openSettings, session, renderFactorySlot, editors, scopeKey, spaces}) {
      const diff = useRef(null)
      const [revision,bump] = useState(0)
      const keyFor = tab => draftKey(tab === 'global' ? '' : space.workspaceId)
      const [initial] = useState(() => resumeEditor(editors,scopeKey,k => load(keyFor(k))))
      const [tab,switchTab] = useState(initial.tab)
      const local = tab !== 'global'
      const key = keyFor(tab)
      const [saved,baseline] = useState(initial.saved)
      const [history,setHistory] = useState(() => initial.history ?? editHistory(saved.draft))
      const {draft} = history
      const [notice,notify] = useState(initial.mocks ? "restored" : null)
      const [conflict,setConflict] = useState(!!initial.conflict)
      const message = conflict ? "conflict" : notice
      const [active,select] = useState(initial.active ?? "workspace")
      const [checked,check] = useState([])
      const [category,filter] = useState("all")
      const [source,scope] = useState("check")
      const [search,find] = useState("")
      const [panel,open] = useState(initial.text ? "transfer" : "")
      React.useLayoutEffect(() => { if (panel === "diff") diff.current?.focus() },[panel])
      const [text,edit] = useState(initial.text ?? "")
      const [mocks,store] = useState(initial.mocks ?? {})
      React.useLayoutEffect(() => {
        rememberEditor(editors,scopeKey,{tab,saved,history,active,mocks,text})
      },[editors,scopeKey,tab,saved,history,active,mocks,text])
      const clockValue = useClock(mocks.clock?.clock)
      const otherEdits = [...editors.keys()].filter(k => k !== scopeKey).length
      const impact = React.useMemo(() => {
        if (local || panel !== "diff" || saved.failed || equal(saved.draft,draft)) return null
        try {
          const rows = workspaceSnapshot(localStorage,globalKey)
          return {rows, risks:workspaceRisks(rows,saved.draft,draft)}
        } catch { return {failed:true,risks:[]} }
      },[local,panel,saved,draft])
      useEffect(() => {
        const externalChange = e => {
          if (e.key === null || e.key === key || e.key === globalKey || (!local && panel === "diff" && e.key.startsWith(globalKey + ":"))) setConflict(true)
        }
        window.addEventListener("storage",externalChange)
        return () => window.removeEventListener("storage",externalChange)
      },[key,local,panel])
      const [action,choose] = useState("send")
      const [value,pick] = useState("")
      const dirty = !equal(saved.draft,draft) || Boolean(saved.stale?.length)
      function reset(next = tab) {
        if (!equal(saved.draft,draft) && !window.confirm(t("discard"))) return
        const data = load(keyFor(next))
        switchTab(next); setConflict(false); baseline(data); setHistory(editHistory(data.draft)); notify(null); open(""); check([])
        filter("all"); scope("check"); find(""); pick("")
      }
      const maskInput = useRef(false)
      const transient = Boolean(text || Object.keys(mocks).length)
      const close = () => {
        if (otherEdits || transient || maskInput.current) {
          if (!window.confirm(t("discardAll"))) return
        } else if (dirty && !window.confirm(t("discard"))) return
        onClose()
        return true
      }
      const header = <div className="pg-line pg-head">
        <strong>{t("title")}</strong><small>0.0.10</small><b>{t("notice")}</b>
        {modal && openSettings && <Button onClick={() => {if (close()) openSettings()}}>{t("workSettings")}</Button>}
        {onClose && <Button data-pg-close="" onClick={close} aria-label={t("close")}
          aria-keyshortcuts={modal ? "Escape" : undefined} title={modal ? t("exitHint") : t("close")}>
          {modal && <small>{t("exitHint")}</small>}<span aria-hidden="true">×</span>
        </Button>}
      </div>
      if (saved.failed) return <>{header}<div className="pg-body" role="alert">{t("error")}
        <Button onClick={() => reset()}>{t("reload")}</Button>
        <Button onClick={() => {
          if (!window.confirm(t("checkClear"))) return
          try { localStorage.removeItem(saved.failed); reset() } catch { notify("error") }
        }}>{t("clear")}</Button></div></>
      const parent = local ? saved.common : blank()
      const items = resources(parent,draft)
      const effective = x => resolve(x,parent,draft)
      const from = (x,layer = draft) => ruleSource(x.id,layer,parent,local)
      const rows = items.filter(x => (category === "all" || x.category === category) && (source === "check" || from(x,saved.draft) === source) && nameOf(x,t).toLowerCase().includes(search.trim().toLowerCase()))
      const {current,selected} = visibleSelection(rows,active,checked)
      const item = current || items[0]
      const result = effective(item)
      const rule = draft.rules[item.id] || {}
      const mock = item.id === "clock" ? clockValue : mocks[item.id] ?? (item.kind === "table" ? sampleTable : item.sample || "")
      const changes = resources(parent,saved.draft).concat(items.filter(x => draft.custom.some(c => c.id === x.id) && !saved.draft.custom.some(c => c.id === x.id))).flatMap(x => {
        const before = saved.draft.rules[x.id] || {}, after = draft.rules[x.id] || {}
        const prefix = nameOf(x,t) + " · "
        const lines = fields.filter(k => !equal(before[k],after[k])).map(k => prefix+t(k)+"   "+format(before[k],t,local ? "inherit" : "unset")+" → "+format(after[k],t,local ? "inherit" : "unset"))
        if (!items.some(i => i.id === x.id)) lines.push(prefix+t("remove"))
        else if (draft.custom.some(c => c.id === x.id) && !saved.draft.custom.some(c => c.id === x.id)) lines.push(prefix+t("new"))
        return lines
      })
      if (saved.stale?.length) changes.unshift(t("stale"), ...saved.stale)
      const riskLines = changes => changes.map(({item:x,field,from,to,workspaceId}) => {
        const prefix = reviewPrefix(spaces,workspaceId,t("local"))
        if (field === "unreadable") return prefix + t("unreadable")
        const label = nameOf(x,t) + (x.path ? " (" + x.path + ")" : "")
        const detail = field === "overrideLost" ? t("overrideLost") : field === "remove" ? t("riskRemoval")
          : field === "hard" ? t("riskHard")
          : t(field) + "   " + format(from,t) + " → " + format(to,t)
        return prefix + label + " · " + detail
      })
      const direct = riskLines(expansions(parent,saved.draft,draft))
      const indirect = riskLines(impact?.risks ?? [])
      const riskCount = direct.length + indirect.length
      function modify(next) {
        try {
          validate(next,parent); setHistory(revise(history,"edit",next)); bump(n => n+1); notify(null)
        } catch { notify("invalid") }
      }
      function step(action) {
        setHistory(revise(history,action))
        bump(n => n+1); notify(action === "undo" ? "undone" : "redone"); check([])
        if (panel !== "diff" && panel !== "example" && panel !== "mask") open("")
      }
      function clearFilters() {
        filter("all"); scope("check"); find(""); check([])
      }
      function preview() {
        open("diff")
        if (panel === "diff") diff.current?.focus()
      }
      function commit() {
        try {
          if (conflict || impact?.failed || (!local && !impact?.rows)) return
          const next = saveDraft(localStorage,globalKey,key,saved,draft,impact?.rows)
          if (!next) return setConflict(true)
          baseline(next); setHistory(editHistory(next.draft)); notify("saved"); open("")
        } catch { bump(n => n+1); notify("error") }
      }
      function restore(remove) {
        const rules = {...draft.rules}; delete rules[item.id]
        modify({...draft,rules,custom:remove ? draft.custom.filter(x => x.id !== item.id) : draft.custom})
        if (remove) { check([]); select("workspace") }
      }
      function add(e) {
        e.preventDefault()
        try {
          const form = new FormData(e.currentTarget)
          const kind = form.get("kind")
          const entry = {id:"custom-"+crypto.randomUUID(),kind,title:form.get("title").trim(),path:kind === "table" ? "" : form.get("path").trim()}
          const next = {...draft,custom:[...draft.custom,entry]}
          modify(validate(next,parent)); select(entry.id); filter("custom"); scope("check"); find("");open("")
        } catch { notify("invalid") }
      }
      const toggle = k => open(panel === k ? "" : k)
      return <>
        {header}
        <div className="pg-body">
        {local && space && <strong>{workspaceTitle(space) || space.workspaceId}</strong>}
        <nav className="pg-line">{["global","local","grants"].map(k => <Button key={k} active={tab === k} aria-pressed={tab===k} disabled={!space && k!=="global"} onClick={() => tab !== k && reset(k)}>{t(k)}</Button>)}
          {tab !== "grants" && <><span className="pg-grow"/><small role="status">{dirty && t("dirty")}</small>
          <Button disabled={!history.past.length} onClick={() => step("undo")}>{t("undo")}</Button>
          <Button disabled={!history.future.length} onClick={() => step("redo")}>{t("redo")}</Button>
          <Button disabled={!dirty || conflict} active={dirty} onClick={preview}>{t(panel === "diff" ? "diff" : "save")}</Button></>}</nav>
        {otherEdits > 0 && <div className="pg-box" role="status">{t("pendingEditors")} · {otherEdits}</div>}
        {saved.stale?.length > 0 && <div className="pg-box" role="status">{t("stale")} · {saved.stale.length}</div>}
        {message && <div role="status" className="pg-box">{t(message)} {message === "conflict" && <Button onClick={() => reset()}>{t("reload")}</Button>}</div>}
        {tab === "grants" ? !conflict && <Grants {...{t,items,item,select,result,mock}} space={space.workspaceId} configure={() => reset("local")}/> : <>
          <div className="pg-line">
            <SettingGuide t={t}/><span className="pg-grow"/>
            <Button active={panel === "mask"} aria-expanded={panel === "mask"} onClick={() => toggle("mask")}>{t(panel === "mask" ? "maskClose" : "maskTitle")}</Button>
          </div>
          {panel === "mask" && <MaskPanel t={t} hasInput={maskInput} close={() => open("")}/>}
          <div className="pg-line">
            <Button active={panel === "example"} aria-expanded={panel === "example"} onClick={() => toggle("example")}>{t("tryDocs")}</Button>
            {["new","batch","diff","transfer"].map(k => <Button key={k} active={k===panel} onClick={() => toggle(k)}>{t(k)}</Button>)}
            <Button onClick={() => {modify({...draft,rules:{}});open("diff")}}>{t(local ? "resetLocal" : "reset")}</Button>
          </div>
          {panel === "example" && <Example t={t} close={() => open("")}/>}
          {panel === "new" && <form className="pg-box pg-line" onSubmit={add}>
            <input name="title" aria-label={t("name")} placeholder={t("name")} maxLength={48} required/>
            <select name="kind" aria-label={t("kind")}>{["document","folder","table"].map(k => <option key={k} value={k}>{t(k)}</option>)}</select>
            <input name="path" aria-label={t("path")} placeholder={t("path")} maxLength={180}/>
            <button className="pg-btn" type="submit">{t("new")}</button><small>{t("localOnly")}</small></form>}
          {panel === "batch" && <div className="pg-line pg-box">{t("selected")} {selected.length}
            <Pick t={t} label={t("action")} options={actions} value={action} set={v => {choose(v);pick("")}}/>
            <Pick t={t} label={t("batch")} empty={t("chooseBatch")} options={[local ? "inherit" : "unset",...choices]} value={value} set={pick}/>
            <Button disabled={!selected.length || !value} onClick={() => {
              const setting = choices.includes(value) ? value : undefined
              if (action === "send" && setting && items.some(x => selected.includes(x.id) && (noSendDemo(x.id) || (effective(x).hard && setting !== "deny")))) return notify("invalid")
              modify(selected.reduce((d,k) => change(d,k,action,setting),draft));check([]);pick("");open("diff")
            }}>{t("apply")}</Button></div>}
          {panel === "diff" && <section className="pg-box" tabIndex={-1} ref={diff} aria-label={t("diff")}>
            <strong>{t("confirmation")}</strong><pre>{changes.join("\n") || t("none")}</pre>
            {impact?.failed && <p role="alert">{t("error")}</p>}
            {impact?.rows && <p>{t("workspaceCheck")} · {impact.rows.length}</p>}
            {riskCount > 0 && <div className="pg-review">
              <strong>{t("riskHeading")} · {riskCount}</strong> <small>{t("riskBefore")}</small>
              {direct.length > 0 && <pre tabIndex={0}>{direct.join("\n")}</pre>}
              {indirect.length > 0 && <><strong>{t("workspaceImpact")}</strong><pre tabIndex={0}>{indirect.join("\n")}</pre></>}
              {!conflict && !impact?.failed && <Review key={revision} {...{t,session,renderFactorySlot,local}}
                subject={local ? t("local") + " · " + (workspaceTitle(space) || space.workspaceId) : t("global")}
                allow={commit} reject={() => {open("");notify("riskDenied")}}/>}
            </div>}
            <div className="pg-line">
              {!riskCount && <Button disabled={!dirty || conflict || impact?.failed} active={dirty} onClick={commit}>{t("saveReview")}</Button>}
              <Button onClick={() => reset()}>{t("reload")}</Button>
            </div></section>}
          {panel === "transfer" && <div className="pg-box">
            <strong>{t("importTarget")} · {local ? t("local") + " · " + (workspaceTitle(space) || space.workspaceId) : t("global")}</strong>
            <p>{t("transferHelp")}</p>
            <textarea rows={5} value={text} aria-label={t("copy")} placeholder={t("copy")} maxLength={65536} onChange={e => edit(e.target.value)}/>
            <div className="pg-line"><Button onClick={() => {
              const output = template(draft)
              if (!text || text === output || window.confirm(t("replaceTemplate"))) edit(output)
            }}>{t("export")}</Button>
            <Button onClick={() => {try {modify(importDraft(text,draft,parent));edit("");open("diff")} catch (error) {notify(error.message === "duplicateKey" ? "duplicateTemplate" : "invalid")}}}>{t("import")}</Button></div></div>}
          <div className="pg-line"><input value={search} aria-label={t("search")} placeholder={t("search")} onChange={e => {find(e.target.value);check([])}}/>
            <Pick t={t} label={t("all")} value={category} set={v => {filter(v);check([])}} options={["all","file","sys","device","app","net","out","custom"]}/>
            <Pick t={t} label={t("source")} value={source} set={v => {scope(v);check([])}} options={["check","defaults","global",...(local?["local"]:[])]}/>
            {(category !== "all" || source !== "check" || search) && <Button onClick={clearFilters}>{t("clearFilters")}</Button>}
            <small>{rows.length} / {items.length}</small></div>
          {source !== "check" && <small>{t("filterHint")}</small>}
          <div className="pg-layout"><div className="pg-scroll" role="region" aria-label={t("resource")} tabIndex={0}><table>
            <thead><tr><th>{t("resource")}</th>{["view",...actions,"source"].map(k => <th key={k}>{t(k)}</th>)}</tr></thead>
            <tbody>{rows.map(x => {
              const r = effective(x)
              return <tr key={x.id} data-selected={x.id===item.id} onClick={() => select(x.id)}>
                <td><label onClick={e => e.stopPropagation()}><input aria-label={nameOf(x,t)} type="checkbox" checked={selected.includes(x.id)} onChange={e => check(e.target.checked ? [...selected,x.id] : selected.filter(k => k!==x.id))}/></label>
                  <button type="button" className="pg-btn pg-name">{nameOf(x,t)}</button></td>
                {["view",...actions].map(k => <td key={k} data-state={r[k] ?? "unset"}>{format(r[k],t)}</td>)}
                <td>{t(from(x))}</td></tr>
            })}</tbody></table>{!rows.length && <p>{t("empty")}</p>}</div>
            {current && <Editor {...{t,item,rule,result,mock,local}} clockData={mocks.clock} parent={resolve(item,parent)}
              restore={() => restore(false)} remove={draft.custom.some(c => c.id === item.id) ? () => restore(true) : null}
              setMock={v => store({...mocks,[item.id]:v})} patch={(k,v) => modify(change(draft,item.id,k,v))}
              test={space && (local || item.category !== "custom" || saved.draft.custom.some(x => x.id===item.id)) ? () => {if (dirty) return notify("unsavedGrant"); select(item.id); reset("grants")} : null}/>}
          </div></>}
        </div>
      </>
    }
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(id,strings))
      const sessions = ctx.sessions.list, spaces = ctx.workspaces.list
      const watchSession = fn => sessions.subscribe(fn)
      const watchSpaces = fn => spaces.subscribe(fn)
      const hasReview = registerReview(ctx.slots,reviewSlot,ScopedReview)
      function workForm() {
        try {
          const form = ctx.get?.("configForms")?.get(id)
          return typeof form?.subscribe === "function" && typeof form.getSnapshot === "function" ? form : null
        } catch {return null}
      }
      function Settings({t,onClose,renderFactorySlot,modal = false}) {
        const editors = useRef(new Map()).current
        const list = useSyncExternalStore(watchSession,() => sessions.getSnapshot())
        const groups = useSyncExternalStore(watchSpaces,() => spaces.getSnapshot())
        const {session,space} = sessionScope(list,groups)
        const scopeKey = JSON.stringify([session,space?.workspaceId])
        const form = React.useMemo(() => modal ? null : workForm(),[modal])
        const navigation = modal && ctx.get?.("pluginNavigation")
        const openSettings = typeof navigation?.openBundle === "function" ? () => navigation.openBundle(id) : null
        const center = <Center key={scopeKey} {...{t,space,onClose,modal,openSettings,session,scopeKey,editors}}
            renderFactorySlot={hasReview ? renderFactorySlot : undefined} spaces={Array.isArray(groups?.items) ? groups.items : []}/>
        return <div className="pg-root"><style>{css}</style>
          {!modal && <Instructions t={t}/>}
          {!modal && (form ? <WorkPanel t={t} form={form} space={space} loadSaved={loadSaved}/> : <p>{t("workMissing")}</p>)}
          {modal ? center : <details className="pg-lab"><summary>{t("lab")}</summary>{center}</details>}
        </div>
      }
      function Launcher({t,renderFactorySlot}) {
        const dialog = useRef(null)
        const [opened,open] = useState(false)
        return <>
          <button type="button" title={t("title")} aria-label={t("launch")} aria-haspopup="dialog"
            style={{display:"grid",placeItems:"center",width:30,height:30,background:"transparent",color:"inherit",border:0,cursor:"pointer"}}
            onClick={() => {open(true);dialog.current.showModal()}}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z"/><rect x="9" y="10" width="6" height="6" rx="1"/><path d="M10 10V8a2 2 0 0 1 4 0v2"/>
            </svg>
          </button>
          <dialog ref={dialog} className="pg-dialog" aria-label={t("title")} onClose={() => open(false)}
            onCancel={e => {const button = dialog.current.querySelector("[data-pg-close]"); if (button) {e.preventDefault();button.click()}}}>
            {opened && <Settings modal t={t} renderFactorySlot={renderFactorySlot} onClose={() => dialog.current.close()}/>}
          </dialog>
        </>
      }
      registerEntries(ctx.slots,id,Settings,Launcher)
    }
    return {inject:["slots","sessions","workspaces","locale"],apply}
  },
})
