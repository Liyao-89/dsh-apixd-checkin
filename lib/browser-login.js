import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'

const LOGIN_URL_PATH = '/portal-api/rewards'

function findBrowser() {
  const candidates = []
  if (process.env.APIXD_LOGIN_BROWSER) candidates.push(process.env.APIXD_LOGIN_BROWSER)
  const pf = process.env.ProgramFiles || 'C:/Program Files'
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)'
  const local = process.env.LOCALAPPDATA || ''
  candidates.push(
    path.join(pf86, 'Microsoft/Edge/Application/msedge.exe'),
    path.join(pf, 'Microsoft/Edge/Application/msedge.exe'),
    path.join(pf, 'Google/Chrome/Application/chrome.exe'),
    path.join(pf86, 'Google/Chrome/Application/chrome.exe'),
  )
  if (local) {
    candidates.push(
      path.join(local, 'Microsoft/Edge/Application/msedge.exe'),
      path.join(local, 'Google/Chrome/Application/chrome.exe'),
    )
  }
  for (const candidate of candidates) {
    try { if (candidate && fs.statSync(candidate).isFile()) return candidate } catch {}
  }
  return ''
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port
      srv.close(() => resolve(port))
    })
  })
}

function terminate(child) {
  if (!child || !child.pid) return
  try {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
  } catch {}
  try { child.kill() } catch {}
}

/** Browser-scoped Storage.getCookies over the DevTools WebSocket. */
async function readBrowserCookies(wsUrl, timeoutMs = 3500) {
  const Ctor = globalThis.WebSocket
  if (typeof Ctor !== 'function') throw new Error('this Node build has no global WebSocket')
  const socket = new Ctor(wsUrl)
  return await new Promise((resolve, reject) => {
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { socket.close() } catch {}
      fn(value)
    }
    const timer = setTimeout(() => finish(reject, new Error('CDP cookie timeout')), timeoutMs)
    socket.addEventListener('open', () => {
      try { socket.send(JSON.stringify({ id: 1, method: 'Storage.getCookies', params: {} })) } catch (err) { finish(reject, err) }
    })
    socket.addEventListener('error', () => finish(reject, new Error('CDP socket error')))
    socket.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return
      let message
      try { message = JSON.parse(event.data) } catch { return }
      if (message.id !== 1) return
      if (message.error) return finish(reject, new Error(String(message.error.message || 'CDP error')))
      finish(resolve, Array.isArray(message.result?.cookies) ? message.result.cookies : [])
    })
  })
}

function pickPortalCookies(cookies, now) {
  const pairs = new Map()
  for (const cookie of cookies) {
    if (!cookie || typeof cookie.name !== 'string' || typeof cookie.value !== 'string' || !cookie.value) continue
    const domain = String(cookie.domain || '').replace(/^\./, '').toLowerCase()
    if (domain !== 'apixd.top' && !domain.endsWith('.apixd.top')) continue
    const cookiePath = typeof cookie.path === 'string' && cookie.path ? cookie.path : '/'
    if (!LOGIN_URL_PATH.startsWith(cookiePath)) continue
    if (typeof cookie.expires === 'number' && cookie.expires > 0 && cookie.expires * 1000 <= now) continue
    if (!pairs.has(cookie.name)) pairs.set(cookie.name, cookie.value)
  }
  return Array.from(pairs, ([name, value]) => name + '=' + value).join('; ')
}

/**
 * Sign-in window backed by a dedicated, disposable Edge/Chrome profile with a
 * loopback-only DevTools port. The user's normal browser profile is never used.
 * Each account gets a fresh profile directory under the plugin data directory;
 * the profile and its process are removed as soon as the login finishes/cancels.
 */
export function createBrowserLoginProvider({ dataDir, browserPath } = {}) {
  const executable = browserPath || findBrowser()
  if (!executable) {
    return { available: false, reason: '未找到 Microsoft Edge 或 Google Chrome，无法打开独立登录窗口；仍可使用手动 Cookie 方式。' }
  }
  const root = path.join(dataDir || '.', 'login-browser')
  const tempRoot = path.join(root, '_tmp')

  return {
    available: true,
    browserPath: executable,
    async open({ url }) {
      fs.mkdirSync(root, { recursive: true })
      fs.mkdirSync(tempRoot, { recursive: true })
      const id = crypto.randomUUID()
      const profile = path.join(root, id)
      fs.mkdirSync(profile, { recursive: true })
      const port = await freePort()
      const args = [
        `--remote-debugging-port=${port}`,
        '--remote-debugging-address=127.0.0.1',
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-mode',
        '--disable-component-update',
        '--disable-sync',
        '--no-service-autorun',
        '--disable-features=Translate,msEdgeFirstRunExperience,msEdgeSidebarV2,msEdgeCopilot',
        '--window-size=580,840',
        '--app=' + url,
      ]
      let child
      try {
        child = spawn(executable, args, {
          stdio: 'ignore',
          detached: false,
          windowsHide: false,
          env: { ...process.env, TEMP: tempRoot, TMP: tempRoot, TMPDIR: tempRoot },
        })
      } catch (err) {
        fs.rmSync(profile, { recursive: true, force: true })
        throw err
      }
      let closed = false
      let exited = false
      let wsUrl = ''
      const wsDeadline = Date.now() + 20000
      child.once('exit', () => { exited = true })
      child.once('error', () => { exited = true })

      async function ensureWs() {
        if (wsUrl) return wsUrl
        if (exited || Date.now() > wsDeadline) return ''
        try {
          const res = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1500) })
          if (res.ok) {
            const body = await res.json()
            if (typeof body.webSocketDebuggerUrl === 'string') wsUrl = body.webSocketDebuggerUrl
          }
        } catch {}
        return wsUrl
      }

      function cleanup() {
        const remove = () => { try { fs.rmSync(profile, { recursive: true, force: true }) } catch {} }
        for (const delay of [150, 800, 2500]) {
          const t = setTimeout(remove, delay)
          if (typeof t.unref === 'function') t.unref()
        }
      }

      return {
        async getCookies() {
          if (closed || exited) return ''
          const ws = await ensureWs()
          if (!ws) return ''
          try {
            const cookies = await readBrowserCookies(ws)
            return pickPortalCookies(cookies, Date.now())
          } catch {
            return ''
          }
        },
        isClosed() { return closed || exited },
        close() {
          if (closed) return
          closed = true
          terminate(child)
          cleanup()
        },
      }
    },
  }
}
