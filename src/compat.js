// Older session lists select by ID. Newer lists retain the main view per row.
// Never revive a stale legacy selection while the main view is switching.
export function activeSession(list) {
  if (!list?.byId || (list.phase !== undefined && list.phase !== 'ready')) return null
  const entries = list.byId
  let retained = false, active = null
  for (const [id,row] of Object.entries(entries)) {
    if (!id || row?.id !== id) return null
    if (!Object.hasOwn(row,'retainedBy')) continue
    retained = true
    const count = row.retainedBy?.mainView ?? 0
    if (!Number.isSafeInteger(count) || count < 0) return null
    if (!count) continue
    if (active) return null
    active = row
  }
  if (retained) return active
  const id = list.current
  return typeof id === 'string' && Object.hasOwn(entries,id) ? entries[id] : null
}

export function registerEntries(slots, id, Settings, Launcher) {
  const config = 'plugins.bundle.config', sidebar = 'sidebar.footer.action'
  slots.inject(config, () => slots.register({name:config,key:id,locale:id}, Settings))
  const add = name => slots.register({name,id,locale:id,order:21}, Launcher)
  slots.inject(sidebar, () => add(sidebar))
  slots.inject('settings.action', () => slots.spec?.(sidebar) ? [] : add('settings.action'))
}

export function registerReview(slots, name, component) {
  if (typeof slots.registerFactory !== 'function') return false
  slots.registerFactory({name,scope:'session-maybe'}, component)
  return true
}

// Missing providers on intermediate hosts use the same explicit local decision.
export function renderReview(render, name, props, backup) {
  if (typeof render !== 'function') return backup
  return render(name, props, {fallback:backup}) ?? backup
}

export function workspaceTitle(space) {
  return typeof space?.title === 'string' ? space.title.trim() : ''
}

export function reviewPrefix(spaces, id, fallback) {
  if (id === undefined) return ''
  const row = Array.isArray(spaces) ? spaces.find(space => space?.workspaceId === id) : null
  const title = workspaceTitle(row)
  return (title ? `${title} (${id})` : id || fallback) + ' · '
}
