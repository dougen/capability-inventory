import { promises as fs } from 'node:fs'
import path from 'node:path'
import { atomicWriteJson, isRecord, normalizeForCompare, pluginConfigPath } from './util.js'

const EMPTY_CONFIG = { version: 1, approvals: [] }

function sameKey(record, projectRoot, serverName) {
  return normalizeForCompare(record.projectRoot) === normalizeForCompare(projectRoot) && record.serverName === serverName
}

/** The plugin's only settings file: versioned MCP approvals, stored inside the active profile. */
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
    return parsed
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
