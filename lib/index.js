import path from 'node:path'
import { AccountManager } from './core.js'
import { createBrowserLoginProvider } from './browser-login.js'

export const name = 'apixd-checkin'
export const inject = ['webServer']

const API_PATH = '/apixd-checkin/api'
const MAX_BODY_BYTES = 32 * 1024

function resolveDataDir(config) {
  if (typeof config?.dataDir === 'string' && config.dataDir.trim()) return path.resolve(config.dataDir)
  if (process.env.DSH_HOME) return path.join(process.env.DSH_HOME, 'apixd-checkin')
  return 'D:/DSH/home/apixd-checkin'
}

function sendJson(res, status, payload) {
  if (res.headersSent) return
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(JSON.stringify(payload))
}

/**
 * The endpoint can spend the saved login and change plugin state, so only the
 * local DSH page is admitted. The custom header plus JSON content type also
 * force a CORS preflight for any cross-origin browser request.
 */
function requestAllowed(req) {
  if (req.headers['x-apixd-checkin'] !== '1') return false
  if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) return false
  if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') return false
  const remote = String(req.socket?.remoteAddress || '')
  const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
  const host = String(req.headers.host || '').toLowerCase()
  const hostLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
  const origin = req.headers.origin
  if (origin && origin !== 'null') {
    try {
      const u = new URL(origin)
      if (u.host.toLowerCase() === host) return true
      // DSH Desktop serves its renderer from the app scheme and forwards API
      // calls to the owned loopback Host with the owner cookie attached.
      if (loopback && hostLocal && (u.protocol === 'dsh-app:' || u.protocol === 'app:')) return true
      return false
    } catch {
      return false
    }
  }
  return loopback
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    let done = false
    const chunks = []
    const fail = (message, status) => {
      if (done) return
      done = true
      reject(Object.assign(new Error(message), { status }))
    }
    req.on('data', (chunk) => {
      if (done) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) return fail('请求体过大。', 413)
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (done) return
      done = true
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim()
        const body = text ? JSON.parse(text) : {}
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object')
        resolve(body)
      } catch {
        reject(Object.assign(new Error('请求体必须是 JSON 对象。'), { status: 400 }))
      }
    })
    req.on('error', () => fail('读取请求失败。', 400))
  })
}

export function apply(ctx, config = {}) {
  const dataDir = resolveDataDir(config)
  const manager = new AccountManager({
    dataDir,
    loginProvider: config.loginProvider || createBrowserLoginProvider({ dataDir }),
    autoStart: config.autoStart !== false,
  })

  ctx.effect(() => () => manager.destroy())

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: API_PATH,
    handler: async (req, res) => {
      if (!requestAllowed(req)) {
        sendJson(res, 403, { ok: false, error: '仅允许本机 DSH 页面访问。' })
        return
      }
      if (req.method !== 'POST') {
        res.setHeader('allow', 'POST')
        sendJson(res, 405, { ok: false, error: '仅支持 POST。' })
        return
      }
      let body
      try {
        body = await readJsonBody(req)
      } catch (err) {
        sendJson(res, err.status || 400, { ok: false, error: err.message })
        return
      }
      try {
        switch (body.op) {
          case 'state':
            sendJson(res, 200, { ok: true, state: manager.publicState() })
            return
          case 'save':
            try {
              const state = manager.updateSettings({
                cookie: body.cookie, enabled: body.enabled, scheduleTime: body.scheduleTime,
                apiBase: body.apiBase, apiKey: body.apiKey, clearApiKey: body.clearApiKey === true,
                accountId: typeof body.id === 'string' ? body.id : undefined,
              })
              sendJson(res, 200, { ok: true, state })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: err?.message || '保存失败。', state: manager.publicState() })
            }
            return
          case 'disconnect':
            sendJson(res, 200, { ok: true, state: manager.disconnectActive(body.id) })
            return
          case 'clearLogs':
            sendJson(res, 200, { ok: true, state: manager.clearLogs(body.id) })
            return
          case 'checkin':
            sendJson(res, 200, await manager.checkinNow(body.id))
            return
          case 'refresh':
            sendJson(res, 200, await manager.refreshStatus(body.id))
            return
          case 'refreshAll':
            sendJson(res, 200, await manager.refreshAllPoints())
            return
          case 'exportCookie':
            sendJson(res, 200, manager.exportCookie(typeof body.id === 'string' ? body.id : undefined))
            return
          case 'loginStart':
            sendJson(res, 200, await manager.startLogin({ accountId: typeof body.id === 'string' && body.id ? body.id : undefined }))
            return
          case 'loginCancel':
            sendJson(res, 200, { ok: true, state: manager.cancelLogin() })
            return
          case 'selectAccount':
            try {
              sendJson(res, 200, { ok: true, state: manager.selectAccount(body.id) })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: err?.message || '切换账号失败。', state: manager.publicState() })
            }
            return
          case 'reconcile':
            sendJson(res, 200, { ok: true, state: await manager.reconcileIdentities() })
            return
          case 'removeAccount':
            sendJson(res, 200, { ok: true, state: manager.removeAccount(body.id) })
            return
          case 'clearApiKey':
            try {
              const state = manager.updateSettings({ clearApiKey: true, accountId: typeof body.id === 'string' ? body.id : undefined })
              sendJson(res, 200, { ok: true, state })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: err?.message || '清除密钥失败。', state: manager.publicState() })
            }
            return
          case 'verifyApiKey':
            sendJson(res, 200, await manager.verifyApiKey(body.id))
            return
          case 'apiKeyGroups':
            sendJson(res, 200, await manager.listApiGroups(body.id))
            return
          case 'apiKeysList':
            sendJson(res, 200, await manager.listApiKeys(body.id))
            return
          case 'apiKeyCreate':
            sendJson(res, 200, await manager.createApiKey(body.id, { name: body.name, groupId: body.groupId, quota: body.quota, days: body.days }))
            return
          case 'apiKeyReveal':
            sendJson(res, 200, await manager.revealApiKey(body.id, body.keyId))
            return
          case 'apiKeyDelete':
            sendJson(res, 200, await manager.deleteApiKey(body.id, body.keyId))
            return
          default:
            sendJson(res, 400, { ok: false, error: '未知操作。' })
        }
      } catch (err) {
        sendJson(res, 500, { ok: false, error: '插件内部错误：' + (err?.message || String(err)), state: manager.publicState() })
      }
    },
  }))

  try { ctx.logger?.info?.('apixd 每日签到已启动（多账号），数据目录：%s', manager.dataDir) } catch {}
  if (config.reconcileOnStart !== false) {
    // Backfill stable apixd uids for older slots and fold duplicates of one account.
    const timer = setTimeout(() => { if (manager.index.accounts.length) manager.reconcileIdentities().catch(() => {}) }, 2500)
    if (typeof timer.unref === 'function') timer.unref()
  }
}
