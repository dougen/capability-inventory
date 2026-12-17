import { errorMessage, projectRootFor } from './util.js'

function startsProjectSkill(skill) {
  return String(skill?.source ?? '').startsWith('project')
}

/**
 * Applies the plugin's skill switches to every consumer of `ctx.skills`:
 * globally disabled skills are hidden everywhere, while project settings only
 * hide project-sourced skills inside that project. The inventory uses the
 * saved raw methods so it can still show disabled entries and re-enable them.
 */
export class SkillAccess {
  constructor(ctx, trustStore) {
    this.ctx = ctx
    this.trustStore = trustStore
    const traceable = ctx.get?.('skills')
    const service = traceable?.[Symbol.for('cordis.original')] || traceable
    this.service = service
    this.raw = null
    if (service) {
      const proto = Object.getPrototypeOf(service)
      const raw = {}
      for (const key of ['list', 'snapshot', 'get']) {
        const fn = typeof proto?.[key] === 'function' ? proto[key] : service[key]
        raw[key] = typeof fn === 'function' ? fn.bind(service) : undefined
      }
      if (raw.list && raw.snapshot && raw.get) this.raw = raw
    }
    this.saved = null
    this.wrappers = null
    this.warned = new Set()
  }

  warnOnce(message) {
    if (this.warned.has(message)) return
    this.warned.add(message)
    this.ctx.logger?.warn?.(`capability-inventory: ${message}`)
  }

  async globalDisabled() {
    try {
      return new Set(await this.trustStore.disabledSkills())
    } catch (error) {
      this.warnOnce(`全局 Skill 配置读取失败：${errorMessage(error)}`)
      return new Set()
    }
  }

  async projectDisabled(projectRoot) {
    if (!projectRoot) return new Set()
    try {
      return new Set(await this.trustStore.projectDisabledSkills(projectRoot))
    } catch (error) {
      this.warnOnce(`项目 Skill 配置读取失败：${errorMessage(error)}`)
      return new Set()
    }
  }

  async projectSettings(projectRoot) {
    if (!projectRoot) return { disabled: [], error: '' }
    try {
      return { disabled: await this.trustStore.projectDisabledSkills(projectRoot), error: '' }
    } catch (error) {
      const message = errorMessage(error)
      this.warnOnce(`项目 Skill 配置读取失败：${message}`)
      return { disabled: [], error: message }
    }
  }

  async setGlobalSkillEnabled(name, enabled) {
    await this.trustStore.setSkillEnabled(name, enabled)
  }

  async setProjectSkillEnabled(projectRoot, name, enabled) {
    await this.trustStore.setProjectSkillEnabled(projectRoot, name, enabled)
  }

  rawSnapshot(options = {}) {
    return this.raw ? this.raw.snapshot(options) : Promise.resolve({ skills: [], complete: false })
  }

  rawList(options = {}) {
    return this.raw ? this.raw.list(options) : Promise.resolve([])
  }

  rawGet(name, options = {}) {
    return this.raw ? this.raw.get(name, options) : Promise.resolve(undefined)
  }

  async hiddenFor(options) {
    const global = await this.globalDisabled()
    const cwd = typeof options?.cwd === 'string' ? options.cwd : ''
    const project = cwd ? await this.projectDisabled(projectRootFor(cwd)) : new Set()
    return { global, project }
  }

  hidden(skill, hidden) {
    if (hidden.global.has(skill.name)) return true
    return startsProjectSkill(skill) && hidden.project.has(skill.name)
  }

  install() {
    if (!this.service || !this.raw) return false
    const raw = this.raw
    const wrappers = {
      snapshot: async (options = {}) => {
        const result = await raw.snapshot(options)
        const hidden = await this.hiddenFor(options)
        if (!hidden.global.size && !hidden.project.size) return result
        return { ...result, skills: result.skills.filter(skill => !this.hidden(skill, hidden)) }
      },
      list: async (options = {}) => {
        const result = await raw.list(options)
        const hidden = await this.hiddenFor(options)
        if (!hidden.global.size && !hidden.project.size) return result
        return result.filter(skill => !this.hidden(skill, hidden))
      },
      get: async (name, options = {}) => {
        const result = await raw.get(name, options)
        if (!result) return result
        const hidden = await this.hiddenFor(options)
        return this.hidden(result, hidden) ? undefined : result
      },
    }
    const saved = new Map()
    try {
      for (const key of Object.keys(wrappers)) {
        saved.set(key, Object.getOwnPropertyDescriptor(this.service, key))
        Object.defineProperty(this.service, key, {
          configurable: true,
          writable: true,
          enumerable: saved.get(key)?.enumerable ?? false,
          value: wrappers[key],
        })
      }
    } catch (error) {
      for (const [key, descriptor] of saved) {
        try {
          if (descriptor) Object.defineProperty(this.service, key, descriptor)
          else delete this.service[key]
        } catch {}
      }
      this.warnOnce(`安装 Skill 开关过滤失败：${errorMessage(error)}`)
      return false
    }
    this.saved = saved
    this.wrappers = wrappers
    return true
  }

  dispose() {
    if (!this.saved || !this.wrappers || !this.service) return
    const proto = Object.getPrototypeOf(this.service)
    for (const [key, descriptor] of this.saved) {
      const own = Object.getOwnPropertyDescriptor(this.service, key)
      if (!own || own.value !== this.wrappers[key]) continue
      try {
        if (typeof proto?.[key] === 'function') delete this.service[key]
        else if (descriptor) Object.defineProperty(this.service, key, descriptor)
        else delete this.service[key]
      } catch {}
    }
    this.saved = null
    this.wrappers = null
  }
}
