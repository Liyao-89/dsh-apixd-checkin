import path from 'node:path'
import fs from 'node:fs'
import { AccountManager } from './core.js'
import { createBrowserLoginProvider } from './browser-login.js'
import { createDialogProvider } from './native-dialog.js'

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

/** Safe default file name for a CK export (Chinese names kept, illegal characters replaced). */
function exportFileName(label, ext) {
  let base = String(label || 'apixd-account')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'apixd-account'
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base)) base = 'apixd-' + base
  return 'apixd-ck-' + base + '.' + (ext === 'json' ? 'json' : 'txt')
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
  const dialogs = config.dialogProvider || createDialogProvider()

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
            sendJson(res, 200, { ok: true, state: manager.publicState(), poolSummary: { count: (manager.index.pool || []).length, dirs: manager.poolDirectories() } })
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
          case 'exportInfo':
            sendJson(res, 200, {
              ok: true,
              exportDir: manager.suggestedExportDir(),
              rememberedDir: manager.index.defaults.exportDir || '',
              nativeDialog: !!dialogs.available,
              dialogUnavailableReason: dialogs.reason || '',
              accounts: manager.publicState().accounts.map((a) => ({ id: a.id, label: a.label, configured: a.configured })),
            })
            return
          case 'poolState':
            sendJson(res, 200, { ok: true, pool: manager.poolPublic(), dirs: manager.poolDirectories(), autoRecover: manager.index.defaults.autoRecover !== false, immediateOnStart: manager.index.defaults.immediateOnStart !== false, state: manager.publicState() })
            return
          case 'poolAddDir':
            try {
              manager.addPoolDir(body.dir)
              const scanned = await manager.rescanPoolDirs()
              sendJson(res, 200, { ok: true, pool: manager.poolPublic(), dirs: manager.poolDirectories(), scanned, state: manager.publicState() })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: err?.message || '添加 CK 文件夹失败。', dirs: manager.poolDirectories(), pool: manager.poolPublic() })
            }
            return
          case 'poolRemoveDir':
            manager.removePoolDir(body.dir)
            sendJson(res, 200, { ok: true, pool: manager.poolPublic(), dirs: manager.poolDirectories() })
            return
          case 'poolPickDir':
            if (!dialogs.available || typeof dialogs.pickFolder !== 'function') {
              sendJson(res, 200, { ok: false, error: dialogs.reason || '当前环境不支持系统文件夹选择窗口，请直接填写文件夹路径。' })
              return
            }
            try {
              const picked = await dialogs.pickFolder({ title: '选择存放 CK 文件的文件夹（之后每次打开 DSH 都会扫描）', initialDir: manager.poolDirectories()[0] || manager.suggestedExportDir() })
              if (!picked.ok) { sendJson(res, 200, { ok: false, cancelled: !!picked.cancelled, error: picked.cancelled ? '' : (picked.error || '选择文件夹失败。') }); return }
              const pool = manager.addPoolDir(picked.path)
              let scanned = null
              try { scanned = await manager.rescanPoolDirs() } catch {}
              sendJson(res, 200, { ok: true, pool, dirs: manager.poolDirectories(), scanned, state: manager.publicState() })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: '选择 CK 文件夹失败：' + (err?.message || String(err)) })
            }
            return
          case 'poolClear':
            sendJson(res, 200, { ok: true, pool: manager.poolClear() })
            return
          case 'poolRescan':
            sendJson(res, 200, { ok: true, scanned: manager.importPoolFromDirs(), pool: manager.poolPublic(), dirs: manager.poolDirectories() })
            return
          case 'poolRecover':
            sendJson(res, 200, { ok: true, ...(await manager.runRecovery()), state: manager.publicState(), pool: manager.poolPublic() })
            return
          case 'setAutomation':
            try {
              sendJson(res, 200, { ok: true, state: manager.setAutomationFlags({ immediateOnStart: body.immediateOnStart, autoRecover: body.autoRecover, autoLearnPool: body.autoLearnPool }) })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: err?.message || '保存自动化设置失败。', state: manager.publicState() })
            }
            return
          case 'importText':
            if (typeof body.text !== 'string' || body.text.length > 1024 * 1024) {
              sendJson(res, 200, { ok: false, error: '粘贴内容过长或格式不正确（上限 1 MB）。' })
              return
            }
            sendJson(res, 200, { ...(await manager.importCookies({ text: body.text })), state: manager.publicState(), pool: manager.poolPublic() })
            return
          case 'importPickFiles':
            if (!dialogs.available || typeof dialogs.pickOpenFiles !== 'function') {
              sendJson(res, 200, { ok: false, error: dialogs.reason || '当前环境不支持系统文件选择窗口，请把 CK 文件放进 CK 文件夹后点「重新扫描」，或直接粘贴 Cookie。' })
              return
            }
            try {
              const picked = await dialogs.pickOpenFiles({ title: '选择要导入的 CK 文件（可多选）', initialDir: (manager.poolDirectories()[0] || manager.suggestedExportDir()) })
              if (!picked.ok) {
                sendJson(res, 200, { ok: false, cancelled: !!picked.cancelled, error: picked.cancelled ? '' : (picked.error || '选择文件失败。') })
                return
              }
              const report = await manager.importCookies({ files: picked.paths })
              sendJson(res, 200, { ...report, picked: picked.paths.length, state: manager.publicState(), pool: manager.poolPublic() })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: '批量导入失败：' + (err?.message || String(err)) })
            }
            return
          case 'importFiles':
            if (!Array.isArray(body.files) || body.files.length > 200 || body.files.some((f) => typeof f !== 'string')) {
              sendJson(res, 200, { ok: false, error: '文件列表无效。' })
              return
            }
            sendJson(res, 200, { ...(await manager.importCookies({ files: body.files })), state: manager.publicState(), pool: manager.poolPublic() })
            return
          case 'importFolder':
            try {
              if (typeof body.dir !== 'string' || !body.dir.trim() || !path.isAbsolute(body.dir.trim())) {
                sendJson(res, 200, { ok: false, error: '文件夹必须是完整的绝对路径。' })
                return
              }
              const dir = path.resolve(body.dir.trim())
              let st = null
              try { st = fs.statSync(dir) } catch {}
              if (!st || !st.isDirectory()) { sendJson(res, 200, { ok: false, error: '文件夹不存在：' + dir }); return }
              const files = manager._listCkFiles([dir])
              if (!files.length) { sendJson(res, 200, { ok: false, error: '这个文件夹里没有 .txt 或 .json 文件：' + dir }); return }
              const report = await manager.importCookies({ files })
              // Optionally remember the folder for automatic rescans on every DSH start.
              if (body.remember === true) { try { manager.addPoolDir(dir) } catch {} }
              sendJson(res, 200, { ...report, dir, files: files.length, state: manager.publicState(), pool: manager.poolPublic(), dirs: manager.poolDirectories() })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: '导入文件夹失败：' + (err?.message || String(err)) })
            }
            return
          case 'importPickFolder':
            if (!dialogs.available || typeof dialogs.pickFolder !== 'function') {
              sendJson(res, 200, { ok: false, error: dialogs.reason || '当前环境不支持系统文件夹选择窗口，请直接填写 CK 文件夹路径。' })
              return
            }
            try {
              const picked = await dialogs.pickFolder({ title: '选择存放 CK 文件的文件夹（自动扫描并导入全部）', initialDir: manager.poolDirectories()[0] || manager.suggestedExportDir() })
              if (!picked.ok) { sendJson(res, 200, { ok: false, cancelled: !!picked.cancelled, error: picked.cancelled ? '' : (picked.error || '选择文件夹失败。') }); return }
              const pool = manager.addPoolDir(picked.path)
              const report = await manager.importCookies({ files: manager._listCkFiles([picked.path]) })
              sendJson(res, 200, { ...report, pool, dirs: manager.poolDirectories(), state: manager.publicState() })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: '导入 CK 文件夹失败：' + (err?.message || String(err)) })
            }
            return
          case 'exportPickFolder':
            if (!dialogs.available || typeof dialogs.pickFolder !== 'function') {
              sendJson(res, 200, { ok: false, error: dialogs.reason || '当前环境不支持系统文件夹选择窗口，请直接填写路径。' })
              return
            }
            try {
              const picked = await dialogs.pickFolder({ title: '选择 CK 导出的默认文件夹', initialDir: manager.suggestedExportDir() })
              if (!picked.ok) {
                sendJson(res, 200, { ok: false, cancelled: !!picked.cancelled, error: picked.cancelled ? '' : (picked.error || '选择文件夹失败。') })
                return
              }
              sendJson(res, 200, { ok: true, dir: picked.path, rememberedDir: picked.path })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: '选择文件夹失败：' + (err?.message || String(err)) })
            }
            return
          case 'exportPickFile':
            if (!dialogs.available || typeof dialogs.pickSaveFile !== 'function') {
              sendJson(res, 200, { ok: false, error: dialogs.reason || '当前环境不支持系统保存窗口，请直接填写完整路径。' })
              return
            }
            try {
              const exp = manager.exportCookie(typeof body.id === 'string' ? body.id : undefined)
              if (!exp.ok) { sendJson(res, 200, { ok: false, error: exp.error }); return }
              const picked = await dialogs.pickSaveFile({
                title: '选择 CK 保存位置（' + exp.label + '）',
                initialDir: manager.suggestedExportDir(),
                fileName: exportFileName(exp.label, body.format === 'json' ? 'json' : 'txt'),
                format: body.format,
              })
              if (!picked.ok) {
                sendJson(res, 200, { ok: false, cancelled: !!picked.cancelled, error: picked.cancelled ? '' : (picked.error || '选择保存位置失败。') })
                return
              }
              sendJson(res, 200, { ok: true, path: picked.path, dir: path.dirname(picked.path) })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: '选择保存位置失败：' + (err?.message || String(err)) })
            }
            return
          case 'exportSetDir':
            try {
              const dir = manager.setExportDir(body.dir)
              sendJson(res, 200, { ok: true, exportDir: dir })
            } catch (err) {
              sendJson(res, 200, { ok: false, error: err?.message || '设置默认导出位置失败。' })
            }
            return
          case 'exportBrowse':
            sendJson(res, 200, body.mode === 'files' ? manager.browseFiles(typeof body.dir === 'string' ? body.dir : '') : manager.browseFolders(typeof body.dir === 'string' ? body.dir : ''))
            return
          case 'exportBatch':
            try {
              const report = manager.exportCookiesBatch(Array.isArray(body.ids) ? body.ids : [], {
                dir: typeof body.dir === 'string' ? body.dir : '',
                format: body.format === 'json' ? 'json' : 'txt',
                layout: body.layout === 'separate' ? 'separate' : 'combined',
                overwrite: body.overwrite === true,
              })
              sendJson(res, 200, report)
            } catch (err) {
              sendJson(res, 200, { ok: false, error: '批量导出失败：' + (err?.message || String(err)) })
            }
            return
          case 'exportWrite':
            try {
              sendJson(res, 200, manager.writeCookieFile(typeof body.id === 'string' ? body.id : undefined, { path: body.path, format: body.format, overwrite: body.overwrite === true }))
            } catch (err) {
              sendJson(res, 200, { ok: false, error: '导出失败：' + (err?.message || String(err)) })
            }
            return
          case 'exportReveal':
            if (typeof body.path !== 'string' || !body.path || !dialogs.available || typeof dialogs.reveal !== 'function') {
              sendJson(res, 200, { ok: false, error: '当前环境不支持打开文件夹。' })
              return
            }
            sendJson(res, 200, dialogs.reveal(body.path))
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
    const timer = setTimeout(() => {
      if (!manager.index.accounts.length && !(manager.index.pool || []).length) return
      manager.reconcileIdentities()
        .catch(() => {})
        .then(() => manager.startupTasks())
        .catch(() => {})
    }, 2500)
    if (typeof timer.unref === 'function') timer.unref()
  }
}
