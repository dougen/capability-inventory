import { errorMessage } from './util.js'

/**
 * Applies the global tool switches to live Agents. Most disabled tools are
 * denied with a scoped restriction so they disappear from the next model
 * request; the reserved `run_code` entry cannot be named by a restriction, so
 * it is blocked by a guard instead.
 */
export class ToolAccess {
  constructor(ctx, trustStore) {
    this.ctx = ctx
    this.trustStore = trustStore
    this.agents = new Map()
    this.events = []
    this.timer = undefined
    this.disposed = false
  }

  attach() {
    if (this.events.length) return
    const schedule = () => this.scheduleSync()
    this.events.push(
      this.ctx.on('agent/created', schedule),
      this.ctx.on('agent/disposed', ({ agent }) => this.removeAgent(agent)),
      this.ctx.on('tools/change', schedule),
    )
    void this.syncAgents().catch(error => {
      this.ctx.logger?.warn?.(`能力清单：同步工具开关失败：${errorMessage(error)}`)
    })
  }

  liveAgents() {
    try {
      return this.ctx.get('agents')?.list?.() ?? []
    } catch {
      return []
    }
  }

  async currentDisabled() {
    try {
      return await this.trustStore.disabledTools()
    } catch (error) {
      this.ctx.logger?.warn?.(`能力清单：读取工具开关失败：${errorMessage(error)}`)
      return []
    }
  }

  scheduleSync() {
    if (this.disposed) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.syncAgents().catch(() => {})
    }, 20)
    this.timer.unref?.()
  }

  async syncAgents() {
    if (this.disposed) return
    const disabled = await this.currentDisabled()
    const live = this.liveAgents()
    for (const agent of this.agents.keys()) {
      if (!live.includes(agent)) this.removeAgent(agent)
    }
    for (const agent of live) this.applyAgent(agent, disabled)
  }

  applyAgent(agent, disabled) {
    const tools = agent?.ctx?.tools
    if (!tools) return
    let state = this.agents.get(agent)
    if (!state) {
      state = { restriction: undefined, denyKey: '', guard: undefined, guardKey: '' }
      this.agents.set(agent, state)
    }
    const deny = [...new Set(disabled.filter(name =>
      typeof name === 'string' && name && name !== 'run_code'))].sort()
    const denyKey = JSON.stringify(deny)
    if (state.denyKey !== denyKey) {
      try { state.restriction?.() } catch {}
      state.restriction = undefined
      state.denyKey = denyKey
      if (deny.length && typeof tools.restrict === 'function') {
        try { state.restriction = tools.restrict({ deny }) } catch (error) {
          this.ctx.logger?.warn?.(`能力清单：限制工具失败：${errorMessage(error)}`)
        }
      }
    }
    const names = [...new Set(disabled.filter(name => typeof name === 'string' && name))].sort()
    const guardKey = JSON.stringify(names)
    if (state.guardKey !== guardKey) {
      try { state.guard?.() } catch {}
      state.guard = undefined
      state.guardKey = guardKey
      if (names.length && typeof tools.guard === 'function') {
        const blocked = new Set(names)
        try {
          state.guard = tools.guard(execution => {
            const name = execution?.name
            return blocked.has(name) ? `工具 "${name}" 已在能力清单中关闭。` : undefined
          })
        } catch (error) {
          this.ctx.logger?.warn?.(`能力清单：注册工具拦截失败：${errorMessage(error)}`)
        }
      }
    }
  }

  removeAgent(agent) {
    const state = this.agents.get(agent)
    if (!state) return
    try { state.restriction?.() } catch {}
    try { state.guard?.() } catch {}
    this.agents.delete(agent)
  }

  async setToolEnabled(name, enabled) {
    await this.trustStore.setToolEnabled(name, enabled)
    await this.syncAgents()
    return { name, enabled }
  }

  dispose() {
    this.disposed = true
    clearTimeout(this.timer)
    this.timer = undefined
    for (const agent of [...this.agents.keys()]) this.removeAgent(agent)
    for (const off of this.events.splice(0)) {
      try { off?.() } catch {}
    }
  }
}
