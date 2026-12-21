import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { buildGlobalInventory, buildSessionInventory } from '../src/inventory.js'
import { readSkillContent, skillViewKind, SkillViewStore } from '../src/skill-content.js'

test('skillViewKind separates local raw files, runtime skills, and remote-host files', () => {
  assert.equal(skillViewKind({ path: '/skills/demo/SKILL.md' }), 'file')
  assert.equal(skillViewKind({ path: 'C:\\skills\\flat.md' }), 'file')
  assert.equal(skillViewKind({ path: '/skills/demo/SKILL.MARKDOWN' }), 'file')
  assert.equal(skillViewKind({}), 'dynamic')
  assert.equal(skillViewKind({ path: '/skills/demo/skill.ts' }), 'dynamic')
  assert.equal(skillViewKind({ path: '/package/skills/trace/SKILL.md', provider: 'runtime', source: 'bundled' }), 'dynamic')
  assert.equal(skillViewKind({ path: '/package/skills/legacy/SKILL.md', provider: 'dsh-legacy', source: 'runtime' }), 'dynamic')
  assert.equal(skillViewKind({
    path: '/skills/demo/SKILL.md',
    resourceBase: { kind: 'directory', path: '/skills/demo', host: 'remote-1' },
  }), 'remote')
  assert.equal(skillViewKind({
    path: '/skills/runtime/SKILL.md',
    provider: 'runtime',
    resourceBase: { kind: 'directory', path: '/skills/runtime', host: 'remote-1' },
  }), 'dynamic')
})

test('SkillViewStore keeps stable handles per origin and prunes the oldest entries', () => {
  const store = new SkillViewStore(2)
  const first = store.register('origin-a', 'demo', { content: 'a' })
  assert.equal(store.register('origin-a', 'demo', { content: 'a2' }), first)
  assert.equal(store.get(first).content, 'a2')

  const second = store.register('origin-b', 'demo', { content: 'b' })
  assert.notEqual(second, first)
  assert.equal(store.register('origin-a', 'demo', { content: 'a3' }), first)

  const third = store.register('origin-c', 'demo', { content: 'c' })
  assert.equal(store.get(second), undefined)
  assert.equal(store.get(first).content, 'a3')
  assert.equal(store.get(third).content, 'c')
  assert.equal(store.get('missing'), undefined)
})

test('readSkillContent returns raw Markdown and provider content with explicit failures', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-skill-read-'))
  try {
    const file = path.join(root, 'SKILL.md')
    const raw = '---\r\nname: demo\r\ndescription: raw file\r\n---\r\n\r\nBody line\r\n'
    await writeFile(file, raw, 'utf8')
    assert.equal(await readFile(file, 'utf8'), raw)

    const fromFile = await readSkillContent({
      name: 'demo', kind: 'file', path: file, provider: 'filesystem', source: root, lookup: {},
    })
    assert.deepEqual(fromFile, {
      name: 'demo', kind: 'file', path: file, provider: 'filesystem', source: file, content: raw,
    })

    const scope = { session: { id: 's1' } }
    let seen
    const fromProvider = await readSkillContent({
      name: 'runtime-demo',
      kind: 'dynamic',
      path: '',
      provider: 'runtime',
      source: 'dsh-cua',
      lookup: { cwd: root, scope },
    }, {
      getSkill: async (name, options) => {
        seen = { name, options }
        return { name, content: 'runtime prompt body' }
      },
    })
    assert.deepEqual(fromProvider, {
      name: 'runtime-demo', kind: 'dynamic', path: '', provider: 'runtime', source: 'dsh-cua', content: 'runtime prompt body',
    })
    assert.equal(seen.name, 'runtime-demo')
    assert.equal(seen.options.cwd, root)
    assert.equal(seen.options.scope, scope)
    assert.ok(seen.options.signal instanceof AbortSignal)

    const runtimePath = path.join(root, 'runtime', 'SKILL.md')
    await mkdir(path.dirname(runtimePath), { recursive: true })
    await writeFile(runtimePath, '---\nname: runtime-demo\ndescription: file on disk\n---\n\nRaw disk body.\n', 'utf8')
    const runtimeKind = skillViewKind({ path: runtimePath, provider: 'runtime', source: 'bundled' })
    assert.equal(runtimeKind, 'dynamic')
    const runtimeWithPath = await readSkillContent({
      name: 'runtime-demo', kind: runtimeKind, path: '', provider: 'runtime', source: 'runtime-demo', lookup: { cwd: root },
    }, {
      getSkill: async name => ({ name, content: 'Provider-parsed body.' }),
    })
    assert.deepEqual(runtimeWithPath, {
      name: 'runtime-demo', kind: 'dynamic', path: '', provider: 'runtime', source: 'runtime-demo', content: 'Provider-parsed body.',
    })

    const remote = await readSkillContent({
      name: 'remote-demo',
      kind: 'remote',
      path: '/remote/skills/remote-demo/SKILL.md',
      provider: 'filesystem',
      source: '/remote/skills/remote-demo',
      lookup: { cwd: root, host: 'remote-host-1' },
    }, {
      getSkill: async (name, options) => {
        assert.equal(options.host, 'remote-host-1')
        return { name, content: 'Remote provider body.' }
      },
    })
    assert.deepEqual(remote, {
      name: 'remote-demo',
      kind: 'remote',
      path: '/remote/skills/remote-demo/SKILL.md',
      provider: 'filesystem',
      source: '/remote/skills/remote-demo',
      content: 'Remote provider body.',
    })

    await assert.rejects(
      () => readSkillContent({ name: 'gone', kind: 'file', path: path.join(root, 'missing.md'), provider: 'filesystem', source: root }),
      error => error.status === 404 && error.code === 'SKILL_READ_FAILED' && error.message.includes('文件不存在'),
    )
    await assert.rejects(
      () => readSkillContent({ name: 'gone', kind: 'dynamic', lookup: {} }, { getSkill: async () => undefined }),
      error => error.status === 404 && error.code === 'SKILL_CONTENT_UNAVAILABLE',
    )
    await assert.rejects(
      () => readSkillContent({ name: 'broken', kind: 'dynamic', lookup: {} }, { getSkill: async () => { throw new Error('provider down') } }),
      error => error.status === 500 && error.code === 'SKILL_READ_FAILED' && error.message.includes('provider down'),
    )
    await assert.rejects(
      () => readSkillContent(undefined),
      error => error.status === 404 && error.code === 'SKILL_VIEW_EXPIRED',
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('session inventory attaches view handles and resolves file and dynamic skills with the session lookup', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-skill-session-'))
  const project = path.join(root, 'project')
  try {
    await mkdir(path.join(project, '.git'), { recursive: true })
    const skillDir = path.join(project, '.agents', 'skills', 'alpha')
    await mkdir(skillDir, { recursive: true })
    const skillFile = path.join(skillDir, 'SKILL.md')
    const raw = '---\nname: alpha\ndescription: alpha file\n---\n\nAlpha instructions.\n'
    await writeFile(skillFile, raw, 'utf8')
    const runtimeFile = path.join(root, 'runtime-package', 'SKILL.md')
    await mkdir(path.dirname(runtimeFile), { recursive: true })
    await writeFile(runtimeFile, '---\nname: runtime-file\n---\n\nRaw runtime file.\n', 'utf8')

    const agent = { session: { id: 's1', header: { cwd: project } }, ctx: { tools: {} } }
    let getOptions
    const skills = {
      async snapshot() {
        return {
          skills: [
            { name: 'alpha', source: 'project-agents', provider: 'filesystem', path: skillFile, invocation: { modelInvocable: true, userInvocable: true } },
            { name: 'runtime-skill', source: 'runtime', provider: 'runtime', invocation: { modelInvocable: true, userInvocable: true } },
            {
              name: 'runtime-file', source: 'bundled', provider: 'runtime', path: runtimeFile,
              resourceBase: { kind: 'directory', path: path.dirname(runtimeFile) },
              invocation: { modelInvocable: true, userInvocable: true },
            },
          ],
          complete: true,
        }
      },
      async get(name, options) {
        getOptions = options
        if (name === 'runtime-skill') return { name, provider: 'runtime', content: 'Runtime instructions.' }
        if (name === 'runtime-file') return { name, provider: 'runtime', content: 'Parsed runtime file.' }
        return undefined
      },
    }
    const services = {
      agents: { get: id => id === 's1' ? agent : undefined },
      sessions: { get: id => id === 's1' ? { header: { cwd: project }, readEvents: async () => [] } : undefined },
      workingDirectory: { get: () => project, host: () => undefined },
      tools: { getAll: () => [] },
      skills,
      systemPrompt: { assemble: async () => ({ sections: [], contexts: [] }) },
      mcpManager: { list: () => [] },
    }
    const ctx = { get: name => services[name] }
    const manager = {
      ensureProject: () => ({ file: { filePath: path.join(project, '.dsh', 'mcp.json') } }),
      snapshot: async () => ({ servers: [] }),
    }
    const store = new SkillViewStore()
    const data = await buildSessionInventory(ctx, manager, 's1', null, store)
    const items = data.groups.find(group => group.id === 'skills').items
    const alpha = items.find(item => item.name === 'alpha')
    const runtime = items.find(item => item.name === 'runtime-skill')
    const runtimeFileItem = items.find(item => item.name === 'runtime-file')
    assert.equal(alpha.viewKind, 'file')
    assert.equal(runtime.viewKind, 'dynamic')
    assert.equal(runtimeFileItem.viewKind, 'dynamic')
    assert.ok(alpha.viewId)
    assert.ok(runtime.viewId)
    assert.ok(runtimeFileItem.viewId)
    assert.notEqual(alpha.viewId, runtime.viewId)

    assert.equal((await readSkillContent(store.get(alpha.viewId))).content, raw)
    const dynamic = await readSkillContent(store.get(runtime.viewId), {
      getSkill: (name, options) => skills.get(name, options),
    })
    assert.equal(dynamic.kind, 'dynamic')
    assert.equal(dynamic.source, 'DSH')
    assert.equal(dynamic.content, 'Runtime instructions.')
    const parsedRuntimeFile = await readSkillContent(store.get(runtimeFileItem.viewId), {
      getSkill: (name, options) => skills.get(name, options),
    })
    assert.equal(parsedRuntimeFile.kind, 'dynamic')
    assert.equal(parsedRuntimeFile.content, 'Parsed runtime file.')
    assert.equal(getOptions.cwd, project)
    assert.equal(getOptions.scope, agent)
    assert.ok(getOptions.signal instanceof AbortSignal)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('global inventory binds a winning skill to the scope it came from', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-skill-global-'))
  try {
    const firstAgent = { session: { id: 'a1' } }
    const secondAgent = { session: { id: 'a2' } }
    const firstPath = path.join(root, 'first', 'SKILL.md')
    const secondPath = path.join(root, 'second', 'SKILL.md')
    await mkdir(path.dirname(firstPath), { recursive: true })
    await mkdir(path.dirname(secondPath), { recursive: true })
    await writeFile(firstPath, 'first raw skill', 'utf8')
    await writeFile(secondPath, 'second raw skill', 'utf8')

    const skills = {
      async snapshot(options) {
        if (options.scope === firstAgent) {
          return { skills: [{ name: 'shared', source: 'user-agents', provider: 'filesystem', path: firstPath, invocation: { modelInvocable: true, userInvocable: true } }], complete: true }
        }
        if (options.scope === secondAgent) {
          return { skills: [{ name: 'shared', source: 'user-agents', provider: 'filesystem', path: secondPath, invocation: { modelInvocable: true, userInvocable: true } }], complete: true }
        }
        return { skills: [], complete: true }
      },
    }
    const services = {
      tools: { getAll: () => [] },
      agents: { list: () => [firstAgent, secondAgent] },
      skills,
      systemPrompt: { assemble: async () => ({ sections: [], contexts: [] }) },
      mcpManager: { list: () => [] },
    }
    const ctx = { get: name => services[name] }
    const store = new SkillViewStore()
    const data = await buildGlobalInventory(ctx, null, store)
    const shared = data.groups.find(group => group.id === 'skills').items.find(item => item.name === 'shared')
    assert.equal(shared.viewKind, 'file')
    const content = await readSkillContent(store.get(shared.viewId))
    assert.equal(content.path, firstPath)
    assert.equal(content.content, 'first raw skill')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
