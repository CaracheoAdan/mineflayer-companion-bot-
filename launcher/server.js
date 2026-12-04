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
  worldDifficulty: 'normal',
  worldVersion: '1.21.11'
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

const HTTP_USER_AGENT = 'MinecraftBotCompanion/1.0.0 (https://github.com/CaracheoAdan/mineflayer-companion-bot-)'

function fetchJson(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http
    const req = client.get(url, { headers: { 'User-Agent': HTTP_USER_AGENT, Accept: 'application/json' } }, (res) => {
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
    const req = client.get(url, { headers: { 'User-Agent': HTTP_USER_AGENT } }, (res) => {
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
  },
  setup: {
    installing: false,
    progress: 0,
    phase: 'listo',
    error: '',
    logs: []
  }
}

function killProcTree(proc) {
  if (!proc || proc.killed) return
  try {
    if (process.platform === 'win32' && proc.pid) {
      const tk = spawn('taskkill', ['/pid', String(proc.pid), '/f', '/t'], { windowsHide: true })
      tk.on('error', () => {})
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
  const javaBin = findExistingJava21() || 'java'
  const vp = spawn(javaBin, ['-jar', path.join(ROOT_DIR, jars[0])], {
    cwd: ROOT_DIR,
    windowsHide: true
  })
  vp.on('error', (err) => {
    pushRingLog(state.botLogs, `[ViaProxy] Error iniciando Java: ${err.message}`)
    if (state.viaProxyProc === vp) state.viaProxyProc = null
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
  const effectiveKey = String(cfg.geminiApiKey || process.env.GEMINI_API_KEY || '').trim()
  if (!effectiveKey) {
    throw new Error('La Clave de IA Gemini es obligatoria para iniciar el bot.')
  }
  await ensureViaProxyIfRequested(cfg)

  const isPackaged = Boolean(process.versions && process.versions.electron && !process.defaultApp)
  const botDataDir = overrides.botDataDir || (isPackaged ? path.join(DATA_DIR, 'bot-data') : '')

  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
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
  if (botDataDir) {
    env.BOT_DATA_DIR = botDataDir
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
  child.on('error', (err) => {
    pushRingLog(state.botLogs, `[ERR] No se pudo iniciar el proceso del bot: ${err.message}`)
    state.botLastError = err.message
    if (state.botProc === child) {
      state.botProc = null
      state.botStartedAt = null
    }
  })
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

const IS_WIN = process.platform === 'win32'
const JAVA_BIN_NAME = IS_WIN ? 'java.exe' : 'java'

function findJavaExeInDir(baseDir, maxDepth = 4) {
  if (!baseDir || maxDepth < 0 || !fs.existsSync(baseDir)) return null
  try {
    const direct = path.join(baseDir, 'bin', JAVA_BIN_NAME)
    if (fs.existsSync(direct)) return direct
    const entries = fs.readdirSync(baseDir, { withFileTypes: true })
    for (const ent of entries) {
      if (ent.isDirectory()) {
        const found = findJavaExeInDir(path.join(baseDir, ent.name), maxDepth - 1)
        if (found) return found
      }
    }
  } catch (_) {}
  return null
}

function findExistingJava21() {
  const jreCacheDir = path.join(CACHE_DIR, 'jre21')
  const cached = findJavaExeInDir(jreCacheDir, 3)
  if (cached) return cached

  const candidates = []
  if (process.env.JAVA_HOME) candidates.push(path.join(process.env.JAVA_HOME, 'bin', JAVA_BIN_NAME))

  if (IS_WIN) {
    const localApp = process.env.LOCALAPPDATA || ''
    const pf = process.env.ProgramFiles || 'C:\\Program Files'
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'

    const mcDeltaDirs = [
      path.join(localApp, 'Packages', 'Microsoft.4297127D64EC6_8wekyb3d8bbwe', 'LocalCache', 'Local', 'runtime', 'java-runtime-delta'),
      path.join(pf86, 'Minecraft Launcher', 'runtime', 'java-runtime-delta')
    ]
    for (const d of mcDeltaDirs) {
      const found = findJavaExeInDir(d, 4)
      if (found) candidates.push(found)
    }

    for (const root of [path.join(pf, 'Eclipse Adoptium'), path.join(pf, 'Java'), path.join(pf, 'Temurin')]) {
      if (!fs.existsSync(root)) continue
      try {
        for (const name of fs.readdirSync(root)) {
          if (/2[1-9]|3\d/.test(name)) {
            const j = path.join(root, name, 'bin', JAVA_BIN_NAME)
            if (fs.existsSync(j)) candidates.push(j)
          }
        }
      } catch (_) {}
    }
  } else {
    for (const root of ['/usr/lib/jvm', '/usr/local/lib/jvm', '/Library/Java/JavaVirtualMachines']) {
      if (!fs.existsSync(root)) continue
      try {
        for (const name of fs.readdirSync(root)) {
          if (/2[1-9]|3\d/.test(name)) {
            const j1 = path.join(root, name, 'bin', 'java')
            const j2 = path.join(root, name, 'Contents', 'Home', 'bin', 'java')
            if (fs.existsSync(j1)) candidates.push(j1)
            else if (fs.existsSync(j2)) candidates.push(j2)
          }
        }
      } catch (_) {}
    }
  }

  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c
  }
  return null
}

async function ensureJava21Binary(onProgress = null) {
  ensureDirs()
  const existing = findExistingJava21()
  if (existing) {
    pushRingLog(state.world.logs, `[Java] Usando Java 21 detectado: ${existing}`)
    if (onProgress) onProgress(100, 'Java 21 ya instalado')
    return existing
  }

  const jreDir = path.join(CACHE_DIR, 'jre21')
  const osSlug = IS_WIN ? 'windows' : (process.platform === 'darwin' ? 'mac' : 'linux')
  const archSlug = process.arch === 'arm64' ? 'aarch64' : 'x64'
  const archivePath = path.join(CACHE_DIR, IS_WIN ? 'temurin-jre21.zip' : 'temurin-jre21.tar.gz')
  const url = `https://api.adoptium.net/v3/binary/latest/21/ga/${osSlug}/${archSlug}/jre/hotspot/normal/eclipse`
  let lastPct = -10
  state.world.phase = 'Descargando Java 21 portable (0%)...'
  pushRingLog(state.world.logs, `Java 21 no encontrado en el sistema. Descargando Java 21 portable (${osSlug}/${archSlug})...`)
  if (onProgress) onProgress(2, 'Descargando Java 21 portable (0%)...')
  await downloadFile(url, archivePath, (pct) => {
    if (pct - lastPct >= 5) {
      lastPct = pct
      state.world.phase = `Descargando Java 21 portable (${pct}%)...`
      if (onProgress) onProgress(Math.round(pct * 0.85), `Descargando Java 21 portable (${pct}%)...`)
    }
  })

  state.world.phase = 'Extrayendo Java 21 portable...'
  if (onProgress) onProgress(90, 'Extrayendo Java 21 portable...')
  if (!fs.existsSync(jreDir)) fs.mkdirSync(jreDir, { recursive: true })
  await new Promise((resolve, reject) => {
    const extractor = IS_WIN
      ? spawn('powershell.exe', [
          '-NoProfile', '-Command',
          `Expand-Archive -Path '${archivePath.replace(/'/g, "''")}' -DestinationPath '${jreDir.replace(/'/g, "''")}' -Force`
        ], { windowsHide: true })
      : spawn('tar', ['-xzf', archivePath, '-C', jreDir], { windowsHide: true })
    extractor.on('error', reject)
    extractor.on('exit', (code) => {
      try { fs.unlinkSync(archivePath) } catch (_) {}
      if (code === 0) resolve()
      else reject(new Error(`No se pudo extraer Java 21 (código ${code})`))
    })
  })

  const extracted = findJavaExeInDir(jreDir, 3)
  if (!extracted) throw new Error(`Se descargó Java 21 pero no se encontró bin/${JAVA_BIN_NAME}.`)
  pushRingLog(state.world.logs, `[Java] Java 21 portable listo: ${extracted}`)
  if (onProgress) onProgress(100, 'Java 21 portable instalado')
  return extracted
}

async function ensureViaVersionJar(onProgress = null) {
  ensureDirs()
  const jarPath = path.join(CACHE_DIR, 'ViaVersion.jar')
  if (fs.existsSync(jarPath) && fs.statSync(jarPath).size > 500 * 1024) {
    if (onProgress) onProgress(100, 'ViaVersion (soporte 26.3) ya instalado')
    return jarPath
  }
  state.world.phase = 'Consultando ViaVersion (soporte Minecraft 26.3)...'
  pushRingLog(state.world.logs, state.world.phase)
  if (onProgress) onProgress(10, 'Consultando última versión de ViaVersion...')
  const versions = await fetchJson('https://api.modrinth.com/v2/project/viaversion/version?loaders=%5B%22paper%22%5D')
  const latest = Array.isArray(versions) ? versions.find((v) => v?.files?.[0]?.url) : null
  const dlUrl = latest?.files?.[0]?.url || ''
  if (!dlUrl) throw new Error('No se encontró descarga de ViaVersion en Modrinth')

  let lastPct = -10
  state.world.phase = 'Descargando ViaVersion (soporte 26.3)...'
  await downloadFile(dlUrl, jarPath, (pct) => {
    if (pct - lastPct >= 10) {
      lastPct = pct
      if (onProgress) onProgress(pct, `Descargando ViaVersion (${pct}%)...`)
    }
  })
  pushRingLog(state.world.logs, `ViaVersion ${latest.version_number || ''} listo (compatibilidad 1.21.11 -> 26.3).`)
  if (onProgress) onProgress(100, 'ViaVersion instalado')
  return jarPath
}

async function ensurePaperJar(version = '1.21.11', onProgress = null) {
  ensureDirs()
  const ver = String(version || '1.21.11').replace(/[^0-9.a-zA-Z-]/g, '') || '1.21.11'
  const jarPath = path.join(CACHE_DIR, `paper-${ver}.jar`)
  if (fs.existsSync(jarPath) && fs.statSync(jarPath).size > 5 * 1024 * 1024) {
    if (onProgress) onProgress(100, `PaperMC ${ver} ya instalado`)
    return jarPath
  }
  state.world.phase = `Consultando última build de PaperMC ${ver} (API v3)...`
  pushRingLog(state.world.logs, state.world.phase)
  if (onProgress) onProgress(5, `Consultando última build de PaperMC ${ver}...`)
  let dlUrl = ''
  try {
    const latest = await fetchJson(`https://fill.papermc.io/v3/projects/paper/versions/${ver}/builds/latest`)
    dlUrl = latest?.downloads?.['server:default']?.url || ''
  } catch (_) {}
  if (!dlUrl) {
    const buildsList = await fetchJson(`https://fill.papermc.io/v3/projects/paper/versions/${ver}/builds`)
    const arr = Array.isArray(buildsList) ? buildsList : (Array.isArray(buildsList?.builds) ? buildsList.builds : [])
    const pick = arr.find((b) => b?.downloads?.['server:default']?.url) || arr[arr.length - 1]
    dlUrl = pick?.downloads?.['server:default']?.url || ''
  }
  if (!dlUrl) throw new Error(`No se encontró URL de descarga de PaperMC ${ver} en API v3`)

  let lastPct = -10
  state.world.phase = `Descargando PaperMC ${ver} (0%)...`
  await downloadFile(dlUrl, jarPath, (pct) => {
    if (pct - lastPct >= 5) {
      lastPct = pct
      state.world.phase = `Descargando PaperMC ${ver} (${pct}%)...`
      if (onProgress) onProgress(pct, `Descargando PaperMC ${ver} (${pct}%)...`)
    }
  })
  pushRingLog(state.world.logs, `PaperMC ${ver} descargado y cacheado.`)
  if (onProgress) onProgress(100, `PaperMC ${ver} instalado`)
  return jarPath
}

let cachedSshInfo = null
function checkSshAvailable() {
  if (cachedSshInfo !== null) return Promise.resolve(cachedSshInfo)
  return new Promise((resolve) => {
    let out = ''
    const p = spawn('ssh', ['-V'], { windowsHide: true })
    p.stdout.on('data', (d) => { out += d.toString('utf8') })
    p.stderr.on('data', (d) => { out += d.toString('utf8') })
    p.on('error', () => {
      cachedSshInfo = { installed: false, detail: 'OpenSSH no encontrado en Windows' }
      resolve(cachedSshInfo)
    })
    p.on('exit', (code) => {
      const ver = out.trim().split(/\r?\n/)[0] || ''
      cachedSshInfo = {
        installed: code === 0 || /OpenSSH/i.test(ver),
        detail: ver || 'OpenSSH disponible'
      }
      resolve(cachedSshInfo)
    })
  })
}

async function getSetupStatus(cfg) {
  const worldVer = String(cfg.worldVersion || '1.21.11').replace(/[^0-9.a-zA-Z-]/g, '') || '1.21.11'
  const javaPath = findExistingJava21()
  const paperPath = path.join(CACHE_DIR, `paper-${worldVer}.jar`)
  const hasPaper = fs.existsSync(paperPath) && fs.statSync(paperPath).size > 5 * 1024 * 1024
  const viaPath = path.join(CACHE_DIR, 'ViaVersion.jar')
  const hasVia = fs.existsSync(viaPath) && fs.statSync(viaPath).size > 500 * 1024
  const sshInfo = await checkSshAvailable()
  const hasGeminiKey = Boolean(String(cfg.geminiApiKey || process.env.GEMINI_API_KEY || '').trim())

  const components = [
    {
      id: 'java21',
      name: 'Motor Java 21 (Temurin JRE)',
      description: `Necesario para ejecutar mundos locales de Minecraft ${worldVer}`,
      installed: Boolean(javaPath),
      autoInstall: true,
      sizeLabel: '~48 MB',
      detail: javaPath ? 'Instalado' : 'Se descargará versión portable (no modifica tu sistema)'
    },
    {
      id: 'papermc',
      name: `Servidor PaperMC ${worldVer}`,
      description: 'Motor de servidor optimizado para crear tus propios mundos',
      installed: hasPaper,
      autoInstall: true,
      sizeLabel: '~45 MB',
      detail: hasPaper ? 'Listo en caché' : 'Descarga oficial desde PaperMC API v3'
    },
    {
      id: 'viaversion',
      name: 'Plugin ViaVersion (Soporte 26.3)',
      description: 'Permite entrar con Minecraft 26.1 / 26.2 / 26.3 y futuras versiones',
      installed: hasVia,
      autoInstall: true,
      sizeLabel: '~5 MB',
      detail: hasVia ? 'Listo en caché' : 'Descarga oficial desde Modrinth'
    },
    {
      id: 'ssh',
      name: 'Túnel Público Automático (OpenSSH)',
      description: 'Genera tu IP pública en 1 clic sin cuentas ni navegador',
      installed: sshInfo.installed,
      autoInstall: false,
      sizeLabel: 'Incluido en Windows',
      detail: sshInfo.detail
    },
    {
      id: 'geminiKey',
      name: 'Clave de IA Gemini',
      description: 'Obligatoria para el procesamiento de lenguaje natural del bot',
      installed: hasGeminiKey,
      autoInstall: false,
      sizeLabel: 'Gratis en Google AI Studio',
      detail: hasGeminiKey ? 'Configurada' : 'Pendiente de ingresar'
    }
  ]

  const needsDownload = components.some((c) => c.autoInstall && !c.installed)
  const allReady = components.every((c) => c.installed)

  return {
    allReady,
    needsDownload,
    hasGeminiKey,
    dataDir: DATA_DIR,
    installing: state.setup.installing,
    progress: state.setup.progress,
    phase: state.setup.phase,
    error: state.setup.error,
    logs: state.setup.logs.slice(-40),
    components
  }
}

async function runGuidedSetupInstall() {
  if (state.setup.installing) return
  state.setup.installing = true
  state.setup.progress = 2
  state.setup.error = ''
  state.setup.logs = []
  state.setup.phase = 'Verificando componentes del sistema...'
  pushRingLog(state.setup.logs, 'Iniciando instalación guiada de componentes...')

  try {
    const cfgNow = loadConfig()
    const worldVer = String(cfgNow.worldVersion || '1.21.11').replace(/[^0-9.a-zA-Z-]/g, '') || '1.21.11'
    const needJava = !findExistingJava21()
    const paperPath = path.join(CACHE_DIR, `paper-${worldVer}.jar`)
    const needPaper = !(fs.existsSync(paperPath) && fs.statSync(paperPath).size > 5 * 1024 * 1024)
    const viaPath = path.join(CACHE_DIR, 'ViaVersion.jar')
    const needVia = !(fs.existsSync(viaPath) && fs.statSync(viaPath).size > 500 * 1024)

    if (needJava) {
      pushRingLog(state.setup.logs, '[1/3] Descargando e instalando Java 21 portable...')
      await ensureJava21Binary((pct, label) => {
        state.setup.phase = label
        state.setup.progress = Math.round(pct * 0.45)
      })
      pushRingLog(state.setup.logs, '[1/3] Java 21 portable instalado correctamente.')
    } else {
      pushRingLog(state.setup.logs, '[1/3] Java 21 ya está instalado.')
      state.setup.progress = 45
    }

    if (needPaper) {
      pushRingLog(state.setup.logs, `[2/3] Descargando servidor PaperMC ${worldVer}...`)
      await ensurePaperJar(worldVer, (pct, label) => {
        state.setup.phase = label
        state.setup.progress = 45 + Math.round(pct * 0.4)
      })
      pushRingLog(state.setup.logs, `[2/3] PaperMC ${worldVer} descargado correctamente.`)
    } else {
      pushRingLog(state.setup.logs, `[2/3] PaperMC ${worldVer} ya está listo.`)
      state.setup.progress = 85
    }

    if (needVia) {
      pushRingLog(state.setup.logs, '[3/3] Descargando plugin ViaVersion (soporte Minecraft 26.3)...')
      await ensureViaVersionJar((pct, label) => {
        state.setup.phase = label
        state.setup.progress = 85 + Math.round(pct * 0.15)
      })
      pushRingLog(state.setup.logs, '[3/3] ViaVersion instalado correctamente.')
    } else {
      pushRingLog(state.setup.logs, '[3/3] ViaVersion ya está listo.')
    }

    state.setup.progress = 100
    state.setup.phase = '¡Todos los componentes quedaron instalados!'
    pushRingLog(state.setup.logs, '¡Instalación completada al 100%!')
  } catch (err) {
    state.setup.error = err.message
    state.setup.phase = `Error: ${err.message}`
    pushRingLog(state.setup.logs, `[ERR] ${err.message}`)
  } finally {
    state.setup.installing = false
  }
}

function startAutoPublicTunnel(localPort = 25565) {
  ensureDirs()
  const askPassPath = path.join(CACHE_DIR, IS_WIN ? 'ssh_empty_pass.cmd' : 'ssh_empty_pass.sh')
  try {
    if (IS_WIN) {
      fs.writeFileSync(askPassPath, '@echo.\r\n', 'utf8')
    } else {
      fs.writeFileSync(askPassPath, '#!/bin/sh\necho ""\n', { encoding: 'utf8', mode: 0o700 })
      try { fs.chmodSync(askPassPath, 0o700) } catch (_) {}
    }
  } catch (_) {}

  pushRingLog(state.world.logs, '[Túnel] Generando IP pública automática (sin cuenta ni navegador)...')
  const sshProc = spawn('ssh', [
    '-p', '443',
    '-T',
    '-o', 'StrictHostKeyChecking=no',
    '-o', `UserKnownHostsFile=${IS_WIN ? 'NUL' : '/dev/null'}`,
    '-o', 'PubkeyAuthentication=no',
    '-o', 'ServerAliveInterval=30',
    '-o', 'ServerAliveCountMax=3',
    '-R', `0:127.0.0.1:${localPort}`,
    'tcp@free.pinggy.io'
  ], {
    cwd: CACHE_DIR,
    windowsHide: true,
    env: {
      ...process.env,
      SSH_ASKPASS: askPassPath,
      SSH_ASKPASS_REQUIRE: 'force',
      DISPLAY: 'none'
    }
  })
  state.playitProc = sshProc

  const parseTunnelLine = (line) => {
    const clean = String(line || '').replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').trim()
    if (!clean) return
    if (!/Permanently added/i.test(clean)) {
      pushRingLog(state.world.logs, `[Túnel] ${clean}`)
    }
    const tcpMatch = clean.match(/tcp:\/\/([a-z0-9.-]+:\d+)/i)
    if (tcpMatch) {
      state.world.publicIp = tcpMatch[1]
      state.world.playitClaimUrl = ''
      pushRingLog(state.world.logs, `[Túnel] ¡IP pública lista!: ${tcpMatch[1]}`)
    }
  }
  attachLineReader(sshProc.stdout, parseTunnelLine)
  attachLineReader(sshProc.stderr, parseTunnelLine)
  sshProc.on('error', (err) => {
    pushRingLog(state.world.logs, `[Túnel] Error iniciando túnel SSH: ${err.message}`)
  })
  sshProc.on('exit', () => {
    if (state.playitProc === sshProc) {
      state.playitProc = null
      // Si el mundo sigue corriendo (ej. expiró la sesión gratuita de 60 min), renueva el túnel solo
      if (state.world.running && state.worldProc) {
        pushRingLog(state.world.logs, '[Túnel] Renovando túnel público automáticamente...')
        setTimeout(() => {
          if (state.world.running && state.worldProc && !state.playitProc) {
            startAutoPublicTunnel(localPort)
          }
        }, 3000)
      }
    }
  })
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

async function createAndStartWorld(params = {}) {
  if (state.worldProc) stopWorldProcess()
  const cfg = loadConfig()
  const rawName = String(params.worldName || cfg.worldName || 'MiMundoBot').trim()
  const safeName = rawName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'MiMundoBot'
  const gamemode = ['survival', 'creative', 'adventure'].includes(params.worldGamemode) ? params.worldGamemode : (cfg.worldGamemode || 'survival')
  const difficulty = ['peaceful', 'easy', 'normal', 'hard'].includes(params.worldDifficulty) ? params.worldDifficulty : (cfg.worldDifficulty || 'normal')
  const worldVersion = String(params.worldVersion || cfg.worldVersion || '1.21.11').replace(/[^0-9.a-zA-Z-]/g, '') || '1.21.11'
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

  const javaBin = await ensureJava21Binary()
  const jarPath = await ensurePaperJar(worldVersion)
  try {
    const viaJar = await ensureViaVersionJar()
    const pluginsDir = path.join(worldDir, 'plugins')
    if (!fs.existsSync(pluginsDir)) fs.mkdirSync(pluginsDir, { recursive: true })
    fs.copyFileSync(viaJar, path.join(pluginsDir, 'ViaVersion.jar'))
    pushRingLog(state.world.logs, '[Plugins] ViaVersion instalado en plugins/ (acepta clientes 1.21.11 -> 26.3).')
  } catch (err) {
    pushRingLog(state.world.logs, `[Plugins] Aviso ViaVersion: ${err.message}`)
  }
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

  const mcProc = spawn(javaBin, ['-Xms1G', '-Xmx2G', '-jar', jarPath, '--nogui'], {
    cwd: worldDir,
    windowsHide: true
  })
  mcProc.on('error', (err) => {
    pushRingLog(state.world.logs, `[ERR] Error iniciando Java/PaperMC: ${err.message}`)
    if (state.worldProc === mcProc) {
      state.worldProc = null
      state.world.running = false
      state.world.phase = `Error: ${err.message}`
    }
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
        version: worldVersion,
        auth: 'offline',
        useViaProxy: false,
        allowTp,
        botDataDir: path.join(worldDir, 'bot-data')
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
    startAutoPublicTunnel(worldPort)
  } catch (err) {
    pushRingLog(state.world.logs, `[Túnel] Aviso: ${err.message}`)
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

  if (req.method === 'GET' && pathname === '/api/setup/status') {
    const setupInfo = await getSetupStatus(cfg)
    return sendJson(res, 200, setupInfo)
  }

  if (req.method === 'POST' && pathname === '/api/setup/install') {
    runGuidedSetupInstall().catch(() => {})
    return sendJson(res, 200, { ok: true })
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
        worldDifficulty: body.worldDifficulty !== undefined ? String(body.worldDifficulty) : cfg.worldDifficulty,
        worldVersion: body.worldVersion !== undefined ? String(body.worldVersion).trim() || '1.21.11' : (cfg.worldVersion || '1.21.11')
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
      const currentCfg = loadConfig()
      const apiKey = String(body.geminiApiKey || currentCfg.geminiApiKey || process.env.GEMINI_API_KEY || '').trim()
      if (!apiKey) {
        return sendJson(res, 400, { error: 'La Clave de IA Gemini es obligatoria para iniciar el bot.' })
      }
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
      const currentCfg = loadConfig()
      const apiKey = String(body.geminiApiKey || currentCfg.geminiApiKey || process.env.GEMINI_API_KEY || '').trim()
      if (!apiKey) {
        return sendJson(res, 400, { error: 'La Clave de IA Gemini es obligatoria para crear el mundo y usar lenguaje natural.' })
      }
      if (body.geminiApiKey && String(body.geminiApiKey).trim()) {
        saveConfig({ ...currentCfg, geminiApiKey: String(body.geminiApiKey).trim() })
      }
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

function startLauncherServer(preferredPort = PORT) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      if (err && err.code === 'EADDRINUSE' && preferredPort !== 0) {
        server.removeListener('error', onError)
        return resolve(startLauncherServer(0))
      }
      reject(err)
    }
    server.once('error', onError)
    server.listen(preferredPort, '0.0.0.0', () => {
      server.removeListener('error', onError)
      const addr = server.address()
      const actualPort = typeof addr === 'object' && addr ? addr.port : preferredPort
      const lanIp = getLanIp()
      console.log(`[Launcher] Panel de configuración disponible en http://127.0.0.1:${actualPort}`)
      console.log(`[Launcher] Acceso móvil (mismo Wi-Fi): http://${lanIp}:${actualPort}`)
      resolve({ server, port: actualPort, url: `http://127.0.0.1:${actualPort}` })
    })
  })
}

if (require.main === module) {
  process.on('SIGINT', () => {
    cleanupAll()
    process.exit(0)
  })
  process.on('SIGTERM', () => {
    cleanupAll()
    process.exit(0)
  })
  startLauncherServer(PORT).catch((err) => {
    console.error('[Launcher] Error iniciando servidor:', err.message)
    process.exit(1)
  })
}

module.exports = {
  startLauncherServer,
  cleanupAll,
  PORT
}
