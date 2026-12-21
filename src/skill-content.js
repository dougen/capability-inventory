import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { errorMessage } from './util.js'

const SKILL_VIEW_LIMIT = 4096
const MARKDOWN_FILE = /\.(?:md|markdown)$/i
const READ_TIMEOUT_MS = 5000

function readError(message, status, code) {
  return Object.assign(new Error(message), { status, code })
}

/**
 * Decides how a listed skill can be viewed: raw local Markdown file,
 * provider body for a file on another execution host, or the model-facing
 * content of a runtime/generated skill.
 */
export function skillViewKind(skill) {
  if (typeof skill?.path !== 'string' || !MARKDOWN_FILE.test(skill.path)) return 'dynamic'
  if (skill.provider === 'runtime' || skill.source === 'runtime') return 'dynamic'
  const base = skill.resourceBase
  if (base?.kind === 'directory' && base.host !== undefined) return 'remote'
  return 'file'
}

/**
 * Opaque handles for listing-time skill origins. The browser only receives the
 * handle, never a caller-supplied path or scope object to pass back.
 */
export class SkillViewStore {
  constructor(limit = SKILL_VIEW_LIMIT) {
    this.limit = limit
    this.byOrigin = new Map()
    this.byToken = new Map()
  }

  register(origin, name, descriptor) {
    let bucket = this.byOrigin.get(origin)
    if (!bucket) {
      bucket = new Map()
      this.byOrigin.set(origin, bucket)
    }
    let token = bucket.get(name)
    if (!token) {
      token = randomUUID()
      bucket.set(name, token)
    }
    this.byToken.delete(token)
    this.byToken.set(token, { origin, name, descriptor })
    this.prune()
    return token
  }

  get(token) {
    if (typeof token !== 'string' || !token) return undefined
    const entry = this.byToken.get(token)
    if (!entry) return undefined
    this.byToken.delete(token)
    this.byToken.set(token, entry)
    return entry.descriptor
  }

  prune() {
    while (this.byToken.size > this.limit) {
      const oldest = this.byToken.keys().next().value
      const entry = this.byToken.get(oldest)
      this.byToken.delete(oldest)
      const bucket = this.byOrigin.get(entry.origin)
      if (bucket?.get(entry.name) === oldest) bucket.delete(entry.name)
      if (bucket?.size === 0) this.byOrigin.delete(entry.origin)
    }
  }
}

function fileReadReason(error) {
  switch (error?.code) {
    case 'ENOENT': return '文件不存在'
    case 'EACCES':
    case 'EPERM': return '没有读取权限'
    case 'EISDIR': return '路径不是文件'
    default: return errorMessage(error)
  }
}

/**
 * Reads one skill on demand: raw local Markdown for local file-backed skills,
 * or the provider's current model-facing content for runtime, generated, and
 * remote-host skills.
 */
export async function readSkillContent(entry, { getSkill, readFile = file => fs.readFile(file, 'utf8') } = {}) {
  if (!entry) throw readError('该 Skill 已变化，请关闭后重新打开。', 404, 'SKILL_VIEW_EXPIRED')
  if (entry.kind === 'file') {
    try {
      const content = await readFile(entry.path, 'utf8')
      return {
        name: entry.name,
        kind: 'file',
        path: entry.path,
        provider: entry.provider,
        source: entry.path,
        content,
      }
    } catch (error) {
      throw readError(
        `无法读取 Skill 文件（${entry.path}）：${fileReadReason(error)}。`,
        error?.code === 'ENOENT' ? 404 : 500,
        'SKILL_READ_FAILED',
      )
    }
  }
  if (typeof getSkill !== 'function') {
    throw readError('无法读取 Skill 内容：Skill 服务不可用。', 503, 'SKILL_SERVICE_UNAVAILABLE')
  }
  let definition
  try {
    definition = await getSkill(entry.name, { ...entry.lookup, signal: AbortSignal.timeout(READ_TIMEOUT_MS) })
  } catch (error) {
    throw readError(`无法读取 Skill 内容：${errorMessage(error)}。`, 500, 'SKILL_READ_FAILED')
  }
  if (!definition || typeof definition.content !== 'string') {
    throw readError('无法读取 Skill 内容：提供者没有返回这个 Skill（可能已被删除或失效）。', 404, 'SKILL_CONTENT_UNAVAILABLE')
  }
  const kind = entry.kind === 'remote' ? 'remote' : 'dynamic'
  return {
    name: entry.name,
    kind,
    path: kind === 'remote' ? entry.path : '',
    provider: entry.provider,
    source: entry.source,
    content: definition.content,
  }
}
