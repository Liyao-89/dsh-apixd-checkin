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

export class CheckinService {
  constructor({ dataDir, fetchImpl, now = () => Date.now(), requestTimeoutMs = 25000 } = {}) {
    if (!dataDir) throw new Error('dataDir is required')
    this.dataDir = dataDir
    this.statePath = path.join(dataDir, 'state.json')
    this.fetchImpl = fetchImpl || ((input, init) => globalThis.fetch(input, init))
    this.now = now
    this.requestTimeoutMs = requestTimeoutMs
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
      apiKeyConfigured: !!s.apiKey,
      apiKeyUpdatedAt: s.apiKeyUpdatedAt || 0,
      maxAutoAttempts: MAX_AUTO_ATTEMPTS,
    }
  }

  start() {
    if (this.timer || this.destroyed) return
    this.kickTimer = setTimeout(() => {
      this.kickTimer = null
      this.tick().catch(() => {})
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

  kickSoon(delay = 300) {
    if (this.destroyed) return
    if (this.kickTimer) clearTimeout(this.kickTimer)
    this.kickTimer = setTimeout(() => {
      this.kickTimer = null
      this.tick().catch(() => {})
    }, delay)
    if (typeof this.kickTimer.unref === 'function') this.kickTimer.unref()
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

  async tick() {
    if (this.destroyed || this.busy) return
    const s = this.state
    if (!s.enabled || !s.cookie) return
    const now = this.now()
    const p = shanghaiParts(now)
    if (s.lastDoneDate === p.date) return
    const { hour, minute } = parseScheduleTime(s.scheduleTime)
    if (p.minutes < hour * 60 + minute) return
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
      outcome = { ok: false, error: message, code: pe.code }
    } finally {
      this.busy = false
    }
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
      this.persist()
      return { ok: true }
    } catch (err) {
      const pe = err instanceof PortalError ? err : new PortalError('UNEXPECTED', err?.message || String(err))
      if (pe.auth) {
        const p = shanghaiParts(this.now())
        this.state.lastError = { at: this.now(), code: pe.code, kind: 'auth', message: pe.message }
        this.state.retry = { date: p.date, count: MAX_AUTO_ATTEMPTS, nextAt: 0 }
        try { this.persist() } catch {}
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
    if (this.needsPersist) this.persistIndex()
  }

  defaultIndex() {
    return {
      version: 2,
      defaults: { enabled: true, scheduleTime: '00:05', apiBase: OFFICIAL_API_BASE, apiKey: '', apiKeyUpdatedAt: 0 },
      accounts: [],
      activeAccountId: '',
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
    this.services.set(id, svc)
    if (start && this.autoStart) svc.start()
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

  /** Export the saved Cookie of one account for the user's own migration use. */
  exportCookie(accountId) {
    const svc = this.activeService(accountId)
    if (!svc || !svc.state.cookie) return { ok: false, error: '该账号没有已保存的 Cookie，请先登录。' }
    const meta = this.index.accounts.find((a) => a.id === (accountId || this.index.activeAccountId))
    return { ok: true, cookie: svc.state.cookie, label: meta ? meta.label : 'apixd 账号' }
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
    if (svc.kickTimer) { clearTimeout(svc.kickTimer); svc.kickTimer = null }
    this.index.activeAccountId = slot.id
    this.persistIndex()
    return { id: slot.id, label: slot.label, updated: true, merged: slot.id !== accountId }
  }
}
