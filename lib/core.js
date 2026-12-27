import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

export const OFFICIAL_SITE_HOME = 'https://apixd.top'
export const OFFICIAL_SITE_URL = 'https://apixd.top/rewards'
export const OFFICIAL_API_BASE = 'https://apixd.top/portal-api/'
/** Kept as an alias for callers that only need the default endpoint. */
export const API_BASE = OFFICIAL_API_BASE
export const OFFICIAL_DOCS_URL = 'https://apixd.top/docs'
export const MODEL_API_BASE_URL = 'https://api.apixd.top/v1'
export const TIME_ZONE = 'Asia/Shanghai'
export const MAX_LOGS = 40
export const MAX_AUTO_ATTEMPTS = 5
const RETRY_DELAYS_MS = [2 * 60e3, 8 * 60e3, 20 * 60e3, 60 * 60e3]
const BEIJING_OFFSET_MS = 8 * 3600e3
const DAY_MS = 24 * 3600e3

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const ERROR_TEXT = {
  EXPIRED: '登录状态已失效，请重新登录 apixd.top 并更新 Cookie。',
  UNAUTHORIZED: 'Cookie 无效或已过期，请更新 Cookie。',
  UNAUTHENTICATED: 'Cookie 无效或已过期，请更新 Cookie。',
  NOT_LOGGED_IN: 'Cookie 无效或已过期，请更新 Cookie。',
  INVALID_TOKEN: 'Cookie 无效或已过期，请更新 Cookie。',
  SESSION_EXPIRED: '登录状态已失效，请重新登录 apixd.top 并更新 Cookie。',
  AUTH_REQUIRED: '需要登录，请更新 Cookie。',
  FORBIDDEN: '当前账号无权执行此操作。',
  ACCOUNT_DISABLED: '账号已停用，无法签到。',
  SLOW: '请求过于频繁，已进入冷却。',
  BAD_INPUT: '请求参数未被服务端接受。',
  REJECTED: '请求未被服务端接受，请稍后重试。',
  INSUFFICIENT_BALANCE: '账户余额或积分不足。',
}
const AUTH_CODES = new Set([
  'EXPIRED', 'UNAUTHORIZED', 'UNAUTHENTICATED', 'NOT_LOGGED_IN',
  'INVALID_TOKEN', 'SESSION_EXPIRED', 'AUTH_REQUIRED', 'ACCOUNT_DISABLED',
])
const ALREADY_CODES = new Set([
  'ALREADY_CHECKED', 'ALREADY_CHECKED_IN', 'ALREADY_SIGNED_IN', 'ALREADY_CHECKIN',
  'ALREADY_CLAIMED', 'REWARD_ALREADY_CLAIMED', 'CHECKED_IN', 'CHECKIN_ALREADY_DONE',
])

/** Error raised for a failed apixd portal request. Never carries the Cookie. */
export class PortalError extends Error {
  constructor(code, message, { transient = false, auth = false, already = false, retryAfterSec = 0, httpStatus = 0 } = {}) {
    super(message)
    this.name = 'PortalError'
    this.code = code
    this.transient = transient
    this.auth = auth
    this.already = already
    this.retryAfterSec = retryAfterSec
    this.httpStatus = httpStatus
  }
}

/** Beijing time has no DST, so a fixed +08:00 offset is exact. */
export function shanghaiParts(ms) {
  const d = new Date(ms + BEIJING_OFFSET_MS)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth() + 1
  const day = d.getUTCDate()
  const hour = d.getUTCHours()
  const minute = d.getUTCMinutes()
  return {
    date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    year, month, day, hour, minute,
    minutes: hour * 60 + minute,
  }
}

export function parseScheduleTime(value) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value ?? ''))
  if (!m) throw new Error('自动签到时间格式应为 HH:MM（例如 00:05）。')
  return { hour: Number(m[1]), minute: Number(m[2]) }
}

/** Validate the editable Portal API base. Credentials are only sent over HTTPS. */
export function normalizeApiBase(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('API 基础地址不能为空。')
  let u
  try { u = new URL(raw.trim()) } catch { throw new Error('API 基础地址不是有效的 URL。') }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]'
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw new Error('API 基础地址必须使用 https://（本机调试可用 http://localhost 或 http://127.0.0.1）。')
  if (u.username || u.password) throw new Error('API 基础地址不能包含用户名或密码。')
  if (u.search || u.hash) throw new Error('API 基础地址不能包含查询参数或 # 片段。')
  if (!u.pathname.endsWith('/')) u.pathname += '/'
  return u.toString()
}

/** Accept the Cookie value, or a copied "Cookie: ..." header line. */
export function parseCookieInput(raw) {
  if (typeof raw !== 'string') throw new Error('Cookie 必须是字符串。')
  let v = raw.trim()
  v = v.replace(/^cookie\s*:\s*/i, '').trim()
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1).trim()
  }
  if (!v) throw new Error('Cookie 不能为空。')
  if (v.length > 16384) throw new Error('Cookie 过长，请只粘贴 apixd.top 的 Cookie 值。')
    if (/[\r\n\0]/.test(v)) throw new Error('Cookie 只能是一行，请不要包含换行。')
    if (!/^[\x20-\x7e]+$/.test(v)) throw new Error('Cookie 中包含不支持的字符，请重新从浏览器复制。')
    // A Cookie header must look like "name=value; name2=value2": no whitespace inside names or values.
    if (!/^[^=;\s]+=[^;\s]*(?:;\s*[^=;\s]+=[^;\s]*)*$/.test(v)) throw new Error('Cookie 格式不正确，应类似 name=value; name2=value2。')
    if (!/(?:^|;\s*)[^=;\s]+=[^;]*/.test(v)) throw new Error('Cookie 格式不正确，应类似 name=value; name2=value2。')
  return v
}

/** Model API keys are optional and only stored locally; they are never logged or returned to the UI. */
export function parseApiKeyInput(raw) {
  if (typeof raw !== 'string') throw new Error('API 密钥必须是字符串。')
  let v = raw.trim().replace(/^bearer\s+/i, '').trim()
  if (!v) throw new Error('API 密钥不能为空。')
  if (v.length > 512) throw new Error('API 密钥过长。')
  if (!/^[\x21-\x7e]+$/.test(v)) throw new Error('API 密钥中不能包含空格、换行或非 ASCII 字符。')
  return v
}

export function amountToPoints(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  return Math.round(n * 1000 * 10) / 10
}

export function formatPoints(points) {
  const n = Number(points)
  if (!Number.isFinite(n)) return ''
  return n.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' 积分'
}

function defaultState(now) {
  return {
    version: 1,
    cookie: '',
    apiKey: '',
    apiKeyUpdatedAt: 0,
    enabled: true,
    scheduleTime: '00:05',
    apiBase: OFFICIAL_API_BASE,
    lastDoneDate: '',
    lastDoneAt: 0,
    lastDoneBy: '',
    lastReward: null,
    lastAttempt: null,
    lastError: null,
    snapshot: null,
    retry: { date: '', count: 0, nextAt: 0 },
    lastCookieRotatedAt: 0,
    recoveredAt: 0,
    logs: [],
    createdAt: now,
    updatedAt: now,
  }
}

function normalizeSnapshot(snap, now) {
  if (!snap || typeof snap !== 'object') return null
  const st = snap.streak && typeof snap.streak === 'object' ? snap.streak : {}
  const g = snap.group91 && typeof snap.group91 === 'object' ? snap.group91 : {}
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null)
  return {
    checkedToday: !!st.checked_today,
    current: num(st.current),
    longest: num(st.longest),
    total: num(st.total),
    todayPoints: amountToPoints(st.today_amount),
    nextDay: num(st.next_day),
    nextPoints: amountToPoints(st.next_amount),
    ladderPoints: Array.isArray(st.ladder) ? st.ladder.map(amountToPoints).filter((v) => v !== null) : [],
    remainingPoints: amountToPoints(g.remaining),
    group91Active: g.active === true,
    walletBalance: num(snap.balance),
    uid: textField(snap.uid) || '',
    nextResetAt: typeof snap.next_reset_at === 'string' ? snap.next_reset_at : null,
    fetchedAt: now,
  }
}

function describeNetworkError(err) {
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return '网络请求超时，请检查网络或代理。'
  const code = err?.cause?.code || err?.code || ''
  const map = {
    ENOTFOUND: '无法解析 apixd.top，请检查网络。',
    ECONNREFUSED: '连接被拒绝，请检查网络或代理。',
    ECONNRESET: '网络连接被重置，稍后重试。',
    ETIMEDOUT: '连接超时，请检查网络或代理。',
    UND_ERR_CONNECT_TIMEOUT: '连接 apixd.top 超时，请检查网络或代理。',
    CERT_HAS_EXPIRED: 'TLS 证书校验失败。',
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'TLS 证书校验失败。',
  }
  return map[code] || ('网络请求失败' + (code ? `（${code}）` : '') + '，稍后重试。')
}

/** Extract cookie name/value pairs the server asked us to set (rotation). */
export function extractSetCookiePairs(res) {
  let raw = []
  try {
    if (typeof res?.headers?.getSetCookie === 'function') raw = res.headers.getSetCookie()
    else {
      const v = res?.headers?.get?.('set-cookie')
      if (v) raw = [v]
    }
  } catch {}
  const pairs = []
  for (const line of raw) {
    if (typeof line !== 'string') continue
    const first = line.split(';')[0].trim()
    const eq = first.indexOf('=')
    if (eq <= 0) continue
    const name = first.slice(0, eq).trim()
    const value = first.slice(eq + 1).trim()
    if (!/^[A-Za-z0-9_.-]+$/.test(name) || !value || value === 'deleted') continue
    pairs.push({ name, value })
  }
  return pairs
}

/** Merge newly issued cookies into the stored Cookie header. Only touches cookies we already hold or apixd's session cookie. */
export function mergeRotatedCookie(cookieHeader, pairs) {
  if (!cookieHeader || !Array.isArray(pairs) || !pairs.length) return cookieHeader
  const parts = cookieHeader.split(';').map((p) => p.trim()).filter(Boolean)
  const map = new Map()
  for (const p of parts) {
    const eq = p.indexOf('=')
    if (eq > 0) map.set(p.slice(0, eq).trim(), p.slice(eq + 1).trim())
  }
  let changed = false
  for (const { name, value } of pairs) {
    const known = map.has(name) || name === '__Host-xdmember' || name === 'xdmember'
    if (!known) continue
    if (map.get(name) !== value) { map.set(name, value); changed = true }
  }
  if (!changed) return cookieHeader
  return Array.from(map, ([k, v]) => k + '=' + v).join('; ')
}

export class CheckinService {
  constructor({ dataDir, fetchImpl, now = () => Date.now(), requestTimeoutMs = 25000, onCookieChange = null } = {}) {
    if (!dataDir) throw new Error('dataDir is required')
    this.dataDir = dataDir
    this.statePath = path.join(dataDir, 'state.json')
    this.fetchImpl = fetchImpl || ((input, init) => globalThis.fetch(input, init))
    this.now = now
    this.requestTimeoutMs = requestTimeoutMs
    this.onCookieChange = typeof onCookieChange === 'function' ? onCookieChange : null
    this.immediateOnStart = true
    this.autoRecover = true
    this.busy = false
    this.destroyed = false
    this.timer = null
    this.kickTimer = null
    this.state = this.load()
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.statePath, 'utf8'))
      const base = defaultState(this.now())
      if (!raw || typeof raw !== 'object') return base
      const merged = { ...base, ...raw }
      merged.retry = { date: '', count: 0, nextAt: 0, ...(raw.retry || {}) }
      merged.logs = Array.isArray(raw.logs) ? raw.logs.slice(-MAX_LOGS) : []
      merged.enabled = raw.enabled !== false
      merged.scheduleTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.scheduleTime) ? raw.scheduleTime : '00:05'
      merged.cookie = typeof raw.cookie === 'string' ? raw.cookie : ''
      try { merged.apiBase = normalizeApiBase(raw.apiBase ?? OFFICIAL_API_BASE) } catch { merged.apiBase = OFFICIAL_API_BASE }
      return merged
    } catch {
      return defaultState(this.now())
    }
  }

  persist() {
    fs.mkdirSync(this.dataDir, { recursive: true })
    const tmp = this.statePath + '.tmp'
    this.state.updatedAt = this.now()
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { encoding: 'utf8', mode: 0o600 })
    fs.renameSync(tmp, this.statePath)
    try { fs.chmodSync(this.statePath, 0o600) } catch {}
  }

  log(level, text) {
    this.state.logs.push({ at: this.now(), level, text: String(text).slice(0, 600) })
    if (this.state.logs.length > MAX_LOGS) this.state.logs = this.state.logs.slice(-MAX_LOGS)
  }

  nextRunAt(now = this.now()) {
    const s = this.state
    if (!s.cookie || !s.enabled) return null
    if (s.lastError?.kind === 'auth') return null
    const p = shanghaiParts(now)
    const { hour, minute } = parseScheduleTime(s.scheduleTime)
    const due = Date.UTC(p.year, p.month - 1, p.day, hour - 8, minute, 0, 0)
    if (s.lastDoneDate === p.date) return due + DAY_MS
    if (s.retry?.date === p.date) {
      if (s.retry.count >= MAX_AUTO_ATTEMPTS) return null
      if (s.retry.nextAt > now) return s.retry.nextAt
    }
    if (now >= due) return now
    return due
  }

  publicState() {
    const s = this.state
    return {
      configured: !!s.cookie,
      enabled: s.enabled,
      scheduleTime: s.scheduleTime,
      immediateOnStart: this.immediateOnStart !== false,
      autoRecover: this.autoRecover !== false,
      timeZone: TIME_ZONE,
      apiBase: s.apiBase,
      endpoints: {
        rewards: s.apiBase + 'rewards',
        checkin: s.apiBase + 'rewards/checkin',
      },
      siteUrl: OFFICIAL_SITE_URL,
      siteHome: OFFICIAL_SITE_HOME,
      docsUrl: OFFICIAL_DOCS_URL,
      modelApiBaseUrl: MODEL_API_BASE_URL,
      lastDoneDate: s.lastDoneDate,
      lastDoneAt: s.lastDoneAt,
      lastDoneBy: s.lastDoneBy,
      lastReward: s.lastReward,
      lastAttempt: s.lastAttempt,
      lastError: s.lastError,
      snapshot: s.snapshot,
      retry: s.retry,
      logs: s.logs.slice(-MAX_LOGS),
      busy: this.busy,
      now: this.now(),
      today: shanghaiParts(this.now()).date,
      nextRunAt: this.nextRunAt(),
      cookieUpdatedAt: s.cookieUpdatedAt || 0,
      lastCookieRotatedAt: s.lastCookieRotatedAt || 0,
      recoveredAt: s.recoveredAt || 0,
      recoveredFrom: s.recoveredFrom || '',
      apiKeyConfigured: !!s.apiKey,
      apiKeyUpdatedAt: s.apiKeyUpdatedAt || 0,
      maxAutoAttempts: MAX_AUTO_ATTEMPTS,
    }
  }

  start({ immediate = false } = {}) {
    if (this.timer || this.destroyed) return
    this.kickTimer = setTimeout(() => {
      this.kickTimer = null
      this.tick({ force: immediate }).catch(() => {})
    }, 1500)
    this.timer = setInterval(() => { this.tick().catch(() => {}) }, 20000)
    if (typeof this.timer.unref === 'function') this.timer.unref()
    if (this.kickTimer && typeof this.kickTimer.unref === 'function') this.kickTimer.unref()
  }

  destroy() {
    this.destroyed = true
    if (this.timer) clearInterval(this.timer)
    if (this.kickTimer) clearTimeout(this.kickTimer)
    this.timer = null
    this.kickTimer = null
  }

  kickSoon(delay = 300, opts = {}) {
    if (this.destroyed) return
    if (this.kickTimer) clearTimeout(this.kickTimer)
    this.kickTimer = setTimeout(() => {
      this.kickTimer = null
      this.tick(opts).catch(() => {})
    }, delay)
    if (typeof this.kickTimer.unref === 'function') this.kickTimer.unref()
  }

  /** Adopt a fresh Cookie obtained from the backup pool and clear the auth pause. */
  applyRecoveredCookie(cookie, { source = 'pool', at = null } = {}) {
    const parsed = parseCookieInput(cookie)
    const s = this.state
    s.cookie = parsed
    s.cookieUpdatedAt = at || this.now()
    s.lastError = null
    s.retry = { date: '', count: 0, nextAt: 0 }
    s.recoveredAt = this.now()
    s.recoveredFrom = source
    this._wasAuthPaused = false
    this.log('info', '已用 CK 备份池中的 Cookie 自动恢复登录，等待验证并签到。')
    this.persist()
    this.kickSoon(300, { force: true })
    return this.publicState()
  }

  updateSettings({ cookie, enabled, scheduleTime, apiBase, apiKey, clearApiKey } = {}) {
    const s = this.state
    let resetAccount = false
    let apiChanged = false
    let cookieChanged = false
    let apiKeyChanged = false
    if (apiBase !== undefined) {
      const parsed = normalizeApiBase(apiBase)
      if (parsed !== s.apiBase) {
        s.apiBase = parsed
        // Never send a Cookie saved for the old API origin to a new origin.
        s.cookie = ''
        s.cookieUpdatedAt = 0
        resetAccount = true
        apiChanged = true
      }
    }
    if (cookie !== undefined && cookie !== null && String(cookie).trim() !== '') {
      const parsed = parseCookieInput(cookie)
      if (parsed !== s.cookie) {
        s.cookie = parsed
        s.cookieUpdatedAt = this.now()
        resetAccount = true
        cookieChanged = true
      }
    }
    if (enabled !== undefined) {
      if (typeof enabled !== 'boolean') throw new Error('enabled 必须是布尔值。')
      s.enabled = enabled
    }
    if (scheduleTime !== undefined) {
      parseScheduleTime(scheduleTime)
      s.scheduleTime = scheduleTime
    }
    if (clearApiKey === true) {
      if (s.apiKey) { s.apiKey = ''; s.apiKeyUpdatedAt = 0; apiKeyChanged = true }
    } else if (apiKey !== undefined && apiKey !== null && String(apiKey).trim() !== '') {
      const parsedKey = parseApiKeyInput(apiKey)
      if (parsedKey !== s.apiKey) { s.apiKey = parsedKey; s.apiKeyUpdatedAt = this.now(); apiKeyChanged = true }
    }
    if (resetAccount) {
      s.lastDoneDate = ''
      s.lastDoneAt = 0
      s.lastDoneBy = ''
      s.lastReward = null
      s.lastAttempt = null
      s.lastError = null
      s.snapshot = null
      s.retry = { date: '', count: 0, nextAt: 0 }
      if (apiChanged) this.log('info', '已更新 API 基础地址；旧 Cookie 与签到缓存已清空。')
      if (cookieChanged) this.log('info', '已更新 Cookie，等待验证与签到。')
    }
    if (apiKeyChanged) this.log('info', clearApiKey === true ? '已清除模型 API 密钥。' : '已更新模型 API 密钥（仅保存在本机）。')
    this.persist()
    this.kickSoon()
    return this.publicState()
  }

  disconnect() {
    const s = this.state
    s.cookie = ''
    s.cookieUpdatedAt = 0
    s.lastDoneDate = ''
    s.lastDoneAt = 0
    s.lastDoneBy = ''
    s.lastReward = null
    s.lastAttempt = null
    s.lastError = null
    s.snapshot = null
    s.retry = { date: '', count: 0, nextAt: 0 }
    this.log('info', '已清除保存的 Cookie，自动签到已停止。')
    this.persist()
    return this.publicState()
  }

  clearLogs() {
    this.state.logs = []
    this.persist()
    return this.publicState()
  }

  async verifyModelApiKey() {
    const key = this.state.apiKey
    if (!key) return { ok: false, error: '尚未保存模型 API 密钥。' }
    let res
    try {
      res = await this.fetchImpl(MODEL_API_BASE_URL + '/models', {
        method: 'GET',
        headers: { 'Authorization': 'Bearer ' + key, 'Accept': 'application/json', 'Cache-Control': 'no-store' },
        signal: AbortSignal.timeout(20000),
      })
    } catch (err) {
      return { ok: false, error: '验证请求失败：' + describeNetworkError(err) }
    }
    let json = null
    try { json = JSON.parse(await res.text()) } catch {}
    const code = typeof json?.error === 'string' ? json.error : (json?.error?.code || json?.error?.type || '')
    if (res.status === 401 || res.status === 403 || ['UNAUTHORIZED', 'INVALID_API_KEY', 'INVALID_TOKEN', 'EXPIRED', 'FORBIDDEN', 'ACCOUNT_DISABLED'].includes(code)) {
      return { ok: false, error: 'API 密钥无效或无权限（HTTP ' + res.status + '）。' }
    }
    if (!res.ok) {
      const detail = json?.error?.message || json?.message || ('HTTP ' + res.status)
      return { ok: false, error: '模型 API 校验未通过：' + String(detail).slice(0, 180) }
    }
    const count = Array.isArray(json?.data) ? json.data.length : (Array.isArray(json?.models) ? json.models.length : 0)
    return { ok: true, message: 'API 密钥验证通过' + (count ? '，当前可用模型 ' + count + ' 个' : '') + '。' }
  }

  parseRetryAfter(value, now) {
    if (value === null || value === undefined || value === '') return 0
    const text = String(value).trim()
    if (/^\d+$/.test(text)) return Math.min(86400, Number(text))
    const t = Date.parse(text)
    if (Number.isFinite(t)) return Math.max(0, Math.min(86400, Math.ceil((t - now) / 1000)))
    return 0
  }

  async request(method, endpoint, body, opts = {}) {
    const cookie = opts.cookie !== undefined ? opts.cookie : this.state.cookie
    const apiBase = opts.apiBase !== undefined ? opts.apiBase : this.state.apiBase
    if (!cookie) throw new PortalError('NO_COOKIE', '尚未配置 Cookie。', { auth: true })
    const now = this.now()
    const apiOrigin = new URL(apiBase).origin
    let sentCookie = cookie
    let res
    try {
      res = await this.fetchImpl(apiBase + endpoint, {
        method,
        headers: {
          'Accept': 'application/json, text/plain, */*',
          'Content-Type': 'application/json',
          'X-XD-Web': '1',
          'Origin': apiOrigin,
          'Referer': apiOrigin + '/rewards',
          'User-Agent': USER_AGENT,
          'Accept-Language': 'zh-CN,zh;q=0.9',
          'Cache-Control': 'no-store',
          'Cookie': cookie,
        },
        body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
        redirect: 'manual',
        signal: AbortSignal.timeout(opts.timeoutMs || this.requestTimeoutMs),
      })
    } catch (err) {
      throw new PortalError('NETWORK', describeNetworkError(err), { transient: true })
    }

    // If apixd rotated the session cookie on this response, adopt it immediately so
    // the next request uses the fresh value and the old one never goes stale in our store.
    if (opts.trackRotation === true || (opts.cookie === undefined && opts.cookieBase === undefined)) {
      const rotated = extractSetCookiePairs(res)
      if (rotated.length) {
        const merged = mergeRotatedCookie(sentCookie, rotated)
        if (merged !== sentCookie) {
          sentCookie = merged
          this.state.cookie = merged
          this.state.cookieUpdatedAt = now
          this.state.lastCookieRotatedAt = now
          try { this.persist() } catch {}
          try { this.onCookieChange?.(merged, this.state) } catch {}
        }
      }
    }

    if (res.status >= 300 && res.status < 400) {
      throw new PortalError('REDIRECT', '会话校验失败或站点发生跳转，请更新 Cookie。', { auth: true, httpStatus: res.status })
    }

    let text
    try { text = await res.text() } catch (err) {
      throw new PortalError('NETWORK', describeNetworkError(err), { transient: true, httpStatus: res.status })
    }
    let json = null
    try { json = JSON.parse(text) } catch {}
    const code = typeof json?.error === 'string' ? json.error : ''
    const retryAfterSec = this.parseRetryAfter(res.headers?.get?.('retry-after'), now) ||
      this.parseRetryAfter(json?.retry_after, now)

    if (res.status === 401 || AUTH_CODES.has(code)) {
      throw new PortalError(code || 'UNAUTHORIZED', ERROR_TEXT[code] || '登录状态已失效，请更新 Cookie。', {
        auth: true, httpStatus: res.status, retryAfterSec,
      })
    }
    if (ALREADY_CODES.has(code)) {
      throw new PortalError(code, ERROR_TEXT[code] || '今天已经签到过了。', { already: true, httpStatus: res.status })
    }
    if (res.status === 429 || code === 'SLOW') {
      throw new PortalError(code || 'RATE_LIMIT', ERROR_TEXT.SLOW, { transient: true, httpStatus: res.status, retryAfterSec })
    }
    if (!json || typeof json !== 'object') {
      throw new PortalError('BAD_RESPONSE', `apixd 返回了无法识别的内容（HTTP ${res.status}），可能正在维护或需要安全验证，请稍后重试。`, {
        transient: res.status >= 500 || res.ok, httpStatus: res.status,
      })
    }
    if (code) {
      throw new PortalError(code, ERROR_TEXT[code] || `apixd 未接受请求（${code}）。`, {
        transient: res.status >= 500 || res.status === 408, httpStatus: res.status,
      })
    }
    if (!res.ok || !Object.hasOwn(json, 'data')) {
      throw new PortalError('HTTP_' + res.status, `apixd 请求未成功（HTTP ${res.status}）。`, {
        transient: res.status >= 500 || res.status === 408 || res.status === 409, httpStatus: res.status,
      })
    }
    return json.data
  }

  applySnapshot(data, now) {
    const snap = normalizeSnapshot(data, now)
    if (snap) this.state.snapshot = snap
    return snap
  }

  scheduleAutoRetry(now, p, err) {
    const s = this.state
    let r = s.retry && s.retry.date === p.date ? { ...s.retry } : { date: p.date, count: 0, nextAt: 0 }
    r.count += 1
    if (r.count >= MAX_AUTO_ATTEMPTS) {
      r.nextAt = 0
      s.retry = r
      return `今日自动尝试已达 ${MAX_AUTO_ATTEMPTS} 次，暂不再自动重试，可稍后手动签到。`
    }
    const hinted = err.retryAfterSec > 0 ? err.retryAfterSec * 1000 : 0
    const fallback = RETRY_DELAYS_MS[Math.min(r.count - 1, RETRY_DELAYS_MS.length - 1)]
    const delay = Math.min(6 * 3600e3, Math.max(30e3, hinted || fallback))
    r.nextAt = now + delay
    s.retry = r
    return `将在约 ${Math.max(1, Math.round(delay / 60e3))} 分钟后自动重试。`
  }

  /**
   * Periodic check. With { force: true } (used when DSH starts) the daily
   * schedule time is ignored and a not-yet-done account checks in immediately;
   * a day that is already done is never submitted twice, and backoff/auth
   * pauses are still respected until recovery clears them.
   */
  async tick({ force = false } = {}) {
    if (this.destroyed || this.busy) return
    const s = this.state
    if (!s.enabled || !s.cookie) return
    const now = this.now()
    const p = shanghaiParts(now)
    if (s.lastDoneDate === p.date) return
    if (s.lastError?.kind === 'auth') return
    const { hour, minute } = parseScheduleTime(s.scheduleTime)
    if (!force && p.minutes < hour * 60 + minute) return
    if (s.retry?.date === p.date) {
      if (s.retry.count >= MAX_AUTO_ATTEMPTS) return
      if (s.retry.nextAt && now < s.retry.nextAt) return
    }
    await this.runCheckin('auto')
  }

  async checkinNow() {
    if (this.busy) return { ok: false, busy: true, error: '已有签到任务正在进行，请稍候。', state: this.publicState() }
    return this.runCheckin('manual')
  }

  async runCheckin(trigger) {
    const s = this.state
    const now = this.now()
    const p = shanghaiParts(now)
    let outcome
    this.busy = true
    try {
      const before = await this.request('GET', 'rewards')
      this.applySnapshot(before, now)
      if (s.snapshot?.checkedToday) {
        s.lastDoneDate = p.date
        s.lastDoneAt = now
        s.lastDoneBy = 'observed'
        s.lastError = null
        s.retry = { date: '', count: 0, nextAt: 0 }
        s.lastAttempt = { at: now, ok: true, trigger, message: '今天已经签到过了，无需重复签到。' }
        this.log('info', '检测到今日已签到，跳过重复提交。')
        this.persist()
        outcome = { ok: true, already: true, message: '今天已经签到过了，无需重复签到。' }
      } else {
        let result
        try {
          result = await this.request('POST', 'rewards/checkin', {})
        } catch (err) {
          if (err instanceof PortalError && err.already) {
            s.lastDoneDate = p.date
            s.lastDoneAt = now
            s.lastDoneBy = 'observed'
            s.lastError = null
            s.retry = { date: '', count: 0, nextAt: 0 }
            s.lastAttempt = { at: now, ok: true, trigger, message: '今天已经签到过了，无需重复签到。' }
            this.log('info', '服务端提示今日已签到，无需重复提交。')
            this.persist()
            this.busy = false
            return { ok: true, already: true, message: '今天已经签到过了，无需重复签到。', state: this.publicState() }
          }
          throw err
        }
        if (result?.snapshot) {
          this.applySnapshot(result.snapshot, now)
        } else {
          try { this.applySnapshot(await this.request('GET', 'rewards'), now) } catch {}
        }
        const day = Number(result?.streak_day ?? s.snapshot?.current ?? 0) || 0
        const points = amountToPoints(result?.reward_amount)
        const grantedDraw = !!result?.granted_streak_draw
        s.lastDoneDate = p.date
        s.lastDoneAt = now
        s.lastDoneBy = trigger
        s.lastReward = { day, points, grantedDraw, at: now, by: trigger }
        if (s.snapshot) {
          s.snapshot.checkedToday = true
          if (day) s.snapshot.current = day
          if (points !== null) s.snapshot.todayPoints = points
        }
        s.lastError = null
        s.retry = { date: '', count: 0, nextAt: 0 }
        const msg = '签到成功：第 ' + (day || '?') + ' 天到账 ' + (points !== null ? '+' + formatPoints(points) : '奖励') +
          (grantedDraw ? '，额外获得 1 次满签幸运抽奖' : '')
        s.lastAttempt = { at: now, ok: true, trigger, message: msg }
        this.log('success', msg)
        this.persist()
        outcome = { ok: true, message: msg }
      }
    } catch (err) {
      const pe = err instanceof PortalError
        ? err
        : new PortalError('UNEXPECTED', err?.message || String(err), { transient: false })
      let message = pe.message
      let kind = pe.auth ? 'auth' : pe.transient ? 'transient' : 'fatal'
      if (trigger === 'auto') {
        if (pe.transient) {
          message += ' ' + this.scheduleAutoRetry(now, p, pe)
        } else {
          s.retry = { date: p.date, count: MAX_AUTO_ATTEMPTS, nextAt: 0 }
          if (pe.auth) message += ' 自动签到已暂停，更新 Cookie 后会恢复。'
        }
      } else if (pe.auth) {
        s.retry = { date: p.date, count: MAX_AUTO_ATTEMPTS, nextAt: 0 }
      }
      s.lastError = { at: this.now(), code: pe.code, kind, message }
      s.lastAttempt = { at: now, ok: false, trigger, message }
      this.log('error', (trigger === 'auto' ? '自动签到失败：' : '签到失败：') + message)
      try { this.persist() } catch (e) { console.warn('[apixd-checkin] persist failed:', e?.message) }
      if (pe.auth) { try { this.onAuthError?.(this) } catch {} }
      if (pe.auth) this._wasAuthPaused = true
      outcome = { ok: false, error: message, code: pe.code }
    } finally {
      this.busy = false
    }
    if (outcome.ok) { try { this.onCheckinSuccess?.(this, outcome) } catch {} }
    outcome.state = this.publicState()
    return outcome
  }

  async refreshStatus() {
    if (this.busy) return { ok: false, busy: true, error: '已有任务正在进行，请稍候。', state: this.publicState() }
    this.busy = true
    let outcome
    try {
      const now = this.now()
      const p = shanghaiParts(now)
      const data = await this.request('GET', 'rewards')
      this.applySnapshot(data, now)
      if (this.state.snapshot?.checkedToday) {
        this.state.lastDoneDate = p.date
        this.state.lastDoneAt = now
        this.state.lastDoneBy = 'observed'
        this.state.retry = { date: '', count: 0, nextAt: 0 }
        this.log('info', '状态已刷新：今日已签到。')
        outcome = { ok: true, message: '今日已签到。' }
      } else {
        this.log('info', '状态已刷新：今日尚未签到。')
        outcome = { ok: true, message: '今日尚未签到，到点后会自动签到。' }
      }
      this.state.lastError = null
      this.persist()
    } catch (err) {
      const pe = err instanceof PortalError ? err : new PortalError('UNEXPECTED', err?.message || String(err))
      this.state.lastError = { at: this.now(), code: pe.code, kind: pe.auth ? 'auth' : pe.transient ? 'transient' : 'fatal', message: pe.message }
      if (pe.auth) {
        const p = shanghaiParts(this.now())
        this.state.retry = { date: p.date, count: MAX_AUTO_ATTEMPTS, nextAt: 0 }
      }
      this.log('error', '刷新状态失败：' + pe.message)
      try { this.persist() } catch {}
      if (pe.auth) { try { this.onAuthError?.(this) } catch {} }
      if (pe.auth) this._wasAuthPaused = true
      outcome = { ok: false, error: pe.message, code: pe.code }
    } finally {
      this.busy = false
    }
    outcome.state = this.publicState()
    return outcome
  }

  /**
   * Quietly refresh the reward snapshot (including group91 remaining points)
   * without writing log entries. Used by the dashboard to keep every account's
   * points current. An expired login pauses automation, just like refreshStatus.
   */
  async syncPoints() {
    if (this.busy) return { ok: false, busy: true }
    this.busy = true
    try {
      const now = this.now()
      const p = shanghaiParts(now)
      const data = await this.request('GET', 'rewards')
      this.applySnapshot(data, now)
      if (this.state.snapshot?.checkedToday) {
        this.state.lastDoneDate = p.date
        this.state.lastDoneAt = now
        this.state.lastDoneBy = 'observed'
        this.state.retry = { date: '', count: 0, nextAt: 0 }
      }
      this.state.lastError = null
      this.state.retry = { date: '', count: 0, nextAt: 0 }
      try { this.onRewardsRead?.(this) } catch {}
      // This read just proved the Cookie works (or rotated it). If the account was in an
      // auth pause — e.g. a backup restored between ticks — resume today's check-in now.
      const wasAuthPaused = !!this._wasAuthPaused
      this._wasAuthPaused = false
      if (wasAuthPaused) this.kickSoon(200, { force: true })
      this.persist()
      return { ok: true }
    } catch (err) {
      const pe = err instanceof PortalError ? err : new PortalError('UNEXPECTED', err?.message || String(err))
      if (pe.auth) {
        this._wasAuthPaused = true
        const p = shanghaiParts(this.now())
        this.state.lastError = { at: this.now(), code: pe.code, kind: 'auth', message: pe.message }
        this.state.retry = { date: p.date, count: MAX_AUTO_ATTEMPTS, nextAt: 0 }
        try { this.persist() } catch {}
        try { this.onAuthError?.(this) } catch {}
      }
      return { ok: false, error: pe.message, code: pe.code }
    } finally {
      this.busy = false
    }
  }
}

function textField(value) {
  if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 180)
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function maskCookieHeader(cookie) {
  if (typeof cookie !== 'string' || !cookie) return ''
  return cookie.split(';').map((part) => {
    const p = part.trim()
    const eq = p.indexOf('=')
    if (eq <= 0) return '••••'
    const name = p.slice(0, eq)
    const value = p.slice(eq + 1)
    const tail = value.length > 6 ? value.slice(-4) : ''
    return name + '=' + '••••••••' + tail
  }).join('; ')
}

/**
 * Parse one or more Cookie values from pasted text / exported files. Accepts:
 *  - raw Cookie header value(s), one per line, optional "Cookie:" prefix
 *  - JSON exported by this plugin { account, cookie, exportedAt }
 *  - JSON arrays of strings or of such objects
 * Returns raw cookie header strings (deduplicated, order preserved).
 */
export function parseImportedCookies(text) {
  const out = []
  const seen = new Set()
  const push = (raw) => {
    if (typeof raw !== 'string') return
    let v = raw.trim().replace(/^cookie\s*:\s*/i, '').trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1).trim()
    if (!v) return
    try { v = parseCookieInput(v) } catch { return }
    if (seen.has(v)) return
    seen.add(v)
    out.push(v)
  }
  const walk = (value, depth = 0) => {
    if (depth > 4 || value == null) return
    if (typeof value === 'string') {
      const s = value.trim()
      if (!s) return
      if (s.startsWith('{') || s.startsWith('[')) {
        try { return walk(JSON.parse(s), depth + 1) } catch {}
      }
      for (const line of s.split(/\r?\n/)) {
        const t = line.trim()
        if (!t || t.startsWith('#') || t.startsWith('//')) continue
        push(t)
      }
      return
    }
    if (Array.isArray(value)) { for (const x of value) walk(x, depth + 1); return }
    if (typeof value === 'object') {
      for (const key of ['cookie', 'Cookie', 'cookieHeader', 'cookie_header', 'value']) {
        if (typeof value[key] === 'string' && value[key].trim()) { push(value[key]); return }
      }
      if (Array.isArray(value.cookies)) return walk(value.cookies, depth + 1)
      if (Array.isArray(value.accounts)) return walk(value.accounts, depth + 1)
    }
  }
  walk(text)
  return out
}

/** Pull stable account identifiers out of profile/bootstrap responses. */
export function extractIdentity(raw) {
  if (!raw || typeof raw !== 'object') return {}
  const candidates = [raw, raw.member, raw.user, raw.profile, raw.account, raw.data].filter((v) => v && typeof v === 'object')
  const pick = (...keys) => {
    for (const obj of candidates) {
      for (const key of keys) {
        const value = textField(obj[key])
        if (value) return value
      }
    }
    return ''
  }
  const email = pick('email', 'mail', 'member_email')
  const username = pick('username', 'user_name', 'handle', 'account')
  const nickname = pick('nickname', 'display_name', 'displayName', 'name')
  const uid = pick('id', 'uid', 'user_id', 'member_id', 'account_id')
  const identity = {}
  if (email) identity.email = email
  if (username) identity.username = username
  if (nickname) identity.nickname = nickname
  if (uid) identity.uid = uid
  identity.label = email || username || nickname || (uid ? 'UID ' + uid : '')
  return identity
}

export function identityKey(identity) {
  if (!identity || typeof identity !== 'object') return ''
  if (identity.uid) return 'uid:' + String(identity.uid).toLowerCase()
  if (identity.email) return 'email:' + String(identity.email).toLowerCase()
  if (identity.username) return 'user:' + String(identity.username).toLowerCase()
  return ''
}

function storedIdentity(identity) {
  const out = {}
  for (const key of ['email', 'username', 'nickname', 'uid']) {
    if (identity && typeof identity[key] === 'string' && identity[key]) out[key] = identity[key]
  }
  return out
}

/**
 * Owns several independent CheckinService instances. Each account has its own
 * Cookie, scheduler, reward snapshot and logs under accounts/<id>/state.json.
 * The login window is ephemeral; only a verified session is copied into an
 * account file, and it is closed as soon as the account is recognized.
 */
export class AccountManager {
  constructor({ dataDir, fetchImpl, now = () => Date.now(), requestTimeoutMs = 25000, loginProvider = null, autoStart = true } = {}) {
    if (!dataDir) throw new Error('dataDir is required')
    this.dataDir = dataDir
    this.accountsDir = path.join(dataDir, 'accounts')
    this.indexPath = path.join(dataDir, 'accounts.json')
    this.fetchImpl = fetchImpl || ((input, init) => globalThis.fetch(input, init))
    this.now = now
    this.requestTimeoutMs = requestTimeoutMs
    this.loginProvider = loginProvider
    this.autoStart = autoStart !== false
    this.services = new Map()
    this.polling = false
    this.login = { pending: false, startedAt: 0, error: '', handle: null, lastTested: '', nextTryAt: 0, timer: null, lastResult: null, mode: 'add', targetId: '' }
    this.needsPersist = false
    this.index = this.loadIndex()
    this.probe = new CheckinService({ dataDir: path.join(dataDir, '.login-probe'), fetchImpl: this.fetchImpl, now: this.now, requestTimeoutMs: this.requestTimeoutMs })
    this.blank = new CheckinService({ dataDir: path.join(dataDir, '.blank'), fetchImpl: this.fetchImpl, now: this.now, requestTimeoutMs: this.requestTimeoutMs })
    this.applyDefaultsToBlank()
    for (const meta of this.index.accounts) this.createService(meta.id, this.autoStart)
    this.recovering = false
    this.recoverTimer = null
    if (this.needsPersist) this.persistIndex()
  }

  defaultIndex() {
    return {
      version: 2,
      defaults: { enabled: true, scheduleTime: '00:05', apiBase: OFFICIAL_API_BASE, apiKey: '', apiKeyUpdatedAt: 0, exportDir: '', immediateOnStart: true, autoRecover: true, poolDirs: [], autoLearnPool: true },
      accounts: [],
      activeAccountId: '',
      pool: [],
    }
  }

  loadIndex() {
    const base = this.defaultIndex()
    try {
      const raw = JSON.parse(fs.readFileSync(this.indexPath, 'utf8'))
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.accounts)) throw new Error('bad index')
      base.defaults = { ...base.defaults, ...(raw.defaults || {}) }
      if (typeof base.defaults.enabled !== 'boolean') base.defaults.enabled = true
      try { parseScheduleTime(base.defaults.scheduleTime) } catch { base.defaults.scheduleTime = '00:05' }
      try { base.defaults.apiBase = normalizeApiBase(base.defaults.apiBase || OFFICIAL_API_BASE) } catch { base.defaults.apiBase = OFFICIAL_API_BASE }
      base.defaults.exportDir = typeof raw.defaults?.exportDir === 'string' && path.isAbsolute(raw.defaults.exportDir) ? raw.defaults.exportDir : ''
      base.defaults.immediateOnStart = raw.defaults?.immediateOnStart !== false
      base.defaults.autoRecover = raw.defaults?.autoRecover !== false
      base.defaults.autoLearnPool = raw.defaults?.autoLearnPool !== false
      base.defaults.poolDirs = Array.isArray(raw.defaults?.poolDirs) ? raw.defaults.poolDirs.filter((d) => typeof d === 'string' && d.trim()) : []
      base.pool = Array.isArray(raw.pool) ? raw.pool.filter((e) => e && typeof e === 'object' && typeof e.cookie === 'string' && e.cookie).slice(0, 500) : []
      const seen = new Set()
      for (const meta of raw.accounts) {
        if (!meta || typeof meta.id !== 'string' || !/^[a-z0-9-]{6,80}$/i.test(meta.id) || seen.has(meta.id)) continue
        seen.add(meta.id)
        base.accounts.push({
          id: meta.id,
          label: textField(meta.label) || 'apixd 账号',
          identity: storedIdentity(meta.identity),
          createdAt: Number(meta.createdAt) || this.now(),
          updatedAt: Number(meta.updatedAt) || this.now(),
        })
      }
      base.activeAccountId = base.accounts.some((a) => a.id === raw.activeAccountId) ? raw.activeAccountId : (base.accounts[0]?.id || '')
      return base
    } catch {
      // No readable index: migrate the old single-account state, if it had a Cookie.
      try {
        const legacyPath = path.join(this.dataDir, 'state.json')
        const legacy = JSON.parse(fs.readFileSync(legacyPath, 'utf8'))
        if (legacy && typeof legacy.cookie === 'string' && legacy.cookie) {
          const id = crypto.randomUUID()
          const dir = path.join(this.accountsDir, id)
          fs.mkdirSync(dir, { recursive: true })
          fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(legacy, null, 2), { encoding: 'utf8', mode: 0o600 })
          base.accounts.push({ id, label: '账号 1', identity: {}, createdAt: this.now(), updatedAt: this.now() })
          base.activeAccountId = id
          this.needsPersist = true
        }
      } catch {}
      return base
    }
  }

  persistIndex() {
    fs.mkdirSync(this.dataDir, { recursive: true })
    const tmp = this.indexPath + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(this.index, null, 2), { encoding: 'utf8', mode: 0o600 })
    fs.renameSync(tmp, this.indexPath)
    try { fs.chmodSync(this.indexPath, 0o600) } catch {}
  }

  createService(id, start = true) {
    const svc = new CheckinService({
      dataDir: path.join(this.accountsDir, id),
      fetchImpl: this.fetchImpl,
      now: this.now,
      requestTimeoutMs: this.requestTimeoutMs,
    })
    svc.onCookieChange = (cookie, state) => { this.rememberCookie(cookie, id, 'rotated', state) }
    svc.onCheckinSuccess = () => { this.rememberCookie(svc.state.cookie, id, 'checkin', svc.state) }
    svc.onRewardsRead = (s) => { this.rememberCookie(s.state.cookie, id, 'verify', s.state) }
    svc.onAuthError = () => { this.scheduleRecovery() }
    this.services.set(id, svc)
    svc.immediateOnStart = this.index.defaults.immediateOnStart !== false
    svc.autoRecover = this.index.defaults.autoRecover !== false
    if (start && this.autoStart) svc.start({ immediate: svc.immediateOnStart })
    return svc
  }

  applyDefaultsToBlank() {
    this.blank.state.enabled = this.index.defaults.enabled
    this.blank.state.scheduleTime = this.index.defaults.scheduleTime
    this.blank.state.apiBase = this.index.defaults.apiBase
    this.blank.state.apiKey = this.index.defaults.apiKey || ''
    this.blank.state.apiKeyUpdatedAt = this.index.defaults.apiKeyUpdatedAt || 0
  }

  activeService(id) {
    const target = id || this.index.activeAccountId
    if (!target) return null
    return this.services.get(target) || null
  }

  loginPublic() {
    return {
      pending: !!this.login.pending,
      startedAt: this.login.startedAt || 0,
      error: this.login.error || '',
      lastResult: this.login.lastResult || null,
      mode: this.login.mode || 'add',
      targetId: this.login.targetId || '',
    }
  }

  publicState() {
    const svc = this.activeService()
    const base = svc ? svc.publicState() : this.blank.publicState()
    const accounts = this.index.accounts.map((meta) => {
      const p = this.services.get(meta.id).publicState()
      return {
        id: meta.id,
        label: meta.label,
        identity: meta.identity,
        createdAt: meta.createdAt,
        enabled: p.enabled,
        configured: p.configured,
        busy: p.busy,
        scheduleTime: p.scheduleTime,
        lastDoneDate: p.lastDoneDate,
        lastDoneAt: p.lastDoneAt,
        lastDoneBy: p.lastDoneBy,
        lastReward: p.lastReward,
        lastError: p.lastError,
        snapshot: p.snapshot,
        uid: (p.snapshot && p.snapshot.uid) || (meta.identity && meta.identity.uid) || '',
        points: p.snapshot && p.snapshot.remainingPoints !== null && p.snapshot.remainingPoints !== undefined ? p.snapshot.remainingPoints : null,
        walletBalance: p.snapshot && p.snapshot.walletBalance !== null && p.snapshot.walletBalance !== undefined ? p.snapshot.walletBalance : null,
        apiKeyConfigured: p.apiKeyConfigured,
      }
    })
    return {
      ...base,
      accounts,
      activeAccountId: this.index.activeAccountId || '',
      accountCount: accounts.length,
      login: this.loginPublic(),
      canWebLogin: !!this.loginProvider?.available,
      loginUnavailableReason: this.loginProvider?.reason || '',
    }
  }

  updateSettings({ cookie, enabled, scheduleTime, apiBase, apiKey, clearApiKey, accountId } = {}) {
    const svc = this.activeService(accountId)
    if (svc) {
      svc.updateSettings({ cookie, enabled, scheduleTime, apiBase, apiKey, clearApiKey })
      this.index.defaults = { enabled: svc.state.enabled, scheduleTime: svc.state.scheduleTime, apiBase: svc.state.apiBase }
      this.persistIndex()
      this.applyDefaultsToBlank()
      return this.publicState()
    }
    const d = this.index.defaults
    if (enabled !== undefined) {
      if (typeof enabled !== 'boolean') throw new Error('enabled 必须是布尔值。')
      d.enabled = enabled
    }
    if (scheduleTime !== undefined) {
      parseScheduleTime(scheduleTime)
      d.scheduleTime = scheduleTime
    }
    if (apiBase !== undefined) d.apiBase = normalizeApiBase(apiBase)
    if (clearApiKey === true) { d.apiKey = ''; d.apiKeyUpdatedAt = 0 }
    else if (apiKey !== undefined && apiKey !== null && String(apiKey).trim() !== '') {
      d.apiKey = parseApiKeyInput(apiKey)
      d.apiKeyUpdatedAt = this.now()
    }
    let cookieToAdd = ''
    if (cookie !== undefined && cookie !== null && String(cookie).trim() !== '') cookieToAdd = parseCookieInput(cookie)
    this.persistIndex()
    this.applyDefaultsToBlank()
    if (cookieToAdd) this.addManualAccount(cookieToAdd)
    return this.publicState()
  }

  addManualAccount(cookie) {
    const id = crypto.randomUUID()
    const now = this.now()
    const meta = { id, label: 'apixd 账号 ' + (this.index.accounts.length + 1), identity: {}, createdAt: now, updatedAt: now }
    this.index.accounts.push(meta)
    this.index.activeAccountId = id
    const svc = this.createService(id, false)
    svc.updateSettings({ cookie, enabled: this.index.defaults.enabled, scheduleTime: this.index.defaults.scheduleTime, apiBase: this.index.defaults.apiBase, apiKey: this.index.defaults.apiKey || undefined })
    if (this.autoStart) svc.start()
    this.persistIndex()
    return id
  }

  selectAccount(id) {
    if (!this.services.has(id)) throw new Error('账号不存在。')
    this.index.activeAccountId = id
    this.persistIndex()
    return this.publicState()
  }

  removeAccount(id) {
    const target = id || this.index.activeAccountId
    const svc = this.services.get(target)
    if (!svc) return this.publicState()
    svc.destroy()
    this.services.delete(target)
    try { fs.rmSync(path.join(this.accountsDir, target), { recursive: true, force: true }) } catch {}
    this.index.accounts = this.index.accounts.filter((a) => a.id !== target)
    if (this.index.activeAccountId === target) this.index.activeAccountId = this.index.accounts[0]?.id || ''
    this.persistIndex()
    return this.publicState()
  }

  disconnectActive(accountId) {
    const svc = this.activeService(accountId)
    if (svc) svc.disconnect()
    return this.publicState()
  }

  clearLogs(accountId) {
    const svc = this.activeService(accountId)
    if (svc) svc.clearLogs()
    return this.publicState()
  }

  /** Change plugin-wide automation switches (stored in index.defaults, applied to every account). */
  setAutomationFlags({ immediateOnStart, autoRecover, autoLearnPool } = {}) {
    const d = this.index.defaults
    if (immediateOnStart !== undefined) {
      if (typeof immediateOnStart !== 'boolean') throw new Error('immediateOnStart 必须是布尔值。')
      d.immediateOnStart = immediateOnStart
    }
    if (autoRecover !== undefined) {
      if (typeof autoRecover !== 'boolean') throw new Error('autoRecover 必须是布尔值。')
      d.autoRecover = autoRecover
    }
    if (autoLearnPool !== undefined) {
      if (typeof autoLearnPool !== 'boolean') throw new Error('autoLearnPool 必须是布尔值。')
      d.autoLearnPool = autoLearnPool
    }
    this.persistIndex()
    for (const svc of this.services.values()) {
      svc.immediateOnStart = d.immediateOnStart !== false
      svc.autoRecover = d.autoRecover !== false
    }
    return this.publicState()
  }

  async checkinNow(accountId) {
    const svc = this.activeService(accountId)
    if (!svc) return { ok: false, error: '请先添加 apixd 账号。', state: this.publicState() }
    const result = await svc.checkinNow()
    return { ...result, state: this.publicState() }
  }

  async refreshStatus(accountId) {
    const svc = this.activeService(accountId)
    if (!svc) return { ok: false, error: '请先添加 apixd 账号。', state: this.publicState() }
    const result = await svc.refreshStatus()
    return { ...result, state: this.publicState() }
  }

  async refreshAllPoints() {
    let refreshed = 0
    const failed = []
    for (const meta of this.index.accounts) {
      const svc = this.services.get(meta.id)
      if (!svc || !svc.state.cookie) { failed.push(meta.label); continue }
      const result = await svc.syncPoints()
      if (result.ok) refreshed += 1
      else if (!result.busy) failed.push(meta.label)
    }
    return { ok: failed.length === 0, refreshed, failed, state: this.publicState() }
  }

  /** The saved Cookie of one account for the user's own migration use. */
  exportCookie(accountId) {
    const svc = this.activeService(accountId)
    if (!svc || !svc.state.cookie) return { ok: false, error: '该账号没有已保存的 Cookie，请先登录。' }
    const meta = this.index.accounts.find((a) => a.id === (accountId || this.index.activeAccountId))
    return { ok: true, cookie: svc.state.cookie, label: meta ? meta.label : 'apixd 账号' }
  }

  /** Suggested default export folder: remembered folder, else the user's Documents. */
  suggestedExportDir(homeDir) {
    const remembered = this.index.defaults.exportDir
    if (remembered) {
      try { if (fs.statSync(remembered).isDirectory()) return remembered } catch {}
    }
    const home = homeDir || process.env.USERPROFILE || process.env.HOME || ''
    return home ? path.join(home, 'Documents', 'apixd-ck') : path.join(this.dataDir, 'exports')
  }

  setExportDir(dir) {
    if (typeof dir !== 'string' || !dir.trim() || !path.isAbsolute(dir.trim())) throw new Error('导出位置必须是完整的绝对路径。')
    const clean = path.resolve(dir.trim())
    let stat
    try { stat = fs.statSync(clean) } catch { throw new Error('导出文件夹不存在：' + clean) }
    if (!stat.isDirectory()) throw new Error('所选位置不是文件夹：' + clean)
    this.index.defaults.exportDir = clean
    this.persistIndex()
    return clean
  }

  /**
   * In-page folder browser for the CK export dialog: list fixed drives and the
   * subdirectories of one directory. This is the fallback (and alternative)
   * to the native Windows picker, and works in any environment.
   */
  browseFolders(inputDir) {
    return this._browseDir(inputDir, 'directory')
  }

  /**
   * Directory chooser for the batch import dialog: unlike the export browser
   * it returns files too, so the user can tick the CK files to import.
   */
  browseFiles(inputDir) {
    return this._browseDir(inputDir, 'files')
  }

  /**
   * Batch export every selected account to one chosen folder. Two layouts:
   *  - 'combined' (default): one file holding every selected account, JSON
   *    [{ account, cookie, exportedAt }] or TXT (one cookie per line, # name).
   *  - 'separate': one file per account, named apixd-ck-<account>.txt/.json
   *    (duplicate names get a numeric suffix so nothing is silently replaced).
   * Existing files are never overwritten unless opts.overwrite === true.
   * Returns a report listing each written file and each skipped conflict.
   */
  exportCookiesBatch(accountIds, { dir, format = 'txt', layout = 'combined', overwrite = false } = {}) {
    const ids = Array.isArray(accountIds) ? accountIds.filter((x) => typeof x === 'string' && x) : []
    if (!ids.length) return { ok: false, error: '请至少选择一个账号。' }
    if (typeof dir !== 'string' || !dir.trim() || !path.isAbsolute(dir.trim())) return { ok: false, error: '保存文件夹必须是完整绝对路径。' }
    const destDir = path.resolve(dir.trim().replace(/^["']|["']$/g, ''))
    let stat = null
    try { stat = fs.statSync(destDir) } catch {}
    if (stat && !stat.isDirectory()) return { ok: false, error: '所选位置不是文件夹：' + destDir }
    let fmt = String(format || '').toLowerCase() === 'json' ? 'json' : 'txt'
    const mode = layout === 'separate' ? 'separate' : 'combined'
    const now = this.now()
    const stamp = new Date(now + BEIJING_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ')
    const entries = []
    const invalid = []
    for (const id of ids) {
      const exp = this.exportCookie(id)
      const meta = this.index.accounts.find((a) => a.id === id)
      if (!exp.ok) { invalid.push({ id, label: meta ? meta.label : 'apixd 账号' }); continue }
      entries.push({ id, label: exp.label, cookie: exp.cookie })
    }
    if (!entries.length) return { ok: false, error: '所选账号都没有可导出的 Cookie（请先登录或批量导入）。' }
    if (!stat) {
      try { fs.mkdirSync(destDir, { recursive: true }) } catch (err) { return { ok: false, error: '无法创建导出文件夹：' + (err?.message || String(err)) } }
    }

    const timestamp = now
    const plannedNames = new Set()
    const plan = []
    if (mode === 'combined') {
      const name = 'apixd-ck-all-' + new Date(now + BEIJING_OFFSET_MS).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-') + '.' + fmt
      plan.push({ name, accounts: entries })
    } else {
      for (const e of entries) {
        const base = 'apixd-ck-' + String(e.label || 'account').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 50) || 'account'
        let n = 0
        let name = base + '.' + fmt
        while (plannedNames.has(name.toLowerCase())) { n += 1; name = base + '-' + (n + 1) + '.' + fmt }
        plannedNames.add(name.toLowerCase())
        plan.push({ name, accounts: [e] })
      }
    }
    // Conflict check happens before writing anything: all-or-nothing unless overwrite.
    const conflicts = plan.map((p) => path.join(destDir, p.name)).filter((p) => { try { return fs.existsSync(p) } catch { return false } })
    if (conflicts.length && !overwrite) {
      return { ok: false, needConfirm: true, conflicts, dir: destDir, format: fmt, layout: mode, error: '目标文件已存在：' + conflicts.join('；') }
    }
    const files = []
    try {
      for (const p of plan) {
        const dest = path.join(destDir, p.name)
        let content
        if (fmt === 'json') {
          content = JSON.stringify(p.accounts.map((e) => ({ account: e.label, site: OFFICIAL_SITE_HOME, cookie: e.cookie, exportedAt: new Date(now).toISOString() })), null, 2) + '\n'
        } else if (mode === 'combined') {
          content = '# apixd CK batch export · ' + stamp + ' (Beijing) · ' + p.accounts.length + ' account(s)\r\n' +
            p.accounts.map((e) => '# ' + String(e.label).replace(/[\r\n]+/g, ' ') + '\r\n' + e.cookie).join('\r\n') + '\r\n'
        } else {
          content = p.accounts[0].cookie + '\n'
        }
        const tmp = dest + '.apixd-tmp-' + crypto.randomBytes(4).toString('hex')
        fs.writeFileSync(tmp, content, { encoding: 'utf8', mode: 0o600 })
        fs.renameSync(tmp, dest)
        try { fs.chmodSync(dest, 0o600) } catch {}
        files.push({ path: dest, name: p.name, accounts: p.accounts.map((e) => e.label), bytes: Buffer.byteLength(content, 'utf8') })
      }
    } catch (err) {
      return { ok: false, error: '写入文件失败：' + (err?.message || String(err)), files }
    }
    this.index.defaults.exportDir = destDir
    this.persistIndex()
    for (const e of entries) {
      const svc = this.services.get(e.id)
      try {
        if (svc) {
          svc.log('info', '批量导出：账号「' + e.label + '」的 CK 已写入 ' + destDir + '（' + fmt.toUpperCase() + '，' + (mode === 'combined' ? '合集' : '每账号单独文件') + '，仅本机保存）。')
          svc.persist()
        }
      } catch {}
    }
    return { ok: true, dir: destDir, format: fmt, layout: mode, files, accounts: entries.map((e) => ({ id: e.id, label: e.label })), invalid, exportedAt: now }
  }

  _browseDir(inputDir, mode = 'directory') {
    const roots = []
    const seen = new Set()
    const addRoot = (p, label) => {
      const key = p.toLowerCase()
      if (seen.has(key)) return
      try { if (!fs.statSync(p).isDirectory()) return } catch { return }
      seen.add(key)
      roots.push({ path: p, label: label || p })
    }
    if (process.platform === 'win32') {
      for (let c = 67; c <= 90; c++) { // A..Z
        const letter = String.fromCharCode(c)
        addRoot(letter + ':/', letter + ':')
      }
      const sysDrive = (process.env.SystemDrive || 'C:').replace(/\\$/, '')
      if (/^[A-Za-z]:$/.test(sysDrive)) addRoot(sysDrive.replace(':', '') + ':', sysDrive)
    } else {
      addRoot('/', '/')
      const home = process.env.HOME || ''
      if (home) addRoot(home, home)
    }
    let target = ''
    if (typeof inputDir === 'string' && inputDir.trim() && path.isAbsolute(inputDir.trim())) {
      target = path.resolve(inputDir.trim())
    } else {
      target = path.resolve(this.suggestedExportDir())
    }
    // Walk up until an existing directory is found (the suggested folder may not exist yet).
    let dir = target
    for (let i = 0; i < 40; i++) {
      try { if (fs.statSync(dir).isDirectory()) break } catch {}
      const up = path.dirname(dir)
      if (up === dir) break
      dir = up
    }
    let dirs = []
    let files = []
    try {
      dirs = fs.readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('$') && d.name !== 'System Volume Information')
        .map((d) => ({ name: d.name, path: path.join(dir, d.name) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
      if (mode === 'files') {
        const allFiles = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile())
        files = allFiles.map((d) => {
          let size = 0
          try { size = fs.statSync(path.join(dir, d.name)).size } catch {}
          return { name: d.name, path: path.join(dir, d.name), size, ck: /\.(txt|json)$/i.test(d.name) }
        }).sort((a, b) => (Number(b.ck) - Number(a.ck)) || a.name.localeCompare(b.name, 'zh-CN'))
      }
    } catch (err) {
      return { ok: false, error: '无法读取文件夹：' + (err?.message || String(err)) }
    }
    const parent = path.dirname(dir)
    const rootKey = dir.replace(/[\\/]+$/, '').toLowerCase()
    return { ok: true, dir, parent: parent === dir || roots.some((r) => r.path.replace(/[\\/]+$/, '').toLowerCase() === rootKey) ? '' : parent, dirs, roots, files }
  }

  /**
   * Write one account's Cookie to a user-chosen file. format 'txt' writes the
   * raw Cookie header value; 'json' writes a small object with the account
   * name, cookie and timestamps. Existing files are only replaced when
   * opts.overwrite === true (the UI asks the user in that case).
   * Returns { ok, path, bytes, ... } and never logs the cookie itself.
   */
  writeCookieFile(accountId, { path: target, format = 'txt', overwrite = false } = {}) {
    const exp = this.exportCookie(accountId)
    if (!exp.ok) return { ok: false, error: exp.error || '该账号没有可导出的 Cookie。' }
    if (typeof target !== 'string' || !target.trim()) return { ok: false, error: '请填写保存路径，或点击「选择保存位置…」。' }
    const raw = target.trim().replace(/^["']|["']$/g, '')
    if (!path.isAbsolute(raw)) return { ok: false, error: '保存路径必须是完整绝对路径，例如 D:\\apixd-ck\\account.txt。' }
    let dest = path.resolve(raw)
    let stat = null
    try { stat = fs.statSync(dest) } catch {}
    if (stat) {
      if (stat.isDirectory()) return { ok: false, error: '目标是文件夹，请填写带文件名的完整路径。' }
      if (!overwrite) return { ok: false, needConfirm: true, exists: true, path: dest, error: '目标文件已存在：' + dest }
    }
    let fmt = String(format || '').toLowerCase()
    if (fmt !== 'json') fmt = 'txt'
    if (!path.extname(dest)) dest += fmt === 'json' ? '.json' : '.txt'
    const now = this.now()
    const content = fmt === 'json'
      ? JSON.stringify({
          account: exp.label,
          site: OFFICIAL_SITE_HOME,
          cookie: exp.cookie,
          exportedAt: new Date(now).toISOString(),
        }, null, 2) + '\n'
      : exp.cookie + '\n'
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      const tmp = dest + '.apixd-tmp-' + crypto.randomBytes(4).toString('hex')
      fs.writeFileSync(tmp, content, { encoding: 'utf8', mode: 0o600 })
      fs.renameSync(tmp, dest)
      try { fs.chmodSync(dest, 0o600) } catch {}
    } catch (err) {
      return { ok: false, error: '写入文件失败：' + (err?.message || String(err)) }
    }
    const dir = path.dirname(dest)
    this.index.defaults.exportDir = dir
    this.persistIndex()
    const svc = this.activeService(accountId)
    try {
      if (svc) {
        svc.log('info', '已导出账号「' + exp.label + '」的 CK 到 ' + dest + '（' + fmt.toUpperCase() + '，仅本机保存）。')
        svc.persist()
      }
    } catch {}
    return { ok: true, path: dest, dir, fileName: path.basename(dest), format: fmt, bytes: Buffer.byteLength(content, 'utf8'), label: exp.label, exportedAt: now }
  }

  async listApiGroups(accountId) {
    const svc = this.activeService(accountId)
    const apiBase = svc?.state.apiBase || this.index.defaults.apiBase
    try {
      const res = await this.fetchImpl(apiBase + 'catalog', {
        method: 'GET',
        headers: { 'Accept': 'application/json', 'X-XD-Web': '1', 'Cache-Control': 'no-store' },
        signal: AbortSignal.timeout(this.requestTimeoutMs),
      })
      let json = null
      try { json = JSON.parse(await res.text()) } catch {}
      if (!res.ok || !Array.isArray(json?.data)) return { ok: false, error: '读取 apixd 分组目录失败（HTTP ' + res.status + '）。', groups: [] }
      const seen = new Set()
      const groups = []
      for (const g of json.data) {
        if (!g || typeof g !== 'object' || g.mode || !Number.isSafeInteger(g.id) || g.id <= 0 || seen.has(g.id)) continue
        if (typeof g.name !== 'string' || !g.name.trim() || !Array.isArray(g.models) || !g.models.length) continue
        if (g.status && g.status !== 'active') continue
        if (!g.models.every((m) => m && typeof m.name === 'string' && m.name)) continue
        seen.add(g.id)
        groups.push({
          id: g.id, name: g.name.trim(), platform: typeof g.platform === 'string' ? g.platform : '',
          modelCount: g.models.length, models: g.models.map((m) => m.name).slice(0, 30),
        })
      }
      return { ok: true, groups }
    } catch (err) {
      return { ok: false, error: '读取 apixd 分组目录失败：' + describeNetworkError(err), groups: [] }
    }
  }

  requirePortalAccount(accountId) {
    const svc = this.activeService(accountId)
    if (!svc || !svc.state.cookie) throw new Error('请先点击「登录并添加账号」登录 apixd，再管理 API 密钥。')
    return svc
  }

  async listApiKeys(accountId) {
    let svc
    try { svc = this.requirePortalAccount(accountId) } catch (err) { return { ok: false, error: err.message, keys: [], state: this.publicState() } }
    try {
      const data = await svc.request('GET', 'keys?page=1&size=100')
      const raw = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : (Array.isArray(data?.keys) ? data.keys : []))
      const keys = raw.map((item) => {
        if (!item || typeof item !== 'object') return null
        return {
          id: item.id,
          name: textField(item.name) || '未命名密钥',
          status: typeof item.status === 'string' ? item.status : 'active',
          groupId: Number.isFinite(Number(item.group_id)) ? Number(item.group_id) : null,
          suffix: typeof item.suffix === 'string' ? item.suffix : '',
          quota: Number(item.quota) || 0,
          quotaUsed: Number(item.quota_used) || 0,
          days: Number(item.days) || 0,
          createdAt: item.created_at || null,
          expiresAt: item.expires_at || null,
        }
      }).filter(Boolean)
      return { ok: true, keys, state: this.publicState() }
    } catch (err) {
      return { ok: false, error: err?.message || '读取 API 密钥列表失败。', keys: [], state: this.publicState() }
    }
  }

  async createApiKey(accountId, { name, groupId, quota = 0, days = 0 } = {}) {
    let svc
    try { svc = this.requirePortalAccount(accountId) } catch (err) { return { ok: false, error: err.message, state: this.publicState() } }
    const keyName = textField(name)
    if (!keyName || keyName.length > 60 || /[\x00-\x1f\x7f]/.test(keyName)) return { ok: false, error: '密钥名称应为 1–60 个字符，且不能包含控制字符。', state: this.publicState() }
    const gid = Number(groupId)
    const q = Number(quota || 0)
    const d = Number(days || 0)
    if (!Number.isSafeInteger(gid) || gid <= 0) return { ok: false, error: '请选择要绑定的 apixd 分组。', state: this.publicState() }
    if (!Number.isFinite(q) || q < 0 || !Number.isFinite(d) || d < 0) return { ok: false, error: '额度与有效天数必须是非负数字。', state: this.publicState() }
    try {
      const data = await svc.request('POST', 'keys', { name: keyName, group_id: gid, quota: q, days: d })
      const issued = typeof data?.issued === 'string' ? data.issued : (typeof data?.key === 'string' ? data.key : '')
      if (issued) {
        try { svc.updateSettings({ apiKey: issued }) } catch {}
        if (svc.kickTimer) { clearTimeout(svc.kickTimer); svc.kickTimer = null }
      }
      svc.log('info', '已在 apixd 创建 API 密钥「' + keyName + '」（分组 ' + gid + '）。')
      try { svc.persist() } catch {}
      return { ok: true, key: issued, name: keyName, groupId: gid, message: issued ? 'API 密钥已创建并生效，请立即复制保存。' : 'API 密钥已创建，请在列表中查看。', state: this.publicState() }
    } catch (err) {
      return { ok: false, error: err?.message || '创建 API 密钥失败。', state: this.publicState() }
    }
  }

  async revealApiKey(accountId, id) {
    let svc
    try { svc = this.requirePortalAccount(accountId) } catch (err) { return { ok: false, error: err.message } }
    const keyId = Number(id)
    if (!Number.isFinite(keyId)) return { ok: false, error: 'API 密钥编号无效。' }
    try {
      const data = await svc.request('POST', 'keys/reveal', { id: id })
      if (typeof data?.key !== 'string' || !data.key) return { ok: false, error: 'apixd 没有返回完整密钥。' }
      return { ok: true, key: data.key }
    } catch (err) {
      return { ok: false, error: err?.message || '读取完整密钥失败。' }
    }
  }

  async deleteApiKey(accountId, id) {
    let svc
    try { svc = this.requirePortalAccount(accountId) } catch (err) { return { ok: false, error: err.message, state: this.publicState() } }
    try {
      await svc.request('DELETE', 'keys', { id })
      svc.log('info', '已删除 apixd API 密钥（编号 ' + String(id) + '）。')
      try { svc.persist() } catch {}
      return { ok: true, message: 'API 密钥已删除。', state: this.publicState() }
    } catch (err) {
      return { ok: false, error: err?.message || '删除 API 密钥失败。', state: this.publicState() }
    }
  }

  async verifyApiKey(accountId) {
    const svc = this.activeService(accountId) || this.blank
    const result = await svc.verifyModelApiKey()
    return { ...result, state: this.publicState() }
  }

  clearLoginTimer() {
    if (this.login.timer) clearInterval(this.login.timer)
    this.login.timer = null
  }

  finishLogin(result, error) {
    this.clearLoginTimer()
    const handle = this.login.handle
    this.login.handle = null
    this.login.pending = false
    this.login.error = error || ''
    this.login.lastResult = result || null
    if (handle) { try { handle.close() } catch {} }
  }

  cancelLogin() {
    const handle = this.login.handle
    this.clearLoginTimer()
    this.login.pending = false
    this.login.handle = null
    this.login.startedAt = 0
    this.login.error = ''
    this.login.lastTested = ''
    this.login.nextTryAt = 0
    this.login.lastResult = null
    this.login.mode = 'add'
    this.login.targetId = ''
    if (handle) { try { handle.close() } catch {} }
    return this.publicState()
  }

  /**
   * Open the official sign-in window. With { accountId } it re-authenticates
   * that existing slot in place (the "重新登录" button), keeping its position,
   * schedule, switch, API settings and history. Without it, the login adds a new
   * account or refreshes the slot with the same apixd identity.
   */
  async startLogin({ accountId } = {}) {
    if (this.login.pending) return { ok: true, state: this.publicState() }
    const provider = this.loginProvider
    if (!provider || !provider.available) {
      const message = provider?.reason || '当前环境无法打开内嵌登录窗口，请使用下方的手动 Cookie 方式。'
      this.login.lastResult = { ok: false, at: this.now(), message }
      return { ok: false, error: message, state: this.publicState() }
    }
    let targetId = ''
    if (accountId) {
      if (!this.services.has(accountId)) return { ok: false, error: '要重新登录的账号不存在。', state: this.publicState() }
      targetId = accountId
    }
    this.login = { pending: true, startedAt: this.now(), error: '', handle: null, lastTested: '', nextTryAt: 0, timer: null, lastResult: null, mode: targetId ? 'relogin' : 'add', targetId }
    try {
      const handle = await provider.open({ url: OFFICIAL_SITE_HOME + '/sign-in?next=%2Frewards', title: targetId ? '重新登录 apixd · 完成后自动恢复账号' : '登录 apixd · 完成后自动识别账号' })
      if (!this.login.pending) { try { handle.close() } catch {}; return { ok: true, state: this.publicState() } }
      this.login.handle = handle
      const timer = setInterval(() => { this.pollLogin().catch(() => {}) }, 1000)
      if (typeof timer.unref === 'function') timer.unref()
      this.login.timer = timer
      this.pollLogin().catch(() => {})
      return { ok: true, state: this.publicState() }
    } catch (err) {
      const message = '无法打开登录窗口：' + (err?.message || String(err))
      this.login.pending = false
      this.login.error = message
      this.login.lastResult = { ok: false, at: this.now(), message }
      return { ok: false, error: message, state: this.publicState() }
    }
  }

  /**
   * Fold a duplicate slot into another one. Used when two stored entries turn
   * out to be the same apixd account (same numeric uid). The surviving slot
   * takes the duplicate's fresher Cookie when it has one, and the duplicate's
   * directory is removed so points are never counted twice.
   */
  mergeAccounts(keepId, dropId) {
    if (!keepId || !dropId || keepId === dropId) return false
    const keep = this.index.accounts.find((a) => a.id === keepId)
    const drop = this.index.accounts.find((a) => a.id === dropId)
    if (!keep || !drop) return false
    const keepSvc = this.services.get(keepId)
    const dropSvc = this.services.get(dropId)
    if (!keepSvc || !dropSvc) return false
    const dropFresh = dropSvc.state.cookie && (dropSvc.state.cookieUpdatedAt || 0) > (keepSvc.state.cookieUpdatedAt || 0)
    if (dropFresh) {
      const oldEnabled = keepSvc.state.enabled
      try {
        keepSvc.updateSettings({ cookie: dropSvc.state.cookie })
        keepSvc.state.enabled = oldEnabled
        if (keepSvc.kickTimer) { clearTimeout(keepSvc.kickTimer); keepSvc.kickTimer = null }
      } catch {}
    }
    for (const k of ['email', 'username', 'nickname', 'uid']) {
      if (!keep.identity?.[k] && drop.identity?.[k]) keep.identity = { ...(keep.identity || {}), [k]: drop.identity[k] }
    }
    // Do not lose the user's saved model API key or last known points when folding duplicates.
    if (!keepSvc.state.apiKey && dropSvc.state.apiKey) {
      keepSvc.state.apiKey = dropSvc.state.apiKey
      keepSvc.state.apiKeyUpdatedAt = dropSvc.state.apiKeyUpdatedAt || 0
    }
    if (!keepSvc.state.snapshot && dropSvc.state.snapshot) keepSvc.state.snapshot = dropSvc.state.snapshot
    if (!keepSvc.state.lastDoneDate && dropSvc.state.lastDoneDate && dropSvc.state.lastDoneDate === shanghaiParts(this.now()).date) {
      keepSvc.state.lastDoneDate = dropSvc.state.lastDoneDate
      keepSvc.state.lastDoneAt = dropSvc.state.lastDoneAt
      keepSvc.state.lastDoneBy = 'observed'
    }
    if (dropSvc.state.lastError?.kind !== 'auth') {
      keepSvc.state.lastError = null
      keepSvc.state.retry = { date: '', count: 0, nextAt: 0 }
    }
    try { keepSvc.persist() } catch {}
    dropSvc.destroy()
    this.services.delete(dropId)
    try { fs.rmSync(path.join(this.accountsDir, dropId), { recursive: true, force: true }) } catch {}
    this.index.accounts = this.index.accounts.filter((a) => a.id !== dropId)
    if (this.index.activeAccountId === dropId) this.index.activeAccountId = keepId
    if (this.login.targetId === dropId) this.login.targetId = keepId
    this.persistIndex()
    return true
  }

  /**
   * Verify every stored identity against apixd's rewards.uid. For slots that
   * predate identity capture this backfills identity and merges duplicates of
   * the same uid. Accounts whose session is expired cannot reveal their uid
   * and are left untouched.
   */
  async reconcileIdentities() {
    const groups = new Map()
    for (const meta of this.index.accounts) {
      const svc = this.services.get(meta.id)
      if (!svc || !svc.state.cookie) continue
      const existingUid = String((meta.identity && meta.identity.uid) || (svc.state.snapshot && svc.state.snapshot.uid) || '')
      if (existingUid) {
        if (meta.identity?.uid !== existingUid) { meta.identity = { ...(meta.identity || {}), uid: existingUid }; this.persistIndex() }
        if (!groups.has(existingUid)) groups.set(existingUid, meta.id)
        else this.mergeAccounts(groups.get(existingUid), meta.id)
        continue
      }
      if (svc.busy || svc.state.lastError?.kind === 'auth') continue
      let uid = ''
      try {
        const data = await svc.request('GET', 'rewards')
        uid = textField(data?.uid)
        svc.applySnapshot(data, this.now())
        const pnow = shanghaiParts(this.now())
        if (svc.state.snapshot?.checkedToday) {
          svc.state.lastDoneDate = pnow.date
          svc.state.lastDoneAt = this.now()
          svc.state.lastDoneBy = 'observed'
        }
        if (!svc.state.lastError || svc.state.lastError.kind === 'auth') { svc.state.lastError = null; svc.state.retry = { date: '', count: 0, nextAt: 0 } }
        if (svc.state.cookie) this.rememberCookie(svc.state.cookie, meta.id, 'verify')
        if (uid) { meta.identity = { ...(meta.identity || {}), uid }; meta.updatedAt = this.now() }
        try { svc.persist() } catch {}
      } catch (err) {
        if (err instanceof PortalError && err.auth) {
          svc.state.lastError = { at: this.now(), code: err.code, kind: 'auth', message: err.message }
          const p = shanghaiParts(this.now())
          svc.state.retry = { date: p.date, count: MAX_AUTO_ATTEMPTS, nextAt: 0 }
          try { svc.persist() } catch {}
        }
        continue
      }
      if (!uid) continue
      if (groups.has(uid)) this.mergeAccounts(groups.get(uid), meta.id)
      else groups.set(uid, meta.id)
    }
    this.persistIndex()
    return this.publicState()
  }

  saveLoggedInAccount({ cookie, identity, apiBase }) {
    const now = this.now()
    const key = identityKey(identity)
    let meta = key ? this.index.accounts.find((a) => identityKey(a.identity) === key) : null
    // Also match slots that already recorded the same numeric uid / email in their snapshot or identity.
    if (!meta && identity && (identity.uid || identity.email)) {
      meta = this.index.accounts.find((a) => {
        const uid = (a.identity && a.identity.uid) || (this.services.get(a.id)?.state.snapshot && this.services.get(a.id).state.snapshot.uid)
        if (identity.uid && uid && String(uid) === String(identity.uid)) return true
        if (identity.email && a.identity && a.identity.email && a.identity.email.toLowerCase() === identity.email.toLowerCase()) return true
        return false
      }) || null
    }
    // One identity may be stored in more than one slot (old builds matched nothing). Fold the rest.
    let merged = false
    if (meta && identity && (identity.uid || identity.email)) {
      for (const other of [...this.index.accounts]) {
        if (other.id === meta.id) continue
        const otherSvc = this.services.get(other.id)
        const otherUid = (other.identity && other.identity.uid) || (otherSvc?.state.snapshot && otherSvc.state.snapshot.uid)
        const sameUid = identity.uid && otherUid && String(otherUid) === String(identity.uid)
        const sameEmail = identity.email && other.identity && other.identity.email && other.identity.email.toLowerCase() === identity.email.toLowerCase()
        const otherKey = identityKey(other.identity)
        const sameKey = otherKey && key && otherKey === key
        if (!(sameUid || sameEmail || sameKey)) continue
        // Existing account in `meta` keeps its slot; drop the duplicate.
        this.mergeAccounts(meta.id, other.id)
        merged = true
      }
    }
    let updated = false
    if (meta) {
      updated = true
      meta.identity = { ...meta.identity, ...storedIdentity(identity) }
      if (identity.label && (!meta.label || /^apixd 账号 \d+$/.test(meta.label))) meta.label = identity.label
      meta.updatedAt = now
      const svc = this.services.get(meta.id)
      svc.updateSettings({ cookie, apiBase })
      svc.state.lastError = null
      svc.state.retry = { date: '', count: 0, nextAt: 0 }
      try { svc.persist() } catch {}
      if (svc.kickTimer) { clearTimeout(svc.kickTimer); svc.kickTimer = null }
    } else {
      const id = crypto.randomUUID()
      meta = {
        id,
        label: identity.label || 'apixd 账号 ' + (this.index.accounts.length + 1),
        identity: storedIdentity(identity),
        createdAt: now,
        updatedAt: now,
      }
      this.index.accounts.push(meta)
      const svc = this.createService(id, false)
      svc.updateSettings({ cookie, enabled: this.index.defaults.enabled, scheduleTime: this.index.defaults.scheduleTime, apiBase, apiKey: this.index.defaults.apiKey || undefined })
      if (this.autoStart) svc.start()
    }
    this.index.activeAccountId = meta.id
    this.persistIndex()
    this.rememberCookie(cookie, meta.id, 'login')
    return { id: meta.id, label: meta.label, updated, merged }
  }

  async pollLogin() {
    if (this.polling || !this.login.pending || !this.login.handle) return
    this.polling = true
    try {
      const handle = this.login.handle
      if (!handle || handle.isClosed()) {
        this.finishLogin(null, '登录窗口已关闭，未添加账号。')
        return
      }
      if (this.now() - this.login.startedAt > 10 * 60e3) {
        this.finishLogin(null, '登录超时，请重新点击添加账号。')
        return
      }
      if (this.now() < this.login.nextTryAt) return
      const cookie = await handle.getCookies()
      if (!cookie || cookie === this.login.lastTested) return
      this.login.lastTested = cookie
      const apiBase = this.index.defaults.apiBase
      try {
        await this.probe.request('GET', 'rewards', undefined, { cookie, apiBase })
      } catch (err) {
        if (err instanceof PortalError && err.auth) return // still on the sign-in page
        this.login.lastTested = ''
        this.login.nextTryAt = this.now() + 3000
        if (!(err instanceof PortalError && err.transient)) this.login.error = '识别账号失败：' + (err?.message || String(err))
        return
      }
      // rewards.uid is the numeric apixd account id — the stable identity key.
      // bootstrap?auth=1 additionally provides email / username / nickname.
      let member = null
      try { member = (await this.probe.request('GET', 'bootstrap?auth=1', undefined, { cookie, apiBase }))?.member || null } catch {}
      if (!member) {
        try {
          member = await this.probe.request('GET', 'profile', undefined, { cookie, apiBase })
        } catch {}
      }
      const identity = extractIdentity(member || {})
      if (!identity.uid) { const ru = textField(rewards?.uid); if (ru) identity.uid = ru }
      if (!identity.label) identity.label = identity.email || identity.username || identity.nickname || (identity.uid ? 'apixd UID ' + identity.uid : '')
      const key = identityKey(identity)
      const target = this.login.targetId
      const targetMeta = target ? this.index.accounts.find((a) => a.id === target) : null
      if (target && !targetMeta) {
        this.login.lastTested = ''
        this.login.error = '要重新登录的账号已不存在，请取消后重新添加。'
        return
      }
      if (targetMeta) {
        const targetKeys = new Set()
        const stored = identityKey(targetMeta.identity)
        if (stored) targetKeys.add(stored)
        const storedSvc = this.services.get(targetMeta.id)
        const storedUid = (targetMeta.identity && targetMeta.identity.uid) || (storedSvc.state.snapshot && storedSvc.state.snapshot.uid)
        if (storedUid) targetKeys.add('uid:' + String(storedUid).toLowerCase())
        const storedEmail = targetMeta.identity && targetMeta.identity.email
        if (storedEmail) targetKeys.add('email:' + String(storedEmail).toLowerCase())
        if (key && targetKeys.size && !targetKeys.has(key)) {
          this.login.lastTested = ''
          this.login.error = '登录的账号与要重新登录的账号不一致，未做更改。请用原账号登录，或取消后重新操作。'
          return
        }
      }
      let saved
      try {
        if (targetMeta) saved = this.refreshAccountCookie(targetMeta.id, { cookie, identity, apiBase })
        else saved = this.saveLoggedInAccount({ cookie, identity, apiBase })
      } catch (err) {
        this.login.lastTested = ''
        this.login.nextTryAt = this.now() + 3000
        this.login.error = '保存账号失败：' + (err?.message || String(err))
        return
      }
      const message = targetMeta
        ? '账号「' + saved.label + '」重新登录成功，登录状态已恢复。'
        : ((saved.updated ? '已更新账号：' : '已识别并添加账号：') + saved.label + (saved.merged ? '（已合并重复记录）' : ''))
      this.finishLogin({ ok: true, at: this.now(), message, accountId: saved.id }, '')
    } finally {
      this.polling = false
    }
  }

  destroy() {
    this.clearLoginTimer()
    if (this.login.handle) { try { this.login.handle.close() } catch {} }
    this.login.handle = null
    this.login.pending = false
    for (const svc of this.services.values()) svc.destroy()
    this.services.clear()
    this.probe?.destroy()
    this.blank?.destroy()
  }

  /**
   * Re-authenticate a stored account in place. Only its Cookie and identity
   * are updated; enabled flag, schedule, API base, API key, snapshot and logs
   * stay. If the recognized identity already lives in another slot, the stale
   * slot is folded into that slot and the survivor is returned.
   */
  refreshAccountCookie(accountId, { cookie, identity, apiBase }) {
    const now = this.now()
    let slot = this.index.accounts.find((a) => a.id === accountId)
    if (!slot) throw new Error('要重新登录的账号不存在。')
    const uid = identity && identity.uid ? String(identity.uid) : ''
    const key = identityKey(identity)
    if (uid || key) {
      for (const other of [...this.index.accounts]) {
        if (other.id === slot.id) continue
        const otherSvc = this.services.get(other.id)
        const otherUid = (other.identity && other.identity.uid) || (otherSvc?.state.snapshot && otherSvc.state.snapshot.uid)
        const sameUid = uid && otherUid && String(otherUid) === uid
        const otherKey = identityKey(other.identity)
        const sameKey = key && otherKey && otherKey === key
        const sameEmail = identity.email && other.identity && other.identity.email && other.identity.email.toLowerCase() === identity.email.toLowerCase()
        if (!(sameUid || sameKey || sameEmail)) continue
        // The slot the user clicked 重新登录 on is the survivor: it keeps its position
        // and name, and the duplicate entry of the same apixd account is folded into it.
        this.mergeAccounts(slot.id, other.id)
      }
    }
    slot.identity = { ...(slot.identity || {}), ...storedIdentity(identity) }
    // Re-login keeps the slot's existing display name so its position is recognizable.
    slot.updatedAt = now
    const svc = this.services.get(slot.id)
    svc.updateSettings({ cookie, apiBase: apiBase || undefined })
    svc.state.lastError = null
    svc.state.retry = { date: '', count: 0, nextAt: 0 }
    try { svc.persist() } catch {}
    if (svc.kickTimer) { clearTimeout(svc.kickTimer); svc.kickTimer = null }
    this.index.activeAccountId = slot.id
    this.persistIndex()
    this.rememberCookie(cookie, slot.id, 'login')
    return { id: slot.id, label: slot.label, updated: true, merged: slot.id !== accountId }
  }

  // ---------------------------------------------------------------------------
  // CK backup pool: keep known Cookies per apixd uid and swap in a fresh one
  // automatically when the stored session of an account expires.
  // ---------------------------------------------------------------------------

  /** Stable identity key of one stored slot: preferred apixd uid, else email. */
  _uidOf(accountId) {
    const meta = this.index.accounts.find((a) => a.id === accountId)
    if (!meta) return ''
    const svc = this.services.get(accountId)
    return String((meta.identity && meta.identity.uid) || (svc && svc.state.snapshot && svc.state.snapshot.uid) || '')
  }

  /**
   * Remember a Cookie in the backup pool. Called whenever a session is proven
   * good (login, successful check-in, successful rewards read) or meaningfully
   * changed (server rotation). A newer Cookie for the same uid replaces the
   * older entries of that uid, so the pool always holds the freshest value.
   */
  rememberCookie(cookie, accountId, source = 'login', state = null) {
    if (typeof cookie !== 'string' || !cookie.trim()) return
    let parsed
    try { parsed = parseCookieInput(cookie) } catch { return }
    const uid = this._uidOf(accountId)
    const now = this.now()
    if (!this.index.pool) this.index.pool = []
    const existing = this.index.pool.find((e) => e.cookie === parsed)
    if (existing) {
      if (uid && !existing.uid) existing.uid = uid
      existing.updatedAt = now
      existing.source = source
      existing.validated = source === 'checkin' || source === 'verify' || existing.validated
      return
    }
    if (uid) this.index.pool = this.index.pool.filter((e) => e.uid !== uid)
    this.index.pool.push({
      cookie: parsed,
      uid,
      source,
      validated: source === 'checkin' || source === 'verify',
      savedAt: now,
      updatedAt: now,
      expiresAt: state && state.snapshot ? (state.snapshot.sessionExpiresAt || null) : null,
    })
    if (this.index.pool.length > 80) this.index.pool = this.index.pool.slice(-80)
    try { this.persistIndex() } catch {}
  }

  /** Public, masked view of the pool — never the raw Cookie. */
  poolPublic() {
    return (this.index.pool || []).map((e, i) => {
      const meta = e.uid ? this.index.accounts.find((a) => String((a.identity && a.identity.uid) || (this.services.get(a.id)?.state.snapshot?.uid) || '') === String(e.uid)) : null
      const current = meta ? this.services.get(meta.id)?.state.cookie === e.cookie : false
      return {
        index: i,
        uid: e.uid || '',
        accountLabel: meta ? meta.label : '',
        source: e.source || 'import',
        validated: !!e.validated,
        current,
        savedAt: e.savedAt || 0,
        updatedAt: e.updatedAt || 0,
        expiresAt: e.expiresAt || null,
        masked: maskCookieHeader(e.cookie),
      }
    })
  }

  poolClear() {
    this.index.pool = []
    this.persistIndex()
    return this.publicState()
  }

  /**
   * Try to restore one expired account from its pool entry (same numeric uid).
   * Returns 'restored' (Cookie written, account kicked to check in), 'no-match'
   * or 'dead' (pool entry also rejected by apixd → removed from the pool).
   */
  async recoverFromPool(accountId, { onlySource = null } = {}) {
    const svc = this.services.get(accountId)
    if (!svc || !svc.state.cookie) return { ok: false, reason: 'no-account' }
    if (this.recovering) return { ok: false, reason: 'busy' }
    const uid = this._uidOf(accountId)
    const pool = this.index.pool || []
    const candidates = pool
      .filter((e) => e && e.cookie && e.cookie !== svc.state.cookie && uid && String(e.uid) === String(uid))
      .filter((e) => !onlySource || e.source === onlySource)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    if (!candidates.length) return { ok: false, reason: 'no-match' }
    this.recovering = true
    try {
      for (const entry of candidates) {
        this.probe.state.cookie = ''
        try {
          await this.probe.request('GET', 'rewards', undefined, { cookie: entry.cookie, apiBase: svc.state.apiBase, timeoutMs: 15000, trackRotation: true })
        } catch (err) {
          if (err instanceof PortalError && err.auth) {
            // This backup is dead too — remove it so we don't keep trying it.
            this.index.pool = this.index.pool.filter((e) => e !== entry)
            try { this.persistIndex() } catch {}
            continue
          }
          return { ok: false, reason: 'transient', error: err?.message || String(err) }
        }
        // If apixd rotated the session during validation, adopt the rotated value.
        const rotated = this.probe.state.cookie
        if (rotated && rotated !== entry.cookie) { entry.cookie = rotated; try { this.persistIndex() } catch {} }
        entry.validated = true
        entry.updatedAt = this.now()
        svc.applyRecoveredCookie(entry.cookie, { source: 'pool:' + (entry.source || 'import') })
        if (svc.kickTimer) { clearTimeout(svc.kickTimer); svc.kickTimer = null }
        this.persistIndex()
        return { ok: true, reason: 'restored', cookie: entry.cookie }
      }
      return { ok: false, reason: 'dead' }
    } finally {
      this.recovering = false
    }
  }

  /**
   * Recover every account whose stored session is in the auth-expired state.
   * Called at startup and shortly after a 401 is observed. Accounts without a
   * matching live pool entry are left for the user to re-login manually.
   */
  async runRecovery() {
    if (this.index.defaults.autoRecover === false) return { recovered: [], failed: [] }
    const recovered = []
    const failed = []
    for (const meta of [...this.index.accounts]) {
      const svc = this.services.get(meta.id)
      if (!svc) continue
      const authBad = !svc.state.cookie || svc.state.lastError?.kind === 'auth'
      if (!authBad || svc.busy || svc.state.enabled === false) continue
      const r = await this.recoverFromPool(meta.id)
      if (r.ok) recovered.push({ id: meta.id, label: meta.label })
      else failed.push({ id: meta.id, label: meta.label, reason: r.reason })
    }
    return { recovered, failed }
  }

  scheduleRecovery(delayMs = 800) {
    if (this.recoverTimer || this.destroyed) return
    this.recoverTimer = setTimeout(() => {
      this.recoverTimer = null
      this.runRecovery().catch(() => {})
    }, delayMs)
    if (typeof this.recoverTimer.unref === 'function') this.recoverTimer.unref()
  }

  /**
   * Startup sequence when DSH opens:
   *  1) import any CK files present in the configured pool folders,
   *  2) try to restore expired accounts from the pool,
   *  3) check in every enabled account that has not checked in today yet.
   */
  async startupTasks() {
    const report = { imported: null, recovered: [], failed: [], signed: [], errors: [] }
    try {
      report.imported = await this.rescanPoolDirs()
    } catch (err) { report.errors.push('扫描 CK 文件夹失败：' + (err?.message || String(err))) }
    try {
      report.recovered = (await this.runRecovery()).recovered
    } catch (err) { report.errors.push('自动恢复失败：' + (err?.message || String(err))) }
    if (this.index.defaults.immediateOnStart !== false) {
      for (const meta of [...this.index.accounts]) {
        const svc = this.services.get(meta.id)
        if (!svc || svc.busy) continue
        try { await svc.tick({ force: true }) } catch (err) { report.errors.push((err?.message || String(err))) }
        if (svc.state.lastDoneDate === shanghaiParts(this.now()).date) report.signed.push(meta.label)
      }
    }
    return report
  }

  /**
   * Scan configured CK folders and validate every file: valid cookies are
   * imported into the pool (learning their uid), unknown uids become accounts,
   * known uids refresh their account. Returns the import report.
   */
  async rescanPoolDirs() {
    const files = this._listCkFiles(this.poolDirectories())
    if (!files.length) return { ok: true, total: 0, added: 0, updated: 0, recovered: 0, invalid: 0, items: [], errors: [], files: 0 }
    const report = await this.importCookies({ files })
    report.files = files.length
    return report
  }

  // ---- batch import & CK pool folders ---------------------------------------

  /** Directories scanned for CK files on startup (user-chosen CK folder first). */
  poolDirectories() {
    const dirs = []
    const add = (d) => { if (typeof d === 'string' && d.trim() && !dirs.some((x) => x.toLowerCase() === d.trim().replace(/[\\/]+$/, '').toLowerCase())) dirs.push(d.trim().replace(/[\\/]+$/, '')) }
    for (const d of (this.index.defaults.poolDirs || [])) add(d)
    if (this.index.defaults.autoLearnPool !== false) add(this.index.defaults.exportDir || '')
    return dirs
  }

  addPoolDir(dir) {
    if (typeof dir !== 'string' || !dir.trim() || !path.isAbsolute(dir.trim())) throw new Error('CK 文件夹必须是完整的绝对路径。')
    const clean = path.resolve(dir.trim())
    let stat
    try { stat = fs.statSync(clean) } catch { throw new Error('文件夹不存在：' + clean) }
    if (!stat.isDirectory()) throw new Error('所选位置不是文件夹：' + clean)
    const list = Array.isArray(this.index.defaults.poolDirs) ? this.index.defaults.poolDirs : []
    if (!list.some((x) => path.resolve(x).toLowerCase() === clean.toLowerCase())) list.push(clean)
    this.index.defaults.poolDirs = list
    this.persistIndex()
    return this.poolPublic()
  }

  removePoolDir(dir) {
    if (typeof dir !== 'string') return this.poolPublic()
    const target = path.resolve(dir).toLowerCase()
    this.index.defaults.poolDirs = (this.index.defaults.poolDirs || []).filter((x) => path.resolve(x).toLowerCase() !== target)
    this.persistIndex()
    return this.poolPublic()
  }

  /** Read all CK files (*.txt / *.json, max 1 MiB each) in the configured pool folders. */
  importPoolFromDirs({ dirs = null } = {}) {
    const results = { files: 0, cookies: 0, added: 0, updated: 0, skipped: 0, errors: [] }
    const folders = dirs || this.poolDirectories()
    for (const dir of folders) {
      let names = []
      try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile() && /\.(txt|json)$/i.test(d.name)).map((d) => d.name) } catch (err) { continue }
      for (const name of names) {
        const file = path.join(dir, name)
        let stat
        try { stat = fs.statSync(file) } catch { continue }
        if (stat.size > 1024 * 1024) { results.errors.push(path.basename(file) + '：文件过大'); continue }
        results.files += 1
        let text = ''
        try { text = fs.readFileSync(file, 'utf8') } catch (err) { results.errors.push(name + '：读取失败'); continue }
        const cookies = parseImportedCookies(text)
        results.cookies += cookies.length
        for (const ck of cookies) {
          const r = this._poolUpsert(ck, { source: 'dir:' + dir, fileName: name, at: stat.mtimeMs })
          if (r === 'added') results.added += 1
          else if (r === 'updated') results.updated += 1
          else results.skipped += 1
        }
      }
    }
    if (results.added || results.updated) { try { this.persistIndex() } catch {} }
    return results
  }

  /** Absolute paths of CK-like files (*.txt, *.json) directly inside the given folders. */
  _listCkFiles(folders) {
    const out = []
    for (const dir of folders || []) {
      let names = []
      try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile() && /\.(txt|json)$/i.test(d.name)).map((d) => d.name) } catch { continue }
      for (const n of names) out.push(path.join(dir, n))
    }
    return out.slice(0, 200)
  }

  _poolUpsert(cookie, { source = 'paste', fileName = '', at = null, uid = '' } = {}) {
    const now = this.now()
    if (!this.index.pool) this.index.pool = []
    const existing = this.index.pool.find((e) => e.cookie === cookie)
    if (existing) {
      if (at && at > (existing.updatedAt || 0)) existing.updatedAt = at
      if (uid && !existing.uid) existing.uid = uid
      return 'skipped'
    }
    this.index.pool.push({ cookie, uid: uid || '', source, fileName: fileName || '', validated: false, savedAt: now, updatedAt: at || now, expiresAt: null })
    if (this.index.pool.length > 500) this.index.pool = this.index.pool.slice(-500)
    return 'added'
  }

  /**
   * Batch import: paste text or pick files. Each Cookie is validated against
   * apixd's rewards endpoint, matched to an existing account by uid (Cookie
   * updated in place) or added as a new account. Every valid Cookie also
   * enters the backup pool. Invalid/expired lines are reported and skipped.
   */
  async importCookies({ text = '', files = [] } = {}) {
    const report = { ok: true, total: 0, added: 0, updated: 0, recovered: 0, invalid: 0, items: [], errors: [] }
    const entries = []
    if (typeof text === 'string' && text.trim()) {
      for (const ck of parseImportedCookies(text)) entries.push({ cookie: ck, origin: '粘贴文本' })
    }
    for (const file of (Array.isArray(files) ? files : [])) {
      if (typeof file !== 'string') continue
      const shown = path.basename(file)
      try {
        const st = fs.statSync(file)
        if (!st.isFile()) { report.errors.push(shown + '：不是文件'); continue }
        if (st.size > 1024 * 1024) { report.errors.push(shown + '：文件过大（超过 1 MB）'); continue }
        let content = fs.readFileSync(file, 'utf8')
        if (path.extname(file).toLowerCase() === '.json' && !content.trim().startsWith('{') && !content.trim().startsWith('[')) { /* leave to parser */ }
        const cks = parseImportedCookies(content)
        if (!cks.length) { report.errors.push(shown + '：没有识别到有效的 Cookie'); continue }
        for (const ck of cks) entries.push({ cookie: ck, origin: shown })
      } catch (err) {
        report.errors.push(shown + '：读取失败')
      }
    }
    // Deduplicate identical cookies inside this batch.
    const uniq = []
    const seen = new Set()
    for (const e of entries) { if (seen.has(e.cookie)) continue; seen.add(e.cookie); uniq.push(e) }
    if (!uniq.length) {
      report.ok = false
      report.error = text || files.length ? '没有找到可导入的 Cookie。每行一个 Cookie（name=value; ...），也支持本插件导出的 JSON 文件。' : '请粘贴至少一个 Cookie，或选择至少一个 CK 文件。'
      return report
    }
    if (uniq.length > 200) { report.ok = false; report.error = '一次最多导入 200 个账号，请分批。'; return report }
    report.total = uniq.length
    const apiBase = this.index.defaults.apiBase
    for (const entry of uniq) {
      const item = { origin: entry.origin, label: '', status: '', message: '' }
      // Already validated in an earlier scan and the account is healthy → nothing to do.
      const cached = (this.index.pool || []).find((e) => e.cookie === entry.cookie && e.validated && e.uid)
      if (cached) {
        const owner = this.index.accounts.find((a) => this._uidOf(a.id) === String(cached.uid))
        const ownerSvc = owner ? this.services.get(owner.id) : null
        if (owner && ownerSvc && ownerSvc.state.cookie === entry.cookie && ownerSvc.state.lastError?.kind !== 'auth' && !ownerSvc.busy) {
          item.status = 'skipped'; item.label = owner.label; item.message = '已是最新'
          report.items.push(item)
          continue
        }
      }
      let rewards
      try {
        rewards = await this.probe.request('GET', 'rewards', undefined, { cookie: entry.cookie, apiBase, timeoutMs: 20000 })
      } catch (err) {
        item.status = 'invalid'
        item.message = err instanceof PortalError && err.auth ? 'Cookie 已失效（' + (err.code || 'EXPIRED') + '）' : '校验失败：' + (err?.message || String(err))
        report.invalid += 1
        report.items.push(item)
        continue
      }
      const uid = textField(rewards?.uid)
      if (!uid) {
        item.status = 'invalid'; item.message = 'apixd 未返回账号 ID，无法识别'; report.invalid += 1; report.items.push(item); continue
      }
      let member = null
      try { member = (await this.probe.request('GET', 'bootstrap?auth=1', undefined, { cookie: entry.cookie, apiBase, timeoutMs: 20000 }))?.member || null } catch {}
      const identity = extractIdentity(member || {})
      identity.uid = uid
      if (!identity.label) identity.label = uid ? 'apixd UID ' + uid : ''
      const now = this.now()
      const existing = this.index.accounts.find((a) => {
        if (this._uidOf(a.id) === uid || String(a.identity?.uid || '') === uid) return true
        const email = String(identity.email || '').toLowerCase()
        return !!email && String(a.identity?.email || '').toLowerCase() === email
      })
      if (existing) {
        const svc = this.services.get(existing.id)
        const wasAuth = svc.state.lastError?.kind === 'auth'
        existing.identity = { ...(existing.identity || {}), ...storedIdentity(identity) }
        if (identity.label && (!existing.label || /^apixd( 账号| UID)?[ \d]*$/.test(existing.label))) existing.label = identity.label
        existing.updatedAt = now
        svc.updateSettings({ cookie: entry.cookie, apiBase })
        svc.state.lastError = null
        svc.state.retry = { date: '', count: 0, nextAt: 0 }
        svc.applySnapshot(rewards, now)
        if (svc.state.snapshot?.checkedToday) { svc.state.lastDoneDate = shanghaiParts(now).date; svc.state.lastDoneAt = now; svc.state.lastDoneBy = 'observed' }
        svc.log('info', '已从 ' + (entry.origin || 'CK') + ' 导入并更新该账号的 Cookie，' + (wasAuth ? '登录状态已恢复。' : '等待验证与签到。'))
        try { svc.persist() } catch {}
        if (svc.kickTimer) { clearTimeout(svc.kickTimer); svc.kickTimer = null }
        if (svc.state.enabled !== false) svc.kickSoon(400, { force: true })
        this.rememberCookie(entry.cookie, existing.id, 'import')
        item.status = wasAuth ? 'recovered' : 'updated'; item.label = existing.label
        item.message = wasAuth ? '已恢复登录' : '已更新 Cookie'
        if (wasAuth) report.recovered += 1
        report.updated += 1
      } else {
        const id = crypto.randomUUID()
        const meta = { id, label: identity.email || identity.username || identity.nickname || ('apixd UID ' + uid), identity: storedIdentity(identity), createdAt: now, updatedAt: now }
        this.index.accounts.push(meta)
        if (!this.index.activeAccountId) this.index.activeAccountId = id
        const svc = this.createService(id, false)
        svc.updateSettings({ cookie: entry.cookie, enabled: this.index.defaults.enabled, scheduleTime: this.index.defaults.scheduleTime, apiBase, apiKey: this.index.defaults.apiKey || undefined })
        svc.applySnapshot(rewards, now)
        if (svc.state.snapshot?.checkedToday) { svc.state.lastDoneDate = shanghaiParts(now).date; svc.state.lastDoneAt = now; svc.state.lastDoneBy = 'observed' }
        svc.log('info', '已从 ' + (entry.origin || 'CK') + ' 批量导入并识别账号。')
        try { svc.persist() } catch {}
        if (svc.kickTimer) { clearTimeout(svc.kickTimer); svc.kickTimer = null }
        if (this.autoStart) svc.start({ immediate: this.index.defaults.immediateOnStart !== false })
        this.rememberCookie(entry.cookie, id, 'import')
        item.status = 'added'; item.label = meta.label; item.message = '已添加新账号'
        report.added += 1
      }
      report.items.push(item)
    }
    try { this.persistIndex() } catch {}
    report.ok = report.added + report.updated > 0
    return report
  }
}
