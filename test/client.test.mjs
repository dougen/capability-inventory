import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const instrumented = source.replace(
  '    return plugin',
  '    return { plugin, testExports: { Dialog, KeyValueRows, ServerEditor, McpManagerCard, InventoryTabs, Switch, ToolDisclosure, ToolListDialog, ToolDialog, GroupSwitch, AgentsDialog, SkillDialog, ItemCard, AuthDialog, CopyDialog, CollectionErrors, useSnapshot, useLocale, api } }',
)
assert.notEqual(instrumented, source)

let activeHooks = null
const codeWindow = {
  confirm: () => true,
  addEventListener() {},
  removeEventListener() {},
}

function createElement(type, props, ...children) {
  return { type, props: props || {}, children }
}

const React = {
  Fragment: Symbol('Fragment'),
  createElement,
  useState(initial) { return activeHooks.useState(initial) },
  useRef(initial) { return activeHooks.useRef(initial) },
  useEffect(effect, deps) { return activeHooks.useEffect(effect, deps) },
  useCallback(callback, deps) { return activeHooks.useMemo(() => callback, deps) },
  useMemo(factory, deps) { return activeHooks.useMemo(factory, deps) },
  useSyncExternalStore(subscribe, getSnapshot) { return getSnapshot() },
}

function createRuntime(component, initialProps) {
  const cells = []
  let props = initialProps
  let tree = null
  let rendering = false
  let dirty = false
  let activeIndex = 0
  let pendingEffects = []

  const hooks = {
    useState(initial) {
      const index = activeIndex++
      if (index >= cells.length) {
        cells.push({ kind: 'state', value: typeof initial === 'function' ? initial() : initial })
      }
      const cell = cells[index]
      return [cell.value, next => {
        const value = typeof next === 'function' ? next(cell.value) : next
        if (Object.is(value, cell.value)) return
        cell.value = value
        dirty = true
        if (!rendering) flush()
      }]
    },
    useRef(initial) {
      const index = activeIndex++
      if (index >= cells.length) cells.push({ kind: 'ref', current: initial })
      return cells[index]
    },
    useEffect(effect, deps) {
      const index = activeIndex++
      if (index >= cells.length) cells.push({ kind: 'effect', deps: undefined, cleanup: undefined })
      const cell = cells[index]
      const changed = deps === undefined || cell.deps === undefined
        || deps.length !== cell.deps.length
        || deps.some((value, i) => !Object.is(value, cell.deps[i]))
      if (changed) {
        cell.deps = deps
        pendingEffects.push({ cell, effect })
      }
    },
    useMemo(factory, deps) {
      const index = activeIndex++
      if (index >= cells.length) cells.push({ kind: 'memo', deps: undefined, value: undefined })
      const cell = cells[index]
      const changed = deps === undefined || cell.deps === undefined
        || deps.length !== cell.deps.length
        || deps.some((value, i) => !Object.is(value, cell.deps[i]))
      if (changed) {
        cell.deps = deps
        cell.value = factory()
      }
      return cell.value
    },
  }

  function renderOnce() {
    activeIndex = 0
    pendingEffects = []
    activeHooks = hooks
    tree = component(props)
    const effects = pendingEffects
    pendingEffects = []
    for (const { cell, effect } of effects) {
      const cleanup = effect()
      cell.cleanup = typeof cleanup === 'function' ? cleanup : undefined
    }
  }

  function flush() {
    if (rendering) return
    rendering = true
    try {
      let iterations = 0
      do {
        dirty = false
        renderOnce()
        if (++iterations > 50) throw new Error('render loop')
      } while (dirty)
    } finally {
      rendering = false
      activeHooks = null
    }
  }

  flush()
  return {
    get tree() { return tree },
    rerender(nextProps) {
      props = nextProps
      flush()
    },
    unmount() {
      for (const cell of cells) {
        if (cell.kind === 'effect') cell.cleanup?.()
      }
    },
  }
}

function loadTestExports() {
  let plugin
  const loaded = new Function('window', instrumented)({
    __ModuleLoader__: {
      load({ factory }) {
        plugin = factory(name => {
          if (name === 'react') return React
          throw new Error(`Unexpected require: ${name}`)
        })
      },
    },
    addEventListener(...args) { return codeWindow.addEventListener(...args) },
    removeEventListener(...args) { return codeWindow.removeEventListener(...args) },
    confirm(...args) { return codeWindow.confirm(...args) },
  })
  assert.equal(loaded, undefined)
  assert.ok(plugin?.testExports)
  return plugin.testExports
}

const {
  Dialog, KeyValueRows, ServerEditor, McpManagerCard, InventoryTabs, Switch, ToolDisclosure, ToolListDialog, ToolDialog, GroupSwitch, AgentsDialog, SkillDialog, ItemCard, AuthDialog, CopyDialog, CollectionErrors, useSnapshot, useLocale, api,
} = loadTestExports()
const labels = new Proxy({}, {
  get: (_target, property) => {
    if (property === 'toolObjectSummary') return count => `toolObjectSummary:${count}`
    if (property === 'toolOneOfSummary') return count => `toolOneOfSummary:${count}`
    if (property === 'toolEnumSeparator') return ' / '
    return String(property)
  },
})

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function okResponse(data) {
  return { ok: true, status: 200, json: async () => ({ ok: true, data }) }
}

async function flushAsync() {
  await new Promise(resolve => setTimeout(resolve, 0))
}

function walk(node, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out)
    return out
  }
  out.push(node)
  for (const child of node.children || []) walk(child, out)
  return out
}

function find(node, predicate) {
  return walk(node).find(predicate)
}

function textContent(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node !== 'object') return String(node)
  if (Array.isArray(node)) return node.map(textContent).join('')
  return (node.children || []).map(textContent).join('')
}

test('KeyValueRows keeps a newly added empty row until its key is entered', () => {
  let latest
  const view = createRuntime(KeyValueRows, {
    label: 'Env',
    value: {},
    onChange: value => { latest = value },
    t: labels,
  })
  try {
    const add = () => find(view.tree, node => node.type === 'button' && node.children.includes('addRow'))
    add().props.onClick()
    let rows = walk(view.tree).filter(node => node.props.className === 'ci-kv-row')
    assert.equal(rows.length, 1)
    assert.deepEqual(latest, {})
    assert.equal(rows[0].children[0].props.value, '')

    rows[0].children[0].props.onChange({ target: { value: 'TOKEN' } })
    assert.deepEqual(latest, { TOKEN: '' })
    rows = walk(view.tree).filter(node => node.props.className === 'ci-kv-row')
    assert.equal(rows.length, 1)
    assert.equal(rows[0].children[0].props.value, 'TOKEN')

    rows[0].children[1].props.onChange({ target: { value: 'secret' } })
    assert.deepEqual(latest, { TOKEN: 'secret' })

    add().props.onClick()
    rows = walk(view.tree).filter(node => node.props.className === 'ci-kv-row')
    assert.equal(rows.length, 2)
    rows[1].children[0].props.onChange({ target: { value: 'OTHER' } })
    rows = walk(view.tree).filter(node => node.props.className === 'ci-kv-row')
    assert.equal(rows[1].children[0].props.value, 'OTHER')
    rows[1].children[1].props.onChange({ target: { value: 'second' } })
    rows = walk(view.tree).filter(node => node.props.className === 'ci-kv-row')
    assert.deepEqual(latest, { TOKEN: 'secret', OTHER: 'second' })

    rows[0].children[2].props.onClick()
    assert.deepEqual(latest, { OTHER: 'second' })
    rows = walk(view.tree).filter(node => node.props.className === 'ci-kv-row')
    assert.equal(rows.length, 1)
    assert.equal(rows[0].children[0].props.value, 'OTHER')
  } finally {
    view.unmount()
  }
})

test('ServerEditor renders non-array args safely and opens non-object entries in Advanced mode', () => {
  const editorProps = entry => ({
    scope: 'project',
    sessionId: 'session-1',
    projectRoot: '/project',
    initial: { name: 'server', entry, revision: 'r1', isNew: false, error: 'invalid config' },
    t: labels,
    onClose() {},
    onDone() {},
  })
  const argsTextarea = tree => find(tree, node =>
    node.type === 'textarea' && String(node.props.className).includes('ci-textarea') && !String(node.props.className).includes('ci-json'))

  for (const [raw, expected] of [['oops', 'oops'], [42, '42'], [{ x: 1 }, '{"x":1}']]) {
    const view = createRuntime(ServerEditor, editorProps({
      transport: 'stdio', command: 'node', args: raw, env: {},
    }))
    try {
      const area = argsTextarea(view.tree)
      assert.ok(area)
      assert.equal(area.props.value, expected)
      assert.equal(area.props['aria-invalid'], true)
    } finally {
      view.unmount()
    }
  }

  const argsView = createRuntime(ServerEditor, editorProps({
    transport: 'stdio', command: 'node', args: 'oops', env: {},
  }))
  try {
    argsTextarea(argsView.tree).props.onChange({ target: { value: 'one\ntwo' } })
    const area = argsTextarea(argsView.tree)
    assert.equal(area.props.value, 'one\ntwo')
    assert.equal(area.props['aria-invalid'], false)
  } finally {
    argsView.unmount()
  }

  for (const raw of [null, 'oops', 42, ['x']]) {
    const view = createRuntime(ServerEditor, editorProps(raw))
    try {
      const jsonArea = find(view.tree, node => node.type === 'textarea' && String(node.props.className).includes('ci-json'))
      assert.ok(jsonArea)
      assert.equal(jsonArea.props.value, JSON.stringify(raw, null, 2))
      const tabs = walk(view.tree).filter(node => node.type === 'button' && node.props.role === 'tab')
      assert.deepEqual(tabs.map(tab => tab.props['aria-selected']), [false, true])
      assert.ok(find(view.tree, node => node.props.className === 'ci-error' && node.props.role === 'alert'))
    } finally {
      view.unmount()
    }
  }
})

test('Global MCP cards disable deletion only for inherited servers', () => {
  const server = inherited => ({
    name: 'base',
    enabled: true,
    valid: true,
    authorized: true,
    status: { code: 'connected' },
    tools: [],
    toolLoading: 'eager',
    inherited,
  })
  const card = entry => createRuntime(McpManagerCard, {
    scope: 'global',
    data: { revision: 1, servers: [entry] },
    t: labels,
    refresh() {},
    inventory: [],
    query: '',
  })

  const inherited = card(server(true))
  try {
    const remove = find(inherited.tree, node => node.type === 'button'
      && node.children.length === 1 && node.children[0] === 'delete')
    assert.ok(remove)
    assert.equal(remove.props.disabled, true)
    assert.equal(remove.props.title, 'inheritedServerHint')
    assert.ok(find(inherited.tree, node => node.props.className === 'ci-inherited-note'
      && node.children.includes('inheritedServer')))
  } finally {
    inherited.unmount()
  }

  const custom = card(server(false))
  try {
    const remove = find(custom.tree, node => node.type === 'button'
      && node.children.length === 1 && node.children[0] === 'delete')
    assert.ok(remove)
    assert.equal(Boolean(remove.props.disabled), false)
    assert.equal(find(custom.tree, node => node.props.className === 'ci-inherited-note'), undefined)
    assert.ok(find(custom.tree, node => node.type === ToolDisclosure && node.props.tools.length === 0))
  } finally {
    custom.unmount()
  }
})

test('MCP manager cards keep operations together above the on-demand badge', () => {
  const server = {
    name: 'base',
    enabled: true,
    valid: true,
    authorized: true,
    status: { code: 'connected' },
    toolLoading: 'on-demand',
    inherited: false,
    revision: 'r1',
  }
  const inventory = [{
    name: 'base',
    tools: [{ name: 'mcp__base__one', description: 'Does one thing.', status: 'visible' }],
  }]
  const view = createRuntime(McpManagerCard, {
    scope: 'global',
    data: { revision: 1, servers: [server] },
    t: labels,
    refresh() {},
    inventory,
    query: '',
  })
  try {
    assert.equal(find(view.tree, node => node.props.className === 'ci-row-footer'), undefined)
    const row = find(view.tree, node => node.type === 'li' && node.props.className === 'ci-item-card ci-project-row')
    assert.ok(row)
    const actions = find(row, node => node.props.className === 'ci-row-actions ci-row-actions-main')
    assert.ok(actions)
    const operations = actions.children.filter(node => node && (typeof node.type === 'function' || node.type === 'button'))
    assert.equal(operations[0].type, ToolDisclosure)
    assert.deepEqual(operations[0].props.tools, inventory[0].tools)
    assert.deepEqual(operations.slice(1).map(node => node.children[0]), ['edit', 'delete'])
    assert.equal(find(actions, node => String(node.props.className).includes('ci-demand-badge')), undefined)

    const meta = find(row, node => node.props.className === 'ci-row-meta')
    assert.ok(meta)
    assert.ok(find(meta, node => node.props.className === 'ci-demand-badge' && node.children.includes('loadingOnDemand')))
    assert.ok(row.children.indexOf(meta) > row.children.indexOf(actions))
    assert.match(source, /\.ci-row-meta\{[^}]*justify-content:flex-end[^}]*margin-top:auto/)
  } finally {
    view.unmount()
  }
})

test('disabled MCP servers still count in MCP tabs and subtabs', () => {
  const server = name => ({
    name, enabled: false, valid: true, authorized: true,
    status: { code: 'disabled' }, tools: [], toolLoading: 'eager',
    inherited: false, rowBased: true, revision: `rev-${name}`,
  })
  const view = createRuntime(InventoryTabs, {
    snapshot: {
      kind: 'session',
      sessionId: 'session-1',
      globalMcp: { revision: 0, servers: [server('dbx'), server('rea')], error: null },
      projectMcp: { revision: 'p1', projectRoot: '/project', servers: [] },
      groups: [{ id: 'mcp', items: [] }],
    },
    t: labels,
    renderGlobalMcp: () => null,
    renderProject: () => null,
    onRefresh() {},
  })
  try {
    const topTabs = walk(view.tree).filter(node => node.type === 'button'
      && String(node.props.className).includes('ci-kind-tab'))
    const mcpTab = topTabs.find(node => walk(node).some(child => child.children.includes('mcpGroup')))
    assert.ok(mcpTab)
    assert.ok(walk(mcpTab).some(node => node.type === 'span' && node.children.includes('2')))
    const switchNode = walk(view.tree).find(node => typeof node.type === 'function'
      && node.type.name === 'GroupSwitch' && node.props.scope === 'mcp')
    assert.ok(switchNode)
    const globalGroup = switchNode.props.groups.find(group => group.id === 'global')
    const projectGroup = switchNode.props.groups.find(group => group.id === 'project')
    assert.equal(globalGroup.count, 2)
    assert.deepEqual(globalGroup.filterNames.sort(), ['dbx', 'rea'])
    assert.equal(projectGroup.count, 0)
    assert.deepEqual(projectGroup.filterNames, [])
  } finally {
    view.unmount()
  }
})

test('project MCP context hides the project path when it repeats the session cwd', () => {
  const textOf = node => typeof node === 'string' ? node : (node?.children || []).map(textOf).join('')
  const render = cwd => createRuntime(McpManagerCard, {
    scope: 'project',
    sessionId: 'session-1',
    cwd,
    data: { revision: 'r1', projectRoot: 'D:\\Projects\\capability-inventory', servers: [] },
    t: labels,
    refresh() {},
    inventory: [],
    query: '',
  })

  const same = render('d:/projects/capability-inventory/')
  try {
    const line = find(same.tree, node => String(node.props?.className || '').includes('ci-project-context'))
    assert.ok(line)
    assert.equal(textOf(line), 'currentProject：capability-inventory')
    assert.equal(line.props.title, 'D:\\Projects\\capability-inventory')
  } finally {
    same.unmount()
  }

  const nested = render('D:\\Projects\\capability-inventory\\packages\\app')
  try {
    const line = find(nested.tree, node => String(node.props?.className || '').includes('ci-project-context'))
    assert.ok(line)
    assert.equal(textOf(line), 'currentProject：capability-inventory · D:\\Projects\\capability-inventory')
  } finally {
    nested.unmount()
  }
})

test('ServerEditor saves non-object JSON from Advanced mode for server-side validation', async () => {
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, body: JSON.parse(options.body) })
    return { ok: true, status: 200, json: async () => ({ ok: true, data: {} }) }
  }
  try {
    let closed = false
    const view = createRuntime(ServerEditor, {
      scope: 'project',
      sessionId: 'session-1',
      projectRoot: '/project',
      initial: { name: 'bad', entry: null, revision: 'r1', isNew: false, error: '' },
      t: labels,
      onClose() { closed = true },
      onDone() {},
    })
    try {
      const form = find(view.tree, node => node.type === 'form')
      await form.props.onSubmit({ preventDefault() {} })
      assert.equal(requests.length, 1)
      assert.deepEqual(requests[0].body, { entry: null, expectedRevision: 'r1' })
      assert.equal(closed, true)
    } finally {
      view.unmount()
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('AgentsDialog clears the editor only after confirmation', async () => {
  const previousFetch = globalThis.fetch
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, data: { content: 'original text' } }),
  })
  try {
    const view = createRuntime(AgentsDialog, {
      basePath: '/agents',
      item: { name: 'AGENTS.md', path: '/project/AGENTS.md' },
      t: labels,
      onClose() {},
      onDone() {},
    })
    try {
      await new Promise(resolve => setTimeout(resolve, 0))
      const content = () => find(view.tree, node =>
        node.type === 'textarea' && String(node.props.className).includes('ci-agent-content'))
      const clearButton = () => find(view.tree, node =>
        node.type === 'button' && node.children.includes('clear'))
      const confirmDialog = () => find(view.tree, node =>
        typeof node.type === 'function' && node.props.title === 'clearConfirmTitle')
      const confirmButton = action => find(confirmDialog(), node =>
        node.type === 'button' && node.children.includes(action))
      assert.equal(content().props.value, 'original text')
      assert.equal(Boolean(clearButton().props.disabled), false)

      clearButton().props.onClick()
      assert.ok(confirmDialog())
      assert.ok(find(confirmDialog(), node => node.children.includes('clearConfirm')))
      assert.equal(content().props.value, 'original text')

      confirmButton('cancel').props.onClick()
      assert.equal(confirmDialog(), undefined)
      assert.equal(content().props.value, 'original text')

      clearButton().props.onClick()
      assert.ok(confirmDialog())
      confirmButton('clearConfirmAction').props.onClick()
      assert.equal(confirmDialog(), undefined)
      assert.equal(content().props.value, '')
      assert.equal(clearButton().props.disabled, true)
    } finally {
      view.unmount()
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('AgentsDialog readOnly mode displays injected content without edit or clear controls', async () => {
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, method: options.method || 'GET' })
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, data: { content: 'injected text' } }),
    }
  }
  try {
    const readUrl = '/global/injection?sourceKind=system-prompt&name=app%3Aweb-surface'
    const view = createRuntime(AgentsDialog, {
      item: { name: 'app:web-surface', path: 'system prompt section' },
      t: labels,
      readOnly: true,
      readUrl,
      onClose() {},
    })
    try {
      await new Promise(resolve => setTimeout(resolve, 0))
      assert.deepEqual(requests, [{ url: `/api/capability-inventory${readUrl}`, method: 'GET' }])
      assert.equal(find(view.tree, node => node.type === 'textarea'), undefined)
      const content = find(view.tree, node =>
        node.type === 'div' && String(node.props.className).includes('ci-agent-readonly'))
      assert.ok(content)
      assert.equal(content.children.join(''), 'injected text')
      for (const action of ['clear', 'undo', 'save']) {
        assert.equal(find(view.tree, node => node.type === 'button' && node.children.includes(action)), undefined)
      }
    } finally {
      view.unmount()
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('Dialog closes on backdrop clicks unless closeOnBackdrop is false', () => {
  let closed = 0
  const dismissible = createRuntime(Dialog, { title: 'Title', onClose() { closed += 1 } })
  try {
    const dialog = dismissible.tree
    assert.equal(dialog.type, 'dialog')
    assert.equal(typeof dialog.props.onClick, 'function')
    dialog.props.onClick({ target: {} })
    assert.equal(closed, 0)
    dialog.props.onCancel({ preventDefault() {} })
    assert.equal(closed, 1)
  } finally {
    dismissible.unmount()
  }
  const persistent = createRuntime(Dialog, { title: 'Title', onClose() { closed += 1 }, closeOnBackdrop: false })
  try {
    const dialog = persistent.tree
    assert.equal(dialog.type, 'dialog')
    assert.equal(dialog.props.onClick, undefined)
    dialog.props.onCancel({ preventDefault() {} })
    assert.equal(closed, 2)
  } finally {
    persistent.unmount()
  }
})

test('MCP tool trigger opens a single-column dialog with full names and descriptions', () => {
  const tools = [
    {
      name: 'mcp__alpha__a_very_long_tool_name_that_must_wrap_instead_of_being_truncated',
      description: 'First line.\nSecond line continues with details.\nThird line is clamped visually.',
    },
    { name: 'mcp__alpha__no_description', description: '' },
  ]
  const view = createRuntime(ToolDisclosure, { tools, t: labels, serverName: 'alpha' })
  try {
    assert.equal(find(view.tree, node => node.type === ToolListDialog), undefined)
    const trigger = find(view.tree, node => node.type === 'button')
    assert.ok(trigger.children.includes('toolList (2)'))
    assert.equal(trigger.props['aria-haspopup'], 'dialog')
    assert.equal(trigger.props.disabled, false)

    trigger.props.onClick()
    const dialog = find(view.tree, node => node.type === ToolListDialog)
    assert.ok(dialog)
    assert.equal(dialog.props.serverName, 'alpha')
    assert.deepEqual(dialog.props.tools, tools)

    const rendered = createRuntime(ToolListDialog, dialog.props)
    const dialogElement = rendered.tree
    rendered.unmount()
    assert.equal(dialogElement.type, Dialog)
    assert.equal(dialogElement.props.title, 'alpha · toolList (2)')
    assert.equal(dialogElement.props.className, 'ci-dialog-tools')

    const list = dialogElement.children[0]
    assert.equal(list.type, 'ul')
    assert.equal(list.props.className, 'ci-tool-list')
    const rows = list.children.flat()
    assert.equal(rows.length, 2)
    const [named, missing] = rows
    assert.equal(named.type, 'li')
    assert.equal(named.children[0].children[0], tools[0].name)
    assert.equal(named.children[1].children[0], tools[0].description)
    assert.equal(missing.children[0].children[0], tools[1].name)
    assert.equal(missing.children[1].children[0], 'noDescription')
    assert.match(missing.children[1].props.className, /ci-tool-desc-empty/)

    dialog.props.onClose()
    assert.equal(find(view.tree, node => node.type === ToolListDialog), undefined)
  } finally {
    view.unmount()
  }

  assert.match(source, /\.ci-tool-name\{[^}]*white-space:normal[^}]*overflow-wrap:anywhere/)
  assert.match(source, /\.ci-tool-desc\{[^}]*-webkit-line-clamp:2[^}]*overflow:hidden/)
  assert.match(source, /\.ci-tool-list\{[^}]*overflow-y:auto/)
  assert.match(source, /\.ci-dialog-tools \.ci-dialog-body\{[^}]*overflow:hidden/)
})

test('MCP tool trigger stays disabled when a server has no tools', () => {
  const view = createRuntime(ToolDisclosure, { tools: [], t: labels, serverName: 'idle' })
  try {
    const trigger = find(view.tree, node => node.type === 'button')
    assert.ok(trigger.children.includes('toolList (0)'))
    assert.equal(trigger.props.disabled, true)
    assert.equal(trigger.props.title, 'noTools')
    trigger.props.onClick()
    assert.equal(find(view.tree, node => node.type === ToolListDialog), undefined)
  } finally {
    view.unmount()
  }
})

test('ToolDialog shows basic information, plain-text description, and top-level parameter constraints', () => {
  const parameters = {
    type: 'object',
    required: ['query', 'tags'],
    properties: {
      query: { type: 'string', description: 'Search text', enum: ['alpha', 'beta'], default: 'alpha' },
      tags: {
        type: 'array',
        description: 'Tags to apply',
        items: {
          type: 'object',
          properties: { nested: { type: 'string', description: 'nested leak', enum: ['leak'] } },
        },
      },
      filters: {
        type: 'object',
        description: 'Filters to apply',
        properties: { a: { type: 'string' }, b: { type: 'number' }, c: { type: 'boolean' } },
      },
      choice: { oneOf: [{ type: 'string' }, { type: 'number' }], description: 'Either form' },
      limit: { type: 'integer', description: 'Maximum results', default: 10, minimum: 1, maximum: 50 },
      marker: { type: 'string', const: 'x', description: 'Fixed marker' },
      noDesc: { type: 'boolean' },
    },
  }
  const description = 'First line with `code` and <b>tags</b>.\nSecond line continues.'
  const item = {
    name: 'inspect',
    status: 'registered',
    statusDetail: '',
    sourceKind: 'builtin',
    source: 'DSH',
    description: `  ${description}  `,
    parameters,
  }
  const view = createRuntime(ToolDialog, { item, t: labels, onClose() {} })
  try {
    const dialog = find(view.tree, node => node.type === Dialog)
    assert.ok(dialog)
    assert.equal(dialog.props.title, 'toolViewTitle：inspect')
    assert.equal(dialog.props.className, 'ci-dialog-tool')
    assert.equal(dialog.props.closeOnBackdrop, false)
    assert.equal(find(view.tree, node => ['button', 'input', 'textarea', 'select'].includes(node.type)), undefined)

    const rows = walk(view.tree).filter(node => node.type === 'div' && node.props.className === 'ci-tool-meta-row')
    assert.equal(rows.length, 4)
    assert.deepEqual(rows.map(row => textContent(row.children[0])), ['toolNameLabel', 'toolCategoryLabel', 'sourceLabel', 'statusLabel'])
    assert.equal(textContent(rows[0].children[1]), 'inspect')
    assert.equal(textContent(rows[1].children[1]), 'toolCategoryBuiltin')
    assert.equal(textContent(rows[2].children[1]), 'toolCategoryBuiltin')
    const badge = find(rows[3], node => typeof node.type === 'function' && node.type.name === 'Badge')
    assert.ok(badge)
    assert.equal(badge.props.code, 'registered')
    assert.equal(badge.props.detail, '')

    const desc = find(view.tree, node => node.type === 'p' && node.props.className === 'ci-tool-description')
    assert.ok(desc)
    assert.equal(desc.children[0], description)
    assert.equal(find(view.tree, node => node.type === 'code' && node.children.includes('code')), undefined)

    const paramNodes = walk(view.tree).filter(node => node.type === 'li' && node.props.className === 'ci-tool-param')
    assert.equal(paramNodes.length, 7)
    const info = name => {
      const node = paramNodes.find(item => textContent(find(item, child => child.props?.className === 'ci-tool-param-name')) === name)
      assert.ok(node, `missing parameter ${name}`)
      const reqNode = find(node, child => String(child.props?.className).includes('ci-tool-param-req'))
      return {
        type: textContent(find(node, child => child.props?.className === 'ci-tool-param-type')),
        desc: textContent(find(node, child => String(child.props?.className).includes('ci-tool-param-desc'))),
        req: textContent(reqNode),
        reqClass: reqNode.props.className,
        constraints: walk(node).filter(child => child.props?.className === 'ci-tool-constraint').map(child => ({
          label: textContent(child.children[0]),
          value: textContent(child.children[1]),
        })),
      }
    }

    const query = info('query')
    assert.equal(query.type, 'string')
    assert.equal(query.desc, 'Search text')
    assert.equal(query.req, 'toolRequired')
    assert.match(query.reqClass, /ci-tool-param-required/)
    assert.deepEqual(query.constraints, [
      { label: 'toolEnumLabel', value: '"alpha" / "beta"' },
      { label: 'toolDefaultLabel', value: '"alpha"' },
    ])
    assert.equal(info('tags').type, 'array<object>')
    assert.equal(info('tags').req, 'toolRequired')
    assert.equal(info('tags').desc, 'Tags to apply')
    assert.deepEqual(info('tags').constraints, [])
    assert.equal(info('filters').type, 'toolObjectSummary:3')
    assert.equal(info('filters').req, 'toolOptional')
    assert.match(info('filters').reqClass, /ci-tool-param-optional/)
    assert.equal(info('choice').type, 'toolOneOfSummary:2')
    assert.equal(info('choice').desc, 'Either form')
    assert.deepEqual(info('limit').constraints, [
      { label: 'toolDefaultLabel', value: '10' },
      { label: 'toolMinimumLabel', value: '1' },
      { label: 'toolMaximumLabel', value: '50' },
    ])
    assert.deepEqual(info('marker').constraints, [{ label: 'toolConstLabel', value: '"x"' }])
    assert.equal(info('noDesc').desc, 'toolNoParamDescription')
    assert.equal(info('noDesc').type, 'boolean')
    assert.doesNotMatch(textContent(view.tree), /nested leak|"leak"/)
  } finally {
    view.unmount()
  }
})

test('ToolDialog explains missing definitions, empty parameters, and unknown plugin sources', () => {
  const orphan = {
    name: 'orphan_tool',
    status: 'disabled',
    statusDetail: '',
    sourceKind: 'plugin',
    source: '',
    enabled: false,
  }
  const orphanView = createRuntime(ToolDialog, { item: orphan, t: labels, onClose() {} })
  try {
    const rows = walk(orphanView.tree).filter(node => node.props?.className === 'ci-tool-meta-row')
    assert.equal(textContent(rows[2].children[1]), 'toolSourceUnknown')
    assert.equal(textContent(rows[1].children[1]), 'toolCategoryPlugin')
    const badge = find(rows[3], node => typeof node.type === 'function' && node.type.name === 'Badge')
    assert.equal(badge.props.code, 'disabled')
    const paragraphs = walk(orphanView.tree).filter(node => node.type === 'p').map(node => ({
      text: textContent(node),
      className: node.props.className,
    }))
    assert.ok(paragraphs.some(item => item.text === 'noDescription' && item.className.includes('ci-tool-detail-empty')))
    assert.ok(paragraphs.some(item => item.text === 'toolParamsUnavailable' && item.className.includes('ci-tool-detail-empty')))
    assert.equal(find(orphanView.tree, node => node.type === 'li' && node.props.className === 'ci-tool-param'), undefined)
  } finally {
    orphanView.unmount()
  }

  const plugin = {
    name: 'timeline_tree',
    status: 'disabled',
    statusDetail: '',
    sourceKind: 'plugin',
    source: '@deepseek-ai/dsh-timeline',
    enabled: false,
    description: '  \n ',
    parameters: { type: 'object', properties: {} },
  }
  const pluginView = createRuntime(ToolDialog, { item: plugin, t: labels, onClose() {} })
  try {
    const rows = walk(pluginView.tree).filter(node => node.props?.className === 'ci-tool-meta-row')
    assert.equal(textContent(rows[1].children[1]), 'toolCategoryPlugin')
    assert.equal(textContent(rows[2].children[1]), '@deepseek-ai/dsh-timeline')
    const paragraphs = walk(pluginView.tree).filter(node => node.type === 'p').map(node => textContent(node))
    assert.ok(paragraphs.includes('noDescription'))
    assert.ok(paragraphs.includes('toolParamsEmpty'))
    assert.equal(find(pluginView.tree, node => node.type === 'ul' && node.props.className === 'ci-tool-params'), undefined)
  } finally {
    pluginView.unmount()
  }
})

test('tool subcategory cards receive the view handler', () => {
  const item = {
    name: 'read',
    status: 'registered',
    statusDetail: '',
    sourceKind: 'builtin',
    source: 'DSH',
    description: 'Read a file.',
    parameters: { type: 'object', properties: {} },
  }
  const viewed = []
  const view = createRuntime(GroupSwitch, {
    scope: 'tools',
    label: 'toolsGroup',
    t: labels,
    query: '',
    onViewTool: value => viewed.push(value),
    groups: [{ id: 'builtin', title: 'basicGroup', count: 1, items: [item], kind: 'tools' }],
  })
  try {
    const card = find(view.tree, node => node.type === ItemCard)
    assert.ok(card)
    assert.equal(typeof card.props.onView, 'function')
    const rendered = createRuntime(ItemCard, card.props)
    try {
      const button = find(rendered.tree, node => node.type === 'button' && node.children.includes('view'))
      assert.ok(button)
      assert.equal(button.props['aria-label'], 'view：read')
      button.props.onClick()
      assert.deepEqual(viewed, [item])
    } finally {
      rendered.unmount()
    }
  } finally {
    view.unmount()
  }
})

test('tool cards across both tool subtabs open, refresh, and close removed tool details', () => {
  const builtin = {
    name: 'read',
    status: 'registered',
    statusDetail: '',
    sourceKind: 'builtin',
    source: 'DSH',
    description: 'Read a file.',
    parameters: { type: 'object', properties: {} },
  }
  const plugin = {
    name: 'timeline_tree',
    status: 'disabled',
    statusDetail: '',
    sourceKind: 'plugin',
    source: '@deepseek-ai/dsh-timeline',
    enabled: false,
    description: 'Start a timeline.',
    parameters: { type: 'object', properties: {} },
  }
  const orphan = {
    name: 'orphan_tool',
    status: 'disabled',
    statusDetail: '',
    sourceKind: 'plugin',
    source: '',
    enabled: false,
  }
  const snapshot = {
    kind: 'global',
    groups: [
      { id: 'tools-builtin', items: [builtin] },
      { id: 'tools-plugin', items: [plugin, orphan] },
    ],
  }
  const props = { snapshot, t: labels, onToggleTool() {}, onToggleSkill() {}, onRefresh() {} }
  const view = createRuntime(InventoryTabs, props)
  try {
    const groupSwitch = find(view.tree, node => typeof node.type === 'function'
      && node.type.name === 'GroupSwitch' && node.props.scope === 'tools')
    assert.ok(groupSwitch)
    assert.equal(typeof groupSwitch.props.onViewTool, 'function')
    assert.deepEqual(groupSwitch.props.groups.map(group => [group.id, group.kind, group.items.length]), [
      ['builtin', 'tools', 1],
      ['plugin', 'tools', 2],
    ])

    for (const item of [builtin, plugin, orphan]) {
      groupSwitch.props.onViewTool(item)
      const dialog = find(view.tree, node => node.type === ToolDialog)
      assert.ok(dialog)
      assert.equal(dialog.props.item, item)
      dialog.props.onClose()
      assert.equal(find(view.tree, node => node.type === ToolDialog), undefined)
    }

    groupSwitch.props.onViewTool(plugin)
    const updated = { ...plugin, status: 'registered', description: 'Updated timeline description.' }
    view.rerender({
      ...props,
      snapshot: {
        ...snapshot,
        groups: [
          { id: 'tools-builtin', items: [builtin] },
          { id: 'tools-plugin', items: [updated, orphan] },
        ],
      },
    })
    const refreshed = find(view.tree, node => node.type === ToolDialog)
    assert.ok(refreshed)
    assert.equal(refreshed.props.item.status, 'registered')
    assert.equal(refreshed.props.item.description, 'Updated timeline description.')
    refreshed.props.onClose()
    assert.equal(find(view.tree, node => node.type === ToolDialog), undefined)

    groupSwitch.props.onViewTool(updated)
    assert.ok(find(view.tree, node => node.type === ToolDialog))
    view.rerender({
      ...props,
      snapshot: {
        ...snapshot,
        groups: [
          { id: 'tools-builtin', items: [builtin] },
          { id: 'tools-plugin', items: [orphan] },
        ],
      },
    })
    assert.equal(find(view.tree, node => node.type === ToolDialog), undefined)
    view.rerender({
      ...props,
      snapshot: {
        ...snapshot,
        groups: [
          { id: 'tools-builtin', items: [builtin] },
          { id: 'tools-plugin', items: [updated, orphan] },
        ],
      },
    })
    assert.equal(find(view.tree, node => node.type === ToolDialog), undefined)
  } finally {
    view.unmount()
  }
})

test('AgentsDialog keeps its editable and readOnly content open on backdrop clicks', async () => {
  const previousFetch = globalThis.fetch
  globalThis.fetch = async () => okResponse({ content: 'content text' })
  try {
    const modes = [
      { basePath: '/agents', item: { name: 'AGENTS.md', path: '/project/AGENTS.md' } },
      {
        item: { name: 'app:web-surface', path: 'system prompt section' },
        readOnly: true,
        readUrl: '/global/injection?sourceKind=system-prompt&name=app%3Aweb-surface',
      },
    ]
    for (const mode of modes) {
      let closed = 0
      const view = createRuntime(AgentsDialog, { ...mode, t: labels, onClose() { closed += 1 } })
      try {
        await new Promise(resolve => setTimeout(resolve, 0))
        const dialog = find(view.tree, node => node.type === Dialog)
        assert.ok(dialog)
        const dialogView = createRuntime(Dialog, dialog.props)
        try {
          assert.equal(dialogView.tree.props.onClick, undefined)
          dialogView.tree.props.onCancel({ preventDefault() {} })
          assert.equal(closed, 1)
        } finally {
          dialogView.unmount()
        }
      } finally {
        view.unmount()
      }
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('AgentsDialog toggles line wrapping for editable and readOnly content', async () => {
  const previousFetch = globalThis.fetch
  globalThis.fetch = async () => okResponse({ content: 'a long single line of content' })
  try {
    const modes = [
      {
        editable: true,
        props: { basePath: '/agents', item: { name: 'AGENTS.md', path: '/project/AGENTS.md' } },
        content: node => node.type === 'textarea',
      },
      {
        editable: false,
        props: {
          item: { name: 'app:web-surface', path: 'system prompt section' },
          readOnly: true,
          readUrl: '/global/injection?sourceKind=system-prompt&name=app%3Aweb-surface',
        },
        content: node => node.type === 'div' && String(node.props.className).includes('ci-agent-readonly'),
      },
    ]
    for (const mode of modes) {
      const view = createRuntime(AgentsDialog, { ...mode.props, t: labels, onClose() {} })
      try {
        await new Promise(resolve => setTimeout(resolve, 0))
        const toggleLabel = () => find(view.tree, node => node.type === 'label' && node.props.className === 'ci-agent-wrap-toggle')
        const checkbox = () => find(toggleLabel(), node => node.type === 'input' && node.props.type === 'checkbox')
        const content = () => find(view.tree, mode.content)
        assert.ok(toggleLabel())
        assert.ok(find(toggleLabel(), node => node.type === 'span' && node.children.includes('wrapLines')))
        assert.equal(checkbox().props.checked, true)
        assert.match(content().props.className, /ci-agent-wrap/)
        if (mode.editable) assert.equal(content().props.wrap, 'soft')

        checkbox().props.onChange({ target: { checked: false } })
        assert.equal(checkbox().props.checked, false)
        assert.doesNotMatch(content().props.className, /ci-agent-wrap/)
        if (mode.editable) assert.equal(content().props.wrap, 'off')

        checkbox().props.onChange({ target: { checked: true } })
        assert.equal(checkbox().props.checked, true)
        assert.match(content().props.className, /ci-agent-wrap/)
        if (mode.editable) assert.equal(content().props.wrap, 'soft')
      } finally {
        view.unmount()
      }
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('ItemCard adds a view action only for cards that provide an onView handler', () => {
  const item = {
    name: 'app:web-surface',
    status: 'active',
    statusDetail: '',
    sourceKind: 'system-prompt',
    source: 'system prompt',
  }
  const viewButton = tree => find(tree, node => node.type === 'button' && node.children.includes('view'))

  const plain = createRuntime(ItemCard, { item, t: labels })
  try {
    assert.equal(viewButton(plain.tree), undefined)
  } finally {
    plain.unmount()
  }

  const viewable = createRuntime(ItemCard, { item, t: labels, onView() {} })
  try {
    assert.ok(viewButton(viewable.tree))
    assert.match(viewable.tree.props.className, /ci-other-card/)
  } finally {
    viewable.unmount()
  }
})

test('ItemCard renders model skills read-only off when the session lacks the skill tool', async () => {
  const item = {
    name: 'runtime-skill',
    status: 'not-injected',
    statusDetail: '',
    sourceKind: 'skill-global',
    source: 'DSH',
    enabled: true,
    toggleScope: 'global',
    modelInvocable: true,
    modelSurfaceAvailable: false,
  }
  const toggles = []
  const view = createRuntime(ItemCard, {
    item,
    t: labels,
    onToggleSkill: (...args) => toggles.push(args),
  })
  try {
    const control = find(view.tree, node => node.type === Switch)
    assert.ok(control)
    assert.equal(control.props.checked, false)
    assert.equal(control.props.disabled, true)
    assert.equal(control.props.title, 'notInjectedSkill')
    await control.props.onClick()
    assert.deepEqual(toggles, [])
    assert.equal(item.enabled, true)
  } finally {
    view.unmount()
  }

  const disabledItem = { ...item, status: 'disabled', enabled: false }
  const disabled = createRuntime(ItemCard, {
    item: disabledItem,
    t: labels,
    onToggleSkill: (...args) => toggles.push(args),
  })
  try {
    const control = find(disabled.tree, node => node.type === Switch)
    assert.equal(control.props.checked, false)
    assert.equal(control.props.disabled, true)
    assert.equal(control.props.title, 'notInjectedSkill')
    await control.props.onClick()
    assert.deepEqual(toggles, [])
    assert.equal(disabledItem.enabled, false)
  } finally {
    disabled.unmount()
  }

  const activeItem = { ...item, status: 'active', modelSurfaceAvailable: true }
  const active = createRuntime(ItemCard, {
    item: activeItem,
    t: labels,
    onToggleSkill: (...args) => toggles.push(args),
  })
  try {
    const control = find(active.tree, node => node.type === Switch)
    assert.equal(control.props.checked, true)
    assert.equal(control.props.disabled, false)
    assert.equal(control.props.title, 'disableSkill')
    await control.props.onClick()
    assert.equal(toggles.length, 1)
    assert.equal(toggles[0][0], activeItem)
    assert.equal(toggles[0][1], false)
  } finally {
    active.unmount()
  }

  const disabledActiveItem = { ...activeItem, status: 'disabled', enabled: false }
  const disabledActive = createRuntime(ItemCard, {
    item: disabledActiveItem,
    t: labels,
    onToggleSkill: (...args) => toggles.push(args),
  })
  try {
    const control = find(disabledActive.tree, node => node.type === Switch)
    assert.equal(control.props.checked, false)
    assert.equal(control.props.disabled, false)
    assert.equal(control.props.title, 'enableSkill')
    await control.props.onClick()
    assert.equal(toggles.length, 2)
    assert.equal(toggles[1][0], disabledActiveItem)
    assert.equal(toggles[1][1], true)
  } finally {
    disabledActive.unmount()
  }
})

test('SkillDialog shows raw file content read-only and loads it by opaque handle', async () => {
  const previousFetch = globalThis.fetch
  const requests = []
  const content = '---\nname: alpha\ndescription: file skill\n---\n\nRaw prompt body.'
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, method: options.method || 'GET' })
    return okResponse({ name: 'alpha', kind: 'file', path: '/skills/alpha/SKILL.md', provider: 'filesystem', source: '/skills/alpha/SKILL.md', content })
  }
  try {
    const view = createRuntime(SkillDialog, {
      item: { name: 'alpha', viewId: 'view-1', viewKind: 'file', source: '/skills/alpha' },
      t: labels,
      onClose() {},
    })
    try {
      await flushAsync()
      assert.deepEqual(requests, [{ url: '/api/capability-inventory/skills/content?id=view-1', method: 'GET' }])
      const dialog = find(view.tree, node => node.type === Dialog)
      assert.ok(dialog)
      assert.equal(dialog.props.title, 'skillViewTitle：alpha')
      assert.equal(dialog.props.closeOnBackdrop, false)
      assert.equal(find(view.tree, node => node.props.className === 'ci-badge ci-warn'), undefined)
      const pathLine = find(view.tree, node => node.type === 'p' && node.props.className === 'ci-agent-path')
      assert.equal(pathLine.children.join(''), '/skills/alpha/SKILL.md')
      assert.equal(find(view.tree, node => node.type === 'textarea'), undefined)
      for (const action of ['clear', 'undo', 'save', 'retry']) {
        assert.equal(find(view.tree, node => node.type === 'button' && node.children.includes(action)), undefined)
      }
      const readOnly = () => find(view.tree, node => node.type === 'div' && String(node.props.className).includes('ci-agent-readonly'))
      assert.equal(readOnly().children.join(''), content)
      assert.match(readOnly().props.className, /ci-agent-wrap/)
      assert.equal(readOnly().props.tabIndex, 0)
      assert.equal(readOnly().props['aria-label'], 'skillContentLabel')

      const checkbox = find(view.tree, node => node.type === 'input' && node.props.type === 'checkbox')
      checkbox.props.onChange({ target: { checked: false } })
      assert.equal(find(view.tree, node => node.type === 'input' && node.props.type === 'checkbox').props.checked, false)
      assert.doesNotMatch(readOnly().props.className, /ci-agent-wrap/)
    } finally {
      view.unmount()
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('SkillDialog distinguishes dynamic and remote provider content and handles empty content', async () => {
  const previousFetch = globalThis.fetch
  const responses = [
    { name: 'runtime-skill', kind: 'dynamic', path: '', provider: 'runtime', source: 'DSH', content: 'Runtime prompt body.' },
    { name: 'remote-skill', kind: 'remote', path: '/remote/skills/remote-skill/SKILL.md', provider: 'filesystem', source: '/remote/skills/remote-skill', content: 'Remote provider body.' },
    { name: 'empty-skill', kind: 'dynamic', path: '', provider: 'runtime', source: 'DSH', content: '' },
  ]
  globalThis.fetch = async () => okResponse(responses.shift())
  try {
    const view = createRuntime(SkillDialog, {
      item: { name: 'runtime-skill', viewId: 'view-2', viewKind: 'dynamic', source: 'DSH' },
      t: labels,
      onClose() {},
    })
    try {
      await flushAsync()
      const badge = find(view.tree, node => node.props.className === 'ci-badge ci-warn')
      assert.ok(badge)
      assert.ok(badge.children.includes('skillDynamicBadge'))
      const pathLine = find(view.tree, node => node.type === 'p' && node.props.className === 'ci-agent-path')
      assert.equal(pathLine.children.join(''), 'DSH')
      const readOnly = find(view.tree, node => node.type === 'div' && String(node.props.className).includes('ci-agent-readonly'))
      assert.equal(readOnly.children.join(''), 'Runtime prompt body.')
    } finally {
      view.unmount()
    }

    const remoteView = createRuntime(SkillDialog, {
      item: { name: 'remote-skill', viewId: 'view-remote', viewKind: 'remote', source: '/remote/skills/remote-skill' },
      t: labels,
      onClose() {},
    })
    try {
      await flushAsync()
      const badge = find(remoteView.tree, node => node.props.className === 'ci-badge ci-warn')
      assert.ok(badge)
      assert.ok(badge.children.includes('skillRemoteBadge'))
      assert.equal(badge.children.includes('skillDynamicBadge'), false)
      const pathLine = find(remoteView.tree, node => node.type === 'p' && node.props.className === 'ci-agent-path')
      assert.equal(pathLine.children.join(''), '/remote/skills/remote-skill/SKILL.md')
      const readOnly = find(remoteView.tree, node => node.type === 'div' && String(node.props.className).includes('ci-agent-readonly'))
      assert.equal(readOnly.children.join(''), 'Remote provider body.')
    } finally {
      remoteView.unmount()
    }

    const emptyView = createRuntime(SkillDialog, {
      item: { name: 'empty-skill', viewId: 'view-3', viewKind: 'dynamic', source: 'DSH' },
      t: labels,
      onClose() {},
    })
    try {
      await flushAsync()
      const empty = find(emptyView.tree, node => node.props.className === 'ci-empty ci-skill-empty')
      assert.ok(empty)
      assert.ok(empty.children.includes('skillContentEmpty'))
      assert.equal(find(emptyView.tree, node => node.type === 'div' && String(node.props.className).includes('ci-agent-readonly')), undefined)
    } finally {
      emptyView.unmount()
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('SkillDialog explains read failures without a retry button and needs a view handle', async () => {
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, method: options.method || 'GET' })
    return {
      ok: false,
      status: 404,
      json: async () => ({ ok: false, error: { code: 'SKILL_READ_FAILED', message: '无法读取 Skill 文件（/skills/missing/SKILL.md）：文件不存在。' } }),
    }
  }
  try {
    const view = createRuntime(SkillDialog, {
      item: { name: 'missing', viewId: 'view-missing', viewKind: 'file', source: '/skills/missing' },
      t: labels,
      onClose() {},
    })
    try {
      await flushAsync()
      assert.equal(requests.length, 1)
      const alert = find(view.tree, node => node.props.className === 'ci-error' && node.props.role === 'alert')
      assert.ok(alert)
      assert.match(alert.children.join(''), /文件不存在/)
      assert.equal(find(view.tree, node => node.type === 'button'), undefined)
      assert.equal(find(view.tree, node => node.type === 'div' && String(node.props.className).includes('ci-agent-readonly')), undefined)
    } finally {
      view.unmount()
    }

    const noHandle = createRuntime(SkillDialog, {
      item: { name: 'stale', source: 'DSH' },
      t: labels,
      onClose() {},
    })
    try {
      await flushAsync()
      assert.equal(requests.length, 1)
      const alert = find(noHandle.tree, node => node.props.className === 'ci-error' && node.props.role === 'alert')
      assert.ok(alert)
      assert.ok(alert.children.includes('skillViewUnavailable'))
    } finally {
      noHandle.unmount()
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('locale selection follows DSH, reaches API requests, and localizes Dialog labels', async () => {
  const previousFetch = globalThis.fetch
  const sentHeaders = []
  globalThis.fetch = async (url, options = {}) => {
    sentHeaders.push(options.headers || {})
    return okResponse({})
  }
  try {
    function LocaleProbe({ ctx }) {
      return { type: 'probe', props: { lang: useLocale(ctx) }, children: [] }
    }
    const zhView = createRuntime(LocaleProbe, {
      ctx: { locale: { subscribe: () => () => {}, getSnapshot: () => ({ active: 'zh-CN' }) } },
    })
    try {
      assert.equal(zhView.tree.props.lang, 'zh')
      await api('/locale-check')
      assert.equal(sentHeaders.at(-1)['x-dsh-locale'], 'zh')
      const dialog = createRuntime(Dialog, { title: '标题', onClose() {} })
      try {
        const close = find(dialog.tree, node => node.type === 'button' && node.props.className === 'ci-icon-btn')
        assert.equal(close.props['aria-label'], '关闭')
      } finally {
        dialog.unmount()
      }
    } finally {
      zhView.unmount()
    }

    for (const active of ['en-US', 'ja', 'fr']) {
      const view = createRuntime(LocaleProbe, {
        ctx: { locale: { subscribe: () => () => {}, getSnapshot: () => ({ active }) } },
      })
      try {
        assert.equal(view.tree.props.lang, 'en')
        await api('/locale-check')
        assert.equal(sentHeaders.at(-1)['x-dsh-locale'], 'en')
        const dialog = createRuntime(Dialog, { title: 'Title', onClose() {} })
        try {
          const close = find(dialog.tree, node => node.type === 'button' && node.props.className === 'ci-icon-btn')
          assert.equal(close.props['aria-label'], 'Close')
        } finally {
          dialog.unmount()
        }
      } finally {
        view.unmount()
      }
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('ServerEditor uses the localized invalid JSON message', () => {
  const view = createRuntime(ServerEditor, {
    scope: 'project',
    sessionId: 'session-1',
    projectRoot: '/project',
    initial: {
      name: 'demo',
      entry: { transport: 'stdio', command: 'node', args: [], env: {}, enabled: true },
      revision: 'r1',
      isNew: false,
      error: '',
    },
    t: labels,
    onClose() {},
    onDone() {},
  })
  try {
    const tabs = () => walk(view.tree).filter(node => node.type === 'button' && node.props.role === 'tab')
    tabs()[1].props.onClick()
    const jsonArea = find(view.tree, node => node.type === 'textarea' && String(node.props.className).includes('ci-json'))
    assert.ok(jsonArea)
    jsonArea.props.onChange({ target: { value: '{' } })
    tabs()[0].props.onClick()
    const alert = find(view.tree, node => node.props.className === 'ci-error' && node.props.role === 'alert')
    assert.ok(alert)
    assert.ok(alert.children.includes('invalidJson'))
  } finally {
    view.unmount()
  }
})

test('project MCP toggle uses the enable-only endpoint with the snapshot revision', async () => {
  const previousFetch = globalThis.fetch
  const requests = []
  let refreshes = 0
  globalThis.fetch = async (url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      body: options.body ? JSON.parse(options.body) : undefined,
    })
    return okResponse({ snapshot: {} })
  }
  try {
    const view = createRuntime(McpManagerCard, {
      scope: 'project',
      sessionId: 'session-1',
      data: {
        revision: 'r1',
        projectRoot: '/project',
        servers: [{
          name: 'pending', enabled: true, valid: true, authorized: false,
          status: { code: 'pending-auth' }, tools: [], toolLoading: 'eager',
        }],
      },
      t: labels,
      refresh() { refreshes += 1 },
      inventory: [],
      query: '',
    })
    try {
      const toggle = find(view.tree, node => node.type === Switch)
      assert.ok(toggle)
      toggle.props.onClick()
      await flushAsync()
      assert.deepEqual(requests, [{
        url: '/api/capability-inventory/session/session-1/project-mcp/toggle/pending',
        method: 'POST',
        body: { enabled: false, expectedRevision: 'r1' },
      }])
      assert.equal(refreshes, 1)
    } finally {
      view.unmount()
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('global MCP snapshot errors are shown and disable adding servers', () => {
  const view = createRuntime(McpManagerCard, {
    scope: 'global',
    data: { revision: 0, servers: [], error: 'settings unavailable' },
    t: labels,
    refresh() {},
    inventory: [],
    query: '',
  })
  try {
    const alert = find(view.tree, node => node.props.role === 'alert' && node.props.className === 'ci-error')
    assert.ok(alert)
    assert.equal(alert.children.join(''), 'settings unavailable')
    const add = find(view.tree, node => node.type === 'button'
      && node.children.some(child => typeof child === 'string' && child.includes('addServer')))
    assert.ok(add)
    assert.equal(add.props.disabled, true)
    assert.equal(find(view.tree, node => node.props.className === 'ci-empty' && node.children.includes('empty')), undefined)
  } finally {
    view.unmount()
  }
})

test('global MCP row cards toggle and delete with the row revision', async () => {
  const previousFetch = globalThis.fetch
  const requests = []
  let refreshes = 0
  codeWindow.confirm = () => true
  globalThis.fetch = async (url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      body: options.body ? JSON.parse(options.body) : undefined,
    })
    return okResponse({ snapshot: {} })
  }
  try {
    const view = createRuntime(McpManagerCard, {
      scope: 'global',
      data: {
        revision: 7,
        servers: [{
          name: 'dbx', enabled: true, valid: true, authorized: true,
          status: { code: 'connected' }, tools: [], toolLoading: 'eager',
          inherited: false, rowBased: true, revision: 'row-rev-1',
        }],
      },
      t: labels,
      refresh() { refreshes += 1 },
      inventory: [],
      query: '',
    })
    try {
      const toggle = find(view.tree, node => node.type === Switch)
      assert.ok(toggle)
      toggle.props.onClick()
      await flushAsync()
      const remove = find(view.tree, node => node.type === 'button' && node.children.includes('delete'))
      assert.ok(remove)
      remove.props.onClick()
      await flushAsync()
      assert.deepEqual(requests, [
        {
          url: '/api/capability-inventory/global-mcp/toggle/dbx',
          method: 'POST',
          body: { enabled: false, expectedRevision: 'row-rev-1' },
        },
        {
          url: '/api/capability-inventory/global-mcp/servers/dbx',
          method: 'DELETE',
          body: { expectedRevision: 'row-rev-1' },
        },
      ])
      assert.equal(refreshes, 2)
    } finally {
      view.unmount()
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('AuthDialog binds authorization to the reviewed version and shows effective cwd and arguments', async () => {
  const previousFetch = globalThis.fetch
  const requests = []
  let done = 0
  let closed = 0
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method || 'GET'
    requests.push({ url, method, body: options.body ? JSON.parse(options.body) : undefined })
    if (method === 'GET') {
      return okResponse({
        name: 'srv',
        summary: {
          transport: 'stdio',
          command: 'node',
          args: ['a b', 'c\nd'],
          cwd: '/project',
          envKeys: ['TOKEN'],
        },
        revision: 'r1',
        fingerprint: 'fp1',
      })
    }
    return okResponse({ snapshot: {} })
  }
  try {
    const view = createRuntime(AuthDialog, {
      sessionId: 'session-1',
      name: 'srv',
      t: labels,
      onClose() { closed += 1 },
      async onDone() { done += 1 },
    })
    try {
      await flushAsync()
      const summaryValue = label => {
        const row = walk(view.tree).find(node => node.props.className === 'ci-summary-row'
          && walk(node).some(child => child.type === 'dt' && child.children.includes(label)))
        assert.ok(row)
        return walk(row).find(child => child.type === 'dd').children.join('')
      }
      assert.equal(summaryValue('authArgs'), JSON.stringify(['a b', 'c\nd']))
      assert.equal(summaryValue('authCwd'), '/project')
      const confirm = find(view.tree, node => node.type === 'button' && node.children.includes('authConfirm'))
      assert.equal(Boolean(confirm.props.disabled), false)
      await confirm.props.onClick()
      assert.deepEqual(requests, [
        {
          url: '/api/capability-inventory/session/session-1/project-mcp/summary/srv',
          method: 'GET',
          body: undefined,
        },
        {
          url: '/api/capability-inventory/session/session-1/project-mcp/authorize/srv',
          method: 'POST',
          body: { expectedRevision: 'r1', expectedFingerprint: 'fp1' },
        },
      ])
      assert.equal(done, 1)
      assert.equal(closed, 1)
    } finally {
      view.unmount()
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('AuthDialog refreshes the summary after an authorization revision conflict', async () => {
  const previousFetch = globalThis.fetch
  const authorizations = []
  let summaryReads = 0
  let done = 0
  let closed = 0
  globalThis.fetch = async (url, options = {}) => {
    if ((options.method || 'GET') === 'GET') {
      summaryReads += 1
      return okResponse({
        name: 'srv',
        summary: {
          transport: 'stdio',
          command: 'node',
          args: [summaryReads === 1 ? 'old.mjs' : 'new.mjs'],
          cwd: '/project',
          envKeys: [],
        },
        revision: `r${summaryReads}`,
        fingerprint: `fp${summaryReads}`,
      })
    }
    authorizations.push(JSON.parse(options.body))
    if (authorizations.length === 1) {
      return {
        ok: false,
        status: 409,
        json: async () => ({ ok: false, error: { code: 'REVISION_CONFLICT', message: '配置已变化' } }),
      }
    }
    return okResponse({ snapshot: {} })
  }
  try {
    const view = createRuntime(AuthDialog, {
      sessionId: 'session-1',
      name: 'srv',
      t: labels,
      onClose() { closed += 1 },
      async onDone() { done += 1 },
    })
    try {
      await flushAsync()
      let confirm = find(view.tree, node => node.type === 'button' && node.children.includes('authConfirm'))
      await confirm.props.onClick()
      assert.deepEqual(authorizations, [{ expectedRevision: 'r1', expectedFingerprint: 'fp1' }])
      assert.equal(summaryReads, 2)
      assert.ok(find(view.tree, node => node.props.className === 'ci-error'
        && node.children.includes('配置已变化')))
      const refreshedArgs = walk(view.tree).find(node => node.props.className === 'ci-summary-row'
        && walk(node).some(child => child.type === 'dt' && child.children.includes('authArgs')))
      assert.equal(walk(refreshedArgs).find(child => child.type === 'dd').children.join(''), JSON.stringify(['new.mjs']))
      confirm = find(view.tree, node => node.type === 'button' && node.children.includes('authConfirm'))
      assert.equal(Boolean(confirm.props.disabled), false)
      await confirm.props.onClick()
      assert.deepEqual(authorizations, [
        { expectedRevision: 'r1', expectedFingerprint: 'fp1' },
        { expectedRevision: 'r2', expectedFingerprint: 'fp2' },
      ])
      assert.equal(done, 1)
      assert.equal(closed, 1)
    } finally {
      view.unmount()
    }
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('closing an async dialog prevents stale completion callbacks', async () => {
  const previousFetch = globalThis.fetch

  const pendingSave = deferred()
  globalThis.fetch = async () => pendingSave.promise
  let editorClosed = 0
  let editorDone = 0
  const editor = createRuntime(ServerEditor, {
    scope: 'project',
    sessionId: 'session-1',
    projectRoot: '/project',
    initial: {
      name: 'server',
      entry: { transport: 'stdio', command: 'node', args: [], env: {} },
      revision: 'r1',
      isNew: false,
      error: '',
    },
    t: labels,
    onClose() { editorClosed += 1 },
    onDone() { editorDone += 1 },
  })
  try {
    const form = find(editor.tree, node => node.type === 'form')
    const saving = form.props.onSubmit({ preventDefault() {} })
    await flushAsync()
    editor.unmount()
    pendingSave.resolve(okResponse({}))
    await saving
    assert.equal(editorClosed, 0)
    assert.equal(editorDone, 0)
  } finally {
    editor.unmount()
  }

  const pendingAuthorize = deferred()
  globalThis.fetch = async (url, options = {}) => (options.method || 'GET') === 'GET'
    ? okResponse({
      name: 'srv',
      summary: { transport: 'stdio', command: 'node', args: [], cwd: '/project', envKeys: [] },
      revision: 'r1',
      fingerprint: 'fp1',
    })
    : pendingAuthorize.promise
  let authClosed = 0
  let authDone = 0
  const auth = createRuntime(AuthDialog, {
    sessionId: 'session-1',
    name: 'srv',
    t: labels,
    onClose() { authClosed += 1 },
    async onDone() { authDone += 1 },
  })
  try {
    await flushAsync()
    const confirm = find(auth.tree, node => node.type === 'button' && node.children.includes('authConfirm'))
    const approving = confirm.props.onClick()
    await flushAsync()
    auth.unmount()
    pendingAuthorize.resolve(okResponse({ snapshot: {} }))
    await approving
    assert.equal(authClosed, 0)
    assert.equal(authDone, 0)
  } finally {
    auth.unmount()
  }

  const pendingCopy = deferred()
  let copied = false
  globalThis.fetch = async (url, options = {}) => {
    if ((options.method || 'GET') === 'GET') {
      return okResponse({ sources: [{ root: '/source', title: 'Source', name: 'srv', canCopy: true }] })
    }
    copied = true
    return pendingCopy.promise
  }
  let copyClosed = 0
  let copyDone = 0
  const copy = createRuntime(CopyDialog, {
    sessionId: 'session-1',
    t: labels,
    onClose() { copyClosed += 1 },
    async onDone() { copyDone += 1 },
  })
  try {
    await flushAsync()
    find(copy.tree, node => node.type === 'input' && node.props.type === 'radio').props.onChange()
    const confirm = find(copy.tree, node => node.type === 'button' && node.children.includes('copyConfirm'))
    const copying = confirm.props.onClick()
    await flushAsync()
    assert.equal(copied, true)
    copy.unmount()
    pendingCopy.resolve(okResponse({}))
    await copying
    assert.equal(copyClosed, 0)
    assert.equal(copyDone, 0)
  } finally {
    copy.unmount()
  }

  const pendingFile = deferred()
  let fileSaved = false
  globalThis.fetch = async (url, options = {}) => {
    if ((options.method || 'GET') === 'GET') return okResponse({ content: 'original text' })
    fileSaved = true
    return pendingFile.promise
  }
  let fileClosed = 0
  let fileDone = 0
  const file = createRuntime(AgentsDialog, {
    basePath: '/session/session-1/agents',
    item: { name: 'AGENTS.md', path: '/project/AGENTS.md' },
    t: labels,
    onClose() { fileClosed += 1 },
    async onDone() { fileDone += 1 },
  })
  try {
    await flushAsync()
    const content = find(file.tree, node => node.type === 'textarea'
      && String(node.props.className).includes('ci-agent-content'))
    content.props.onChange({ target: { value: 'changed text' } })
    const save = find(file.tree, node => node.type === 'button' && node.children.includes('save'))
    const saving = save.props.onClick()
    await flushAsync()
    assert.equal(fileSaved, true)
    file.unmount()
    pendingFile.resolve(okResponse({ content: 'changed text' }))
    await saving
    assert.equal(fileClosed, 0)
    assert.equal(fileDone, 0)
  } finally {
    file.unmount()
    globalThis.fetch = previousFetch
  }
})

test('useSnapshot ignores stale responses after a newer refresh succeeds', async () => {
  const previousFetch = globalThis.fetch
  const pending = [deferred(), deferred(), deferred()]
  let calls = 0
  globalThis.fetch = async () => pending[calls++].promise
  function SnapshotProbe({ path, active = false }) {
    const snapshot = useSnapshot(path, active)
    return {
      type: 'div',
      props: {
        data: snapshot.data,
        error: snapshot.error,
        loading: snapshot.loading,
        refresh: snapshot.refresh,
      },
      children: [],
    }
  }
  const view = createRuntime(SnapshotProbe, { path: '/session/session-1' })
  try {
    assert.equal(calls, 1)
    const olderFailure = view.tree.props.refresh(true)
    const newest = view.tree.props.refresh(true)
    assert.equal(calls, 3)
    pending[2].resolve(okResponse({ version: 'latest' }))
    await newest
    await flushAsync()
    assert.deepEqual(view.tree.props.data, { version: 'latest' })
    assert.equal(view.tree.props.error, '')

    pending[1].reject(new Error('stale failure'))
    await olderFailure
    await flushAsync()
    assert.deepEqual(view.tree.props.data, { version: 'latest' })
    assert.equal(view.tree.props.error, '')

    pending[0].resolve(okResponse({ version: 'stale' }))
    await flushAsync()
    assert.deepEqual(view.tree.props.data, { version: 'latest' })
    assert.equal(view.tree.props.error, '')
  } finally {
    view.unmount()
    globalThis.fetch = previousFetch
  }
})

test('useSnapshot lets a slow response finish across background ticks', async () => {
  const previousFetch = globalThis.fetch
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  const previousSetInterval = globalThis.setInterval
  const previousClearInterval = globalThis.clearInterval
  const pending = [deferred(), deferred()]
  let calls = 0
  let tick
  globalThis.fetch = async () => pending[calls++].promise
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} }
  globalThis.setInterval = callback => { tick = callback; return 1 }
  globalThis.clearInterval = () => {}
  function SnapshotProbe({ path }) {
    const snapshot = useSnapshot(path, true)
    return {
      type: 'div',
      props: {
        data: snapshot.data,
        error: snapshot.error,
        loading: snapshot.loading,
        refresh: snapshot.refresh,
      },
      children: [],
    }
  }
  let view
  try {
    view = createRuntime(SnapshotProbe, { path: '/session/session-1' })
    assert.equal(calls, 1)
    assert.equal(typeof tick, 'function')
    tick()
    assert.equal(calls, 1, 'background tick must not supersede an in-flight request')
    pending[0].resolve(okResponse({ version: 'first' }))
    await flushAsync()
    assert.deepEqual(view.tree.props.data, { version: 'first' })
    assert.equal(view.tree.props.loading, false)

    tick()
    assert.equal(calls, 2)
    tick()
    assert.equal(calls, 2, 'subsequent ticks wait for the second request')
    pending[1].resolve(okResponse({ version: 'second' }))
    await flushAsync()
    assert.deepEqual(view.tree.props.data, { version: 'second' })
    assert.equal(view.tree.props.error, '')
  } finally {
    view?.unmount()
    globalThis.fetch = previousFetch
    globalThis.window = previousWindow
    globalThis.document = previousDocument
    globalThis.setInterval = previousSetInterval
    globalThis.clearInterval = previousClearInterval
  }
})

test('McpManagerCard keeps the latest edit response and releases only its own pending key', async () => {
  const previousFetch = globalThis.fetch
  const pending = { alpha: deferred(), beta: deferred() }
  globalThis.fetch = async url => {
    if (String(url).endsWith('/edit/alpha')) return pending.alpha.promise
    if (String(url).endsWith('/edit/beta')) return pending.beta.promise
    throw new Error(`Unexpected request: ${url}`)
  }
  const server = name => ({
    name, enabled: true, valid: true, authorized: false,
    status: { code: 'pending-auth' }, tools: [], toolLoading: 'eager',
  })
  const view = createRuntime(McpManagerCard, {
    scope: 'project',
    sessionId: 'session-1',
    data: { revision: 'r1', projectRoot: '/project', servers: [server('alpha'), server('beta')] },
    t: labels,
    refresh() {},
    inventory: [],
    query: '',
  })
  const editButtons = () => walk(view.tree).filter(node => node.type === 'button' && node.children.includes('edit'))
  try {
    editButtons()[0].props.onClick()
    editButtons()[1].props.onClick()
    await flushAsync()
    pending.beta.resolve(okResponse({ entry: { transport: 'stdio', command: 'beta' }, revision: 'rb' }))
    await flushAsync()
    let editor = walk(view.tree).find(node => node.type === ServerEditor)
    assert.equal(editor?.props.initial.name, 'beta')
    assert.equal(editButtons()[0].props.disabled, true, 'alpha is still pending after beta finishes')
    assert.equal(editButtons()[1].props.disabled, false)

    pending.alpha.resolve(okResponse({ entry: { transport: 'stdio', command: 'alpha' }, revision: 'ra' }))
    await flushAsync()
    editor = walk(view.tree).find(node => node.type === ServerEditor)
    assert.equal(editor?.props.initial.name, 'beta', 'the older edit response must not replace beta')
    assert.equal(editButtons()[0].props.disabled, false)
  } finally {
    view.unmount()
    globalThis.fetch = previousFetch
  }
})

test('authorized project MCP servers waiting for a session do not offer authorization again', () => {
  const view = createRuntime(McpManagerCard, {
    scope: 'project',
    sessionId: 'session-1',
    data: {
      revision: 'r1',
      projectRoot: '/project',
      servers: [{
        name: 'ready', enabled: true, valid: true, authorized: true,
        status: { code: 'waiting-session' }, tools: [], toolLoading: 'eager',
      }],
    },
    t: labels,
    refresh() {},
    inventory: [],
    query: '',
  })
  try {
    const authorize = find(view.tree, node => node.type === 'button' && node.children.includes('authorizeShort'))
    assert.equal(authorize, undefined)
    assert.ok(find(view.tree, node => node.type === Switch))
  } finally {
    view.unmount()
  }
})

test('CollectionErrors renders each collection failure', () => {
  const view = createRuntime(CollectionErrors, { errors: ['skills down', 'prompt down'] })
  try {
    const alerts = walk(view.tree).filter(node => node.props.role === 'alert' && node.props.className === 'ci-warning')
    assert.deepEqual(alerts.map(node => node.children.join('')), ['skills down', 'prompt down'])
  } finally {
    view.unmount()
  }
})
