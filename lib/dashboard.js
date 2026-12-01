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
  logBuffer.push({
    ts,
    level: classifyLog(text),
    text
  })
  if (logBuffer.length > MAX_LOGS) logBuffer.shift()
}

function renderHtml() {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Gemini Bot · Control Console</title>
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
      --purple: #a78bfa;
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
      font-size: 12.5px;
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
      padding: 8px 16px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 9px;
      font-weight: 600;
      font-size: 14px;
      letter-spacing: -0.01em;
    }
    .brand-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--danger);
      box-shadow: 0 0 8px var(--danger);
    }
    .brand-dot.online {
      background: var(--ok);
      box-shadow: 0 0 8px var(--ok);
    }
    .meta-strip {
      display: flex;
      align-items: center;
      gap: 14px;
      font-family: var(--mono);
      font-size: 11.5px;
      color: var(--muted);
    }
    .meta-strip strong { color: var(--text); font-weight: 500; }
    .container {
      flex: 1;
      min-height: 0;
      width: 100%;
      padding: 12px 14px;
      display: grid;
      grid-template-columns: 270px 1fr 250px;
      gap: 12px;
      overflow: hidden;
    }
    @media (max-width: 1020px) {
      body { height: auto; overflow: auto; }
      .container { grid-template-columns: 1fr; overflow: visible; }
      .console-body { height: 340px !important; }
    }
    .col { display: flex; flex-direction: column; gap: 12px; min-width: 0; min-height: 0; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 9px;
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
      padding: 7px 12px;
      border-bottom: 1px solid var(--border);
      background: var(--surface-2);
      flex-shrink: 0;
    }
    .card-title {
      font-size: 10.5px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
    }
    .card-body { padding: 10px 12px; min-height: 0; }
    .card.grow .card-body { flex: 1; overflow-y: auto; }
    .stat-row { margin-bottom: 8px; }
    .stat-label {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      margin-bottom: 4px;
      color: var(--muted);
    }
    .stat-label strong { color: var(--text); font-family: var(--mono); }
    .progress {
      height: 5px;
      background: var(--bg);
      border-radius: 999px;
      overflow: hidden;
      border: 1px solid var(--border);
    }
    .progress-fill { height: 100%; transition: width .25s ease; }
    .fill-hp { background: var(--ok); }
    .fill-hp.mid { background: var(--warn); }
    .fill-hp.low { background: var(--danger); }
    .fill-food { background: var(--warn); }
    .kv-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      margin-top: 8px;
    }
    .kv-box {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 6px 8px;
    }
    .kv-box .k { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
    .kv-box .v { font-family: var(--mono); font-size: 11px; color: var(--text); margin-top: 2px; word-break: break-word; }
    .actions-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    button {
      background: var(--surface-2);
      color: var(--text);
      border: 1px solid var(--border-strong);
      border-radius: 6px;
      padding: 6px 8px;
      font-size: 11.5px;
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
    .cmd-form {
      display: flex;
      gap: 7px;
      padding: 8px 12px;
      border-top: 1px solid var(--border);
      background: var(--surface-2);
      flex-shrink: 0;
    }
    .cmd-input {
      flex: 1;
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border-strong);
      border-radius: 6px;
      padding: 7px 10px;
      font-family: var(--mono);
      font-size: 12px;
      outline: none;
    }
    .cmd-input:focus { border-color: var(--accent); }
    .console-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
      padding: 7px 12px;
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
      width: 145px;
      outline: none;
    }
    .console-search:focus { border-color: var(--accent); }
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
    .log-line {
      display: flex;
      gap: 8px;
      padding: 1px 4px;
      border-radius: 4px;
    }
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
    .inv-table {
      width: 100%;
      border-collapse: collapse;
      font-family: var(--mono);
      font-size: 11.5px;
    }
    .inv-table td {
      padding: 4px 4px;
      border-bottom: 1px solid #1b222c;
    }
    .inv-table td.qty {
      text-align: right;
      color: var(--cyan);
      font-weight: 600;
      width: 52px;
    }
    .inv-highlight td { color: #67e8f9; font-weight: 600; }
    .mem-box {
      font-family: var(--mono);
      font-size: 11px;
      color: #cbd5e1;
      line-height: 1.5;
      white-space: pre-wrap;
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <span id="statusDot" class="brand-dot"></span>
      <span>GEMINI BOT</span>
      <span style="color:var(--muted);font-weight:400;font-size:12px;">Telemetry &amp; Control</span>
    </div>
    <div class="meta-strip">
      <span>STATUS: <strong id="statusText">OFFLINE</strong></span>
      <span>MODE: <strong id="modeTop">-</strong></span>
      <span>DIM: <strong id="dimTop">-</strong></span>
      <span>POS: <strong id="posTop">-</strong></span>
    </div>
  </header>

  <main class="container">
    <section class="col">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Vitals &amp; Equipment</span>
          <span style="font-family:var(--mono);font-size:11px;color:var(--muted);">XP LVL <strong id="xpText" style="color:var(--text);">0</strong></span>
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
          <div class="kv-grid">
            <div class="kv-box">
              <div class="k">Armor</div>
              <div class="v" id="armorText">None</div>
            </div>
            <div class="kv-box">
              <div class="k">Slots Used</div>
              <div class="v" id="slotsText">0 items</div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <span class="card-title">Quick Commands</span>
        </div>
        <div class="card-body">
          <div class="actions-grid">
            <button class="primary" onclick="sendCmd('mina 32 diamantes')">Mine 32 Diamonds</button>
            <button onclick="sendCmd('mina 32 hierro')">Mine 32 Iron</button>
            <button onclick="sendCmd('mina 32 carbon')">Mine 32 Coal</button>
            <button onclick="sendCmd('ordena los cofres por tipo de items')">Sort Chests</button>
            <button onclick="sendCmd('guarda todo lo de tu inventario en los cofres')">Deposit All</button>
            <button onclick="sendCmd('cultiva')">Farm Crops</button>
            <button onclick="sendCmd('encanta')">Enchant Gear</button>
            <button onclick="sendCmd('juega solo')">Autonomous Mode</button>
            <button onclick="sendCmd('ve a casa')">Return Home</button>
            <button class="danger" onclick="sendCmd('para')">Stop Task</button>
          </div>
        </div>
      </div>

      <div class="card grow">
        <div class="card-header">
          <span class="card-title">Memory &amp; Lessons</span>
        </div>
        <div class="card-body">
          <div id="memBox" class="mem-box">Loading memory...</div>
        </div>
      </div>
    </section>

    <section class="col">
      <div class="card grow">
        <div class="console-toolbar">
          <div class="filter-group">
            <button class="small active" data-lvl="all" onclick="setFilter('all', this)">ALL</button>
            <button class="small" data-lvl="mine" onclick="setFilter('mine', this)">MINING</button>
            <button class="small" data-lvl="chest" onclick="setFilter('chest', this)">CHESTS</button>
            <button class="small" data-lvl="combat" onclick="setFilter('combat', this)">COMBAT</button>
            <button class="small" data-lvl="ai" onclick="setFilter('ai', this)">AI</button>
            <button class="small" data-lvl="chat" onclick="setFilter('chat', this)">CHAT</button>
            <button class="small" data-lvl="err" onclick="setFilter('err', this)">ERRORS</button>
          </div>
          <div style="display:flex;gap:5px;align-items:center;">
            <input id="logSearch" class="console-search" placeholder="Filter logs..." oninput="renderLogs()" />
            <button id="pauseBtn" class="small" onclick="togglePause()">Pause</button>
            <button class="small" onclick="clearView()">Clear</button>
          </div>
        </div>
        <div id="logsBox" class="console-body"></div>
        <form class="cmd-form" onsubmit="submitForm(event)">
          <input id="cmdInput" class="cmd-input" placeholder="Send command or chat message (e.g. 'mina 100 diamantes', 'guarda casa', 'para')..." autocomplete="off" />
          <button type="submit" class="primary">Execute</button>
        </form>
      </div>
    </section>

    <section class="col">
      <div class="card grow">
        <div class="card-header">
          <span class="card-title">Inventory</span>
          <span id="invSummary" style="font-family:var(--mono);font-size:10.5px;color:var(--muted);">0 types</span>
        </div>
        <div class="card-body" style="padding:6px 10px;">
          <table class="inv-table">
            <tbody id="invBody"><tr><td style="color:var(--muted)">Empty</td></tr></tbody>
          </table>
        </div>
      </div>
    </section>
  </main>

  <script>
    let currentFilter = 'all';
    let isPaused = false;
    let clearedOffset = 0;
    let lastLogs = [];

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

    function submitForm(e) {
      e.preventDefault();
      const input = document.getElementById('cmdInput');
      sendCmd(input.value);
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

    async function refresh() {
      try {
        const res = await fetch('/api/state');
        const d = await res.json();
        const dot = document.getElementById('statusDot');
        dot.classList.toggle('online', Boolean(d.connected));
        document.getElementById('statusText').textContent = d.connected ? 'ONLINE' : 'OFFLINE';
        document.getElementById('modeTop').textContent = String(d.mode || '-').toUpperCase();
        document.getElementById('dimTop').textContent = d.dimension || '-';
        document.getElementById('posTop').textContent = d.position || '-';
        document.getElementById('xpText').textContent = d.xpLevel ?? 0;

        document.getElementById('hpText').textContent = d.health + ' / 20';
        const hpBar = document.getElementById('hpBar');
        hpBar.style.width = Math.max(0, Math.min(100, d.health * 5)) + '%';
        hpBar.className = 'progress-fill fill-hp' + (d.health <= 8 ? ' low' : d.health <= 14 ? ' mid' : '');

        document.getElementById('foodText').textContent = d.food + ' / 20';
        document.getElementById('foodBar').style.width = Math.max(0, Math.min(100, d.food * 5)) + '%';
        document.getElementById('armorText').textContent = d.armor && d.armor.length ? d.armor.join(', ') : 'None';

        const inv = d.inventory || [];
        const totalUnits = inv.reduce((a, b) => a + b.count, 0);
        document.getElementById('slotsText').textContent = inv.length + ' types (' + totalUnits + ')';
        document.getElementById('invSummary').textContent = inv.length + ' types · ' + totalUnits + ' items';

        const important = new Set(['diamond', 'emerald', 'ancient_debris', 'netherite_ingot', 'iron_ingot', 'gold_ingot', 'coal', 'totem_of_undying']);
        document.getElementById('invBody').innerHTML = inv.length
          ? inv.map(i => '<tr class="' + (important.has(i.name) ? 'inv-highlight' : '') + '"><td>' + escapeHtml(i.name) + '</td><td class="qty">' + i.count + '</td></tr>').join('')
          : '<tr><td style="color:var(--muted)">Inventory empty</td></tr>';

        document.getElementById('memBox').textContent = (d.memorySummary || 'No memory recorded yet.').split(' | ').join('\\n');

        if (!isPaused) {
          if (Array.isArray(d.logs) && d.logs.length < clearedOffset) clearedOffset = 0;
          lastLogs = Array.isArray(d.logs) ? d.logs : [];
          renderLogs();
        }
      } catch (_) {}
    }

    refresh();
    setInterval(refresh, 1200);
  </script>
</body>
</html>`
}

function startDashboardServer({ port = 3000, getState, onCommand }) {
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

    if (req.method === 'POST' && req.url === '/api/command') {
      let body = ''
      req.on('data', (chunk) => { body += chunk.toString() })
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}')
          const cmd = String(parsed.command || '').trim()
          if (cmd && typeof onCommand === 'function') {
            pushLog(`[PanelWeb] Command: ${cmd}`)
            onCommand(cmd)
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
