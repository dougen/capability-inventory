import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { buildGlobalInventory, buildSessionInventory } from '../src/inventory.js'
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
            if (scope === undefined) return [{ name: 'scope-unscoped' }, { name: 'mcp__alpha__one' }]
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
  assert.deepEqual(items('mcp')[0].tools, [{ name: 'mcp__alpha__one', status: 'visible' }])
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
