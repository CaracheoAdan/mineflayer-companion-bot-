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
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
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
      grid-template-columns: 268px 1fr 245px;
      gap: 10px;
      overflow: hidden;
    }
    @media (max-width: 1040px) {
      body { height: auto; overflow: auto; }
      .container { grid-template-columns: 1fr; overflow: visible; }
      .tab-pane { min-height: 360px; }
    }
    .col { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; }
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
    .tabs { display: flex; gap: 4px; padding: 6px 10px; background: var(--surface-2); border-bottom: 1px solid var(--border); flex-shrink: 0; }
    .tab-btn { background: transparent; border: 1px solid transparent; color: var(--muted); padding: 4px 10px; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; }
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
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <span id="statusDot" class="brand-dot"></span>
      <span>GEMINI BOT</span>
      <span style="color:var(--muted);font-weight:400;font-size:11px;">Operations Console</span>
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
    <section class="col">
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

      <div class="card">
        <div class="card-header"><span class="card-title">Quick Commands</span></div>
        <div class="card-body">
          <div class="actions-grid">
            <button class="primary" onclick="sendCmd('mina 32 diamantes')">Mine 32 Dia</button>
            <button onclick="sendCmd('mina 32 hierro')">Mine 32 Iron</button>
            <button onclick="sendCmd('mina 32 carbon')">Mine 32 Coal</button>
            <button onclick="sendCmd('ordena los cofres por tipo de items')">Sort Chests</button>
            <button onclick="sendCmd('guarda todo lo de tu inventario en los cofres')">Deposit All</button>
            <button onclick="sendCmd('cultiva')">Farm Crops</button>
            <button onclick="sendCmd('encanta')">Enchant Gear</button>
            <button onclick="sendCmd('juega solo')">Auto Play</button>
            <button onclick="sendCmd('guardaespaldas')">Bodyguard</button>
            <button onclick="sendCmd('ve a casa')">Go Home</button>
            <button class="danger" onclick="sendCmd('para')">Stop Task</button>
          </div>
        </div>
      </div>

      <div id="buildCard" class="card" style="display:none;">
        <div class="card-header">
          <span class="card-title">Live Construction</span>
          <button class="small danger" onclick="sendCmd('para')">Cancel</button>
        </div>
        <div class="card-body">
          <div class="stat-label"><span id="buildTitle">-</span><strong id="buildPct">0%</strong></div>
          <div class="progress" style="margin-bottom:5px;"><div id="buildBar" class="progress-fill fill-dur" style="width:0%"></div></div>
          <div id="buildMeta" style="font-family:var(--mono);font-size:10.5px;color:var(--muted);">-</div>
        </div>
      </div>

      <div class="card grow">
        <div class="card-header">
          <span class="card-title">Memory &amp; Lessons</span>
          <button class="small" onclick="clearDangers()">Clear Dangers</button>
        </div>
        <div class="card-body"><div id="memBox" class="mem-box">Loading...</div></div>
      </div>
    </section>

    <section class="col">
      <div class="card grow">
        <div class="tabs">
          <button class="tab-btn active" onclick="switchTab('console', this)">CONSOLE</button>
          <button class="tab-btn" onclick="switchTab('radar', this)">MINIMAP</button>
          <button class="tab-btn" onclick="switchTab('entities', this)">PLAYERS &amp; MOBS</button>
          <button class="tab-btn" onclick="switchTab('world', this)">WORLD &amp; CHAT</button>
          <button class="tab-btn" onclick="switchTab('brain', this)">BRAIN</button>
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
              <div style="display:flex;gap:4px;align-items:center;">
                <span id="zoomLabel" style="font-family:var(--mono);font-size:10.5px;color:var(--muted);margin-right:4px;">100%</span>
                <button class="small" onclick="adjustZoom(1.25)">+</button>
                <button class="small" onclick="adjustZoom(0.8)">-</button>
                <button class="small" onclick="resetRadarView()">Center</button>
              </div>
            </div>
            <div id="radarStage" class="radar-stage">
              <canvas id="radarCanvas"></canvas>
              <div id="radarHud" class="radar-hud">Scroll: zoom map · Drag: pan · Double-click: walk to coords</div>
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

        <div id="pane-brain" class="tab-pane">
          <div class="world-grid">
            <div class="w-stat"><div class="w-k">Curriculum</div><div id="bProg" class="w-v">0%</div></div>
            <div class="w-stat"><div class="w-k">Active Goal</div><div id="bGoal" class="w-v">-</div></div>
            <div class="w-stat"><div class="w-k">Lessons</div><div id="bLessonsCount" class="w-v">0</div></div>
            <div class="w-stat"><div class="w-k">Danger Zones</div><div id="bDangerCount" class="w-v">0</div></div>
          </div>
          <div style="display:flex;gap:6px;padding:6px 10px;border-bottom:1px solid var(--border);background:var(--surface-2);flex-wrap:wrap;">
            <button class="small primary" onclick="sendCmd('aprende solo')">Start Auto-Learn Mode</button>
            <button class="small" onclick="learningOp('reflect')">Reflect Now</button>
            <button class="small danger" onclick="learningOp('clear_dangers')">Clear Danger Zones</button>
          </div>
          <div class="split-pane">
            <div class="sub-box">
              <div class="sub-head"><span>Voyager Curriculum Tree</span></div>
              <div class="sub-body">
                <table class="data-table">
                  <thead><tr><th>Tier</th><th>Milestone</th><th>Status</th></tr></thead>
                  <tbody id="bCurrBody"></tbody>
                </table>
              </div>
            </div>
            <div class="sub-box">
              <div class="sub-head"><span>Learned Rules &amp; Adaptive Tactics</span></div>
              <div class="sub-body">
                <div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin-bottom:4px;">Rules &amp; Reflections</div>
                <table class="data-table" style="margin-bottom:10px;">
                  <tbody id="bLessonsBody"></tbody>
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
          <span id="invSummary" style="font-family:var(--mono);font-size:10.5px;color:var(--muted);">0 types</span>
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
    let currentFilter = 'all';
    let isPaused = false;
    let alertsEnabled = true;
    let lastAlertAt = 0;
    let clearedOffset = 0;
    let lastLogs = [];
    let latestState = null;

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
      await fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: cmd.trim() })
      });
      refresh();
    }

    async function sendSay(msg) {
      if (!msg || !msg.trim()) return;
      await fetch('/api/say', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg.trim() })
      });
      refresh();
    }

    function submitForm(e) {
      e.preventDefault();
      const input = document.getElementById('cmdInput');
      sendCmd(input.value);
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
      if (Array.isArray(radar.trail) && radar.trail.length > 1) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
        ctx.lineWidth = Math.max(1.5, tilePx * 0.18);
        ctx.beginPath();
        radar.trail.forEach((pt, idx) => {
          const x = cx + pt.dx * tilePx, y = cy + pt.dz * tilePx;
          if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      // 3. Cofres y menas destacadas
      for (const c of (radar.chests || [])) {
        const x = cx + c.dx * tilePx, y = cy + c.dz * tilePx;
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(x - tilePx * 0.35, y - tilePx * 0.35, tilePx * 0.7, tilePx * 0.7);
      }
      for (const o of (radar.ores || [])) {
        const x = cx + o.dx * tilePx, y = cy + o.dz * tilePx;
        ctx.fillStyle = o.name.includes('diamond') ? '#22d3ee' : o.name.includes('gold') ? '#facc15' : '#cbd5e1';
        ctx.fillRect(x - tilePx * 0.32, y - tilePx * 0.32, tilePx * 0.64, tilePx * 0.64);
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
      for (const e of (d.entities || [])) {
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
        const res = await fetch('/api/state');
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
        document.getElementById('durGrid').innerHTML = eq.length
          ? eq.map(e => '<div class="dur-item"><div class="dur-head"><span>' + escapeHtml(e.slot) + '</span><strong>' + e.info.pct + '%</strong></div><div class="progress"><div class="progress-fill fill-dur' + (e.info.pct <= 15 ? ' low' : '') + '" style="width:' + e.info.pct + '%"></div></div></div>').join('')
          : '<div style="color:var(--muted);font-size:11px;grid-column:span 2">No gear durability data</div>';

        // Inventory
        const inv = d.inventory || [];
        const totalUnits = inv.reduce((a, b) => a + b.count, 0);
        document.getElementById('invSummary').textContent = inv.length + ' types · ' + totalUnits;
        const important = new Set(['diamond', 'emerald', 'ancient_debris', 'netherite_ingot', 'iron_ingot', 'gold_ingot', 'coal', 'totem_of_undying']);
        document.getElementById('invBody').innerHTML = inv.length
          ? inv.map(i => '<tr class="' + (important.has(i.name) ? 'inv-highlight' : '') + '"><td>' + escapeHtml(i.name) + '</td><td class="qty">' + i.count + '</td><td style="width:42px;text-align:right"><button class="small danger" title="Soltar 1 stack" onclick="dropInvItem(\\'' + escapeHtml(i.name) + '\\')">Drop</button></td></tr>').join('')
          : '<tr><td colspan="3" style="color:var(--muted)">Empty</td></tr>';

        // Live Construction progress
        const bp = d.buildProgress || {};
        const buildCard = document.getElementById('buildCard');
        if (bp.active && bp.total > 0) {
          buildCard.style.display = 'flex';
          document.getElementById('buildTitle').textContent = (bp.type || 'build').toUpperCase() + ' · ' + (bp.block || '');
          document.getElementById('buildPct').textContent = (bp.pct || 0) + '%';
          document.getElementById('buildBar').style.width = (bp.pct || 0) + '%';
          document.getElementById('buildMeta').textContent = (bp.placed || 0) + ' / ' + bp.total + ' blocks · Layer Y=' + (bp.currentY ?? '-');
        } else {
          buildCard.style.display = 'none';
        }

        // Memory
        document.getElementById('memBox').textContent = (d.memorySummary || 'No memory yet.').split(' | ').join('\\n');

        // Players
        const players = d.players || [];
        document.getElementById('playersCount').textContent = players.length + ' online';
        document.getElementById('playersBody').innerHTML = players.length
          ? players.map(p => '<tr><td>' + escapeHtml(p.name) + '</td><td>' + p.ping + 'ms</td><td>' + (p.dist !== null ? p.dist + 'm' : '-') + '</td><td>' + escapeHtml(p.coords) + '</td><td><button class="small" onclick="sendCmd(\\'sigueme\\')">Follow</button> <button class="small danger" onclick="sendCmd(\\'ataca a ' + escapeHtml(p.name) + '\\')">PvP</button></td></tr>').join('')
          : '<tr><td colspan="5" style="color:var(--muted)">No other players online</td></tr>';

        // Entities
        const entities = d.entities || [];
        document.getElementById('entitiesCount').textContent = entities.length + ' nearby';
        document.getElementById('entitiesBody').innerHTML = entities.length
          ? entities.map(e => '<tr><td><span class="tag tag-' + e.kind + '">' + e.kind.toUpperCase() + '</span></td><td>' + escapeHtml(e.name) + '</td><td>' + e.dist + 'm</td><td>' + escapeHtml(e.coords) + '</td></tr>').join('')
          : '<tr><td colspan="4" style="color:var(--muted)">No entities nearby</td></tr>';

        // World & Waypoints
        document.getElementById('wCycle').textContent = (w.isNight ? 'Night' : 'Day') + ' · ' + (w.timeOfDay || 0);
        document.getElementById('wWeather').textContent = w.weather || '-';
        document.getElementById('wLight').textContent = (w.light ?? '-') + ' · ' + (d.dimension || '-');
        document.getElementById('wDia').textContent = (w.sessionDiamonds || 0) + ' (' + (w.diamondsPerHour || 0) + '/hr)';

        const wps = Object.entries(d.waypoints || {});
        document.getElementById('wpBody').innerHTML = wps.length
          ? wps.map(([k, v]) => '<tr><td>' + escapeHtml(k) + '</td><td>' + v.x + ', ' + v.y + ', ' + v.z + '</td><td>' + escapeHtml(v.dimension || 'overworld') + '</td><td><button class="small" onclick="sendCmd(\\'ve a ' + escapeHtml(k) + '\\')">Go</button> <button class="small danger" onclick="deleteWp(\\'' + escapeHtml(k) + '\\')">Del</button></td></tr>').join('')
          : '<tr><td colspan="4" style="color:var(--muted)">No waypoints saved</td></tr>';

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

        // Brain / Lifelong Learning
        const lr = d.learning || {};
        const curr = lr.curriculumLive || { progressPct: 0, tiers: [], nextGoal: null };
        document.getElementById('bProg').textContent = (curr.progressPct || 0) + '%';
        document.getElementById('bGoal').textContent = curr.nextGoal ? curr.nextGoal.title : 'Complete';
        const lessonsArr = lr.lessons || [];
        document.getElementById('bLessonsCount').textContent = lessonsArr.length;
        document.getElementById('bDangerCount').textContent = (lr.dangerZones || []).length;

        document.getElementById('bCurrBody').innerHTML = (curr.tiers || []).length
          ? curr.tiers.map(t => '<tr><td>T' + t.tier + '</td><td><strong>' + escapeHtml(t.title) + '</strong><div style="color:var(--muted);font-size:10px">' + escapeHtml(t.desc) + '</div></td><td>' + (t.done ? '<span class="tag tag-passive">DONE</span>' : (curr.nextGoal && curr.nextGoal.id === t.id ? '<span class="tag tag-player">ACTIVE</span>' : '<span style="color:var(--muted)">LOCKED</span>')) + '</td></tr>').join('')
          : '<tr><td colspan="3" style="color:var(--muted)">Loading curriculum...</td></tr>';

        document.getElementById('bLessonsBody').innerHTML = lessonsArr.length
          ? lessonsArr.map((l, idx) => '<tr><td>' + escapeHtml(l.text) + '</td><td style="width:42px;text-align:right"><button class="small danger" onclick="learningOp(\\'delete_lesson\\',' + idx + ')">Del</button></td></tr>').reverse().join('')
          : '<tr><td style="color:var(--muted)">No lessons learned yet.</td></tr>';

        const combatEntries = Object.entries(lr.combatStats || {});
        document.getElementById('bCombatBody').innerHTML = combatEntries.length
          ? combatEntries.map(([mob, st]) => '<tr><td>' + escapeHtml(mob) + '</td><td><span class="tag tag-player">' + escapeHtml(st.bestTactic || 'melee') + '</span></td><td>' + (st.kills || 0) + '/' + (st.deaths || 0) + '</td></tr>').join('')
          : '<tr><td colspan="3" style="color:var(--muted)">No combat data yet.</td></tr>';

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

    async function dropInvItem(name) {
      await fetch('/api/inventory/drop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      setTimeout(refresh, 350);
    }

    async function learningOp(op, index) {
      await fetch('/api/learning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op, index })
      });
      setTimeout(refresh, 400);
    }

    refresh();
    setInterval(refresh, 1200);
  </script>
</body>
</html>`
}

function startDashboardServer({ port = 3000, getState, onCommand, onSay, onControl, onWaypoint, onClearMemory, onLearning, onDropItem }) {
  const server = http.createServer((req, res) => {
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

    if (req.method === 'POST' && ['/api/command', '/api/say', '/api/control', '/api/waypoint', '/api/memory/clear', '/api/learning', '/api/inventory/drop'].includes(req.url)) {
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

  server.listen(port, '127.0.0.1', () => {
    console.log(`[PanelWeb] Dashboard en vivo disponible en http://127.0.0.1:${port}`)
  })

  return { server, pushLog }
}

module.exports = { startDashboardServer, pushLog }
