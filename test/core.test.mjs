import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { dshHomeRoot, fingerprintConfig, projectRootFor, resolveDisplayedPath, stableStringify } from '../src/util.js'
import { TrustStore } from '../src/trust.js'
import { SkillAccess } from '../src/skill-settings.js'
import { GlobalMcpManager, validateGlobalServerEntry } from '../src/global-mcp.js'
import { mapManagedStatus } from '../src/mcp-shared.js'
import {
  deleteProjectServer,
  publicConfigSummary,
  putProjectServer,
  readProjectFile,
  readRawEntryForEdit,
  projectMcpPath,
  setProjectServerEnabled,
  validateServerEntry,
} from '../src/project-file.js'

test('project root is the nearest ancestor with .git', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-root-'))
  try {
    await mkdir(path.join(root, '.git'))
    await mkdir(path.join(root, 'a', 'b'), { recursive: true })
    assert.equal(projectRootFor(path.join(root, 'a', 'b')), root)
    const outside = await mkdtemp(path.join(os.tmpdir(), 'capinv-out-'))
    try {
      assert.equal(projectRootFor(outside), outside)
    } finally {
      await rm(outside, { recursive: true, force: true })
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('displayed instruction paths prefer project candidates and expand only known DSH global files', () => {
  const root = path.join(os.tmpdir(), 'capinv-display-root')
  const projectFile = path.join(root, '~', 'AGENTS.md')
  assert.equal(resolveDisplayedPath('~/AGENTS.md', root, [projectFile]), projectFile)
  assert.equal(resolveDisplayedPath('~/AGENTS.md', root, []), projectFile)
  assert.equal(resolveDisplayedPath('~/.dsh/AGENTS.md', root, []), path.join(os.homedir(), '.dsh', 'AGENTS.md'))
  assert.equal(resolveDisplayedPath('$DSH_HOME/AGENTS.md', root, []), path.join(dshHomeRoot(), 'AGENTS.md'))
  const literalHome = path.join(root, '$DSH_HOME', 'AGENTS.md')
  assert.equal(resolveDisplayedPath('$DSH_HOME/AGENTS.md', root, [literalHome]), literalHome)
})

test('fingerprint ignores enabled and is key-order independent', () => {
  const a = { transport: 'stdio', command: 'node', args: ['x'], env: { B: '2', A: '1' }, enabled: true }
  const b = { env: { A: '1', B: '2' }, args: ['x'], command: 'node', transport: 'stdio', enabled: false }
  assert.equal(fingerprintConfig(a), fingerprintConfig(b))
  assert.equal(stableStringify({ b: 1, a: 2 }), '{"a":2,"b":1}')
  assert.notEqual(fingerprintConfig(a), fingerprintConfig({ ...a, args: ['y'] }))
})

test('trust store keeps all approvals in one profile JSON', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-trust-'))
  try {
    const file = path.join(root, 'data', 'capability-inventory', 'config.json')
    const store = new TrustStore(file)
    await store.approve('/project/a', 'one', 'fp1')
    await store.approve('/project/a', 'two', 'fp2')
    assert.equal(await store.isApproved('/project/a', 'one', 'fp1'), true)
    assert.equal(await store.isApproved('/project/a', 'one', 'other'), false)
    await store.revoke('/project/a', 'one')
    assert.equal(await store.isApproved('/project/a', 'one', 'fp1'), false)
    const parsed = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(parsed.version, 1)
    assert.equal(parsed.approvals.length, 1)
    assert.equal(await store.isApproved('/project/a', 'two', 'fp2'), true)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('trust store ignores malformed approval records instead of failing authorization checks', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-trust-invalid-'))
  try {
    const file = path.join(root, 'data', 'capability-inventory', 'config.json')
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, JSON.stringify({
      version: 1,
      approvals: [
        null,
        'oops',
        { projectRoot: 42, serverName: 'bad-root', fingerprint: 'fp' },
        { projectRoot: '/project/a', serverName: 'missing-fp', fingerprint: '' },
        { projectRoot: '/project/a', serverName: 'one', fingerprint: 'fp1' },
      ],
    }), 'utf8')
    const store = new TrustStore(file)
    assert.equal(await store.isApproved('/project/a', 'one', 'fp1'), true)
    assert.equal(await store.isApproved('/project/a', 'missing-fp', ''), false)
    assert.equal((await store.read()).approvals.length, 1)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('project MCP file validates entries independently and enforces revisions', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-project-'))
  try {
    const ctx = { get: () => undefined }
    const pathToFile = projectMcpPath(root)
    await mkdir(path.dirname(pathToFile), { recursive: true })
    await writeFile(pathToFile, JSON.stringify({
      mcpServers: {
        good: { transport: 'stdio', command: 'node', args: ['server.mjs'], enabled: true },
        bad: { transport: 'stdio', args: 'not-an-array' },
      },
    }), 'utf8')
    const read = await readProjectFile(root, ctx)
    assert.equal(read.fileError, null)
    assert.equal(read.entries.find(e => e.name === 'good').ok, true)
    assert.equal(read.entries.find(e => e.name === 'bad').ok, false)
    const added = await putProjectServer(root, ctx, 'new-one', { transport: 'streamable-http', url: 'http://127.0.0.1:1/mcp', enabled: false }, read.revision)
    assert.ok(added.fingerprint)
    const after = await readProjectFile(root, ctx)
    assert.equal(after.entries.find(e => e.name === 'new-one').enabled, false)
    assert.equal(after.entries.find(e => e.name === 'good').ok, true)
    await assert.rejects(
      () => putProjectServer(root, ctx, 'third', { transport: 'stdio', command: 'node' }, read.revision),
      /已被其他操作修改/,
    )
    const deleted = await deleteProjectServer(root, 'new-one', after.revision)
    assert.ok(deleted.revision)
    const final = await readProjectFile(root, ctx)
    assert.equal(final.entries.some(e => e.name === 'new-one'), false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('project MCP enable toggle preserves the raw entry and enforces revisions', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-toggle-'))
  try {
    const ctx = { get: () => undefined }
    const entry = {
      transport: 'stdio',
      command: 'node',
      args: ['server.mjs'],
      env: { TOKEN: '${credential:SECRET}' },
      enabled: true,
      toolLoading: 'on-demand',
    }
    const added = await putProjectServer(root, ctx, 'toggle-me', entry)
    const disabled = await setProjectServerEnabled(root, ctx, 'toggle-me', false, added.revision)
    assert.equal(disabled.enabled, false)
    assert.ok(disabled.revision)
    const afterDisable = await readProjectFile(root, ctx)
    const disabledEntry = afterDisable.entries.find(item => item.name === 'toggle-me')
    assert.deepEqual(disabledEntry.raw, { ...entry, enabled: false })
    assert.equal(disabledEntry.ok, true)

    const enabled = await setProjectServerEnabled(root, ctx, 'toggle-me', true, disabled.revision)
    assert.equal(enabled.enabled, true)
    const afterEnable = JSON.parse(await readFile(projectMcpPath(root), 'utf8'))
    assert.deepEqual(afterEnable.mcpServers['toggle-me'], entry)

    await assert.rejects(
      () => setProjectServerEnabled(root, ctx, 'toggle-me', false, disabled.revision),
      error => error.code === 'REVISION_CONFLICT',
    )
    await assert.rejects(
      () => setProjectServerEnabled(root, ctx, 'missing', false, enabled.revision),
      error => error.code === 'NOT_FOUND',
    )
    await assert.rejects(
      () => setProjectServerEnabled(root, ctx, 'toggle-me', 'no', enabled.revision),
      error => error.code === 'INVALID_CONFIG',
    )
    await assert.rejects(
      () => setProjectServerEnabled(root, ctx, 'toggle-me', false),
      error => error.code === 'REVISION_CONFLICT',
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('project MCP preserves __proto__ as an own server entry across write, read and delete', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-proto-'))
  try {
    const ctx = { get: () => undefined }
    const entry = { transport: 'stdio', command: 'node', args: ['server.mjs'], enabled: true }
    await putProjectServer(root, ctx, '__proto__', entry)
    const written = JSON.parse(await readFile(projectMcpPath(root), 'utf8'))
    assert.equal(Object.hasOwn(written.mcpServers, '__proto__'), true)
    assert.deepEqual(written.mcpServers['__proto__'], entry)
    assert.equal(Object.getPrototypeOf(written.mcpServers), Object.prototype)

    const edit = await readRawEntryForEdit(root, '__proto__')
    assert.deepEqual(edit.entry, entry)
    await deleteProjectServer(root, '__proto__', edit.revision)
    const after = JSON.parse(await readFile(projectMcpPath(root), 'utf8'))
    assert.equal(Object.hasOwn(after.mcpServers, '__proto__'), false)
    await assert.rejects(() => readRawEntryForEdit(root, '__proto__'), /已不存在/)
    await assert.rejects(() => deleteProjectServer(root, '__proto__'), /已不存在/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('project MCP keeps non-object invalid servers available for editing', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-invalid-entry-'))
  try {
    const ctx = { get: () => undefined }
    const filePath = projectMcpPath(root)
    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, JSON.stringify({
      mcpServers: { text: 'oops', list: ['item'], empty: null, count: 3 },
    }), 'utf8')
    const read = await readProjectFile(root, ctx)
    assert.equal(read.fileError, null)
    for (const entry of read.entries) assert.equal(entry.ok, false)
    for (const [name, raw] of [['text', 'oops'], ['list', ['item']], ['empty', null], ['count', 3]]) {
      const edit = await readRawEntryForEdit(root, name)
      assert.deepEqual(edit.entry, raw)
      assert.ok(edit.revision)
      assert.doesNotThrow(() => publicConfigSummary(edit.entry))
    }
    await assert.rejects(() => readRawEntryForEdit(root, 'missing'), /已不存在/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('per-entry validation rejects invalid names, transports and malformed headers', () => {
  const ctx = { get: () => undefined }
  assert.equal(validateServerEntry(ctx, 'bad name', { transport: 'stdio', command: 'node' }).ok, false)
  assert.equal(validateServerEntry(ctx, 'ok', { transport: 'nope' }).ok, false)
  assert.equal(validateServerEntry(ctx, 'ok', { transport: 'stdio', command: 'node', enabled: 'yes' }).ok, false)
  assert.equal(validateServerEntry(ctx, 'ok', { transport: 'streamable-http', url: 'http://x', headers: { a: 1 } }).ok, false)
  assert.equal(validateServerEntry(ctx, 'ok', { transport: 'stdio', command: 'node', args: ['a'] }).ok, true)
})

test('global skill settings persist in the profile store and keep existing approvals', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-skill-store-'))
  try {
    const file = path.join(root, 'data', 'capability-inventory', 'config.json')
    const store = new TrustStore(file)
    await store.approve('/project/a', 'one', 'fp1')
    await store.setSkillEnabled('grilling', false)
    await store.setSkillEnabled('dsh-doc', false)
    assert.deepEqual(await store.disabledSkills(), ['dsh-doc', 'grilling'])
    await store.setSkillEnabled('grilling', true)
    assert.deepEqual(await store.disabledSkills(), ['dsh-doc'])
    assert.equal(await store.isApproved('/project/a', 'one', 'fp1'), true)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('project skill settings live in the same profile config file', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-skill-project-'))
  try {
    const projectA = path.join(root, 'ProjectA')
    const projectB = path.join(root, 'ProjectB')
    const file = path.join(root, 'data', 'capability-inventory', 'config.json')
    const store = new TrustStore(file)
    assert.deepEqual(await store.projectDisabledSkills(projectA), [])
    await store.setProjectSkillEnabled(projectA, 'one-skill', false)
    await store.setProjectSkillEnabled(projectA, 'another-skill', false)
    await store.setProjectSkillEnabled(projectB, 'other-skill', false)
    assert.deepEqual(await store.projectDisabledSkills(projectA), ['another-skill', 'one-skill'])
    assert.deepEqual(await store.projectDisabledSkills(projectB), ['other-skill'])
    await store.setProjectSkillEnabled(projectA, 'one-skill', true)
    assert.deepEqual(await store.projectDisabledSkills(projectA), ['another-skill'])
    const parsed = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(parsed.version, 1)
    assert.equal(Object.keys(parsed.projectDisabledSkills).length, 2)
    assert.equal(existsSync(path.join(root, '.dsh')), false)
    await writeFile(file, JSON.stringify({ version: 1, approvals: [], projectDisabledSkills: { [projectA]: ['Not Valid'] } }), 'utf8')
    await assert.rejects(() => store.read(), /项目停用 Skill 格式无效/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('SkillAccess hides global and project skills from consumers while inventory keeps raw access', async () => {
  const project = await mkdtemp(path.join(os.tmpdir(), 'capinv-skill-gate-'))
  const outside = await mkdtemp(path.join(os.tmpdir(), 'capinv-skill-outside-'))
  try {
    await mkdir(path.join(project, '.git'))
    await mkdir(path.join(project, 'sub'), { recursive: true })
    await mkdir(path.join(outside, '.git'))
    const skillEntries = [
      { name: 'global-on', source: 'user-agents', path: path.join(project, 'g', 'global-on', 'SKILL.md') },
      { name: 'global-off', source: 'user-agents', path: path.join(project, 'g', 'global-off', 'SKILL.md') },
      { name: 'project-on', source: 'project-agents', path: path.join(project, '.agents', 'skills', 'project-on', 'SKILL.md') },
      { name: 'project-off', source: 'project-agents', path: path.join(project, '.agents', 'skills', 'project-off', 'SKILL.md') },
    ]
    const service = {
      async snapshot() { return { skills: skillEntries, complete: true } },
      async list() { return skillEntries },
      async get(name) { return skillEntries.find(skill => skill.name === name) },
    }
    const trustStore = new TrustStore(path.join(project, 'profile-config.json'))
    await trustStore.setSkillEnabled('global-off', false)
    await trustStore.setProjectSkillEnabled(project, 'project-off', false)
    const access = new SkillAccess({
      get: key => key === 'skills' ? service : undefined,
      logger: { warn() {} },
    }, trustStore)
    assert.equal(access.install(), true)
    try {
      const raw = await access.rawSnapshot()
      assert.equal(raw.skills.length, 4)
      const inside = await service.snapshot({ cwd: path.join(project, 'sub') })
      assert.deepEqual(inside.skills.map(skill => skill.name), ['global-on', 'project-on'])
      const outsideView = await service.snapshot({ cwd: outside })
      assert.deepEqual(outsideView.skills.map(skill => skill.name), ['global-on', 'project-on', 'project-off'])
      assert.deepEqual((await service.list({ cwd: project })).map(skill => skill.name), ['global-on', 'project-on'])
      assert.equal(await service.get('global-off', { cwd: project }), undefined)
      assert.equal(await service.get('project-off', { cwd: project }), undefined)
      assert.equal((await service.get('project-off', { cwd: outside })).name, 'project-off')
    } finally {
      access.dispose()
    }
    assert.equal((await service.snapshot({ cwd: project })).skills.length, 4)
  } finally {
    await rm(project, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})

test('SkillAccess uses unwrapped original methods and cleans up stale wrappers across reloads', async () => {
  class FakeSkills {
    async snapshot() { return { skills: [{ name: 'kept' }, { name: 'off' }], complete: true } }
    async list() { return [{ name: 'kept' }, { name: 'off' }] }
    async get(name) { return (await this.list()).find(skill => skill.name === name) }
  }
  const service = new FakeSkills()
  // Simulates a wrapper left on the instance by a previous plugin lifetime.
  service.snapshot = async () => ({ skills: [], complete: true })
  const proxy = new Proxy(service, {
    get(target, prop) {
      if (prop === Symbol.for('cordis.original')) return target
      const value = Reflect.get(target, prop, target)
      return typeof value === 'function' ? (...args) => value.apply(target, args) : value
    },
  })
  const trustStore = {
    disabledSkills: async () => ['off'],
    setSkillEnabled: async () => {},
  }
  const access = new SkillAccess({
    get: key => key === 'skills' ? proxy : undefined,
    logger: { warn() {} },
  }, trustStore)
  assert.equal(access.install(), true)
  try {
    assert.equal((await access.rawSnapshot()).skills.length, 2)
    assert.deepEqual((await service.snapshot()).skills.map(skill => skill.name), ['kept'])
  } finally {
    access.dispose()
  }
  assert.equal(Object.hasOwn(service, 'snapshot'), false)
  assert.equal((await service.snapshot()).skills.length, 2)
})

function createSettingsHarness({ base = {}, user = {} } = {}) {
  let revision = 0
  let baseServers = structuredClone(base)
  let userServers = structuredClone(user)
  const settings = {
    describe() {
      return [{
        ns: 'mcp-manager',
        revision,
        value: { servers: structuredClone({ ...baseServers, ...userServers }) },
        base: { servers: structuredClone(baseServers) },
        user: { servers: structuredClone(userServers) },
      }]
    },
    async mutate(ns, ops, expected) {
      if (ns !== 'mcp-manager') throw new Error('unexpected namespace')
      if (expected !== undefined && expected !== revision) {
        throw Object.assign(new Error('stale revision'), { name: 'SettingsConflictError' })
      }
      const next = structuredClone(userServers)
      for (const op of ops) {
        if (op.path[0] !== 'servers' || op.path.length !== 2) throw new Error('unexpected path')
        const name = op.path[1]
        if (op.op === 'set') {
          Object.defineProperty(next, name, {
            value: structuredClone(op.value),
            enumerable: true,
            configurable: true,
            writable: true,
          })
        } else {
          if (Object.hasOwn(baseServers, name)) {
            Object.defineProperty(next, name, {
              value: structuredClone(baseServers[name]),
              enumerable: true,
              configurable: true,
              writable: true,
            })
          } else {
            delete next[name]
          }
        }
      }
      userServers = next
      revision += 1
    },
  }
  return {
    settings,
    state: () => ({ revision, base: baseServers, user: userServers }),
  }
}

function globalManagerContext(settings) {
  return {
    get(name) {
      if (name === 'settings') return settings
      if (name === 'mcpManager') return { list: () => [{ name: 'alpha', status: { state: 'connected', toolCount: 1 } }] }
      if (name === 'tools') return { getAll: () => [{ name: 'mcp__alpha__one' }] }
      return undefined
    },
  }
}

test('GlobalMcpManager adds, edits, toggles and deletes through the native settings document', async () => {
  const harness = createSettingsHarness()
  const ctx = {
    ...globalManagerContext(harness.settings),
  }
  const manager = new GlobalMcpManager(ctx)
  const entry = { transport: 'stdio', command: 'node', args: ['server.mjs'], env: {}, enabled: true, toolLoading: 'eager' }
  assert.deepEqual((await manager.snapshot()).servers, [])
  const created = await manager.putServer('alpha', entry, 0)
  assert.equal(created.revision, 1)
  assert.equal(created.servers[0].name, 'alpha')
  assert.equal(created.servers[0].status.code, 'connected')
  assert.deepEqual(created.servers[0].tools, [{ name: 'mcp__alpha__one', status: 'visible' }])
  const edit = await manager.rawEntryForEdit('alpha')
  assert.equal(edit.revision, 1)
  assert.deepEqual(edit.entry, entry)
  const toggled = await manager.putServer('alpha', { ...edit.entry, enabled: false }, edit.revision)
  assert.equal(toggled.revision, 2)
  assert.equal(toggled.servers[0].enabled, false)
  assert.equal(toggled.servers[0].status.code, 'disabled')
  await assert.rejects(() => manager.putServer('alpha', entry, 1), /已被其他操作修改/)
  await assert.rejects(() => manager.putServer('bad', { transport: 'stdio', command: '' }, 2), /非空的 command/)
  const removed = await manager.deleteServer('alpha', 2)
  assert.equal(removed.revision, 3)
  assert.deepEqual(removed.servers, [])
  await assert.rejects(() => manager.deleteServer('missing', 3), /不存在或不可编辑/)
})

test('GlobalMcpManager protects inherited entries from deletion while editing targeted entries', async () => {
  const baseEntry = { transport: 'stdio', command: 'node', args: ['base.mjs'], enabled: true }
  const otherBase = { transport: 'stdio', command: 'node', args: ['other.mjs'], enabled: true }
  const customEntry = { transport: 'stdio', command: 'node', args: ['custom.mjs'], enabled: true }
  const harness = createSettingsHarness({
    base: { builtin: baseEntry, otherBase },
    user: { custom: customEntry },
  })
  const manager = new GlobalMcpManager(globalManagerContext(harness.settings))
  const before = await manager.snapshot()
  assert.equal(before.servers.find(server => server.name === 'builtin').inherited, true)
  assert.equal(before.servers.find(server => server.name === 'custom').inherited, false)
  await assert.rejects(
    () => manager.deleteServer('builtin', before.revision),
    error => error.code === 'INHERITED_SERVER' && /继承配置/.test(error.message),
  )
  assert.equal(harness.state().revision, before.revision)
  assert.equal(Object.hasOwn(harness.state().user, 'builtin'), false)

  const toggled = await manager.putServer('builtin', { ...baseEntry, enabled: false }, before.revision)
  assert.equal(toggled.revision, before.revision + 1)
  assert.deepEqual(Object.keys(harness.state().user).sort(), ['builtin', 'custom'])
  const builtin = toggled.servers.find(server => server.name === 'builtin')
  assert.equal(builtin.enabled, false)
  assert.equal(builtin.inherited, true)

  const removed = await manager.deleteServer('custom', toggled.revision)
  assert.equal(removed.servers.some(server => server.name === 'custom'), false)
  assert.equal(removed.servers.find(server => server.name === 'builtin').enabled, false)

  const withProto = await manager.putServer('__proto__', { transport: 'stdio', command: 'node' }, removed.revision)
  assert.equal(Object.hasOwn(harness.state().user, '__proto__'), true)
  assert.equal(withProto.servers.some(server => server.name === '__proto__'), true)
  const afterProto = await manager.deleteServer('__proto__', withProto.revision)
  assert.equal(Object.hasOwn(harness.state().user, '__proto__'), false)
  assert.equal(afterProto.servers.some(server => server.name === '__proto__'), false)
  await assert.rejects(() => manager.rawEntryForEdit('__proto__'), /不存在或不可编辑/)
})

function createRowEntry({ id, name, config, disabled = false, fiber = true }) {
  const entry = Object.create({
    get disabled() { return this.options.disabled === true },
  })
  entry.id = `include:${id}`
  entry.options = { id, name, config: structuredClone(config), disabled }
  if (fiber) entry.fiber = {}
  return entry
}

function createRowHarness({ rows = [], base = {}, user = {}, switchResult = { application: 'applied' } } = {}) {
  const settingsHarness = createSettingsHarness({ base, user })
  const state = rows.map(row => ({
    entry: createRowEntry({
      id: row.id,
      name: row.name,
      config: row.config,
      disabled: row.disabled === true,
      fiber: row.fiber !== false,
    }),
    inserted: row.inserted !== false,
  }))
  const calls = { editRow: 0, remove: 0, switches: [] }
  const editor = {
    configuration() { return state },
    async editRow(entry, change) {
      calls.editRow += 1
      const row = state.find(item => item.entry === entry)
      if (!row) throw new Error('Configuration entry is no longer available')
      const current = structuredClone(row.entry.options.config ?? {})
      const next = change(current, {})
      row.entry = createRowEntry({
        id: row.entry.options.id,
        name: row.entry.options.name,
        config: next,
        disabled: row.entry.options.disabled === true,
        fiber: Boolean(row.entry.fiber),
      })
    },
    async remove(entry) {
      calls.remove += 1
      const index = state.findIndex(item => item.entry.id === entry.id)
      if (index < 0) throw new Error('Configuration entry is no longer available')
      if (!state[index].inserted) throw new Error(`Configuration entry "${entry.options.id}" is not a row this profile adds`)
      state.splice(index, 1)
    },
  }
  const pluginManager = {
    async setPluginEnabled(entryId, enabled) {
      calls.switches.push({ entryId, enabled })
      const row = state.find(item => item.entry.id === entryId)
      if (!row) throw new Error('unknown plugin')
      if (switchResult.application === 'applied') {
        row.entry = createRowEntry({
          id: row.entry.options.id,
          name: row.entry.options.name,
          config: row.entry.options.config,
          disabled: !enabled,
          fiber: Boolean(row.entry.fiber),
        })
      }
      return switchResult
    },
  }
  return { settings: settingsHarness.settings, state: () => state, calls, editor, pluginManager }
}

function rowGlobalContext(harness, { managerViews = [], tools = [] } = {}) {
  return {
    get(name) {
      if (name === 'settings') return harness.settings
      if (name === 'configEditor') return harness.editor
      if (name === 'pluginManager') return harness.pluginManager
      if (name === 'mcpManager') return { list: () => managerViews }
      if (name === 'tools') return { getAll: () => tools }
      return undefined
    },
  }
}

test('GlobalMcpManager lists and manages MCP rows declared in the profile composition', async () => {
  const harness = createRowHarness({
    rows: [
      {
        id: 'mcp-dbx',
        name: '@deepseek-ai/dsh-mcp-client',
        config: { serverName: 'dbx', transport: 'stdio', command: 'node', args: ['dbx.mjs'], toolLoading: 'on-demand' },
      },
      {
        id: 'mcp-server-remote',
        name: '@deepseek-ai/dsh-mcp-manager/server',
        config: { serverName: 'remote', transport: 'streamable-http', url: 'https://example.test/mcp' },
      },
      {
        id: 'mcp-bundled',
        name: '@deepseek-ai/dsh-mcp-client',
        config: { serverName: 'bundled', transport: 'stdio', command: 'node' },
        inserted: false,
        disabled: true,
      },
      {
        id: 'mcp-pending',
        name: '@deepseek-ai/dsh-mcp-client',
        config: { serverName: 'pending', transport: 'stdio', command: 'node' },
      },
    ],
    base: { inherited: { transport: 'stdio', command: 'node', enabled: true } },
    user: { managed: { transport: 'stdio', command: 'node', enabled: true } },
  })
  const ctx = rowGlobalContext(harness, {
    managerViews: [
      { name: 'remote', configured: true, status: { state: 'connected', toolCount: 1 } },
      { name: 'managed', configured: true, status: { state: 'connecting' } },
      { name: 'inherited', configured: true, status: { state: 'failed', lastError: 'boom' } },
    ],
    tools: [
      { name: 'mcp__dbx__load_tools' },
      { name: 'mcp__dbx__query' },
      { name: 'mcp__remote__ping' },
      { name: 'mcp__managed__one' },
    ],
  })
  const manager = new GlobalMcpManager(ctx)
  const snapshot = await manager.snapshot()
  const byName = name => snapshot.servers.find(server => server.name === name)
  assert.deepEqual(snapshot.servers.map(server => server.name).sort(), ['bundled', 'dbx', 'inherited', 'managed', 'pending', 'remote'])
  assert.equal(byName('dbx').rowBased, true)
  assert.equal(byName('dbx').status.code, 'connected')
  assert.equal(byName('dbx').toolLoading, 'on-demand')
  assert.equal(byName('dbx').enabled, true)
  assert.equal(byName('dbx').inherited, false)
  assert.deepEqual(byName('dbx').tools.map(tool => tool.name), ['mcp__dbx__load_tools', 'mcp__dbx__query'])
  assert.ok(byName('dbx').tools.every(tool => tool.status === 'visible'))
  assert.equal(typeof byName('dbx').revision, 'string')
  assert.equal(byName('remote').status.code, 'connected')
  assert.equal(byName('remote').rowBased, true)
  assert.equal(byName('bundled').enabled, false)
  assert.equal(byName('bundled').status.code, 'disabled')
  assert.equal(byName('bundled').inherited, true)
  assert.equal(byName('pending').status.code, 'unknown')
  assert.equal(byName('pending').tools.length, 0)
  assert.equal(byName('managed').rowBased, false)
  assert.equal(byName('managed').status.code, 'connecting')
  assert.equal(byName('managed').revision, snapshot.revision)

  const edit = await manager.rawEntryForEdit('dbx')
  assert.equal(edit.rowBased, true)
  assert.equal(edit.revision, byName('dbx').revision)
  assert.deepEqual(edit.entry, {
    transport: 'stdio', command: 'node', args: ['dbx.mjs'], toolLoading: 'on-demand', enabled: true,
  })
  const bundledEdit = await manager.rawEntryForEdit('bundled')
  assert.equal(bundledEdit.entry.enabled, false)

  const updated = await manager.putServer('dbx', { ...edit.entry, args: ['dbx-next.mjs'] }, edit.revision)
  const dbx = updated.servers.find(server => server.name === 'dbx')
  assert.deepEqual(harness.state().find(row => row.entry.options.id === 'mcp-dbx').entry.options.config, {
    serverName: 'dbx', transport: 'stdio', command: 'node', args: ['dbx-next.mjs'], toolLoading: 'on-demand',
  })
  assert.equal(dbx.enabled, true)
  assert.equal(harness.calls.switches.length, 0)
  await assert.rejects(() => manager.putServer('dbx', edit.entry, edit.revision), /已被其他操作修改/)
  await assert.rejects(() => manager.putServer('dbx', { transport: 'stdio', command: '' }, dbx.revision), /非空的 command/)
  assert.equal(harness.calls.editRow, 1)

  const disabled = await manager.toggleServer('dbx', false, dbx.revision)
  assert.deepEqual(harness.calls.switches, [{ entryId: 'include:mcp-dbx', enabled: false }])
  assert.equal(disabled.servers.find(server => server.name === 'dbx').enabled, false)
  assert.equal(disabled.servers.find(server => server.name === 'dbx').status.code, 'disabled')
  await assert.rejects(() => manager.toggleServer('dbx', true, dbx.revision), /已被其他操作修改/)
  await assert.rejects(() => manager.deleteServer('bundled', disabled.revision), error => error.code === 'INHERITED_SERVER')
  const enabled = await manager.toggleServer('dbx', true, disabled.servers.find(server => server.name === 'dbx').revision)
  assert.equal(enabled.servers.find(server => server.name === 'dbx').enabled, true)
  assert.equal(harness.calls.switches.at(-1).enabled, true)

  const afterDelete = await manager.deleteServer('dbx', enabled.servers.find(server => server.name === 'dbx').revision)
  assert.equal(afterDelete.servers.some(server => server.name === 'dbx'), false)
  assert.equal(harness.state().some(row => row.entry.options.id === 'mcp-dbx'), false)
  assert.equal(harness.calls.remove, 1)
  await assert.rejects(() => manager.rawEntryForEdit('dbx'), /不存在或不可编辑/)
})

test('managed MCP status maps reconnecting to connecting', () => {
  assert.equal(mapManagedStatus({ state: 'reconnecting', attempt: 1 }), 'connecting')
  assert.equal(mapManagedStatus({ state: 'connecting', attempt: 0 }), 'connecting')
  assert.equal(mapManagedStatus({ state: 'failed', reason: 'gave-up' }), 'failed')
})

test('global and project validation share common rules with their own OAuth policy', () => {
  const ctx = { get: () => undefined }
  assert.equal(validateGlobalServerEntry(ctx, 'ok', { transport: 'stdio', command: 'node', enabled: false }).ok, true)
  assert.equal(validateGlobalServerEntry(ctx, 'ok', { transport: 'stdio', command: 'node', oauth: {} }).ok, false)
  assert.equal(validateGlobalServerEntry(ctx, 'ok', { transport: 'streamable-http', url: 'http://x', oauth: {} }).ok, true)
  assert.equal(validateServerEntry(ctx, 'ok', { transport: 'streamable-http', url: 'http://x', oauth: {} }).ok, false)
  assert.equal(validateServerEntry(ctx, 'ok', { transport: 'stdio', command: 'node', cwd: 42 }).ok, false)
})

test('GlobalMcpManager keeps row enablement in sync and surfaces switch failures', async () => {
  const harness = createRowHarness({
    rows: [{
      id: 'mcp-dbx',
      name: '@deepseek-ai/dsh-mcp-client',
      config: { serverName: 'dbx', transport: 'stdio', command: 'node', args: ['dbx.mjs'] },
      disabled: true,
      fiber: false,
    }],
  })
  const manager = new GlobalMcpManager(rowGlobalContext(harness))
  const edit = await manager.rawEntryForEdit('dbx')
  assert.equal(edit.entry.enabled, false)
  const snapshot = await manager.snapshot()
  assert.equal(snapshot.servers[0].enabled, false)
  assert.equal(snapshot.servers[0].status.code, 'disabled')

  const enabled = await manager.putServer('dbx', { ...edit.entry, enabled: true, args: ['next.mjs'] }, edit.revision)
  assert.deepEqual(harness.calls.switches, [{ entryId: 'include:mcp-dbx', enabled: true }])
  assert.deepEqual(harness.state()[0].entry.options.config, {
    serverName: 'dbx', transport: 'stdio', command: 'node', args: ['next.mjs'],
  })
  assert.equal(enabled.servers[0].enabled, true)

  const failing = new GlobalMcpManager(rowGlobalContext(createRowHarness({
    rows: [{ id: 'mcp-dbx', name: '@deepseek-ai/dsh-mcp-client', config: { serverName: 'dbx', transport: 'stdio', command: 'node' } }],
    switchResult: { application: 'failed', error: { code: 'plugin-refused', diagnostic: 'startup failed' } },
  })))
  const failingSnapshot = await failing.snapshot()
  await assert.rejects(
    () => failing.toggleServer('dbx', false, failingSnapshot.servers[0].revision),
    error => error.code === 'ROW_TOGGLE_FAILED' && /startup failed/.test(error.message),
  )

  const missingManager = createRowHarness({
    rows: [{ id: 'mcp-dbx', name: '@deepseek-ai/dsh-mcp-client', config: { serverName: 'dbx', transport: 'stdio', command: 'node' } }],
  })
  const context = rowGlobalContext(missingManager)
  const withoutPlugins = new GlobalMcpManager({
    get(name) {
      if (name === 'pluginManager') return undefined
      return context.get(name)
    },
  })
  const current = await withoutPlugins.snapshot()
  await assert.rejects(
    () => withoutPlugins.toggleServer('dbx', false, current.servers[0].revision),
    error => error.code === 'ROW_MANAGER_UNAVAILABLE',
  )
})

test('GlobalMcpManager toggles settings-managed servers through the native settings document', async () => {
  const harness = createSettingsHarness({
    user: { alpha: { transport: 'stdio', command: 'node', args: ['one.mjs'], enabled: true, toolLoading: 'eager' } },
  })
  const manager = new GlobalMcpManager(globalManagerContext(harness.settings))
  const before = await manager.snapshot()
  const toggled = await manager.toggleServer('alpha', false, before.revision)
  assert.equal(toggled.revision, before.revision + 1)
  assert.equal(toggled.servers[0].enabled, false)
  assert.equal(harness.state().user.alpha.args[0], 'one.mjs')
  await assert.rejects(() => manager.toggleServer('alpha', true, before.revision), /已被其他操作修改/)
  await assert.rejects(() => manager.toggleServer('missing', true, toggled.revision), /不存在或不可编辑/)
})
