const http = require('http')

const MAX_LOGS = 250
const logBuffer = []

function classifyLog(text) {
  const s = String(text || '')
  if (s.includes('[ERR]') || s.includes('[error]') || s.includes('Error')) return 'err'
  if (s.includes('[Minería]')) return 'mine'
  if (s.includes('[Cofres]')) return 'chest'
  if (s.includes('[Combate]') || s.includes('[Supervivencia]') || s.includes('[Muerte]')) return 'combat'
  if (s.includes('[IA') || s.includes('[Memoria]') || s.includes('[Aprendizaje]')) return 'ai'
  if (s.includes('[Bot]') || s.includes('[Chat]') || s.includes('[PanelWeb]')) return 'chat'
  return 'sys'
}

function pushLog(line) {
  const ts = new Date().toLocaleTimeString('es-MX', { hour12: false })
  const text = String(line)
  logBuffer.push({ ts, level: classifyLog(text), text })
  if (logBuffer.length > MAX_LOGS) logBuffer.shift()
}

function renderHtml() {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <meta name="theme-color" content="#090c10" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <title>Gemini Bot · Operations Console</title>
  <style>
    :root {
      --bg: #090c10;
      --surface: #11161d;
      --surface-2: #161c26;
      --border: #242d3a;
      --border-strong: #334155;
      --text: #e6edf3;
      --muted: #8b949e;
      --accent: #3b82f6;
      --accent-hover: #2563eb;
      --ok: #22c55e;
      --warn: #f59e0b;
      --danger: #ef4444;
      --cyan: #22d3ee;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: var(--sans);
      font-size: 12px;
      line-height: 1.4;
      height: 100vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 7px 14px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
      gap: 12px;
    }
    .brand { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 13.5px; }
    .brand-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--danger); box-shadow: 0 0 8px var(--danger); }
    .brand-dot.online { background: var(--ok); box-shadow: 0 0 8px var(--ok); }
    .meta-strip { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; font-family: var(--mono); font-size: 11px; color: var(--muted); }
    .meta-strip strong { color: var(--text); font-weight: 500; }
    .container {
      flex: 1;
      min-height: 0;
      width: 100%;
      padding: 10px 12px;
      display: grid;
      grid-template-columns: 276px 1fr 276px;
      gap: 10px;
      overflow: hidden;
    }
    @media (max-width: 1120px) {
      body { height: auto; overflow: auto; }
      .container { grid-template-columns: 1fr; overflow: visible; }
      .tab-pane { min-height: 380px; }
    }
    .col { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; }
    .col-scroll { overflow-y: auto; padding-right: 2px; }
    .col-scroll > .card { flex-shrink: 0; }
    ::-webkit-scrollbar { width: 6px; height: 6px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: #263142; border-radius: 999px; }
    ::-webkit-scrollbar-thumb:hover { background: #3b4b63; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    .card.grow { flex: 1; }
    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 11px;
      border-bottom: 1px solid var(--border);
      background: var(--surface-2);
      flex-shrink: 0;
    }
    .card-title { font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); }
    .card-body { padding: 9px 11px; min-height: 0; }
    .card.grow .card-body { flex: 1; overflow-y: auto; }
    .stat-row { margin-bottom: 7px; }
    .stat-label { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 3px; color: var(--muted); }
    .stat-label strong { color: var(--text); font-family: var(--mono); }
    .progress { height: 5px; background: var(--bg); border-radius: 999px; overflow: hidden; border: 1px solid var(--border); }
    .progress-fill { height: 100%; transition: width .25s ease; }
    .fill-hp { background: var(--ok); }
    .fill-hp.mid { background: var(--warn); }
    .fill-hp.low { background: var(--danger); }
    .fill-food { background: var(--warn); }
    .fill-dur { background: var(--cyan); }
    .fill-dur.low { background: var(--danger); }
    .dur-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; margin-top: 6px; }
    .dur-item { background: var(--bg); border: 1px solid var(--border); border-radius: 5px; padding: 4px 6px; }
    .dur-head { display: flex; justify-content: space-between; font-family: var(--mono); font-size: 10px; color: var(--muted); margin-bottom: 3px; }
    .dur-head strong { color: var(--text); }
    .actions-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
    button {
      background: var(--surface-2);
      color: var(--text);
      border: 1px solid var(--border-strong);
      border-radius: 6px;
      padding: 5px 7px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      transition: background .15s, border-color .15s;
    }
    button:hover { background: #1e293b; border-color: #475569; }
    button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
    button.primary:hover { background: var(--accent-hover); }
    button.danger { background: rgba(239, 68, 68, 0.14); border-color: rgba(239, 68, 68, 0.45); color: #fca5a5; }
    button.danger:hover { background: rgba(239, 68, 68, 0.25); }
    button.small { padding: 3px 7px; font-size: 10.5px; }
    button.active { background: var(--accent); border-color: var(--accent); color: #fff; }
    .tabs { display: flex; gap: 4px; padding: 6px 10px; background: var(--surface-2); border-bottom: 1px solid var(--border); flex-shrink: 0; overflow-x: auto; white-space: nowrap; }
    .tab-btn { background: transparent; border: 1px solid transparent; color: var(--muted); padding: 4px 10px; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; flex-shrink: 0; }
    .tab-btn.active { background: var(--bg); border-color: var(--border-strong); color: var(--text); }
    .tab-pane { display: none; flex: 1; min-height: 0; flex-direction: column; }
    .tab-pane.active { display: flex; }
    .cmd-form { display: flex; gap: 6px; padding: 7px 10px; border-top: 1px solid var(--border); background: var(--surface-2); flex-shrink: 0; }
    .cmd-input {
      flex: 1;
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border-strong);
      border-radius: 6px;
      padding: 6px 9px;
      font-family: var(--mono);
      font-size: 11.5px;
      outline: none;
    }
    .cmd-input:focus { border-color: var(--accent); }
    .console-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
      padding: 6px 10px;
      border-bottom: 1px solid var(--border);
      background: var(--surface-2);
      flex-shrink: 0;
    }
    .filter-group { display: flex; gap: 4px; flex-wrap: wrap; }
    .console-search {
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 3px 7px;
      font-family: var(--mono);
      font-size: 11px;
      width: 135px;
      outline: none;
    }
    .console-body {
      flex: 1;
      min-height: 0;
      background: #06080b;
      overflow-y: auto;
      padding: 8px 10px;
      font-family: var(--mono);
      font-size: 11.5px;
      line-height: 1.5;
    }
    .log-line { display: flex; gap: 8px; padding: 1px 4px; border-radius: 4px; }
    .log-line:hover { background: rgba(255, 255, 255, 0.03); }
    .log-ts { color: #525f70; flex-shrink: 0; user-select: none; }
    .log-msg { word-break: break-word; white-space: pre-wrap; }
    .lvl-err .log-msg { color: #f87171; }
    .lvl-mine .log-msg { color: #38bdf8; }
    .lvl-chest .log-msg { color: #fbbf24; }
    .lvl-combat .log-msg { color: #fb7185; }
    .lvl-ai .log-msg { color: #c084fc; }
    .lvl-chat .log-msg { color: #4ade80; }
    .lvl-sys .log-msg { color: #94a3b8; }
    .data-table { width: 100%; border-collapse: collapse; font-family: var(--mono); font-size: 11px; }
    .data-table th { text-align: left; color: var(--muted); font-size: 10px; text-transform: uppercase; padding: 5px 6px; border-bottom: 1px solid var(--border); }
    .data-table td { padding: 4px 6px; border-bottom: 1px solid #1b222c; }
    .data-table td.qty { text-align: right; color: var(--cyan); font-weight: 600; }
    .inv-highlight td { color: #67e8f9; font-weight: 600; }
    .tag { display: inline-block; padding: 1px 5px; border-radius: 4px; font-size: 10px; font-weight: 600; }
    .tag-hostile { background: rgba(239,68,68,.18); color: #fca5a5; }
    .tag-passive { background: rgba(34,197,94,.16); color: #86efac; }
    .tag-item { background: rgba(34,211,238,.16); color: #67e8f9; }
    .radar-wrap { flex: 1; min-height: 0; display: flex; flex-direction: column; background: #06080b; position: relative; overflow: hidden; }
    .radar-bar { display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; background: var(--surface-2); border-bottom: 1px solid var(--border); flex-shrink: 0; gap: 8px; }
    .radar-stage { flex: 1; min-height: 0; position: relative; overflow: hidden; cursor: grab; display: flex; align-items: center; justify-content: center; }
    .radar-stage:active { cursor: grabbing; }
    canvas#radarCanvas { width: 100%; height: 100%; display: block; image-rendering: pixelated; }
    .radar-hud { position: absolute; bottom: 8px; left: 10px; background: rgba(9, 12, 16, 0.85); border: 1px solid var(--border-strong); border-radius: 6px; padding: 4px 8px; font-family: var(--mono); font-size: 11px; color: var(--text); pointer-events: none; }
    .legend { display: flex; flex-wrap: wrap; gap: 10px; font-family: var(--mono); font-size: 10px; color: var(--muted); }
    .legend span { display: inline-flex; align-items: center; gap: 4px; }
    .dot-l { width: 7px; height: 7px; border-radius: 2px; display: inline-block; }
    .split-pane { flex: 1; min-height: 0; display: grid; grid-template-rows: 1fr 1fr; gap: 10px; padding: 10px; overflow: hidden; }
    .sub-box { background: var(--bg); border: 1px solid var(--border); border-radius: 7px; display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
    .sub-head { padding: 5px 10px; background: var(--surface-2); border-bottom: 1px solid var(--border); font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); display: flex; justify-content: space-between; align-items: center; }
    .sub-body { flex: 1; overflow-y: auto; padding: 6px 8px; }
    .mem-box { font-family: var(--mono); font-size: 10.5px; color: #cbd5e1; line-height: 1.5; white-space: pre-wrap; }
    .world-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; padding: 8px 10px 0; flex-shrink: 0; }
    .w-tile { background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 6px 8px; }
    .w-tile .k { font-size: 9.5px; text-transform: uppercase; color: var(--muted); }
    .w-tile .v { font-family: var(--mono); font-size: 12px; font-weight: 600; margin-top: 2px; }
    @media (max-width: 768px) {
      .topbar { flex-wrap: wrap; padding: 8px 10px; gap: 6px; }
      .meta-strip { gap: 8px; font-size: 10.5px; }
      .container { padding: 8px; gap: 8px; }
      .tabs-bar { overflow-x: auto; flex-wrap: nowrap; -webkit-overflow-scrolling: touch; }
      .tab-btn { white-space: nowrap; padding: 8px 10px; font-size: 11px; }
      button { padding: 8px 10px; font-size: 12px; min-height: 36px; }
      input, select { font-size: 14px; min-height: 36px; }
      .dur-grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <span id="statusDot" class="brand-dot"></span>
      <span id="brandTitle">GEMINI</span>
      <div style="display:flex;gap:4px;margin-left:6px;">
        <button id="sw-3000" class="small active" onclick="switchActiveBot(3000, 'Gemini')">Gemini</button>
        <button id="sw-3001" class="small" onclick="switchActiveBot(3001, 'Atlas')">Atlas</button>
        <button id="sw-3002" class="small" onclick="switchActiveBot(3002, 'Nova')">Nova</button>
      </div>
    </div>
    <div class="meta-strip">
      <span>STATUS: <strong id="statusText">OFFLINE</strong></span>
      <span>MODE: <strong id="modeTop">-</strong></span>
      <span>POS: <strong id="posTop">-</strong></span>
      <span>TIME: <strong id="timeTop">-</strong></span>
      <span>TPS: <strong id="tpsTop">-</strong></span>
      <span>DIA/HR: <strong id="dphTop">0</strong></span>
      <button id="alertsBtn" class="small active" onclick="toggleAlerts()">Alerts: ON</button>
    </div>
  </header>

  <main class="container">
    <section class="col col-scroll">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Vitals &amp; Durability</span>
          <span style="font-family:var(--mono);font-size:10.5px;color:var(--muted);">XP <strong id="xpText" style="color:var(--text);">0</strong></span>
        </div>
        <div class="card-body">
          <div class="stat-row">
            <div class="stat-label"><span>HEALTH</span><strong id="hpText">0 / 20</strong></div>
            <div class="progress"><div id="hpBar" class="progress-fill fill-hp" style="width:0%"></div></div>
          </div>
          <div class="stat-row">
            <div class="stat-label"><span>HUNGER</span><strong id="foodText">0 / 20</strong></div>
            <div class="progress"><div id="foodBar" class="progress-fill fill-food" style="width:0%"></div></div>
          </div>
          <div id="durGrid" class="dur-grid"></div>
        </div>
      </div>

      <div id="buildCard" class="card">
        <div class="card-header">
          <span class="card-title">Live Activity &amp; Build</span>
          <button class="small danger" onclick="sendCmd('para')">Stop</button>
        </div>
        <div class="card-body">
          <div class="stat-label"><span id="buildTitle">Idle</span><strong id="buildPct">0%</strong></div>
          <div class="progress" style="margin-bottom:5px;"><div id="buildBar" class="progress-fill fill-dur" style="width:0%"></div></div>
          <div id="buildMeta" style="font-family:var(--mono);font-size:10.5px;color:var(--cyan);">Waiting for task...</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Quick Commands</span></div>
        <div class="card-body">
          <div class="actions-grid">
            <button class="primary" onclick="sendCmd('mina 32 diamantes')">Mine 32 Dia</button>
            <button onclick="sendCmd('mina 32 hierro')">Mine 32 Iron</button>
            <button onclick="sendCmd('crea tus herramientas')">Craft Tools</button>
            <button onclick="sendCmd('sala de cofres')">Sala Cofres</button>
            <button onclick="sendCmd('decora la casa')">Decorar Casa</button>
            <button onclick="sendCmd('ordena los cofres por tipo de items')">Sort Chests</button>
            <button onclick="sendCmd('guarda todo lo de tu inventario en los cofres')">Deposit All</button>
            <button onclick="sendCmd('cultiva')">Farm Crops</button>
            <button onclick="sendCmd('encanta')">Enchant Gear</button>
            <button onclick="sendCmd('pesca afk')">AFK Fish</button>
            <button onclick="sendCmd('juega solo')">Auto Learn</button>
            <button class="primary" onclick="sendCmd('campaña dragon')">Campaña Dragón</button>
            <button onclick="sendCmd('cosecha')">Granja Completa</button>
            <button onclick="sendCmd('guardaespaldas')">Bodyguard</button>
            <button onclick="sendCmd('ve a casa')">Go Home</button>
            <button class="danger" onclick="sendCmd('para')">Stop Task</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <span class="card-title">Mission Queue</span>
          <button class="small danger" onclick="queueOp('clear')">Clear</button>
        </div>
        <div class="card-body" style="padding:7px 9px;max-height:170px;overflow-y:auto;">
          <div style="display:flex;gap:4px;margin-bottom:6px;">
            <input id="queueInput" class="console-search" style="flex:1;width:auto;" placeholder="Add mission..." onkeydown="if(event.key==='Enter')addQueueCmd()" />
            <button class="small primary" onclick="addQueueCmd()">+ Add</button>
          </div>
          <table class="data-table"><tbody id="queueBody"><tr><td style="color:var(--muted)">Queue empty</td></tr></tbody></table>
        </div>
      </div>
    </section>

    <section class="col">
      <div class="card grow">
        <div class="tabs">
          <button class="tab-btn active" onclick="switchTab('console', this)">CONSOLE</button>
          <button class="tab-btn" onclick="switchTab('radar', this)">MINIMAP</button>
          <button class="tab-btn" onclick="switchTab('entities', this)">PLAYERS &amp; MOBS</button>
          <button class="tab-btn" onclick="switchTab('world', this)">WORLD &amp; CHAT</button>
          <button class="tab-btn" onclick="switchTab('builder', this)">BUILDER</button>
          <button class="tab-btn" onclick="switchTab('brain', this)">BRAIN</button>
          <button class="tab-btn" onclick="switchTab('squad', this)">SQUAD (3)</button>
          <button class="tab-btn" onclick="switchTab('control', this)">CONTROL</button>
        </div>

        <div id="pane-console" class="tab-pane active">
          <div class="console-toolbar">
            <div class="filter-group">
              <button class="small active" data-lvl="all" onclick="setFilter('all', this)">ALL</button>
              <button class="small" data-lvl="mine" onclick="setFilter('mine', this)">MINING</button>
              <button class="small" data-lvl="chest" onclick="setFilter('chest', this)">CHESTS</button>
              <button class="small" data-lvl="combat" onclick="setFilter('combat', this)">COMBAT</button>
              <button class="small" data-lvl="ai" onclick="setFilter('ai', this)">AI</button>
              <button class="small" data-lvl="chat" onclick="setFilter('chat', this)">CHAT</button>
              <button class="small" data-lvl="err" onclick="setFilter('err', this)">ERR</button>
            </div>
            <div style="display:flex;gap:5px;align-items:center;">
              <input id="logSearch" class="console-search" placeholder="Filter logs..." oninput="renderLogs()" />
              <button id="pauseBtn" class="small" onclick="togglePause()">Pause</button>
              <button class="small" onclick="clearView()">Clear</button>
            </div>
          </div>
          <div id="logsBox" class="console-body"></div>
          <form class="cmd-form" onsubmit="submitForm(event)">
            <input id="cmdInput" class="cmd-input" placeholder="Execute bot command (e.g. 'mina 100 diamantes', 'guarda casa', 'para')..." autocomplete="off" />
            <button type="submit" class="primary">Execute</button>
          </form>
        </div>

        <div id="pane-radar" class="tab-pane">
          <div class="radar-wrap">
            <div class="radar-bar">
              <div class="legend">
                <span><i class="dot-l" style="background:#fff"></i>Bot</span>
                <span><i class="dot-l" style="background:#3b82f6"></i>Players</span>
                <span><i class="dot-l" style="background:#ef4444"></i>Hostiles</span>
                <span><i class="dot-l" style="background:#22c55e"></i>Passive</span>
                <span><i class="dot-l" style="background:#22d3ee"></i>Diamond/Ores</span>
                <span><i class="dot-l" style="background:#f59e0b"></i>Chests</span>
                <span><i class="dot-l" style="background:#f97316"></i>Lava</span>
              </div>
              <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;">
                <button class="small active" id="lyr-mobs" onclick="toggleLayer('mobs', this)">Mobs</button>
                <button class="small active" id="lyr-ores" onclick="toggleLayer('ores', this)">Ores</button>
                <button class="small active" id="lyr-chests" onclick="toggleLayer('chests', this)">Chests</button>
                <button class="small active" id="lyr-lava" onclick="toggleLayer('lava', this)">Lava</button>
                <button class="small active" id="lyr-trail" onclick="toggleLayer('trail', this)">Trail</button>
                <span id="zoomLabel" style="font-family:var(--mono);font-size:10.5px;color:var(--muted);margin:0 4px;">100%</span>
                <button class="small" onclick="adjustZoom(1.25)">+</button>
                <button class="small" onclick="adjustZoom(0.8)">-</button>
                <button class="small" onclick="resetRadarView()">Center</button>
              </div>
            </div>
            <div id="radarStage" class="radar-stage">
              <canvas id="radarCanvas"></canvas>
              <div id="radarHud" class="radar-hud">Scroll: zoom map · Drag: pan · Double-click: walk to coords</div>
            </div>
            <div style="margin-top:8px;border:1px solid var(--border);border-radius:6px;overflow:hidden;background:#0a0e14;">
              <div class="sub-head" style="padding:4px 8px;"><span>Cámara POV en vivo (1ra Persona · Campo de Visión)</span><span id="povHud" style="font-family:var(--mono);font-size:10px;">Yaw 0°</span></div>
              <canvas id="povCanvas" width="600" height="150" style="width:100%;height:150px;display:block;"></canvas>
            </div>
          </div>
        </div>

        <div id="pane-entities" class="tab-pane">
          <div class="split-pane">
            <div class="sub-box">
              <div class="sub-head"><span>Online Players</span><span id="playersCount">0</span></div>
              <div class="sub-body">
                <table class="data-table">
                  <thead><tr><th>Player</th><th>Ping</th><th>Dist</th><th>Coords</th><th>Actions</th></tr></thead>
                  <tbody id="playersBody"></tbody>
                </table>
              </div>
            </div>
            <div class="sub-box">
              <div class="sub-head"><span>Nearby Entities (32 blocks)</span><span id="entitiesCount">0</span></div>
              <div class="sub-body">
                <table class="data-table">
                  <thead><tr><th>Type</th><th>Entity</th><th>Dist</th><th>Coords</th></tr></thead>
                  <tbody id="entitiesBody"></tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div id="pane-world" class="tab-pane">
          <div class="world-grid">
            <div class="w-tile"><div class="k">Cycle</div><div class="v" id="wCycle">-</div></div>
            <div class="w-tile"><div class="k">Weather</div><div class="v" id="wWeather">-</div></div>
            <div class="w-tile"><div class="k">Light / Dim</div><div class="v" id="wLight">-</div></div>
            <div class="w-tile"><div class="k">Session Diamonds</div><div class="v" id="wDia">0</div></div>
          </div>
          <div style="padding:8px 10px 0;flex-shrink:0;">
            <div class="sub-box" style="height:82px;">
              <div class="sub-head"><span>Live Telemetry (TPS: Green · Diamonds: Cyan)</span><span id="chartSamples" style="font-family:var(--mono)">0 pts</span></div>
              <canvas id="telemetryChart" width="600" height="54" style="width:100%;height:54px;display:block;background:#06080b;"></canvas>
            </div>
          </div>
          <div class="split-pane">
            <div class="sub-box">
              <div class="sub-head">
                <span>Waypoints</span>
                <div style="display:flex;gap:4px;">
                  <input id="wpNameInput" class="console-search" style="width:95px;" placeholder="Name..." />
                  <button class="small primary" onclick="saveCustomWp()">Save Here</button>
                </div>
              </div>
              <div class="sub-body">
                <table class="data-table">
                  <thead><tr><th>Name</th><th>Coords</th><th>Dim</th><th>Actions</th></tr></thead>
                  <tbody id="wpBody"></tbody>
                </table>
              </div>
            </div>
            <div class="sub-box">
              <div class="sub-head"><span>Server Chat Feed</span></div>
              <div id="chatFeed" class="sub-body" style="font-family:var(--mono);font-size:11px;line-height:1.5;"></div>
              <form class="cmd-form" onsubmit="submitChat(event)">
                <input id="sayInput" class="cmd-input" placeholder="Send message directly to server chat..." autocomplete="off" />
                <button type="submit">Say</button>
              </form>
            </div>
          </div>
        </div>

        <div id="pane-builder" class="tab-pane">
          <div style="display:flex;gap:6px;padding:8px 10px;border-bottom:1px solid var(--border);background:var(--surface-2);align-items:center;flex-wrap:wrap;">
            <span style="font-size:10.5px;color:var(--muted);text-transform:uppercase;">Material:</span>
            <select id="buildMatSelect" class="console-search" style="width:95px;">
              <option value="piedra">Piedra</option>
              <option value="madera">Madera</option>
            </select>
            <button class="small primary" onclick="launchMegaBuild('casa')">Casa 2 Pisos</button>
            <button class="small" onclick="launchMegaBuild('castillo')">Castillo</button>
            <button class="small" onclick="launchMegaBuild('mansion')">Mansión 3P</button>
            <button class="small" onclick="launchMegaBuild('piramide')">Pirámide</button>
            <button class="small" onclick="launchMegaBuild('coliseo')">Coliseo</button>
            <button class="small" onclick="launchMegaBuild('templo')">Templo</button>
            <button class="small" onclick="launchMegaBuild('rascacielos')">Rascacielos</button>
            <button class="small" onclick="launchMegaBuild('fortaleza')">Fortaleza</button>
            <button class="small" onclick="sendCmd('construye una ciudadela de piedra')">Ciudadela (12k+)</button>
            <button class="small" onclick="sendCmd('construye una gran piramide de piedra')">Gran Pirámide (11k+)</button>
            <button class="small" onclick="sendCmd('construye una catedral gotica de piedra')">Catedral Gótica (11k+)</button>
            <button class="small" onclick="sendCmd('construye una megatorre de piedra')">Megatorre Babel (11k+)</button>
            <button class="small" onclick="sendCmd('construye portal al nether')">Portal Nether</button>
            <button class="small" onclick="sendCmd('sigue construyendo la casa')">Resume Build</button>
          </div>
          <div class="split-pane">
            <div class="sub-box">
              <div class="sub-head"><span>AI 3D Architect (Gemini)</span></div>
              <div class="sub-body" style="display:flex;flex-direction:column;gap:8px;">
                <div style="color:var(--muted);font-size:11px;">Describe cualquier estructura (ej. "barco pirata grande", "faro con cúpula", "estatua de dragón", "puente colgante") y Gemini diseñará y construirá el plano 3D.</div>
                <div style="display:flex;gap:6px;">
                  <input id="aiBuildInput" class="cmd-input" style="border:1px solid var(--border);border-radius:5px;padding:6px 9px;" placeholder="Ej: barco pirata grande con velas..." onkeydown="if(event.key==='Enter')launchAiDesign()" />
                  <button class="primary" onclick="launchAiDesign()">Design &amp; Build</button>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">
                  <button class="small" onclick="sendCmd('diseña y construye un barco pirata grande')">Barco Pirata</button>
                  <button class="small" onclick="sendCmd('diseña y construye un faro alto con cupula')">Faro con Cúpula</button>
                  <button class="small" onclick="sendCmd('diseña y construye una estatua monumental')">Estatua</button>
                  <button class="small" onclick="sendCmd('diseña y construye una catedral gotica')">Catedral</button>
                </div>
              </div>
            </div>
            <div class="sub-box">
              <div class="sub-head"><span>Schematics (.schem / .litematic / .json)</span></div>
              <div class="sub-body">
                <table class="data-table">
                  <thead><tr><th>File in schematics/</th><th style="text-align:right">Action</th></tr></thead>
                  <tbody id="schemBody"><tr><td colspan="2" style="color:var(--muted)">No schematics found</td></tr></tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div id="pane-brain" class="tab-pane">
          <div class="world-grid">
            <div class="w-stat"><div class="w-k">Curriculum</div><div id="bProg" class="w-v">0%</div></div>
            <div class="w-stat"><div class="w-k">Build Speed · Delay</div><div id="bSpeed" class="w-v">0 blq/m · 22ms</div></div>
            <div class="w-stat"><div class="w-k">Task Success · Deaths</div><div id="bSuccess" class="w-v">-</div></div>
            <div class="w-stat"><div class="w-k">Active Goal · Dangers</div><div id="bGoal" class="w-v">-</div></div>
          </div>
          <div style="display:flex;gap:6px;padding:6px 10px;border-bottom:1px solid var(--border);background:var(--surface-2);flex-wrap:wrap;">
            <button class="small primary" onclick="sendCmd('aprende solo')">Start Auto-Learn Mode</button>
            <button class="small" onclick="learningOp('reflect')">Reflect Now</button>
            <button class="small danger" onclick="learningOp('clear_dangers')">Clear Danger Zones</button>
          </div>
          <div class="split-pane">
            <div class="sub-box">
              <div class="sub-head"><span>Voyager Curriculum &amp; Optimal Y-Layers</span></div>
              <div class="sub-body">
                <table class="data-table" style="margin-bottom:10px;">
                  <thead><tr><th>Tier</th><th>Milestone</th><th>Status</th></tr></thead>
                  <tbody id="bCurrBody"></tbody>
                </table>
                <div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin-bottom:4px;">Best Mining Layers Analyzed</div>
                <table class="data-table">
                  <thead><tr><th>Ore</th><th>Best Y</th><th>Found</th></tr></thead>
                  <tbody id="bYLayerBody"></tbody>
                </table>
              </div>
            </div>
            <div class="sub-box">
              <div class="sub-head"><span>Decisions, Skills &amp; Adaptive Tactics</span></div>
              <div class="sub-body">
                <div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin-bottom:4px;">Learned Rules &amp; Reflections</div>
                <table class="data-table" style="margin-bottom:10px;">
                  <tbody id="bLessonsBody"></tbody>
                </table>
                <div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin-bottom:4px;">Skill / Decision Success Rates</div>
                <table class="data-table" style="margin-bottom:10px;">
                  <thead><tr><th>Skill</th><th>Success</th><th>Avg Time</th></tr></thead>
                  <tbody id="bSkillsBody"></tbody>
                </table>
                <div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin-bottom:4px;">Combat Tactics Learned</div>
                <table class="data-table">
                  <thead><tr><th>Mob</th><th>Tactic</th><th>K/D</th></tr></thead>
                  <tbody id="bCombatBody"></tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div id="pane-squad" class="tab-pane">
          <div style="display:flex;gap:6px;padding:8px 10px;border-bottom:1px solid var(--border);background:var(--surface-2);align-items:center;flex-wrap:wrap;">
            <input id="squadCmdInput" class="cmd-input" style="border:1px solid var(--border);border-radius:5px;padding:5px 8px;" placeholder="Broadcast command to ALL 3 bots (e.g. 'mina 64 diamantes', 'construye una casa', 'para')..." onkeydown="if(event.key==='Enter')sendSquadCmd()" />
            <button class="primary" onclick="sendSquadCmd()">Send to All 3</button>
            <button class="small" onclick="broadcastSquad('ve a casa')">All Go Home</button>
            <button class="small danger" onclick="broadcastSquad('para')">Stop All</button>
          </div>
          <div id="squadGrid" style="flex:1;overflow-y:auto;padding:10px;display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;align-content:start;">
            <div style="color:var(--muted)">Scanning ports 3000, 3001, 3002...</div>
          </div>
        </div>

        <div id="pane-control" class="tab-pane">
          <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;background:#06080b;">
            <div style="color:var(--muted);font-family:var(--mono);font-size:11px;">Hold buttons or use keyboard W/A/S/D + Space while this tab is active</div>
            <div style="display:grid;grid-template-columns:repeat(3,74px);gap:6px;">
              <button onmousedown="ctrl('look',true,0.35,0)" onclick="ctrl('look',true,0.35,0)">Turn L</button>
              <button class="primary" onmousedown="ctrl('forward',true)" onmouseup="ctrl('forward',false)" onmouseleave="ctrl('forward',false)">W · Fwd</button>
              <button onmousedown="ctrl('look',true,-0.35,0)" onclick="ctrl('look',true,-0.35,0)">Turn R</button>
              <button onmousedown="ctrl('left',true)" onmouseup="ctrl('left',false)" onmouseleave="ctrl('left',false)">A · Left</button>
              <button onmousedown="ctrl('back',true)" onmouseup="ctrl('back',false)" onmouseleave="ctrl('back',false)">S · Back</button>
              <button onmousedown="ctrl('right',true)" onmouseup="ctrl('right',false)" onmouseleave="ctrl('right',false)">D · Right</button>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
              <button onmousedown="ctrl('jump',true)" onmouseup="ctrl('jump',false)" onmouseleave="ctrl('jump',false)">Jump (Space)</button>
              <button onmousedown="ctrl('sneak',true)" onmouseup="ctrl('sneak',false)" onmouseleave="ctrl('sneak',false)">Sneak</button>
              <button onclick="ctrl('attack',true)">Attack</button>
              <button onclick="ctrl('eat',true)">Eat</button>
              <button onclick="sendCmd('patrulla')">Patrol Base</button>
              <button onclick="sendCmd('tradea')">Trade Villagers</button>
              <button class="danger" onclick="ctrl('stop',true)">Release All</button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="col">
      <div class="card grow">
        <div class="card-header">
          <span class="card-title">Inventory</span>
          <div style="display:flex;gap:5px;align-items:center;">
            <span id="invSummary" style="font-family:var(--mono);font-size:10px;color:var(--muted);">0</span>
            <button class="small danger" onclick="dropJunk()" title="Tirar basura (tierra, grava, etc.)">Junk</button>
          </div>
        </div>
        <div style="padding:5px 8px;border-bottom:1px solid var(--border);background:var(--surface-2);">
          <input id="invSearch" class="console-search" style="width:100%;" placeholder="Filter inventory..." oninput="renderInventoryOnly()" />
        </div>
        <div class="card-body" style="padding:6px 9px;">
          <table class="data-table">
            <tbody id="invBody"><tr><td style="color:var(--muted)">Empty</td></tr></tbody>
          </table>
        </div>
      </div>
    </section>
  </main>

  <script>
    let activePort = Number(location.port) || 3000;
    function apiUrl(p) { return 'http://127.0.0.1:' + activePort + p; }
    function switchActiveBot(port, name) {
      activePort = port;
      document.getElementById('brandTitle').textContent = name + ' (:' + port + ')';
      [3000, 3001, 3002].forEach(p => {
        const b = document.getElementById('sw-' + p);
        if (b) b.classList.toggle('active', p === port);
      });
      clearedOffset = 0;
      for (const k of Object.keys(domCache)) delete domCache[k];
      refresh();
    }
    setTimeout(() => {
      const b = document.getElementById('sw-' + activePort);
      [3000, 3001, 3002].forEach(p => { const x = document.getElementById('sw-' + p); if (x) x.classList.toggle('active', p === activePort); });
      if (b) document.getElementById('brandTitle').textContent = b.textContent + ' (:' + activePort + ')';
    }, 50);

    let currentFilter = 'all';
    let isPaused = false;
    let alertsEnabled = true;
    let lastAlertAt = 0;
    let clearedOffset = 0;
    let lastLogs = [];
    let latestState = null;
    const domCache = {};
    const cmdHistory = [];
    let cmdHistIdx = -1;
    const radarLayers = { mobs: true, ores: true, chests: true, lava: true, trail: true };

    function setHtmlIfChanged(id, html) {
      if (domCache[id] === html) return;
      domCache[id] = html;
      const el = document.getElementById(id);
      if (el) el.innerHTML = html;
    }

    function toggleLayer(name, btn) {
      radarLayers[name] = !radarLayers[name];
      if (btn) btn.classList.toggle('active', radarLayers[name]);
      if (latestState) drawRadar(latestState);
    }

    function launchMegaBuild(type) {
      const mat = document.getElementById('buildMatSelect')?.value || 'piedra';
      sendCmd('construye ' + type + ' de ' + mat);
    }

    function launchAiDesign() {
      const inp = document.getElementById('aiBuildInput');
      const desc = inp.value.trim();
      if (!desc) return;
      inp.value = '';
      sendCmd('diseña y construye ' + desc);
    }

    function renderInventoryOnly() {
      const d = latestState;
      if (!d) return;
      const inv = d.inventory || [];
      const q = (document.getElementById('invSearch')?.value || '').trim().toLowerCase();
      const filtered = q ? inv.filter(i => i.name.toLowerCase().includes(q)) : inv;
      const totalUnits = inv.reduce((a, b) => a + b.count, 0);
      document.getElementById('invSummary').textContent = inv.length + 't · ' + totalUnits;
      const important = new Set(['diamond', 'emerald', 'ancient_debris', 'netherite_ingot', 'iron_ingot', 'gold_ingot', 'coal', 'totem_of_undying']);
      const html = filtered.length
        ? filtered.map(i => '<tr class="' + (important.has(i.name) ? 'inv-highlight' : '') + '"><td>' + escapeHtml(i.name) + '</td><td class="qty">' + i.count + '</td><td style="width:76px;text-align:right;white-space:nowrap;"><button class="small" title="Equipar en mano" onclick="equipInvItem(\\'' + escapeHtml(i.name) + '\\')">Eq</button> <button class="small danger" title="Soltar 1 stack" onclick="dropInvItem(\\'' + escapeHtml(i.name) + '\\')">Drop</button></td></tr>').join('')
        : '<tr><td colspan="3" style="color:var(--muted)">Empty</td></tr>';
      setHtmlIfChanged('invBody', html);
    }

    function toggleAlerts() {
      alertsEnabled = !alertsEnabled;
      const btn = document.getElementById('alertsBtn');
      btn.textContent = alertsEnabled ? 'Alerts: ON' : 'Alerts: OFF';
      btn.classList.toggle('active', alertsEnabled);
      if (!alertsEnabled) document.title = 'Gemini Bot · Operations Console';
    }

    function playAlertBeep(freq = 540, ms = 160) {
      if (!alertsEnabled) return;
      const now = Date.now();
      if (now - lastAlertAt < 5000) return;
      lastAlertAt = now;
      try {
        const ac = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.value = 0.08;
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start();
        setTimeout(() => { osc.stop(); ac.close(); }, ms);
      } catch (_) {}
    }

    async function ctrl(action, state, dyaw = 0, dpitch = 0) {
      await fetch('/api/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, state, dyaw, dpitch })
      });
    }

    async function saveCustomWp() {
      const el = document.getElementById('wpNameInput');
      const name = (el.value || 'casa').trim();
      if (!name) return;
      await fetch('/api/waypoint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'save', name })
      });
      el.value = '';
      refresh();
    }

    async function deleteWp(name) {
      await fetch('/api/waypoint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'delete', name })
      });
      refresh();
    }

    async function clearDangers() {
      await fetch('/api/memory/clear', { method: 'POST' });
      refresh();
    }

    const KEY_MAP = { KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right', Space: 'jump', ShiftLeft: 'sneak' };
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      if (!document.getElementById('pane-control')?.classList.contains('active')) return;
      if (KEY_MAP[e.code]) { e.preventDefault(); ctrl(KEY_MAP[e.code], true); }
    });
    window.addEventListener('keyup', (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      if (!document.getElementById('pane-control')?.classList.contains('active')) return;
      if (KEY_MAP[e.code]) { e.preventDefault(); ctrl(KEY_MAP[e.code], false); }
    });

    function drawTelemetryChart(history) {
      const c = document.getElementById('telemetryChart');
      if (!c) return;
      const ctx = c.getContext('2d');
      const W = c.width, H = c.height;
      ctx.clearRect(0, 0, W, H);
      document.getElementById('chartSamples').textContent = history.length + ' pts';
      if (history.length < 2) return;
      const maxDia = Math.max(10, ...history.map(h => h.dia || 0));

      const drawLine = (vals, maxVal, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        vals.forEach((v, i) => {
          const x = (i / (vals.length - 1)) * (W - 8) + 4;
          const y = H - 5 - (Math.min(v, maxVal) / maxVal) * (H - 10);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
      };
      drawLine(history.map(h => h.tps || 0), 20, '#22c55e');
      drawLine(history.map(h => h.dia || 0), maxDia, '#22d3ee');
    }

    function switchTab(name, btn) {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
      if (btn) btn.classList.add('active');
      const pane = document.getElementById('pane-' + name);
      if (pane) pane.classList.add('active');
      if (name === 'radar' && latestState) drawRadar(latestState);
    }

    function setFilter(lvl, btn) {
      currentFilter = lvl;
      document.querySelectorAll('.filter-group button').forEach(b => b.classList.remove('active'));
      if (btn) btn.classList.add('active');
      renderLogs();
    }

    function togglePause() {
      isPaused = !isPaused;
      const btn = document.getElementById('pauseBtn');
      btn.textContent = isPaused ? 'Resume' : 'Pause';
      btn.classList.toggle('active', isPaused);
    }

    function clearView() {
      clearedOffset = lastLogs.length;
      renderLogs();
    }

    async function sendCmd(cmd) {
      if (!cmd || !cmd.trim()) return;
      await fetch(apiUrl('/api/command'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: cmd.trim() })
      });
      refresh();
    }

    async function sendSay(msg) {
      if (!msg || !msg.trim()) return;
      await fetch(apiUrl('/api/say'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg.trim() })
      });
      refresh();
    }

    function submitForm(e) {
      e.preventDefault();
      const input = document.getElementById('cmdInput');
      const v = input.value.trim();
      if (!v) return;
      cmdHistory.push(v);
      if (cmdHistory.length > 50) cmdHistory.shift();
      cmdHistIdx = -1;
      sendCmd(v);
      input.value = '';
    }

    function submitChat(e) {
      e.preventDefault();
      const input = document.getElementById('sayInput');
      sendSay(input.value);
      input.value = '';
    }

    function escapeHtml(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function renderLogs() {
      const box = document.getElementById('logsBox');
      const query = (document.getElementById('logSearch').value || '').toLowerCase().trim();
      const visible = lastLogs.slice(clearedOffset).filter(entry => {
        if (currentFilter !== 'all' && entry.level !== currentFilter) return false;
        if (query && !entry.text.toLowerCase().includes(query)) return false;
        return true;
      });
      box.innerHTML = visible.map(e =>
        '<div class="log-line lvl-' + e.level + '"><span class="log-ts">' + escapeHtml(e.ts) + '</span><span class="log-msg">' + escapeHtml(e.text) + '</span></div>'
      ).join('') || '<div style="color:#525f70">No log entries matching filter.</div>';
      if (!isPaused) box.scrollTop = box.scrollHeight;
    }

    let mapZoom = 1.0;
    let mapPanX = 0;
    let mapPanY = 0;
    let isDraggingMap = false;
    let dragStartX = 0, dragStartY = 0, panStartX = 0, panStartY = 0;

    function adjustZoom(factor) {
      mapZoom = Math.max(0.5, Math.min(4.5, mapZoom * factor));
      document.getElementById('zoomLabel').textContent = Math.round(mapZoom * 100) + '%';
      if (latestState) drawRadar(latestState);
    }

    function resetRadarView() {
      mapZoom = 1.0;
      mapPanX = 0;
      mapPanY = 0;
      document.getElementById('zoomLabel').textContent = '100%';
      if (latestState) drawRadar(latestState);
    }

    (function initRadarInteractions() {
      const stage = document.getElementById('radarStage');
      if (!stage) return;

      // Intercepta la rueda SOLO sobre el mapa para que no haga zoom toda la página
      stage.addEventListener('wheel', (e) => {
        e.preventDefault();
        e.stopPropagation();
        adjustZoom(e.deltaY < 0 ? 1.18 : 0.85);
      }, { passive: false });

      stage.addEventListener('mousedown', (e) => {
        isDraggingMap = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        panStartX = mapPanX;
        panStartY = mapPanY;
      });
      window.addEventListener('mousemove', (e) => {
        if (isDraggingMap) {
          mapPanX = panStartX + (e.clientX - dragStartX);
          mapPanY = panStartY + (e.clientY - dragStartY);
          if (latestState) drawRadar(latestState);
          return;
        }
        if (!latestState || !document.getElementById('pane-radar').classList.contains('active')) return;
        const canvas = document.getElementById('radarCanvas');
        const rect = canvas.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
        const radar = latestState.radar || {};
        const tilePx = 10 * mapZoom;
        const cx = rect.width / 2 + mapPanX;
        const cy = rect.height / 2 + mapPanY;
        const bx = Math.round((radar.originX || 0) + (e.clientX - rect.left - cx) / tilePx);
        const bz = Math.round((radar.originZ || 0) + (e.clientY - rect.top - cy) / tilePx);
        const modeLabel = radar.caveMode ? 'CAVE' : 'SURFACE';
        document.getElementById('radarHud').textContent = modeLabel + ' · Cursor X:' + bx + ' Y:' + (radar.originY || 0) + ' Z:' + bz + ' · Double-click to walk';
      });
      window.addEventListener('mouseup', () => { isDraggingMap = false; });

      stage.addEventListener('dblclick', (e) => {
        if (!latestState || !latestState.radar) return;
        const canvas = document.getElementById('radarCanvas');
        const rect = canvas.getBoundingClientRect();
        const radar = latestState.radar;
        const tilePx = 10 * mapZoom;
        const cx = rect.width / 2 + mapPanX;
        const cy = rect.height / 2 + mapPanY;
        const bx = Math.round((radar.originX || 0) + (e.clientX - rect.left - cx) / tilePx);
        const by = radar.originY || 64;
        const bz = Math.round((radar.originZ || 0) + (e.clientY - rect.top - cy) / tilePx);
        sendCmd('ve a ' + bx + ' ' + by + ' ' + bz);
      });
    })();

    function drawRadar(d) {
      const canvas = document.getElementById('radarCanvas');
      const stage = document.getElementById('radarStage');
      if (!canvas || !stage) return;
      const rect = stage.getBoundingClientRect();
      const W = Math.max(240, Math.floor(rect.width));
      const H = Math.max(240, Math.floor(rect.height));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }

      const ctx = canvas.getContext('2d');
      const cx = W / 2 + mapPanX;
      const cy = H / 2 + mapPanY;
      const tilePx = 10 * mapZoom;

      ctx.fillStyle = '#070a0f';
      ctx.fillRect(0, 0, W, H);

      const radar = d.radar || {};

      // 1. Terreno estilo minimapa de Minecraft (bloques con sombreado de altura)
      for (const t of (radar.tiles || [])) {
        const [dx, dz, color, elev] = t;
        const px = Math.floor(cx + dx * tilePx - tilePx / 2);
        const py = Math.floor(cy + dz * tilePx - tilePx / 2);
        const sz = Math.ceil(tilePx);
        if (px + sz < 0 || py + sz < 0 || px > W || py > H) continue;
        ctx.fillStyle = color;
        ctx.fillRect(px, py, sz, sz);
        if (elev > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.09)';
          ctx.fillRect(px, py, sz, sz);
        } else if (elev < 0) {
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(px, py, sz, sz);
        }
      }

      // Cuadrícula sutil de chunks (cada 16 bloques)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      for (const r of [8, 16, 24]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r * tilePx, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 2. Trayectoria reciente
      if (radarLayers.trail && Array.isArray(radar.trail) && radar.trail.length > 1) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
        ctx.lineWidth = Math.max(1.5, tilePx * 0.18);
        ctx.beginPath();
        radar.trail.forEach((pt, idx) => {
          const x = cx + pt.dx * tilePx, y = cy + pt.dz * tilePx;
          if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      // 3. Cofres, menas y lava destacadas
      if (radarLayers.lava) {
        for (const lv of (radar.lava || [])) {
          const x = cx + lv.dx * tilePx, y = cy + lv.dz * tilePx;
          ctx.fillStyle = '#f97316';
          ctx.fillRect(x - tilePx * 0.35, y - tilePx * 0.35, tilePx * 0.7, tilePx * 0.7);
        }
      }
      if (radarLayers.chests) {
        for (const c of (radar.chests || [])) {
          const x = cx + c.dx * tilePx, y = cy + c.dz * tilePx;
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(x - tilePx * 0.35, y - tilePx * 0.35, tilePx * 0.7, tilePx * 0.7);
        }
      }
      if (radarLayers.ores) {
        for (const o of (radar.ores || [])) {
          const x = cx + o.dx * tilePx, y = cy + o.dz * tilePx;
          ctx.fillStyle = o.name.includes('diamond') ? '#22d3ee' : o.name.includes('gold') ? '#facc15' : '#cbd5e1';
          ctx.fillRect(x - tilePx * 0.32, y - tilePx * 0.32, tilePx * 0.64, tilePx * 0.64);
        }
      }

      // 4. Waypoints guardados
      for (const [wpName, wp] of Object.entries(d.waypoints || {})) {
        const dx = wp.x - (radar.originX || 0);
        const dz = wp.z - (radar.originZ || 0);
        if (Math.abs(dx) > 48 || Math.abs(dz) > 48) continue;
        const x = cx + dx * tilePx, y = cy + dz * tilePx;
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 5, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e9d5ff';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(wpName, x + 7, y + 3);
      }

      // 5. Entidades (hostiles, pasivos, ítems)
      if (radarLayers.mobs) for (const e of (d.entities || [])) {
        const x = cx + e.dx * tilePx, y = cy + e.dz * tilePx;
        ctx.fillStyle = e.kind === 'hostile' ? '#ef4444' : e.kind === 'item' ? '#67e8f9' : '#22c55e';
        ctx.beginPath();
        ctx.arc(x, y, e.kind === 'item' ? Math.max(2, tilePx * 0.22) : Math.max(3, tilePx * 0.32), 0, Math.PI * 2);
        ctx.fill();
      }

      // 6. Jugadores
      for (const p of (d.players || [])) {
        if (!p.visible) continue;
        const px = cx + p.dx * tilePx, py = cy + p.dz * tilePx;
        ctx.fillStyle = '#3b82f6';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(4.5, tilePx * 0.42), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10.5px monospace';
        ctx.fillText(p.name, px + 7, py + 3);
      }

      // 7. Bot al centro con flecha direccional
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-(radar.yaw || 0));
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#090c10';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(6, 7);
      ctx.lineTo(0, 4);
      ctx.lineTo(-6, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Brújula fija en bordes
      ctx.fillStyle = 'rgba(226,232,240,0.8)';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('N', W / 2 - 4, 14);
      ctx.fillText('S', W / 2 - 4, H - 6);
      ctx.fillText('W', 6, H / 2 + 4);
      ctx.fillText('E', W - 15, H / 2 + 4);
    }

    async function refresh() {
      try {
        const res = await fetch(apiUrl('/api/state'));
        const d = await res.json();
        latestState = d;

        const dot = document.getElementById('statusDot');
        dot.classList.toggle('online', Boolean(d.connected));
        document.getElementById('statusText').textContent = d.connected ? 'ONLINE' : 'OFFLINE';
        document.getElementById('modeTop').textContent = String(d.mode || '-').toUpperCase();
        document.getElementById('posTop').textContent = d.position || '-';
        const w = d.world || {};
        document.getElementById('timeTop').textContent = (w.isNight ? 'NIGHT' : 'DAY') + ' (' + (w.timeOfDay || 0) + ')';
        document.getElementById('tpsTop').textContent = w.tps ?? '-';
        document.getElementById('dphTop').textContent = w.diamondsPerHour ?? 0;
        document.getElementById('xpText').textContent = d.xpLevel ?? 0;

        document.getElementById('hpText').textContent = d.health + ' / 20';
        const hpBar = document.getElementById('hpBar');
        hpBar.style.width = Math.max(0, Math.min(100, d.health * 5)) + '%';
        hpBar.className = 'progress-fill fill-hp' + (d.health <= 8 ? ' low' : d.health <= 14 ? ' mid' : '');

        document.getElementById('foodText').textContent = d.food + ' / 20';
        document.getElementById('foodBar').style.width = Math.max(0, Math.min(100, d.food * 5)) + '%';

        // Durability cards
        const eq = d.equipment || [];
        setHtmlIfChanged('durGrid', eq.length
          ? eq.map(e => '<div class="dur-item"><div class="dur-head"><span>' + escapeHtml(e.slot) + '</span><strong>' + e.info.pct + '%</strong></div><div class="progress"><div class="progress-fill fill-dur' + (e.info.pct <= 15 ? ' low' : '') + '" style="width:' + e.info.pct + '%"></div></div></div>').join('')
          : '<div style="color:var(--muted);font-size:11px;grid-column:span 2">No gear durability data</div>');

        // Inventory (zero-flicker + filter)
        renderInventoryOnly();
        try { drawPovCamera(d); } catch (_) {}

        // Schematics list in BUILDER tab
        const schems = d.schematics || [];
        setHtmlIfChanged('schemBody', schems.length
          ? schems.map(f => '<tr><td>' + escapeHtml(f) + '</td><td style="text-align:right"><button class="small primary" onclick="sendCmd(\\'construye plano ' + escapeHtml(f) + '\\')">Build</button></td></tr>').join('')
          : '<tr><td colspan="2" style="color:var(--muted)">Drop .schem / .litematic files into schematics/</td></tr>');

        function drawPovCamera(d) {
          const cv = document.getElementById('povCanvas');
          if (!cv || !d || !d.pos) return;
          const ctx = cv.getContext('2d');
          const W = cv.width, H = cv.height;
          const yaw = Number(d.yaw || 0);
          const pitch = Number(d.pitch || 0);
          const isNight = Boolean(d.world && d.world.isNight);
          const horizonY = Math.max(24, Math.min(H - 24, H * 0.48 + pitch * 42));

          const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
          skyGrad.addColorStop(0, isNight ? '#060a16' : '#1b3a63');
          skyGrad.addColorStop(1, isNight ? '#111b33' : '#3a6ea5');
          ctx.fillStyle = skyGrad;
          ctx.fillRect(0, 0, W, horizonY);

          const gndGrad = ctx.createLinearGradient(0, horizonY, 0, H);
          gndGrad.addColorStop(0, isNight ? '#101812' : '#1f3322');
          gndGrad.addColorStop(1, '#0c100d');
          ctx.fillStyle = gndGrad;
          ctx.fillRect(0, horizonY, W, H - horizonY);

          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.beginPath(); ctx.moveTo(0, horizonY); ctx.lineTo(W, horizonY); ctx.stroke();

          const entities = (d.radar && Array.isArray(d.radar.entities)) ? d.radar.entities : [];
          const bx = d.pos.x, bz = d.pos.z;
          const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
          const rx = Math.cos(yaw), rz = -Math.sin(yaw);
          const fov = Math.PI * 0.55;

          for (const e of entities) {
            const dx = (e.x ?? 0) - bx;
            const dz = (e.z ?? 0) - bz;
            const fwd = dx * fx + dz * fz;
            if (fwd <= 0.6 || fwd > 42) continue;
            const side = dx * rx + dz * rz;
            const angle = Math.atan2(side, fwd);
            if (Math.abs(angle) > fov / 2) continue;
            const sx = W / 2 + (angle / (fov / 2)) * (W * 0.48);
            const size = Math.max(4, Math.min(34, 140 / fwd));
            const sy = horizonY + Math.max(-20, Math.min(45, 22 / fwd));
            ctx.fillStyle = e.kind === 'hostile' ? '#ef4444' : e.kind === 'player' ? '#38bdf8' : '#facc15';
            ctx.fillRect(sx - size / 3, sy - size, (size * 2) / 3, size);
            ctx.fillStyle = '#e5e7eb';
            ctx.font = '10px monospace';
            ctx.fillText(e.name || e.kind || '', sx - 16, sy - size - 3);
          }

          ctx.strokeStyle = 'rgba(255,255,255,0.55)';
          ctx.beginPath();
          ctx.moveTo(W / 2 - 6, H / 2); ctx.lineTo(W / 2 + 6, H / 2);
          ctx.moveTo(W / 2, H / 2 - 6); ctx.lineTo(W / 2, H / 2 + 6);
          ctx.stroke();

          const hud = document.getElementById('povHud');
          if (hud) hud.textContent = 'Yaw ' + Math.round((yaw * 180) / Math.PI) + '° · Entidades: ' + entities.length;
        }

        // Live Activity & Construction progress (always visible)
        const bp = d.buildProgress || {};
        const sb = d.savedBuild || null;
        const lastLogObj = (d.logs && d.logs.length) ? d.logs[d.logs.length - 1] : null;
        const lastLogText = lastLogObj ? (typeof lastLogObj === 'string' ? lastLogObj : (lastLogObj.text || '')) : '';
        if (bp.active && bp.total > 0) {
          document.getElementById('buildTitle').textContent = (bp.type || 'build').toUpperCase() + ' · ' + (bp.block || '');
          document.getElementById('buildPct').textContent = (bp.pct || 0) + '%';
          document.getElementById('buildBar').style.width = (bp.pct || 0) + '%';
          document.getElementById('buildMeta').textContent = (bp.phase || 'Building') + ' · ' + (bp.placed || 0) + '/' + bp.total;
        } else if (sb) {
          document.getElementById('buildTitle').textContent = (sb.type || 'build').toUpperCase() + ' (Saved)';
          document.getElementById('buildPct').textContent = String(d.mode || 'IDLE').toUpperCase();
          document.getElementById('buildBar').style.width = '0%';
          document.getElementById('buildMeta').textContent = (lastLogText || 'Ready to resume').slice(0, 80);
        } else {
          document.getElementById('buildTitle').textContent = 'MODE: ' + String(d.mode || 'GUARD').toUpperCase();
          document.getElementById('buildPct').textContent = d.connected ? 'LIVE' : 'OFF';
          document.getElementById('buildBar').style.width = '0%';
          document.getElementById('buildMeta').textContent = (lastLogText || 'Waiting for command...').slice(0, 80);
        }

        // Mission Queue
        const qList = d.queue || [];
        setHtmlIfChanged('queueBody', qList.length
          ? qList.map((q, idx) => '<tr><td><span style="color:var(--muted)">#' + (idx + 1) + '</span> ' + escapeHtml(q.command) + '</td><td style="width:36px;text-align:right"><button class="small danger" onclick="queueOp(\\'remove\\',' + idx + ')">x</button></td></tr>').join('')
          : '<tr><td style="color:var(--muted)">Queue empty</td></tr>');

        // Memory (opcional si existe elemento)
        const memEl = document.getElementById('memBox');
        if (memEl) memEl.textContent = (d.memorySummary || 'No memory yet.').split(' | ').join('\\n');

        // Players
        const players = d.players || [];
        document.getElementById('playersCount').textContent = players.length + ' online';
        setHtmlIfChanged('playersBody', players.length
          ? players.map(p => '<tr><td>' + escapeHtml(p.name) + '</td><td>' + p.ping + 'ms</td><td>' + (p.dist !== null ? p.dist + 'm' : '-') + '</td><td>' + escapeHtml(p.coords) + '</td><td><button class="small" onclick="sendCmd(\\'sigueme\\')">Follow</button> <button class="small danger" onclick="sendCmd(\\'ataca a ' + escapeHtml(p.name) + '\\')">PvP</button></td></tr>').join('')
          : '<tr><td colspan="5" style="color:var(--muted)">No other players online</td></tr>');

        // Entities
        const entities = d.entities || [];
        document.getElementById('entitiesCount').textContent = entities.length + ' nearby';
        setHtmlIfChanged('entitiesBody', entities.length
          ? entities.map(e => '<tr><td><span class="tag tag-' + e.kind + '">' + e.kind.toUpperCase() + '</span></td><td>' + escapeHtml(e.name) + '</td><td>' + e.dist + 'm</td><td>' + escapeHtml(e.coords) + '</td></tr>').join('')
          : '<tr><td colspan="4" style="color:var(--muted)">No entities nearby</td></tr>');

        // World & Waypoints
        document.getElementById('wCycle').textContent = (w.isNight ? 'Night' : 'Day') + ' · ' + (w.timeOfDay || 0);
        document.getElementById('wWeather').textContent = w.weather || '-';
        document.getElementById('wLight').textContent = (w.light ?? '-') + ' · ' + (d.dimension || '-');
        document.getElementById('wDia').textContent = (w.sessionDiamonds || 0) + ' (' + (w.diamondsPerHour || 0) + '/hr)';

        const wps = Object.entries(d.waypoints || {});
        setHtmlIfChanged('wpBody', wps.length
          ? wps.map(([k, v]) => '<tr><td>' + escapeHtml(k) + '</td><td>' + v.x + ', ' + v.y + ', ' + v.z + '</td><td>' + escapeHtml(v.dimension || 'overworld') + '</td><td><button class="small" onclick="sendCmd(\\'ve a ' + escapeHtml(k) + '\\')">Go</button> <button class="small danger" onclick="deleteWp(\\'' + escapeHtml(k) + '\\')">Del</button></td></tr>').join('')
          : '<tr><td colspan="4" style="color:var(--muted)">No waypoints saved</td></tr>');

        drawTelemetryChart(w.history || []);

        if (alertsEnabled) {
          if (!d.connected) {
            document.title = '[OFFLINE] Gemini Bot';
            playAlertBeep(320, 200);
          } else if (d.health <= 8) {
            document.title = '[LOW HP ' + d.health + '/20] Gemini Bot';
            playAlertBeep(680, 180);
          } else {
            document.title = 'Gemini Bot · Operations Console';
          }
        }

        // Server Chat
        const chat = d.chat || [];
        const chatEl = document.getElementById('chatFeed');
        chatEl.innerHTML = chat.length
          ? chat.map(c => '<div><span style="color:#525f70">[' + escapeHtml(c.ts) + ']</span> <strong style="color:#38bdf8">&lt;' + escapeHtml(c.sender) + '&gt;</strong> ' + escapeHtml(c.text) + '</div>').join('')
          : '<div style="color:var(--muted)">No chat messages yet.</div>';
        chatEl.scrollTop = chatEl.scrollHeight;

        // Brain / Lifelong Learning & Live Analytics
        const lr = d.learning || {};
        const curr = lr.curriculumLive || { progressPct: 0, tiers: [], nextGoal: null };
        const tun = lr.tuning || { bestBlocksPerMin: 0, placeDelayMs: 22 };
        const st = lr.stats || { tasksCompleted: 0, tasksFailed: 0, deaths: 0 };
        const totalTasks = (st.tasksCompleted || 0) + (st.tasksFailed || 0);
        const successPct = totalTasks > 0 ? Math.round((st.tasksCompleted / totalTasks) * 100) : 100;
        document.getElementById('bProg').textContent = (curr.progressPct || 0) + '%';
        document.getElementById('bSpeed').textContent = (tun.bestBlocksPerMin || 0) + ' blq/m · ' + (tun.placeDelayMs || 22) + 'ms';
        document.getElementById('bSuccess').textContent = successPct + '% (' + (st.tasksCompleted || 0) + ') · ' + (st.deaths || 0) + 'D';
        document.getElementById('bGoal').textContent = (curr.nextGoal ? curr.nextGoal.title : 'Done') + ' · ' + (lr.dangerZones || []).length + ' dz';

        const lessonsArr = lr.lessons || [];
        setHtmlIfChanged('bCurrBody', (curr.tiers || []).length
          ? curr.tiers.map(t => '<tr><td>T' + t.tier + '</td><td><strong>' + escapeHtml(t.title) + '</strong><div style="color:var(--muted);font-size:10px">' + escapeHtml(t.desc) + '</div></td><td>' + (t.done ? '<span class="tag tag-passive">DONE</span>' : (curr.nextGoal && curr.nextGoal.id === t.id ? '<span class="tag tag-player">ACTIVE</span>' : '<span style="color:var(--muted)">LOCKED</span>')) + '</td></tr>').join('')
          : '<tr><td colspan="3" style="color:var(--muted)">Loading curriculum...</td></tr>');

        const yEntries = Object.entries(lr.yLayerStats || {}).map(([ore, layers]) => {
          let bestY = '-', maxOres = 0;
          for (const [yK, v] of Object.entries(layers || {})) {
            if ((v.ores || 0) > maxOres) { maxOres = v.ores; bestY = yK; }
          }
          return { ore, bestY, maxOres };
        }).filter(r => r.maxOres > 0);
        setHtmlIfChanged('bYLayerBody', yEntries.length
          ? yEntries.map(r => '<tr><td>' + escapeHtml(r.ore) + '</td><td><span class="tag tag-player">Y=' + escapeHtml(r.bestY) + '</span></td><td>' + r.maxOres + '</td></tr>').join('')
          : '<tr><td colspan="3" style="color:var(--muted)">Mining data collecting...</td></tr>');

        setHtmlIfChanged('bLessonsBody', lessonsArr.length
          ? lessonsArr.map((l, idx) => '<tr><td>' + escapeHtml(l.text) + '</td><td style="width:42px;text-align:right"><button class="small danger" onclick="learningOp(\\'delete_lesson\\',' + idx + ')">Del</button></td></tr>').reverse().join('')
          : '<tr><td style="color:var(--muted)">No lessons learned yet.</td></tr>');

        const skillEntries = Object.entries(lr.skills || {});
        setHtmlIfChanged('bSkillsBody', skillEntries.length
          ? skillEntries.map(([sk, v]) => {
              const tot = (v.success || 0) + (v.fail || 0);
              const pct = tot > 0 ? Math.round((v.success / tot) * 100) : 0;
              return '<tr><td>' + escapeHtml(sk) + '</td><td><span class="tag ' + (pct >= 70 ? 'tag-passive' : 'tag-hostile') + '">' + pct + '% (' + (v.success || 0) + '/' + tot + ')</span></td><td>' + Math.round((v.avgMs || 0) / 1000) + 's</td></tr>';
            }).join('')
          : '<tr><td colspan="3" style="color:var(--muted)">No skill stats yet.</td></tr>');

        const combatEntries = Object.entries(lr.combatStats || {});
        setHtmlIfChanged('bCombatBody', combatEntries.length
          ? combatEntries.map(([mob, st]) => '<tr><td>' + escapeHtml(mob) + '</td><td><span class="tag tag-player">' + escapeHtml(st.bestTactic || 'melee') + '</span></td><td>' + (st.kills || 0) + '/' + (st.deaths || 0) + '</td></tr>').join('')
          : '<tr><td colspan="3" style="color:var(--muted)">No combat data yet.</td></tr>');

        if (!isPaused) {
          if (Array.isArray(d.logs) && d.logs.length < clearedOffset) clearedOffset = 0;
          lastLogs = Array.isArray(d.logs) ? d.logs : [];
          renderLogs();
        }

        if (document.getElementById('pane-radar').classList.contains('active')) {
          drawRadar(d);
        }
      } catch (_) {}
    }

    async function queueOp(op, index, command) {
      await fetch(apiUrl('/api/queue'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op, index, command })
      });
      setTimeout(refresh, 300);
    }

    function addQueueCmd() {
      const inp = document.getElementById('queueInput');
      const v = inp.value.trim();
      if (!v) return;
      inp.value = '';
      queueOp('add', null, v);
    }

    async function equipInvItem(name) {
      await fetch(apiUrl('/api/inventory/equip'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      setTimeout(refresh, 300);
    }

    async function dropJunk() {
      await fetch(apiUrl('/api/inventory/drop-junk'), { method: 'POST' });
      setTimeout(refresh, 400);
    }

    // Historial de comandos con flechas Arriba/Abajo en la consola
    document.getElementById('cmdInput').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' && cmdHistory.length) {
        e.preventDefault();
        if (cmdHistIdx < cmdHistory.length - 1) cmdHistIdx++;
        e.target.value = cmdHistory[cmdHistory.length - 1 - cmdHistIdx] || '';
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (cmdHistIdx > 0) {
          cmdHistIdx--;
          e.target.value = cmdHistory[cmdHistory.length - 1 - cmdHistIdx] || '';
        } else {
          cmdHistIdx = -1;
          e.target.value = '';
        }
      }
    });

    async function dropInvItem(name) {
      await fetch(apiUrl('/api/inventory/drop'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      setTimeout(refresh, 350);
    }

    async function learningOp(op, index) {
      await fetch(apiUrl('/api/learning'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op, index })
      });
      setTimeout(refresh, 400);
    }

    const SQUAD_PORTS = [
      { label: 'Gemini', port: 3000 },
      { label: 'Atlas', port: 3001 },
      { label: 'Nova', port: 3002 }
    ];

    async function broadcastSquad(cmd) {
      const clean = String(cmd || '').trim();
      if (!clean) return;
      await Promise.allSettled(SQUAD_PORTS.map(m =>
        fetch('http://127.0.0.1:' + m.port + '/api/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: clean })
        })
      ));
      setTimeout(refreshSquad, 400);
    }

    function sendSquadCmd() {
      const inp = document.getElementById('squadCmdInput');
      const v = inp.value.trim();
      if (!v) return;
      inp.value = '';
      broadcastSquad(v);
    }

    async function sendOneSquad(port, cmd) {
      try {
        await fetch('http://127.0.0.1:' + port + '/api/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: cmd })
        });
      } catch (_) {}
      setTimeout(refreshSquad, 350);
    }

    async function refreshSquad() {
      const pane = document.getElementById('pane-squad');
      if (!pane || !pane.classList.contains('active')) return;
      const results = await Promise.all(SQUAD_PORTS.map(async (m) => {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 900);
          const r = await fetch('http://127.0.0.1:' + m.port + '/api/state', { signal: ctrl.signal });
          clearTimeout(t);
          const data = await r.json();
          return { ...m, online: Boolean(data.connected), data };
        } catch (_) {
          return { ...m, online: false, data: null };
        }
      }));

      const html = results.map(r => {
        const d = r.data || {};
        const name = d.username || r.label;
        const bp = d.buildProgress || {};
        const inv = d.inventory || [];
        const totalItems = inv.reduce((a, b) => a + b.count, 0);
        const w = d.world || {};
        const hp = d.health ?? 0;
        const food = d.food ?? 0;
        const cobbleCount = inv.filter(i => i.name === 'cobblestone' || i.name === 'cobbled_deepslate').reduce((a, b) => a + b.count, 0);
        const recentLogs = (d.logs || []).slice(-4).map(l => {
          const txt = typeof l === 'string' ? l : ((l.ts ? '[' + l.ts + '] ' : '') + (l.text || ''));
          return '<div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#cbd5e1;" title="' + escapeHtml(txt) + '">' + escapeHtml(txt) + '</div>';
        }).join('');
        return '<div class="sub-box" style="padding:10px;gap:6px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<div style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:13px;cursor:pointer;" onclick="switchActiveBot(' + r.port + ',\\'' + escapeHtml(name) + '\\')">' +
              '<span class="brand-dot ' + (r.online ? 'online' : '') + '"></span>' + escapeHtml(name) +
            '</div>' +
            '<span class="tag ' + (r.online ? 'tag-passive' : 'tag-hostile') + '">' + (r.online ? String(d.mode || 'GUARD').toUpperCase() : 'OFFLINE') + '</span>' +
          '</div>' +
          (r.online
            ? '<div style="font-family:var(--mono);font-size:10.5px;color:var(--muted);">Pos: <strong style="color:var(--text)">' + escapeHtml(d.position || '-') + '</strong></div>' +
              '<div class="stat-label"><span>HP ' + hp + '/20</span><span>FOOD ' + food + '/20</span></div>' +
              '<div class="progress"><div class="progress-fill fill-hp' + (hp <= 8 ? ' low' : hp <= 14 ? ' mid' : '') + '" style="width:' + Math.min(100, hp * 5) + '%"></div></div>' +
              '<div style="font-family:var(--mono);font-size:10.5px;color:var(--muted);display:flex;justify-content:space-between;"><span>Stone: <strong style="color:var(--text)">' + cobbleCount + '</strong></span><span>Inv: ' + inv.length + 't (' + totalItems + ')</span></div>' +
              (bp.active ? '<div style="font-family:var(--mono);font-size:10.5px;color:var(--cyan);">' + escapeHtml(bp.phase || bp.type || '') + ' · ' + (bp.pct || 0) + '% (' + (bp.placed || 0) + '/' + (bp.total || 0) + ')</div>' : '') +
              '<div style="background:#06080b;border:1px solid var(--border);border-radius:4px;padding:5px 6px;font-family:var(--mono);font-size:9.5px;line-height:1.45;">' + (recentLogs || '<span style="color:var(--muted)">Sin actividad reciente</span>') + '</div>' +
              '<div style="display:flex;gap:4px;margin-top:4px;flex-wrap:wrap;">' +
                '<button class="small primary" onclick="switchActiveBot(' + r.port + ',\\'' + escapeHtml(name) + '\\')">Inspect Here</button>' +
                '<button class="small" onclick="sendOneSquad(' + r.port + ',\\'sigue construyendo la casa\\')">Build</button>' +
                '<button class="small" onclick="sendOneSquad(' + r.port + ',\\'ve a casa\\')">Home</button>' +
                '<button class="small danger" onclick="sendOneSquad(' + r.port + ',\\'para\\')">Stop</button>' +
              '</div>'
            : '<div style="color:var(--muted);font-size:11px;padding:12px 0;">Not running on port ' + r.port + '. Start with <code>.\\\\start-team.ps1</code></div>') +
        '</div>';
      }).join('');
      setHtmlIfChanged('squadGrid', html);
    }

    refresh();
    setInterval(refresh, 1200);
    setInterval(refreshSquad, 1500);
  </script>
</body>
</html>`
}

function startDashboardServer({ port = 3000, getState, onCommand, onSay, onControl, onWaypoint, onClearMemory, onLearning, onDropItem, onEquipItem, onDropJunk, onQueue }) {
  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(renderHtml())
      return
    }

    if (req.method === 'GET' && req.url === '/api/state') {
      const state = typeof getState === 'function' ? getState() : {}
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ...state, logs: logBuffer }))
      return
    }

    if (req.method === 'POST' && ['/api/command', '/api/say', '/api/control', '/api/waypoint', '/api/memory/clear', '/api/learning', '/api/inventory/drop', '/api/inventory/equip', '/api/inventory/drop-junk', '/api/queue'].includes(req.url)) {
      let body = ''
      req.on('data', (chunk) => { body += chunk.toString() })
      req.on('end', () => {
        try {
          const parsed = body ? JSON.parse(body) : {}
          if (req.url === '/api/command') {
            const cmd = String(parsed.command || '').trim()
            if (cmd && typeof onCommand === 'function') {
              pushLog(`[PanelWeb] Command: ${cmd}`)
              onCommand(cmd)
            }
          } else if (req.url === '/api/say') {
            const msg = String(parsed.message || '').trim()
            if (msg && typeof onSay === 'function') onSay(msg)
          } else if (req.url === '/api/control') {
            if (typeof onControl === 'function') onControl(parsed)
          } else if (req.url === '/api/waypoint') {
            if (typeof onWaypoint === 'function') onWaypoint(parsed)
          } else if (req.url === '/api/memory/clear') {
            if (typeof onClearMemory === 'function') onClearMemory()
          } else if (req.url === '/api/learning') {
            if (typeof onLearning === 'function') Promise.resolve(onLearning(parsed)).catch(() => {})
          } else if (req.url === '/api/inventory/drop') {
            if (typeof onDropItem === 'function') Promise.resolve(onDropItem(parsed)).catch(() => {})
          } else if (req.url === '/api/inventory/equip') {
            if (typeof onEquipItem === 'function') Promise.resolve(onEquipItem(parsed)).catch(() => {})
          } else if (req.url === '/api/inventory/drop-junk') {
            if (typeof onDropJunk === 'function') Promise.resolve(onDropJunk()).catch(() => {})
          } else if (req.url === '/api/queue') {
            if (typeof onQueue === 'function') Promise.resolve(onQueue(parsed)).catch(() => {})
          }
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true }))
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: err.message }))
        }
      })
      return
    }

    res.writeHead(404)
    res.end('Not Found')
  })

  server.on('error', (err) => {
    console.error(`[PanelWeb] No se pudo abrir el puerto ${port}: ${err.message}`)
  })

  const listenHost = process.env.DASHBOARD_HOST || '0.0.0.0'
  server.listen(port, listenHost, () => {
    console.log(`[PanelWeb] Dashboard en vivo disponible en http://127.0.0.1:${port}`)
  })

  return { server, pushLog }
}

module.exports = { startDashboardServer, pushLog }
