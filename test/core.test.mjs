import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fingerprintConfig, projectRootFor, stableStringify } from '../src/util.js'
import { TrustStore } from '../src/trust.js'
import {
  deleteProjectServer,
  putProjectServer,
  readProjectFile,
  projectMcpPath,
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

test('per-entry validation rejects invalid names, transports and malformed headers', () => {
  const ctx = { get: () => undefined }
  assert.equal(validateServerEntry(ctx, 'bad name', { transport: 'stdio', command: 'node' }).ok, false)
  assert.equal(validateServerEntry(ctx, 'ok', { transport: 'nope' }).ok, false)
  assert.equal(validateServerEntry(ctx, 'ok', { transport: 'stdio', command: 'node', enabled: 'yes' }).ok, false)
  assert.equal(validateServerEntry(ctx, 'ok', { transport: 'streamable-http', url: 'http://x', headers: { a: 1 } }).ok, false)
  assert.equal(validateServerEntry(ctx, 'ok', { transport: 'stdio', command: 'node', args: ['a'] }).ok, true)
})
