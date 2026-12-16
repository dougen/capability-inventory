import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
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

function fakeCtx(agents, hostTools) {
  const services = {
    agents: { list: () => agents },
    workingDirectory: { get: session => session.cwd ?? session.header?.cwd },
    tools: { getAll: () => hostTools },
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
