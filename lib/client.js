window.__ModuleLoader__.load({
  id: "dsh-apixd-checkin",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;

    const React = require("react");
    const { useState, useEffect, useRef, useCallback } = React;
    const h = React.createElement;
    const name = "apixd-checkin-client";
    const inject = ["slots"];
    const API = "/apixd-checkin/api";

    const CSS = `
.axc-root{
  --bg:#f2f6fc; --text:#14213b; --muted:#61708b; --card:#ffffff; --line:#dce5f2;
  --shadow:rgba(30,58,118,.08); --accent:#2d5be3; --accent-soft:#eaf0ff; --accent-line:#c9d9ff;
  --primary:#2d5be3; --primary2:#4b86ff; --input:#fbfcff;
  --ok:#087f5b; --ok-bg:#e8f8f2; --ok-line:#b5e8d6;
  --danger:#c53b32; --danger-bg:#fff1ef; --danger-line:#ffd0ca;
  --warn:#a86200; --warn-bg:#fff7e8; --warn-line:#ffe1a8;
  box-sizing:border-box; width:100%; min-height:100%; overflow:auto; color-scheme:light;
  color:var(--text); background:radial-gradient(1100px 420px at 8% -10%,rgba(75,134,255,.13),transparent 62%),radial-gradient(900px 360px at 100% 0%,rgba(50,205,170,.08),transparent 60%),var(--bg);
  font-family:"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Public Sans Variable",system-ui,sans-serif;
  font-size:14px; line-height:1.55; -webkit-font-smoothing:antialiased;
}
.axc-root *{box-sizing:border-box}
.axc-wrap{max-width:980px;margin:0 auto;padding:28px clamp(18px,3.2vw,44px) 54px}
.axc-head{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:18px}
.axc-brand{display:flex;align-items:center;gap:14px;min-width:0}
.axc-logo{width:46px;height:46px;border-radius:14px;flex:none;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,#2d5be3,#5b8cff);box-shadow:0 8px 20px rgba(45,91,227,.28)}
.axc-title{margin:0;font-size:24px;line-height:1.25;font-weight:730;letter-spacing:-.3px;color:var(--text)}
.axc-sub{margin:3px 0 0;color:var(--muted);font-size:13px}
.axc-pills{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.axc-pill{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 13px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--muted);font-size:12.5px;font-weight:600;white-space:nowrap;box-shadow:0 4px 14px var(--shadow)}
.axc-pill i{width:6px;height:6px;border-radius:50%;background:var(--accent);display:block}
.axc-tabs{display:flex;gap:4px;padding:4px;border-radius:14px;background:var(--card);border:1px solid var(--line);box-shadow:0 6px 18px var(--shadow);margin-bottom:16px;width:fit-content;max-width:100%}
.axc-tab{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 20px;border:none;border-radius:11px;background:transparent;color:var(--muted);font:inherit;font-size:13.5px;font-weight:650;cursor:pointer;white-space:nowrap;transition:background .15s,color .15s,box-shadow .15s}
.axc-tab:hover{color:var(--text)}
.axc-tab.active{background:linear-gradient(135deg,var(--primary),var(--primary2));color:#fff;box-shadow:0 6px 16px rgba(45,91,227,.25)}
.axc-tab:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.axc-tab-count{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-size:11px;font-weight:700}
.axc-tab.active .axc-tab-count{background:rgba(255,255,255,.24);color:#fff}
.axc-card{padding:22px 24px;border-radius:18px;background:var(--card);border:1px solid var(--line);box-shadow:0 8px 26px var(--shadow);margin-bottom:14px}
.axc-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:5px}
.axc-card-title{margin:0;font-size:16px;font-weight:700;color:var(--text);letter-spacing:-.05px}
.axc-card-hint{font-size:12px;color:var(--muted)}
.axc-row{display:flex;align-items:center;justify-content:space-between;gap:22px;padding:15px 0;border-top:1px solid var(--line)}
.axc-card-head + .axc-row{border-top:0}
.axc-row.stack{display:block}
.axc-label{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px;font-weight:650;color:var(--text)}
.axc-help{margin-top:4px;font-size:12.5px;color:var(--muted);line-height:1.65}
.axc-chip{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:999px;font-size:11px;font-weight:650;background:var(--ok-bg);color:var(--ok);border:1px solid var(--ok-line);white-space:nowrap}
.axc-chip.off{background:var(--warn-bg);color:var(--warn);border-color:var(--warn-line)}
.axc-chip.bad{background:var(--danger-bg);color:var(--danger);border-color:var(--danger-line)}
.axc-switch{flex:none;width:46px;height:26px;padding:3px;border:none;border-radius:999px;background:#cbd5e5;display:flex;align-items:center;cursor:pointer;transition:background .18s ease;outline:none}
.axc-switch span{display:block;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(15,35,70,.24);transition:transform .18s ease}
.axc-switch.on{background:var(--accent)}
.axc-switch.on span{transform:translateX(20px)}
.axc-switch:disabled{opacity:.55;cursor:default}
.axc-switch:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.axc-input{width:100%;height:42px;border:1px solid var(--line);background:var(--input);color:var(--text);border-radius:11px;padding:0 13px;font:inherit;font-size:14px;outline:none;transition:border-color .15s,box-shadow .15s}
.axc-input::placeholder{color:#9aa8bd}
.axc-input:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.axc-cookie-box{display:flex;align-items:center;gap:8px;margin-top:10px}
.axc-cookie-box .axc-input{flex:1;min-width:0}
.axc-eye{height:42px;padding:0 13px;flex:none;border-radius:11px;border:1px solid var(--line);background:var(--card);color:var(--muted);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap}
.axc-eye:hover{color:var(--accent);border-color:var(--accent-line)}
.axc-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 18px;border-radius:11px;border:1px solid var(--line);background:var(--card);color:var(--text);font:inherit;font-size:13.5px;font-weight:650;white-space:nowrap;cursor:pointer;transition:transform .12s ease,box-shadow .12s ease,border-color .12s ease,opacity .12s ease}
.axc-btn:hover:not(:disabled){border-color:var(--accent-line);color:var(--accent);transform:translateY(-1px)}
.axc-btn:active:not(:disabled){transform:translateY(0) scale(.985)}
.axc-btn.primary{border-color:transparent;color:#fff;background:linear-gradient(135deg,var(--primary),var(--primary2));box-shadow:0 7px 18px rgba(45,91,227,.25)}
.axc-btn.primary:hover:not(:disabled){color:#fff;border-color:transparent;box-shadow:0 9px 22px rgba(45,91,227,.32)}
.axc-btn:disabled{opacity:.5;cursor:default}
.axc-btn.push{margin-left:auto}
.axc-btn.small{height:34px;padding:0 13px;font-size:12.5px;border-radius:9px}
.axc-btn.danger{color:var(--danger);border-color:var(--danger-line)}
.axc-btn.danger:hover:not(:disabled){color:var(--danger);border-color:var(--danger);background:var(--danger-bg)}
.axc-linkbtn{padding:0;border:none;background:none;color:var(--danger);font:inherit;font-size:12.5px;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.axc-linkbtn:disabled{opacity:.5;cursor:default}
.axc-spin{display:inline-block;width:14px;height:14px;border:2px solid rgba(255,255,255,.38);border-top-color:#fff;border-radius:50%;animation:axc-rot .8s linear infinite}
@keyframes axc-rot{to{transform:rotate(360deg)}}
.axc-notice{display:flex;align-items:flex-start;gap:8px;margin-top:13px;padding:11px 14px;border-radius:12px;border:1px solid var(--ok-line);background:var(--ok-bg);color:var(--ok);font-size:13px;line-height:1.65;overflow-wrap:anywhere}
.axc-notice.bad{border-color:var(--danger-line);background:var(--danger-bg);color:var(--danger)}
.axc-notice b{font-weight:700;flex:none}
.axc-errorbar{margin-bottom:14px;padding:11px 14px;border-radius:12px;border:1px solid var(--danger-line);background:var(--danger-bg);color:var(--danger);font-size:13px;overflow-wrap:anywhere}
.axc-logs{padding-bottom:12px}
.axc-log-list{list-style:none;margin:9px 0 0;padding:0}
.axc-log{display:grid;grid-template-columns:108px 8px minmax(0,1fr);gap:10px;align-items:start;padding:9px 0;border-top:1px dashed var(--line);font-size:13px}
.axc-log:first-child{border-top:0}
.axc-log-time{color:var(--muted);font-size:12px;line-height:1.7;white-space:nowrap;font-variant-numeric:tabular-nums}
.axc-log-dot{width:7px;height:7px;margin-top:6px;border-radius:50%;background:#8798b3}
.axc-log.success .axc-log-dot{background:#13a57a}
.axc-log.error .axc-log-dot{background:#dd544a}
.axc-log.info .axc-log-dot{background:var(--accent)}
.axc-log-text{color:var(--text);overflow-wrap:anywhere;line-height:1.65}
.axc-empty{margin-top:9px;padding:19px 0 8px;border-top:1px dashed var(--line);text-align:center;color:var(--muted);font-size:13px}
.axc-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:80px 20px;color:var(--muted);font-size:13.5px;text-align:center}
.axc-loading .axc-spin{border-color:var(--accent-line);border-top-color:var(--accent);width:22px;height:22px}
.axc-loading-err{color:var(--danger);max-width:520px;overflow-wrap:anywhere}
.axc-api-grid{display:flex;flex-direction:column;margin-top:10px;border-top:1px solid var(--line)}
.axc-api-row{display:flex;align-items:center;gap:12px;padding:11px 0;border-bottom:1px dashed var(--line)}
.axc-api-row:last-child{border-bottom:0;padding-bottom:0}
.axc-api-info{flex:1;min-width:0}
.axc-api-name{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:3px;font-size:12px;font-weight:600;color:var(--muted)}
.axc-method{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:5px;font:700 10px/1 Consolas,"Cascadia Mono",monospace;letter-spacing:.03em;background:var(--accent-soft);color:var(--accent);border:1px solid var(--accent-line)}
.axc-method.get{background:var(--ok-bg);color:var(--ok);border-color:var(--ok-line)}
.axc-method.post{background:var(--warn-bg);color:var(--warn);border-color:var(--warn-line)}
.axc-api-url{font:12.5px/1.7 Consolas,"Cascadia Mono","Microsoft YaHei UI",monospace;color:var(--text);overflow-wrap:anywhere;word-break:break-all;user-select:all}
.axc-api-url a{color:var(--accent);text-decoration:none}
.axc-api-url a:hover{text-decoration:underline}
.axc-copy{flex:none;height:30px;padding:0 11px;border-radius:8px;border:1px solid var(--line);background:var(--input);color:var(--muted);font:inherit;font-size:12px;font-weight:600;white-space:nowrap;cursor:pointer;transition:border-color .12s,color .12s,background .12s}
.axc-copy:hover{border-color:var(--accent-line);color:var(--accent)}
.axc-copy.copied{color:var(--ok);border-color:var(--ok-line);background:var(--ok-bg)}
.axc-copy:disabled{opacity:.5;cursor:default}
.axc-accounts-card{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:22px;align-items:center;padding:22px 24px 22px 26px;border-radius:18px;background:var(--card);border:1px solid var(--line);box-shadow:0 10px 28px var(--shadow);margin-bottom:14px;position:relative;overflow:hidden}
.axc-accounts-card::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--accent)}
.axc-acct-head{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.axc-acct-title{margin:0;font-size:22px;line-height:1.3;font-weight:730;letter-spacing:-.2px;color:var(--text)}
.axc-acct-desc{margin:7px 0 0;font-size:13px;color:var(--muted);line-height:1.7;max-width:520px}
.axc-acct-btns{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-top:15px}
.axc-total{display:flex;align-items:center;gap:18px;padding:14px 18px;border-radius:16px;border:1px solid var(--line);background:var(--input);min-width:318px}
.axc-ring{width:124px;height:124px;border-radius:50%;flex:none;display:grid;place-items:center;position:relative}
.axc-ring-inner{width:100px;height:100px;border-radius:50%;background:var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;box-shadow:0 2px 8px var(--shadow)}
.axc-ring-label{font-size:11px;color:var(--muted);font-weight:600;line-height:1.3}
.axc-ring-value{font-size:21px;font-weight:760;letter-spacing:-.6px;color:var(--text);line-height:1.25;font-variant-numeric:tabular-nums}
.axc-ring-unit{font-size:11px;color:var(--muted);line-height:1.3}
.axc-total-info{display:flex;flex-direction:column;gap:8px;min-width:0}
.axc-total-head{font-size:12px;font-weight:700;color:var(--accent);letter-spacing:.02em;display:flex;align-items:center;gap:6px;white-space:nowrap}
.axc-total-line{display:flex;align-items:center;justify-content:space-between;gap:18px;font-size:12.5px;color:var(--muted);white-space:nowrap}
.axc-total-line b{color:var(--text);font-weight:700;font-variant-numeric:tabular-nums}
.axc-account-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:14px}
.axc-account{display:flex;align-items:center;gap:11px;min-width:0;padding:11px 12px;border-radius:13px;border:1px solid var(--line);background:var(--input);color:var(--text);text-align:left;cursor:pointer;font:inherit;transition:border-color .14s,box-shadow .14s,transform .12s,background .14s}
.axc-account:hover{border-color:var(--accent-line);transform:translateY(-1px)}
.axc-account.active{border-color:var(--accent);background:var(--accent-soft);box-shadow:0 0 0 1px var(--accent) inset}
.axc-account:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.axc-account.busy{cursor:default;opacity:.7}
.axc-avatar{width:36px;height:36px;border-radius:11px;flex:none;display:grid;place-items:center;font-size:14px;font-weight:750;color:var(--accent);background:var(--accent-soft);border:1px solid var(--accent-line)}
.axc-account.active .axc-avatar{background:var(--accent);color:#fff;border-color:transparent}
.axc-account-main{flex:1;min-width:0}
.axc-account-name{display:block;font-size:13.5px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.axc-account-sub{display:block;font-size:11.5px;color:var(--muted);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.axc-account-side{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:5px}
.axc-account-points{font-size:15px;font-weight:760;color:var(--accent);font-variant-numeric:tabular-nums;white-space:nowrap;line-height:1.25}
.axc-account-points small{font-size:10.5px;font-weight:600;color:var(--muted);margin-left:3px}
.axc-account-state{flex:none;font-size:11px;font-weight:650;padding:2px 7px;border-radius:999px;background:var(--accent-soft);color:var(--accent);white-space:nowrap;border:1px solid var(--accent-line)}
.axc-account-state.done{background:var(--ok-bg);color:var(--ok);border-color:var(--ok-line)}
.axc-account-state.error{background:var(--danger-bg);color:var(--danger);border-color:var(--danger-line)}
.axc-account-state.busy{background:var(--warn-bg);color:var(--warn);border-color:var(--warn-line)}
.axc-account.needs-relogin{border-color:var(--danger-line);background:linear-gradient(0deg,var(--danger-bg),var(--danger-bg)),var(--input)}
.axc-account.needs-relogin.active{border-color:var(--danger);box-shadow:0 0 0 1px var(--danger) inset}
.axc-account.needs-relogin .axc-account-points{color:var(--danger)}
.axc-relogin{display:inline-flex;align-items:center;justify-content:center;height:28px;padding:0 12px;border-radius:999px;border:1px solid transparent;background:linear-gradient(135deg,var(--primary),var(--primary2));color:#fff;font:inherit;font-size:12px;font-weight:700;white-space:nowrap;cursor:pointer;box-shadow:0 4px 10px rgba(45,91,227,.22);transition:transform .12s,box-shadow .12s,opacity .12s}
.axc-relogin:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 6px 14px rgba(45,91,227,.3)}
.axc-relogin:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.axc-relogin:disabled{opacity:.55;cursor:default;box-shadow:none}
.axc-relogin.waiting{background:var(--accent-soft);color:var(--accent);border-color:var(--accent-line);box-shadow:none}
.axc-loginbox{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:13px;padding:11px 13px;border-radius:12px;border:1px solid var(--accent-line);background:var(--accent-soft);color:var(--accent);font-size:12.5px;line-height:1.7}
.axc-loginbox.error{border-color:var(--danger-line);background:var(--danger-bg);color:var(--danger)}
.axc-loginbox-main{flex:1;min-width:180px}
.axc-loginbox .axc-spin{border-color:var(--accent-line);border-top-color:var(--accent);flex:none}
.axc-empty-accounts{display:flex;align-items:flex-start;gap:13px;margin-top:14px;padding:14px;border-radius:13px;border:1px dashed var(--accent-line);background:var(--input)}
.axc-empty-accounts-icon{width:42px;height:42px;border-radius:13px;background:var(--accent-soft);color:var(--accent);display:grid;place-items:center;flex:none}
.axc-empty-accounts-title{font-size:13.5px;font-weight:650;margin:0 0 3px;color:var(--text)}
.axc-empty-accounts-desc{font-size:12.5px;color:var(--muted);margin:0;line-height:1.7}
.axc-selbar{padding:18px 24px;border-radius:18px;background:var(--card);border:1px solid var(--line);box-shadow:0 8px 26px var(--shadow);margin-bottom:14px}
.axc-sel-top{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.axc-sel-name{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14.5px;font-weight:700;color:var(--text)}
.axc-sel-hint{margin-top:4px;font-size:12px;color:var(--muted);line-height:1.6}
.axc-auto{display:flex;align-items:center;gap:9px;flex:none;font-size:12.5px;font-weight:600;color:var(--muted);white-space:nowrap}
.axc-sel-actions{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-top:15px;padding-top:14px;border-top:1px solid var(--line)}
.axc-key-note{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px;font-size:12px;color:var(--muted)}
.axc-key-note i{display:block;width:6px;height:6px;border-radius:50%;background:var(--muted)}
.axc-key-note i.ok{background:#16a57c}
.axc-key-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px}
.axc-km-top{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap}
.axc-km-sub{margin:5px 0 0;font-size:12.5px;color:var(--muted);line-height:1.7;max-width:670px}
.axc-km-create{display:grid;grid-template-columns:minmax(150px,.9fr) minmax(230px,1.3fr) auto;gap:10px;align-items:end;margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}
.axc-field{display:flex;flex-direction:column;gap:6px;min-width:0}
.axc-field>span{font-size:12px;font-weight:600;color:var(--muted)}
.axc-select{height:42px;width:100%;border:1px solid var(--line);background:var(--input);color:var(--text);border-radius:11px;padding:0 11px;font:inherit;font-size:13px;outline:none;min-width:0}
.axc-select:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.axc-issued{margin-top:13px;padding:14px 15px;border-radius:13px;border:1px solid var(--ok-line);background:var(--ok-bg);color:var(--ok);font-size:12.5px;line-height:1.7}
.axc-issued-title{font-weight:700;display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.axc-issued-note{color:var(--muted);margin-top:2px}
.axc-secret{display:flex;align-items:center;gap:8px;margin-top:8px;padding:9px 11px;border-radius:10px;border:1px solid var(--line);background:var(--card)}
.axc-secret code{flex:1;min-width:0;font:12.5px/1.7 Consolas,"Cascadia Mono",monospace;color:var(--text);word-break:break-all;user-select:all}
.axc-key-list{display:flex;flex-direction:column;margin-top:14px;border-top:1px solid var(--line)}
.axc-key-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:13px 0;border-bottom:1px dashed var(--line)}
.axc-key-row:last-child{border-bottom:0;padding-bottom:1px}
.axc-key-info{flex:1;min-width:0}
.axc-key-name{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13.5px;font-weight:650;color:var(--text)}
.axc-key-meta{display:flex;gap:3px 12px;flex-wrap:wrap;margin-top:4px;font-size:12px;color:var(--muted);line-height:1.65}
.axc-key-mask{margin-top:6px;font:12.5px/1.7 Consolas,"Cascadia Mono",monospace;color:var(--muted);word-break:break-all;user-select:all}
.axc-key-btnrow{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.axc-empty-keys{margin-top:12px;padding:18px 0 4px;border-top:1px dashed var(--line);text-align:center;color:var(--muted);font-size:12.5px;line-height:1.75}
.axc-ctx{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;font-size:12.5px;color:var(--muted)}
.axc-ctx b{color:var(--text);font-weight:650}
.axc-ctx-btn{padding:0;border:none;background:none;color:var(--accent);font:inherit;font-size:12.5px;font-weight:650;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
@media (max-width:720px){
  .axc-accounts-card{grid-template-columns:1fr}
  .axc-total{min-width:0;width:100%}
}
@media (max-width:620px){
  .axc-wrap{padding:20px 14px 40px}
  .axc-title{font-size:21px}
  .axc-card{padding:18px 17px}
  .axc-accounts-card{padding:18px 17px}
  .axc-selbar{padding:17px 16px}
  .axc-account-grid{grid-template-columns:1fr}
  .axc-acct-btns>.axc-btn{flex:1}
  .axc-log{grid-template-columns:92px 7px minmax(0,1fr);gap:8px}
  .axc-api-row{align-items:flex-start;flex-wrap:wrap;gap:8px}
  .axc-copy{margin-left:0}
  .axc-km-create{grid-template-columns:1fr}
  .axc-km-create>.axc-btn{width:100%}
  .axc-secret{flex-wrap:wrap}
  .axc-btn.push{margin-left:0}
}
@media (prefers-color-scheme:dark){
  .axc-root{--bg:#0b1322;--text:#e9effb;--muted:#9dafc9;--card:#131e32;--line:#283854;--shadow:rgba(0,0,0,.22);--accent:#86a9ff;--accent-soft:#1a2b4d;--accent-line:#2c4778;--primary:#3f6ff0;--primary2:#4d8bff;--input:#0e182a;--ok:#65ddb7;--ok-bg:#102c2b;--ok-line:#20504b;--danger:#ff9b8f;--danger-bg:#331d24;--danger-line:#5b3038;--warn:#ffc766;--warn-bg:#302715;--warn-line:#57451e;color-scheme:dark}
  .axc-switch{background:#3b4b67}
  .axc-input::placeholder{color:#6f82a0}
}
html.dark .axc-root, body.dark .axc-root, .dark .axc-root, :root[data-theme="dark"] .axc-root{
  --bg:#0b1322;--text:#e9effb;--muted:#9dafc9;--card:#131e32;--line:#283854;--shadow:rgba(0,0,0,.22);--accent:#86a9ff;--accent-soft:#1a2b4d;--accent-line:#2c4778;--primary:#3f6ff0;--primary2:#4d8bff;--input:#0e182a;--ok:#65ddb7;--ok-bg:#102c2b;--ok-line:#20504b;--danger:#ff9b8f;--danger-bg:#331d24;--danger-line:#5b3038;--warn:#ffc766;--warn-bg:#302715;--warn-line:#57451e;color-scheme:dark
}
html.dark .axc-switch, body.dark .axc-switch, .dark .axc-switch, :root[data-theme="dark"] .axc-switch{background:#3b4b67}
html.dark .axc-input::placeholder, body.dark .axc-input::placeholder, .dark .axc-input::placeholder, :root[data-theme="dark"] .axc-input::placeholder{color:#6f82a0}
`;

    function icon(size, children, extra) {
      return h("svg", Object.assign({
        width: size, height: size, viewBox: "0 0 24 24", fill: "none",
        stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round",
        strokeLinejoin: "round", "aria-hidden": "true", focusable: "false",
      }, extra || {}), children);
    }

    function CalendarCheck({ size = 16 }) {
      return icon(size, [
        h("rect", { key: "r", x: 3, y: 5, width: 18, height: 16, rx: 4 }),
        h("path", { key: "a", d: "M8 3v4M16 3v4M3 10h18" }),
        h("path", { key: "b", d: "m8.4 15.1 2.4 2.4 4.8-5.1" }),
      ]);
    }

    function UsersIcon({ size = 16 }) {
      return icon(size, [
        h("circle", { key: "a", cx: 9, cy: 8, r: 3.2 }),
        h("path", { key: "b", d: "M2.5 20c0-3.2 2.9-5.4 6.5-5.4s6.5 2.2 6.5 5.4" }),
        h("path", { key: "c", d: "M16 5.2a3 3 0 0 1 0 5.6M17.6 14.9c2.3.6 3.9 2.3 3.9 5.1" }),
      ]);
    }

    function KeyIcon({ size = 16 }) {
      return icon(size, [
        h("circle", { key: "a", cx: 7.5, cy: 15.5, r: 4.2 }),
        h("path", { key: "b", d: "m10.6 12.4 8.2-8.2M15.5 7.5l3 3M18 5l2 2" }),
      ]);
    }

    function ExportIcon({ size = 16 }) {
      return icon(size, [
        h("path", { key: "a", d: "M12 3v11M8 10.2l4 4 4-4" }),
        h("path", { key: "b", d: "M4 16.5v2.2A1.8 1.8 0 0 0 5.8 20.5h12.4a1.8 1.8 0 0 0 1.8-1.8v-2.2" }),
      ]);
    }

    function RefreshIcon({ size = 16 }) {
      return icon(size, [
        h("path", { key: "a", d: "M20 12a8 8 0 1 1-2.4-5.7" }),
        h("path", { key: "b", d: "M20 4.2v4.4h-4.4" }),
      ]);
    }

    function pad2(n) { return String(n).padStart(2, "0"); }
    function beijing(ms) {
      const d = new Date(Number(ms) + 8 * 3600 * 1000);
      return {
        y: d.getUTCFullYear(), mo: pad2(d.getUTCMonth() + 1), d: pad2(d.getUTCDate()),
        h: pad2(d.getUTCHours()), mi: pad2(d.getUTCMinutes()), s: pad2(d.getUTCSeconds()),
        date: d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate()),
      };
    }
    function fmtLogTime(ms) { const b = beijing(ms); return b.mo + "-" + b.d + " " + b.h + ":" + b.mi + ":" + b.s; }
    function fmtNum(n) {
      const v = Number(n);
      if (!Number.isFinite(v)) return "—";
      return v.toLocaleString("zh-CN", { maximumFractionDigits: 1 });
    }
    function fmtMoney(n) {
      const v = Number(n);
      if (!Number.isFinite(v)) return "¥0.00";
      return "¥" + v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    async function callApi(payload, timeoutMs) {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs || 15000) : null;
      try {
        const res = await fetch(API, {
          method: "POST",
          headers: { "content-type": "application/json", "x-apixd-checkin": "1" },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify(payload),
          signal: controller ? controller.signal : undefined,
        });
        const text = await res.text();
        let json = null;
        try { json = JSON.parse(text); } catch (e) {}
        if (!res.ok || !json) throw new Error((json && json.error) || ("插件接口返回异常（HTTP " + res.status + "）"));
        return json;
      } catch (err) {
        if (err && err.name === "AbortError") throw new Error("操作超时，请稍后查看最新状态。");
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    function accountNeedsRelogin(a) { return !a.configured || !!(a.lastError && a.lastError.kind === "auth"); }
    function accountState(a, today) {
      if (a.busy) return { text: "处理中", cls: "busy" };
      if (!a.configured) return { text: "未登录", cls: "error" };
      if (a.lastError && a.lastError.kind === "auth") return { text: "登录失效", cls: "error" };
      if (a.lastDoneDate && a.lastDoneDate === today) return { text: "今日已签", cls: "done" };
      if (a.lastError) return { text: "待重试", cls: "busy" };
      return { text: "已登录", cls: "" };
    }
    function accountSecondary(a) {
      const id = a.identity || {};
      if (id.username && id.username !== a.label) return "@" + id.username;
      if (id.email && id.email !== a.label) return id.email;
      if (id.nickname && id.nickname !== a.label) return id.nickname;
      if (id.uid) return "UID " + id.uid;
      return a.enabled ? "自动签到已开启" : "自动签到已暂停";
    }
    function avatarLetter(label) {
      const s = String(label || "A").trim();
      return (s[0] || "A").toUpperCase();
    }

    function AddressRow({ label, badge, url, link, copiedKey, copyKey, onCopy, badgeClass }) {
      return h("div", { className: "axc-api-row" },
        h("div", { className: "axc-api-info" },
          h("div", { className: "axc-api-name" },
            badge ? h("span", { className: "axc-method " + (badgeClass || "") }, badge) : null,
            label
          ),
          h("div", { className: "axc-api-url" },
            link ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, url) : url
          )
        ),
        h("button", {
          type: "button", className: "axc-copy" + (copiedKey === copyKey ? " copied" : ""),
          onClick: () => onCopy(url, copyKey),
        }, copiedKey === copyKey ? "已复制" : "复制")
      );
    }

    function Page() {
      const [data, setData] = useState(null);
      const [tab, setTab] = useState("accounts");
      const [loadError, setLoadError] = useState("");
      const [pending, setPending] = useState("");
      const [notice, setNotice] = useState(null);
      const [apiBaseInput, setApiBaseInput] = useState("https://apixd.top/portal-api/");
      const [apiKeyInput, setApiKeyInput] = useState("");
      const [showApiKey, setShowApiKey] = useState(false);
      const [keyGroups, setKeyGroups] = useState([]);
      const [keyGroupId, setKeyGroupId] = useState("");
      const [keyName, setKeyName] = useState("dsh-apixd-key");
      const [apiKeys, setApiKeys] = useState([]);
      const [keysLoading, setKeysLoading] = useState(false);
      const [keysError, setKeysError] = useState("");
      const [revealedKeys, setRevealedKeys] = useState({});
      const [freshKey, setFreshKey] = useState(null);
      const [copiedKey, setCopiedKey] = useState("");
      const [dirty, setDirty] = useState(false);
      const alive = useRef(true);
      const pendingRef = useRef("");
      const copyTimer = useRef(null);
      const seenLoginAt = useRef(0);
      const prevActiveId = useRef(undefined);
      const pointsBusy = useRef(false);

      const loadState = useCallback(async () => {
        try {
          const r = await callApi({ op: "state" }, 12000);
          if (alive.current && r && r.state) {
            setData(r.state);
            setLoadError("");
          }
        } catch (err) {
          if (alive.current) setLoadError((err && err.message) || "读取插件状态失败。");
        }
      }, []);

      /** Pull the authoritative points balance for every account from apixd. */
      const syncAllPoints = useCallback(async () => {
        if (pointsBusy.current || !alive.current) return null;
        pointsBusy.current = true;
        try {
          const r = await callApi({ op: "refreshAll" }, 90000);
          if (alive.current && r && r.state) setData(r.state);
          return r;
        } catch (err) {
          return { ok: false, error: (err && err.message) || "刷新积分失败。" };
        } finally {
          pointsBusy.current = false;
        }
      }, []);

      const refreshApiKeys = useCallback(async (accountId, configured) => {
        if (!alive.current) return;
        setKeysLoading(true);
        setKeysError("");
        try {
          const groupsPromise = callApi({ op: "apiKeyGroups", id: accountId || "" }, 30000);
          const keysPromise = configured && accountId
            ? callApi({ op: "apiKeysList", id: accountId }, 30000)
            : Promise.resolve({ ok: true, keys: [] });
          const [g, k] = await Promise.all([groupsPromise, keysPromise]);
          if (!alive.current) return;
          if (g.state) setData(g.state);
          const groups = Array.isArray(g.groups) ? g.groups : [];
          setKeyGroups(groups);
          if (!g.ok) setKeysError(g.error || "读取 apixd 分组目录失败。");
          setKeyGroupId((prev) => {
            if (prev && groups.some((x) => String(x.id) === String(prev))) return prev;
            return groups[0] ? String(groups[0].id) : "";
          });
          if (k.state) setData(k.state);
          if (k.ok) {
            setApiKeys(Array.isArray(k.keys) ? k.keys : []);
          } else {
            setApiKeys([]);
            setKeysError(k.error || "读取 API 密钥列表失败。");
          }
        } catch (err) {
          if (alive.current) {
            setKeysError((err && err.message) || "读取 API 密钥信息失败。");
            setApiKeys([]);
          }
        } finally {
          if (alive.current) setKeysLoading(false);
        }
      }, []);

      useEffect(() => {
        alive.current = true;
        loadState();
        const id = setInterval(() => {
          if (!document.hidden && !pendingRef.current) loadState();
        }, 1500);
        const onVisible = () => { if (!document.hidden) loadState(); };
        document.addEventListener("visibilitychange", onVisible);
        return () => {
          alive.current = false;
          clearInterval(id);
          if (copyTimer.current) clearTimeout(copyTimer.current);
          document.removeEventListener("visibilitychange", onVisible);
        };
      }, [loadState]);

      useEffect(() => {
        if (data && !dirty) {
          setApiBaseInput(data.apiBase || "https://apixd.top/portal-api/");
        }
      }, [data, dirty]);

      useEffect(() => {
        if (!data) return;
        const id = data.activeAccountId || "";
        if (prevActiveId.current !== undefined && prevActiveId.current !== id) {
          setDirty(false);
          setApiKeyInput("");
          setShowApiKey(false);
          setRevealedKeys({});
          setFreshKey(null);
        }
        prevActiveId.current = id;
      }, [data && data.activeAccountId]);

      useEffect(() => {
        if (!data || tab !== "api") return;
        setRevealedKeys({});
        setFreshKey(null);
        refreshApiKeys(data.activeAccountId || "", !!data.configured);
      }, [tab, data && data.activeAccountId, data && data.configured]);

      // Refresh every account's points on first load, when the account list changes, and once a minute.
      useEffect(() => {
        if (!data || !data.accountCount) return;
        syncAllPoints();
        const id = setInterval(() => {
          if (!document.hidden && !pendingRef.current && !pointsBusy.current) syncAllPoints();
        }, 60000);
        return () => clearInterval(id);
      }, [data && data.accountCount, syncAllPoints]);

      useEffect(() => {
        const lr = data && data.login && data.login.lastResult;
        if (!lr || !lr.at || seenLoginAt.current === lr.at) return;
        seenLoginAt.current = lr.at;
        setNotice({ ok: !!lr.ok, text: lr.message || (lr.ok ? "账号已添加。" : "登录未完成。") });
      }, [data && data.login && data.login.lastResult && data.login.lastResult.at]);

      useEffect(() => {
        const err = data && data.login && data.login.error;
        if (err) setNotice({ ok: false, text: err });
      }, [data && data.login && data.login.error]);

      function begin(name) {
        pendingRef.current = name;
        setPending(name);
        setNotice(null);
      }
      function end() {
        pendingRef.current = "";
        if (alive.current) setPending("");
      }

      async function copyText(text, key) {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
          } else {
            const ta = document.createElement("textarea");
            ta.value = text;
            ta.setAttribute("readonly", "");
            ta.style.position = "fixed";
            ta.style.left = "-9999px";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand("copy");
            ta.remove();
            if (!ok) throw new Error("copy rejected");
          }
          setCopiedKey(key);
          if (copyTimer.current) clearTimeout(copyTimer.current);
          copyTimer.current = setTimeout(() => { if (alive.current) setCopiedKey(""); }, 1600);
          return true;
        } catch (err) {
          setNotice({ ok: false, text: "复制失败，请手动选中后复制。" });
          return false;
        }
      }

      async function handleSaveApi() {
        if (pendingRef.current || !data) return;
        begin("save");
        try {
          const r = await callApi({
            op: "save", enabled: typeof data.enabled === "boolean" ? data.enabled : true,
            scheduleTime: data.scheduleTime || "00:05", apiBase: apiBaseInput, apiKey: apiKeyInput,
          }, 15000);
          if (alive.current && r.state) setData(r.state);
          if (!r.ok) {
            setNotice({ ok: false, text: r.error || "保存失败。" });
          } else {
            const baseChanged = !!(data && r.state && r.state.apiBase !== data.apiBase);
            setDirty(false);
            setApiKeyInput("");
            setShowApiKey(false);
            if (baseChanged) {
              setNotice({ ok: true, text: r.state.configured ? "API 地址与密钥已保存。" : "API 地址已保存。旧 Cookie 已清空，请回到「账号管理」重新登录该账号。" });
            } else {
              setNotice({ ok: true, text: r.state.apiKeyConfigured ? "API 设置已保存，模型 API 密钥已保存在本机。" : "API 设置已保存。" });
            }
          }
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "保存失败。" });
        } finally { end(); }
      }

      async function handleCheckin() {
        if (pendingRef.current || !data) return;
        begin("checkin");
        try {
          if (!data.configured) throw new Error("请先点击「登录并添加账号」，再点击立即签到。");
          const r = await callApi({ op: "checkin" }, 65000);
          if (alive.current && r.state) setData(r.state);
          if (r.ok) {
            const text = r.already ? "今天已经签到过了，无需重复签到。" : (r.message || "签到成功。");
            setNotice({ ok: true, text });
            await syncAllPoints();
          } else {
            setNotice({ ok: false, text: r.error || r.message || "签到失败。" });
          }
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "签到失败。" });
        } finally { end(); }
      }

      async function handleRefresh() {
        if (pendingRef.current || !data) return;
        begin("refresh");
        try {
          const r = await callApi({ op: "refresh" }, 45000);
          if (alive.current && r.state) setData(r.state);
          if (r.ok) setNotice({ ok: true, text: r.message || "状态已刷新。" });
          else setNotice({ ok: false, text: r.error || r.message || "刷新失败。" });
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "刷新失败。" });
        } finally { end(); }
      }

      async function handleRefreshAll() {
        if (pendingRef.current || !data) return;
        begin("points");
        try {
          const r = await syncAllPoints();
          if (!r) return;
          if (r.ok) {
            setNotice({ ok: true, text: "已刷新全部 " + (r.refreshed || 0) + " 个账号的积分。" });
          } else if (r.error) {
            setNotice({ ok: false, text: r.error });
          } else {
            const failed = Array.isArray(r.failed) ? r.failed : [];
            setNotice({ ok: false, text: "已刷新 " + (r.refreshed || 0) + " 个账号；暂时无法读取：" + (failed.join("、") || "部分账号") + "。" });
          }
        } finally { end(); }
      }

      async function handleToggleAuto() {
        if (pendingRef.current || !data) return;
        const next = !data.enabled;
        begin("toggle");
        try {
          const r = await callApi({ op: "save", enabled: next, id: data.activeAccountId || "" }, 15000);
          if (alive.current && r.state) setData(r.state);
          if (!r.ok) setNotice({ ok: false, text: r.error || "切换自动签到失败。" });
          else {
            const name = data.accounts && data.accounts.find((a) => a.id === data.activeAccountId);
            setNotice({ ok: true, text: (next ? "已开启" : "已暂停") + "「" + (name ? name.label : "当前账号") + "」的每日自动签到。" });
          }
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "切换自动签到失败。" });
        } finally { end(); }
      }

      async function handleExportCookie() {
        if (pendingRef.current || !data) return;
        if (!data.configured || !data.activeAccountId) {
          setNotice({ ok: false, text: "当前账号尚未登录，没有可导出的 CK。" });
          return;
        }
        begin("export");
        try {
          const r = await callApi({ op: "exportCookie", id: data.activeAccountId }, 15000);
          if (!r.ok || !r.cookie) {
            setNotice({ ok: false, text: r.error || "导出 CK 失败。" });
            return;
          }
          const copied = await copyText(r.cookie, "export-cookie");
          if (copied) setNotice({ ok: true, text: "已复制当前账号（" + (r.label || "apixd 账号") + "）的 Cookie（CK）。CK 等同登录凭据，请勿分享给他人。" });
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "导出 CK 失败。" });
        } finally { end(); }
      }

      async function handleDisconnect() {
        if (pendingRef.current || !data) return;
        let yes = false;
        try { yes = window.confirm("确定清除当前账号已保存的 apixd Cookie？清除后将停止该账号的自动签到。"); } catch (e) { yes = false; }
        if (!yes) return;
        begin("disconnect");
        try {
          const r = await callApi({ op: "disconnect", id: data.activeAccountId || "" }, 15000);
          if (alive.current && r.state) setData(r.state);
          setNotice({ ok: true, text: "已清除当前账号保存的 Cookie，自动签到已停止。" });
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "清除失败。" });
        } finally { end(); }
      }

      async function handleClearLogs() {
        if (pendingRef.current || !data) return;
        begin("clearLogs");
        try {
          const r = await callApi({ op: "clearLogs", id: data.activeAccountId || "" }, 12000);
          if (alive.current && r.state) setData(r.state);
          if (!r.ok) setNotice({ ok: false, text: r.error || "清空记录失败。" });
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "清空记录失败。" });
        } finally { end(); }
      }

      async function handleLoginStart(accountId) {
        if (pendingRef.current || (data && data.login && data.login.pending)) return;
        const relogin = typeof accountId === "string" && accountId;
        begin(relogin ? "relogin" : "login");
        const target = relogin && data ? (data.accounts || []).find((a) => a.id === accountId) : null;
        try {
          const r = await callApi(relogin ? { op: "loginStart", id: accountId } : { op: "loginStart" }, 30000);
          if (alive.current && r.state) setData(r.state);
          if (r.ok) {
            setNotice({
              ok: true,
              text: relogin
                ? "已打开登录窗口，请用「" + (target ? target.label : "该账号") + "」原本的 apixd 账号登录。识别成功后会恢复该账号的登录状态，位置和设置不变。"
                : "登录窗口已打开，请在新窗口中登录 apixd。识别账号后窗口会自动关闭；同一账号不会重复添加。",
            });
          } else {
            setNotice({ ok: false, text: r.error || r.message || "无法打开登录窗口。" });
          }
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "无法打开登录窗口。" });
        } finally { end(); }
      }

      async function handleLoginCancel() {
        if (pendingRef.current) return;
        begin("loginCancel");
        try {
          const r = await callApi({ op: "loginCancel" }, 12000);
          if (alive.current && r.state) setData(r.state);
          setNotice({ ok: true, text: "已取消登录。" });
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "取消登录失败。" });
        } finally { end(); }
      }

      async function handleSelectAccount(id) {
        if (pendingRef.current || !data || id === data.activeAccountId) return;
        begin("select");
        try {
          const r = await callApi({ op: "selectAccount", id }, 12000);
          if (alive.current && r.state) setData(r.state);
          if (!r.ok) setNotice({ ok: false, text: r.error || "切换账号失败。" });
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "切换账号失败。" });
        } finally { end(); }
      }

      async function handleRemoveAccount() {
        if (pendingRef.current || !data || !data.activeAccountId) return;
        const current = (data.accounts || []).find((a) => a.id === data.activeAccountId);
        const name = current ? current.label : "当前账号";
        let yes = false;
        try { yes = window.confirm("确定移除账号「" + name + "」？将删除该账号保存在本机的登录会话、API 密钥、签到状态和运行记录。"); } catch (e) { yes = false; }
        if (!yes) return;
        begin("remove");
        try {
          const r = await callApi({ op: "removeAccount", id: data.activeAccountId }, 15000);
          if (alive.current && r.state) setData(r.state);
          setDirty(false);
          setApiKeyInput("");
          setShowApiKey(false);
          setNotice({ ok: true, text: r.ok ? "已移除账号「" + name + "」。" : (r.error || "移除失败。") });
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "移除账号失败。" });
        } finally { end(); }
      }

      async function handleVerifyKey() {
        if (pendingRef.current || !data) return;
        begin("verifyKey");
        try {
          if (dirty || apiKeyInput.trim() !== "") {
            const saved = await callApi({ op: "save", enabled: typeof data.enabled === "boolean" ? data.enabled : true, scheduleTime: data.scheduleTime || "00:05", apiBase: apiBaseInput, apiKey: apiKeyInput }, 15000);
            if (alive.current && saved.state) setData(saved.state);
            if (!saved.ok) throw new Error(saved.error || "保存设置失败。");
            setDirty(false);
            setApiKeyInput("");
            setShowApiKey(false);
          }
          const r = await callApi({ op: "verifyApiKey", id: data.activeAccountId || "" }, 30000);
          if (alive.current && r.state) setData(r.state);
          if (r.ok) setNotice({ ok: true, text: r.message || "API 密钥验证通过。" });
          else setNotice({ ok: false, text: r.error || r.message || "API 密钥验证未通过。" });
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "验证 API 密钥失败。" });
        } finally { end(); }
      }

      async function handleClearApiKey() {
        if (pendingRef.current || !data) return;
        let yes = false;
        try { yes = window.confirm("确定清除当前已保存的模型 API 密钥？"); } catch (e) { yes = false; }
        if (!yes) return;
        begin("clearKey");
        try {
          const r = await callApi({ op: "clearApiKey", id: data.activeAccountId || "" }, 12000);
          if (alive.current && r.state) setData(r.state);
          setApiKeyInput("");
          setShowApiKey(false);
          setNotice(r.ok ? { ok: true, text: "已清除模型 API 密钥。" } : { ok: false, text: r.error || "清除密钥失败。" });
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "清除密钥失败。" });
        } finally { end(); }
      }

      async function handleRefreshKeys() {
        if (pendingRef.current || !data) return;
        begin("keysRefresh");
        try {
          await refreshApiKeys(data.activeAccountId || "", !!data.configured);
        } finally { end(); }
      }

      async function handleCreateApiKey() {
        if (pendingRef.current || !data) return;
        if (!data.configured || !data.activeAccountId) {
          setNotice({ ok: false, text: "请先在「账号管理」点击「登录并添加账号」登录 apixd，再生成 API 密钥。" });
          return;
        }
        if (!keyName.trim() || !keyGroupId) {
          setNotice({ ok: false, text: "请填写密钥名称并选择绑定分组。" });
          return;
        }
        begin("createKey");
        try {
          const r = await callApi({ op: "apiKeyCreate", id: data.activeAccountId, name: keyName.trim(), groupId: Number(keyGroupId), quota: 0, days: 0 }, 35000);
          if (alive.current && r.state) setData(r.state);
          if (!r.ok) {
            setNotice({ ok: false, text: r.error || "生成 API 密钥失败。" });
            return;
          }
          if (r.key) setFreshKey({ name: r.name || keyName.trim(), key: r.key, at: Date.now() });
          setNotice({ ok: true, text: "API 密钥「" + (r.name || keyName.trim()) + "」已生成并生效，请立即复制保存。密钥也已保存到当前账号的模型 API 密钥。" });
          await refreshApiKeys(data.activeAccountId, true);
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "生成 API 密钥失败。" });
        } finally { end(); }
      }

      async function handleRevealApiKey(item, copyAfter) {
        if (pendingRef.current || !data) return;
        begin(copyAfter ? "keyCopy" : "keyReveal");
        try {
          const r = await callApi({ op: "apiKeyReveal", id: data.activeAccountId, keyId: item.id }, 25000);
          if (!r.ok || !r.key) {
            setNotice({ ok: false, text: r.error || "读取完整密钥失败。" });
            return;
          }
          setRevealedKeys((prev) => ({ ...prev, [item.id]: r.key }));
          if (copyAfter) {
            const copied = await copyText(r.key, "secret-" + item.id);
            if (copied) setNotice({ ok: true, text: "已复制「" + item.name + "」的完整 API 密钥，可直接用于外部程序。" });
          }
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "读取完整密钥失败。" });
        } finally { end(); }
      }

      function handleHideApiKey(id) {
        setRevealedKeys((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }

      async function handleCopyFreshKey() {
        if (!freshKey) return;
        const copied = await copyText(freshKey.key, "freshKey");
        if (copied) setNotice({ ok: true, text: "已复制新生成的 API 密钥，可直接用于外部程序。" });
      }

      async function handleDeleteApiKey(item) {
        if (pendingRef.current || !data) return;
        let yes = false;
        try { yes = window.confirm("确定删除 API 密钥「" + item.name + "」？删除后使用它的程序将停止调用，且不可恢复。"); } catch (e) { yes = false; }
        if (!yes) return;
        begin("keyDelete");
        try {
          const r = await callApi({ op: "apiKeyDelete", id: data.activeAccountId, keyId: item.id }, 25000);
          if (alive.current && r.state) setData(r.state);
          if (!r.ok) {
            setNotice({ ok: false, text: r.error || "删除 API 密钥失败。" });
            return;
          }
          setRevealedKeys((prev) => {
            const next = { ...prev };
            delete next[item.id];
            return next;
          });
          setFreshKey((prev) => (prev && prev.name === item.name ? null : prev));
          setNotice({ ok: true, text: "API 密钥「" + item.name + "」已删除。" });
          await refreshApiKeys(data.activeAccountId, true);
        } catch (err) {
          setNotice({ ok: false, text: (err && err.message) || "删除 API 密钥失败。" });
        } finally { end(); }
      }

      if (!data) {
        return h("div", { className: "axc-root" },
          h("style", null, CSS),
          h("div", { className: "axc-wrap" },
            h("div", { className: "axc-head" },
              h("div", { className: "axc-brand" },
                h("div", { className: "axc-logo" }, h(CalendarCheck, { size: 25 })),
                h("div", null,
                  h("h1", { className: "axc-title" }, "apixd 每日签到"),
                  h("p", { className: "axc-sub" }, "多账号自动签到与 API 密钥管理")
                )
              )
            ),
            h("div", { className: "axc-card" },
              h("div", { className: "axc-loading" },
                loadError ? null : h("span", { className: "axc-spin", "aria-hidden": "true" }),
                loadError
                  ? h("div", { className: "axc-loading-err" }, "暂时无法读取插件状态：" + loadError)
                  : h("span", null, "正在读取账号与积分…"),
                loadError ? h("button", { type: "button", className: "axc-btn", onClick: () => { setLoadError(""); loadState(); } }, "重新加载") : null
              )
            )
          )
        );
      }

      const accounts = Array.isArray(data.accounts) ? data.accounts : [];
      const activeAccount = accounts.find((a) => a.id === data.activeAccountId) || null;
      const login = data.login || { pending: false, error: "", lastResult: null };
      const loginPending = !!login.pending;
      const actionLocked = !!pending || !!data.busy;
      const anyPending = actionLocked || loginPending;
      const logs = Array.isArray(data.logs) ? data.logs.slice(-12).reverse() : [];

      const pointsAccounts = accounts.filter((a) => typeof a.points === "number" && Number.isFinite(a.points));
      const totalPoints = pointsAccounts.length ? pointsAccounts.reduce((sum, a) => sum + a.points, 0) : null;
      const doneCount = accounts.filter((a) => a.lastDoneDate && a.lastDoneDate === data.today).length;
      const longestStreak = accounts.reduce((max, a) => {
        const snap = a.snapshot || {};
        const v = Number(snap.longest !== null && snap.longest !== undefined ? snap.longest : (snap.current || 0));
        return Number.isFinite(v) && v > max ? v : max;
      }, 0);
      const walletAccounts = accounts.filter((a) => typeof a.walletBalance === "number" && Number.isFinite(a.walletBalance));
      const walletTotal = walletAccounts.length ? walletAccounts.reduce((sum, a) => sum + a.walletBalance, 0) : null;
      const ringPct = accounts.length ? Math.max(0, Math.min(100, Math.round((doneCount / accounts.length) * 100))) : 0;

      const noticeView = notice
        ? h("div", { className: "axc-notice" + (notice.ok ? "" : " bad"), role: "status" },
            h("b", null, notice.ok ? "✓" : "!"),
            h("span", null, notice.text)
          )
        : null;

      return h("div", { className: "axc-root" },
        h("style", null, CSS),
        h("div", { className: "axc-wrap" },
          h("header", { className: "axc-head" },
            h("div", { className: "axc-brand" },
              h("div", { className: "axc-logo" }, h(CalendarCheck, { size: 25 })),
              h("div", null,
                h("h1", { className: "axc-title" }, "apixd 每日签到"),
                h("p", { className: "axc-sub" }, "多账号自动签到与 API 密钥管理 · 安装于 DSH")
              )
            ),
            h("div", { className: "axc-pills" },
              h("span", { className: "axc-pill" }, h("i", null), "账号 ", data.accountCount || 0)
            )
          ),

          h("nav", { className: "axc-tabs", role: "tablist", "aria-label": "apixd 插件导航" },
            h("button", {
              type: "button", role: "tab", "aria-selected": tab === "accounts", className: "axc-tab" + (tab === "accounts" ? " active" : ""),
              onClick: () => setTab("accounts"),
            }, h(UsersIcon, { size: 15 }), "账号管理", h("span", { className: "axc-tab-count" }, String(data.accountCount || 0))),
            h("button", {
              type: "button", role: "tab", "aria-selected": tab === "api", className: "axc-tab" + (tab === "api" ? " active" : ""),
              onClick: () => setTab("api"),
            }, h(KeyIcon, { size: 15 }), "API")
          ),

          loadError ? h("div", { className: "axc-errorbar", role: "status" }, "状态同步暂时中断：" + loadError) : null,

          tab === "accounts"
            ? h(React.Fragment, null,
                h("section", { className: "axc-accounts-card", "aria-label": "账号管理" },
                  h("div", null,
                    h("div", { className: "axc-acct-head" },
                      h("h2", { className: "axc-acct-title" }, "账号管理"),
                      h("span", { className: "axc-chip" }, accounts.length ? accounts.length + " 个账号" : "支持多账号")
                    ),
                    h("p", { className: "axc-acct-desc" }, "点击「登录并添加账号」，在打开的 apixd 官方登录窗口完成登录后会自动识别并保存。每个账号独立签到、独立保存积分与密钥。"),
                    h("div", { className: "axc-acct-btns" },
                      h("button", { type: "button", className: "axc-btn primary", disabled: anyPending, onClick: () => handleLoginStart() },
                        (pending === "login") ? h("span", { className: "axc-spin", "aria-hidden": "true" }) : null,
                        loginPending ? "等待登录中…" : (pending === "login" ? "正在打开登录窗口…" : "＋ 登录并添加账号")
                      ),
                      h("button", { type: "button", className: "axc-btn", disabled: anyPending || !data.configured, onClick: handleExportCookie, title: "复制当前选中账号的 Cookie（CK）用于导入其他客户端" },
                        h(ExportIcon, { size: 15 }), pending === "export" ? "导出中…" : "导出 CK"
                      ),
                      h("button", { type: "button", className: "axc-btn", disabled: anyPending || !accounts.length, onClick: handleRefreshAll, title: "刷新所有账号的剩余积分与签到状态" },
                        h(RefreshIcon, { size: 15 }), pending === "points" ? "刷新积分中…" : "刷新积分"
                      )
                    ),
                    loginPending
                      ? h("div", { className: "axc-loginbox", role: "status" },
                          h("span", { className: "axc-spin", "aria-hidden": "true" }),
                          h("span", { className: "axc-loginbox-main" }, login.mode === "relogin"
                            ? "正在重新登录「" + ((accounts.find((a) => a.id === login.targetId) || {}).label || "账号") + "」。请在登录窗口中用该账号原本的 apixd 账号完成登录，成功后自动恢复，窗口自动关闭。"
                            : "登录窗口已打开，请在新窗口中完成 apixd 登录。插件会自动识别账号并保存，成功后窗口自动关闭；同一账号不会重复添加。"),
                          h("button", { type: "button", className: "axc-btn small", disabled: actionLocked, onClick: handleLoginCancel },
                            pending === "loginCancel" ? "取消中…" : "取消登录"
                          )
                        )
                      : (login.error ? h("div", { className: "axc-loginbox error", role: "alert" },
                          h("span", { className: "axc-loginbox-main" }, login.error),
                          h("button", { type: "button", className: "axc-btn small", disabled: actionLocked, onClick: handleLoginCancel }, "关闭提示")
                        ) : null)
                  ),
                  h("aside", { className: "axc-total", "aria-label": "所有账号总积分" },
                    h("div", { className: "axc-ring", style: { background: "conic-gradient(var(--accent) " + (ringPct * 3.6) + "deg, var(--line) 0deg)" } },
                      h("div", { className: "axc-ring-inner" },
                        h("span", { className: "axc-ring-label" }, "国模剩余"),
                        h("b", { className: "axc-ring-value" }, totalPoints !== null ? fmtNum(totalPoints) : "—"),
                        h("span", { className: "axc-ring-unit" }, "积分")
                      )
                    ),
                    h("div", { className: "axc-total-info" },
                      h("div", { className: "axc-total-head" }, "所有账号总积分"),
                      h("div", { className: "axc-total-line" }, "账号总数", h("b", null, accounts.length + " 个")),
                      h("div", { className: "axc-total-line" }, "今日已签到", h("b", null, doneCount + " / " + accounts.length + " 个")),
                      h("div", { className: "axc-total-line" }, "最长连签", h("b", null, longestStreak + " 天")),
                      walletTotal !== null ? h("div", { className: "axc-total-line" }, "钱包余额合计", h("b", null, fmtMoney(walletTotal))) : null
                    )
                  )
                ),

                accounts.length
                  ? h("div", { className: "axc-account-grid", role: "group", "aria-label": "账号列表" }, accounts.map((a) => {
                      const st = accountState(a, data.today);
                      const active = a.id === data.activeAccountId;
                      const needsRelogin = accountNeedsRelogin(a);
                      const reloginThis = loginPending && login.mode === "relogin" && login.targetId === a.id;
                      const reloginAny = loginPending && login.mode === "relogin";
                      return h("div", {
                        key: a.id, role: "button", tabIndex: 0, "aria-pressed": active, title: a.label,
                        className: "axc-account" + (active ? " active" : "") + (pending ? " busy" : "") + (needsRelogin ? " needs-relogin" : ""),
                        onClick: () => handleSelectAccount(a.id),
                        onKeyDown: (ev) => { if (ev.target !== ev.currentTarget) return; if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); handleSelectAccount(a.id); } },
                      },
                        h("span", { className: "axc-avatar", "aria-hidden": "true" }, avatarLetter(a.label)),
                        h("span", { className: "axc-account-main" },
                          h("span", { className: "axc-account-name" }, a.label),
                          h("span", { className: "axc-account-sub" }, accountSecondary(a))
                        ),
                        h("span", { className: "axc-account-side" },
                          h("span", { className: "axc-account-points" }, a.points !== null && a.points !== undefined ? fmtNum(a.points) : "—", h("small", null, "积分")),
                          needsRelogin
                            ? h("button", {
                                type: "button", className: "axc-relogin" + (reloginThis ? " waiting" : ""), disabled: anyPending,
                                title: "打开登录窗口，用该账号原本的 apixd 账号重新登录并恢复它",
                                onClick: (ev) => { ev.stopPropagation(); ev.preventDefault(); handleLoginStart(a.id); },
                              }, reloginThis ? "等待登录中…" : "重新登录")
                            : h("span", { className: "axc-account-state " + st.cls }, st.text)
                        )
                      );
                    }))
                  : h("div", { className: "axc-empty-accounts" },
                      h("div", { className: "axc-empty-accounts-icon" }, h(CalendarCheck, { size: 22 })),
                      h("div", null,
                        h("p", { className: "axc-empty-accounts-title" }, "还没有账号"),
                        h("p", { className: "axc-empty-accounts-desc" }, "点击上方「登录并添加账号」，在弹出的窗口中登录 apixd。登录成功后这里会自动出现账号卡片与积分；可以继续添加多个账号。")
                      )
                    ),

                accounts.length
                  ? h("section", { className: "axc-selbar", "aria-label": "当前账号操作" },
                      h("div", { className: "axc-sel-top" },
                        h("div", { style: { minWidth: 0 } },
                          h("div", { className: "axc-sel-name" },
                            "当前账号：", activeAccount ? activeAccount.label : "—",
                            data.configured ? h("span", { className: "axc-chip" }, "CK 已保存") : h("span", { className: "axc-chip off" }, "未登录")
                          ),
                          h("div", { className: "axc-sel-hint" },
                            "自动签到时间 " + (data.scheduleTime || "00:05") + "（北京时间）· 当天错过会补签 · 每 20 秒检查一次"
                          )
                        ),
                        h("div", { className: "axc-auto", title: "仅控制当前选中账号的每日自动签到" },
                          "自动签到",
                          h("button", {
                            type: "button", role: "switch", "aria-checked": !!data.enabled, "aria-label": "当前账号每日自动签到",
                            className: "axc-switch" + (data.enabled ? " on" : ""), disabled: anyPending,
                            onClick: handleToggleAuto,
                          }, h("span", null))
                        )
                      ),
                      h("div", { className: "axc-sel-actions" },
                        h("button", { type: "button", className: "axc-btn primary", disabled: anyPending || !data.configured, onClick: handleCheckin },
                          pending === "checkin" ? h("span", { className: "axc-spin", "aria-hidden": "true" }) : null,
                          pending === "checkin" ? "签到中…" : "立即签到"
                        ),
                        h("button", { type: "button", className: "axc-btn", disabled: anyPending || !data.configured, onClick: handleRefresh },
                          pending === "refresh" ? "刷新中…" : "刷新状态"
                        ),
                        data.configured ? h("button", { type: "button", className: "axc-linkbtn", disabled: anyPending, onClick: handleDisconnect }, "清除当前账号 Cookie") : null,
                        h("button", { type: "button", className: "axc-btn small danger push", disabled: anyPending, onClick: handleRemoveAccount },
                          pending === "remove" ? "移除中…" : "移除当前账号"
                        )
                      )
                    )
                  : null,

                noticeView,

                h("section", { className: "axc-card axc-logs", style: noticeView ? { marginTop: "14px" } : undefined },
                  h("div", { className: "axc-card-head" },
                    h("h2", { className: "axc-card-title" }, "运行记录"),
                    h("div", { style: { display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" } },
                      h("span", { className: "axc-card-hint" }, activeAccount ? "当前账号 " + activeAccount.label + " · 最近 40 条" : "最近 40 条"),
                      logs.length ? h("button", { type: "button", className: "axc-copy", disabled: anyPending, onClick: handleClearLogs }, pending === "clearLogs" ? "清空中…" : "清空记录") : null
                    )
                  ),
                  logs.length
                    ? h("ol", { className: "axc-log-list" }, logs.map((entry, idx) =>
                        h("li", { className: "axc-log " + (entry.level || "info"), key: String(entry.at) + "-" + idx },
                          h("span", { className: "axc-log-time" }, fmtLogTime(entry.at)),
                          h("i", { className: "axc-log-dot", "aria-hidden": "true" }),
                          h("span", { className: "axc-log-text" }, entry.text)
                        )
                      ))
                    : h("div", { className: "axc-empty" }, "暂无运行记录。首次签到或失败重试后会显示在这里。")
                )
              )
            : h(React.Fragment, null,
                h("div", { className: "axc-ctx" },
                  "当前账号：", h("b", null, activeAccount ? activeAccount.label : "未选择"),
                  h("span", null, "· API 密钥与模型密钥均归属于当前账号"),
                  h("button", { type: "button", className: "axc-ctx-btn", onClick: () => setTab("accounts") }, "去账号管理切换")
                ),
                noticeView ? h("div", { style: { marginBottom: "14px" } }, noticeView) : null,

                h("section", { className: "axc-card axc-key-manager" },
                  h("div", { className: "axc-km-top" },
                    h("div", null,
                      h("h2", { className: "axc-card-title" }, "API 密钥生成与管理"),
                      h("p", { className: "axc-km-sub" }, "通过当前登录的 apixd 账号，直接调用官方接口创建新的模型 API 密钥。生成后即可复制完整密钥用于外部程序，并自动保存到当前账号的「模型 API 密钥」供验证。")
                    ),
                    h("button", { type: "button", className: "axc-btn small", disabled: anyPending, onClick: handleRefreshKeys },
                      keysLoading ? "读取中…" : "刷新密钥列表"
                    )
                  ),
                  h("div", { className: "axc-km-create" },
                    h("label", { className: "axc-field" },
                      h("span", null, "密钥名称"),
                      h("input", {
                        type: "text", className: "axc-input", value: keyName, maxLength: 60, disabled: anyPending,
                        placeholder: "例如 dsh-mykey", autoComplete: "off", spellCheck: false,
                        onChange: (ev) => { setKeyName(ev.target.value); setNotice(null); },
                      })
                    ),
                    h("label", { className: "axc-field" },
                      h("span", null, "绑定分组（决定密钥可调用的模型与计费分组）"),
                      h("select", {
                        className: "axc-select", value: keyGroupId, disabled: anyPending || !keyGroups.length,
                        onChange: (ev) => { setKeyGroupId(ev.target.value); setNotice(null); },
                      },
                        keyGroups.length
                          ? keyGroups.map((g) => h("option", { key: g.id, value: String(g.id) }, g.name + " · " + g.modelCount + " 个模型"))
                          : h("option", { value: "" }, keysLoading ? "正在读取分组…" : "暂无可用分组")
                      )
                    ),
                    h("button", {
                      type: "button", className: "axc-btn primary", style: { height: "42px" },
                      disabled: anyPending || !data.configured || !keyName.trim() || !keyGroupId || !keyGroups.length,
                      onClick: handleCreateApiKey,
                    },
                      pending === "createKey" ? h("span", { className: "axc-spin", "aria-hidden": "true" }) : null,
                      pending === "createKey" ? "生成中…" : "生成 API 密钥"
                    )
                  ),
                  !data.configured ? h("div", { className: "axc-loginbox", style: { marginTop: "12px" } },
                    "当前尚未登录 apixd。请先到「账号管理」点击「登录并添加账号」，登录成功后即可生成 API 密钥。"
                  ) : null,
                  keysError ? h("div", { className: "axc-errorbar", style: { marginTop: "12px", marginBottom: "0" }, role: "status" }, keysError) : null,
                  freshKey ? h("div", { className: "axc-issued", role: "status" },
                    h("div", { className: "axc-issued-title" }, "✓ 新生成的 API 密钥：", freshKey.name),
                    h("div", { className: "axc-issued-note" }, "请立即复制并妥善保存，不要分享给他人。下方列表也可以再次显示或复制完整密钥。"),
                    h("div", { className: "axc-secret" },
                      h("code", null, freshKey.key),
                      h("button", { type: "button", className: "axc-copy" + (copiedKey === "freshKey" ? " copied" : ""), onClick: handleCopyFreshKey }, copiedKey === "freshKey" ? "已复制" : "复制密钥"),
                      h("button", { type: "button", className: "axc-copy", onClick: () => setFreshKey(null) }, "收起")
                    )
                  ) : null,
                  h("div", { className: "axc-key-list" },
                    keysLoading && !apiKeys.length
                      ? h("div", { className: "axc-empty-keys" }, "正在读取当前账号的 API 密钥…")
                      : apiKeys.length
                        ? apiKeys.map((item) => {
                            const revealed = revealedKeys[item.id];
                            const group = keyGroups.find((g) => g.id === item.groupId);
                            return h("div", { className: "axc-key-row", key: item.id },
                              h("div", { className: "axc-key-info" },
                                h("div", { className: "axc-key-name" },
                                  item.name,
                                  h("span", { className: "axc-chip" + (item.status === "active" ? "" : " bad") }, item.status === "active" ? "启用中" : "已停用")
                                ),
                                h("div", { className: "axc-key-meta" },
                                  h("span", null, "分组：" + (group ? group.name : (item.groupId !== null ? "ID " + item.groupId : "未知"))),
                                  h("span", null, "编号：" + item.id),
                                  item.days > 0 ? h("span", null, "有效天数：" + item.days) : null,
                                  item.quota > 0 ? h("span", null, "额度：" + fmtNum(item.quota)) : null
                                ),
                                h("div", { className: "axc-key-mask", style: revealed ? { color: "var(--text)" } : undefined }, revealed || ("••••••••" + (item.suffix || "")))
                              ),
                              h("div", { className: "axc-key-btnrow" },
                                revealed
                                  ? h("button", {
                                      type: "button", className: "axc-copy" + (copiedKey === "secret-" + item.id ? " copied" : ""), disabled: !!pending,
                                      onClick: async () => {
                                        const ok = await copyText(revealed, "secret-" + item.id);
                                        if (ok) setNotice({ ok: true, text: "已复制「" + item.name + "」的完整 API 密钥。" });
                                      },
                                    }, copiedKey === "secret-" + item.id ? "已复制" : "复制密钥")
                                  : h("button", { type: "button", className: "axc-btn small", disabled: !!pending, onClick: () => handleRevealApiKey(item, true) },
                                      pending === "keyCopy" ? "读取中…" : "复制完整密钥"
                                    ),
                                h("button", {
                                  type: "button", className: "axc-copy", disabled: !!pending,
                                  onClick: () => revealed ? handleHideApiKey(item.id) : handleRevealApiKey(item, false),
                                }, revealed ? "隐藏" : "显示"),
                                h("button", { type: "button", className: "axc-btn small danger", disabled: !!pending, onClick: () => handleDeleteApiKey(item) }, "删除")
                              )
                            );
                          })
                        : h("div", { className: "axc-empty-keys" },
                            data.configured ? "当前账号还没有 API 密钥。填写名称、选择分组后点击「生成 API 密钥」。" : "登录 apixd 账号后可在此查看和生成 API 密钥。"
                          )
                  )
                ),

                h("section", { className: "axc-card" },
                  h("div", { className: "axc-card-head" },
                    h("h2", { className: "axc-card-title" }, "API 设置与地址"),
                    h("span", { className: "axc-card-hint" }, "地址可直接复制")
                  ),
                  h("div", { className: "axc-row stack" },
                    h("div", { className: "axc-label" }, "Portal API 基础地址",
                      h("span", { className: "axc-chip off" }, "可修改")
                    ),
                    h("div", { className: "axc-help" }, "默认使用官方地址 ", h("code", { style: { fontSize: "12px" } }, "https://apixd.top/portal-api/"), "。签到请求会发往此地址下的 rewards 与 rewards/checkin；必须为 https，修改后会清空旧 Cookie，避免把登录凭据发往新地址。"),
                    h("div", { style: { marginTop: "10px" } },
                      h("input", {
                        type: "url", className: "axc-input", value: apiBaseInput, disabled: anyPending,
                        placeholder: "https://apixd.top/portal-api/", spellCheck: false, autoComplete: "off", "aria-label": "Portal API 基础地址",
                        onChange: (ev) => { setApiBaseInput(ev.target.value); setDirty(true); setNotice(null); },
                      })
                    )
                  ),
                  h("div", { className: "axc-row stack" },
                    h("div", { className: "axc-label" }, "模型 API 密钥（可选）",
                      data.apiKeyConfigured ? h("span", { className: "axc-chip" }, "已保存") : h("span", { className: "axc-chip off" }, "未设置")
                    ),
                    h("div", { className: "axc-help" }, "用于 ", h("code", { style: { fontSize: "12px" } }, "https://api.apixd.top/v1"), " 的 Bearer 密钥，仅保存在本机当前账号下，不会回显或写入日志。每日签到仍使用网页登录 Cookie，不使用此密钥；留空表示保持不变。"),
                    h("div", { className: "axc-cookie-box" },
                      h("input", {
                        type: showApiKey ? "text" : "password", className: "axc-input", value: apiKeyInput, disabled: anyPending,
                        placeholder: data.apiKeyConfigured ? "已保存 API 密钥；留空保持不变" : "粘贴 apixd 模型 API 密钥，例如 sk-...",
                        autoComplete: "off", autoCapitalize: "off", spellCheck: false, "aria-label": "模型 API 密钥",
                        onChange: (ev) => { setApiKeyInput(ev.target.value); setDirty(true); setNotice(null); },
                      }),
                      h("button", { type: "button", className: "axc-eye", disabled: anyPending, onClick: () => setShowApiKey(!showApiKey) }, showApiKey ? "隐藏" : "显示")
                    ),
                    h("div", { className: "axc-key-note" },
                      h("i", { className: data.apiKeyConfigured ? "ok" : "" }),
                      data.apiKeyConfigured ? ("模型 API 密钥已保存在本机" + (data.apiKeyUpdatedAt ? " · 更新于 " + (function () { const b = beijing(data.apiKeyUpdatedAt); return b.date + " " + b.h + ":" + b.mi; })() : "")) : "尚未保存模型 API 密钥"
                    ),
                    h("div", { className: "axc-key-actions" },
                      h("button", { type: "button", className: "axc-btn small", disabled: anyPending || (!data.apiKeyConfigured && !apiKeyInput.trim()), onClick: handleVerifyKey },
                        pending === "verifyKey" ? "验证中…" : "保存并验证密钥"
                      ),
                      data.apiKeyConfigured ? h("button", { type: "button", className: "axc-btn small danger", disabled: anyPending, onClick: handleClearApiKey },
                        pending === "clearKey" ? "清除中…" : "清除密钥"
                      ) : null,
                      h("span", { className: "axc-card-hint" }, "验证会请求 api.apixd.top/v1/models")
                    )
                  ),
                  h("div", { className: "axc-actions" },
                    h("button", { type: "button", className: "axc-btn primary", disabled: anyPending || !dirty, onClick: handleSaveApi },
                      pending === "save" ? h("span", { className: "axc-spin", "aria-hidden": "true" }) : null,
                      pending === "save" ? "保存中…" : "保存 API 设置"
                    ),
                    h("span", { className: "axc-card-hint" }, dirty ? "有未保存的修改" : "修改 Portal 地址或模型密钥后点击保存")
                  ),
                  h("div", { className: "axc-api-grid" },
                    h(AddressRow, {
                      label: "网站源地址", badge: "SITE", url: data.siteHome || "https://apixd.top", link: true,
                      copiedKey, copyKey: "siteHome", onCopy: copyText,
                    }),
                    h(AddressRow, {
                      label: "每日福利 / 签到页面", badge: "PAGE", url: data.siteUrl || "https://apixd.top/rewards", link: true,
                      copiedKey, copyKey: "siteUrl", onCopy: copyText,
                    }),
                    h(AddressRow, {
                      label: "查询签到状态与奖励快照", badge: "GET", badgeClass: "get", url: data.endpoints.rewards,
                      copiedKey, copyKey: "rewards", onCopy: copyText,
                    }),
                    h(AddressRow, {
                      label: "提交每日签到（请求体 {}）", badge: "POST", badgeClass: "post", url: data.endpoints.checkin,
                      copiedKey, copyKey: "checkin", onCopy: copyText,
                    }),
                    h(AddressRow, {
                      label: "模型 API 接入地址（OpenAI 兼容 /v1）", badge: "API", url: data.modelApiBaseUrl || "https://api.apixd.top/v1",
                      copiedKey, copyKey: "modelApi", onCopy: copyText,
                    }),
                    h(AddressRow, {
                      label: "apixd 接入文档", badge: "DOC", url: data.docsUrl || "https://apixd.top/docs", link: true,
                      copiedKey, copyKey: "docs", onCopy: copyText,
                    })
                  )
                )
              )
        )
      );
    }

    function SidebarIcon({ size = 18 } = {}) {
      return h("span", { "aria-hidden": "true", style: { display: "inline-flex", alignItems: "center" } }, h(CalendarCheck, { size }));
    }

    function apply(ctx) {
      ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
        name: "sidebar.panellist",
        id: "apixd-checkin",
        order: 36,
        label: "apixd 签到",
      }, SidebarIcon));
      ctx.slots.inject("main", () => ctx.slots.register({
        name: "main",
        key: "apixd-checkin",
      }, Page));
    }

    exports.name = name;
    exports.inject = inject;
    exports.apply = apply;
    return module.exports;
  },
});
