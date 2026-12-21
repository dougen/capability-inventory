import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

test('skill content route reads files and provider content on demand, including disabled skills', async () => {
  const base = await mkdtemp(path.join(os.tmpdir(), 'capinv-skill-http-'))
  const project = path.join(base, 'project')
  const profile = path.join(base, 'profile')
  const disposers = []
  let route
  try {
    await mkdir(path.join(project, '.git'), { recursive: true })
    const skillDir = path.join(project, '.agents', 'skills', 'file-skill')
    await mkdir(skillDir, { recursive: true })
    const skillFile = path.join(skillDir, 'SKILL.md')
    const raw = '---\nname: file-skill\ndescription: raw skill file\n---\n\nRaw instructions.\n'
    await writeFile(skillFile, raw, 'utf8')

    const agent = { session: { id: 's1', header: { cwd: project } }, ctx: { tools: {} } }
    let providerReads = 0
    let promptError = null
    const skills = {
      async snapshot() {
        return {
          skills: [
            { name: 'file-skill', source: 'user-agents', provider: 'filesystem', path: skillFile, invocation: { modelInvocable: true, userInvocable: true } },
            { name: 'runtime-skill', source: 'runtime', provider: 'runtime', invocation: { modelInvocable: true, userInvocable: true } },
          ],
          complete: true,
        }
      },
      async list() { return (await this.snapshot()).skills },
      async get(name) {
        providerReads += 1
        return name === 'runtime-skill'
          ? { name, provider: 'runtime', content: 'Runtime instructions from provider.' }
          : undefined
      },
    }
    const services = {
      profileContext: { dir: profile },
      agents: { list: () => [], get: id => id === 's1' ? agent : undefined },
      workingDirectory: { get: () => project, host: () => undefined },
      tools: { getAll: () => [] },
      sessionQuery: { readSession: async () => ({ session: { cwd: project }, events: [] }) },
      mcpManager: { list: () => [] },
      skills,
      systemPrompt: {
        async assemble() {
          if (promptError) throw new Error(promptError)
          return { sections: [], contexts: [] }
        },
      },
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
    const call = async (method, url, body, locale) => {
      const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
      const req = {
        method,
        url,
        headers: {
          host: '127.0.0.1:3080',
          ...(locale ? { 'x-dsh-locale': locale } : {}),
        },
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
    const skillsFor = async () => {
      const response = await call('GET', '/api/capability-inventory/session/s1')
      assert.equal(response.status, 200)
      return response.payload.data.groups.find(group => group.id === 'skills').items
    }

    let items = await skillsFor()
    const fileSkill = items.find(item => item.name === 'file-skill')
    const runtimeSkill = items.find(item => item.name === 'runtime-skill')
    assert.equal(fileSkill.viewKind, 'file')
    assert.equal(runtimeSkill.viewKind, 'dynamic')
    assert.ok(fileSkill.viewId)
    assert.ok(runtimeSkill.viewId)

    for (const name of ['file-skill', 'runtime-skill']) {
      const toggled = await call('POST', '/api/capability-inventory/skills/global', { name, enabled: false })
      assert.equal(toggled.status, 200)
    }
    items = await skillsFor()
    assert.ok(items.every(item => item.status === 'disabled'))
    assert.equal(items.find(item => item.name === 'file-skill').viewId, fileSkill.viewId)
    assert.equal(items.find(item => item.name === 'runtime-skill').viewId, runtimeSkill.viewId)

    let response = await call('GET', `/api/capability-inventory/skills/content?id=${encodeURIComponent(fileSkill.viewId)}`)
    assert.equal(response.status, 200)
    assert.deepEqual(response.payload.data, {
      name: 'file-skill',
      kind: 'file',
      path: skillFile,
      provider: 'filesystem',
      source: skillFile,
      content: raw,
    })

    response = await call('GET', `/api/capability-inventory/skills/content?id=${encodeURIComponent(runtimeSkill.viewId)}`)
    assert.equal(response.status, 200)
    assert.deepEqual(response.payload.data, {
      name: 'runtime-skill',
      kind: 'dynamic',
      path: '',
      provider: 'runtime',
      source: 'DSH',
      content: 'Runtime instructions from provider.',
    })
    assert.equal(providerReads, 1)

    response = await call('GET', '/api/capability-inventory/skills/content?id=unknown')
    assert.equal(response.status, 404)
    assert.equal(response.payload.error.code, 'SKILL_VIEW_EXPIRED')

    response = await call('GET', '/api/capability-inventory/skills/content')
    assert.equal(response.status, 400)
    assert.equal(response.payload.error.code, 'INVALID_REQUEST')

    response = await call('GET', '/api/capability-inventory/skills/content?id=unknown', undefined, 'en-US')
    assert.equal(response.status, 404)
    assert.equal(response.payload.error.message, 'This Skill has changed. Close the dialog and open it again.')

    response = await call('GET', '/api/capability-inventory/skills/content', undefined, 'en')
    assert.equal(response.status, 400)
    assert.equal(response.payload.error.message, 'Invalid Skill view handle.')

    promptError = 'prompt down'
    response = await call('GET', '/api/capability-inventory/session/s1', undefined, 'en')
    assert.equal(response.status, 200)
    assert.ok(response.payload.data.errors.includes('Failed to read the system prompt: prompt down'))
    response = await call('GET', '/api/capability-inventory/session/s1')
    assert.ok(response.payload.data.errors.includes('系统提示读取失败：prompt down'))
  } finally {
    for (const dispose of disposers.reverse()) await dispose()
    await rm(base, { recursive: true, force: true })
  }
})
