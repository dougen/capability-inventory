import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

test('project MCP HTTP routes enforce reviewed revisions and return 404 for missing servers', async () => {
  const base = await mkdtemp(path.join(os.tmpdir(), 'capinv-http-'))
  const project = path.join(base, 'project')
  const profile = path.join(base, 'profile')
  const disposers = []
  let route
  try {
    await mkdir(path.join(project, '.git'), { recursive: true })
    await mkdir(path.join(project, '.dsh'), { recursive: true })
    const entry = { transport: 'stdio', command: 'node', args: ['server.mjs'], env: {}, enabled: true }
    await writeFile(path.join(project, '.dsh', 'mcp.json'), JSON.stringify({ mcpServers: { fixture: entry } }), 'utf8')
    const agent = { session: { id: 's1', header: { cwd: project } }, ctx: { tools: {} } }
    const services = {
      profileContext: { dir: profile },
      agents: { list: () => [], get: id => id === 's1' ? agent : undefined },
      workingDirectory: { get: () => project, host: () => undefined },
      tools: { getAll: () => [] },
      sessionQuery: { readSession: async () => ({ session: { cwd: project }, events: [] }) },
      mcpManager: { list: () => [] },
    }
    const ctx = {
      get: name => services[name],
      logger: { warn() {} },
      on: () => () => {},
      effect(fn) {
        const disposer = fn()
        if (typeof disposer === 'function') disposers.push(disposer)
        return disposer
      },
      webServer: { register(value) { route = value; return () => {} } },
    }
    await apply(ctx)
    const call = async (method, url, body) => {
      const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
      const req = {
        method,
        url,
        headers: { host: '127.0.0.1:3080' },
        async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk },
      }
      let status
      let payload
      const res = {
        headersSent: false,
        writeHead(value) { status = value },
        end(value) { payload = JSON.parse(value) },
      }
      await route.handler(req, res)
      return { status, payload }
    }
    const prefix = '/api/capability-inventory/session/s1/project-mcp'
    let response = await call('GET', `${prefix}/summary/fixture`)
    assert.equal(response.status, 200)
    const reviewed = response.payload.data
    assert.equal(reviewed.summary.cwd, project)
    assert.ok(reviewed.revision)
    assert.ok(reviewed.fingerprint)

    response = await call('POST', `${prefix}/toggle/fixture`, { enabled: false })
    assert.equal(response.status, 409)
    assert.equal(response.payload.error.code, 'REVISION_CONFLICT')

    response = await call('POST', `${prefix}/toggle/missing`, { enabled: false, expectedRevision: reviewed.revision })
    assert.equal(response.status, 404)
    assert.equal(response.payload.error.code, 'NOT_FOUND')

    response = await call('DELETE', `${prefix}/servers/missing`, { expectedRevision: reviewed.revision })
    assert.equal(response.status, 404)
    assert.equal(response.payload.error.code, 'NOT_FOUND')

    response = await call('POST', `${prefix}/authorize/fixture`, {
      expectedRevision: 'stale-revision',
      expectedFingerprint: reviewed.fingerprint,
    })
    assert.equal(response.status, 409)
    assert.equal(response.payload.error.code, 'REVISION_CONFLICT')

    response = await call('POST', `${prefix}/authorize/fixture`, {
      expectedRevision: reviewed.revision,
      expectedFingerprint: reviewed.fingerprint,
    })
    assert.equal(response.status, 200)
    assert.equal(response.payload.data.snapshot.servers[0].authorized, true)
  } finally {
    for (const dispose of disposers.reverse()) await dispose()
    await rm(base, { recursive: true, force: true })
  }
})
