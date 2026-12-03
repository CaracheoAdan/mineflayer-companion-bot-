const http = require('http')
const https = require('https')
const fs = require('fs')
const path = require('path')
const os = require('os')
const net = require('net')
const { spawn } = require('child_process')

const PORT = Number(process.env.LAUNCHER_PORT) || 3050
const ROOT_DIR = path.join(__dirname, '..')
const UI_DIR = path.join(__dirname, 'ui')
const DATA_DIR = path.join(os.homedir(), '.minecraft-bot-companion')
const CONFIG_FILE = path.join(DATA_DIR, 'config.json')
const CACHE_DIR = path.join(DATA_DIR, 'cache')
const WORLDS_DIR = path.join(DATA_DIR, 'worlds')

const DEFAULT_CONFIG = {
  host: '127.0.0.1',
  port: 25565,
  username: 'Gemini',
  version: 'auto',
  auth: 'offline',
  geminiApiKey: '',
  allowTp: true,
  useViaProxy: false,
  allowedPlayers: '',
  accessPin: '',
  worldName: 'MiMundoBot',
  worldGamemode: 'survival',
  worldDifficulty: 'normal'
}

function ensureDirs() {
  for (const dir of [DATA_DIR, CACHE_DIR, WORLDS_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  }
}

function loadConfig() {
  ensureDirs()
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))
      return { ...DEFAULT_CONFIG, ...parsed }
    }
  } catch (_) {}
  return { ...DEFAULT_CONFIG }
}

function saveConfig(cfg) {
  ensureDirs()
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8')
}

function getLanIp() {
  const nets = os.networkInterfaces()
  for (const name of Object.keys(nets)) {
    for (const netInfo of nets[name] || []) {
      if (netInfo.family === 'IPv4' && !netInfo.internal) {
        return netInfo.address
      }
    }
  }
  return '127.0.0.1'
}

function isPortOpen(host, port, timeoutMs = 800) {
  return new Promise((resolve) => {
    const socket = new net.Socket()
    let settled = false
    const finish = (val) => {
      if (settled) return
      settled = true
      try { socket.destroy() } catch (_) {}
      resolve(val)
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
    socket.connect(port, host)
  })
}

function pushRingLog(arr, line, max = 160) {
  const ts = new Date().toLocaleTimeString('es-MX', { hour12: false })
  const text = String(line || '').trimEnd()
  if (!text) return
  arr.push(`[${ts}] ${text}`)
  if (arr.length > max) arr.shift()
}

function attachLineReader(stream, onLine) {
  if (!stream) return
  let buf = ''
  stream.on('data', (chunk) => {
    buf += chunk.toString('utf8')
    const lines = buf.split(/\r?\n/)
    buf = lines.pop() || ''
    for (const l of lines) {
      if (l.trim()) onLine(l)
    }
  })
  stream.on('end', () => {
    if (buf.trim()) onLine(buf)
  })
}

function fetchJson(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http
    const req = client.get(url, { headers: { 'User-Agent': 'MinecraftBotCompanion/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume()
        return resolve(fetchJson(res.headers.location, redirects - 1))
      }
      if (res.statusCode !== 200) {
        res.resume()
        return reject(new Error(`HTTP ${res.statusCode} al consultar ${url}`))
      }
      let data = ''
      res.on('data', (c) => { data += c.toString('utf8') })
      res.on('end', () => {
        try { resolve(JSON.parse(data)) } catch (e) { reject(e) }
      })
    })
    req.on('error', reject)
  })
}

function downloadFile(url, destPath, onProgress, redirects = 8) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http
    const req = client.get(url, { headers: { 'User-Agent': 'MinecraftBotCompanion/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume()
        return resolve(downloadFile(res.headers.location, destPath, onProgress, redirects - 1))
      }
      if (res.statusCode !== 200) {
        res.resume()
        return reject(new Error(`Error descargando (${res.statusCode}) ${url}`))
      }
      const total = Number(res.headers['content-length']) || 0
      let received = 0
      const tmpPath = `${destPath}.tmp`
      const out = fs.createWriteStream(tmpPath)
      res.on('data', (chunk) => {
        received += chunk.length
        if (onProgress && total > 0) {
          onProgress(Math.round((received / total) * 100), received, total)
        }
      })
      res.pipe(out)
      out.on('finish', () => {
        out.close(() => {
          fs.renameSync(tmpPath, destPath)
          resolve(destPath)
        })
      })
      out.on('error', (err) => {
        try { fs.unlinkSync(tmpPath) } catch (_) {}
        reject(err)
      })
    })
    req.on('error', reject)
  })
}

const state = {
  botProc: null,
  botStartedAt: null,
  botLastError: '',
  botLogs: [],
  viaProxyProc: null,
  worldProc: null,
  playitProc: null,
  world: {
    running: false,
    phase: 'detenido',
    worldName: '',
    port: 25565,
    publicIp: '',
    playitClaimUrl: '',
    logs: []
  }
}

function killProcTree(proc) {
  if (!proc || proc.killed) return
  try {
    if (process.platform === 'win32' && proc.pid) {
      spawn('taskkill', ['/pid', String(proc.pid), '/f', '/t'], { windowsHide: true })
    } else {
      proc.kill('SIGTERM')
    }
  } catch (_) {}
}

function stopBotProcess() {
  if (state.botProc) {
    pushRingLog(state.botLogs, 'Deteniendo bot...')
    killProcTree(state.botProc)
    state.botProc = null
    state.botStartedAt = null
  }
  state.botLastError = ''
}

async function ensureViaProxyIfRequested(cfg) {
  if (!cfg.useViaProxy) return
  const alreadyOpen = await isPortOpen('127.0.0.1', 25568)
  if (alreadyOpen) {
    pushRingLog(state.botLogs, 'ViaProxy ya activo en 127.0.0.1:25568.')
    return
  }
  const jars = fs.readdirSync(ROOT_DIR).filter((f) => /^ViaProxy.*\.jar$/i.test(f))
  if (!jars.length) {
    pushRingLog(state.botLogs, 'Aviso: ViaProxy activado pero no se encontró ViaProxy*.jar en la carpeta.')
    return
  }
  pushRingLog(state.botLogs, `Iniciando ${jars[0]}...`)
  const vp = spawn('java', ['-jar', path.join(ROOT_DIR, jars[0])], {
    cwd: ROOT_DIR,
    windowsHide: true
  })
  state.viaProxyProc = vp
  attachLineReader(vp.stdout, (l) => pushRingLog(state.botLogs, `[ViaProxy] ${l}`))
  attachLineReader(vp.stderr, (l) => pushRingLog(state.botLogs, `[ViaProxy] ${l}`))
  vp.on('exit', () => {
    if (state.viaProxyProc === vp) state.viaProxyProc = null
  })
  for (let i = 0; i < 20; i++) {
    if (await isPortOpen('127.0.0.1', 25568, 500)) break
    await new Promise((r) => setTimeout(r, 500))
  }
}

async function startBotProcess(overrides = {}) {
  stopBotProcess()
  const cfg = { ...loadConfig(), ...overrides }
  await ensureViaProxyIfRequested(cfg)

  const env = {
    ...process.env,
    BOT_HOST: String(cfg.host || '127.0.0.1'),
    BOT_PORT: String(cfg.port || 25565),
    BOT_USERNAME: String(cfg.username || 'Gemini'),
    BOT_AUTH: String(cfg.auth || 'offline'),
    BOT_VERSION: String(cfg.version || 'auto'),
    GEMINI_API_KEY: String(cfg.geminiApiKey || ''),
    ALLOW_TP: cfg.allowTp === false ? 'false' : 'true',
    ALLOWED_PLAYERS: String(cfg.allowedPlayers || ''),
    DASHBOARD_PORT: '3000',
    DASHBOARD_HOST: '0.0.0.0'
  }

  state.botLastError = ''
  pushRingLog(state.botLogs, `Iniciando ${env.BOT_USERNAME} -> ${env.BOT_HOST}:${env.BOT_PORT} (v=${env.BOT_VERSION})...`)
  const child = spawn(process.execPath, [path.join(ROOT_DIR, 'bot.js')], {
    cwd: ROOT_DIR,
    env,
    windowsHide: true
  })
  state.botProc = child
  state.botStartedAt = Date.now()

  const captureBotLine = (l, isErr = false) => {
    pushRingLog(state.botLogs, isErr ? `[ERR] ${l}` : l)
    if (/(ECONNREFUSED|ENOTFOUND|ETIMEDOUT|kicked|Error en el bot|SyntaxError|Cannot find module)/i.test(l)) {
      state.botLastError = String(l).trim().slice(0, 180)
    }
  }
  attachLineReader(child.stdout, (l) => captureBotLine(l, false))
  attachLineReader(child.stderr, (l) => captureBotLine(l, true))
  child.on('exit', (code) => {
    pushRingLog(state.botLogs, `Bot detenido (código ${code ?? 'null'}).`)
    if (code && code !== 0 && !state.botLastError) {
      state.botLastError = `El proceso del bot terminó con código ${code}. Revisa la consola.`
    }
    if (state.botProc === child) {
      state.botProc = null
      state.botStartedAt = null
    }
  })
  return { pid: child.pid }
}

async function ensurePaperJar() {
  ensureDirs()
  const jarPath = path.join(CACHE_DIR, 'paper-1.21.4.jar')
  if (fs.existsSync(jarPath) && fs.statSync(jarPath).size > 5 * 1024 * 1024) {
    return jarPath
  }
  state.world.phase = 'Consultando última build de PaperMC 1.21.4...'
  pushRingLog(state.world.logs, state.world.phase)
  const buildsData = await fetchJson('https://api.papermc.io/v2/projects/paper/versions/1.21.4/builds')
  const builds = Array.isArray(buildsData.builds) ? buildsData.builds : []
  if (!builds.length) throw new Error('No se encontraron builds de PaperMC 1.21.4')
  const latest = builds[builds.length - 1]
  const fileName = latest.downloads?.application?.name || `paper-1.21.4-${latest.build}.jar`
  const dlUrl = `https://api.papermc.io/v2/projects/paper/versions/1.21.4/builds/${latest.build}/downloads/${fileName}`

  let lastPct = -10
  state.world.phase = 'Descargando PaperMC 1.21.4 (0%)...'
  await downloadFile(dlUrl, jarPath, (pct) => {
    if (pct - lastPct >= 10) {
      lastPct = pct
      state.world.phase = `Descargando PaperMC 1.21.4 (${pct}%)...`
    }
  })
  pushRingLog(state.world.logs, 'PaperMC 1.21.4 descargado y cacheado.')
  return jarPath
}

async function ensurePlayitBinary() {
  if (process.platform !== 'win32') return null
  ensureDirs()
  const binPath = path.join(CACHE_DIR, 'playit-windows-x86_64-signed.exe')
  if (fs.existsSync(binPath) && fs.statSync(binPath).size > 512 * 1024) {
    return binPath
  }
  state.world.phase = 'Descargando túnel Playit.gg...'
  pushRingLog(state.world.logs, 'Descargando agente Playit.gg (solo la primera vez)...')
  const url = 'https://github.com/playit-cloud/playit-agent/releases/latest/download/playit-windows-x86_64-signed.exe'
  await downloadFile(url, binPath)
  pushRingLog(state.world.logs, 'Agente Playit.gg listo.')
  return binPath
}

function stopWorldProcess() {
  if (state.playitProc) {
    killProcTree(state.playitProc)
    state.playitProc = null
  }
  if (state.worldProc) {
    try { state.worldProc.stdin.write('stop\n') } catch (_) {}
    const ref = state.worldProc
    setTimeout(() => killProcTree(ref), 3500)
    state.worldProc = null
  }
  state.world.running = false
  state.world.phase = 'detenido'
  state.world.publicIp = ''
  state.world.playitClaimUrl = ''
}

function startPlayitTunnel(binPath) {
  if (!binPath || !fs.existsSync(binPath)) return
  const playit = spawn(binPath, [], { cwd: CACHE_DIR, windowsHide: true })
  state.playitProc = playit

  const parsePlayitLine = (line) => {
    pushRingLog(state.world.logs, `[Playit] ${line}`)
    const claimMatch = line.match(/https:\/\/playit\.gg\/claim\/[A-Za-z0-9_-]+/)
    if (claimMatch) {
      state.world.playitClaimUrl = claimMatch[0]
    }
    const addrMatch = line.match(/([a-z0-9-]+\.(?:joinmc\.link|ply\.gg)(?::\d+)?)/i)
    if (addrMatch) {
      state.world.publicIp = addrMatch[1]
    }
  }
  attachLineReader(playit.stdout, parsePlayitLine)
  attachLineReader(playit.stderr, parsePlayitLine)
  playit.on('exit', () => {
    if (state.playitProc === playit) state.playitProc = null
  })
}

async function createAndStartWorld(params = {}) {
  if (state.worldProc) stopWorldProcess()
  const cfg = loadConfig()
  const rawName = String(params.worldName || cfg.worldName || 'MiMundoBot').trim()
  const safeName = rawName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'MiMundoBot'
  const gamemode = ['survival', 'creative', 'adventure'].includes(params.worldGamemode) ? params.worldGamemode : (cfg.worldGamemode || 'survival')
  const difficulty = ['peaceful', 'easy', 'normal', 'hard'].includes(params.worldDifficulty) ? params.worldDifficulty : (cfg.worldDifficulty || 'normal')
  const allowTp = params.allowTp !== undefined ? Boolean(params.allowTp) : Boolean(cfg.allowTp)
  const worldPort = 25565

  state.world = {
    running: true,
    phase: 'Preparando mundo...',
    worldName: safeName,
    port: worldPort,
    publicIp: '',
    playitClaimUrl: '',
    logs: []
  }

  const worldDir = path.join(WORLDS_DIR, safeName)
  if (!fs.existsSync(worldDir)) fs.mkdirSync(worldDir, { recursive: true })

  const jarPath = await ensurePaperJar()
  fs.writeFileSync(path.join(worldDir, 'eula.txt'), 'eula=true\n', 'utf8')
  const props = [
    `level-name=${safeName}`,
    `gamemode=${gamemode}`,
    `difficulty=${difficulty}`,
    `server-port=${worldPort}`,
    'online-mode=false',
    'enable-command-block=true',
    'spawn-protection=0',
    'max-players=10',
    `motd=Mundo ${safeName} con Bot ${cfg.username || 'Gemini'}`
  ].join('\n') + '\n'
  fs.writeFileSync(path.join(worldDir, 'server.properties'), props, 'utf8')

  state.world.phase = 'Iniciando servidor PaperMC...'
  pushRingLog(state.world.logs, `Arrancando servidor en ${worldDir}...`)

  const mcProc = spawn('java', ['-Xms1G', '-Xmx2G', '-jar', jarPath, '--nogui'], {
    cwd: worldDir,
    windowsHide: true
  })
  state.worldProc = mcProc
  let botAutoLaunched = false

  const onMcLine = (line) => {
    pushRingLog(state.world.logs, `[MC] ${line}`)
    if (!botAutoLaunched && /Done \([^)]+\)! For help/i.test(line)) {
      botAutoLaunched = true
      state.world.phase = 'Mundo listo'
      if (allowTp) {
        try { mcProc.stdin.write(`op ${cfg.username || 'Gemini'}\n`) } catch (_) {}
      }
      startBotProcess({
        host: '127.0.0.1',
        port: worldPort,
        version: '1.21.4',
        auth: 'offline',
        useViaProxy: false,
        allowTp
      }).catch((err) => pushRingLog(state.world.logs, `[ERR] No pude conectar al bot: ${err.message}`))
    }
  }
  attachLineReader(mcProc.stdout, onMcLine)
  attachLineReader(mcProc.stderr, onMcLine)
  mcProc.on('exit', (code) => {
    pushRingLog(state.world.logs, `Servidor PaperMC cerrado (código ${code ?? 'null'}).`)
    if (state.worldProc === mcProc) {
      state.worldProc = null
      state.world.running = false
      state.world.phase = 'detenido'
    }
  })

  try {
    const playitBin = await ensurePlayitBinary()
    if (playitBin) startPlayitTunnel(playitBin)
  } catch (err) {
    pushRingLog(state.world.logs, `[Playit] Aviso: ${err.message}`)
  }
}

function fetchBotLiveState() {
  return new Promise((resolve) => {
    const req = http.get('http://127.0.0.1:3000/api/state', { timeout: 1200 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume()
        return resolve({ reachable: false, connected: false })
      }
      let data = ''
      res.on('data', (c) => { data += c.toString('utf8') })
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data)
          resolve({
            reachable: true,
            connected: Boolean(parsed.connected || parsed.pos),
            health: parsed.health,
            food: parsed.food,
            mode: parsed.mode,
            username: parsed.username,
            pos: parsed.pos || null
          })
        } catch (_) {
          resolve({ reachable: false, connected: false })
        }
      })
    })
    req.on('timeout', () => {
      try { req.destroy() } catch (_) {}
      resolve({ reachable: false, connected: false })
    })
    req.on('error', () => resolve({ reachable: false, connected: false }))
  })
}

function forwardBotCommand(command) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ command: String(command || '') })
    const req = http.request({
      hostname: '127.0.0.1',
      port: 3000,
      path: '/api/command',
      method: 'POST',
      timeout: 2500,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (res) => {
      let data = ''
      res.on('data', (c) => { data += c.toString('utf8') })
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }) } catch (_) { resolve({ status: res.statusCode, body: { ok: res.statusCode === 200 } }) }
      })
    })
    req.on('timeout', () => {
      try { req.destroy() } catch (_) {}
      reject(new Error('Timeout enviando comando al bot'))
    })
    req.on('error', reject)
    req.write(payload)
    req.end()
  })
}

function proxyBotJson(method, botPath, bodyObj = null) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null
    const headers = payload
      ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
      : {}
    const req = http.request({
      hostname: '127.0.0.1',
      port: 3000,
      path: botPath,
      method,
      timeout: 2000,
      headers
    }, (res) => {
      let data = ''
      res.on('data', (c) => { data += c.toString('utf8') })
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) })
        } catch (_) {
          resolve({ status: res.statusCode, body: { ok: res.statusCode === 200 } })
        }
      })
    })
    req.on('timeout', () => {
      try { req.destroy() } catch (_) {}
      reject(new Error('Timeout conectando con el panel del bot'))
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  })
  res.end(JSON.stringify(payload))
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk.toString('utf8')
      if (body.length > 1024 * 1024) reject(new Error('Body demasiado grande'))
    })
    req.on('end', () => {
      if (!body.trim()) return resolve({})
      try { resolve(JSON.parse(body)) } catch (e) { reject(e) }
    })
    req.on('error', reject)
  })
}

function isAuthorized(req, urlObj, cfg) {
  if (!cfg.accessPin) return true
  const headerPin = req.headers['x-launcher-pin']
  const queryPin = urlObj.searchParams.get('pin')
  return String(headerPin || queryPin || '') === String(cfg.accessPin)
}

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="24" fill="#090c10"/>
  <rect x="16" y="16" width="96" height="96" rx="16" fill="#161c26" stroke="#3b82f6" stroke-width="4"/>
  <rect x="34" y="42" width="20" height="20" rx="4" fill="#22d3ee"/>
  <rect x="74" y="42" width="20" height="20" rx="4" fill="#22d3ee"/>
  <rect x="44" y="76" width="40" height="12" rx="4" fill="#22c55e"/>
</svg>`

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://127.0.0.1:${PORT}`)
  const pathname = urlObj.pathname

  // Rutas estáticas (UI + PWA)
  if (req.method === 'GET' && pathname === '/') {
    const htmlPath = path.join(UI_DIR, 'index.html')
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    return fs.createReadStream(htmlPath).pipe(res)
  }
  if (req.method === 'GET' && pathname === '/manifest.json') {
    res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' })
    return fs.createReadStream(path.join(UI_DIR, 'manifest.json')).pipe(res)
  }
  if (req.method === 'GET' && pathname === '/sw.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' })
    return fs.createReadStream(path.join(UI_DIR, 'sw.js')).pipe(res)
  }
  if (req.method === 'GET' && pathname === '/icon.svg') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' })
    return res.end(ICON_SVG)
  }

  const cfg = loadConfig()
  if (req.method === 'GET' && pathname === '/api/auth-check') {
    return sendJson(res, 200, {
      pinRequired: Boolean(cfg.accessPin),
      authorized: isAuthorized(req, urlObj, cfg)
    })
  }

  if (pathname.startsWith('/api/') && !isAuthorized(req, urlObj, cfg)) {
    return sendJson(res, 401, { error: 'PIN incorrecto o requerido' })
  }

  if (req.method === 'GET' && pathname === '/api/config') {
    const lanIp = getLanIp()
    return sendJson(res, 200, {
      ...cfg,
      geminiApiKey: '',
      hasApiKey: Boolean(cfg.geminiApiKey),
      accessPin: '',
      hasPin: Boolean(cfg.accessPin),
      lanUrl: `http://${lanIp}:${PORT}`
    })
  }

  if (req.method === 'POST' && pathname === '/api/config') {
    try {
      const body = await readJsonBody(req)
      let parsedHost = body.host !== undefined ? String(body.host).trim() : cfg.host
      let parsedPort = body.port !== undefined ? Number(body.port) : cfg.port
      // Si el usuario escribe "mi-server.com:25566" en un solo campo, separa IP y puerto automáticamente
      if (parsedHost && parsedHost.includes(':') && !parsedHost.startsWith('[')) {
        const parts = parsedHost.split(':')
        const maybePort = Number(parts[parts.length - 1])
        if (Number.isInteger(maybePort) && maybePort >= 1 && maybePort <= 65535) {
          parsedHost = parts.slice(0, -1).join(':').trim()
          parsedPort = maybePort
        }
      }
      const next = {
        ...cfg,
        host: parsedHost || '127.0.0.1',
        port: Math.max(1, Math.min(65535, Number(parsedPort) || 25565)),
        username: body.username !== undefined ? String(body.username).trim() || 'Gemini' : cfg.username,
        version: body.version !== undefined ? String(body.version).trim() || 'auto' : cfg.version,
        auth: body.auth === 'microsoft' ? 'microsoft' : 'offline',
        allowTp: body.allowTp !== undefined ? Boolean(body.allowTp) : cfg.allowTp,
        useViaProxy: body.useViaProxy !== undefined ? Boolean(body.useViaProxy) : cfg.useViaProxy,
        allowedPlayers: body.allowedPlayers !== undefined ? String(body.allowedPlayers).trim() : cfg.allowedPlayers,
        worldName: body.worldName !== undefined ? String(body.worldName).trim() || 'MiMundoBot' : cfg.worldName,
        worldGamemode: body.worldGamemode !== undefined ? String(body.worldGamemode) : cfg.worldGamemode,
        worldDifficulty: body.worldDifficulty !== undefined ? String(body.worldDifficulty) : cfg.worldDifficulty
      }
      if (body.clearApiKey) next.geminiApiKey = ''
      else if (body.geminiApiKey && String(body.geminiApiKey).trim()) next.geminiApiKey = String(body.geminiApiKey).trim()

      if (body.clearPin) next.accessPin = ''
      else if (body.accessPin !== undefined && String(body.accessPin).trim()) next.accessPin = String(body.accessPin).trim()

      saveConfig(next)
      return sendJson(res, 200, { ok: true, hasApiKey: Boolean(next.geminiApiKey), hasPin: Boolean(next.accessPin) })
    } catch (err) {
      return sendJson(res, 400, { error: err.message })
    }
  }

  if (req.method === 'GET' && pathname === '/api/status') {
    const lanIp = getLanIp()
    const live = state.botProc ? await fetchBotLiveState() : { reachable: false, connected: false }
    return sendJson(res, 200, {
      lanIp,
      port: PORT,
      bot: {
        running: Boolean(state.botProc),
        pid: state.botProc ? state.botProc.pid : null,
        startedAt: state.botStartedAt,
        lastError: state.botLastError,
        live,
        dashboardPort: 3000,
        logs: state.botLogs.slice(-80)
      },
      world: {
        ...state.world,
        lanAddress: `${lanIp}:${state.world.port}`,
        logs: state.world.logs.slice(-80)
      }
    })
  }

  if (req.method === 'GET' && pathname === '/api/bot-live') {
    const live = await fetchBotLiveState()
    return sendJson(res, 200, live)
  }

  if (req.method === 'GET' && pathname === '/api/bot-full-state') {
    if (!state.botProc) return sendJson(res, 200, { reachable: false })
    try {
      const r = await proxyBotJson('GET', '/api/state')
      if (r.status === 200 && r.body) {
        return sendJson(res, 200, { reachable: true, ...r.body })
      }
    } catch (_) {}
    return sendJson(res, 200, { reachable: false })
  }

  if (req.method === 'POST' && pathname === '/api/bot-inv') {
    try {
      const body = await readJsonBody(req)
      const action = body.action === 'equip' ? '/api/inventory/equip'
        : body.action === 'drop-junk' ? '/api/inventory/drop-junk'
          : '/api/inventory/drop'
      const result = await proxyBotJson('POST', action, body)
      return sendJson(res, result.status || 200, result.body)
    } catch (err) {
      return sendJson(res, 502, { error: err.message })
    }
  }

  if (req.method === 'POST' && pathname === '/api/bot-command') {
    try {
      const body = await readJsonBody(req)
      if (!body.command) return sendJson(res, 400, { error: 'Comando vacío' })
      const result = await forwardBotCommand(body.command)
      return sendJson(res, result.status || 200, result.body)
    } catch (err) {
      return sendJson(res, 502, { error: err.message })
    }
  }

  if (req.method === 'POST' && pathname === '/api/bot/start') {
    try {
      const body = await readJsonBody(req)
      const resStart = await startBotProcess(body)
      return sendJson(res, 200, { ok: true, ...resStart })
    } catch (err) {
      return sendJson(res, 500, { error: err.message })
    }
  }

  if (req.method === 'POST' && pathname === '/api/bot/stop') {
    stopBotProcess()
    return sendJson(res, 200, { ok: true })
  }

  if (req.method === 'POST' && pathname === '/api/world/create') {
    try {
      const body = await readJsonBody(req)
      createAndStartWorld(body).catch((err) => {
        state.world.phase = `Error: ${err.message}`
        state.world.running = false
        pushRingLog(state.world.logs, `[ERR] ${err.message}`)
      })
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 400, { error: err.message })
    }
  }

  if (req.method === 'POST' && pathname === '/api/world/stop') {
    stopWorldProcess()
    return sendJson(res, 200, { ok: true })
  }

  sendJson(res, 404, { error: 'Ruta no encontrada' })
})

function cleanupAll() {
  stopBotProcess()
  stopWorldProcess()
  if (state.viaProxyProc) killProcTree(state.viaProxyProc)
}

process.on('SIGINT', () => {
  cleanupAll()
  process.exit(0)
})
process.on('SIGTERM', () => {
  cleanupAll()
  process.exit(0)
})

server.listen(PORT, '0.0.0.0', () => {
  const lanIp = getLanIp()
  console.log(`[Launcher] Panel de configuración disponible en http://127.0.0.1:${PORT}`)
  console.log(`[Launcher] Acceso móvil (mismo Wi-Fi): http://${lanIp}:${PORT}`)
})
