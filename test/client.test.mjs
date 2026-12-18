import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const instrumented = source.replace(
  '    return plugin',
  '    return { plugin, testExports: { KeyValueRows, ServerEditor, McpManagerCard, AgentsDialog, ItemCard } }',
)
assert.notEqual(instrumented, source)

let activeHooks = null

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
  })
  assert.equal(loaded, undefined)
  assert.ok(plugin?.testExports)
  return plugin.testExports
}

const { KeyValueRows, ServerEditor, McpManagerCard, AgentsDialog, ItemCard } = loadTestExports()
const labels = new Proxy({}, { get: (_target, property) => String(property) })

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
  } finally {
    custom.unmount()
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
