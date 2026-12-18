import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { TrustStore } from '../src/trust.js'
import { ToolAccess } from '../src/tool-access.js'

function fakeAgent() {
  const restrictions = []
  const guards = []
  const agent = {
    ctx: {
      tools: {
        restrict(rule) {
          const entry = { rule, disposed: false }
          restrictions.push(entry)
          return () => { entry.disposed = true }
        },
        guard(fn) {
          const entry = { fn, disposed: false }
          guards.push(entry)
          return () => { entry.disposed = true }
        },
      },
    },
  }
  return {
    agent,
    restrictions: () => restrictions.filter(entry => !entry.disposed),
    guards: () => guards.filter(entry => !entry.disposed),
  }
}

function fakeCtx(agents) {
  const listeners = new Map()
  return {
    logger: { warn() {} },
    get: name => name === 'agents' ? { list: () => agents } : undefined,
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(handler)
      return () => listeners.set(event, listeners.get(event).filter(item => item !== handler))
    },
  }
}

test('tool switches persist and restrict live agents while guarding run_code', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-tools-'))
  try {
    const file = path.join(root, 'config.json')
    const store = new TrustStore(file)
    const a = fakeAgent()
    const b = fakeAgent()
    const agents = [a.agent, b.agent]
    const access = new ToolAccess(fakeCtx(agents), store)
    access.attach()
    await access.syncAgents()
    try {
      await access.setToolEnabled('read', false)
      assert.deepEqual(await store.disabledTools(), ['read'])
      for (const fake of [a, b]) {
        assert.deepEqual(fake.restrictions()[0].rule.deny, ['read'])
        assert.match(fake.guards()[0].fn({ name: 'read' }), /已在能力清单中关闭/)
        assert.equal(fake.guards()[0].fn({ name: 'edit' }), undefined)
      }

      await access.setToolEnabled('run_code', false)
      for (const fake of [a, b]) {
        assert.deepEqual(fake.restrictions()[0].rule.deny, ['read'])
        assert.match(fake.guards()[0].fn({ name: 'run_code' }), /已在能力清单中关闭/)
      }
      assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).disabledTools, ['read', 'run_code'])

      await access.setToolEnabled('read', true)
      for (const fake of [a, b]) {
        assert.equal(fake.restrictions().length, 0)
        assert.match(fake.guards()[0].fn({ name: 'run_code' }), /已在能力清单中关闭/)
      }

      await access.setToolEnabled('run_code', true)
      for (const fake of [a, b]) {
        assert.equal(fake.restrictions().length, 0)
        assert.equal(fake.guards().length, 0)
      }
      await assert.rejects(() => store.setToolEnabled('', false), /工具名称无效/)
    } finally {
      access.dispose()
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
