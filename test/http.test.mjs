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

test('global MCP HTTP routes manage profile rows with their own revision', async () => {
  const base = await mkdtemp(path.join(os.tmpdir(), 'capinv-http-global-'))
  const profile = path.join(base, 'profile')
  const disposers = []
  let route
  try {
    await mkdir(profile, { recursive: true })
    let revision = 4
    const settings = {
      describe() {
        return [{
          ns: 'mcp-manager',
          revision,
          value: { servers: {} },
          base: { servers: {} },
          user: { servers: {} },
        }]
      },
      async mutate(ns, ops, expected) {
        if (expected !== revision) throw Object.assign(new Error('stale'), { name: 'SettingsConflictError' })
        revision += 1
      },
    }
    const rows = [{
      entry: {
        id: 'include:mcp-dbx',
        options: {
          id: 'mcp-dbx',
          name: '@deepseek-ai/dsh-mcp-client',
          config: { serverName: 'dbx', transport: 'stdio', command: 'node', args: ['dbx.mjs'] },
        },
        disabled: false,
        fiber: {},
      },
      inserted: true,
    }]
    const switches = []
    const editor = {
      configuration() { return rows },
      async editRow(entry, change) {
        const row = rows.find(item => item.entry === entry)
        const next = change(structuredClone(row.entry.options.config), {})
        row.entry = { ...row.entry, options: { ...row.entry.options, config: structuredClone(next) } }
      },
      async remove(entry) {
        const index = rows.findIndex(item => item.entry.id === entry.id)
        if (index >= 0) rows.splice(index, 1)
      },
    }
    const pluginManager = {
      async setPluginEnabled(entryId, enabled) {
        switches.push({ entryId, enabled })
        const row = rows.find(item => item.entry.id === entryId)
        if (row) row.entry = { ...row.entry, disabled: !enabled }
        return { application: 'applied' }
      },
    }
    const services = {
      profileContext: { dir: profile },
      settings,
      configEditor: editor,
      pluginManager,
      agents: { list: () => [], get: () => undefined },
      workingDirectory: { get: () => base, host: () => undefined },
      tools: { getAll: () => [] },
      mcpManager: { list: () => [] },
      sessionQuery: { readSession: async () => ({ session: { cwd: base }, events: [] }) },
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
    const prefix = '/api/capability-inventory/global-mcp'
    let response = await call('GET', `${prefix}/edit/dbx`)
    assert.equal(response.status, 200)
    const edit = response.payload.data
    assert.equal(edit.rowBased, true)
    assert.equal(edit.entry.enabled, true)
    assert.equal(edit.entry.serverName, undefined)
    const firstRevision = edit.revision

    response = await call('POST', `${prefix}/toggle/dbx`, { enabled: false, expectedRevision: firstRevision })
    assert.equal(response.status, 200)
    let server = response.payload.data.snapshot.servers.find(item => item.name === 'dbx')
    assert.equal(server.enabled, false)
    assert.deepEqual(switches, [{ entryId: 'include:mcp-dbx', enabled: false }])

    response = await call('POST', `${prefix}/toggle/dbx`, { enabled: true, expectedRevision: firstRevision })
    assert.equal(response.status, 409)
    assert.equal(response.payload.error.code, 'REVISION_CONFLICT')

    response = await call('PUT', `${prefix}/servers/dbx`, {
      entry: { ...edit.entry, enabled: true, args: ['next.mjs'] },
      expectedRevision: server.revision,
    })
    assert.equal(response.status, 200)
    server = response.payload.data.snapshot.servers.find(item => item.name === 'dbx')
    assert.equal(server.enabled, true)
    assert.deepEqual(switches, [
      { entryId: 'include:mcp-dbx', enabled: false },
      { entryId: 'include:mcp-dbx', enabled: true },
    ])
    assert.deepEqual(rows[0].entry.options.config, {
      serverName: 'dbx', transport: 'stdio', command: 'node', args: ['next.mjs'],
    })

    response = await call('DELETE', `${prefix}/servers/dbx`, { expectedRevision: server.revision })
    assert.equal(response.status, 200)
    assert.deepEqual(response.payload.data.snapshot.servers, [])
    assert.equal(rows.length, 0)

    response = await call('POST', `${prefix}/toggle/missing`, { enabled: false, expectedRevision: 'x' })
    assert.equal(response.status, 404)
    assert.equal(response.payload.error.code, 'NOT_FOUND')
  } finally {
    for (const dispose of disposers.reverse()) await dispose()
    await rm(base, { recursive: true, force: true })
  }
})
