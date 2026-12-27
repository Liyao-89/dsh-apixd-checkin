import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

/**
 * Native Windows folder / save-file pickers for the CK export dialog.
 * DSH Desktop does not expose Electron to plugins, so the Host asks Windows
 * PowerShell to show a standard WinForms dialog. No shell interpolation of
 * user text: every argument is embedded into an -EncodedCommand (UTF-16LE)
 * script with single quotes doubled, and stdout is forced to UTF-8 so Chinese
 * paths survive.
 */

function powershellPath() {
  const root = process.env.SystemRoot || process.env.windir || 'C:/Windows'
  return path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
}

function psLiteral(value) {
  return "'" + String(value ?? '').replace(/'/g, "''").replace(/[\r\n]+/g, ' ') + "'"
}

function encodeCommand(script) {
  return Buffer.from(script, 'utf16le').toString('base64')
}

function runDialog(script, timeoutMs) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(powershellPath(), ['-NoProfile', '-STA', '-EncodedCommand', encodeCommand(script)], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (err) {
      resolve({ ok: false, error: '无法启动系统选择窗口：' + (err?.message || String(err)) })
      return
    }
    let out = ''
    let errOut = ''
    let done = false
    const finish = (result) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(result)
    }
    const timer = setTimeout(() => {
      try { child.kill() } catch {}
      finish({ ok: false, error: '等待选择超时，已关闭系统选择窗口。可重新打开或直接在输入框里填写路径。' })
    }, timeoutMs)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { out += chunk })
    child.stderr.on('data', (chunk) => { errOut += chunk })
    child.on('error', (err) => finish({ ok: false, error: '系统选择窗口启动失败：' + (err?.message || String(err)) }))
    child.on('close', (code) => {
      const text = out.trim()
      if (text === '__CANCEL__') return finish({ ok: false, cancelled: true })
      if (code === 0 && text && text !== '__ERROR__') return finish({ ok: true, path: text })
      const detail = errOut.trim().split(/\r?\n/)[0] || ('退出码 ' + code)
      finish({ ok: false, error: '系统选择窗口未能返回路径：' + detail.slice(0, 200) })
    })
  })
}

export function createDialogProvider({ timeoutMs = 300000 } = {}) {
  const exe = powershellPath()
  let available = false
  try { available = fs.existsSync(exe) } catch {}
  if (!available) {
    return { available: false, reason: '当前系统没有可用的 Windows 文件选择窗口，可直接在「保存到」输入框里填写完整路径。' }
  }

  const preamble = [
    "$ErrorActionPreference = 'Stop'",
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type -AssemblyName System.Drawing',
    '$owner = New-Object System.Windows.Forms.Form',
    "$owner.Text = 'apixd 选择窗口'",
    '$owner.TopMost = $true',
    "$owner.StartPosition = 'CenterScreen'",
    '$owner.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None',
    '$owner.ShowInTaskbar = $false',
    '$owner.Opacity = 0',
    '$owner.Size = New-Object System.Drawing.Size(1, 1)',
    '$owner.Show()',
    '$owner.Activate()',
    'try {',
  ].join('\n')
  const epilogue = [
    '} catch {',
    '  try { $owner.Close() } catch {}',
    "  [Console]::Error.WriteLine($_.Exception.Message)",
    "  [Console]::Out.Write('__ERROR__')",
    '}',
  ].join('\n')

  return {
    available: true,
    /** Pick an existing folder to remember as the export directory. */
    async pickFolder({ title, initialDir } = {}) {
      const script = [
        preamble,
        '$d = New-Object System.Windows.Forms.FolderBrowserDialog',
        '$d.Description = ' + psLiteral(title || '选择文件夹'),
        '$d.ShowNewFolderButton = $true',
        initialDir ? '$d.SelectedPath = ' + psLiteral(initialDir) : '',
        '$r = $d.ShowDialog($owner)',
        '$owner.Close()',
        'if ($r -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) } else { [Console]::Out.Write("__CANCEL__") }',
        epilogue,
      ].filter(Boolean).join('\n')
      return runDialog(script, timeoutMs)
    },
    /** Standard "Save As" dialog: choose folder, file name and extension at once. */
    async pickSaveFile({ title, initialDir, fileName, format } = {}) {
      const script = [
        preamble,
        '$d = New-Object System.Windows.Forms.SaveFileDialog',
        '$d.Title = ' + psLiteral(title || '选择保存位置'),
        "$d.Filter = 'Cookie 文本 (*.txt)|*.txt|JSON 文件 (*.json)|*.json|所有文件 (*.*)|*.*'",
        '$d.FilterIndex = ' + (String(format).toLowerCase() === 'json' ? '2' : '1'),
        '$d.AddExtension = $true',
        '$d.OverwritePrompt = $true',
        '$d.RestoreDirectory = $true',
        fileName ? '$d.FileName = ' + psLiteral(fileName) : '',
        initialDir ? '$d.InitialDirectory = ' + psLiteral(initialDir) : '',
        '$r = $d.ShowDialog($owner)',
        '$owner.Close()',
        'if ($r -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.FileName) } else { [Console]::Out.Write("__CANCEL__") }',
        epilogue,
      ].filter(Boolean).join('\n')
      return runDialog(script, timeoutMs)
    },
    /** Open Explorer with the exported file selected, or a folder when given a directory. */
    reveal(filePath) {
      try {
        const explorer = path.join(process.env.SystemRoot || process.env.windir || 'C:/Windows', 'explorer.exe')
        let isDir = false
        try { isDir = fs.statSync(filePath).isDirectory() } catch {}
        const args = isDir ? [filePath] : ['/select,', filePath]
        const child = spawn(explorer, args, { stdio: 'ignore', detached: true, windowsHide: false })
        child.on('error', () => {})
        child.unref()
        return { ok: true }
      } catch (err) {
        return { ok: false, error: '无法打开文件所在位置：' + (err?.message || String(err)) }
      }
    },
    /** Multi-select "Open" dialog used by the batch CK import. Returns absolute file paths. */
    async pickOpenFiles({ title, initialDir } = {}) {
      const script = [
        preamble,
        '$d = New-Object System.Windows.Forms.OpenFileDialog',
        '$d.Title = ' + psLiteral(title || '选择 CK 文件（可多选）'),
        "$d.Filter = 'Cookie 文件 (*.txt;*.json)|*.txt;*.json|所有文件 (*.*)|*.*'",
        '$d.Multiselect = $true',
        '$d.CheckFileExists = $true',
        '$d.RestoreDirectory = $true',
        initialDir ? '$d.InitialDirectory = ' + psLiteral(initialDir) : '',
        '$r = $d.ShowDialog($owner)',
        '$owner.Close()',
        'if ($r -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write(($d.FileNames -join [Environment]::NewLine)) } else { [Console]::Out.Write("__CANCEL__") }',
        epilogue,
      ].filter(Boolean).join('\n')
      const r = await runDialog(script, timeoutMs)
      if (!r.ok) return r
      return { ok: true, paths: r.path.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) }
    },
  }
}
