import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { buildGlobalInventory, buildSessionInventory, readGlobalInjection, readSessionInjection } from '../src/inventory.js'
import { sha1 } from '../src/util.js'

async function withEnv(values, fn) {
  const previous = new Map()
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key])
    process.env[key] = value
  }
  try {
    return await fn()
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

test('global inventory aggregates host tools and excludes Agent-scoped project MCP tools', async () => {
  const agent = { session: { header: { cwd: process.cwd() } } }
  const leaseKey = { preset: 'standard' }
  let disposed = 0
  let acquireCalls = 0
  const ctx = {
    get(name) {
      if (name === 'tools') {
        return {
          getAll(scope) {
            if (scope === undefined) {
              return [
                { name: 'scope-unscoped' },
                { name: 'mcp__alpha__one', description: 'Alpha tool.\nSecond line.' },
              ]
            }
            if (scope === agent) {
              return [
                { name: 'scope-unscoped' },
                { name: 'scope-agent' },
                { name: 'scope-shared' },
                { name: 'mcp__project_only__echo' },
              ]
            }
            if (scope === leaseKey) {
              return [{ name: 'scope-preset' }, { name: 'scope-shared' }]
            }
            return []
          },
        }
      }
      if (name === 'agents') return { list: () => [agent] }
      if (name === 'agentPresets') {
        return {
          async list() { return [{ id: 'standard' }, { id: 'broken' }] },
          async acquireScope(id) {
            acquireCalls += 1
            if (id === 'broken') throw new Error('broken preset')
            return {
              key: leaseKey,
              async [Symbol.asyncDispose]() { disposed += 1 },
            }
          },
        }
      }
      if (name === 'skills') return { async snapshot() { return { skills: [], complete: true } } }
      if (name === 'systemPrompt') return { async assemble() { return { sections: [], contexts: [] } } }
      return undefined
    },
  }

  const data = await buildGlobalInventory(ctx, null)
  const items = id => data.groups.find(group => group.id === id).items
  const toolNames = [...items('tools-builtin'), ...items('tools-plugin')].map(item => item.name)
  assert.deepEqual(toolNames, ['scope-agent', 'scope-preset', 'scope-shared', 'scope-unscoped'])
  assert.equal(acquireCalls, 2)
  assert.equal(disposed, 1)
  assert.deepEqual(items('mcp').map(server => server.name), ['alpha'])
  assert.deepEqual(items('mcp')[0].tools, [{
    name: 'mcp__alpha__one',
    description: 'Alpha tool.\nSecond line.',
    status: 'visible',
  }])
})

test('global and session tool items preserve registered definitions and keep name-only entries bare', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-tool-details-'))
  const parameters = {
    type: 'object',
    required: ['path'],
    properties: { path: { type: 'string', description: 'File path' } },
  }
  const timelineParameters = {
    type: 'object',
    properties: { action: { type: 'string', enum: ['start', 'select'] } },
  }
  const readTool = { name: 'read', description: 'Read a file.', parameters }
  const timelineTool = { name: 'timeline_tree', description: 'Start a timeline.', parameters: timelineParameters }
  const agent = { session: { id: 'session-1', header: { cwd: root } } }
  const skillAccess = {
    trustStore: { disabledTools: async () => ['timeline_tree', 'orphan_tool'] },
    globalDisabled: async () => [],
    rawSnapshot: async () => ({ skills: [], complete: true }),
    projectSettings: async () => ({ disabled: [], error: '' }),
  }
  const ctx = {
    get(name) {
      if (name === 'tools') {
        return {
          getAll(scope) {
            if (scope === undefined) return [readTool, timelineTool]
            if (scope === agent) return [readTool]
            return []
          },
        }
      }
      if (name === 'agents') return { list: () => [agent], get: id => (id === 'session-1' ? agent : undefined) }
      if (name === 'sessions') {
        return { get: id => (id === 'session-1' ? { header: { cwd: root }, readEvents: async () => [] } : undefined) }
      }
      if (name === 'systemPrompt') return { async assemble() { return { sections: [], contexts: [] } } }
      return undefined
    },
  }
  const manager = {
    ensureProject: () => ({ file: { filePath: path.join(root, '.dsh', 'mcp.json') } }),
    refreshProject: async () => {},
    snapshot: async () => ({ servers: [] }),
  }
  try {
    for (const snapshot of [
      await buildGlobalInventory(ctx, skillAccess),
      await buildSessionInventory(ctx, manager, 'session-1', skillAccess),
    ]) {
      const items = id => snapshot.groups.find(group => group.id === id).items
      const read = items('tools-builtin').find(item => item.name === 'read')
      assert.equal(read.status, snapshot.kind === 'global' ? 'registered' : 'active')
      assert.equal(read.description, 'Read a file.')
      assert.deepEqual(read.parameters, parameters)

      const timeline = items('tools-plugin').find(item => item.name === 'timeline_tree')
      assert.equal(timeline.status, 'disabled')
      assert.equal(timeline.enabled, false)
      assert.equal(timeline.source, '@deepseek-ai/dsh-timeline')
      assert.equal(timeline.description, 'Start a timeline.')
      assert.deepEqual(timeline.parameters, timelineParameters)

      const orphan = items('tools-plugin').find(item => item.name === 'orphan_tool')
      assert.equal(orphan.status, 'disabled')
      assert.equal(orphan.sourceKind, 'plugin')
      assert.equal(orphan.source, '')
      assert.equal(Object.hasOwn(orphan, 'description'), false)
      assert.equal(Object.hasOwn(orphan, 'parameters'), false)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('global and session MCP snapshots preserve discovered tool descriptions', async () => {
  const root = path.join(os.tmpdir(), 'capinv-mcp-descriptions')
  const host = [{
    name: 'mcp__alpha__one',
    description: 'Global tool description.\nWith a second line.',
  }]
  const agent = {
    session: { id: 'session-1', header: { cwd: root } },
    ctx: { tools: {} },
  }
  const ctx = {
    get(name) {
      if (name === 'tools') return { getAll: scope => (scope ? host : host) }
      if (name === 'agents') return { list: () => [agent], get: id => (id === 'session-1' ? agent : undefined) }
      if (name === 'workingDirectory') return { get: () => root, host: () => undefined }
      if (name === 'skills') return { async snapshot() { return { skills: [], complete: true } } }
      if (name === 'systemPrompt') return { async assemble() { return { sections: [], contexts: [] } } }
      if (name === 'mcpManager') return { list: () => [{ name: 'alpha', status: { state: 'connected' } }] }
      return undefined
    },
  }
  const global = await buildGlobalInventory(ctx, null)
  const globalMcp = global.groups.find(group => group.id === 'mcp').items
  assert.deepEqual(globalMcp.find(item => item.name === 'alpha').tools, [{
    name: 'mcp__alpha__one',
    description: 'Global tool description.\nWith a second line.',
    status: 'visible',
  }])

  const manager = {
    ensureProject: () => ({ file: { filePath: 'mcp.json' } }),
    refreshProject: async () => {},
    snapshot: async () => ({
      servers: [{
        name: 'beta',
        enabled: true,
        valid: true,
        authorized: true,
        status: { code: 'connected' },
        toolLoading: 'on-demand',
        tools: [{
          name: 'echo',
          description: 'Project tool description.',
          status: 'visible',
        }],
      }],
    }),
  }
  const session = await buildSessionInventory(ctx, manager, 'session-1', null)
  const sessionMcp = session.groups.find(group => group.id === 'mcp').items
  assert.deepEqual(sessionMcp.find(item => item.name === 'beta').tools, [{
    name: 'echo',
    description: 'Project tool description.',
    status: 'unloaded',
  }])
})

test('session inventory resolves custom DSH home paths without duplicate pending files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-home-paths-'))
  const dshHome = path.join(root, 'custom-dsh-home')
  const agentsHome = path.join(root, 'custom-agents-home')
  const project = path.join(root, 'project')
  try {
    await mkdir(dshHome, { recursive: true })
    await mkdir(agentsHome, { recursive: true })
    await mkdir(project, { recursive: true })
    const dshContent = 'instructions from dsh home\n'
    const agentsContent = 'instructions from agents home\n'
    await writeFile(path.join(dshHome, 'AGENTS.md'), dshContent, 'utf8')
    await writeFile(path.join(agentsHome, 'AGENTS.md'), agentsContent, 'utf8')
    const events = [{
      type: 'user/message',
      data: {
        source: {
          kind: 'agent-instructions',
          changes: [
            { action: 'set', path: '$DSH_HOME/AGENTS.md', scope: 'user-global', digest: sha1(dshContent) },
            { action: 'set', path: '$DSH_AGENTS_HOME/AGENTS.md', scope: 'agents-global', digest: sha1(agentsContent) },
          ],
        },
      },
    }]
    const ctx = {
      get(name) {
        if (name === 'sessions') {
          return {
            get: id => id === 'session-1'
              ? { header: { cwd: project }, readEvents: async () => events }
              : undefined,
          }
        }
        if (name === 'tools') return { getAll: () => [] }
        return undefined
      },
    }
    const manager = {
      ensureProject: () => ({ file: { filePath: path.join(project, '.dsh', 'mcp.json') } }),
      snapshot: async () => ({ servers: [] }),
    }

    await withEnv({ DSH_HOME: dshHome, DSH_AGENTS_HOME: agentsHome }, async () => {
      const data = await buildSessionInventory(ctx, manager, 'session-1', null)
      const agents = data.groups.find(group => group.id === 'agents').items
      assert.equal(agents.length, 2)
      for (const home of [dshHome, agentsHome]) {
        const item = agents.find(candidate => candidate.path === path.join(home, 'AGENTS.md'))
        assert.ok(item)
        assert.equal(item.status, 'injected')
        assert.equal(item.sourceKind, 'agents-global')
        assert.equal(item.editable, true)
      }
      assert.equal(agents.some(item => item.status === 'removed-disk' || item.status === 'pending-disk'), false)
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('global injection view returns prompt sections and runtime contexts by source kind', async () => {
  const contextsSeen = []
  const ctx = {
    get(name) {
      if (name !== 'systemPrompt') return undefined
      return {
        async assemble(context) {
          contextsSeen.push(context)
          return {
            sections: [{ name: 'app:web-surface', text: 'web guidance' }],
            contexts: [{ name: 'app:web-surface', text: 'web URL' }],
          }
        },
      }
    },
  }

  assert.deepEqual(await readGlobalInjection(ctx, 'system-prompt', 'app:web-surface'), {
    name: 'app:web-surface',
    sourceKind: 'system-prompt',
    content: 'web guidance',
  })
  assert.deepEqual(await readGlobalInjection(ctx, 'runtime-context', 'app:web-surface'), {
    name: 'app:web-surface',
    sourceKind: 'runtime-context',
    content: 'web URL',
  })
  assert.deepEqual(contextsSeen, [{}, {}])
  await assert.rejects(() => readGlobalInjection(ctx, 'runtime-source', 'todo-reminder'), error => error.status === 404)
  await assert.rejects(() => readGlobalInjection(ctx, 'system-prompt', 'missing'), error => error.status === 404)
  await assert.rejects(() => readGlobalInjection(ctx, 'bogus', 'app:web-surface'), error => error.status === 400)
  await assert.rejects(() => readGlobalInjection(ctx, 'system-prompt', ''), error => error.status === 400)
})

test('session injection view reads prompt blocks with the live Agent scope and joins runtime kind messages', async () => {
  const agent = { session: { header: { cwd: process.cwd() } } }
  const assembleContexts = []
  const events = [
    {
      type: 'user/message',
      data: {
        content: [{ type: 'text', text: 'first reminder' }],
        source: { kind: 'todo-reminder' },
      },
    },
    {
      type: 'user/message',
      data: {
        content: [{ type: 'text', text: 'first snapshot' }],
        source: { kind: 'runtime-context' },
      },
    },
    {
      type: 'user/message',
      data: {
        content: [{ type: 'text', text: 'second reminder' }, { type: 'image', data: 'ignored' }],
        source: { kind: 'todo-reminder' },
      },
    },
    {
      type: 'user/message',
      data: { content: [{ type: 'text', text: 'plain user message' }], source: { kind: 'user' } },
    },
    {
      type: 'user/message',
      data: { content: [], source: { kind: 'agent-instructions', changes: [] } },
    },
  ]
  const ctx = {
    get(name) {
      if (name === 'agents') return { get: id => id === 'session-1' ? agent : undefined }
      if (name === 'sessions') {
        return {
          get: id => id === 'session-1'
            ? { header: { cwd: process.cwd() }, readEvents: async () => events }
            : undefined,
        }
      }
      if (name === 'systemPrompt') {
        return {
          async assemble(context) {
            assembleContexts.push(context)
            return {
              sections: [{ name: 'style', text: 'style text' }],
              contexts: [{ name: 'app:web-surface', text: 'live URL' }],
            }
          },
        }
      }
      return undefined
    },
  }

  assert.deepEqual(await readSessionInjection(ctx, 'session-1', 'system-prompt', 'style'), {
    name: 'style',
    sourceKind: 'system-prompt',
    content: 'style text',
  })
  assert.deepEqual(assembleContexts, [{ agent, session: agent.session, scope: agent }])
  assert.equal((await readSessionInjection(ctx, 'session-1', 'runtime-context', 'app:web-surface')).content, 'live URL')
  assert.equal(
    (await readSessionInjection(ctx, 'session-1', 'runtime-source', 'todo-reminder')).content,
    'first reminder\n\n---\n\nsecond reminder',
  )
  assert.equal(
    (await readSessionInjection(ctx, 'session-1', 'runtime-source', 'runtime-context')).content,
    'first snapshot',
  )
  await assert.rejects(() => readSessionInjection(ctx, 'session-1', 'runtime-source', 'user'), error => error.status === 404)
  await assert.rejects(() => readSessionInjection(ctx, 'missing', 'system-prompt', 'style'), error => error.status === 404)
})

test('inventory reports collection failures and passes a timeout signal to skill snapshots', async () => {
  const root = path.join(os.tmpdir(), 'capinv-collection-errors')
  const agent = { session: { id: 'session-1', header: { cwd: root } }, ctx: { tools: {} } }
  let liveAgents = []
  const observed = []
  const ctx = {
    get(name) {
      if (name === 'tools') return { getAll: () => [] }
      if (name === 'agents') return { list: () => liveAgents, get: id => id === 'session-1' ? agent : undefined }
      if (name === 'workingDirectory') return { get: () => root, host: () => undefined }
      if (name === 'skills') {
        return {
          async snapshot(options) {
            observed.push(options)
            throw new Error('skills unavailable')
          },
        }
      }
      if (name === 'systemPrompt') return { async assemble() { throw new Error('prompt unavailable') } }
      if (name === 'sessionQuery') return { async readSession() { return { session: { cwd: root }, events: [] } } }
      return undefined
    },
  }

  const global = await buildGlobalInventory(ctx, null)
  assert.deepEqual(global.groups.find(group => group.id === 'skills').items, [])
  assert.ok(global.errors.some(message => message.includes('全局技能清单读取失败') && message.includes('skills unavailable')))
  assert.ok(global.errors.some(message => message.includes('系统提示读取失败') && message.includes('prompt unavailable')))
  assert.ok(observed.length > 0)
  assert.ok(observed.every(options => options.signal instanceof AbortSignal))

  liveAgents = [agent]
  observed.length = 0
  const manager = {
    ensureProject: () => ({ file: { filePath: 'mcp.json' } }),
    refreshProject: async () => {},
    snapshot: async () => ({ servers: [] }),
  }
  const session = await buildSessionInventory(ctx, manager, 'session-1', null)
  assert.deepEqual(session.groups.find(group => group.id === 'skills').items, [])
  assert.ok(session.errors.some(message => message.includes('技能清单读取失败') && message.includes('skills unavailable')))
  assert.ok(session.errors.some(message => message.includes('系统提示读取失败') && message.includes('prompt unavailable')))
  assert.ok(observed[0].signal instanceof AbortSignal)
})

test('session inventory keeps enabled skills registered and marks them not-injected when the agent lacks the skill tool', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-skill-surface-'))
  const agent = { session: { id: 'session-1', header: { cwd: root } } }
  const skills = [
    { name: 'runtime-skill', provider: 'runtime', source: 'runtime', invocation: { modelInvocable: true } },
    {
      name: 'file-skill',
      path: path.join(root, '.agents', 'skills', 'file-skill', 'SKILL.md'),
      provider: 'filesystem',
      source: 'project-agents',
      invocation: { modelInvocable: true },
    },
  ]
  let agentTools = []
  const ctx = {
    get(name) {
      if (name === 'tools') return { getAll: scope => scope === agent ? agentTools : [] }
      if (name === 'agents') return { get: id => id === 'session-1' ? agent : undefined }
      if (name === 'skills') return { snapshot: async () => ({ skills, complete: true }) }
      if (name === 'sessions') {
        return { get: id => id === 'session-1' ? { header: { cwd: root }, readEvents: async () => [] } : undefined }
      }
      if (name === 'systemPrompt') return { assemble: async () => ({ sections: [], contexts: [] }) }
      return undefined
    },
  }
  const manager = {
    ensureProject: () => ({ file: { filePath: path.join(root, '.dsh', 'mcp.json') } }),
    snapshot: async () => ({ servers: [] }),
  }
  try {
    const chat = await buildSessionInventory(ctx, manager, 'session-1', null)
    const chatSkills = chat.groups.find(group => group.id === 'skills').items
    assert.deepEqual(chatSkills.map(item => item.name), ['file-skill', 'runtime-skill'])
    for (const item of chatSkills) {
      assert.equal(item.status, 'not-injected')
      assert.equal(item.enabled, true)
      assert.equal(item.modelInvocable, true)
      assert.equal(item.modelSurfaceAvailable, false)
    }

    agentTools = [{ name: 'skill' }]
    const standard = await buildSessionInventory(ctx, manager, 'session-1', null)
    const activeSkills = standard.groups.find(group => group.id === 'skills').items
    assert.deepEqual(activeSkills.map(item => item.name), ['file-skill', 'runtime-skill'])
    for (const item of activeSkills) {
      assert.equal(item.status, 'active')
      assert.equal(item.enabled, true)
      assert.equal(item.modelInvocable, true)
      assert.equal(item.modelSurfaceAvailable, true)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
