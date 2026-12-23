# dsh-apixd-checkin v2.1.0 · apixd 每日签到与 API 密钥生成（DSH 原生多账号插件）

在 **DSH Desktop 内部**运行的 apixd.top 每日自动签到插件。安装后在左侧导航出现 **「apixd 签到」**，有独立的签到面板，不依赖浏览器扩展，也不需要保持 apixd 网页打开。

## 核心功能

- **插件内直接登录**：点击「登录并添加账号」，在 DSH 内弹出 apixd 官方登录窗口；用户自己完成登录（含验证码/2FA），无需手动复制 Cookie。
- **自动识别账号**：登录后插件自动读取该窗口的会话，用官方 Portal API 验证，并读取个人资料识别邮箱/用户名/昵称；识别成功后自动保存账号、关闭登录窗口并刷新账号列表。
- **多账号管理**：每个账号独立保存 Cookie、API 密钥、自动签到开关、签到时间、连签/奖励快照、重试状态和运行日志；可点击账号卡切换、移除，多个账号到点各自自动签到。与 XD Pool 的多账号池思路一致，但每个账号只做每日福利签到。
- **每日自动签到**：默认每天北京时间 **00:05** 自动执行；每 20 秒检查一次，每个账号每个自然日只提交一次。
- **错过补签**：到了签到时间但 DSH 没有运行，当天稍后打开 DSH 会自动补签。
- **手动签到 / 刷新状态**：对当前选中的账号随时操作，已签到会识别并跳过。
- **奖励与连签记录**：显示当前账号今日状态、连续签到天数、今日到账积分、下次预计积分及最近 40 条运行记录（可一键清空）。
- **失效检测与退避**：Cookie 过期会暂停该账号自动尝试并提示重新登录；网络超时、限流按退避策略重试，每天最多自动尝试 5 次。
- **API 设置**：可修改 Portal API 基础地址，并在插件内直接设置、验证、清除**模型 API 密钥**。
- **直接生成 apixd API 密钥**：使用当前已登录账号调用 apixd 官方令牌接口，在插件内填写名称、选择分组后一键创建真实 API 密钥；创建成功立即显示完整密钥，可一键复制用于外部程序，并可在密钥列表中再次显示/复制、刷新或删除。生成后自动保存到当前账号的「模型 API 密钥」用于 `/v1/models` 验证。
- **地址面板**：官网、签到页、状态接口、签到接口、模型 API 接入地址、接入文档均可一键复制。

## 地址速查

| 用途 | 地址 |
| --- | --- |
| 网站源地址 / 站点主页 | `https://apixd.top` |
| 每日福利（签到）页面 | `https://apixd.top/rewards` |
| 官方登录页 | `https://apixd.top/sign-in?next=%2Frewards` |
| Portal API 基础地址（可在插件中修改） | `https://apixd.top/portal-api/` |
| 查询签到状态 `GET` | `https://apixd.top/portal-api/rewards` |
| 提交每日签到 `POST` | `https://apixd.top/portal-api/rewards/checkin` |
| 模型 API 接入地址（OpenAI 兼容 `/v1`） | `https://api.apixd.top/v1` |
| 模型密钥校验 `GET` | `https://api.apixd.top/v1/models` |
| apixd 接入文档 | `https://apixd.top/docs` |

## 登录与多账号

1. 打开 DSH 左侧 **「apixd 签到」**。
2. 点击右上角 **「＋ 登录并添加账号」**，插件会启动一个独立的 Edge/Chrome 登录窗口并直接打开 apixd 官方登录页。
3. 在窗口中正常登录你的 apixd 账号（每个登录窗口使用全新的临时浏览器会话，不与上一个账号混用 Cookie）。
4. 登录成功后，插件自动调用 `GET /portal-api/rewards` 验证会话，再读取 `GET /portal-api/profile`（失败时回退 `bootstrap?auth=1`）识别账号。
5. 账号会自动出现在「账号管理」卡片中并被选中，登录窗口自动关闭。
6. 再次点击「登录并添加账号」并登录另一个 apixd 账号，即可添加第二个、第三个……每个账号独立签到。
7. 登录到已存在的同一账号时，插件会更新该账号的 Cookie，不会重复添加。

安全设计：

- 登录窗口由 DSH Host 插件启动本机已安装的 Microsoft Edge 或 Google Chrome（`--app` 模式），与用户日常浏览器实例和用户资料完全隔离；不向页面注入脚本、不读取或自动填写密码输入。
- 每个登录窗口使用插件数据目录下全新的一次性浏览器资料目录（`login-browser/<uuid>`）和随机、仅监听 `127.0.0.1` 的 DevTools 端口；窗口关闭或取消后结束该浏览器进程树并删除一次性资料目录，不写入用户日常浏览器的持久 Cookie。
- 插件只通过本机回环 DevTools 读取该一次性窗口内属于 `apixd.top` 的 Cookie，并只有 Portal API 验证成功的会话才会被保存到本机账号文件。
- 插件不会自动填写账号密码、不会绕过验证码或 2FA；登录动作由用户在官方页面完成。
- 登录窗口需要本机存在 Edge 或 Chrome；找不到浏览器时面板会给出提示，仍可使用「手动 Cookie」备用方式。可用环境变量 `APIXD_LOGIN_BROWSER` 指定浏览器可执行文件。

## 在插件内生成 apixd API 密钥

「API 密钥生成与管理」卡片：

- 必须先通过「登录并添加账号」登录至少一个 apixd 账号并选中它；未登录时生成按钮禁用并提示先登录。
- **密钥名称**：默认 `dsh-apixd-key`，可改成任意 1–60 字符名称。
- **绑定分组**：插件读取官方公开目录 `GET https://apixd.top/portal-api/catalog`，列出当前可用分组及模型数量，例如 `DeepSeek · 特惠`、`国模 · 低价全模型`、`国模 · 新人免费体验` 等。分组决定这把密钥能调用哪些模型以及计费池，请按用途选择。
- **生成 API 密钥**：Host 携带当前账号 Cookie 调用 `POST https://apixd.top/portal-api/keys`，请求体 `{ name, group_id, quota: 0, days: 0 }`（0 表示不额外限制额度/天数，由分组与账号自身权益决定）。成功响应中的 `issued` 是完整新密钥，只在这次操作中返回给面板并立即显示；插件同时把新密钥保存到当前账号的本机「模型 API 密钥」字段，随后可用 `/v1/models` 验证。
- **复制完整密钥**：创建成功面板顶部会显示完整密钥及「复制密钥」按钮。列表只显示 `•••••••• + suffix` 掩码；需要再次取用时点击「显示」或「复制完整密钥」，Host 会调用 `POST /keys/reveal` `{ id }` 取回完整密钥并显示/写入剪贴板。完整密钥只保存在当前页面组件内存和本机账号状态文件，不写日志、不进入 `state` 公共返回。
- **刷新列表**：调用 `GET /keys?page=1&size=100`，显示名称、启用状态、绑定分组、编号、掩码及有效天数/额度（若设置）。
- **删除**：确认后调用 `DELETE /keys` `{ id }`，删除后使用该密钥的程序会停止调用，不可恢复。
- 生成/删除动作只修改 apixd 账号下的 API 密钥；不会修改你的签到计划、Cookie 或 DSH 的模型供应商配置。模型 API 的 Base URL 仍是 `https://api.apixd.top/v1`。

> 真实创建需要有效的 apixd 登录会话，并受账号权限、分组可用性和站点密钥数量上限约束；若站点拒绝，面板会显示服务端返回的错误。本机没有可用登录凭据，因此自动化测试用模拟 Portal 验证了请求路径、载荷、返回处理与脱敏；真实接口路径与字段来自 apixd 官方前端代码核对。

## API 设置与模型 API 密钥

「API 设置与地址」卡片中：

- **Portal API 基础地址**：默认 `https://apixd.top/portal-api/`，必须 `https://`（本机调试允许 `http://localhost` / `http://127.0.0.1`）。修改后会清空当前账号旧 Cookie，避免凭据发往新地址。
- **模型 API 密钥（可选）**：可以粘贴已有 apixd 模型 API 密钥（可带 `Bearer ` 前缀），也可以使用上方生成的新密钥（自动写入）。密钥仅保存在本机、按当前账号隔离；输入框清空保存不会覆盖，需更换时重新粘贴，或点「清除密钥」。页面状态和日志只返回 `apiKeyConfigured` 与更新时间，**不会回显完整密钥**。
- **保存并验证密钥**：点击后先保存未保存的设置，再由 Host 携带 `Authorization: Bearer <key>` 请求 `https://api.apixd.top/v1/models`，返回验证通过/可用模型数量或无效原因。验证在 DSH 本机 Host 发起，不经过浏览器跨域。
- **用途说明**：每日签到使用 apixd 网页登录 Cookie，不使用模型 API 密钥。生成的 API 密钥可以复制到任何外部 OpenAI 兼容客户端，Base URL 填 `https://api.apixd.top/v1`、API Key 填生成或复制的密钥。插件本身只用该密钥请求 `/v1/models` 做验证，不会用它调用模型或产生费用。密钥在状态文件中与本机 Cookie 一样以本机用户权限保存，请注意本机账号安全。

## 数据目录

默认 `D:\DSH\home\apixd-checkin\`（可用 `DSH_HOME` 或 bundle 配置 `dataDir` 改变）：

```text
apixd-checkin/
  accounts.json                 多账号索引、默认设置、当前选中账号
  accounts/<账号ID>/state.json  该账号的 Cookie、已保存的模型 API 密钥、计划、快照、重试、日志
  state.json                    v1 单账号旧数据；若存在且有 Cookie 会自动迁移成第一个账号
```

- `accounts.json` 与各 `state.json` 权限尽量设为仅当前用户可读写。
- 移除账号会删除对应 `accounts/<id>/` 下的 Cookie、API 密钥、签到记录与日志。
- 旧版单账号数据会自动迁移；新版本不再使用根目录 `state.json` 保存账号。

## 安装

打包产物可直接在 DSH **插件 → 添加插件 → 安装第三方插件** 粘贴本地绝对路径，或用命令行：

```powershell
dsh plugin add "D:\DSH\outputs\apixd-daily-checkin\dsh-apixd-checkin-2.1.0.tgz"
```

本机当前已用 `link:D:/DSH/outputs/apixd-daily-checkin` 安装到 desktop profile 并启用。更新源码后如面板仍是旧版本，完全退出并重新打开 DSH。

## 打包与测试

```powershell
cd D:\DSH\outputs\apixd-daily-checkin
pnpm pack
node --test test/core.test.mjs
```

27 项自动化测试覆盖 Cookie/API 地址/API 密钥校验、北京时间跨日、单账号签到与去重、错过补签、失效暂停、网络退避、限流、POST 超时对账、API 密钥保存/验证/清除、网页登录自动识别、多账号独立会话、重复账号更新、账号切换/移除、登录取消/关闭、无可用浏览器时的手动回退，以及 API 分组目录读取、密钥创建载荷、`issued` 完整密钥返回、生成密钥本地保存与验证、列表脱敏、按需 reveal、删除和过期登录错误。另已在本机 DSH 实测：点击登录会打开 Edge 到 `https://apixd.top/sign-in?next=%2Frewards`，取消后浏览器进程与一次性资料目录均被清理；API 密钥验证实际请求 `/v1/models` 并对无效测试密钥返回 HTTP 401。

## 已知限制

- 自动登录窗口依赖本机安装的 Edge/Chrome（当前实现针对 Windows 路径，也支持用 `APIXD_LOGIN_BROWSER` 指定）；没有可用浏览器或纯远程 Web 场景仍可用手动 Cookie 作为备用。
- 自动签到依赖 DSH 正在运行。DSH 当天完全未启动时不会签到；当天稍后启动会补签，跨天后不会补签前一天。
- 仅执行每日签到，不自动抽奖、不自动修改账号其他设置。
- 插件生成的 API 密钥需要复制到外部程序使用；插件不会自动改写 DSH 的模型供应商配置，也不会把该密钥用于签到。
- API 密钥的生成、显示完整值和删除都依赖当前账号有效的 apixd 登录会话；Cookie 失效后需重新登录再管理。
