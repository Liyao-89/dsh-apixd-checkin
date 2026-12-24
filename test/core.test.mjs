import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  CheckinService, PortalError, API_BASE, parseCookieInput, parseScheduleTime,
  shanghaiParts, amountToPoints, formatPoints, normalizeApiBase,
  OFFICIAL_API_BASE, OFFICIAL_SITE_URL, MODEL_API_BASE_URL,
  parseApiKeyInput, AccountManager, extractIdentity, identityKey,
} from '../lib/core.js'

const ROOT = 'D:/DSH/temp/apixd/plugin-tests'
let seq = 0
function tempDir() {
  const dir = path.join(ROOT, 'case-' + (++seq))
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  return dir
}
const BEIJING_0005 = Date.parse('2026-12-23T16:05:10Z') // 2026-12-24 00:05:10 Beijing

function snapshot(checked, current = 3) {
  return {
    streak: {
      checked_today: checked, current, longest: 5, total: 10,
      today_amount: 0.75, next_day: checked ? current + 1 : current + 1, next_amount: 0.9,
      ladder: [0.5, 0.6, 0.75, 0.9, 1.05, 1.25, 1.5],
    },
    next_reset_at: '2026-12-24T16:00:00Z',
  }
}
function ok(data) {
  return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } })
}
function fail(status, error, extra = {}, headers = {}) {
  return new Response(JSON.stringify({ error, ...extra }), { status, headers: { 'content-type': 'application/json', ...headers } })
}
function mockFetch(handler) {
  const calls = []
  const fn = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body })
    return handler(calls.length - 1, url, init)
  }
  fn.calls = calls
  return fn
}
function makeService(fetchImpl, now = () => BEIJING_0005) {
  return new CheckinService({ dataDir: tempDir(), fetchImpl, now, requestTimeoutMs: 1000 })
}
function configure(s, extra = {}) {
  s.updateSettings({ cookie: 'session=secret-value; theme=dark', enabled: true, scheduleTime: '00:05', ...extra })
  if (s.kickTimer) { clearTimeout(s.kickTimer); s.kickTimer = null }
}
const successHandler = (i, url, init) => {
  if (init.method === 'POST') return ok({ streak_day: 4, reward_amount: 0.75, granted_streak_draw: true, snapshot: snapshot(true, 4) })
  return ok(snapshot(false, 3))
}

test('cookie and schedule input validation', () => {
  assert.equal(parseCookieInput('  Cookie: session=abc; theme=dark \n'.trim()), 'session=abc; theme=dark')
  assert.equal(parseCookieInput('"a=1; b=2"'), 'a=1; b=2')
  assert.throws(() => parseCookieInput(''), /不能为空/)
  assert.throws(() => parseCookieInput('no-equals'), /格式不正确/)
  assert.throws(() => parseCookieInput('a=1\r\nX-Evil: 1'), /只能是一行/)
  assert.throws(() => parseCookieInput('a=中文'), /不支持的字符/)
  assert.deepEqual(parseScheduleTime('00:05'), { hour: 0, minute: 5 })
  assert.deepEqual(parseScheduleTime('23:59'), { hour: 23, minute: 59 })
  assert.throws(() => parseScheduleTime('24:00'))
  assert.throws(() => parseScheduleTime('9:00'))
})

test('Beijing date boundary and reward point conversion', () => {
  assert.equal(shanghaiParts(Date.parse('2026-12-23T15:59:59Z')).date, '2026-12-23')
  assert.equal(shanghaiParts(Date.parse('2026-12-23T16:00:00Z')).date, '2026-12-24')
  assert.deepEqual(shanghaiParts(BEIJING_0005).minutes, 5)
  assert.equal(amountToPoints(0.5), 500)
  assert.equal(amountToPoints(0.75), 750)
  assert.equal(amountToPoints('1.5'), 1500)
  assert.equal(formatPoints(750), '750 积分')
})

test('API base validation and advertised official addresses', () => {
  assert.equal(normalizeApiBase('https://apixd.top/portal-api'), 'https://apixd.top/portal-api/')
  assert.equal(normalizeApiBase(' https://apixd.top/portal-api/ '), 'https://apixd.top/portal-api/')
  assert.equal(normalizeApiBase('http://127.0.0.1:8080/portal-api'), 'http://127.0.0.1:8080/portal-api/')
  assert.throws(() => normalizeApiBase(''), /不能为空/)
  assert.throws(() => normalizeApiBase('not-a-url'), /不是有效/)
  assert.throws(() => normalizeApiBase('http://apixd.top/portal-api/'), /必须使用 https/)
  assert.throws(() => normalizeApiBase('https://user:pass@apixd.top/portal-api/'), /用户名或密码/)
  assert.throws(() => normalizeApiBase('https://apixd.top/portal-api/?x=1'), /查询参数/)
  assert.throws(() => normalizeApiBase('https://apixd.top/portal-api/#x'), /查询参数/)
  const s = makeService(mockFetch(successHandler))
  const pub = s.publicState()
  assert.equal(pub.apiBase, OFFICIAL_API_BASE)
  assert.equal(pub.siteHome, 'https://apixd.top')
  assert.equal(pub.siteUrl, OFFICIAL_SITE_URL)
  assert.equal(pub.docsUrl, 'https://apixd.top/docs')
  assert.equal(pub.modelApiBaseUrl, MODEL_API_BASE_URL)
  assert.equal(pub.endpoints.rewards, 'https://apixd.top/portal-api/rewards')
  assert.equal(pub.endpoints.checkin, 'https://apixd.top/portal-api/rewards/checkin')
  s.destroy()
})

test('changing the API base wipes the old Cookie and new requests use the new address', async () => {
  const fetchImpl = mockFetch(successHandler)
  const s = makeService(fetchImpl)
  configure(s)
  await s.tick()
  assert.equal(s.state.lastDoneDate, '2026-12-24')
  s.updateSettings({ apiBase: 'https://mirror.example.test/portal-api' })
  if (s.kickTimer) { clearTimeout(s.kickTimer); s.kickTimer = null }
  let pub = s.publicState()
  assert.equal(pub.apiBase, 'https://mirror.example.test/portal-api/')
  assert.equal(pub.configured, false, 'old Cookie must not survive an API origin change')
  assert.equal(pub.lastDoneDate, '')
  assert.equal(pub.snapshot, null)
  assert.equal(pub.endpoints.rewards, 'https://mirror.example.test/portal-api/rewards')
  await s.tick()
  assert.equal(fetchImpl.calls.length, 2, 'no request without a new Cookie')
  s.updateSettings({ apiBase: 'https://mirror.example.test/portal-api/', cookie: 'sid=new-cookie' })
  if (s.kickTimer) { clearTimeout(s.kickTimer); s.kickTimer = null }
  pub = s.publicState()
  assert.equal(pub.configured, true)
  await s.tick()
  assert.equal(fetchImpl.calls.length, 4)
  assert.equal(fetchImpl.calls[2].url, 'https://mirror.example.test/portal-api/rewards')
  assert.equal(fetchImpl.calls[2].headers['Cookie'], 'sid=new-cookie')
  assert.equal(fetchImpl.calls[2].headers['Origin'], 'https://mirror.example.test')
  assert.equal(fetchImpl.calls[2].headers['Referer'], 'https://mirror.example.test/rewards')
  s.destroy()
})

test('automatic check-in sends the portal request once and records the reward', async () => {
  const fetchImpl = mockFetch(successHandler)
  const s = makeService(fetchImpl)
  configure(s)
  await s.tick()
  assert.equal(fetchImpl.calls.length, 2)
  assert.equal(fetchImpl.calls[0].method, 'GET')
  assert.equal(fetchImpl.calls[0].url, API_BASE + 'rewards')
  assert.equal(fetchImpl.calls[1].method, 'POST')
  assert.equal(fetchImpl.calls[1].url, API_BASE + 'rewards/checkin')
  assert.equal(fetchImpl.calls[1].body, '{}')
  assert.equal(fetchImpl.calls[1].headers['X-XD-Web'], '1')
  assert.equal(fetchImpl.calls[1].headers['Cookie'], 'session=secret-value; theme=dark')
  assert.equal(fetchImpl.calls[1].headers['Origin'], 'https://apixd.top')
  const pub = s.publicState()
  assert.equal(pub.lastDoneDate, '2026-12-24')
  assert.equal(pub.lastDoneBy, 'auto')
  assert.equal(pub.lastReward.day, 4)
  assert.equal(pub.lastReward.points, 750)
  assert.equal(pub.lastReward.grantedDraw, true)
  assert.equal(pub.snapshot.checkedToday, true)
  assert.equal(pub.snapshot.current, 4)
  assert.equal(pub.snapshot.todayPoints, 750)
  assert.equal(pub.snapshot.nextPoints, 900)
  assert.equal(pub.lastError, null)
  assert.equal(pub.nextRunAt, Date.parse('2026-12-23T16:05:00Z') + 24 * 3600e3)
  assert.ok(!JSON.stringify(pub).includes('secret-value'), 'public state must not expose the Cookie')
  assert.ok(!JSON.stringify(pub.logs).includes('secret-value'), 'logs must not contain the Cookie')
  assert.equal(JSON.parse(fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8')).cookie, 'session=secret-value; theme=dark')
  await s.tick()
  assert.equal(fetchImpl.calls.length, 2, 'the same Beijing day is never submitted twice')
  s.destroy()
  const reloaded = new CheckinService({ dataDir: s.dataDir, fetchImpl, now: () => BEIJING_0005 })
  assert.equal(reloaded.publicState().lastDoneDate, '2026-12-24')
  assert.equal(reloaded.publicState().lastReward.points, 750)
  reloaded.destroy()
})

test('a site-side check-in is observed and not submitted again', async () => {
  const fetchImpl = mockFetch(() => ok(snapshot(true, 6)))
  const s = makeService(fetchImpl)
  configure(s)
  await s.tick()
  assert.equal(fetchImpl.calls.length, 1)
  assert.equal(fetchImpl.calls[0].method, 'GET')
  assert.equal(s.state.lastDoneBy, 'observed')
  assert.equal(s.state.lastDoneDate, '2026-12-24')
  const manual = await s.checkinNow()
  assert.equal(manual.ok, true)
  assert.equal(manual.already, true)
  assert.equal(fetchImpl.calls.length, 2)
  assert.ok(fetchImpl.calls.every((c) => c.method === 'GET'))
  s.destroy()
})

test('a manual check-in before the scheduled time suppresses the later automatic one', async () => {
  let clock = Date.parse('2026-12-23T16:05:10Z')
  const fetchImpl = mockFetch(successHandler)
  const s = makeService(fetchImpl, () => clock)
  configure(s, { scheduleTime: '23:59' })
  assert.equal(s.nextRunAt(), Date.parse('2026-12-24T15:59:00Z'))
  await s.tick()
  assert.equal(fetchImpl.calls.length, 0, 'not due yet')
  const manual = await s.checkinNow()
  assert.equal(manual.ok, true)
  assert.equal(manual.state.lastDoneBy, 'manual')
  assert.equal(manual.state.busy, false)
  assert.equal(fetchImpl.calls.length, 2)
  clock = Date.parse('2026-12-24T15:59:30Z') // 23:59:30 Beijing, still the same day
  await s.tick()
  assert.equal(fetchImpl.calls.length, 2, 'manual check-in already covered today')
  s.destroy()
})

test('missed schedule is caught up when DSH starts later in the day', async () => {
  let clock = Date.parse('2026-12-24T07:30:00Z') // 15:30 Beijing
  const fetchImpl = mockFetch(successHandler)
  const s = makeService(fetchImpl, () => clock)
  configure(s)
  await s.tick()
  assert.equal(fetchImpl.calls.length, 2)
  assert.equal(s.state.lastDoneDate, '2026-12-24')
  s.destroy()
})

test('expired login pauses automatic attempts until the Cookie is replaced', async () => {
  const fetchImpl = mockFetch(() => fail(401, 'EXPIRED'))
  const s = makeService(fetchImpl)
  configure(s)
  await s.tick()
  assert.equal(fetchImpl.calls.length, 1)
  assert.equal(s.state.lastError.kind, 'auth')
  assert.equal(s.state.lastError.code, 'EXPIRED')
  assert.match(s.state.lastError.message, /更新 Cookie/)
  assert.equal(s.state.retry.count, 5)
  assert.equal(s.publicState().nextRunAt, null)
  await s.tick()
  assert.equal(fetchImpl.calls.length, 1, 'expired Cookie is not retried every 20 seconds')
  s.updateSettings({ cookie: 'session=fresh' })
  if (s.kickTimer) { clearTimeout(s.kickTimer); s.kickTimer = null }
  assert.equal(s.state.lastError, null)
  assert.equal(s.state.retry.count, 0)
  assert.equal(s.state.snapshot, null)
  assert.equal(s.publicState().nextRunAt, BEIJING_0005, 'a replaced Cookie is eligible for an immediate catch-up')
  s.destroy()
})

test('transient network errors use backoff and recover on a later tick', async () => {
  let clock = BEIJING_0005
  const fetchImpl = mockFetch((i) => {
    if (i === 0) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } })
    return ok(snapshot(true, 4))
  })
  const s = makeService(fetchImpl, () => clock)
  configure(s)
  await s.tick()
  assert.equal(fetchImpl.calls.length, 1)
  assert.equal(s.state.lastError.kind, 'transient')
  assert.match(s.state.lastError.message, /超时/)
  assert.match(s.state.lastError.message, /2 分钟后自动重试/)
  assert.equal(s.state.retry.count, 1)
  assert.equal(s.state.retry.nextAt, clock + 120000)
  await s.tick()
  assert.equal(fetchImpl.calls.length, 1, 'backoff not elapsed')
  clock += 121000
  await s.tick()
  assert.equal(fetchImpl.calls.length, 2)
  assert.equal(s.state.lastDoneBy, 'observed')
  assert.equal(s.state.lastError, null)
  assert.equal(s.state.retry.count, 0)
  s.destroy()
})

test('a POST timeout is reconciled by the next GET instead of blindly posting again', async () => {
  let clock = BEIJING_0005
  const fetchImpl = mockFetch((i, url, init) => {
    if (init.method === 'GET' && i === 0) return ok(snapshot(false, 3))
    if (init.method === 'POST') throw Object.assign(new Error('timeout'), { name: 'TimeoutError' })
    return ok(snapshot(true, 4))
  })
  const s = makeService(fetchImpl, () => clock)
  configure(s)
  await s.tick()
  assert.deepEqual(fetchImpl.calls.map((c) => c.method), ['GET', 'POST'])
  assert.equal(s.state.lastError.kind, 'transient')
  clock += 121000
  await s.tick()
  assert.deepEqual(fetchImpl.calls.map((c) => c.method), ['GET', 'POST', 'GET'])
  assert.equal(s.state.lastDoneBy, 'observed')
  assert.equal(s.state.lastError, null)
  s.destroy()
})

test('an already-checked response from POST is treated as success', async () => {
  const fetchImpl = mockFetch((i, url, init) => init.method === 'POST' ? fail(409, 'ALREADY_CHECKED') : ok(snapshot(false, 3)))
  const s = makeService(fetchImpl)
  configure(s)
  const result = await s.checkinNow()
  assert.equal(result.ok, true)
  assert.equal(result.already, true)
  assert.equal(result.state.busy, false)
  assert.equal(s.state.lastDoneBy, 'observed')
  assert.equal(s.state.lastError, null)
  s.destroy()
})

test('rate limiting honours Retry-After', async () => {
  const fetchImpl = mockFetch(() => fail(429, 'SLOW', { retry_after: 30 }, { 'retry-after': '45' }))
  const s = makeService(fetchImpl)
  configure(s)
  await s.tick()
  assert.equal(s.state.lastError.code, 'SLOW')
  assert.equal(s.state.lastError.kind, 'transient')
  assert.equal(s.state.retry.count, 1)
  assert.equal(s.state.retry.nextAt, BEIJING_0005 + 45000)
  s.destroy()
})

test('five failed automatic attempts stop retrying for the day', async () => {
  let clock = BEIJING_0005
  const fetchImpl = mockFetch(() => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }) })
  const s = makeService(fetchImpl, () => clock)
  configure(s)
  for (let i = 0; i < 5; i++) {
    await s.tick()
    if (s.state.retry.nextAt) clock = s.state.retry.nextAt + 1000
  }
  assert.equal(fetchImpl.calls.length, 5)
  assert.equal(s.state.retry.count, 5)
  assert.equal(s.state.retry.nextAt, 0)
  assert.match(s.state.lastError.message, /已达 5 次/)
  await s.tick()
  await s.tick()
  assert.equal(fetchImpl.calls.length, 5)
  assert.equal(s.publicState().nextRunAt, null)
  s.destroy()
})

test('a fatal API error does not cause a tight automatic retry loop', async () => {
  const fetchImpl = mockFetch(() => fail(400, 'BAD_INPUT'))
  const s = makeService(fetchImpl)
  configure(s)
  await s.tick()
  assert.equal(fetchImpl.calls.length, 1)
  assert.equal(s.state.lastError.kind, 'fatal')
  assert.equal(s.state.lastError.code, 'BAD_INPUT')
  await s.tick()
  assert.equal(fetchImpl.calls.length, 1)
  s.destroy()
})

test('disabled automation and missing Cookie never call the network', async () => {
  const fetchImpl = mockFetch(successHandler)
  const s = makeService(fetchImpl)
  await s.tick()
  assert.equal(fetchImpl.calls.length, 0)
  configure(s, { enabled: false })
  await s.tick()
  assert.equal(fetchImpl.calls.length, 0)
  assert.equal(s.publicState().nextRunAt, null)
  const manual = await s.checkinNow()
  assert.equal(manual.ok, true, 'manual check-in remains available while automation is off')
  assert.equal(fetchImpl.calls.length, 2)
  s.destroy()
})

test('refresh status reports an invalid Cookie without crashing', async () => {
  const fetchImpl = mockFetch(() => fail(401, 'EXPIRED'))
  const s = makeService(fetchImpl)
  configure(s)
  const result = await s.refreshStatus()
  assert.equal(result.ok, false)
  assert.equal(result.code, 'EXPIRED')
  assert.equal(s.state.lastError.kind, 'auth')
  assert.equal(result.state.busy, false)
  assert.equal(result.state.configured, true)
  s.destroy()
})

test('disconnect clears credentials and account snapshot', async () => {
  const fetchImpl = mockFetch(successHandler)
  const s = makeService(fetchImpl)
  configure(s)
  await s.tick()
  const pub = s.disconnect()
  assert.equal(pub.configured, false)
  assert.equal(pub.lastDoneDate, '')
  assert.equal(pub.snapshot, null)
  assert.equal(s.state.cookie, '')
  await s.tick()
  assert.equal(fetchImpl.calls.length, 2)
  s.destroy()
})

test('clearLogs removes history and persists it', async () => {
  const fetchImpl = mockFetch(successHandler)
  const s = makeService(fetchImpl)
  configure(s)
  await s.tick()
  assert.ok(s.publicState().logs.length > 0)
  const pub = s.clearLogs()
  assert.deepEqual(pub.logs, [])
  const onDisk = JSON.parse(fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8'))
  assert.deepEqual(onDisk.logs, [])
  assert.equal(onDisk.lastDoneDate, '2026-12-24')
  s.destroy()
})

test('host plugin registers its route and cleans up on dispose', async () => {
  const { apply, name, inject } = await import('../lib/index.js')
  assert.equal(name, 'apixd-checkin')
  assert.deepEqual(inject, ['webServer'])
  let route
  const disposers = []
  const ctx = {
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) },
    webServer: { register(r) { route = r; return () => {} } },
    logger: { info() {} },
  }
  apply(ctx, { dataDir: tempDir() })
  assert.equal(route.path, '/apixd-checkin/api')
  assert.equal(route.kind, 'exact')
  assert.equal(typeof route.handler, 'function')
  for (const d of disposers) d()
})

function fakeLoginProvider() {
  const handles = []
  return {
    available: true, handles,
    async open({ url, title }) {
      const state = { cookie: '', closed: false, url, title }
      const handle = {
        state,
        async getCookies() { return state.cookie },
        isClosed() { return state.closed },
        close() { state.closed = true },
      }
      handles.push(handle)
      return handle
    },
  }
}
const tick = () => new Promise((resolve) => setImmediate(resolve))
function quiet(m) {
  for (const svc of m.services.values()) {
    if (svc.kickTimer) { clearTimeout(svc.kickTimer); svc.kickTimer = null }
  }
}

test('identity extraction and API key input validation', () => {
  assert.deepEqual(extractIdentity({ id: 7, email: 'Alice@Example.com', username: 'alice', nickname: '小爱' }), {
    uid: '7', email: 'Alice@Example.com', username: 'alice', nickname: '小爱', label: 'Alice@Example.com',
  })
  assert.equal(extractIdentity({ username: 'bob', nickname: 'Bob' }).label, 'bob')
  assert.equal(identityKey({ uid: '7', email: 'a@b.c' }), 'uid:7')
  assert.equal(identityKey({ email: 'A@B.c' }), 'email:a@b.c')
  assert.equal(parseApiKeyInput('  Bearer sk-test-123  '), 'sk-test-123')
  assert.throws(() => parseApiKeyInput(''), /不能为空/)
  assert.throws(() => parseApiKeyInput('sk-has space'), /不能包含空格/)
  assert.throws(() => parseApiKeyInput('sk-换行\n'), /不能包含空格/)
  assert.throws(() => parseApiKeyInput('x'.repeat(513)), /过长/)
})

test('API key is stored locally, never exposed in public state or logs, and can be verified', async () => {
  const fetchImpl = mockFetch((i, url, init) => {
    assert.equal(url, MODEL_API_BASE_URL + '/models')
    if (init.headers.Authorization === 'Bearer sk-good-secret') return new Response(JSON.stringify({ object: 'list', data: [{ id: 'm1' }, { id: 'm2' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    return fail(401, 'INVALID_API_KEY')
  })
  const s = makeService(fetchImpl)
  s.updateSettings({ apiKey: 'Bearer sk-good-secret' })
  if (s.kickTimer) { clearTimeout(s.kickTimer); s.kickTimer = null }
  let pub = s.publicState()
  assert.equal(pub.apiKeyConfigured, true)
  assert.ok(pub.apiKeyUpdatedAt > 0)
  assert.ok(!JSON.stringify(pub).includes('sk-good-secret'), 'public state must not expose the API key')
  assert.ok(!JSON.stringify(pub.logs).includes('sk-good-secret'), 'logs must not contain the API key')
  const onDisk = JSON.parse(fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8'))
  assert.equal(onDisk.apiKey, 'sk-good-secret')
  const verified = await s.verifyModelApiKey()
  assert.equal(verified.ok, true)
  assert.match(verified.message, /验证通过/)
  assert.match(verified.message, /2 个/)
  s.updateSettings({ apiKey: 'sk-bad-key' })
  if (s.kickTimer) { clearTimeout(s.kickTimer); s.kickTimer = null }
  const rejected = await s.verifyModelApiKey()
  assert.equal(rejected.ok, false)
  assert.match(rejected.error, /无效或无权限/)
  assert.ok(!JSON.stringify(rejected).includes('sk-bad-key'))
  s.updateSettings({ clearApiKey: true })
  if (s.kickTimer) { clearTimeout(s.kickTimer); s.kickTimer = null }
  pub = s.publicState()
  assert.equal(pub.apiKeyConfigured, false)
  assert.equal(s.state.apiKey, '')
  assert.equal((await s.verifyModelApiKey()).ok, false)
  s.destroy()
})

test('web login recognizes accounts automatically and supports several accounts', async () => {
  let clock = BEIJING_0005
  const fetchImpl = mockFetch((i, url, init) => {
    const cookie = init.headers.Cookie || ''
    if (cookie.includes('sid=alice')) {
      if (url.endsWith('/rewards')) return ok(snapshot(false, 1))
      if (url.endsWith('/profile')) return ok({ id: 'u-alice', email: 'alice@example.com', username: 'alice', nickname: '小爱' })
    }
    if (cookie.includes('sid=bob')) {
      if (url.endsWith('/rewards')) return ok(snapshot(true, 5))
      if (url.endsWith('/profile')) return ok({ id: 'u-bob', email: 'bob@example.com', username: 'bob' })
    }
    return fail(401, 'EXPIRED')
  })
  const provider = fakeLoginProvider()
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl, loginProvider: provider, now: () => clock, requestTimeoutMs: 1000, autoStart: false })
  assert.equal(m.publicState().accountCount, 0)
  assert.equal(m.publicState().canWebLogin, true)
  m.updateSettings({ apiKey: 'sk-account-default' })
  let pub = m.publicState()
  assert.equal(pub.apiKeyConfigured, true, 'API key can be set before any account exists')
  assert.ok(!JSON.stringify(pub).includes('sk-account-default'))

  const started = await m.startLogin()
  assert.equal(started.ok, true)
  assert.equal(m.publicState().login.pending, true)
  assert.equal(provider.handles.length, 1)
  await tick()
  provider.handles[0].state.cookie = 'anon=1'
  await m.pollLogin()
  assert.equal(m.publicState().accountCount, 0, 'anonymous cookies are not an account')
  assert.equal(m.publicState().login.pending, true)
  provider.handles[0].state.cookie = 'anon=1; sid=alice'
  await m.pollLogin()
  pub = m.publicState()
  assert.equal(pub.accountCount, 1)
  assert.equal(pub.login.pending, false)
  assert.equal(pub.login.lastResult.ok, true)
  assert.match(pub.login.lastResult.message, /已识别并添加账号：alice@example\.com/)
  assert.equal(pub.accounts[0].label, 'alice@example.com')
  assert.equal(pub.accounts[0].identity.username, 'alice')
  assert.equal(pub.accounts[0].configured, true)
  assert.equal(pub.activeAccountId, pub.accounts[0].id)
  assert.equal(provider.handles[0].isClosed(), true, 'login window closes itself after recognition')
  assert.equal(JSON.parse(fs.readFileSync(path.join(m.accountsDir, pub.activeAccountId, 'state.json'), 'utf8')).apiKey, 'sk-account-default')
  assert.ok(!JSON.stringify(pub).includes('sid=alice'))
  quiet(m)
  const aliceId = pub.activeAccountId

  await m.startLogin()
  await tick()
  provider.handles[1].state.cookie = 'sid=bob'
  await m.pollLogin()
  pub = m.publicState()
  assert.equal(pub.accountCount, 2)
  assert.equal(pub.accounts[1].label, 'bob@example.com')
  assert.equal(pub.activeAccountId, pub.accounts[1].id)
  assert.equal(pub.accounts[0].id, aliceId)
  assert.equal(pub.accounts[0].lastDoneDate, '', 'each account keeps its own reward state')
  assert.equal(provider.handles[1].isClosed(), true)
  quiet(m)
  const bobId = pub.activeAccountId

  // Logging into an existing account refreshes its session rather than duplicating it.
  await m.startLogin()
  await tick()
  provider.handles[2].state.cookie = 'sid=alice; rotated=1'
  await m.pollLogin()
  pub = m.publicState()
  assert.equal(pub.accountCount, 2)
  assert.equal(pub.activeAccountId, aliceId)
  assert.match(pub.login.lastResult.message, /已更新账号：alice@example\.com/)
  assert.equal(m.services.get(aliceId).state.cookie, 'sid=alice; rotated=1')
  quiet(m)

  // Manual actions address only the selected account.
  m.selectAccount(bobId)
  await m.refreshStatus()
  pub = m.publicState()
  assert.equal(pub.activeAccountId, bobId)
  assert.equal(pub.accounts.find((a) => a.id === bobId).lastDoneDate, '2026-12-24')
  assert.equal(pub.accounts.find((a) => a.id === bobId).lastDoneBy, 'observed')
  assert.equal(m.services.get(aliceId).state.lastDoneDate, '', 'Bob refresh does not touch Alice')

  // Removing one account leaves the other intact.
  pub = m.removeAccount(bobId)
  assert.equal(pub.accountCount, 1)
  assert.equal(pub.activeAccountId, aliceId)
  assert.equal(fs.existsSync(path.join(m.accountsDir, bobId)), false)
  assert.equal(m.services.has(bobId), false)
  assert.equal(m.services.get(aliceId).state.cookie, 'sid=alice; rotated=1')
  m.destroy()
})

test('closing or cancelling the login window never adds an account', async () => {
  const provider = fakeLoginProvider()
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl: mockFetch(() => fail(401, 'EXPIRED')), loginProvider: provider, now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  await m.startLogin()
  await tick()
  m.cancelLogin()
  assert.equal(provider.handles[0].isClosed(), true)
  assert.equal(m.publicState().login.pending, false)
  assert.equal(m.publicState().login.error, '')
  await m.startLogin()
  await tick()
  provider.handles[1].close()
  await m.pollLogin()
  assert.equal(m.publicState().login.pending, false)
  assert.match(m.publicState().login.error, /登录窗口已关闭/)
  assert.equal(m.publicState().accountCount, 0)
  m.destroy()
})

test('manager reports when embedded web login is unavailable and manual fallback still works', async () => {
  const fetchImpl = mockFetch((i, url, init) => {
    if (url.endsWith('/profile')) return ok({ email: 'manual@example.com' })
    return ok(snapshot(false, 1))
  })
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl, loginProvider: { available: false, reason: '仅桌面端支持内嵌登录。' }, now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  assert.equal(m.publicState().canWebLogin, false)
  const r = await m.startLogin()
  assert.equal(r.ok, false)
  assert.match(m.publicState().login.lastResult.message, /仅桌面端支持/)
  assert.equal(m.publicState().accountCount, 0)
  let pub = m.updateSettings({ cookie: 'sid=manual' })
  quiet(m)
  assert.equal(pub.accountCount, 1)
  assert.equal(pub.configured, true)
  assert.equal(pub.activeAccountId, pub.accounts[0].id)
  m.destroy()
})

test('API key generation lists groups, creates a real portal key, reveals it on demand and deletes it', async () => {
  const seen = []
  const fetchImpl = mockFetch((i, url, init) => {
    seen.push({ url, method: init.method, body: init.body || '' })
    if (url.endsWith('/catalog')) {
      return ok([
        { id: 46, name: 'DeepSeek · 特惠', platform: 'deepseek', status: 'active', models: [{ name: 'deepseek-v4' }, { name: 'deepseek-chat' }] },
        { id: 91, name: '国模 · 新人免费体验', platform: 'openai', models: [{ name: 'glm-5' }] },
        { id: 999, name: 'pending', platform: 'openai', mode: 'pending', models: [{ name: 'x' }] },
        { id: 1000, name: 'disabled', platform: 'openai', status: 'inactive', models: [{ name: 'x' }] },
        { id: 1001, name: 'empty', platform: 'openai', models: [] },
        { id: 46, name: 'duplicate', platform: 'openai', models: [{ name: 'x' }] },
      ])
    }
    if (url.includes('/keys?page=1&size=100')) {
      assert.equal(init.headers.Cookie, 'sid=alice')
      return ok({ items: [{ id: 5, name: 'dsh-mykey', status: 'active', group_id: 46, suffix: 'cdef', quota: 0, quota_used: 0, days: 0, created_at: '2026-12-24T00:00:00Z' }], pages: 1 })
    }
    if (url.endsWith('/keys/reveal') && init.method === 'POST') {
      assert.deepEqual(JSON.parse(init.body), { id: 5 })
      return ok({ key: 'sk-generated-ultra-secret-cdef' })
    }
    if (url.endsWith('/keys') && init.method === 'POST') {
      assert.equal(init.headers.Cookie, 'sid=alice')
      return ok({ issued: 'sk-generated-ultra-secret-cdef' })
    }
    if (url.endsWith('/keys') && init.method === 'DELETE') {
      assert.deepEqual(JSON.parse(init.body), { id: 5 })
      return ok({})
    }
    return fail(404, 'NOT_FOUND')
  })
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl, loginProvider: { available: false, reason: 'test' }, now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  let missing = await m.createApiKey(undefined, { name: 'x', groupId: 46 })
  assert.equal(missing.ok, false)
  assert.match(missing.error, /请先点击/)
  m.updateSettings({ cookie: 'sid=alice' })
  quiet(m)
  const id = m.publicState().activeAccountId
  const grouped = await m.listApiGroups(id)
  assert.equal(grouped.ok, true)
  assert.deepEqual(grouped.groups.map((g) => g.id), [46, 91])
  assert.equal(grouped.groups[0].modelCount, 2)
  assert.deepEqual(grouped.groups[0].models, ['deepseek-v4', 'deepseek-chat'])
  assert.equal((await m.createApiKey(id, { name: '   ', groupId: 46 })).ok, false)
  assert.equal((await m.createApiKey(id, { name: 'bad', groupId: 0 })).ok, false)
  const created = await m.createApiKey(id, { name: 'dsh-mykey', groupId: 46 })
  assert.equal(created.ok, true)
  assert.equal(created.key, 'sk-generated-ultra-secret-cdef')
  const post = seen.find((x) => x.method === 'POST' && x.url.endsWith('/keys'))
  assert.deepEqual(JSON.parse(post.body), { name: 'dsh-mykey', group_id: 46, quota: 0, days: 0 })
  let pub = m.publicState()
  assert.equal(pub.apiKeyConfigured, true, 'generated key is stored for the current account')
  assert.ok(!JSON.stringify(pub).includes('sk-generated-ultra-secret-cdef'))
  assert.ok(!JSON.stringify(pub.logs).includes('sk-generated-ultra-secret-cdef'))
  assert.equal(JSON.parse(fs.readFileSync(path.join(m.accountsDir, id, 'state.json'), 'utf8')).apiKey, 'sk-generated-ultra-secret-cdef')
  const listed = await m.listApiKeys(id)
  assert.equal(listed.ok, true)
  assert.equal(listed.keys.length, 1)
  assert.equal(listed.keys[0].name, 'dsh-mykey')
  assert.equal(listed.keys[0].suffix, 'cdef')
  assert.equal(listed.keys[0].groupId, 46)
  assert.ok(!JSON.stringify(listed).includes('sk-generated-ultra-secret-cdef'), 'list endpoint never exposes the full key')
  const revealed = await m.revealApiKey(id, 5)
  assert.equal(revealed.ok, true)
  assert.equal(revealed.key, 'sk-generated-ultra-secret-cdef')
  const deleted = await m.deleteApiKey(id, 5)
  assert.equal(deleted.ok, true)
  assert.ok(!JSON.stringify(deleted.state.logs).includes('sk-generated-ultra-secret-cdef'))
  await m.verifyApiKey(id)
  const verifyCall = seen.find((x) => x.url === MODEL_API_BASE_URL + '/models')
  assert.ok(verifyCall, 'the generated key can be verified through the model API')
  m.destroy()
})

test('API key management surfaces an expired login without leaking credentials', async () => {
  const fetchImpl = mockFetch((i, url) => {
    if (url.endsWith('/catalog')) return fail(500, 'DOWN')
    return fail(401, 'EXPIRED')
  })
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl, loginProvider: { available: false, reason: 'test' }, now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  m.updateSettings({ cookie: 'sid=secret-cookie' })
  quiet(m)
  const id = m.publicState().activeAccountId
  const listed = await m.listApiKeys(id)
  assert.equal(listed.ok, false)
  assert.match(listed.error, /登录状态已失效/)
  assert.ok(!JSON.stringify(listed).includes('secret-cookie'))
  const created = await m.createApiKey(id, { name: 'x', groupId: 46 })
  assert.equal(created.ok, false)
  assert.match(created.error, /登录状态已失效/)
  const grouped = await m.listApiGroups(id)
  assert.equal(grouped.ok, false)
  assert.match(grouped.error, /HTTP 500/)
  m.destroy()
})

test('points snapshot includes remaining model points and wallet balance, and every account exposes its own points', async () => {
  const raw = (remaining, balance, checked, current) => ({
    streak: { checked_today: checked, current, longest: current + 1, total: 10, today_amount: 0.6, next_day: current + 1, next_amount: 0.75, ladder: [0.5, 0.6, 0.75] },
    group91: { active: true, group_id: 91, daily_cap: 5, remaining },
    balance,
    next_reset_at: '2026-12-24T16:00:00Z',
  })
  const fetchImpl = mockFetch((i, url, init) => {
    const cookie = init.headers.Cookie || ''
    if (cookie.includes('sid=alice')) return ok(raw(1352.6, 1, true, 2))
    if (cookie.includes('sid=bob')) return ok(raw(800.25, 0.5, true, 1))
    return fail(401, 'EXPIRED')
  })
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl, loginProvider: { available: false, reason: 'test' }, now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  m.updateSettings({ cookie: 'sid=alice' })
  quiet(m)
  const alice = m.publicState().activeAccountId
  m.addManualAccount('sid=bob')
  quiet(m)
  const bob = m.publicState().activeAccountId
  let pub = m.publicState()
  assert.equal(pub.accounts.length, 2)
  assert.equal(pub.accounts[0].points, null, 'no points before the first refresh')

  const all = await m.refreshAllPoints()
  assert.equal(all.ok, true)
  assert.equal(all.refreshed, 2)
  pub = all.state
  const a = pub.accounts.find((x) => x.id === alice)
  const b = pub.accounts.find((x) => x.id === bob)
  assert.equal(a.points, 1352600)
  assert.equal(b.points, 800250)
  assert.equal(a.walletBalance, 1)
  assert.equal(b.walletBalance, 0.5)
  assert.equal(a.snapshot.remainingPoints, 1352600)
  assert.equal(b.snapshot.checkedToday, true)
  assert.equal(b.lastDoneDate, '2026-12-24', 'points sync records an observed check-in for that account only')
  assert.equal(a.snapshot.fetchedAt, BEIJING_0005)
  assert.ok(!JSON.stringify(pub).includes('sid=alice'), 'points state must never expose cookies')
  assert.ok(!JSON.stringify(pub).includes('sid=bob'))

  // Sync is quiet: it does not spam the run log every minute.
  const logsBefore = JSON.stringify(m.services.get(bob).state.logs)
  await m.refreshAllPoints()
  assert.equal(JSON.stringify(m.services.get(bob).state.logs), logsBefore)
  m.destroy()
})

test('refreshAllPoints reports accounts whose session expired without failing the healthy ones', async () => {
  const fetchImpl = mockFetch((i, url, init) => {
    const cookie = init.headers.Cookie || ''
    if (cookie.includes('sid=good')) return ok({ streak: { checked_today: true, current: 3 }, group91: { remaining: 2.5 }, balance: 0 })
    return fail(401, 'EXPIRED')
  })
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl, loginProvider: { available: false, reason: 'test' }, now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  m.updateSettings({ cookie: 'sid=good' })
  quiet(m)
  const good = m.publicState().activeAccountId
  m.addManualAccount('sid=stale')
  quiet(m)
  const all = await m.refreshAllPoints()
  assert.equal(all.ok, false)
  assert.equal(all.refreshed, 1)
  assert.equal(all.failed.length, 1)
  assert.equal(all.state.accounts.find((x) => x.id === good).points, 2500)
  const stale = m.services.get(all.state.accounts.find((x) => x.id !== good).id)
  assert.equal(stale.state.lastError.kind, 'auth')
  assert.equal(stale.publicState().nextRunAt, null)
  m.destroy()
})

test('exportCookie returns only the requested account credential and requires a login', async () => {
  const fetchImpl = mockFetch(successHandler)
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl, loginProvider: { available: false, reason: 'test' }, now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  const empty = m.exportCookie()
  assert.equal(empty.ok, false)
  m.updateSettings({ cookie: 'session=alice-secret; theme=dark' })
  quiet(m)
  const alice = m.publicState().activeAccountId
  const exported = m.exportCookie()
  assert.equal(exported.ok, true)
  assert.equal(exported.cookie, 'session=alice-secret; theme=dark')
  assert.equal(exported.label, 'apixd 账号 1')
  // Exporting never logs or exposes the cookie in public state.
  assert.ok(!JSON.stringify(m.publicState()).includes('alice-secret'))
  m.disconnectActive(alice)
  assert.equal(m.exportCookie(alice).ok, false)
  m.destroy()
})

// ---- v2.3: stable identity (uid from rewards / bootstrap), duplicate folding, in-place re-login ----

function uidFetch() {
  const users = {
    'sid=u1': { uid: 80, email: 'one@example.com', username: 'userone', nickname: '一号' },
    'sid=u2': { uid: 81, email: 'two@example.com', username: 'usertwo', nickname: '二号' },
    'sid=u4': { uid: 80, email: 'one@example.com', username: 'userone', nickname: '一号' },
  }
  return mockFetch((i, url, init) => {
    const cookie = init.headers.Cookie || ''
    const u = users[cookie]
    if (!u) return fail(401, 'EXPIRED')
    if (url.includes('/bootstrap?auth=1')) return ok({ member: { id: u.uid, email: u.email, username: u.username, nickname: u.nickname, status: 'active' }, site: {}, features: {}, fx: 7 })
    if (url.endsWith('/profile')) return ok({ nickname: u.nickname, rank_public: false }) // no id/email here, like the real site
    if (url.endsWith('/rewards')) return ok({ uid: u.uid, balance: 1, group91: { active: true, remaining: 2.5 }, streak: { checked_today: true, current: 2, longest: 3, today_amount: 0.6, next_day: 3, next_amount: 0.75, ladder: [0.5, 0.6, 0.75] } })
    return fail(404, 'NOT_FOUND')
  })
}

test('login identity uses bootstrap member id (uid), so the same account is refreshed instead of duplicated', async () => {
  const provider = fakeLoginProvider()
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl: uidFetch(), loginProvider: provider, now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  await m.startLogin()
  await tick()
  provider.handles[0].state.cookie = 'sid=u1'
  await m.pollLogin()
  let pub = m.publicState()
  assert.equal(pub.accountCount, 1)
  assert.equal(pub.accounts[0].uid, '80')
  assert.equal(pub.accounts[0].identity.uid, '80')
  assert.equal(pub.accounts[0].label, 'one@example.com')
  assert.equal(provider.handles[0].isClosed(), true)
  quiet(m)
  await m.startLogin()
  await tick()
  provider.handles[1].state.cookie = 'sid=u4' // same account, new cookie
  await m.pollLogin()
  pub = m.publicState()
  assert.equal(pub.accountCount, 1, 'same uid must not create a second slot')
  assert.equal(pub.login.lastResult.ok, true)
  assert.match(pub.login.lastResult.message, /已更新账号/)
  assert.equal(m.services.get(pub.accounts[0].id).state.cookie, 'sid=u4')
  quiet(m)
  await m.startLogin()
  await tick()
  provider.handles[2].state.cookie = 'sid=u2' // different account
  await m.pollLogin()
  pub = m.publicState()
  assert.equal(pub.accountCount, 2)
  assert.equal(pub.accounts[1].uid, '81')
  assert.equal(pub.login.lastResult.ok, true)
  quiet(m)
  m.destroy()
})

test('older slots with empty identity are matched by the uid returned from rewards', async () => {
  const fetchImpl = uidFetch()
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl, loginProvider: fakeLoginProvider(), now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  m.updateSettings({ cookie: 'sid=u1' })
  quiet(m)
  const first = m.publicState().activeAccountId
  // Simulate a slot saved by an older build: identity empty, snapshot without uid.
  const metaA = m.index.accounts.find((a) => a.id === first)
  metaA.identity = {}
  metaA.label = 'apixd 账号 1'
  const svcA = m.services.get(first)
  svcA.state.snapshot = { ...svcA.state.snapshot, uid: '' }
  svcA.persist()
  // Second slot, same account, also empty identity (like the user's duplicate #4).
  const second = m.addManualAccount('sid=u4')
  quiet(m)
  m.index.accounts.find((a) => a.id === second).identity = {}
  m.index.accounts.find((a) => a.id === second).label = 'apixd 账号 4'
  m.persistIndex()
  m.services.get(second).state.cookieUpdatedAt = 1000 + BEIJING_0005
  m.services.get(first).state.cookieUpdatedAt = 500
  assert.equal(m.publicState().accountCount, 2)
  const state = await m.reconcileIdentities()
  assert.equal(state.accountCount, 1, 'duplicate uid entries must be folded')
  assert.equal(state.activeAccountId, first, 'the original slot keeps its position')
  assert.equal(state.accounts[0].label, 'apixd 账号 1', 'custom/original label preserved')
  assert.equal(state.accounts[0].uid, '80')
  assert.equal(m.services.get(first).state.cookie, 'sid=u4', 'the survivor keeps the fresher cookie')
  assert.equal(m.services.has(second), false)
  m.destroy()
})

test('re-login (重新登录) refreshes an expired slot in place and keeps position, switch, schedule, API key and logs', async () => {
  let clock = BEIJING_0005
  const provider = fakeLoginProvider()
  let posts = 0
  const inner = uidFetch()
  const fetchImpl = async (url, init) => {
    if (init.method === 'POST') { posts += 1; return ok({ streak_day: 2, reward_amount: 0.6, granted_streak_draw: false, snapshot: { uid: 80, streak: { checked_today: true, current: 2 } } }) }
    return inner(url, init)
  }
  const dir = tempDir()
  const m = new AccountManager({ dataDir: dir, fetchImpl, loginProvider: provider, now: () => clock, requestTimeoutMs: 1000, autoStart: false })
  m.updateSettings({ cookie: 'sid=u1' })
  quiet(m)
  const first = m.publicState().activeAccountId
  // Give account 1 its captured identity (as after any successful recognition).
  m.index.accounts.find((a) => a.id === first).identity = { uid: '80', email: 'one@example.com' }
  m.persistIndex()
  m.addManualAccount('sid=u2')
  quiet(m)
  const second = m.publicState().activeAccountId
  // Account 1 becomes expired, disabled, custom schedule, has an API key and some history.
  const svc = m.services.get(first)
  svc.state.cookie = 'sid=expired'
  svc.state.enabled = false
  svc.state.scheduleTime = '08:30'
  svc.state.apiKey = 'sk-local-model-key'
  svc.state.logs = [{ at: 1, level: 'info', text: '旧记录' }]
  svc.state.lastError = { at: 2, code: 'EXPIRED', kind: 'auth', message: '登录状态已失效' }
  svc.persist()
  m.index.activeAccountId = second // make account 2 current so we can check re-login selects the target
  m.persistIndex()
  let pub = m.publicState()
  assert.equal(pub.accountCount, 2)
  assert.equal(pub.accounts[0].lastError.kind, 'auth')
  assert.equal(pub.accounts[1].lastError, null)

  // Click 重新登录 on account 1.
  const started = await m.startLogin({ accountId: first })
  assert.equal(started.ok, true)
  await tick()
  pub = m.publicState()
  assert.equal(pub.login.pending, true)
  assert.equal(pub.login.mode, 'relogin')
  assert.equal(pub.login.targetId, first)
  // Still on the sign-in page: pending stays, nothing changes.
  await m.pollLogin()
  assert.equal(m.publicState().accountCount, 2)
  assert.equal(m.publicState().login.pending, true)
  // Logged in as the wrong account (u2): must be rejected and account 1 stays expired, account 2 untouched.
  provider.handles[0].state.cookie = 'sid=u2'
  await m.pollLogin()
  pub = m.publicState()
  assert.equal(pub.login.pending, true)
  assert.match(pub.login.error, /不一致/)
  assert.equal(m.services.get(first).state.cookie, 'sid=expired')
  assert.equal(m.services.get(second).state.cookie, 'sid=u2')
  // Now the user logs in with account 1's own credentials.
  provider.handles[0].state.cookie = 'sid=u1'
  m.login.nextTryAt = 0
  await m.pollLogin()
  pub = m.publicState()
  assert.equal(pub.login.pending, false)
  assert.equal(pub.login.lastResult.ok, true)
  assert.match(pub.login.lastResult.message, /重新登录成功/)
  assert.equal(provider.handles[0].isClosed(), true)
  assert.equal(pub.accountCount, 2, 're-login never creates a new slot')
  assert.equal(pub.accounts[0].id, first, 'position kept')
  assert.equal(pub.activeAccountId, first, 're-logged account becomes current')
  assert.equal(svc.state.cookie, 'sid=u1')
  assert.equal(svc.state.enabled, false, 'switch state kept')
  assert.equal(svc.state.scheduleTime, '08:30')
  assert.equal(svc.state.apiKey, 'sk-local-model-key', 'API key kept')
  assert.ok(svc.state.logs.some((l) => l.text === '旧记录'), 'history kept')
  assert.equal(svc.state.lastError, null, 'expired error cleared')
  assert.equal(pub.accounts[0].lastError, null)
  await svc.refreshStatus()
  pub = m.publicState()
  assert.equal(pub.accounts[0].lastError, null, 'account works again after re-login')
  assert.equal(pub.accounts[0].points, 2500)
  assert.equal(posts, 0, 're-linking does not re-submit a check-in')
  quiet(m)
  m.destroy()
})

test('re-login folds a duplicate slot of the same uid into one instead of leaving two', async () => {
  const provider = fakeLoginProvider()
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl: uidFetch(), loginProvider: provider, now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  m.updateSettings({ cookie: 'sid=u1' })
  quiet(m)
  const first = m.publicState().activeAccountId
  m.addManualAccount('sid=u2')
  quiet(m)
  const second = m.publicState().activeAccountId
  // Give account 2 the identity of u1 in its identity record (simulating a duplicate of account 1).
  m.index.accounts.find((a) => a.id === second).identity = { uid: '80', email: 'one@example.com' }
  m.index.accounts.find((a) => a.id === second).label = 'apixd 账号 4'
  m.persistIndex()
  m.services.get(second).state.cookieUpdatedAt = 1000 + BEIJING_0005
  m.services.get(first).state.cookieUpdatedAt = 500
  m.index.activeAccountId = second
  m.persistIndex()
  // The user clicks 重新登录 on 「apixd 账号 1」 (the original slot) and logs in again.
  await m.startLogin({ accountId: first })
  await tick()
  provider.handles[0].state.cookie = 'sid=u4'
  await m.pollLogin()
  const pub = m.publicState()
  assert.equal(pub.accountCount, 1, 'duplicate of the same uid must be folded')
  assert.equal(pub.login.pending, false)
  assert.equal(pub.login.lastResult.ok, true)
  assert.equal(pub.accounts[0].id, first, 'the slot the user re-logged in survives')
  assert.equal(m.services.get(first).state.cookie, 'sid=u4')
  assert.equal(m.services.get(first).state.enabled, true, 'switch state kept from the surviving slot')
  assert.equal(m.index.accounts[0].identity.uid, '80')
  quiet(m)
  m.destroy()
})

test('re-login rejects an unknown or removed target without opening a window', async () => {
  const provider = fakeLoginProvider()
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl: uidFetch(), loginProvider: provider, now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  const r = await m.startLogin({ accountId: 'does-not-exist' })
  assert.equal(r.ok, false)
  assert.match(r.error, /不存在/)
  assert.equal(provider.handles.length, 0)
  m.destroy()
})

test('reconcileIdentities leaves expired slots untouched and merges only confirmed duplicates', async () => {
  const fetchImpl = mockFetch((i, url, init) => {
    const cookie = init.headers.Cookie || ''
    if (cookie === 'sid=live-a' || cookie === 'sid=live-b') return ok({ uid: 77, balance: 0, group91: { remaining: 1 }, streak: { checked_today: false, current: 1, longest: 1, today_amount: 0.5, next_day: 2, next_amount: 0.6, ladder: [0.5, 0.6] } })
    return fail(401, 'EXPIRED')
  })
  const m = new AccountManager({ dataDir: tempDir(), fetchImpl, loginProvider: fakeLoginProvider(), now: () => BEIJING_0005, requestTimeoutMs: 1000, autoStart: false })
  m.updateSettings({ cookie: 'sid=live-a' })
  quiet(m)
  m.addManualAccount('sid=expired-zero')
  quiet(m)
  m.addManualAccount('sid=live-b')
  quiet(m)
  assert.equal(m.publicState().accountCount, 3)
  const st = await m.reconcileIdentities()
  assert.equal(st.accountCount, 2, 'two live slots with same uid fold into one; expired stays')
  assert.equal(st.accounts.filter((a) => a.uid === '77').length, 1)
  m.destroy()
})
