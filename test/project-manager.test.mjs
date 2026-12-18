import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TrustStore } from '../src/trust.js'
import { ProjectMcpManager } from '../src/project-manager.js'
import { fingerprintConfig } from '../src/util.js'

const fixture = fileURLToPath(new URL('./fixtures/mcp-server.mjs', import.meta.url))

function fakeAgent(cwd) {
  const registered = []
  const restrictions = []
  const sections = []
  const session = { header: { cwd } }
  return {
    session,
    registered,
    restrictions,
    sections,
    ctx: {
      tools: {
        register(def) {
          const entry = { def, disposed: false }
          registered.push(entry)
          return () => { entry.disposed = true }
        },
        restrict(rule) {
          const entry = { rule, disposed: false }
          restrictions.push(entry)
          return () => { entry.disposed = true }
        },
      },
      systemPrompt: {
        getSectionOrder: () => 3100,
        section(definition) {
          const entry = { definition, disposed: false }
          sections.push(entry)
          return () => { entry.disposed = true }
        },
      },
    },
  }
}

function fakeCtx(agents, hostTools, extraServices = {}) {
  const services = {
    agents: { list: () => agents },
    workingDirectory: { get: session => session.cwd ?? session.header?.cwd },
    tools: { getAll: () => hostTools },
    ...extraServices,
  }
  return {
    logger: { warn() {} },
    get: name => services[name],
    on: () => () => {},
  }
}

async function waitUntil(fn, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await fn()) return true
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  return false
}

test('project MCP tools and instructions are scoped to matching agents and shared per project', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-manager-'))
  const projectA = path.join(root, 'project-a')
  const projectB = path.join(root, 'project-b')
  try {
    await mkdir(path.join(projectA, '.git'), { recursive: true })
    await mkdir(path.join(projectB, '.git'), { recursive: true })
    const entry = {
      transport: 'stdio',
      command: process.execPath,
      args: [fixture],
      env: {},
      enabled: true,
    }
    await mkdir(path.join(projectA, '.dsh'), { recursive: true })
    await writeFile(path.join(projectA, '.dsh', 'mcp.json'), JSON.stringify({ mcpServers: { fixture: entry } }), 'utf8')
    const store = new TrustStore(path.join(root, 'profile', 'data', 'capability-inventory', 'config.json'))
    await store.approve(projectA, 'fixture', fingerprintConfig(entry))
    const a = fakeAgent(projectA)
    const b = fakeAgent(projectB)
    const hostTools = [
      { name: 'read' },
      { name: 'mcp__fixture__global_echo' },
      { name: 'mcp__other__remote' },
    ]
    const ctx = fakeCtx([a, b], hostTools)
    const manager = new ProjectMcpManager(ctx, { trustStore: store, notify() {} })
    manager.attach()
    manager.ensureProject(projectA)
    manager.ensureProject(projectB)
    try {
      await manager.refreshProject(projectA)
      const connected = await waitUntil(() => manager.connectionFor(projectA, 'fixture')?.status.state === 'connected')
      assert.equal(connected, true, 'fixture MCP server should connect')
      await manager.syncAgents()
      const visibleA = a.registered.filter(entry => !entry.disposed).map(entry => entry.def.name).sort()
      assert.deepEqual(visibleA, ['mcp__fixture__echo_tool', 'mcp__fixture__env_tool'])
      assert.equal(b.registered.length, 0, 'project B must not receive project A tools')
      const activeARules = a.restrictions.filter(entry => !entry.disposed)
      assert.ok(activeARules.some(entry => entry.rule.deny?.includes('mcp__fixture__global_echo')),
        'matching agent must have overridden global MCP tools denied')
      assert.equal(b.restrictions.length, 0, 'project B keeps its inherited global MCP tools')
      const aSection = a.sections.find(entry => !entry.disposed)?.definition
      assert.ok(aSection)
      assert.match(aSection.text(), /Project fixture instructions/)
      assert.equal(b.sections.length, 0, 'instructions must not leak to a different project')

      const echo = a.registered.find(entry => entry.def.name === 'mcp__fixture__echo_tool').def
      const raw = await echo.execute({ text: 'hello' }, { signal: new AbortController().signal })
      assert.equal(raw.content[0].text, 'PROJECT_FIXTURE:hello')
      const rendered = echo.output.render({}, raw)
      assert.equal(rendered[0].text, 'PROJECT_FIXTURE:hello')

      // One connection is shared by every agent in project A.
      const shared = manager.connectionFor(projectA, 'fixture')
      await manager.syncAgents()
      assert.equal(manager.connectionFor(projectA, 'fixture'), shared)

      // An external config change stops the old connection and needs authorization again.
      const changed = { ...entry, env: { FIXTURE_MARKER: 'outside-ui' } }
      await writeFile(path.join(projectA, '.dsh', 'mcp.json'), JSON.stringify({ mcpServers: { fixture: changed } }), 'utf8')
      await manager.refreshProject(projectA)
      assert.equal(manager.connectionFor(projectA, 'fixture'), undefined)
      const snap = await manager.snapshot(projectA)
      assert.equal(snap.servers[0].status.code, 'pending-auth')
      assert.equal(a.registered.filter(entry => !entry.disposed).length, 0)
      assert.equal(a.sections.filter(entry => !entry.disposed).length, 0)

      // On-demand loading exposes only the loader first, then the requested tool.
      const onDemand = { ...changed, toolLoading: 'on-demand' }
      await writeFile(path.join(projectA, '.dsh', 'mcp.json'), JSON.stringify({ mcpServers: { fixture: onDemand } }), 'utf8')
      await store.approve(projectA, 'fixture', fingerprintConfig(onDemand))
      await manager.refreshProject(projectA)
      assert.equal(await waitUntil(() => manager.connectionFor(projectA, 'fixture')?.status.state === 'connected'), true)
      await manager.syncAgents()
      let active = a.registered.filter(entry => !entry.disposed).map(entry => entry.def)
      assert.deepEqual(active.map(def => def.name), ['mcp__fixture__load_tools'])
      const loaded = await active[0].execute({ tools: ['echo_tool'] }, {})
      assert.match(loaded, /Loaded: echo_tool/)
      active = a.registered.filter(entry => !entry.disposed).map(entry => entry.def)
      assert.deepEqual(active.map(def => def.name).sort(), ['mcp__fixture__echo_tool', 'mcp__fixture__load_tools'])
      assert.equal(a.registered.filter(entry => !entry.disposed).length, 2)
      assert.equal(b.registered.length, 0)
    } finally {
      await manager.dispose()
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('project MCP copy lists configured servers from other projects and copies the chosen source', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-copy-'))
  const projectA = path.join(root, 'project-a')
  const projectB = path.join(root, 'project-b')
  const projectC = path.join(root, 'project-c')
  try {
    for (const project of [projectA, projectB, projectC]) {
      await mkdir(path.join(project, '.git'), { recursive: true })
    }
    const entry = {
      transport: 'stdio',
      command: process.execPath,
      args: [fixture],
      env: { FIXTURE_MARKER: 'copied' },
      enabled: true,
      toolLoading: 'eager',
    }
    await mkdir(path.join(projectA, '.dsh'), { recursive: true })
    await writeFile(path.join(projectA, '.dsh', 'mcp.json'), JSON.stringify({ mcpServers: { fixture: entry } }), 'utf8')
    await mkdir(path.join(projectC, '.dsh'), { recursive: true })
    await writeFile(path.join(projectC, '.dsh', 'mcp.json'), JSON.stringify({ mcpServers: { fixture: { ...entry, args: ['other.mjs'] } } }), 'utf8')
    const store = new TrustStore(path.join(root, 'profile', 'data', 'capability-inventory', 'config.json'))
    const workspaces = [
      { path: projectA, title: 'Project A' },
      { path: projectB, title: 'Project B' },
      { path: projectC, title: 'Project C' },
    ]
    const ctx = fakeCtx([], [], { workspaceRegistry: { list: () => workspaces } })
    const manager = new ProjectMcpManager(ctx, { trustStore: store, notify() {} })
    manager.attach()
    try {
      const sources = await manager.copySources(projectB)
      assert.deepEqual(sources.sources.map(source => source.title), ['Project A', 'Project C'])
      assert.equal(sources.sources.every(source => source.name === 'fixture' && source.canCopy), true)

      const copied = await manager.copyServerFrom(projectB, projectA, 'fixture')
      assert.equal(copied.source.root, projectA)
      const targetFile = JSON.parse(await readFile(path.join(projectB, '.dsh', 'mcp.json'), 'utf8'))
      assert.deepEqual(targetFile.mcpServers.fixture, entry)
      assert.equal(await store.isApproved(projectB, 'fixture', fingerprintConfig(entry)), true)
      const after = await manager.copySources(projectB)
      assert.equal(after.sources.every(source => source.conflict && !source.canCopy), true)
      assert.equal(after.sources.some(source => source.root === projectB), false)

      await assert.rejects(() => manager.copyServerFrom(projectB, projectA, 'fixture'), /已存在同名 server/)
      await assert.rejects(() => manager.copyServerFrom(projectA, projectA, 'fixture'), /来源项目不可用或与当前项目相同/)
      await assert.rejects(() => manager.copyServerFrom(projectB, projectC, 'missing'), /来源项目不可用或与当前项目相同/)
    } finally {
      await manager.dispose()
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('project MCP edit response carries the validation error for an invalid entry', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-edit-invalid-'))
  try {
    await mkdir(path.join(root, '.git'), { recursive: true })
    await mkdir(path.join(root, '.dsh'), { recursive: true })
    await writeFile(path.join(root, '.dsh', 'mcp.json'), JSON.stringify({
      mcpServers: {
        broken: { transport: 'websocket', command: 'node' },
        primitive: 'not-an-object',
      },
    }), 'utf8')
    const ctx = fakeCtx([], [])
    const store = new TrustStore(path.join(root, 'profile', 'data', 'capability-inventory', 'config.json'))
    const manager = new ProjectMcpManager(ctx, { trustStore: store, notify() {} })
    manager.attach()
    try {
      const result = await manager.rawEntryForEdit(root, 'broken')
      assert.match(result.error, /transport/)
      assert.equal(result.entry.transport, 'websocket')
      assert.ok(result.revision)
      const primitive = await manager.rawEntryForEdit(root, 'primitive')
      assert.match(primitive.error, /JSON 对象/)
      assert.equal(primitive.entry, 'not-an-object')
      assert.ok(primitive.revision)
    } finally {
      await manager.dispose()
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
