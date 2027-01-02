(() => {
  // src/compat.js
  function activeSession(list) {
    if (!list?.byId || list.phase !== void 0 && list.phase !== "ready") return null;
    const entries = list.byId;
    let retained = false, active = null;
    for (const [id3, row] of Object.entries(entries)) {
      if (!id3 || row?.id !== id3) return null;
      if (!Object.hasOwn(row, "retainedBy")) continue;
      retained = true;
      const count = row.retainedBy?.mainView ?? 0;
      if (!Number.isSafeInteger(count) || count < 0) return null;
      if (!count) continue;
      if (active) return null;
      active = row;
    }
    if (retained) return active;
    const id2 = list.current;
    return typeof id2 === "string" && Object.hasOwn(entries, id2) ? entries[id2] : null;
  }
  function registerEntries(slots, id2, Settings, Launcher) {
    const config = "plugins.bundle.config", sidebar = "sidebar.footer.action";
    slots.inject(config, () => slots.register({ name: config, key: id2, locale: id2 }, Settings));
    const add = (name) => slots.register({ name, id: id2, locale: id2, order: 21 }, Launcher);
    slots.inject(sidebar, () => add(sidebar));
    slots.inject("settings.action", () => slots.spec?.(sidebar) ? [] : add("settings.action"));
  }
  function registerReview(slots, name, component) {
    if (typeof slots.registerFactory !== "function") return false;
    slots.registerFactory({ name, scope: "session-maybe" }, component);
    return true;
  }
  function renderReview(render, name, props, backup) {
    if (typeof render !== "function") return backup;
    return render(name, props, { fallback: backup }) ?? backup;
  }
  function workspaceTitle(space) {
    return typeof space?.title === "string" ? space.title.trim() : "";
  }
  function reviewPrefix(spaces, id2, fallback) {
    if (id2 === void 0) return "";
    const row = Array.isArray(spaces) ? spaces.find((space) => space?.workspaceId === id2) : null;
    const title = workspaceTitle(row);
    return (title ? `${title} (${id2})` : id2 || fallback) + " · ";
  }

  // src/input.js
  function decimal(text) {
    const [coefficient, exponent = "0"] = text.toLowerCase().split("e");
    const [whole, fraction = ""] = coefficient.replace(/^-/, "").split(".");
    const digits = (whole + fraction).replace(/^0+/, "");
    if (!digits) return "0";
    let end = digits.length;
    while (digits[end - 1] === "0") end--;
    const power = Number(exponent) - fraction.length + digits.length - end;
    return digits.slice(0, end) + "e" + power;
  }
  function numberEdit(text) {
    if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(text)) return text;
    const value = Number(text);
    if (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) return text;
    return decimal(text) === decimal(String(value)) ? value : text;
  }
  function parseInput(text) {
    if (typeof text !== "string") throw new Error("invalid");
    const parsed = JSON.parse(text);
    const objects = [];
    const tokens = /"(?:[^"\\]|\\.)*"|[{}]|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/g;
    for (const match of text.matchAll(tokens)) {
      const token = match[0];
      if (token === "{") objects.push(/* @__PURE__ */ new Set());
      else if (token === "}") objects.pop();
      else if (token[0] === '"') {
        let next = match.index + token.length;
        while (/\s/.test(text[next])) next++;
        if (text[next] !== ":") continue;
        const key = JSON.parse(token), keys2 = objects.at(-1);
        if (keys2.has(key)) throw new Error("duplicateKey");
        keys2.add(key);
      } else if (typeof numberEdit(token) !== "number") throw new Error("lossyNumber");
    }
    return parsed;
  }

  // src/policy.js
  var actions = ["list", "read", "write", "send"];
  var modes = ["REAL", "LOCKED", "MOCK", "EMPTY", "HIDDEN", "MINIMAL", "ISOLATED"];
  var choices = ["deny", "ask", "allow"];
  var uses = ["infer", "index", "sync", "diagnose", "improve", "train"];
  var fields = ["view", ...actions, "hard", "purposes"];
  var catalog = [
    ["workspace", "file"],
    ["docs", "file"],
    ["history", "file"],
    ["others", "file"],
    ["config", "file", "MODE=test"],
    ["secrets", "file"],
    ["computer", "sys", "WORKSPACE-PC"],
    ["user", "sys", "Developer"],
    ["home", "sys", "C:\\Workspace\\User"],
    ["lang", "sys", "zh-CN"],
    ["region", "sys", "CN"],
    ["timezone", "sys", "UTC+08:00"],
    ["clock", "sys"],
    ["os", "sys"],
    ["env", "sys"],
    ["product", "device"],
    ["guid", "device"],
    ["serial", "device"],
    ["capacity", "device"],
    ["network", "net"],
    ["endpoint", "net"],
    ["browser", "app"],
    ["clipboard", "app"],
    ["registry", "app"],
    ["context", "out"],
    ["diagnostics", "out"]
  ];
  var builtins = catalog.map(([id2, category, sample]) => ({ id: id2, category, sample }));
  var blank = () => ({ version: 1, rules: {}, custom: [] });
  var resources = (...layers) => [...builtins, ...layers.flatMap((layer) => layer.custom.map((item) => ({ ...item, category: "custom" })))];
  var noSendDemo = (id2) => ["secrets", "product", "guid", "serial"].includes(id2);
  function check(ok) {
    if (!ok) throw new Error("invalid");
  }
  var record = (x) => x && typeof x === "object" && !Array.isArray(x);
  var keys = (x, valid) => check(record(x) && Object.keys(x).every((k) => valid.includes(k)));
  var unique = (a) => new Set(a).size === a.length;
  function validate(layer, parent = blank()) {
    keys(layer, ["version", "rules", "custom"]);
    check(layer.version === 1 && Array.isArray(layer.custom) && layer.custom.length <= 64);
    for (const c of layer.custom) {
      keys(c, ["id", "title", "kind", "path"]);
      check(typeof c.id === "string" && /^custom-[a-f0-9-]{36}$/.test(c.id));
      check(typeof c.title === "string" && /^[^\x00-\x1f\/\\:]{1,48}$/.test(c.title) && c.title.trim());
      check(["document", "folder", "table"].includes(c.kind));
      check(typeof c.path === "string" && c.path.length <= 180);
      if (c.kind === "table") check(c.path === "");
      else check(c.path.split("/").every((p) => /^[^<>:"|?*\\\x00-\x1f]+$/.test(p) && !/[ .]$/.test(p) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(p)));
    }
    const ids = resources(parent, layer).map((x) => x.id);
    check(unique(ids));
    keys(layer.rules, ids);
    for (const rule of Object.values(layer.rules)) {
      keys(rule, fields);
      for (const [key, value] of Object.entries(rule)) {
        if (key === "hard") check(typeof value === "boolean");
        else if (key === "purposes") check(Array.isArray(value) && unique(value) && value.every((v) => uses.includes(v)));
        else check((key === "view" ? modes : choices).includes(value));
      }
    }
    return layer;
  }
  var equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function applyLayer(item, base, patch) {
    const result = { ...base, ...patch };
    if (base.hard) result.hard = true;
    if (result.hard || noSendDemo(item.id) && result.send !== void 0) result.send = "deny";
    if (result.view === "HIDDEN") for (const key of actions) result[key] = "deny";
    if (["EMPTY", "MOCK", "MINIMAL"].includes(result.view)) result.write = "deny";
    if (result.view === "LOCKED") {
      for (const key of ["read", "send"]) if (result[key] === "allow") result[key] = "ask";
    }
    if (result.purposes?.length === 0) result.send = "deny";
    return result;
  }
  function resolve(item, common, local2 = blank()) {
    const inherited = applyLayer(item, {}, common.rules[item.id]);
    return applyLayer(item, inherited, local2.rules[item.id]);
  }
  function change(layer, id2, key, value) {
    const rules = { ...layer.rules }, rule = { ...rules[id2] };
    if (value === void 0) delete rule[key];
    else rule[key] = value;
    if (Object.keys(rule).length) rules[id2] = rule;
    else delete rules[id2];
    return { ...layer, rules };
  }
  function template(layer) {
    const result = blank();
    for (const { id: id2 } of builtins) {
      const rule = layer.rules[id2];
      if (!rule) continue;
      result.rules[id2] = { ...rule };
      if (rule.hard || noSendDemo(id2)) delete result.rules[id2].send;
    }
    return JSON.stringify(validate(result), null, 2);
  }
  function importDraft(text, layer, parent = blank()) {
    check(text.length <= 65536);
    const incoming = validate(parseInput(text));
    check(!incoming.custom.length);
    let next = layer;
    for (const [id2, rule] of Object.entries(incoming.rules)) {
      const item = builtins.find((x) => x.id === id2);
      const inherited = resolve(item, parent);
      const hard = resolve(item, parent, layer).hard;
      check(!(hard && rule.hard === false));
      check(!((hard || rule.hard || noSendDemo(id2)) && rule.send && rule.send !== "deny"));
      for (const [field, value] of Object.entries(rule)) {
        const explicit = Object.hasOwn(layer.rules[id2] ?? {}, field) || field === "hard" && value;
        if (explicit || !equal(value, inherited[field])) next = change(next, id2, field, value);
      }
    }
    return validate(next, parent);
  }
  function sessionScope(sessions, spaces) {
    const active = activeSession(sessions);
    return { session: active?.id, space: active ? owner(active, sessions.byId, spaces) : null };
  }
  function owner(s, entries, spaces) {
    if (spaces?.phase !== "ready" || !Array.isArray(spaces.items)) return null;
    const seen = /* @__PURE__ */ new Set();
    while (["subagent", "side"].includes(s.origin)) {
      if (seen.has(s.id) || typeof s.parentId !== "string" || !Object.hasOwn(entries, s.parentId)) return null;
      seen.add(s.id);
      s = entries[s.parentId];
    }
    let match = null;
    for (const row of spaces.items) {
      if (!Array.isArray(row?.sessionIds)) return null;
      if (!row.sessionIds.includes(s.id)) continue;
      if (match || typeof row.workspaceId !== "string" || !row.workspaceId) return null;
      match = row;
    }
    return match;
  }
  function loadWorkspace(layer, parent) {
    check(record(layer) && Array.isArray(layer.custom) && record(layer.rules));
    const known = new Set(resources(parent, layer).map((x) => x.id));
    const rules = { ...layer.rules };
    const stale = Object.keys(rules).filter((k) => /^custom-[a-f0-9-]{36}$/.test(k) && !known.has(k));
    for (const key of stale) delete rules[key];
    return { draft: validate({ ...layer, rules }, parent), stale };
  }
  function togglePurpose(current, inherited, purpose, checked) {
    const next = checked ? [...current, purpose] : current.filter((v) => v !== purpose);
    return next.length || inherited?.length ? next : void 0;
  }
  function ruleSource(id2, layer, parent, local2) {
    if (Object.keys(layer.rules[id2] || {}).length) return local2 ? "local" : "global";
    return local2 && Object.keys(parent.rules[id2] || {}).length ? "global" : "defaults";
  }
  function visibleSelection(rows, active, checked) {
    const ids = new Set(rows.map((x) => x.id));
    return { current: rows.find((x) => x.id === active) ?? rows[0], selected: checked.filter((k) => ids.has(k)) };
  }
  function editHistory(draft) {
    return { past: [], draft, future: [] };
  }
  function revise(history, action, next) {
    const { past, draft, future } = history;
    if (action === "undo") return past.length ? { past: past.slice(0, -1), draft: past.at(-1), future: [draft, ...future] } : history;
    if (action === "redo") return future.length ? { past: [...past, draft], draft: future[0], future: future.slice(1) } : history;
    if (action !== "edit" || equal(draft, next)) return history;
    return { past: [...past.slice(-19), draft], draft: next, future: [] };
  }

  // src/access.js
  var toolGroups = {
    fileList: ["glob", "ops_glob", "ops_stat", "grep", "ops_grep"],
    fileRead: ["read", "read_image", "ops_inspect_local_file", "ops_read_files", "grep", "ops_grep"],
    fileWrite: ["write", "edit", "apply_patch", "ops_write_file", "ops_edit_file", "ops_remove"],
    commandRun: ["bash", "ops_bash"],
    programRun: ["run_code"]
  };
  var groupKeys = Object.keys(toolGroups);
  var level = (value) => value === "deny" ? 2 : value === "ask" ? 1 : 0;
  function stricter(a, b) {
    return level(a) > level(b) ? a : b;
  }
  function mergeAccess(parent = {}, local2 = {}) {
    const result = { ...parent };
    for (const [key, mode] of Object.entries(local2)) result[key] = stricter(result[key], mode);
    return result;
  }
  function importRestrictions(saved, parameters) {
    if (!saved?.draft || !saved.common || saved.failed || saved.stale?.length) throw Error("invalidDraft");
    const restrictions = {};
    const keep = (key, value) => {
      if (level(value)) restrictions[key] = value;
    };
    const file = resolve({ id: "workspace" }, saved.common, saved.draft);
    keep("fileList", file.list);
    keep("fileRead", file.read);
    keep("fileWrite", file.write);
    for (const id2 of parameters) keep(id2, resolve({ id: id2 }, saved.common, saved.draft).read);
    return restrictions;
  }
  function accessFor(exec, profile, reader2, parameters) {
    if (profile.blocked.includes(exec.name)) return { mode: "deny", keys: [] };
    if (!profile.access) return null;
    let keys2;
    if (exec.name === reader2) {
      const key = exec.arguments?.key;
      if (!parameters.includes(key)) return { mode: "deny", keys: [] };
      keys2 = [key];
    } else keys2 = groupKeys.filter((k) => toolGroups[k].includes(exec.name));
    const mode = keys2.reduce((v, k) => stricter(v, profile.access[k]), void 0);
    return mode ? { mode, keys: keys2.filter((k) => profile.access[k] === mode) } : null;
  }
  var blockedNames = (names) => [...new Set(names.split(/[,，\s]+/u).filter(Boolean))];
  function previewAccess(parent, row, reader2, parameters) {
    const blocked = [.../* @__PURE__ */ new Set([...parent?.blocked ?? [], ...blockedNames(row.names)])];
    const access = mergeAccess(parent?.access, row.access);
    const mode = (name, key) => accessFor({ name, arguments: { key } }, { access, blocked }, reader2, parameters)?.mode;
    const tools = [...new Set(Object.values(toolGroups).flat())].map((name) => ({ name, mode: mode(name) }));
    const params = Object.fromEntries(parameters.map((key) => [key, mode(reader2, key)]));
    return { blocked, access, tools, params };
  }
  function protectionChanges(base, blocked, mask) {
    const changes = [];
    for (const [field, before, after] of [["blocked", base.blocked, blocked], ["mask", base.mask ?? [], mask]]) {
      const prior = new Set(before), next = new Set(after);
      for (const [label, items, other] of [["removed", prior, next], ["added", next, prior]]) {
        const keys2 = [...items].filter((k) => !other.has(k));
        if (keys2.length) changes.push({ field, label, keys: keys2 });
      }
    }
    return changes;
  }

  // src/agent.js
  var reader = "privacy_guard_read";
  var identityKeys = ["computer", "user", "home"];
  var staticKeys = builtins.filter((x) => x.category !== "file" && x.category !== "out" && !noSendDemo(x.id) && !["clock", "timezone"].includes(x.id)).map((x) => x.id);
  var parameterKeys = [...staticKeys, "clock", "timezone"];
  var accessKeys = [...groupKeys, ...parameterKeys];
  var emptyProfile = (scope) => ({ scope, blocked: [], values: {}, clock: null });
  function check2(ok) {
    if (!ok) throw Error("invalidProfile");
  }
  var object = (x) => x && typeof x === "object" && !Array.isArray(x);
  var shape = (x, names) => object(x) && Object.keys(x).length === names.length && names.every((k) => Object.hasOwn(x, k));
  function zones() {
    return [.../* @__PURE__ */ new Set(["UTC", ...Intl.supportedValuesOf?.("timeZone") ?? ["Asia/Shanghai", "Asia/Tokyo", "Europe/London", "America/New_York"]])];
  }
  function formatter(zone) {
    check2(typeof zone === "string" && /^[A-Za-z][A-Za-z0-9_+./-]{0,79}$/.test(zone));
    return new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  }
  function local(fmt, instant) {
    const p = Object.fromEntries(fmt.formatToParts(instant).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
  }
  var wallTime = (instant, zone) => local(formatter(zone), instant);
  function startClock(input, zone, at = Date.now()) {
    const fmt = formatter(zone);
    const text = input.length === 16 ? input + ":00" : input;
    check2(/^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(text));
    const nominal = Date.parse(text + "Z");
    const possible = /* @__PURE__ */ new Set();
    for (const delta of [-864e5, 0, 864e5]) {
      const probe = nominal + delta;
      const candidate = nominal + probe - Date.parse(local(fmt, probe) + "Z");
      if (local(fmt, candidate) === text) possible.add(candidate);
    }
    check2(possible.size === 1);
    return { zone, start: [...possible][0], at };
  }
  function clockText(clock, now = Date.now()) {
    const time = clock.start + (now - clock.at);
    return wallTime(time, clock.zone).replace("T", " ") + " " + clock.zone;
  }
  function validBlockedNames(names) {
    return Array.isArray(names) && names.length <= 128 && names.every((k) => typeof k === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(k));
  }
  function readProfiles(raw) {
    check2(typeof raw === "string" && raw.length <= 65536);
    const rows = parseInput(raw);
    check2(Array.isArray(rows) && rows.length <= 128);
    const seen = /* @__PURE__ */ new Set();
    for (const row of rows) {
      const fields2 = ["scope", "values", "clock", "blocked"];
      check2(object(row));
      for (const optional of ["mask", "access"]) if (Object.hasOwn(row, optional)) fields2.push(optional);
      check2(shape(row, fields2));
      if (Object.hasOwn(row, "access")) {
        check2(object(row.access) && Object.entries(row.access).every(([key, mode]) => accessKeys.includes(key) && (mode === "ask" || mode === "deny")));
      }
      const { scope, blocked, values, clock } = row;
      check2(typeof scope === "string" && scope.length <= 256 && !/[\x00-\x1f]/.test(scope) && !seen.has(scope));
      seen.add(scope);
      check2(validBlockedNames(blocked));
      check2(object(values));
      if (Object.hasOwn(row, "mask")) {
        check2(Array.isArray(row.mask) && row.mask.length <= identityKeys.length);
        check2(new Set(row.mask).size === row.mask.length);
        check2(row.mask.every((k) => identityKeys.includes(k) && Object.hasOwn(values, k)));
      }
      for (const [k, v] of Object.entries(values)) {
        check2(staticKeys.includes(k) && typeof v === "string" && v.length <= 512 && /[^\s\p{C}\p{M}\u2800]/u.test(v) && !/[\p{Cc}\p{Cf}]/u.test(v));
      }
      if (clock !== null) {
        check2(shape(clock, ["zone", "start", "at"]) && Number.isSafeInteger(clock.at) && Number.isSafeInteger(clock.start));
        wallTime(clock.start, clock.zone);
        check2(clock.at >= 0 && clock.at < 2534023008e5 && Math.abs(clock.start) < 2534023008e5);
      }
    }
    return rows;
  }
  function validParameterValue(value) {
    return typeof value === "string" && value.length <= 512 && /[^\s\p{C}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u.test(value) && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value);
  }
  function saveProfile(rows, row) {
    check2(Object.values(row.values).every(validParameterValue));
    const next = rows.filter((x) => x.scope !== row.scope);
    if (row.blocked.length || Object.keys(row.values).length || row.clock || row.access && Object.keys(row.access).length) next.push(row);
    const raw = JSON.stringify(next);
    readProfiles(raw);
    return raw;
  }
  async function applyProfiles(form, raw, revision) {
    readProfiles(raw);
    const current = form.getSnapshot();
    if (!Number.isSafeInteger(revision) || current.revision !== revision || !current.writable || current.status !== "ready") return false;
    const ok = await form.mutate([{ op: "set", path: ["profiles"], value: raw }], revision);
    const accepted = form.getSnapshot();
    return ok && accepted.status === "ready" && accepted.value?.profiles === raw;
  }
  function sameProfile(before, current) {
    return before.scope === current.scope && JSON.stringify(before) === JSON.stringify(current);
  }

  // src/identity.js
  var coveredTools = ["bash", "read", "run_code", "ops_bash", "ops_inspect_local_file", "ops_read_files", "ops_glob", "ops_grep"];

  // src/work.jsx
  function workComponents(React, Button) {
    const { useState, useEffect, useMemo, useSyncExternalStore } = React;
    function useClock(clock) {
      const [, tick] = useState(0);
      useEffect(() => {
        if (!clock) return;
        const timer = setInterval(() => tick((x) => x + 1), 1e3);
        return () => clearInterval(timer);
      }, [clock]);
      return clock ? clockText(clock) : "";
    }
    function ClockFields({ t, data, change: change2 }) {
      const list = useMemo(zones, []);
      const zone = data?.zone || "UTC";
      const current = useClock(data?.clock);
      function edit(input, zone2) {
        let clock = null;
        try {
          clock = startClock(input, zone2);
        } catch {
        }
        change2({ input, zone: zone2, clock });
      }
      return /* @__PURE__ */ React.createElement("div", { className: "pg-clock" }, /* @__PURE__ */ React.createElement("label", null, t("timezone"), /* @__PURE__ */ React.createElement("select", { value: zone, onChange: (e) => edit(data?.input || "", e.target.value) }, !list.includes(zone) && /* @__PURE__ */ React.createElement("option", { value: zone }, zone), list.map((z) => /* @__PURE__ */ React.createElement("option", { key: z }, z)))), /* @__PURE__ */ React.createElement("label", null, t("startTime"), /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "datetime-local",
          step: "1",
          value: data?.input ?? "",
          onChange: (e) => edit(e.target.value, zone)
        }
      )), current ? /* @__PURE__ */ React.createElement("span", { className: "pg-time" }, current) : /* @__PURE__ */ React.createElement("span", { role: "status" }, t(data?.input ? "invalidClock" : "clockRequired")));
    }
    function Instructions({ t }) {
      return /* @__PURE__ */ React.createElement("details", { className: "pg-instructions" }, /* @__PURE__ */ React.createElement("summary", null, t("guideTitle")), /* @__PURE__ */ React.createElement("ol", null, ["guideScope", "guideValues", "guideTest", "guideClock", "accessGuide", "accessCheck", "guideDisable"].map((key) => /* @__PURE__ */ React.createElement("li", { key }, t(key)))), /* @__PURE__ */ React.createElement("div", null, t("guideLimits")), /* @__PURE__ */ React.createElement("div", null, t("maskTools"), " · ", /* @__PURE__ */ React.createElement("code", null, coveredTools.join(", "))));
    }
    function Inherited({ t, common, row }) {
      const clock = useClock(!row.time && common.clock);
      const values = Object.entries(common.values).filter(([key]) => !Object.hasOwn(row.values, key));
      if (!values.length && !common.blocked.length && !clock) return null;
      return /* @__PURE__ */ React.createElement("details", { className: "pg-inherited" }, /* @__PURE__ */ React.createElement("summary", null, t("inherited"), common.blocked.length ? ` · ${t("blockedTools")} (${common.blocked.length})` : ""), /* @__PURE__ */ React.createElement("dl", null, values.map(([key, value]) => /* @__PURE__ */ React.createElement("div", { key }, /* @__PURE__ */ React.createElement("dt", null, t(key)), /* @__PURE__ */ React.createElement("dd", null, validParameterValue(value) ? value : t("invalidInherited")))), clock && /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("dt", null, t("clock")), /* @__PURE__ */ React.createElement("dd", null, clock)), !!common.blocked.length && /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("dt", null, t("blockedTools")), /* @__PURE__ */ React.createElement("dd", null, common.blocked.join(", ")))));
    }
    function Permissions({ t, row, parent, local: local2, patch, copy }) {
      const inherited = local2 ? parent?.access : void 0;
      const { access, blocked, tools, params } = previewAccess(local2 ? parent : null, row, reader, parameterKeys);
      const effective = { ...access, ...params };
      const count = (keys2) => keys2.filter((k) => effective[k]).length;
      function choose(key, mode) {
        const access2 = { ...row.access };
        if (mode) access2[key] = mode;
        else delete access2[key];
        patch({ access: access2 });
      }
      function matrix(keys2) {
        return /* @__PURE__ */ React.createElement("div", { className: "pg-matrix" }, /* @__PURE__ */ React.createElement("div", { className: "pg-permission pg-columns", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("span", null, t("accessItem")), /* @__PURE__ */ React.createElement("span", null, t("accessChosen")), /* @__PURE__ */ React.createElement("span", null, t("accessAfter"))), keys2.map((key) => /* @__PURE__ */ React.createElement("label", { key, className: "pg-permission" }, /* @__PURE__ */ React.createElement("span", null, t(key)), /* @__PURE__ */ React.createElement("select", { value: row.access[key] ?? "", onChange: (e) => choose(key, e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: "" }, t(local2 ? "inherit" : "accessHost")), /* @__PURE__ */ React.createElement("option", { value: "ask" }, t("ask")), /* @__PURE__ */ React.createElement("option", { value: "deny" }, t("deny"))), /* @__PURE__ */ React.createElement("span", { className: "pg-after" }, t(effective[key] || "accessHost"), inherited?.[key] && inherited[key] === effective[key] ? ` · ${t("agentGlobal")}` : ""))));
      }
      return /* @__PURE__ */ React.createElement("div", { className: "pg-access" }, /* @__PURE__ */ React.createElement("strong", null, t("liveHeading")), /* @__PURE__ */ React.createElement("div", null, t("accessHint")), matrix(groupKeys), !!blocked.length && /* @__PURE__ */ React.createElement("div", null, t("accessBlockInfo"), " · ", /* @__PURE__ */ React.createElement("code", null, blocked.join(", "))), /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, t("accessNames")), groupKeys.map((k) => /* @__PURE__ */ React.createElement("div", { key: k }, t(k), " · ", /* @__PURE__ */ React.createElement("code", null, toolGroups[k].join(", ")))), /* @__PURE__ */ React.createElement("div", { className: "pg-by-tool" }, /* @__PURE__ */ React.createElement("b", null, t("accessPreview")), tools.map(({ name, mode }) => /* @__PURE__ */ React.createElement("div", { key: name }, /* @__PURE__ */ React.createElement("code", null, name), /* @__PURE__ */ React.createElement("span", null, t(mode || "accessHost")))))), /* @__PURE__ */ React.createElement("div", null, t("accessScope")), /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, t("accessParams"), " (", count(parameterKeys), "/", parameterKeys.length, ")"), /* @__PURE__ */ React.createElement("div", null, t("accessParamHint")), matrix(parameterKeys)), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement(Button, { onClick: copy }, t("accessCopy"))), /* @__PURE__ */ React.createElement("div", null, t("accessSource")));
    }
    function WorkPanel({ t, form, space, loadSaved: loadSaved2 }) {
      const watch = useMemo(() => [(fn) => form.subscribe(fn), () => form.getSnapshot()], [form]);
      const state = useSyncExternalStore(...watch);
      const [local2, choose] = useState(false);
      const scope = local2 ? space?.workspaceId : "";
      const [edits, update] = useState(() => /* @__PURE__ */ new Map());
      const { draft, notice } = edits.get(scope) ?? {};
      function record2(draft2, notice2 = "") {
        update((before) => {
          const next = new Map(before);
          if (draft2 || notice2) next.set(scope, { draft: draft2, notice: notice2 });
          else next.delete(scope);
          return next;
        });
      }
      const [busy, wait] = useState(false);
      const rows = useMemo(() => {
        try {
          return readProfiles(state.value?.profiles);
        } catch {
          return null;
        }
      }, [state.value]);
      if (state.status === "ready" && !rows) return /* @__PURE__ */ React.createElement("p", { role: "alert" }, t("workInvalid"));
      if (state.status !== "ready" || !Number.isSafeInteger(state.revision) || typeof form.mutate !== "function") {
        return /* @__PURE__ */ React.createElement("p", { role: "status" }, t(state.status === "loading" ? "workLoading" : "workMissing"));
      }
      const base = rows.find((x) => x.scope === scope) ?? emptyProfile(scope);
      const row = draft ?? {
        scope,
        base,
        access: base.access ?? {},
        values: base.values,
        mask: base.mask ?? [],
        names: base.blocked.join(", "),
        time: base.clock && { zone: base.clock.zone, input: wallTime(base.clock.start, base.clock.zone), clock: base.clock }
      };
      const stale = row.scope !== scope || !sameProfile(row.base, base);
      const patch = (fields2) => record2({ ...row, ...fields2 });
      const blocked = blockedNames(row.names);
      const badNames = !validBlockedNames(blocked);
      const invalid = Object.keys(row.values).filter((key) => !validParameterValue(row.values[key]));
      const invalidTime = !!row.time && !row.time.clock;
      const canApply = scope !== void 0 && !busy && draft && !stale && state.writable && !invalid.length && !badNames && !invalidTime;
      const common = rows.find((x) => x.scope === "");
      const label = local2 ? `${t("local")} · ${workspaceTitle(space) || scope || t("noWorkspace")}` : t("agentGlobal");
      function changes(before, after) {
        const missing = local2 ? "inherit" : "accessHost";
        return accessKeys.filter((k) => before[k] !== after[k]).map((k) => `${t(k)} · ${t(before[k] || missing)} → ${t(after[k] || missing)}`);
      }
      function copy() {
        if (scope === void 0 || busy || stale || !state.writable) return;
        try {
          const imported = importRestrictions(loadSaved2(scope), parameterKeys);
          const access = mergeAccess(row.access, imported);
          const lines = changes(row.access, access);
          if (!lines.length) {
            record2(draft, "accessEmpty");
            return;
          }
          if (window.confirm([label, t("accessCopyNote"), ...lines].join("\n"))) patch({ access });
        } catch {
          record2(draft, "accessFailed");
        }
      }
      async function apply() {
        if (!canApply) return;
        let raw;
        try {
          raw = saveProfile(rows, {
            scope,
            blocked,
            values: row.values,
            clock: row.time?.clock ?? null,
            ...row.mask.length ? { mask: row.mask } : {},
            ...Object.keys(row.access).length ? { access: row.access } : {}
          });
        } catch {
          record2(row, "invalidProfile");
          return;
        }
        const warning = row.mask.length || local2 && common?.mask?.length ? "\n" + t("maskConfirm") : "";
        const lines = changes(base.access ?? {}, row.access);
        for (const { field, label: label2, keys: keys2 } of protectionChanges(base, blocked, row.mask)) {
          const names = field === "mask" ? keys2.map((k) => t(k)) : keys2;
          lines.push(`${t(label2 === "added" ? "protectionAdded" : "protectionRemoved")} · ${t(field === "mask" ? "maskHeading" : "blockedTools")} · ${names.join(", ")}`);
        }
        const summary = lines.length ? [t("accessDiff"), ...lines] : [];
        if (!window.confirm([label, t("workConfirm") + warning, ...summary].join("\n"))) return;
        wait(true);
        try {
          const ok = await applyProfiles(form, raw, state.revision);
          record2(ok ? null : row, ok ? "workSaved" : "workFailed");
        } catch {
          record2(row, "workFailed");
        } finally {
          wait(false);
        }
      }
      const available = staticKeys.filter((key) => !Object.hasOwn(row.values, key));
      return /* @__PURE__ */ React.createElement("section", { className: "pg-work" }, /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement("strong", null, t("workSettings")), /* @__PURE__ */ React.createElement("span", { className: "pg-grow" }), /* @__PURE__ */ React.createElement(Button, { active: !local2, disabled: busy, "aria-pressed": !local2, onClick: () => choose(false) }, t("agentGlobal")), /* @__PURE__ */ React.createElement(Button, { active: local2, disabled: !space || busy, "aria-pressed": local2, onClick: () => choose(true) }, t("local"))), /* @__PURE__ */ React.createElement("p", null, t("boundary")), local2 && scope && /* @__PURE__ */ React.createElement("strong", null, workspaceTitle(space) || scope), local2 && scope && common && Object.entries(common.values).some(([k, v]) => !Object.hasOwn(row.values, k) && !validParameterValue(v)) && /* @__PURE__ */ React.createElement("p", { role: "alert" }, t("invalidInherited")), local2 && scope && common && /* @__PURE__ */ React.createElement(Inherited, { key: scope, t, common, row }), /* @__PURE__ */ React.createElement("fieldset", { key: scope, disabled: !state.writable || busy || stale || scope === void 0 }, /* @__PURE__ */ React.createElement("legend", null, t("agentParams")), Object.entries(row.values).map(([key, value]) => /* @__PURE__ */ React.createElement("div", { key, className: "pg-value" }, /* @__PURE__ */ React.createElement("label", null, t(key), /* @__PURE__ */ React.createElement(
        "input",
        {
          value,
          "aria-invalid": invalid.includes(key),
          maxLength: 512,
          autoComplete: "off",
          spellCheck: false,
          onChange: (e) => patch({ values: { ...row.values, [key]: e.target.value } })
        }
      )), /* @__PURE__ */ React.createElement(Button, { "aria-label": t("remove") + " " + t(key), onClick: () => {
        const values = { ...row.values };
        delete values[key];
        patch({ values, mask: row.mask.filter((k) => k !== key) });
      } }, t("remove")))), !!invalid.length && /* @__PURE__ */ React.createElement("span", { role: "status" }, t("parameterHint"), " · ", invalid.map((tKey) => t(tKey)).join(", ")), !!available.length && /* @__PURE__ */ React.createElement("select", { "aria-label": t("addParam"), value: "", onChange: (e) => patch({ values: { ...row.values, [e.target.value]: "" } }) }, /* @__PURE__ */ React.createElement("option", { disabled: true, value: "" }, t("addParam")), available.map((k) => /* @__PURE__ */ React.createElement("option", { key: k, value: k }, t(k)))), /* @__PURE__ */ React.createElement("div", { className: "pg-masking", role: "group", "aria-label": t("maskHeading") }, /* @__PURE__ */ React.createElement("strong", null, t("maskHeading")), /* @__PURE__ */ React.createElement("div", null, t("maskHint")), identityKeys.map((key) => {
        const inherited = local2 && common?.mask?.includes(key);
        const enabled = row.mask.includes(key);
        if (!inherited && !Object.hasOwn(row.values, key)) return null;
        return /* @__PURE__ */ React.createElement("div", { key, className: "pg-line" }, inherited && /* @__PURE__ */ React.createElement("span", null, t(key), " · ", t("maskGlobal")), Object.hasOwn(row.values, key) && /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement(
          "input",
          {
            type: "checkbox",
            checked: enabled,
            onChange: (e) => patch({ mask: e.target.checked ? [...row.mask, key] : row.mask.filter((k) => k !== key) })
          }
        ), t(inherited ? "maskKeepLocal" : "maskOpt"), " · ", t(key)));
      }), !!(row.mask.length || local2 && common?.mask?.length) && /* @__PURE__ */ React.createElement("div", null, t("maskConflictHelp"))), /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: !!row.time, onChange: (e) => patch({ time: e.target.checked ? { zone: "UTC", input: "", clock: null } : null }) }), t("autoClock")), local2 && common?.clock && !row.time && /* @__PURE__ */ React.createElement("span", null, t("inheritsClock")), row.time && /* @__PURE__ */ React.createElement(ClockFields, { t, data: row.time, change: (time) => patch({ time }) })), /* @__PURE__ */ React.createElement("fieldset", { disabled: !state.writable || busy || stale || scope === void 0 }, /* @__PURE__ */ React.createElement("legend", null, t("accessTools")), /* @__PURE__ */ React.createElement(Permissions, { key: scope, ...{ t, row, local: local2, patch, copy }, parent: common }), /* @__PURE__ */ React.createElement("label", null, t("blockedTools"), /* @__PURE__ */ React.createElement("input", { value: row.names, "aria-invalid": badNames, autoComplete: "off", placeholder: t("blockedHint"), onChange: (e) => patch({ names: e.target.value }) })), badNames && /* @__PURE__ */ React.createElement("span", { role: "status" }, t("toolNameHint"))), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement("b", null, label), /* @__PURE__ */ React.createElement(Button, { active: true, disabled: !canApply, onClick: apply }, t("workApply")), draft && /* @__PURE__ */ React.createElement(Button, { disabled: busy, onClick: () => record2(null) }, t("cancel")), /* @__PURE__ */ React.createElement("span", { role: "status" }, t(scope === void 0 ? "noWorkspace" : stale ? "workConflict" : !state.writable ? "readOnly" : notice || (draft ? "dirty" : "workReady")))));
    }
    return { Instructions, WorkPanel, ClockFields, useClock };
  }

  // src/simulate.js
  var breaks = /\r\n|[\r\n\v\f\u0085\u2028\u2029]/;
  var visible = (text) => typeof text === "string" && /[^\u2800\p{M}\p{White_Space}\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(text);
  var unsafeControls = /[\u0000-\u0008\u000e-\u001f\u007f-\u0084\u0086-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
  var comparable = (text) => text.replace(/[\u2800\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "").normalize("NFKC");
  function maskText(input, target, alias) {
    if (![input, target, alias].every(visible)) return { status: "maskMissing" };
    if (input.length > 16384 || target.length > 256 || alias.length > 256 || [target, alias].some((s) => breaks.test(s) || s !== s.trim()) || [input, target, alias].some((s) => unsafeControls.test(s))) return { status: "maskInvalid" };
    const parts = input.split(target);
    const count = parts.length - 1;
    if (!count) return { status: "maskNoMatch" };
    if (alias.includes(target)) return { status: "maskConflict" };
    if (input.length + count * (alias.length - target.length) > 65536) return { status: "maskLimit" };
    const output = parts.join(alias);
    if (output.includes(target)) return { status: "maskConflict" };
    if (comparable(output).includes(comparable(target))) return { status: "maskVariant" };
    return { status: "maskDone", count, output };
  }
  function assert(ok) {
    if (!ok) throw new Error("invalidSample");
  }
  function tableSample(text, outbound) {
    assert(typeof text === "string" && text.length <= 32768);
    const rows = parseInput(text);
    assert(Array.isArray(rows) && rows.length && rows.length <= 32);
    const out = /* @__PURE__ */ Object.create(null), names = /* @__PURE__ */ new Set();
    for (const row of rows) {
      assert(row && typeof row.name === "string" && /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(row.name) && !names.has(row.name));
      names.add(row.name);
      assert(["MOCK", "EMPTY", "HIDDEN"].includes(row.view));
      if (row.view === "HIDDEN") continue;
      assert(row.share === void 0 || typeof row.share === "boolean");
      assert(["number", "boolean", "date", "enum", "text", "list"].includes(row.type));
      let value = row.value;
      if (row.view === "EMPTY") value = row.type === "text" ? "" : row.type === "list" ? [] : null;
      else {
        switch (row.type) {
          case "number":
            assert(Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value)));
            break;
          case "boolean":
            assert(typeof value === "boolean");
            break;
          case "date":
            assert(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toISOString().slice(0, 10) === value);
            break;
          case "enum":
            assert(Array.isArray(row.options) && row.options.every((x) => typeof x === "string") && typeof value === "string" && row.options.includes(value));
            break;
          case "text":
            assert(typeof value === "string");
            break;
          case "list":
            assert(Array.isArray(value) && value.every((x) => typeof x === "string"));
            break;
          default:
            assert(false);
        }
      }
      if (!outbound || row.share === true) {
        const values = Array.isArray(value) ? value : [value];
        for (const v of values) if (typeof v === "string" && v !== "") assert(visible(v) && !unsafeControls.test(v));
        out[row.name] = value;
      }
    }
    assert(Object.keys(out).length > 0);
    return JSON.stringify(out);
  }
  function sampleOf(item, rule, mock, outbound = false) {
    if (rule.view === "HIDDEN") return null;
    if (rule.view === "EMPTY") {
      if (item.kind === "table") return "{}";
      return ["browser", "folder"].includes(item.kind || item.id) ? "[]" : '""';
    }
    if (rule.view === "MOCK") {
      try {
        if (!visible(mock) || unsafeControls.test(mock)) return null;
        return item.kind === "table" ? tableSample(mock, outbound) : mock;
      } catch {
        return null;
      }
    }
    return { REAL: "[example]", LOCKED: "[example]", MINIMAL: "[summary]", ISOLATED: "[sandbox]" }[rule.view] ?? null;
  }
  function numericText(value) {
    return typeof value === "number" || typeof value === "string" ? String(value) : "";
  }
  function sampleType(row, kind) {
    const type = kind === "array" ? "list" : kind;
    let value = type === "boolean" ? false : type === "list" ? [] : "";
    if (row.view === "MOCK" && row.type === "number" && type === "text") value = numericText(row.value);
    return { type, value, share: false };
  }
  function sampleView(row, view) {
    return { view, share: false, value: view === "MOCK" && row.type === "boolean" ? false : void 0 };
  }
  function lineSelection(text, lines) {
    if (!text.trim()) return [];
    if (text.length > 32768 || breaks.test(text)) return null;
    const valid = new Set(lines.map((row) => row.line)), selected = /* @__PURE__ */ new Set();
    for (const token of text.split(/[,，]/)) {
      const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(token.trim());
      if (!match) return null;
      const start = Number(match[1]), end = Number(match[2] ?? match[1]);
      if (!valid.has(start) || !valid.has(end) || start > end) return null;
      if (start === end) selected.add(start);
      else for (const line of valid) if (line >= start && line <= end) selected.add(line);
    }
    return [...selected].sort((a, b) => a - b);
  }
  function excerpts(item, rule, mock) {
    if (rule.view !== "MOCK" || item.kind === "table" || typeof mock !== "string") return [];
    const lines = mock.split(breaks);
    if (lines.length < 2) return [];
    return lines.flatMap((text, i) => visible(text) ? [{ line: i + 1, text }] : []);
  }
  function outboundSample(item, rule, mock, selected = []) {
    const lines = excerpts(item, rule, mock);
    if (!lines.length) return { part: null, sample: sampleOf(item, rule, mock, true) };
    const included = new Set(selected);
    const chosen = lines.filter((row) => included.has(row.line));
    return {
      part: chosen.map((row) => row.line).join(", "),
      sample: chosen.length && !chosen.some((row) => unsafeControls.test(row.text)) ? chosen.map((row) => row.text).join("\n") : null
    };
  }
  function snapshot(rule, sample) {
    return JSON.stringify([rule.view, rule.list, rule.read, rule.write, rule.send, rule.hard, rule.purposes, sample]);
  }
  var grantKey = (q) => JSON.stringify([q.workspace, q.task, q.tool, q.id, q.action, q.target, q.purpose, q.part]);
  function decide(rule, q, sample, grants = [], now = Date.now()) {
    if (!actions.includes(q.action) || rule.view === "HIDDEN") return "unavailable";
    if (q.action === "write" && ["EMPTY", "MINIMAL", "MOCK"].includes(rule.view)) return "readonly";
    if (q.action === "send") {
      if (rule.hard) return "hard";
      if (noSendDemo(q.id) && rule.send !== void 0) return "noSendDemo";
    }
    if (rule[q.action] === void 0) return "unset";
    if (q.action === "send") {
      if (!uses.includes(q.purpose) || !rule.purposes?.includes(q.purpose)) return "noPurpose";
      if (!["demoA", "demoB"].includes(q.target)) return "unknownTarget";
    }
    if (["read", "send"].includes(q.action) && !rule.view) return "needView";
    if (q.action === "send" && q.part === "") return "needLines";
    if (["read", "send"].includes(q.action) && (!visible(sample) || unsafeControls.test(sample))) return "noSample";
    const key = grantKey(q);
    if (grants.some((g) => g.key === key && g.until > now && g.snapshot === snapshot(rule, sample))) return "granted";
    if (rule.view === "LOCKED" && ["read", "send"].includes(q.action) && rule[q.action] === "allow") return "ask";
    return rule[q.action];
  }
  var durations = { once: 0, task: 0, session: 0, minutes: 15 };
  function issue(rule, q, sample, duration, now = Date.now()) {
    if (!Object.hasOwn(durations, duration) || !["ask", "deny"].includes(decide(rule, q, sample))) return null;
    const clock = q.id === "clock" && rule.view === "MOCK" && ["read", "send"].includes(q.action);
    return {
      key: grantKey(q),
      q: { ...q },
      snapshot: snapshot(rule, sample),
      duration,
      ...clock ? { clockSample: sample } : {},
      until: duration === "minutes" ? now + durations.minutes * 6e4 : Infinity
    };
  }
  function approvedClock(rule, query, live, grants, now = Date.now()) {
    if (query.id !== "clock" || rule.view !== "MOCK" || !live) return live;
    const key = grantKey(query);
    const grant = grants.find((g) => g.key === key && g.until > now && g.clockSample !== void 0);
    return grant && decide(rule, query, grant.clockSample, [grant], now) === "granted" ? grant.clockSample : live;
  }
  function expire(grants, event, now = Date.now()) {
    return grants.filter((g) => g.until > now && g.key !== event && event !== "session" && !(event === "task" && g.duration !== "session"));
  }
  function remainingTime(until, now = Date.now()) {
    if (!Number.isFinite(until)) return null;
    const seconds = Math.max(0, Math.ceil((until - now) / 1e3));
    return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
  }
  function execute(rule, query, sample, grants, now = Date.now()) {
    const live = expire(grants, null, now);
    const result = decide(rule, query, sample, live, now);
    if (result !== "granted") return { result, grants: live, consumed: false };
    const key = grantKey(query);
    const remaining = live.filter((g) => g.key !== key || g.duration !== "once");
    return { result, grants: remaining, consumed: remaining.length < live.length };
  }

  // src/review.js
  function widerView(from, to) {
    if (from === to || to === "HIDDEN") return false;
    return !(from === "REAL" && ["LOCKED", "EMPTY", "MINIMAL", "MOCK"].includes(to));
  }
  function expansions(parent, saved, draft, nextParent = parent) {
    const changes = [];
    const removed = saved.custom.filter((old) => !draft.custom.some((item) => item.id === old.id));
    for (const item of removed) changes.push({ item, field: "remove" });
    for (const item of resources(nextParent, draft)) {
      const before = resolve(item, parent, saved);
      const after = resolve(item, nextParent, draft);
      const add = (field) => changes.push({ item, field, from: before[field], to: after[field] });
      if (widerView(before.view, after.view)) add("view");
      for (const field of actions) {
        const from = before[field], to = after[field];
        if (from === to || to === "deny") continue;
        if (to === void 0 || choices.indexOf(to) > choices.indexOf(from)) add(field);
      }
      if (before.hard && !after.hard || saved.rules[item.id]?.hard && !draft.rules[item.id]?.hard) add("hard");
      if (after.purposes?.some((p) => !before.purposes?.includes(p)) || before.purposes && !after.purposes) add("purposes");
    }
    return changes;
  }
  function decision(allow, reject) {
    let pending = true;
    const settle = (callback) => async () => {
      if (!pending) return;
      pending = false;
      callback();
    };
    return {
      canAnswer: () => pending,
      onAllow: settle(allow),
      onReject: settle(reject),
      cancel: () => {
        pending = false;
      }
    };
  }
  function workspaceSnapshot(storage, globalKey2) {
    const prefix = globalKey2 + ":";
    const rows = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(prefix)) rows.push([key.slice(prefix.length), storage.getItem(key)]);
    }
    return rows.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  }
  function workspaceRisks(rows, before, after) {
    const risks = [];
    const oldResources = new Map(before.custom.map((item) => [item.id, item]));
    for (const [encoded, text] of rows) {
      let workspaceId = encoded;
      try {
        workspaceId = decodeURIComponent(encoded);
        const layer = parseInput(text);
        const { draft: oldLocal, stale: oldStale } = loadWorkspace(layer, before);
        const { draft: newLocal, stale: newStale } = loadWorkspace(layer, after);
        const alreadyStale = new Set(oldStale);
        for (const id2 of newStale) {
          if (alreadyStale.has(id2)) continue;
          risks.push({ workspaceId, item: oldResources.get(id2), field: "overrideLost" });
        }
        for (const change2 of expansions(before, oldLocal, newLocal, after)) {
          risks.push({ ...change2, workspaceId });
        }
      } catch {
        risks.push({ workspaceId, field: "unreadable" });
      }
    }
    return risks;
  }
  function rememberEditor(editors, scope, { tab, saved, history, active, mocks, text }) {
    const dirty = !equal(saved.draft, history.draft);
    if (saved.failed || !dirty && !Object.keys(mocks).length && !text) {
      editors.delete(scope);
      return;
    }
    editors.set(scope, { tab: tab === "grants" ? "local" : tab, saved, history, active, mocks, text, dirty });
  }
  function resumeEditor(editors, scope, loadTab) {
    const prior = editors.get(scope);
    const tab = prior?.tab ?? "global";
    const current = loadTab(tab);
    if (!prior) return { tab, saved: current };
    const changed = current.failed || prior.saved.raw !== current.raw || prior.saved.text !== current.text;
    if (!prior.dirty) return { ...prior, saved: current, history: void 0 };
    return { ...prior, conflict: Boolean(changed) };
  }
  function saveDraft(storage, globalKey2, key, saved, draft, snapshot2) {
    if (snapshot2 && !equal(snapshot2, workspaceSnapshot(storage, globalKey2))) return null;
    if (storage.getItem(globalKey2) !== saved.raw || storage.getItem(key) !== saved.text) return null;
    const local2 = key !== globalKey2;
    const text = JSON.stringify(validate(draft, local2 ? saved.common : blank()));
    storage.setItem(key, text);
    return { raw: local2 ? saved.raw : text, common: local2 ? saved.common : draft, text, draft, stale: [] };
  }

  // src/strings.js
  var strings = {
    "zh": {
      "all": "全部分类",
      "sys": "系统环境",
      "device": "设备信息",
      "file": "文件资源",
      "net": "网络资源",
      "app": "应用数据",
      "custom": "自定义资源",
      "out": "数据外发",
      "REAL": "真实",
      "LOCKED": "锁定",
      "MOCK": "模拟",
      "HIDDEN": "隐藏",
      "EMPTY": "留空",
      "MINIMAL": "最小化",
      "ISOLATED": "隔离",
      "view": "可见内容",
      "list": "枚举",
      "read": "读取",
      "write": "写入",
      "send": "外发",
      "allow": "允许",
      "ask": "询问",
      "deny": "拒绝",
      "inherit": "继承",
      "hard": "禁止外发例外",
      "purposes": "外发用途",
      "infer": "当前推理",
      "index": "云端索引",
      "sync": "同步",
      "diagnose": "诊断",
      "improve": "产品改进",
      "train": "模型训练",
      "workspace": "当前工作区普通文件",
      "docs": "用户文档",
      "history": "Git 历史",
      "others": "其他项目",
      "config": "环境配置副本",
      "secrets": "密钥、令牌和证书",
      "computer": "计算机名",
      "user": "用户名",
      "home": "用户目录",
      "lang": "界面语言",
      "region": "地区",
      "timezone": "时区",
      "clock": "系统时间与日期格式",
      "os": "平台与架构",
      "env": "环境变量白名单",
      "product": "Windows 产品 ID",
      "guid": "MachineGuid",
      "serial": "BIOS、主板和磁盘序列号",
      "capacity": "CPU、GPU、内存与显示器",
      "network": "MAC、内网 IP、网卡和 Wi-Fi",
      "endpoint": "模型与代理地址",
      "browser": "浏览器资料",
      "clipboard": "剪贴板",
      "registry": "注册表、进程和软件",
      "context": "会话、工具结果与附件",
      "diagnostics": "诊断与反馈",
      "title": "dsh-security-guard信息安全中心",
      "launch": "打开信息安全中心",
      "notice": "权限演练",
      "boundary": "此效果仅在Agent全局或工作区中生效，不改变真实的环境。",
      "global": "通用设置",
      "local": "当前工作区设置",
      "grants": "临时授权",
      "noWorkspace": "未选择工作区",
      "save": "保存草稿",
      "saved": "演练草稿已保存",
      "dirty": "未保存",
      "error": "草稿无效或浏览器存储不可用，已停止保存。",
      "conflict": "已保存的草稿有变化，已停止保存。请先记下未保存的修改，再重新载入。",
      "reload": "重新载入",
      "discard": "放弃当前未保存的修改？",
      "diff": "预览差异",
      "riskHeading": "需复核的权限变化",
      "riskPrompt": "允许将以上变更保存到演练草稿？",
      "riskDetail": "含权限放宽、无法直接比较的变更或删除资源。拒绝会保留编辑内容。",
      "riskAllow": "确认变更并保存草稿",
      "riskReject": "拒绝保存",
      "riskDenied": "未保存。修改仍留在编辑区。",
      "riskFallback": "当前无法使用会话审批卡，请在此复核草稿。",
      "riskRemoval": "删除后将失去这条资源规则",
      "riskGlobal": "请核对通用设置和本浏览器中受影响的工作区草稿。",
      "riskLocal": "仅修改当前工作区的演练草稿。",
      "riskHard": "禁止外发例外 → 解除本层限制",
      "riskBefore": "保存前 → 保存后",
      "none": "暂无差异",
      "reset": "清空通用规则",
      "defaults": "未设置",
      "source": "规则来源",
      "status": "执行状态",
      "off": "未接入",
      "resource": "资源",
      "search": "搜索资源",
      "empty": "没有匹配的资源",
      "new": "添加资源",
      "batch": "批量设置",
      "apply": "修改所选",
      "restore": "恢复继承",
      "revert": "恢复未设置",
      "selected": "已选",
      "document": "文件",
      "folder": "目录",
      "table": "结构化数据",
      "kind": "资源类型",
      "name": "名称",
      "path": "相对路径，用 / 分隔",
      "localOnly": "名称和相对路径保存在浏览器中，请勿填入敏感信息。",
      "remove": "移除",
      "invalid": "输入不合法、与禁令冲突或超过限制，请检查后重试。",
      "transfer": "脱敏模板",
      "transferHelp": "只导出本层对内置资源的明确设置。切换页签会保留输入。导入时，模板中的同名字段会覆盖当前设置，未包含的字段保持原样。已有外发禁令不能通过模板解除。请在保存前核对差异。",
      "export": "生成模板",
      "import": "导入草稿",
      "review": "仅用虚构数据演练。未核实上游时不授予外发权限。",
      "test": "前往授权演练",
      "effective": "最终规则",
      "example": "示例预览",
      "mock": "模拟值，仅本次打开有效",
      "noSample": "模拟值缺失、含异常控制字符、类型错误或没有可分享字段。请检查内容或选行。",
      "noPurpose": "请在设置中选中本次外发用途并保存。",
      "unknownTarget": "首跳为本地代理，上游未核实",
      "unavailable": "隐藏项不可访问",
      "readonly": "此视图只读",
      "granted": "已模拟批准",
      "demoA": "模拟服务 A",
      "demoB": "模拟服务 B",
      "proxy": "本地代理 · 上游未核实",
      "tool": "模拟工具",
      "reader": "本地检索",
      "editor": "本地编辑",
      "action": "动作",
      "target": "接收方",
      "purpose": "用途",
      "duration": "有效期",
      "once": "仅一次",
      "task": "本次模拟任务",
      "session": "本次模拟会话",
      "minutes": "15 分钟",
      "approve": "模拟批准",
      "execute": "模拟执行",
      "result": "模拟判定",
      "revoke": "撤销授权",
      "endTask": "结束任务",
      "endSession": "结束会话",
      "grantsHelp": "使用工作区已保存的规则。切换到设置页会清除临时授权。外发多行模拟文本时，先选接收方和用途，再勾选行。",
      "noGrants": "暂无临时授权",
      "previewHint": "读取预览",
      "close": "关闭",
      "exitHint": "按 Esc 退出",
      "generalHint": "各工作区共用这里的设置。点资源名称编辑，勾选框用于批量修改。未设置的项目保持 dsh 原状，插件不推断权限。",
      "tableHelp": "测试字段数组。share 为 true 的字段才可用于外发预览。",
      "copy": "请复制或粘贴 JSON",
      "confirmation": "请核对变更，放宽权限也仅用于演练。",
      "clear": "清除损坏的本层草稿",
      "checkClear": "确认清除此层的本地草稿？",
      "denyHelp": "通常不通过，可单独模拟例外。隐藏、只读和禁止外发例外等限制仍然有效。",
      "cancel": "取消",
      "completed": "上次模拟执行成功，未操作真实资源。",
      "stale": "已忽略删除资源的旧规则，保存时将清理以下记录",
      "saveReview": "确认保存草稿",
      "unsavedGrant": "先保存修改，再进入演练。",
      "check": "全部来源",
      "elapsed": "有临时授权已到期并移除。",
      "blocked": "上级已禁止外发例外",
      "field": "字段名",
      "addField": "添加字段",
      "share": "可进入外发预览",
      "boolean": "布尔",
      "number": "数字",
      "text": "文本",
      "date": "日期",
      "enum": "枚举",
      "options": "选项，以英文逗号分隔",
      "yes": "是",
      "no": "否",
      "raw": "高级 JSON 编辑",
      "mockError": "请检查字段名、类型和示例值。至少需要一个可见字段。",
      "previewSize": "字节",
      "sampleKind": "测试字段类型",
      "array": "字符串列表",
      "listValue": "使用 JSON 字符串数组",
      "sampleValue": "测试值",
      "unset": "未设置",
      "localHint": "这里只修改当前工作区。选「继承」沿用通用设置，两处都没设置时保持 dsh 原状。",
      "resetLocal": "全部恢复继承",
      "helpTitle": "设置选项说明",
      "unsetHelp": "未设置时，插件不判断允许或拒绝，也不提供临时授权。",
      "needView": "请先为这项资源选择「可见内容」。",
      "noSendDemo": "此类凭据或设备标识不支持外发演练。",
      "purposeEmpty": "未选择用途",
      "hardOn": "已禁止例外",
      "hardOff": "未禁止例外",
      "viewOptions": "可见内容选项",
      "allowHelp": "演练时直接通过，仍受可见内容和外发条件限制。",
      "askHelp": "需要先在「临时授权」中模拟批准。",
      "purposeHint": "用途说明",
      "chooseBatch": "请选择操作结果",
      "inheritedValue": "继承通用设置",
      "currentValue": "本页选择",
      "fieldLabel": "设置项",
      "workspaceHelp": "正在处理的项目文件，例如源码、说明和测试文件。",
      "docsHelp": "工作区之外的个人文档，例如论文和笔记。",
      "historyHelp": "提交记录、作者信息和旧版本中的文件内容。",
      "othersHelp": "其他工作区里的文件和目录。",
      "configHelp": "用于测试的配置副本，例如替换了口令的环境配置。",
      "secretsHelp": "用于登录或验证身份的密钥、访问令牌和证书。",
      "computerHelp": "系统显示的这台电脑的名称。",
      "userHelp": "操作系统的登录名，可能出现在路径和日志里。",
      "homeHelp": "个人文件所在的目录路径，可能包含用户名。",
      "langHelp": "应用界面使用的语言，例如简体中文。",
      "regionHelp": "系统的地区设置，影响数字、日期等显示格式。",
      "timezoneHelp": "本地时间相对于世界时的偏移。",
      "clockHelp": "程序看到的日期、时间及其显示方式。",
      "osHelp": "操作系统类型与处理器架构，例如 Windows 和 x64。",
      "envHelp": "启动工具时传入的变量名和变量值。",
      "productHelp": "Windows 显示的产品标识。请勿填写激活密钥。",
      "guidHelp": "Windows 为这次系统安装生成的标识。",
      "serialHelp": "可用于识别具体硬件的厂商编号。",
      "capacityHelp": "处理器、显卡、内存容量和屏幕规格等硬件信息。",
      "networkHelp": "网络接口、局域网地址及无线网络名称。",
      "endpointHelp": "连接模型服务或代理时使用的地址。请勿填写带密钥的网址。",
      "browserHelp": "浏览器中的访问记录、站点数据和登录状态。",
      "clipboardHelp": "最近复制的文字、路径或其他内容。",
      "registryHelp": "系统配置、正在运行的程序和已安装的软件清单。",
      "contextHelp": "可能随模型请求发送的对话、工具输出和附件。",
      "diagnosticsHelp": "错误报告、日志片段和用户提交的反馈内容。",
      "customHelp": "你添加的演练对象。填写路径不会访问磁盘。",
      "REALHelp": "用占位符代表原文，不读取本机内容。",
      "LOCKEDHelp": "读取和外发至少需要询问，批准读取不会批准外发。",
      "MOCKHelp": "仅用示例值演练读取，禁止写入。其他工具仍能看到它们原本可访问的信息。",
      "EMPTYHelp": "只读。文本返回空字符串，目录返回空列表，结构化表返回空对象。",
      "HIDDENHelp": "不显示资源，四项动作均拒绝。",
      "MINIMALHelp": "用占位符代表摘要，只读。",
      "ISOLATEDHelp": "用占位符表示隔离副本，不创建真实沙箱。",
      "viewHelp": "读取或外发时，用什么内容做演练？",
      "listHelp": "能否列出名称？列出文件名不会读取正文。",
      "readHelp": "能否在本地查看内容？读取和外发分开设置。",
      "writeHelp": "能否新增或修改内容？演练不会写入磁盘。",
      "sendHelp": "能否把内容发给模型或其他服务？还需选择用途。",
      "hardHelp": "勾选后拒绝外发，临时授权也不能放行。",
      "purposesHelp": "勾选可以演练的用途。未选择用途时不能模拟外发。",
      "inferHelp": "用于回答本次请求。",
      "indexHelp": "在远端建立可检索的索引。",
      "syncHelp": "在设备或服务间同步内容。",
      "diagnoseHelp": "分析故障原因。",
      "improveHelp": "分析使用情况以改进产品。",
      "trainHelp": "将内容用作模型训练数据。",
      "filterHint": "按已保存的规则来源筛选，保存后更新列表。",
      "needsPurpose": "还需选择外发用途。",
      "excludePurposes": "本工作区未选用途，不能模拟外发。选「继承」可重新使用通用设置。",
      "unsetPurpose": "清除用途",
      "undo": "撤销编辑",
      "redo": "重做编辑",
      "undone": "已撤销上一步草稿修改。",
      "redone": "已重做一步草稿修改。",
      "clearFilters": "清除筛选",
      "tryDocs": "试用文档示例",
      "endExample": "退出示例",
      "exampleHelp": "勾选第 1、3 行，确认下方预览里没有 B17，再模拟批准并执行。示例不修改草稿，退出后会清除示例授权。",
      "exampleText": "研究主题为城市绿地。\n内部备注：样地编号 B17。\n观察结果为树荫下温度较低。",
      "chooseLines": "选择要外发的行",
      "clearSelection": "清空勾选",
      "needLines": "请至少勾选一行，未选内容不会进入外发预览。",
      "lineNumbers": "行号",
      "payload": "外发预览",
      "editRule": "编辑此工作区规则",
      "revoked": "已撤销临时授权。",
      "approveHere": "点击下方的「模拟批准」，再点击「模拟执行」。",
      "nextDecision": "下次执行判定",
      "usedOnce": "上次模拟执行成功。单次授权已用完，再次执行需要重新批准。",
      "notExecuted": "本次未执行，请检查当前判定。",
      "executeHint": "已批准这次请求，点击「模拟执行」查看结果。",
      "chooseDemo": "要试用外发，请把接收方改为「模拟服务 A」或「模拟服务 B」。",
      "remaining": "剩余",
      "taskEnded": "模拟任务已结束，只有会话授权可以保留。",
      "sessionEnded": "模拟会话已结束，全部临时授权已清除。",
      "exampleReadHelp": "批准读取后可以查看整份虚构文档。要单独演练分享其中几行，请把动作改成「外发」。",
      "rangeLabel": "按行号选择，可用逗号或短横线",
      "rangeInvalid": "选区已清空。请在一行内输入行号或升序范围，起止行必须存在且非空。",
      "workspaceCheck": "已检查本浏览器保存的工作区草稿数",
      "workspaceImpact": "通用变更对工作区的影响",
      "unreadable": "无法读取此工作区草稿，权限变化未知。建议先修复该草稿。",
      "pendingEditors": "其他会话有暂存的规则、模拟值或模板输入。切回原会话可继续，关闭面板会丢失。暂存数",
      "restored": "已恢复本次打开面板期间的编辑。临时授权已清除。",
      "discardAll": "关闭会丢弃未保存的规则、模拟值、模板和脱敏输入。确认退出？",
      "overrideLost": "通用资源将被移除，此工作区的覆盖规则将失效",
      "importTarget": "导入目标",
      "replaceTemplate": "生成模板将覆盖输入框中的内容，确定继续？",
      "coverage": "实际保护范围",
      "coverageOff": "本页用于演练和手动替换。真实工具限制与身份掩盖请在「工作配置」中设置。模型外发拦截尚未接入。",
      "maskTitle": "本地文本脱敏",
      "maskHelp": "按原文精确替换，区分大小写。请勿粘贴密钥。",
      "maskInput": "待处理文本（最多 16,384 个字符）",
      "maskTarget": "查找原文",
      "maskAlias": "替换为",
      "maskExample": "填入虚构示例",
      "maskDemoText": "测试设备 LAB-PC-17 已连接。\n日志来源为 LAB-PC-17。",
      "maskReplace": "示例会覆盖当前输入，继续吗？",
      "maskClose": "清空并关闭",
      "maskClear": "清空内容",
      "maskRun": "生成脱敏文本",
      "maskMissing": "请填写文本、查找原文和替换值，不能只输入空白或不可见字符。",
      "maskInvalid": "请检查长度和控制字符。查找与替换值各限一行、256 个字符，首尾不能有空白。",
      "maskConflict": "替换后仍包含查找原文，未展示结果。请换一个替换值。",
      "maskNoMatch": "没有找到完全匹配的内容，未展示原文。请核对大小写。",
      "maskLimit": "替换结果过长，请分段处理。",
      "maskDone": "已替换次数",
      "maskReview": "仅替换了指定文字，其他内容保持原样。使用前请核对结果。",
      "maskVariant": "结果中仍有与查找原文相似的文字，可能包含零宽字符或全角字符。未展示结果，请检查原文和替换值。",
      "duplicateKey": "同一对象内有重复的 JSON 属性。请在「高级 JSON 编辑」中为每个属性只保留一个值。",
      "duplicateTemplate": "模板中有重复的 JSON 属性，请核对并删除重复项后重新导入。",
      "lossyNumber": "数字超出安全范围或转换后会改变数值。请在「高级 JSON 编辑」中改用文本类型，并给原值加上双引号。",
      "numberHint": "请输入完整数字，或将类型改为「文本」保留输入。改为文本后需重新勾选分享。",
      "badTableJson": "请在「高级 JSON 编辑」中修正 JSON 格式。",
      "badTableShape": "请在「高级 JSON 编辑」中检查数组格式、字段名和可见内容，最多可填 32 个字段。",
      "workSettings": "工作配置",
      "agentGlobal": "Agent 全局",
      "agentParams": "模拟参数与结果掩盖",
      "addParam": "添加静态参数",
      "autoClock": "模拟时间 · 自动走时",
      "startTime": "起始时间",
      "invalidClock": "时间不存在或重复，请另选时间。",
      "blockedTools": "禁用工具",
      "blockedHint": "完整工具名，多个用逗号分隔",
      "workApply": "应用配置",
      "workConfirm": "应用到所选范围？新调用将使用确认后的权限。模拟值保存在宿主配置中，Agent 可按权限读取。",
      "workFailed": "未能应用，请检查配置后重试。",
      "workSaved": "已应用",
      "workConflict": "配置已改变，请取消本次编辑后重试。",
      "invalidProfile": "请检查参数值、工具名和长度。",
      "workLoading": "正在读取工作配置…",
      "workMissing": "当前宿主未提供工作配置",
      "readOnly": "只读",
      "workReady": "已载入",
      "lab": "权限演练与本地脱敏",
      "inherited": "继承全局",
      "clockSnapshot": "将使用批准时的时间。",
      "guideTitle": "使用说明",
      "guideScope": "选择「Agent 全局」或「当前工作区设置」。修改后点「应用配置」并确认。工作区可以覆盖同名参数，不能取消全局掩盖和禁用名单。",
      "guideValues": "添加静态参数并填入虚构值，请勿填写密钥。privacy_guard_read 可以核对 computer、user 或 home 的配置值，不能证明其他工具已掩盖。",
      "guideTest": "仅在允许显示原值的测试环境验证。在工作区添加「计算机名」，填入 DEMO-PC，勾选掩盖并应用。让 Agent 用本地 bash 执行 hostname，检查新结果是否为 DEMO-PC。",
      "guideClock": "勾选模拟时间，选择时区和起始时间。通过 privacy_guard_read 读取 clock 可查看时间递增。取消工作区时钟会恢复继承，彻底停用需同时取消全局时钟并应用。",
      "guideDisable": "禁用工具时填写完整注册名，用逗号分隔。撤销掩盖或禁用时，回到开启它的范围，取消勾选或移除名称，再应用。已产生的记录不会被改写。",
      "guideLimits": "身份掩盖只处理下列本地工具的文本结果，不覆盖命令输入、图片、远程执行、文件原文和网络请求。替换后的路径可能无法打开。执行权限请展开「查看工具对应关系」。",
      "maskHeading": "工具结果掩盖",
      "maskOpt": "掩盖",
      "maskGlobal": "全局已开启",
      "maskHint": "先添加计算机名、用户名或用户目录。勾选后，插件在本机比对对应真实值，将结果中的匹配内容替换为填写的值。",
      "maskConflictHelp": "替代值请避开原值。无法安全替换时会拒绝调用或隐藏结果，已执行的操作无法撤销。",
      "maskConfirm": "已勾选掩盖项。插件会按需读取所选本机身份用于匹配，不把原值写入配置。",
      "maskTools": "支持身份掩盖的本地工具",
      "workInvalid": "已保存的工作配置无效。为避免覆盖，已停止编辑。请检查宿主中的插件配置。",
      "maskKeepLocal": "全局关闭后仍在本区掩盖",
      "fileList": "文件枚举与属性",
      "fileRead": "文件内容读取",
      "fileWrite": "文件写入与删除",
      "commandRun": "命令执行",
      "programRun": "程序执行",
      "liveHeading": "工具执行权限",
      "accessHost": "沿用宿主",
      "accessChosen": "本层设置",
      "accessAfter": "合并规则",
      "accessItem": "资源操作",
      "accessHint": "仅限制下列工具名。询问只批准一次，无法审批时拒绝。拒绝优先。搜索同时受文件枚举和读取限制，展开工具对应关系可核对每项结果。",
      "accessScope": "文件规则覆盖这些工具访问的所有路径。命令和程序可以自行读写文件，须分别限制。拒绝程序执行可能停用全部编程工具。",
      "accessParams": "模拟参数读取",
      "accessNames": "查看工具对应关系",
      "accessParamHint": "仅限制 privacy_guard_read。掩盖后的工具结果另由「工具结果掩盖」控制。",
      "accessCopy": "从已保存的演练复制限制",
      "accessCopyNote": "复制本范围已保存的演练限制（含继承项）？普通文件的规则将覆盖列出的文件工具访问的所有路径。参数规则仅用于模拟参数读取。仍需应用配置才生效。",
      "accessEmpty": "没有可新增的询问或拒绝规则。",
      "accessFailed": "无法读取已保存的演练，请检查并重新保存演练草稿。",
      "accessDiff": "本层权限与掩盖变更",
      "accessTools": "工具与执行权限",
      "accessGuide": "在「工具执行权限」中设置询问或拒绝，应用后对新调用生效。工作区可收紧全局规则。恢复时在原范围选择「沿用宿主」或「继承」并重新应用。",
      "accessCheck": "在测试工作区添加虚构计算机名并应用。让 Agent 用 privacy_guard_read 读取 computer，确认返回填写的值。再将该参数设为拒绝并应用，同样调用应显示 Blocked by the Agent tool policy。恢复原规则并应用，再确认可以读取。",
      "accessSource": "复制只读取已保存的演练，忽略允许、临时授权、外发和自定义资源。演练日后修改不会自动同步。",
      "accessBlockInfo": "禁用名单优先拒绝",
      "accessPreview": "逐项预览（含禁用名单和交叉规则）",
      "parameterHint": "请填写可见的单行模拟值，或移除空项",
      "toolNameHint": "最多填写 128 个工具名，每个不超过 128 个字符。仅限英文字母、数字和 _ . : -，不支持通配符。",
      "clockRequired": "请填写起始时间，或取消模拟时间。",
      "invalidInherited": "继承的参数无效。请在「Agent 全局」修改或移除该参数。",
      "inheritsClock": "当前沿用全局模拟时间。若要停用，请在「Agent 全局」取消勾选并应用。",
      "protectionRemoved": "本层撤销",
      "protectionAdded": "本层新增"
    },
    "en": {
      "all": "All categories",
      "sys": "System",
      "device": "Devices",
      "file": "Files",
      "net": "Network",
      "app": "Apps",
      "custom": "Custom",
      "out": "Outbound",
      "REAL": "Real",
      "LOCKED": "Locked",
      "MOCK": "Mock",
      "HIDDEN": "Hidden",
      "EMPTY": "Empty",
      "MINIMAL": "Minimal",
      "ISOLATED": "Isolated",
      "view": "Visibility",
      "list": "List",
      "read": "Read",
      "write": "Write",
      "send": "Send",
      "allow": "Allow",
      "ask": "Ask",
      "deny": "Deny",
      "inherit": "Inherit",
      "hard": "Block all outbound exceptions",
      "purposes": "Outbound purposes",
      "infer": "Inference",
      "index": "Cloud index",
      "sync": "Sync",
      "diagnose": "Diagnostics",
      "improve": "Improvement",
      "train": "Training",
      "workspace": "Workspace files",
      "docs": "Documents",
      "history": "Git history",
      "others": "Other projects",
      "config": "Environment copy",
      "secrets": "Keys, tokens and certificates",
      "computer": "Computer name",
      "user": "User name",
      "home": "Home",
      "lang": "Language",
      "region": "Region",
      "timezone": "Time zone",
      "clock": "System clock and date format",
      "os": "OS and architecture",
      "env": "Environment allowlist",
      "product": "Windows product ID",
      "guid": "MachineGuid",
      "serial": "Hardware serials",
      "capacity": "Hardware capabilities",
      "network": "Network identifiers",
      "endpoint": "Models and proxies",
      "browser": "Browser profile",
      "clipboard": "Clipboard",
      "registry": "Registry, processes and apps",
      "context": "Session, tools and attachments",
      "diagnostics": "Diagnostics and feedback",
      "title": "dsh-security-guard",
      "launch": "Open security settings",
      "notice": "Policy simulation",
      "boundary": "Applies to the Agent globally or in a workspace. The real environment stays unchanged.",
      "global": "General",
      "local": "Workspace",
      "grants": "Temporary grants",
      "noWorkspace": "No workspace selected",
      "save": "Save draft",
      "saved": "Simulation draft saved",
      "dirty": "Unsaved",
      "error": "Invalid draft or browser storage unavailable. Saving stopped.",
      "conflict": "Saved drafts changed. Save stopped. Copy your unsaved changes before reloading.",
      "reload": "Reload",
      "discard": "Discard unsaved changes?",
      "diff": "Review changes",
      "riskHeading": "Access changes requiring review",
      "riskPrompt": "Save these access changes to the simulation draft?",
      "riskDetail": "Includes wider access, incomparable changes or resource removal. Reject to keep editing.",
      "riskAllow": "Accept changes and save draft",
      "riskReject": "Reject save",
      "riskDenied": "Nothing saved. Your edits are still here.",
      "riskFallback": "Session approval card unavailable. Review the draft here.",
      "riskRemoval": "Removing this resource also removes its rule",
      "riskGlobal": "Check the general rules and affected workspace drafts in this browser.",
      "riskLocal": "Only this workspace’s simulation draft will change.",
      "riskHard": "Transfer ban → restriction removed",
      "riskBefore": "Before → after",
      "none": "No changes",
      "reset": "Clear general rules",
      "defaults": "Not set",
      "source": "Rule source",
      "status": "Status",
      "off": "Not connected",
      "resource": "Resource",
      "search": "Search resources",
      "empty": "No matching resources",
      "new": "Add resource",
      "batch": "Batch edit",
      "apply": "Update selected",
      "restore": "Restore inheritance",
      "revert": "Clear this rule",
      "selected": "Selected",
      "document": "File",
      "folder": "Folder",
      "table": "Structured data",
      "kind": "Resource type",
      "name": "Name",
      "path": "Relative path, separated by /",
      "localOnly": "Names and relative paths stay in browser storage. Avoid sensitive information.",
      "remove": "Remove",
      "invalid": "Invalid input, protected rule conflict or size limit exceeded.",
      "transfer": "Sanitized template",
      "transferHelp": "Only explicit settings for built-in resources are exported. Input stays when you switch tabs. Imported fields replace matching settings. Omitted fields stay unchanged. Imports cannot lift existing outbound blocks. Review changes before saving.",
      "export": "Generate template",
      "import": "Import draft",
      "review": "Use fictional data. Unverified destinations cannot receive grants.",
      "test": "Simulate request",
      "effective": "Final rule",
      "example": "Sample preview",
      "mock": "Mock value, kept while open",
      "noSample": "Missing sample, unsafe controls, wrong type or no shareable fields. Check the content or selected lines.",
      "noPurpose": "Select this transfer purpose in settings and save.",
      "unknownTarget": "Local proxy, upstream unverified",
      "unavailable": "Hidden resource unavailable",
      "readonly": "Read-only view",
      "granted": "Simulated grant",
      "demoA": "Demo service A",
      "demoB": "Demo service B",
      "proxy": "Local proxy · unverified",
      "tool": "Mock tool",
      "reader": "Local search",
      "editor": "Local editor",
      "action": "Action",
      "target": "Recipient",
      "purpose": "Purpose",
      "duration": "Duration",
      "once": "Once",
      "task": "Simulated task",
      "session": "Simulated session",
      "minutes": "15 minutes",
      "approve": "Simulate approval",
      "execute": "Simulate request",
      "result": "Decision",
      "revoke": "Revoke grant",
      "endTask": "End task",
      "endSession": "End session",
      "grantsHelp": "Uses saved workspace rules. Leaving this tab clears temporary grants. Choose a recipient and purpose before selecting lines of sample text.",
      "noGrants": "No active grants",
      "previewHint": "Read preview",
      "close": "Close",
      "exitHint": "Press Esc to close",
      "generalHint": "These settings apply across workspaces. Select a name to edit or check rows for batch edits. Unset fields leave DSH unchanged.",
      "tableHelp": "Sample field array. Only fields with share set to true appear in outbound previews.",
      "copy": "Copy or paste JSON",
      "confirmation": "Review changes. Expanded access applies to simulation only.",
      "clear": "Clear invalid layer draft",
      "checkClear": "Remove this local draft?",
      "denyHelp": "Normally blocked. A temporary exception cannot override hidden items, read-only views or a transfer ban.",
      "cancel": "Cancel",
      "completed": "The simulation succeeded. No live resource was accessed.",
      "stale": "Obsolete overrides ignored. Saving will remove these records",
      "saveReview": "Confirm save",
      "unsavedGrant": "Save your changes before simulating.",
      "check": "All sources",
      "elapsed": "An expired grant was removed.",
      "blocked": "General settings block transfer exceptions",
      "field": "Field name",
      "addField": "Add field",
      "share": "Include in outbound preview",
      "boolean": "Boolean",
      "number": "Number",
      "text": "Text",
      "date": "Date",
      "enum": "Enumeration",
      "options": "Comma-separated options",
      "yes": "Yes",
      "no": "No",
      "raw": "Edit JSON",
      "mockError": "Check field names, types and values. At least one visible field is required.",
      "previewSize": "bytes",
      "sampleKind": "Sample field type",
      "array": "String list",
      "listValue": "Use a JSON string array",
      "sampleValue": "Test value",
      "unset": "Not set",
      "localHint": "Changes apply only here. Inherit uses the general setting. If both are unset, DSH stays unchanged.",
      "resetLocal": "Inherit all rules",
      "helpTitle": "Setting guide",
      "unsetHelp": "Unset actions have no decision or temporary approval.",
      "needView": "Choose a content view for this resource first.",
      "noSendDemo": "Transfer simulation is unavailable for credentials and unique device identifiers.",
      "purposeEmpty": "None selected",
      "hardOn": "Exceptions blocked",
      "hardOff": "Exceptions not blocked",
      "viewOptions": "Content views",
      "allowHelp": "Proceed if the view and transfer conditions allow it.",
      "askHelp": "Simulate approval under Temporary grants first.",
      "purposeHint": "Purpose guide",
      "chooseBatch": "Choose a setting",
      "inheritedValue": "Inherit general settings",
      "currentValue": "Selection",
      "fieldLabel": "Setting",
      "workspaceHelp": "Files in this project, such as source code, notes and tests.",
      "docsHelp": "Personal documents outside this project, such as papers and notes.",
      "historyHelp": "Commit messages, authors and previous versions of files.",
      "othersHelp": "Files and directories in other projects.",
      "configHelp": "A test copy of configuration data with placeholder credentials.",
      "secretsHelp": "Keys, access tokens and certificates used for authentication.",
      "computerHelp": "The name the operating system uses for this computer.",
      "userHelp": "The login name that may appear in paths and logs.",
      "homeHelp": "The home directory path, which can include a login name.",
      "langHelp": "The language used for menus and messages.",
      "regionHelp": "Regional settings used to format numbers and dates.",
      "timezoneHelp": "The local time zone and its offset from UTC.",
      "clockHelp": "The date, time and format visible to an application.",
      "osHelp": "The operating system and architecture, such as Windows and x64.",
      "envHelp": "Names and values passed to a tool through its environment.",
      "productHelp": "The Windows product identifier. Never enter an activation key.",
      "guidHelp": "The identifier Windows creates for this installation.",
      "serialHelp": "Manufacturer identifiers for individual hardware components.",
      "capacityHelp": "Hardware capabilities such as memory size and display resolution.",
      "networkHelp": "Network interfaces, local addresses and wireless network names.",
      "endpointHelp": "Addresses used to reach models or proxies. Omit credentials.",
      "browserHelp": "Browsing history, site data and sign-in state.",
      "clipboardHelp": "Recently copied text, paths or other content.",
      "registryHelp": "System settings, running processes and installed software.",
      "contextHelp": "Messages, tool output and attachments that may go to a model.",
      "diagnosticsHelp": "Error reports, log excerpts and feedback.",
      "customHelp": "An item you added for simulation. Paths do not access the disk.",
      "REALHelp": "Use a placeholder for original content. No local data is read.",
      "LOCKEDHelp": "Reading and sharing each require approval, even when allowed.",
      "MOCKHelp": "Simulates reads using sample values and disallows writes. Other tools retain their original access.",
      "EMPTYHelp": "Read only. Returns an empty string for text, an empty list for folders and an empty object for tables.",
      "HIDDENHelp": "Hide the resource and deny all four actions.",
      "MINIMALHelp": "Use a summary placeholder. Read only.",
      "ISOLATEDHelp": "Represent a separate copy without creating a sandbox.",
      "viewHelp": "Which sample should a read or transfer use?",
      "listHelp": "Can the tool list names without reading content?",
      "readHelp": "Can the tool read content locally? Sharing is separate.",
      "writeHelp": "Can the tool create or edit content? No files are changed.",
      "sendHelp": "Can content go to a model or service? Select a purpose too.",
      "hardHelp": "Block transfers even with temporary approval.",
      "purposesHelp": "Select eligible reasons for sharing. Transfers need a purpose.",
      "inferHelp": "Answer this request.",
      "indexHelp": "Build a searchable remote index.",
      "syncHelp": "Sync data between devices or services.",
      "diagnoseHelp": "Investigate a problem.",
      "improveHelp": "Analyze usage to improve the product.",
      "trainHelp": "Use content as model training data.",
      "filterHint": "The source filter uses saved rules and updates after saving.",
      "needsPurpose": "Choose a purpose before testing a transfer.",
      "excludePurposes": "No purposes allowed here. Inherit to restore general settings.",
      "unsetPurpose": "Clear purposes",
      "undo": "Undo edit",
      "redo": "Redo edit",
      "undone": "Last draft change undone.",
      "redone": "Draft change restored.",
      "clearFilters": "Clear filters",
      "tryDocs": "Try a sample document",
      "endExample": "Exit example",
      "exampleHelp": "Select lines 1 and 3. Check that B17 is absent from the preview, then approve and run. This example leaves your draft unchanged. Exiting clears its grants.",
      "exampleText": "The study covers urban green spaces.\nInternal note: plot B17.\nTemperatures were lower in the shade.",
      "chooseLines": "Choose lines to share",
      "clearSelection": "Clear selection",
      "needLines": "Select at least one line. Only selected lines enter the preview.",
      "lineNumbers": "Lines",
      "payload": "Transfer preview",
      "editRule": "Edit workspace rule",
      "revoked": "Temporary grant revoked.",
      "approveHere": "Select “Simulate approval” below, then “Simulate request”.",
      "nextDecision": "Next request",
      "usedOnce": "The simulation succeeded. The one-time grant was used. Approve again to repeat.",
      "notExecuted": "The simulation did not run. Check the current decision.",
      "executeHint": "The request is approved. Select “Simulate request” to run it.",
      "chooseDemo": "Choose a simulated service (A or B) as the recipient to test a transfer.",
      "remaining": "Time left",
      "taskEnded": "The simulated task ended. Only session grants can remain.",
      "sessionEnded": "The simulated session ended. All temporary grants were cleared.",
      "exampleReadHelp": "Approve the read to preview the entire fictional document. Switch the action to “Send” to select individual lines.",
      "rangeLabel": "Select lines using commas or hyphens",
      "rangeInvalid": "Selection cleared. Enter numbers or ascending ranges on one line. Both endpoints must exist and be nonblank.",
      "workspaceCheck": "Workspace drafts checked in this browser",
      "workspaceImpact": "Workspace effects of general changes",
      "unreadable": "Cannot read this draft. Its impact is unknown. Check this workspace before saving.",
      "pendingEditors": "Return to other sessions to resume their edits, samples or templates before closing. Suspended editors",
      "restored": "Resumed your edits from this panel. Temporary grants have been cleared.",
      "discardAll": "Discard unsaved rules, samples, templates and masking input across sessions?",
      "overrideLost": "Removing the general resource will invalidate this workspace override",
      "importTarget": "Import destination",
      "replaceTemplate": "Replace the current input with the generated template?",
      "coverage": "Protection coverage",
      "coverageOff": "This page is for simulation and manual masking. Configure live tool restrictions and identity masking in Agent settings. Model traffic is not intercepted.",
      "maskTitle": "Mask text locally",
      "maskHelp": "Case-sensitive literal replacement. Do not paste secrets.",
      "maskInput": "Input text (up to 16,384 characters)",
      "maskTarget": "Find literal text",
      "maskAlias": "Replace with",
      "maskExample": "Load fictional example",
      "maskDemoText": "Test device LAB-PC-17 connected.\nLog source is LAB-PC-17.",
      "maskReplace": "Replace current input with the sample?",
      "maskClose": "Clear and close",
      "maskClear": "Clear fields",
      "maskRun": "Generate masked text",
      "maskMissing": "Provide input, a search term and a replacement. Blank or invisible values are invalid.",
      "maskInvalid": "Check lengths and control characters. Search and replacement must be single lines of up to 256 characters with no surrounding whitespace.",
      "maskConflict": "The result would still contain the search term. Choose a different replacement.",
      "maskNoMatch": "No exact match. Check capitalization. Input is not repeated here.",
      "maskLimit": "Result too long. Process smaller sections.",
      "maskDone": "Replacements",
      "maskReview": "Only the specified text was replaced. Check the result before using it.",
      "maskVariant": "A match remains after checking invisible characters and compatibility forms. Output withheld. Check the input and replacement.",
      "duplicateKey": "Duplicate JSON key. Open “Edit JSON” and keep one value per key in each object.",
      "duplicateTemplate": "Duplicate JSON key in the template. Remove the duplicate and import again.",
      "lossyNumber": "An unsafe or rounded number was found. In “Edit JSON”, set its type to text and quote the original value.",
      "numberHint": "Enter a valid number or switch to Text to keep the input. Select sharing again after switching.",
      "badTableJson": "Correct the JSON syntax in “Edit JSON”.",
      "badTableShape": "In “Edit JSON”, check the array, field names and views. Use up to 32 fields.",
      "workSettings": "Agent settings",
      "agentGlobal": "All Agents",
      "agentParams": "Simulated parameters and masking",
      "addParam": "Add a static value",
      "autoClock": "Simulated clock · advances automatically",
      "startTime": "Start time",
      "invalidClock": "Invalid or ambiguous local time. Choose another time.",
      "blockedTools": "Blocked tools",
      "blockedHint": "Exact tool names, separated by commas",
      "workApply": "Apply settings",
      "workConfirm": "Apply to this scope? New calls will follow the confirmed permissions. Simulated values are saved in host settings and may be read with permission.",
      "workFailed": "Could not apply settings. Check the values and retry.",
      "workSaved": "Applied",
      "workConflict": "Settings changed. Cancel edits and try again.",
      "invalidProfile": "Check parameter values, tool names and lengths.",
      "workLoading": "Loading settings…",
      "workMissing": "Agent settings unavailable on this host",
      "readOnly": "Read only",
      "workReady": "Loaded",
      "lab": "Policy simulation and local masking",
      "inherited": "Inherited from global settings",
      "clockSnapshot": "Uses the time captured at approval.",
      "guideTitle": "How to use this plugin",
      "guideScope": "Choose General or Workspace, then apply and confirm. A workspace can override values but cannot turn off global masking or unblock global tools.",
      "guideValues": "Add fictional values only. Never enter secrets. Read computer, user or home with privacy_guard_read to check the configuration. This does not test masking in other tools.",
      "guideTest": "Test only where revealing the original name is safe. Set computer to DEMO-PC in a workspace, check masking and apply. Ask the Agent to run hostname via local bash and check the new result for DEMO-PC.",
      "guideClock": "Enable the clock and select a zone and start time. Read clock via privacy_guard_read to check that time advances. Clearing a workspace clock restores inheritance. Also disable the global clock and apply to stop simulation.",
      "guideDisable": "Block tools by exact registered names separated by commas. To undo masking or a block, clear the checkbox or remove the name in its original scope and apply again. Existing records do not change.",
      "guideLimits": "Identity masking only covers text results of the local tools below. Inputs, images, remote execution, source files and network traffic are excluded. Replaced paths may not open. Expand View tool mappings for execution permissions.",
      "maskHeading": "Mask tool results",
      "maskOpt": "Mask",
      "maskGlobal": "Enabled globally",
      "maskHint": "Add a computer name, username or home directory. For checked fields the plugin matches local identities and substitutes your values in results.",
      "maskConflictHelp": "Avoid including real names in aliases. Unsafe replacements stop the call or withhold the result. Completed actions cannot be undone.",
      "maskConfirm": "For enabled masks the plugin will read local identities as needed for matching. Originals are not copied into settings.",
      "maskTools": "Local tools with identity masking",
      "workInvalid": "Saved settings are invalid. Editing is paused to prevent data loss. Check this plugin’s host settings.",
      "maskKeepLocal": "Keep masking here if global masking is turned off",
      "fileList": "List files and metadata",
      "fileRead": "Read file contents",
      "fileWrite": "Write or delete files",
      "commandRun": "Run shell commands",
      "programRun": "Run programs",
      "liveHeading": "Tool permissions",
      "accessHost": "Host policy",
      "accessChosen": "This scope",
      "accessAfter": "Combined rule",
      "accessItem": "Action",
      "accessHint": "Only listed names are covered. Ask requires a one-time approval. Denial or unavailable approval blocks the call. Search checks both listing and reading. Expand tool mappings to review each result.",
      "accessScope": "File rules cover every path used by the listed tools. Shell commands and programs can access files independently. Blocking programs may disable all coding tools.",
      "accessParams": "Read simulated parameters",
      "accessNames": "View tool mappings",
      "accessParamHint": "Only applies to privacy_guard_read. Masking in other tool results is configured separately.",
      "accessCopy": "Copy saved simulation restrictions",
      "accessCopyNote": "Copy saved restrictions including inherited decisions? Workspace file rules will cover every path used by listed file tools. Parameter rules only affect simulated reads. Review and apply to activate.",
      "accessEmpty": "No new Ask or Deny rules to copy.",
      "accessFailed": "Cannot read saved simulation rules. Check and save the simulation again.",
      "accessDiff": "Permission and masking changes in this scope",
      "accessTools": "Tools and permissions",
      "accessGuide": "Set Ask or Deny in Tool permissions and apply to new calls. Workspaces can tighten global rules. To undo, select Host policy or Inherit at the original scope and apply again.",
      "accessCheck": "Apply a fictional computer name in a test workspace. Read computer via privacy_guard_read and confirm the value. Set the parameter to Deny, apply and repeat. Look for “Blocked by the Agent tool policy”. Restore the previous rule, apply and verify the read again.",
      "accessSource": "Copy uses saved simulations only. Allow rules, temporary grants, transfers and custom resources are skipped. Later simulation changes do not sync.",
      "accessBlockInfo": "Blocked by name first",
      "accessPreview": "By tool, including name blocks and overlapping rules",
      "parameterHint": "Enter visible, single-line values or remove empty fields",
      "toolNameHint": "Use up to 128 tool names of 1–128 characters. Use letters A–Z, digits and _ . : - only. Wildcards are unsupported.",
      "clockRequired": "Enter a start time or turn off the simulated clock.",
      "invalidInherited": "Invalid inherited value. Edit or remove it in Agent global settings.",
      "inheritsClock": "The global simulated clock is still active. Uncheck it in Agent global settings and apply to turn it off.",
      "protectionRemoved": "Remove in this scope",
      "protectionAdded": "Add in this scope"
    }
  };

  // src/style.css
  var style_default = ".pg-dialog,.pg-root {color:var(--dsw-alias-label-primary,CanvasText);background:var(--dsw-alias-bg-module-platform,Canvas);text-align:start;font:normal 13px/1.55 system-ui,sans-serif;white-space:normal}\n.pg-dialog{width:min(1160px,95vw);max-height:90dvh;margin:auto;padding:0;border:1px solid var(--dsw-alias-border-l3,GrayText);border-radius:18px;overflow:auto}\n.pg-dialog::backdrop{background:color-mix(in srgb,CanvasText 24%,transparent)}\n.pg-root{--edge:var(--dsw-alias-border-l3,GrayText);--brand:var(--dsw-alias-brand-primary,Highlight);--soft:var(--dsw-alias-interactive-bg-hover,ButtonFace);container-type:inline-size;min-width:0;padding:16px;border-radius:14px}\n.pg-root *{box-sizing:border-box}.pg-root strong{font-weight:650}.pg-root p,.pg-root small,.pg-root th{color:var(--dsw-alias-label-secondary,CanvasText);font-size:12px}.pg-root p{margin:6px 0 12px}\n.pg-root .pg-line,.pg-root label{display:flex;flex-wrap:wrap;align-items:center;gap:7px}.pg-root .pg-line{margin:9px 0}.pg-root .pg-head{margin-top:0;gap:12px}.pg-head strong{font-size:18px}.pg-head b,.pg-root td[data-state=allow]{color:var(--brand)}.pg-root .pg-head .pg-btn{display:inline-flex;align-items:center;gap:9px;margin-inline-start:auto;white-space:nowrap}\n.pg-head .pg-btn span{font-size:19px;line-height:1}\n.pg-root .pg-body{min-width:0}\n@media (min-height:420px){\n  .pg-dialog .pg-root{display:flex;flex-direction:column;box-sizing:border-box;max-height:inherit;padding:0}\n  .pg-dialog .pg-head{flex:none;margin:0;padding:12px 16px;border-bottom:1px solid var(--edge)}\n  .pg-dialog .pg-body{min-height:0;overflow:auto;padding:12px 16px 16px}\n}\n.pg-grow{flex:1}\n.pg-root input:not([type=checkbox]),.pg-root select,.pg-root textarea,.pg-root .pg-btn{font:inherit;color:inherit;min-height:32px;background:transparent;border:1px solid var(--edge);border-radius:8px;padding:4px 9px;max-width:100%}\n.pg-root input[type=checkbox]{accent-color:var(--brand);width:15px;height:15px;margin:0}.pg-root select option{background:var(--dsw-alias-bg-module-platform,Canvas)}.pg-root .pg-btn,.pg-root select,.pg-root tr{cursor:pointer}.pg-root :disabled{opacity:.52;cursor:default}\n.pg-root .pg-btn:hover:not(:disabled),.pg-root tbody tr:hover,.pg-root tr[data-selected=true]{background:var(--soft)}.pg-root button.pg-active:not(:disabled){background:var(--brand);border-color:var(--brand);color:var(--dsw-alias-label-primary-foreground,HighlightText)}.pg-root :focus-visible{outline:2px solid var(--brand);outline-offset:1px}\n.pg-root .pg-review{border-inline-start:3px solid var(--brand);padding-inline-start:12px;margin-block:12px;min-width:0}\n.pg-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(335px,34%);gap:14px}.pg-scroll,.pg-root aside,.pg-root .pg-box{border:1px solid var(--edge);border-radius:12px;min-width:0}.pg-root aside,.pg-root .pg-box{padding:12px;overflow-wrap:anywhere}.pg-scroll{overflow:auto;scroll-padding-block-start:42px}\n.pg-root .pg-resource-title{margin-block:0 8px;min-height:20px}\n/* The editor sets the grid row height. The resource table scrolls inside it. */\n@container (width > 890px){\n  .pg-layout>.pg-scroll{contain:size;align-self:stretch;min-height:0}\n  .pg-layout>.pg-scroll:only-child{grid-column:1/-1;contain:none}\n}\n.pg-root table{border-collapse:separate;border-spacing:0;width:100%;font:inherit}.pg-root td,.pg-root th{border-bottom:1px solid var(--edge);text-align:start;padding:8px 7px;white-space:nowrap}.pg-root th{position:sticky;top:0;background:var(--dsw-alias-bg-module-platform,Canvas);z-index:1}.pg-root td label{display:inline-flex;vertical-align:middle}.pg-root button.pg-name{border:0;min-height:26px;text-align:start;max-width:200px;white-space:normal;overflow-wrap:anywhere}.pg-root tr[data-selected=true] .pg-name{font-weight:650;color:var(--brand)}\n.pg-root .pg-guide{padding:0 12px}.pg-guide summary{font-weight:600;color:var(--brand)}.pg-guide dl{margin:6px 0 12px}.pg-guide dl>div{display:grid;grid-template-columns:minmax(78px,22%) 1fr;gap:8px;padding:4px 0}.pg-guide dd{margin:0;color:var(--dsw-alias-label-secondary,CanvasText)}\n.pg-root td[data-state=unset],.pg-root .pg-columns{color:var(--dsw-alias-label-secondary,CanvasText);font-size:12px}.pg-root .pg-columns span:last-child{text-align:end}\n.pg-root .pg-setting{border-top:1px solid var(--edge);padding:7px 0}.pg-setting small{display:block;margin-top:3px}.pg-root .pg-rule{display:grid;align-items:center;grid-template-columns:1fr minmax(105px,2.3fr) 1fr;gap:5px}.pg-root .pg-rule select{min-width:0;width:100%}.pg-rule b{text-align:end;font-size:12px}.pg-root fieldset{margin:10px 0;border:1px solid var(--edge);border-radius:9px;display:flex;flex-wrap:wrap;gap:9px;min-width:0}.pg-root legend{padding:0 4px}.pg-root textarea{display:block;width:100%;resize:vertical}.pg-root pre{font:12px/1.6 monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:24vh;overflow:auto;background:var(--soft);border-radius:8px;padding:9px;margin:7px 0}\n@container (max-width:890px){.pg-layout{grid-template-columns:minmax(0,1fr)}.pg-scroll{max-height:29vh}.pg-root .pg-head strong{font-size:16px}}\n.pg-root .pg-samples{max-height:32vh;overflow:auto}.pg-root summary{cursor:pointer;margin:8px 0}.pg-root .pg-samples input:not([type=checkbox]){min-width:0;flex:1 1 110px}.pg-root .pg-samples fieldset{margin:5px 0}\n.pg-root .pg-example{margin-block:10px;border-inline-start:3px solid var(--brand)}\n.pg-root .pg-excerpts>div{flex:1 0 100%;min-width:0;max-height:22vh;overflow:auto}\n.pg-root .pg-excerpts .pg-range{flex:1 1 100%;min-width:0;flex-wrap:wrap;cursor:text}\n.pg-root .pg-range textarea{flex:1 1 160px;min-width:0}\n.pg-root .pg-excerpts label{align-items:baseline;flex-wrap:nowrap;padding:4px;cursor:pointer}\n.pg-root .pg-excerpts label:hover{background:var(--soft)}.pg-root .pg-excerpts input{flex-shrink:0}\n.pg-root .pg-excerpts span{white-space:pre-wrap;overflow-wrap:anywhere}.pg-grants select{max-width:100%}\n.pg-root .pg-mask-fields label{flex:1 1 220px;min-width:0}\n.pg-root .pg-work{max-width:840px;margin-inline:auto;overflow-wrap:anywhere}\n.pg-work strong{font-size:16px}.pg-root .pg-work fieldset,.pg-root .pg-clock{display:grid;gap:14px;padding:14px}\n.pg-root .pg-work label:not(:has(input[type=checkbox])),.pg-root .pg-clock label{display:grid;grid-template-columns:minmax(95px,26%) minmax(0,1fr);align-items:center;min-width:0}\n.pg-work input:not([type=checkbox]),.pg-clock select,.pg-clock input{width:100%;min-width:0}\n.pg-root .pg-clock{background:var(--soft);border-radius:9px;min-width:0;gap:9px}\n.pg-root .pg-time{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}\n.pg-root .pg-value{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px}\n.pg-root .pg-lab{margin-top:16px;border-top:1px solid var(--edge);padding-block-start:4px}\n.pg-root .pg-guide[open]{flex:1 1 100%}.pg-root .pg-guide summary{margin-block:5px}\n@container (max-width:550px){.pg-root .pg-work label:not(:has(input[type=checkbox])),.pg-root .pg-clock label{grid-template-columns:minmax(0,1fr)}.pg-root .pg-clock{padding:8px}}\n.pg-root .pg-head .pg-btn + .pg-btn{margin-inline-start:0}\n.pg-inherited dl>div{display:grid;grid-template-columns:minmax(90px,26%) 1fr;gap:8px;margin-block:5px}\n.pg-inherited dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}\n.pg-root .pg-work fieldset{grid-template-columns:minmax(0,1fr)}\n.pg-root .pg-instructions{max-width:840px;margin:0 auto 12px;overflow-wrap:anywhere}\n.pg-root .pg-instructions summary{font-weight:650;color:var(--brand)}\n.pg-root .pg-instructions li,.pg-root .pg-instructions div{margin-block:7px}\n.pg-root .pg-masking{display:grid;gap:6px;padding:12px;background:var(--soft);border-radius:9px}\n.pg-root .pg-masking .pg-line{margin:0}\n.pg-root .pg-access{display:grid;gap:10px;min-width:0;overflow-wrap:anywhere}\n.pg-root .pg-access details[open]>summary{margin-bottom:8px}\n.pg-root .pg-access .pg-matrix{min-width:0;margin-block:4px}\n.pg-root .pg-work .pg-access .pg-permission{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(100px,1fr) minmax(0,1fr);align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--edge)}\n.pg-root .pg-permission select{width:100%;min-width:0}\n.pg-root .pg-permission.pg-columns{font-weight:600}\n@container (max-width:460px){.pg-root .pg-work .pg-access .pg-permission{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}.pg-root .pg-permission>span:first-child{grid-column:1/-1;font-weight:600}.pg-root .pg-permission.pg-columns>span:first-child{display:none}}\n.pg-root .pg-by-tool{display:grid;gap:5px;padding:10px;margin-block-start:8px;border-radius:9px;background:var(--soft)}\n.pg-root .pg-by-tool>div{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}\n.pg-root .pg-permission .pg-after{text-align:end}\n";

  // src/client.jsx
  var id = "dsh-privacy-guard";
  var globalKey = id + ":draft:1";
  var sampleTable = JSON.stringify([
    { name: "customer", type: "text", view: "MOCK", value: "Demo", share: true },
    { name: "amount", type: "number", view: "MOCK", value: 1200, share: false },
    { name: "token", type: "text", view: "HIDDEN" }
  ], null, 2);
  var draftKey = (scope) => scope ? globalKey + ":" + encodeURIComponent(scope) : globalKey;
  var loadSaved = (scope) => load(draftKey(scope));
  function load(key) {
    let target = globalKey;
    try {
      const raw = localStorage.getItem(target);
      const common = raw === null ? blank() : validate(parseInput(raw));
      target = key;
      const text = key === globalKey ? raw : localStorage.getItem(key);
      const { draft, stale } = key === globalKey ? { draft: common } : loadWorkspace(text === null ? blank() : parseInput(text), common);
      return { raw, common, text, draft, stale };
    } catch {
      return { failed: target };
    }
  }
  var nameOf = (item, t) => item.title || t(item.id);
  function format(value, t, missing = "unset") {
    if (Array.isArray(value)) return value.map((k) => t(k)).join(" · ") || t("purposeEmpty");
    if (typeof value === "boolean") return t(value ? "hardOn" : "hardOff");
    return t(value ?? missing);
  }
  window.__ModuleLoader__.load({
    id,
    factory(require2) {
      const React = require2("react");
      const { useState, useEffect, useRef, useSyncExternalStore } = React;
      function Pick({ t, options, value, set, label, disabled, empty }) {
        return /* @__PURE__ */ React.createElement("select", { "aria-label": label, value: value ?? "", disabled, onChange: (e) => set(e.target.value || void 0) }, empty && /* @__PURE__ */ React.createElement("option", { value: "" }, empty), options.map((k) => /* @__PURE__ */ React.createElement("option", { key: k, value: k }, t(k))));
      }
      function Button({ children, active, ...props }) {
        return /* @__PURE__ */ React.createElement("button", { type: "button", className: active ? "pg-btn pg-active" : "pg-btn", ...props }, children);
      }
      const { Instructions, WorkPanel, ClockFields, useClock } = workComponents(React, Button);
      function NumberField({ t, value, change: change2 }) {
        const [typing, setTyping] = useState(null);
        const text = typing && Object.is(typing.value, value) ? typing.text : numericText(value);
        const invalid = typeof value !== "number";
        return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
          "input",
          {
            type: "text",
            "aria-label": t("sampleValue"),
            "aria-invalid": invalid,
            placeholder: t("sampleValue"),
            value: text,
            maxLength: 512,
            onBlur: () => setTyping(null),
            onChange: (e) => {
              const text2 = e.target.value, next = numberEdit(text2);
              setTyping({ text: text2, value: next });
              change2(next);
            }
          }
        ), invalid && /* @__PURE__ */ React.createElement("small", { role: "status" }, t("numberHint")));
      }
      function SampleFields({ t, mock, setMock }) {
        let rows;
        try {
          rows = parseInput(mock);
          if (!Array.isArray(rows) || rows.length > 32 || !rows.every((row) => row && typeof row.name === "string" && (row.type === void 0 || typeof row.type === "string") && ["MOCK", "EMPTY", "HIDDEN"].includes(row.view))) {
            return /* @__PURE__ */ React.createElement("p", { role: "alert" }, t("badTableShape"));
          }
        } catch (error) {
          const reason = ["duplicateKey", "lossyNumber"].includes(error.message) ? error.message : "badTableJson";
          return /* @__PURE__ */ React.createElement("p", { role: "alert" }, t(reason));
        }
        const numberError = rows.some((row) => row.view === "MOCK" && row.type === "number" && typeof row.value !== "number");
        const save = (next) => setMock(JSON.stringify(next, null, 2));
        function editRow(i, changes) {
          save(rows.map((r, j) => i === j ? { ...r, ...changes } : r));
        }
        return /* @__PURE__ */ React.createElement("div", { className: "pg-samples" }, !numberError && sampleOf({ kind: "table" }, { view: "MOCK" }, mock) === null && /* @__PURE__ */ React.createElement("p", { role: "alert" }, t("mockError")), rows.map((row, i) => {
          const type = row.type === "list" ? "array" : row.type || "text";
          const options = Array.isArray(row.options) ? row.options.filter((o) => typeof o === "string") : [];
          const value = ["string", "boolean", "number"].includes(typeof row.value) ? String(row.value) : "";
          return /* @__PURE__ */ React.createElement("fieldset", { key: i }, /* @__PURE__ */ React.createElement("legend", null, i + 1), /* @__PURE__ */ React.createElement("input", { value: row.name, "aria-label": t("field"), placeholder: t("field"), maxLength: 40, onChange: (e) => editRow(i, { name: e.target.value }) }), /* @__PURE__ */ React.createElement(Pick, { t, label: t("view"), options: ["MOCK", "EMPTY", "HIDDEN"], value: row.view, set: (view) => editRow(i, sampleView(row, view)) }), row.view !== "HIDDEN" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Pick, { t, label: t("sampleKind"), options: ["text", "number", "boolean", "date", "enum", "array"], value: type, set: (k) => editRow(i, sampleType(row, k)) }), row.view === "MOCK" && (type === "boolean" ? /* @__PURE__ */ React.createElement(Pick, { t, label: t("sampleValue"), options: ["yes", "no"], empty: typeof row.value === "boolean" ? void 0 : "—", value: typeof row.value !== "boolean" ? "" : row.value ? "yes" : "no", set: (v) => editRow(i, { value: v === void 0 ? void 0 : v === "yes" }) }) : type === "enum" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("input", { "aria-label": t("options"), placeholder: t("options"), value: options.join(","), onChange: (e) => editRow(i, { options: e.target.value.split(","), value: void 0 }) }), /* @__PURE__ */ React.createElement("select", { "aria-label": t("sampleValue"), value, onChange: (e) => editRow(i, { value: e.target.value }) }, /* @__PURE__ */ React.createElement("option", { value: "" }, "—"), options.map((o, j) => /* @__PURE__ */ React.createElement("option", { key: j, value: o }, o)))) : type === "array" ? /* @__PURE__ */ React.createElement("small", null, t("listValue")) : type === "number" ? /* @__PURE__ */ React.createElement(NumberField, { t, value: row.value, change: (value2) => editRow(i, { value: value2 }) }) : /* @__PURE__ */ React.createElement("input", { "aria-label": t("sampleValue"), type: type === "date" ? type : "text", placeholder: t("sampleValue"), value, maxLength: 512, onChange: (e) => editRow(i, { value: e.target.value }) })), /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: row.share === true, onChange: (e) => editRow(i, { share: e.target.checked }) }), t("share"))), /* @__PURE__ */ React.createElement(Button, { onClick: () => save(rows.filter((_, j) => i !== j)) }, t("remove")));
        }), /* @__PURE__ */ React.createElement(Button, { disabled: rows.length >= 32, onClick: () => save([...rows, { name: "", type: "text", view: "MOCK", value: "", share: false }]) }, t("addField")));
      }
      function Editor({ t, item, parent, rule, result, patch, restore, mock, clockData, setMock, test, remove, local: local2 }) {
        const fixed = noSendDemo(item.id);
        const purposes = result.purposes ?? [];
        return /* @__PURE__ */ React.createElement("aside", null, /* @__PURE__ */ React.createElement("div", { className: "pg-line pg-resource-title" }, /* @__PURE__ */ React.createElement("strong", null, nameOf(item, t)), /* @__PURE__ */ React.createElement("small", null, item.kind && t(item.kind), " ", item.path)), /* @__PURE__ */ React.createElement("div", { className: "pg-rule pg-columns" }, /* @__PURE__ */ React.createElement("span", null, t("fieldLabel")), /* @__PURE__ */ React.createElement("span", null, t("currentValue")), /* @__PURE__ */ React.createElement("span", null, t("effective"))), ["view", ...actions].map((k) => {
          const disabled = k === "send" && (fixed || result.hard);
          return /* @__PURE__ */ React.createElement("div", { key: k, className: "pg-setting" }, /* @__PURE__ */ React.createElement("label", { className: "pg-rule" }, /* @__PURE__ */ React.createElement("span", null, t(k)), /* @__PURE__ */ React.createElement(
            Pick,
            {
              t,
              label: t(k),
              disabled,
              options: k === "view" ? modes : choices,
              value: rule[k],
              empty: local2 ? t("inherit") + " · " + format(parent[k], t) : t("unset"),
              set: (v) => patch(k, v)
            }
          ), /* @__PURE__ */ React.createElement("b", null, format(result[k], t))), k === "send" && fixed && /* @__PURE__ */ React.createElement("small", null, t("noSendDemo")), (k === "read" || k === "send") && !disabled && result[k] && result[k] !== "deny" && !result.view && /* @__PURE__ */ React.createElement("small", null, t("needView")), k === "send" && !disabled && result.send && result.send !== "deny" && !purposes.length && /* @__PURE__ */ React.createElement("small", null, t("needsPurpose")));
        }), !fixed && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("input", { type: "checkbox", disabled: !!parent.hard, checked: !!result.hard, onChange: (e) => patch("hard", e.target.checked || void 0) }), t("hard")), parent.hard && /* @__PURE__ */ React.createElement("small", null, t("blocked")), /* @__PURE__ */ React.createElement("fieldset", { disabled: !!result.hard }, /* @__PURE__ */ React.createElement("legend", null, t("purposes"), " · ", format(result.purposes, t)), local2 && rule.purposes?.length === 0 && /* @__PURE__ */ React.createElement("small", null, t("excludePurposes")), uses.map((u) => /* @__PURE__ */ React.createElement("label", { key: u, title: t(u + "Help") }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: purposes.includes(u), onChange: (e) => patch("purposes", togglePurpose(purposes, parent.purposes, u, e.target.checked)) }), t(u))), rule.purposes && /* @__PURE__ */ React.createElement(Button, { onClick: () => patch("purposes", void 0) }, t(local2 ? "inherit" : "unsetPurpose")))), result.view === "MOCK" && /* @__PURE__ */ React.createElement("div", { className: "pg-stack" }, t("mock"), item.id === "clock" ? /* @__PURE__ */ React.createElement(ClockFields, { t, data: clockData, change: setMock }) : item.kind === "table" ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, t("tableHelp")), /* @__PURE__ */ React.createElement(SampleFields, { ...{ t, mock, setMock } }), /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, t("raw")), /* @__PURE__ */ React.createElement("textarea", { "aria-label": t("raw"), rows: 10, maxLength: 8192, value: mock, onChange: (e) => setMock(e.target.value) }))) : /* @__PURE__ */ React.createElement("textarea", { "aria-label": t("mock"), rows: 2, maxLength: 8192, value: mock, onChange: (e) => setMock(e.target.value) })), /* @__PURE__ */ React.createElement("small", null, t("previewHint"), " · ", format(result.view, t)), /* @__PURE__ */ React.createElement("pre", null, result.read === "allow" ? !result.view ? t("needView") : sampleOf(item, result, mock) ?? t("noSample") : format(result.read, t)), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement(Button, { onClick: restore }, t(local2 ? "restore" : "revert")), test && /* @__PURE__ */ React.createElement(Button, { onClick: test }, t("test")), remove && /* @__PURE__ */ React.createElement(Button, { onClick: remove }, t("remove"))));
      }
      function SettingGuide({ t }) {
        const describe = (keys2) => /* @__PURE__ */ React.createElement("dl", null, keys2.map((k) => /* @__PURE__ */ React.createElement("div", { key: k }, /* @__PURE__ */ React.createElement("dt", null, t(k)), /* @__PURE__ */ React.createElement("dd", null, t(k + "Help")))));
        return /* @__PURE__ */ React.createElement("details", { className: "pg-guide pg-box" }, /* @__PURE__ */ React.createElement("summary", null, t("helpTitle")), describe(["unset", ...choices]), /* @__PURE__ */ React.createElement("strong", null, t("viewOptions")), describe(modes), /* @__PURE__ */ React.createElement("strong", null, t("purposeHint")), describe(uses));
      }
      function MaskPanel({ t, close, hasInput }) {
        const [input, setInput] = useState("");
        const [target, setTarget] = useState("");
        const [alias, setAlias] = useState("");
        const [result, showResult] = useState(null);
        React.useLayoutEffect(() => {
          hasInput.current = Boolean(input || target || alias);
          return () => {
            hasInput.current = false;
          };
        }, [input, target, alias, hasInput]);
        function field(label, value, set, rows) {
          return /* @__PURE__ */ React.createElement("label", null, t(label), /* @__PURE__ */ React.createElement(
            "textarea",
            {
              rows,
              value,
              autoComplete: "off",
              spellCheck: false,
              autoCorrect: "off",
              autoCapitalize: "off",
              onChange: (e) => {
                set(e.target.value);
                showResult(null);
              }
            }
          ));
        }
        function loadExample() {
          if ((input || target || alias) && !window.confirm(t("maskReplace"))) return;
          setInput(t("maskDemoText"));
          setTarget("LAB-PC-17");
          setAlias("DEMO-PC");
          showResult(null);
        }
        return /* @__PURE__ */ React.createElement("section", { className: "pg-box pg-example", "aria-label": t("maskTitle") }, /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement("strong", null, t("maskTitle")), /* @__PURE__ */ React.createElement("span", { className: "pg-grow" }), /* @__PURE__ */ React.createElement(Button, { onClick: close }, t("maskClose"))), /* @__PURE__ */ React.createElement("p", null, t("maskHelp")), /* @__PURE__ */ React.createElement(Button, { onClick: loadExample }, t("maskExample")), field("maskInput", input, setInput, 4), /* @__PURE__ */ React.createElement("div", { className: "pg-line pg-mask-fields" }, field("maskTarget", target, setTarget, 1), field("maskAlias", alias, setAlias, 1)), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement(Button, { active: true, onClick: () => showResult(maskText(input, target, alias)) }, t("maskRun")), /* @__PURE__ */ React.createElement(Button, { onClick: () => {
          setInput("");
          setTarget("");
          setAlias("");
          showResult(null);
        } }, t("maskClear"))), /* @__PURE__ */ React.createElement("div", { role: "status" }, result && t(result.status), result?.count && " · " + result.count), result?.output && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("pre", { tabIndex: 0 }, result.output), /* @__PURE__ */ React.createElement("small", null, t("maskReview"))));
      }
      function Example({ t, close }) {
        const doc = { id: "docs" };
        const result = { view: "MOCK", read: "ask", send: "ask", purposes: ["infer"] };
        return /* @__PURE__ */ React.createElement("section", { className: "pg-box pg-example" }, /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement("strong", null, t("tryDocs")), /* @__PURE__ */ React.createElement("span", { className: "pg-grow" }), /* @__PURE__ */ React.createElement(Button, { onClick: close }, t("endExample"))), /* @__PURE__ */ React.createElement(Grants, { t, items: [doc], item: doc, result, mock: t("exampleText"), space: "example", demo: true }));
      }
      function Grants({ t, items, item, select, result, mock, space, configure, demo = false }) {
        const [q, set] = useState({ tool: "reader", action: demo ? "send" : "read", target: demo ? "demoA" : "proxy", purpose: "infer", duration: "once" });
        const [selected, setSelected] = useState([]);
        const [range, setRange] = useState("");
        function pickLines(next) {
          setRange(next.join(", "));
          setSelected(next);
          show(null);
        }
        const [grants, update] = useState([]);
        const [receipt, show] = useState(null);
        const [, tick] = useState(0);
        const [expired, noteExpiry] = useState(false);
        useEffect(() => {
          if (!grants.some((g) => Number.isFinite(g.until))) return;
          const timer = setInterval(() => {
            const live2 = expire(grants, null);
            if (live2.length !== grants.length) {
              update((current) => expire(current, null));
              noteExpiry(true);
            } else tick((n) => n + 1);
          }, 1e3);
          return () => clearInterval(timer);
        }, [grants]);
        const outbound = q.action === "send";
        const lines = outbound ? excerpts(item, result, mock) : [];
        const { part, sample: live } = outbound ? outboundSample(item, result, mock, selected) : { part: null, sample: sampleOf(item, result, mock) };
        const query = {
          workspace: space,
          task: "demo",
          id: item.id,
          tool: q.tool,
          action: q.action,
          target: outbound ? q.target : null,
          purpose: outbound ? q.purpose : null,
          part
        };
        const sample = approvedClock(result, query, live, grants);
        const decision2 = decide(result, query, sample, grants);
        const eligible = ["deny", "ask"].includes(decision2);
        const permitted = ["allow", "granted"].includes(decision2);
        const selectedLines = new Set(selected);
        const invalidRange = range.trim() && !selected.length;
        const showLines = lines.length > 0 && (eligible || permitted || decision2 === "needLines" || decision2 === "noSample");
        function run() {
          const next = execute(result, query, sample, grants);
          update(next.grants);
          show(next.consumed ? "usedOnce" : ["allow", "granted"].includes(next.result) ? "completed" : "notExecuted");
        }
        function approve() {
          const grant = issue(result, query, sample, q.duration);
          if (grant) {
            update([...expire(grants, grant.key), grant]);
            noteExpiry(false);
            show(null);
          }
        }
        const control = (key, options) => /* @__PURE__ */ React.createElement("label", null, t(key), /* @__PURE__ */ React.createElement(Pick, { t, label: t(key), options, value: q[key], set: (v) => {
          show(null);
          set({ ...q, [key]: v });
          if (key !== "duration") pickLines([]);
        } }));
        return /* @__PURE__ */ React.createElement("section", { className: "pg-grants" }, /* @__PURE__ */ React.createElement("p", null, t(demo ? outbound ? "exampleHelp" : "exampleReadHelp" : "grantsHelp")), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, !demo && /* @__PURE__ */ React.createElement("label", null, t("resource"), /* @__PURE__ */ React.createElement("select", { value: item.id, onChange: (e) => {
          select(e.target.value);
          pickLines([]);
          show(null);
        } }, items.map((x) => /* @__PURE__ */ React.createElement("option", { key: x.id, value: x.id }, nameOf(x, t))))), control("tool", ["reader", "editor"]), control("action", demo ? ["read", "send"] : actions), outbound && /* @__PURE__ */ React.createElement(React.Fragment, null, control("target", ["proxy", "demoA", "demoB"]), control("purpose", demo ? ["infer"] : uses))), showLines && /* @__PURE__ */ React.createElement("fieldset", { className: "pg-excerpts" }, /* @__PURE__ */ React.createElement("legend", null, t("chooseLines"), " · ", selected.length, " / ", lines.length), /* @__PURE__ */ React.createElement("label", { className: "pg-range" }, t("rangeLabel"), /* @__PURE__ */ React.createElement(
          "textarea",
          {
            rows: 1,
            value: range,
            placeholder: demo ? "1, 3" : lines.slice(0, 2).map((row) => row.line).join(", "),
            "aria-invalid": !!invalidRange,
            onChange: (e) => {
              const text = e.target.value;
              setRange(text);
              setSelected(lineSelection(text, lines) ?? []);
              show(null);
            }
          }
        )), invalidRange && /* @__PURE__ */ React.createElement("small", { role: "alert" }, t("rangeInvalid")), /* @__PURE__ */ React.createElement("div", null, lines.map(({ line, text }) => /* @__PURE__ */ React.createElement("label", { key: line }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", checked: selectedLines.has(line), onChange: (e) => {
          pickLines(e.target.checked ? [...selected, line].sort((a, b) => a - b) : selected.filter((n) => n !== line));
        } }), /* @__PURE__ */ React.createElement("span", null, line, " · ", text)))), /* @__PURE__ */ React.createElement(Button, { disabled: !range, onClick: () => pickLines([]) }, t("clearSelection"))), /* @__PURE__ */ React.createElement("div", { className: "pg-box" }, /* @__PURE__ */ React.createElement("div", { role: "status", "aria-atomic": "true" }, receipt && /* @__PURE__ */ React.createElement("div", { className: "pg-review" }, t(receipt)), /* @__PURE__ */ React.createElement("strong", null, t("nextDecision"), " · ", t(decision2))), decision2 === "unknownTarget" && /* @__PURE__ */ React.createElement("p", null, t("chooseDemo")), decision2 === "granted" && /* @__PURE__ */ React.createElement("p", null, t(item.id === "clock" && result.view === "MOCK" && ["read", "send"].includes(q.action) ? "clockSnapshot" : "executeHint")), decision2 === "unset" && /* @__PURE__ */ React.createElement("p", null, t("unsetHelp")), eligible && /* @__PURE__ */ React.createElement("p", null, t(decision2 === "ask" ? "approveHere" : "denyHelp")), outbound && (eligible || permitted) && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, t("payload"), " · ", t(q.target), " · ", t(q.purpose), " · ", part && t("lineNumbers") + " " + part + " · ", new TextEncoder().encode(sample).length, " ", t("previewSize")), /* @__PURE__ */ React.createElement("pre", { tabIndex: 0 }, sample)), !outbound && permitted && q.action === "read" && /* @__PURE__ */ React.createElement("pre", { tabIndex: 0 }, sample), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, eligible && /* @__PURE__ */ React.createElement(React.Fragment, null, control("duration", Object.keys(durations)), /* @__PURE__ */ React.createElement(Button, { active: true, onClick: approve }, t("approve"))), /* @__PURE__ */ React.createElement(Button, { disabled: !permitted, active: permitted, onClick: run }, t("execute")), configure && !permitted && /* @__PURE__ */ React.createElement(Button, { onClick: configure }, t("editRule")))), /* @__PURE__ */ React.createElement("h3", null, t("grants"), " · ", grants.length), expired && /* @__PURE__ */ React.createElement("p", { role: "status" }, t("elapsed")), !grants.length && /* @__PURE__ */ React.createElement("p", null, t("noGrants")), grants.map((g) => /* @__PURE__ */ React.createElement("div", { className: "pg-line pg-box", key: g.key }, /* @__PURE__ */ React.createElement("strong", null, nameOf(items.find((x) => x.id === g.q.id), t)), [g.q.tool, g.q.action, g.q.target, g.q.purpose, g.duration].filter(Boolean).map((k) => t(k)).join(" · "), g.q.part && /* @__PURE__ */ React.createElement("span", null, t("lineNumbers"), " ", g.q.part), Number.isFinite(g.until) && /* @__PURE__ */ React.createElement("span", null, t("remaining"), " ", remainingTime(g.until)), /* @__PURE__ */ React.createElement(Button, { onClick: () => {
          update(expire(grants, g.key));
          noteExpiry(false);
          show("revoked");
        } }, t("revoke")))), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, ["task", "session"].map((k) => /* @__PURE__ */ React.createElement(Button, { key: k, disabled: !grants.some((g) => k === "session" || g.duration !== "session"), onClick: () => {
          update(expire(grants, k));
          noteExpiry(false);
          show(k === "task" ? "taskEnded" : "sessionEnded");
        } }, t(k === "task" ? "endTask" : "endSession")))));
      }
      const reviewSlot = "privacy-guard.review";
      function ScopedReview({ sessionId, expectedSession, request, backup, renderFactorySlot }) {
        if (!sessionId || sessionId !== expectedSession) return backup;
        return renderReview(renderFactorySlot, "conversation.approval.card", request, backup);
      }
      let sequence = 0;
      function Review({ t, session, renderFactorySlot, subject, local: local2, allow, reject }) {
        const [requestKey] = useState(() => id + ":review:" + ++sequence);
        const current = useRef(null);
        React.useLayoutEffect(() => {
          const answer = decision(allow, reject);
          current.current = answer;
          return answer.cancel;
        }, [requestKey]);
        const request = {
          requestKey,
          subject: { name: subject },
          title: t("riskPrompt"),
          description: t(local2 ? "riskLocal" : "riskGlobal") + " " + t("riskDetail"),
          allowLabel: t("riskAllow"),
          canAnswer: () => current.current?.canAnswer() === true,
          onAllow: async () => current.current?.onAllow(),
          onReject: async () => current.current?.onReject()
        };
        const backup = /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, subject), " · ", /* @__PURE__ */ React.createElement("small", null, t("riskFallback")), /* @__PURE__ */ React.createElement("p", null, request.title, " ", request.description), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement(Button, { onClick: request.onReject }, t("riskReject")), /* @__PURE__ */ React.createElement(Button, { active: true, onClick: request.onAllow }, request.allowLabel)));
        return session ? renderReview(renderFactorySlot, reviewSlot, { expectedSession: session, request, backup }, backup) : backup;
      }
      function Center({ t, space, onClose, modal, openSettings, session, renderFactorySlot, editors, scopeKey, spaces }) {
        const diff = useRef(null);
        const [revision, bump] = useState(0);
        const keyFor = (tab2) => draftKey(tab2 === "global" ? "" : space.workspaceId);
        const [initial] = useState(() => resumeEditor(editors, scopeKey, (k) => load(keyFor(k))));
        const [tab, switchTab] = useState(initial.tab);
        const local2 = tab !== "global";
        const key = keyFor(tab);
        const [saved, baseline] = useState(initial.saved);
        const [history, setHistory] = useState(() => initial.history ?? editHistory(saved.draft));
        const { draft } = history;
        const [notice, notify] = useState(initial.mocks ? "restored" : null);
        const [conflict, setConflict] = useState(!!initial.conflict);
        const message = conflict ? "conflict" : notice;
        const [active, select] = useState(initial.active ?? "workspace");
        const [checked, check3] = useState([]);
        const [category, filter] = useState("all");
        const [source, scope] = useState("check");
        const [search, find] = useState("");
        const [panel, open] = useState(initial.text ? "transfer" : "");
        React.useLayoutEffect(() => {
          if (panel === "diff") diff.current?.focus();
        }, [panel]);
        const [text, edit] = useState(initial.text ?? "");
        const [mocks, store] = useState(initial.mocks ?? {});
        React.useLayoutEffect(() => {
          rememberEditor(editors, scopeKey, { tab, saved, history, active, mocks, text });
        }, [editors, scopeKey, tab, saved, history, active, mocks, text]);
        const clockValue = useClock(mocks.clock?.clock);
        const otherEdits = [...editors.keys()].filter((k) => k !== scopeKey).length;
        const impact = React.useMemo(() => {
          if (local2 || panel !== "diff" || saved.failed || equal(saved.draft, draft)) return null;
          try {
            const rows2 = workspaceSnapshot(localStorage, globalKey);
            return { rows: rows2, risks: workspaceRisks(rows2, saved.draft, draft) };
          } catch {
            return { failed: true, risks: [] };
          }
        }, [local2, panel, saved, draft]);
        useEffect(() => {
          const externalChange = (e) => {
            if (e.key === null || e.key === key || e.key === globalKey || !local2 && panel === "diff" && e.key.startsWith(globalKey + ":")) setConflict(true);
          };
          window.addEventListener("storage", externalChange);
          return () => window.removeEventListener("storage", externalChange);
        }, [key, local2, panel]);
        const [action, choose] = useState("send");
        const [value, pick] = useState("");
        const dirty = !equal(saved.draft, draft) || Boolean(saved.stale?.length);
        function reset(next = tab) {
          if (!equal(saved.draft, draft) && !window.confirm(t("discard"))) return;
          const data = load(keyFor(next));
          switchTab(next);
          setConflict(false);
          baseline(data);
          setHistory(editHistory(data.draft));
          notify(null);
          open("");
          check3([]);
          filter("all");
          scope("check");
          find("");
          pick("");
        }
        const maskInput = useRef(false);
        const transient = Boolean(text || Object.keys(mocks).length);
        const close = () => {
          if (otherEdits || transient || maskInput.current) {
            if (!window.confirm(t("discardAll"))) return;
          } else if (dirty && !window.confirm(t("discard"))) return;
          onClose();
          return true;
        };
        const header = /* @__PURE__ */ React.createElement("div", { className: "pg-line pg-head" }, /* @__PURE__ */ React.createElement("strong", null, t("title")), /* @__PURE__ */ React.createElement("small", null, "0.0.10"), /* @__PURE__ */ React.createElement("b", null, t("notice")), modal && openSettings && /* @__PURE__ */ React.createElement(Button, { onClick: () => {
          if (close()) openSettings();
        } }, t("workSettings")), onClose && /* @__PURE__ */ React.createElement(
          Button,
          {
            "data-pg-close": "",
            onClick: close,
            "aria-label": t("close"),
            "aria-keyshortcuts": modal ? "Escape" : void 0,
            title: modal ? t("exitHint") : t("close")
          },
          modal && /* @__PURE__ */ React.createElement("small", null, t("exitHint")),
          /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true" }, "×")
        ));
        if (saved.failed) return /* @__PURE__ */ React.createElement(React.Fragment, null, header, /* @__PURE__ */ React.createElement("div", { className: "pg-body", role: "alert" }, t("error"), /* @__PURE__ */ React.createElement(Button, { onClick: () => reset() }, t("reload")), /* @__PURE__ */ React.createElement(Button, { onClick: () => {
          if (!window.confirm(t("checkClear"))) return;
          try {
            localStorage.removeItem(saved.failed);
            reset();
          } catch {
            notify("error");
          }
        } }, t("clear"))));
        const parent = local2 ? saved.common : blank();
        const items = resources(parent, draft);
        const effective = (x) => resolve(x, parent, draft);
        const from = (x, layer = draft) => ruleSource(x.id, layer, parent, local2);
        const rows = items.filter((x) => (category === "all" || x.category === category) && (source === "check" || from(x, saved.draft) === source) && nameOf(x, t).toLowerCase().includes(search.trim().toLowerCase()));
        const { current, selected } = visibleSelection(rows, active, checked);
        const item = current || items[0];
        const result = effective(item);
        const rule = draft.rules[item.id] || {};
        const mock = item.id === "clock" ? clockValue : mocks[item.id] ?? (item.kind === "table" ? sampleTable : item.sample || "");
        const changes = resources(parent, saved.draft).concat(items.filter((x) => draft.custom.some((c) => c.id === x.id) && !saved.draft.custom.some((c) => c.id === x.id))).flatMap((x) => {
          const before = saved.draft.rules[x.id] || {}, after = draft.rules[x.id] || {};
          const prefix = nameOf(x, t) + " · ";
          const lines = fields.filter((k) => !equal(before[k], after[k])).map((k) => prefix + t(k) + "   " + format(before[k], t, local2 ? "inherit" : "unset") + " → " + format(after[k], t, local2 ? "inherit" : "unset"));
          if (!items.some((i) => i.id === x.id)) lines.push(prefix + t("remove"));
          else if (draft.custom.some((c) => c.id === x.id) && !saved.draft.custom.some((c) => c.id === x.id)) lines.push(prefix + t("new"));
          return lines;
        });
        if (saved.stale?.length) changes.unshift(t("stale"), ...saved.stale);
        const riskLines = (changes2) => changes2.map(({ item: x, field, from: from2, to, workspaceId }) => {
          const prefix = reviewPrefix(spaces, workspaceId, t("local"));
          if (field === "unreadable") return prefix + t("unreadable");
          const label = nameOf(x, t) + (x.path ? " (" + x.path + ")" : "");
          const detail = field === "overrideLost" ? t("overrideLost") : field === "remove" ? t("riskRemoval") : field === "hard" ? t("riskHard") : t(field) + "   " + format(from2, t) + " → " + format(to, t);
          return prefix + label + " · " + detail;
        });
        const direct = riskLines(expansions(parent, saved.draft, draft));
        const indirect = riskLines(impact?.risks ?? []);
        const riskCount = direct.length + indirect.length;
        function modify(next) {
          try {
            validate(next, parent);
            setHistory(revise(history, "edit", next));
            bump((n) => n + 1);
            notify(null);
          } catch {
            notify("invalid");
          }
        }
        function step(action2) {
          setHistory(revise(history, action2));
          bump((n) => n + 1);
          notify(action2 === "undo" ? "undone" : "redone");
          check3([]);
          if (panel !== "diff" && panel !== "example" && panel !== "mask") open("");
        }
        function clearFilters() {
          filter("all");
          scope("check");
          find("");
          check3([]);
        }
        function preview() {
          open("diff");
          if (panel === "diff") diff.current?.focus();
        }
        function commit() {
          try {
            if (conflict || impact?.failed || !local2 && !impact?.rows) return;
            const next = saveDraft(localStorage, globalKey, key, saved, draft, impact?.rows);
            if (!next) return setConflict(true);
            baseline(next);
            setHistory(editHistory(next.draft));
            notify("saved");
            open("");
          } catch {
            bump((n) => n + 1);
            notify("error");
          }
        }
        function restore(remove) {
          const rules = { ...draft.rules };
          delete rules[item.id];
          modify({ ...draft, rules, custom: remove ? draft.custom.filter((x) => x.id !== item.id) : draft.custom });
          if (remove) {
            check3([]);
            select("workspace");
          }
        }
        function add(e) {
          e.preventDefault();
          try {
            const form = new FormData(e.currentTarget);
            const kind = form.get("kind");
            const entry = { id: "custom-" + crypto.randomUUID(), kind, title: form.get("title").trim(), path: kind === "table" ? "" : form.get("path").trim() };
            const next = { ...draft, custom: [...draft.custom, entry] };
            modify(validate(next, parent));
            select(entry.id);
            filter("custom");
            scope("check");
            find("");
            open("");
          } catch {
            notify("invalid");
          }
        }
        const toggle = (k) => open(panel === k ? "" : k);
        return /* @__PURE__ */ React.createElement(React.Fragment, null, header, /* @__PURE__ */ React.createElement("div", { className: "pg-body" }, local2 && space && /* @__PURE__ */ React.createElement("strong", null, workspaceTitle(space) || space.workspaceId), /* @__PURE__ */ React.createElement("nav", { className: "pg-line" }, ["global", "local", "grants"].map((k) => /* @__PURE__ */ React.createElement(Button, { key: k, active: tab === k, "aria-pressed": tab === k, disabled: !space && k !== "global", onClick: () => tab !== k && reset(k) }, t(k))), tab !== "grants" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", { className: "pg-grow" }), /* @__PURE__ */ React.createElement("small", { role: "status" }, dirty && t("dirty")), /* @__PURE__ */ React.createElement(Button, { disabled: !history.past.length, onClick: () => step("undo") }, t("undo")), /* @__PURE__ */ React.createElement(Button, { disabled: !history.future.length, onClick: () => step("redo") }, t("redo")), /* @__PURE__ */ React.createElement(Button, { disabled: !dirty || conflict, active: dirty, onClick: preview }, t(panel === "diff" ? "diff" : "save")))), otherEdits > 0 && /* @__PURE__ */ React.createElement("div", { className: "pg-box", role: "status" }, t("pendingEditors"), " · ", otherEdits), saved.stale?.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "pg-box", role: "status" }, t("stale"), " · ", saved.stale.length), message && /* @__PURE__ */ React.createElement("div", { role: "status", className: "pg-box" }, t(message), " ", message === "conflict" && /* @__PURE__ */ React.createElement(Button, { onClick: () => reset() }, t("reload"))), tab === "grants" ? !conflict && /* @__PURE__ */ React.createElement(Grants, { ...{ t, items, item, select, result, mock }, space: space.workspaceId, configure: () => reset("local") }) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement(SettingGuide, { t }), /* @__PURE__ */ React.createElement("span", { className: "pg-grow" }), /* @__PURE__ */ React.createElement(Button, { active: panel === "mask", "aria-expanded": panel === "mask", onClick: () => toggle("mask") }, t(panel === "mask" ? "maskClose" : "maskTitle"))), panel === "mask" && /* @__PURE__ */ React.createElement(MaskPanel, { t, hasInput: maskInput, close: () => open("") }), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement(Button, { active: panel === "example", "aria-expanded": panel === "example", onClick: () => toggle("example") }, t("tryDocs")), ["new", "batch", "diff", "transfer"].map((k) => /* @__PURE__ */ React.createElement(Button, { key: k, active: k === panel, onClick: () => toggle(k) }, t(k))), /* @__PURE__ */ React.createElement(Button, { onClick: () => {
          modify({ ...draft, rules: {} });
          open("diff");
        } }, t(local2 ? "resetLocal" : "reset"))), panel === "example" && /* @__PURE__ */ React.createElement(Example, { t, close: () => open("") }), panel === "new" && /* @__PURE__ */ React.createElement("form", { className: "pg-box pg-line", onSubmit: add }, /* @__PURE__ */ React.createElement("input", { name: "title", "aria-label": t("name"), placeholder: t("name"), maxLength: 48, required: true }), /* @__PURE__ */ React.createElement("select", { name: "kind", "aria-label": t("kind") }, ["document", "folder", "table"].map((k) => /* @__PURE__ */ React.createElement("option", { key: k, value: k }, t(k)))), /* @__PURE__ */ React.createElement("input", { name: "path", "aria-label": t("path"), placeholder: t("path"), maxLength: 180 }), /* @__PURE__ */ React.createElement("button", { className: "pg-btn", type: "submit" }, t("new")), /* @__PURE__ */ React.createElement("small", null, t("localOnly"))), panel === "batch" && /* @__PURE__ */ React.createElement("div", { className: "pg-line pg-box" }, t("selected"), " ", selected.length, /* @__PURE__ */ React.createElement(Pick, { t, label: t("action"), options: actions, value: action, set: (v) => {
          choose(v);
          pick("");
        } }), /* @__PURE__ */ React.createElement(Pick, { t, label: t("batch"), empty: t("chooseBatch"), options: [local2 ? "inherit" : "unset", ...choices], value, set: pick }), /* @__PURE__ */ React.createElement(Button, { disabled: !selected.length || !value, onClick: () => {
          const setting = choices.includes(value) ? value : void 0;
          if (action === "send" && setting && items.some((x) => selected.includes(x.id) && (noSendDemo(x.id) || effective(x).hard && setting !== "deny"))) return notify("invalid");
          modify(selected.reduce((d, k) => change(d, k, action, setting), draft));
          check3([]);
          pick("");
          open("diff");
        } }, t("apply"))), panel === "diff" && /* @__PURE__ */ React.createElement("section", { className: "pg-box", tabIndex: -1, ref: diff, "aria-label": t("diff") }, /* @__PURE__ */ React.createElement("strong", null, t("confirmation")), /* @__PURE__ */ React.createElement("pre", null, changes.join("\n") || t("none")), impact?.failed && /* @__PURE__ */ React.createElement("p", { role: "alert" }, t("error")), impact?.rows && /* @__PURE__ */ React.createElement("p", null, t("workspaceCheck"), " · ", impact.rows.length), riskCount > 0 && /* @__PURE__ */ React.createElement("div", { className: "pg-review" }, /* @__PURE__ */ React.createElement("strong", null, t("riskHeading"), " · ", riskCount), " ", /* @__PURE__ */ React.createElement("small", null, t("riskBefore")), direct.length > 0 && /* @__PURE__ */ React.createElement("pre", { tabIndex: 0 }, direct.join("\n")), indirect.length > 0 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("strong", null, t("workspaceImpact")), /* @__PURE__ */ React.createElement("pre", { tabIndex: 0 }, indirect.join("\n"))), !conflict && !impact?.failed && /* @__PURE__ */ React.createElement(
          Review,
          {
            key: revision,
            ...{ t, session, renderFactorySlot, local: local2 },
            subject: local2 ? t("local") + " · " + (workspaceTitle(space) || space.workspaceId) : t("global"),
            allow: commit,
            reject: () => {
              open("");
              notify("riskDenied");
            }
          }
        )), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, !riskCount && /* @__PURE__ */ React.createElement(Button, { disabled: !dirty || conflict || impact?.failed, active: dirty, onClick: commit }, t("saveReview")), /* @__PURE__ */ React.createElement(Button, { onClick: () => reset() }, t("reload")))), panel === "transfer" && /* @__PURE__ */ React.createElement("div", { className: "pg-box" }, /* @__PURE__ */ React.createElement("strong", null, t("importTarget"), " · ", local2 ? t("local") + " · " + (workspaceTitle(space) || space.workspaceId) : t("global")), /* @__PURE__ */ React.createElement("p", null, t("transferHelp")), /* @__PURE__ */ React.createElement("textarea", { rows: 5, value: text, "aria-label": t("copy"), placeholder: t("copy"), maxLength: 65536, onChange: (e) => edit(e.target.value) }), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement(Button, { onClick: () => {
          const output = template(draft);
          if (!text || text === output || window.confirm(t("replaceTemplate"))) edit(output);
        } }, t("export")), /* @__PURE__ */ React.createElement(Button, { onClick: () => {
          try {
            modify(importDraft(text, draft, parent));
            edit("");
            open("diff");
          } catch (error) {
            notify(error.message === "duplicateKey" ? "duplicateTemplate" : "invalid");
          }
        } }, t("import")))), /* @__PURE__ */ React.createElement("div", { className: "pg-line" }, /* @__PURE__ */ React.createElement("input", { value: search, "aria-label": t("search"), placeholder: t("search"), onChange: (e) => {
          find(e.target.value);
          check3([]);
        } }), /* @__PURE__ */ React.createElement(Pick, { t, label: t("all"), value: category, set: (v) => {
          filter(v);
          check3([]);
        }, options: ["all", "file", "sys", "device", "app", "net", "out", "custom"] }), /* @__PURE__ */ React.createElement(Pick, { t, label: t("source"), value: source, set: (v) => {
          scope(v);
          check3([]);
        }, options: ["check", "defaults", "global", ...local2 ? ["local"] : []] }), (category !== "all" || source !== "check" || search) && /* @__PURE__ */ React.createElement(Button, { onClick: clearFilters }, t("clearFilters")), /* @__PURE__ */ React.createElement("small", null, rows.length, " / ", items.length)), source !== "check" && /* @__PURE__ */ React.createElement("small", null, t("filterHint")), /* @__PURE__ */ React.createElement("div", { className: "pg-layout" }, /* @__PURE__ */ React.createElement("div", { className: "pg-scroll", role: "region", "aria-label": t("resource"), tabIndex: 0 }, /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, t("resource")), ["view", ...actions, "source"].map((k) => /* @__PURE__ */ React.createElement("th", { key: k }, t(k))))), /* @__PURE__ */ React.createElement("tbody", null, rows.map((x) => {
          const r = effective(x);
          return /* @__PURE__ */ React.createElement("tr", { key: x.id, "data-selected": x.id === item.id, onClick: () => select(x.id) }, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("label", { onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("input", { "aria-label": nameOf(x, t), type: "checkbox", checked: selected.includes(x.id), onChange: (e) => check3(e.target.checked ? [...selected, x.id] : selected.filter((k) => k !== x.id)) })), /* @__PURE__ */ React.createElement("button", { type: "button", className: "pg-btn pg-name" }, nameOf(x, t))), ["view", ...actions].map((k) => /* @__PURE__ */ React.createElement("td", { key: k, "data-state": r[k] ?? "unset" }, format(r[k], t))), /* @__PURE__ */ React.createElement("td", null, t(from(x))));
        }))), !rows.length && /* @__PURE__ */ React.createElement("p", null, t("empty"))), current && /* @__PURE__ */ React.createElement(
          Editor,
          {
            ...{ t, item, rule, result, mock, local: local2 },
            clockData: mocks.clock,
            parent: resolve(item, parent),
            restore: () => restore(false),
            remove: draft.custom.some((c) => c.id === item.id) ? () => restore(true) : null,
            setMock: (v) => store({ ...mocks, [item.id]: v }),
            patch: (k, v) => modify(change(draft, item.id, k, v)),
            test: space && (local2 || item.category !== "custom" || saved.draft.custom.some((x) => x.id === item.id)) ? () => {
              if (dirty) return notify("unsavedGrant");
              select(item.id);
              reset("grants");
            } : null
          }
        )))));
      }
      function apply(ctx) {
        ctx.effect(() => ctx.locale.register(id, strings));
        const sessions = ctx.sessions.list, spaces = ctx.workspaces.list;
        const watchSession = (fn) => sessions.subscribe(fn);
        const watchSpaces = (fn) => spaces.subscribe(fn);
        const hasReview = registerReview(ctx.slots, reviewSlot, ScopedReview);
        function workForm() {
          try {
            const form = ctx.get?.("configForms")?.get(id);
            return typeof form?.subscribe === "function" && typeof form.getSnapshot === "function" ? form : null;
          } catch {
            return null;
          }
        }
        function Settings({ t, onClose, renderFactorySlot, modal = false }) {
          const editors = useRef(/* @__PURE__ */ new Map()).current;
          const list = useSyncExternalStore(watchSession, () => sessions.getSnapshot());
          const groups = useSyncExternalStore(watchSpaces, () => spaces.getSnapshot());
          const { session, space } = sessionScope(list, groups);
          const scopeKey = JSON.stringify([session, space?.workspaceId]);
          const form = React.useMemo(() => modal ? null : workForm(), [modal]);
          const navigation = modal && ctx.get?.("pluginNavigation");
          const openSettings = typeof navigation?.openBundle === "function" ? () => navigation.openBundle(id) : null;
          const center = /* @__PURE__ */ React.createElement(
            Center,
            {
              key: scopeKey,
              ...{ t, space, onClose, modal, openSettings, session, scopeKey, editors },
              renderFactorySlot: hasReview ? renderFactorySlot : void 0,
              spaces: Array.isArray(groups?.items) ? groups.items : []
            }
          );
          return /* @__PURE__ */ React.createElement("div", { className: "pg-root" }, /* @__PURE__ */ React.createElement("style", null, style_default), !modal && /* @__PURE__ */ React.createElement(Instructions, { t }), !modal && (form ? /* @__PURE__ */ React.createElement(WorkPanel, { t, form, space, loadSaved }) : /* @__PURE__ */ React.createElement("p", null, t("workMissing"))), modal ? center : /* @__PURE__ */ React.createElement("details", { className: "pg-lab" }, /* @__PURE__ */ React.createElement("summary", null, t("lab")), center));
        }
        function Launcher({ t, renderFactorySlot }) {
          const dialog = useRef(null);
          const [opened, open] = useState(false);
          return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
            "button",
            {
              type: "button",
              title: t("title"),
              "aria-label": t("launch"),
              "aria-haspopup": "dialog",
              style: { display: "grid", placeItems: "center", width: 30, height: 30, background: "transparent", color: "inherit", border: 0, cursor: "pointer" },
              onClick: () => {
                open(true);
                dialog.current.showModal();
              }
            },
            /* @__PURE__ */ React.createElement("svg", { width: "19", height: "19", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinejoin: "round", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z" }), /* @__PURE__ */ React.createElement("rect", { x: "9", y: "10", width: "6", height: "6", rx: "1" }), /* @__PURE__ */ React.createElement("path", { d: "M10 10V8a2 2 0 0 1 4 0v2" }))
          ), /* @__PURE__ */ React.createElement(
            "dialog",
            {
              ref: dialog,
              className: "pg-dialog",
              "aria-label": t("title"),
              onClose: () => open(false),
              onCancel: (e) => {
                const button = dialog.current.querySelector("[data-pg-close]");
                if (button) {
                  e.preventDefault();
                  button.click();
                }
              }
            },
            opened && /* @__PURE__ */ React.createElement(Settings, { modal: true, t, renderFactorySlot, onClose: () => dialog.current.close() })
          ));
        }
        registerEntries(ctx.slots, id, Settings, Launcher);
      }
      return { inject: ["slots", "sessions", "workspaces", "locale"], apply };
    }
  });
})();
