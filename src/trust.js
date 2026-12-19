import { promises as fs } from 'node:fs'
import path from 'node:path'
import { atomicWriteJson, isRecord, isSkillName, normalizeForCompare, pluginConfigPath } from './util.js'

const EMPTY_CONFIG = { version: 1, approvals: [], disabledSkills: [], projectDisabledSkills: {}, disabledTools: [] }

function normalizeApprovals(value) {
  return value.filter(record => isRecord(record)
    && typeof record.projectRoot === 'string' && record.projectRoot.trim().length > 0
    && typeof record.serverName === 'string' && record.serverName.length > 0
    && typeof record.fingerprint === 'string' && record.fingerprint.length > 0)
}

function normalizeDisabledTools(value) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some(name => typeof name !== 'string' || !name || name.length > 128)) {
    throw new Error('插件配置文件中的 disabledTools 格式无效。')
  }
  return [...new Set(value)].sort()
}

function normalizeDisabledSkills(value) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some(name => typeof name !== 'string' || !isSkillName(name))) {
    throw new Error('插件配置文件中的 disabledSkills 格式无效。')
  }
  return [...new Set(value)].sort()
}

function normalizeProjectDisabledSkills(value) {
  if (value === undefined) return {}
  if (!isRecord(value)) throw new Error('插件配置文件中的 projectDisabledSkills 格式无效。')
  const normalized = {}
  for (const [root, names] of Object.entries(value)) {
    if (typeof root !== 'string' || !root.trim()) {
      throw new Error('插件配置文件中的项目路径无效。')
    }
    if (!Array.isArray(names) || names.some(name => typeof name !== 'string' || !isSkillName(name))) {
      throw new Error('插件配置文件中的项目停用 Skill 格式无效。')
    }
    const key = normalizeForCompare(root)
    const merged = new Set([...(normalized[key] || []), ...names])
    if (merged.size) normalized[key] = [...merged].sort()
  }
  return normalized
}

function sameKey(record, projectRoot, serverName) {
  return isRecord(record)
    && typeof record.projectRoot === 'string'
    && normalizeForCompare(record.projectRoot) === normalizeForCompare(projectRoot)
    && record.serverName === serverName
}

/** The plugin's single settings file: MCP approvals and global/project skill switches. */
export class TrustStore {
  constructor(file) {
    this.file = file || pluginConfigPath()
    this.queue = Promise.resolve()
  }

  async read() {
    let text
    try {
      text = await fs.readFile(this.file, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return structuredClone(EMPTY_CONFIG)
      throw error
    }
    const parsed = JSON.parse(text)
    if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.approvals)) {
      throw new Error(`插件配置文件格式无效：${this.file}`)
    }
    return {
      version: 1,
      approvals: normalizeApprovals(parsed.approvals),
      disabledSkills: normalizeDisabledSkills(parsed.disabledSkills),
      projectDisabledSkills: normalizeProjectDisabledSkills(parsed.projectDisabledSkills),
      disabledTools: normalizeDisabledTools(parsed.disabledTools),
    }
  }

  async isApproved(projectRoot, serverName, fingerprint) {
    const config = await this.read()
    return config.approvals.some(r => sameKey(r, projectRoot, serverName) && r.fingerprint === fingerprint)
  }

  async approve(projectRoot, serverName, fingerprint) {
    return this.mutate(config => {
      config.approvals = config.approvals.filter(r => !sameKey(r, projectRoot, serverName))
      config.approvals.push({
        projectRoot: path.resolve(projectRoot),
        serverName,
        fingerprint,
        approvedAt: new Date().toISOString(),
      })
    })
  }

  async revoke(projectRoot, serverName) {
    return this.mutate(config => {
      config.approvals = config.approvals.filter(r => !sameKey(r, projectRoot, serverName))
    })
  }

  async removeServer(projectRoot, serverName) {
    return this.revoke(projectRoot, serverName)
  }

  async disabledSkills() {
    return (await this.read()).disabledSkills
  }

  async setSkillEnabled(name, enabled) {
    if (!isSkillName(name)) throw new Error('Skill 名称无效。')
    return this.mutate(config => {
      const disabled = new Set(config.disabledSkills || [])
      if (enabled) disabled.delete(name)
      else disabled.add(name)
      config.disabledSkills = [...disabled].sort()
    })
  }

  async disabledTools() {
    return (await this.read()).disabledTools
  }

  async setToolEnabled(name, enabled) {
    if (typeof name !== 'string' || !name || name.length > 128) throw new Error('工具名称无效。')
    return this.mutate(config => {
      const disabled = new Set(config.disabledTools || [])
      if (enabled) disabled.delete(name)
      else disabled.add(name)
      config.disabledTools = [...disabled].sort()
    })
  }

  async projectDisabledSkills(projectRoot) {
    const config = await this.read()
    return [...(config.projectDisabledSkills[normalizeForCompare(projectRoot)] || [])]
  }

  async setProjectSkillEnabled(projectRoot, name, enabled) {
    if (!isSkillName(name)) throw new Error('Skill 名称无效。')
    if (typeof projectRoot !== 'string' || !projectRoot.trim()) throw new Error('项目路径无效。')
    const key = normalizeForCompare(projectRoot)
    return this.mutate(config => {
      const projects = { ...(config.projectDisabledSkills || {}) }
      const disabled = new Set(projects[key] || [])
      if (enabled) disabled.delete(name)
      else disabled.add(name)
      if (disabled.size) projects[key] = [...disabled].sort()
      else delete projects[key]
      config.projectDisabledSkills = projects
    })
  }

  mutate(fn) {
    const run = async () => {
      let config
      try {
        config = await this.read()
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error
        config = structuredClone(EMPTY_CONFIG)
      }
      fn(config)
      await atomicWriteJson(this.file, config, 0o600)
    }
    const next = this.queue.then(run, run)
    this.queue = next.catch(() => {})
    return next
  }
}
