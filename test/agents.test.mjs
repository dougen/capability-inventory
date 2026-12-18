import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  agentCandidatePaths,
  disabledAgentPath,
  globalAgentsRoots,
  readAgentFile,
  saveAgentFile,
  setAgentEnabled,
} from '../src/agents.js'

test('AGENTS.md files can be read, edited, cleared and toggled without losing content', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-agents-'))
  const project = path.join(root, 'project')
  const nested = path.join(project, 'nested')
  try {
    await mkdir(path.join(project, '.git'), { recursive: true })
    await mkdir(nested, { recursive: true })
    const file = path.join(project, 'AGENTS.md')
    await writeFile(file, 'one\ntwo\n', 'utf8')
    const allowed = agentCandidatePaths(project, nested)
    for (const globalFile of globalAgentsRoots()) assert.ok(allowed.includes(globalFile))
    assert.ok(allowed.includes(file))
    assert.ok(allowed.includes(path.join(nested, 'AGENTS.md')))

    const loaded = await readAgentFile(file, allowed)
    assert.deepEqual(loaded, { path: file, enabled: true, content: 'one\ntwo\n' })

    await saveAgentFile(file, 'edited\n', allowed)
    assert.equal(await readFile(file, 'utf8'), 'edited\n')

    await setAgentEnabled(file, false, allowed)
    assert.equal(existsSync(file), false)
    assert.equal(existsSync(disabledAgentPath(file)), true)
    const whileOff = await readAgentFile(file, allowed)
    assert.equal(whileOff.enabled, false)
    assert.equal(whileOff.content, 'edited\n')

    await saveAgentFile(file, 'edited while off\n', allowed)
    assert.equal(await readFile(disabledAgentPath(file), 'utf8'), 'edited while off\n')

    await setAgentEnabled(file, true, allowed)
    assert.equal(existsSync(file), true)
    assert.equal(existsSync(disabledAgentPath(file)), false)
    assert.equal((await readAgentFile(file, allowed)).content, 'edited while off\n')

    await saveAgentFile(file, '', allowed)
    assert.deepEqual(await readAgentFile(file, allowed), { path: file, enabled: true, content: '' })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('AGENTS.md mutations reject paths outside the session or conflicting file states', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'capinv-agents-guard-'))
  const project = path.join(root, 'project')
  const other = path.join(root, 'other')
  try {
    for (const dir of [project, other]) await mkdir(path.join(dir, '.git'), { recursive: true })
    const file = path.join(project, 'AGENTS.md')
    await writeFile(file, 'project', 'utf8')
    await writeFile(path.join(other, 'AGENTS.md'), 'other', 'utf8')
    const allowed = agentCandidatePaths(project, project)
    await assert.rejects(() => readAgentFile(path.join(other, 'AGENTS.md'), allowed), /不是可管理/)
    await assert.rejects(() => setAgentEnabled(file, 'no', allowed), /布尔值/)
    await writeFile(disabledAgentPath(file), 'conflict', 'utf8')
    await assert.rejects(() => readAgentFile(file, allowed), /同时存在启用和停用文件/)
    await assert.rejects(() => setAgentEnabled(file, false, allowed), /同时存在启用和停用文件/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
