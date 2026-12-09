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
const BACKUPS_DIR = path.join(DATA_DIR, 'backups')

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
  worldVersion: '1.21.11',
  worldRamGb: 2,
  worldPlugins: {
    geyser: true,
    skins: false,
    essentials: false
  },
  botPersonality: 'amigable',
  ttsEnabled: false,
  discordWebhook: '',
  serverProfiles: []
}

function ensureDirs() {
  for (const dir of [DATA_DIR, CACHE_DIR, WORLDS_DIR, BACKUPS_DIR]) {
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
  },
  squad: []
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

function parseHostAndPort(rawHost, rawPort) {
  let host = String(rawHost || '127.0.0.1').trim()
  let port = Number(rawPort) || 25565
  // Si el usuario pegó "servidor.com:34135" en el campo IP, separar automáticamente
  const match = host.match(/^([^:\s]+):(\d{2,5})$/)
  if (match) {
    host = match[1]
    port = Number(match[2])
  }
  return { host: host || '127.0.0.1', port }
}

function isUnsupportedMineflayerVersion(ver) {
  const v = String(ver || '').trim().toLowerCase()
  if (!v || v === 'auto' || v === 'false') return false
  // Mineflayer soporta hasta 1.21.x; versiones 26.x / 1.22+ requieren ViaProxy
  if (/^(2[6-9]|[3-9]\d)\./.test(v)) return true
  const m = v.match(/^1\.(\d+)/)
  if (m && Number(m[1]) >= 22) return true
  return false
}

async function ensureViaProxyJar() {
  ensureDirs()
  const cached = path.join(CACHE_DIR, 'ViaProxy.jar')
  if (fs.existsSync(cached) && fs.statSync(cached).size > 5 * 1024 * 1024) return cached
  try {
    const localJars = fs.readdirSync(ROOT_DIR).filter((f) => /^ViaProxy.*\.jar$/i.test(f))
    if (localJars.length) return path.join(ROOT_DIR, localJars[0])
  } catch (_) {}

  pushRingLog(state.botLogs, '[ViaProxy] Descargando ViaProxy automáticamente para traducir versión 26.x -> 1.21.11...')
  const rel = await fetchJson('https://api.github.com/repos/ViaVersion/ViaProxy/releases/latest')
  const asset = (rel?.assets || []).find((a) => a && a.name && /^ViaProxy-.*\.jar$/i.test(a.name) && !a.name.includes('sources'))
  if (!asset || !asset.browser_download_url) {
    throw new Error('No se encontró el .jar de ViaProxy en GitHub Releases.')
  }
  await downloadFile(asset.browser_download_url, cached)
  pushRingLog(state.botLogs, `[ViaProxy] Descargado ${asset.name} correctamente.`)
  return cached
}

async function ensureViaProxyIfRequested(cfg) {
  const needsVia = Boolean(cfg.useViaProxy) || isUnsupportedMineflayerVersion(cfg.version)
  if (!needsVia) return { active: false }

  const parsedTarget = parseHostAndPort(cfg.host, cfg.port)
  const targetHost = parsedTarget.host
  const targetPort = parsedTarget.port
  const targetAddr = `${targetHost}:${targetPort}`

  // Si ya hay un ViaProxy corriendo apuntando a otro servidor, reiniciarlo
  if (state.viaProxyProc && state.viaProxyTarget !== targetAddr) {
    killProcTree(state.viaProxyProc)
    state.viaProxyProc = null
    state.viaProxyTarget = ''
    await waitForPortFree(25568, 4000)
  }

  if (state.viaProxyProc && state.viaProxyTarget === targetAddr && await isPortOpen('127.0.0.1', 25568, 400)) {
    pushRingLog(state.botLogs, `[ViaProxy] Ya activo en 127.0.0.1:25568 -> ${targetAddr}.`)
    return { active: true, host: '127.0.0.1', port: 25568, version: '1.21.11' }
  }

  const jarPath = await ensureViaProxyJar()
  const vpDir = path.join(DATA_DIR, 'viaproxy')
  if (!fs.existsSync(vpDir)) fs.mkdirSync(vpDir, { recursive: true })
  const yml = [
    'bind-address: 127.0.0.1:25568',
    `target-address: ${targetAddr}`,
    'target-version: Auto Detect (1.7+ servers)',
    'connect-timeout: 10000',
    'proxy-online-mode: false',
    'auth-method: NONE',
    'chat-signing: false'
  ].join('\n') + '\n'
  fs.writeFileSync(path.join(vpDir, 'viaproxy.yml'), yml, 'utf8')

  const targetVersionArg = isUnsupportedMineflayerVersion(cfg.version)
    ? String(cfg.version).trim()
    : 'Auto Detect (1.7+ servers)'

  pushRingLog(state.botLogs, `[ViaProxy] Iniciando puente 127.0.0.1:25568 -> ${targetAddr} (${targetVersionArg})...`)
  const javaBin = await ensureJava21Binary().catch(() => findExistingJava21() || 'java')
  const vp = spawn(javaBin, [
    '-jar', jarPath, 'cli',
    '--bind-address', '127.0.0.1:25568',
    '--target-address', targetAddr,
    '--target-version', targetVersionArg,
    '--auth-method', 'NONE'
  ], {
    cwd: vpDir,
    windowsHide: true
  })
  vp.on('error', (err) => {
    pushRingLog(state.botLogs, `[ViaProxy] Error iniciando Java: ${err.message}`)
    if (state.viaProxyProc === vp) {
      state.viaProxyProc = null
      state.viaProxyTarget = ''
    }
  })
  state.viaProxyProc = vp
  state.viaProxyTarget = targetAddr
  attachLineReader(vp.stdout, (l) => pushRingLog(state.botLogs, `[ViaProxy] ${l}`))
  attachLineReader(vp.stderr, (l) => pushRingLog(state.botLogs, `[ViaProxy] ${l}`))
  vp.on('exit', () => {
    if (state.viaProxyProc === vp) {
      state.viaProxyProc = null
      state.viaProxyTarget = ''
    }
  })
  for (let i = 0; i < 30; i++) {
    if (await isPortOpen('127.0.0.1', 25568, 500)) {
      pushRingLog(state.botLogs, `[ViaProxy] Puente listo en 127.0.0.1:25568 -> ${targetAddr}.`)
      return { active: true, host: '127.0.0.1', port: 25568, version: '1.21.11' }
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  pushRingLog(state.botLogs, '[ViaProxy] Aviso: ViaProxy tardó en abrir el puerto 25568, intentando conectar...')
  return { active: true, host: '127.0.0.1', port: 25568, version: '1.21.11' }
}

async function startBotProcess(overrides = {}) {
  stopBotProcess()
  const cfg = { ...loadConfig(), ...overrides }
  const parsedAddr = parseHostAndPort(cfg.host, cfg.port)
  cfg.host = parsedAddr.host
  cfg.port = parsedAddr.port
  const effectiveKey = String(cfg.geminiApiKey || process.env.GEMINI_API_KEY || '').trim()
  if (!effectiveKey) {
    throw new Error('La Clave de IA Gemini es obligatoria para iniciar el bot.')
  }
  const vp = await ensureViaProxyIfRequested(cfg)

  const isPackaged = Boolean(process.versions && process.versions.electron && !process.defaultApp)
  const botDataDir = overrides.botDataDir || (isPackaged ? path.join(DATA_DIR, 'bot-data') : '')

  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    BOT_HOST: vp.active ? vp.host : String(cfg.host || '127.0.0.1'),
    BOT_PORT: vp.active ? String(vp.port) : String(cfg.port || 25565),
    BOT_USERNAME: String(cfg.username || 'Gemini'),
    BOT_AUTH: String(cfg.auth || 'offline'),
    BOT_VERSION: vp.active ? vp.version : String(cfg.version || 'auto'),
    GEMINI_API_KEY: String(cfg.geminiApiKey || ''),
    BOT_PERSONALITY: String(cfg.botPersonality || 'amigable'),
    DISCORD_WEBHOOK: String(cfg.discordWebhook || ''),
    ALLOW_TP: cfg.allowTp === false ? 'false' : 'true',
    ALLOWED_PLAYERS: String(cfg.allowedPlayers || ''),
    DASHBOARD_PORT: '3000',
    DASHBOARD_HOST: '0.0.0.0'
  }
  if (botDataDir) {
    env.BOT_DATA_DIR = botDataDir
  }

  state.botLastError = ''
  pushRingLog(state.botLogs, `Iniciando ${env.BOT_USERNAME} -> ${env.BOT_HOST}:${env.BOT_PORT} (v=${env.BOT_VERSION}${vp.active ? ', vía ViaProxy -> ' + cfg.host + ':' + cfg.port : ''})...`)
  const child = spawn(process.execPath, [path.join(ROOT_DIR, 'bot.js')], {
    cwd: ROOT_DIR,
    env,
    windowsHide: true
  })
  state.botProc = child
  state.botStartedAt = Date.now()
  state.botLaunchSeq = (state.botLaunchSeq || 0) + 1
  const myLaunchSeq = state.botLaunchSeq
  let autoViaFallbackTriggered = false

  const captureBotLine = (l, isErr = false) => {
    pushRingLog(state.botLogs, isErr ? `[ERR] ${l}` : l)
    if (/(ECONNREFUSED|ENOTFOUND|ETIMEDOUT|kicked|Error en el bot|SyntaxError|Cannot find module|unsupported protocol version|No data available for version)/i.test(l)) {
      state.botLastError = String(l).trim().slice(0, 180)
    }
    const verMatch = String(l).match(/(?:No data available for version|unsupported protocol version:?)\s*([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i)
    const needsAutoVia = Boolean(verMatch) || /(No data available for version|unsupported protocol version|Outdated client|Outdated server|Incompatible client|incompatible protocol)/i.test(l)
    if (!vp.active && !autoViaFallbackTriggered && needsAutoVia) {
      autoViaFallbackTriggered = true
      const detectedVer = verMatch ? verMatch[1] : cfg.version
      pushRingLog(state.botLogs, `[Auto-Config] Versión incompatible (${detectedVer || 'nueva'}) detectada. Activando ViaProxy automáticamente (Java + puente -> 1.21.11)...`)
      setTimeout(() => {
        if (state.botLaunchSeq === myLaunchSeq) {
          startBotProcess({
            ...overrides,
            host: cfg.host,
            port: cfg.port,
            version: detectedVer || cfg.version,
            useViaProxy: true
          }).catch((err) => {
            state.botLastError = `Error activando ViaProxy: ${err.message}`
            pushRingLog(state.botLogs, `[ERR] ${state.botLastError}`)
          })
        }
      }, 250)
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

async function ensureExtraPluginJar(pluginKey) {
  ensureDirs()
  const pDir = path.join(CACHE_DIR, 'plugins')
  if (!fs.existsSync(pDir)) fs.mkdirSync(pDir, { recursive: true })

  const downloadFromModrinth = async (slug, fileName) => {
    const dest = path.join(pDir, fileName)
    if (fs.existsSync(dest) && fs.statSync(dest).size > 50 * 1024) return dest
    const versions = await fetchJson(`https://api.modrinth.com/v2/project/${slug}/version?loaders=%5B%22paper%22%2C%22spigot%22%2C%22bukkit%22%5D`)
    const latest = Array.isArray(versions) ? versions.find((v) => v?.files?.[0]?.url) : null
    const dlUrl = latest?.files?.[0]?.url || ''
    if (!dlUrl) throw new Error(`No se encontró ${slug} en Modrinth`)
    await downloadFile(dlUrl, dest)
    return dest
  }

  if (pluginKey === 'geyser') {
    const gDest = path.join(pDir, 'Geyser-Spigot.jar')
    const fDest = path.join(pDir, 'floodgate-spigot.jar')
    if (!fs.existsSync(gDest) || fs.statSync(gDest).size < 500 * 1024) {
      await downloadFile('https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/spigot', gDest)
    }
    if (!fs.existsSync(fDest) || fs.statSync(fDest).size < 100 * 1024) {
      await downloadFile('https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest/downloads/spigot', fDest)
    }
    return [gDest, fDest]
  }
  if (pluginKey === 'skins') {
    return [await downloadFromModrinth('skinsrestorer', 'SkinsRestorer.jar')]
  }
  if (pluginKey === 'essentials') {
    return [await downloadFromModrinth('essentialsx', 'EssentialsX.jar')]
  }
  return []
}

function sendDiscordWebhook(webhookUrl, title, description) {
  const url = String(webhookUrl || '').trim()
  if (!/^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\//i.test(url)) return
  try {
    const payload = JSON.stringify({
      username: 'Minecraft Bot Companion',
      embeds: [{ title: String(title), description: String(description), color: 0x007acc, timestamp: new Date().toISOString() }]
    })
    const u = new URL(url)
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'User-Agent': HTTP_USER_AGENT
      }
    }, (res) => { res.resume() })
    req.on('error', () => {})
    req.write(payload)
    req.end()
  } catch (_) {}
}

function getSystemMetrics() {
  const totalMem = os.totalmem()
  const freeMem = os.freemem()
  const usedMem = totalMem - freeMem
  const cpus = os.cpus() || []
  return {
    ramUsedGb: Number((usedMem / (1024 ** 3)).toFixed(1)),
    ramTotalGb: Number((totalMem / (1024 ** 3)).toFixed(1)),
    ramPct: Math.round((usedMem / totalMem) * 100),
    cpuCount: cpus.length,
    cpuModel: cpus[0]?.model || '',
    worldRunning: state.world.running,
    worldRamGb: Number(loadConfig().worldRamGb) || 2
  }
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
      sendDiscordWebhook(loadConfig().discordWebhook, 'Mundo en línea', `Mundo **${state.world.worldName}** listo.\nIP Pública: \`${tcpMatch[1]}\``)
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

function listSavedWorlds() {
  ensureDirs()
  const worlds = []
  let entries = []
  try {
    entries = fs.readdirSync(WORLDS_DIR, { withFileTypes: true })
  } catch (_) {
    return worlds
  }
  for (const ent of entries) {
    if (!ent.isDirectory()) continue
    const name = ent.name
    const wDir = path.join(WORLDS_DIR, name)
    let meta = {}
    const metaPath = path.join(wDir, 'world-meta.json')
    try {
      if (fs.existsSync(metaPath)) {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
      }
    } catch (_) {}
    let statMtime = 0
    try { statMtime = fs.statSync(wDir).mtimeMs } catch (_) {}
    const isActive = Boolean(state.world.running && state.world.worldName === name)
    worlds.push({
      name,
      gamemode: meta.gamemode || 'survival',
      difficulty: meta.difficulty || 'normal',
      version: meta.version || '1.21.11',
      allowTp: meta.allowTp !== false,
      createdAt: meta.createdAt || statMtime,
      lastPlayedAt: meta.lastPlayedAt || statMtime,
      active: isActive,
      phase: isActive ? state.world.phase : 'guardado'
    })
  }
  worlds.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1
    return (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0)
  })
  return worlds
}

function deleteSavedWorld(rawName) {
  ensureDirs()
  const safeName = String(rawName || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  if (!safeName) throw new Error('Nombre de mundo inválido.')
  const wDir = path.join(WORLDS_DIR, safeName)
  const resolved = path.resolve(wDir)
  if (!resolved.startsWith(path.resolve(WORLDS_DIR) + path.sep)) {
    throw new Error('Ruta de mundo inválida.')
  }
  if (!fs.existsSync(resolved)) {
    throw new Error('Ese mundo no existe.')
  }
  if (state.world.running && state.world.worldName === safeName) {
    stopBotProcess()
    stopWorldProcess()
  }
  fs.rmSync(resolved, { recursive: true, force: true })
  return true
}

function listWorldBackups(rawName) {
  ensureDirs()
  const safeName = String(rawName || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  if (!safeName) return []
  const bDir = path.join(BACKUPS_DIR, safeName)
  if (!fs.existsSync(bDir)) return []
  try {
    return fs.readdirSync(bDir)
      .filter((f) => f.endsWith('.zip') || f.endsWith('.tar.gz'))
      .map((file) => {
        const st = fs.statSync(path.join(bDir, file))
        return { file, sizeBytes: st.size, createdAt: st.mtimeMs }
      })
      .sort((a, b) => b.createdAt - a.createdAt)
  } catch (_) {
    return []
  }
}

async function createWorldBackup(rawName) {
  ensureDirs()
  const safeName = String(rawName || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  if (!safeName) throw new Error('Nombre de mundo inválido.')
  const wDir = path.join(WORLDS_DIR, safeName)
  if (!fs.existsSync(wDir)) throw new Error('Ese mundo no existe.')
  const bDir = path.join(BACKUPS_DIR, safeName)
  if (!fs.existsSync(bDir)) fs.mkdirSync(bDir, { recursive: true })

  if (state.world.running && state.world.worldName === safeName && state.worldProc) {
    try { state.worldProc.stdin.write('save-all flush\n') } catch (_) {}
    await new Promise((r) => setTimeout(r, 1200))
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const ext = IS_WIN ? 'zip' : 'tar.gz'
  const fileName = `${safeName}_${stamp}.${ext}`
  const destPath = path.join(bDir, fileName)

  await new Promise((resolve, reject) => {
    const proc = IS_WIN
      ? spawn('powershell.exe', [
          '-NoProfile', '-Command',
          `Compress-Archive -Path '${path.join(wDir, '*').replace(/'/g, "''")}' -DestinationPath '${destPath.replace(/'/g, "''")}' -Force`
        ], { windowsHide: true })
      : spawn('tar', ['-czf', destPath, '-C', wDir, '.'], { windowsHide: true })
    proc.on('error', reject)
    proc.on('exit', (code) => {
      if (code === 0 && fs.existsSync(destPath)) resolve()
      else reject(new Error(`Error creando backup (código ${code})`))
    })
  })
  return { file: fileName, backups: listWorldBackups(safeName) }
}

async function restoreWorldBackup(rawName, fileName) {
  ensureDirs()
  const safeName = String(rawName || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  const safeFile = path.basename(String(fileName || ''))
  if (!safeName || !safeFile) throw new Error('Parámetros de restauración inválidos.')
  const srcPath = path.join(BACKUPS_DIR, safeName, safeFile)
  if (!fs.existsSync(srcPath)) throw new Error('Backup no encontrado.')
  const wDir = path.join(WORLDS_DIR, safeName)

  if (state.world.running && state.world.worldName === safeName) {
    stopBotProcess()
    stopWorldProcess()
    await new Promise((r) => setTimeout(r, 1500))
  }
  if (!fs.existsSync(wDir)) fs.mkdirSync(wDir, { recursive: true })

  await new Promise((resolve, reject) => {
    const proc = safeFile.endsWith('.zip') && IS_WIN
      ? spawn('powershell.exe', [
          '-NoProfile', '-Command',
          `Expand-Archive -Path '${srcPath.replace(/'/g, "''")}' -DestinationPath '${wDir.replace(/'/g, "''")}' -Force`
        ], { windowsHide: true })
      : spawn('tar', ['-xzf', srcPath, '-C', wDir], { windowsHide: true })
    proc.on('error', reject)
    proc.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`Error restaurando backup (código ${code})`))
    })
  })
  return { ok: true }
}

function sendWorldServerCommand(cmd) {
  if (!state.worldProc || !state.world.running) {
    throw new Error('No hay ningún mundo PaperMC activo.')
  }
  const clean = String(cmd || '').replace(/[\r\n]+/g, ' ').trim()
  if (!clean) throw new Error('Comando vacío.')
  state.worldProc.stdin.write(clean + '\n')
  pushRingLog(state.world.logs, `[CMD] > ${clean}`)
  return true
}

function listSquadMembers() {
  return state.squad.map((m) => ({
    id: m.id,
    username: m.username,
    role: m.role,
    slot: m.slot,
    dashboardPort: m.dashboardPort,
    running: Boolean(m.proc && !m.proc.killed),
    startedAt: m.startedAt,
    lastLog: m.logs[m.logs.length - 1] || ''
  }))
}

function stopSquadMember(id) {
  const idx = state.squad.findIndex((m) => m.id === id)
  if (idx === -1) return false
  const member = state.squad[idx]
  if (member.proc) killProcTree(member.proc)
  state.squad.splice(idx, 1)
  return true
}

function stopAllSquadMembers() {
  for (const m of state.squad) {
    if (m.proc) killProcTree(m.proc)
  }
  state.squad = []
}

async function startSquadMember({ username, role = 'miner', worldName = '' } = {}) {
  const cfg = loadConfig()
  const apiKey = String(cfg.geminiApiKey || process.env.GEMINI_API_KEY || '').trim()
  if (!apiKey) throw new Error('La Clave de IA Gemini es obligatoria para iniciar bots del escuadrón.')

  if (!state.world.running || !state.worldProc) {
    throw new Error('Primero debes iniciar uno de tus mundos en la pestaña "Mundos" para agregar bots del escuadrón.')
  }
  const activeWorld = state.world.worldName
  if (worldName && worldName !== activeWorld) {
    throw new Error(`El mundo "${worldName}" no está activo. Actualmente está activo "${activeWorld}".`)
  }

  const usedSlots = new Set(state.squad.map((m) => m.slot))
  let slot = 1
  while (usedSlots.has(slot)) slot++

  const cleanUser = String(username || `Bot_${role}_${slot}`).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 16) || `Bot${slot}`
  const dashPort = 3000 + slot
  const host = '127.0.0.1'
  const port = String(state.world.port || 25565)
  const version = String(cfg.worldVersion || '1.21.11')
  const botDataDir = path.join(WORLDS_DIR, activeWorld, `bot-data-${cleanUser}`)

  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    BOT_HOST: host,
    BOT_PORT: port,
    BOT_USERNAME: cleanUser,
    BOT_AUTH: 'offline',
    BOT_VERSION: version,
    BOT_ROLE: String(role || 'miner'),
    BOT_SLOT: String(slot),
    GEMINI_API_KEY: apiKey,
    ALLOW_TP: cfg.allowTp === false ? 'false' : 'true',
    ALLOWED_PLAYERS: String(cfg.allowedPlayers || ''),
    DASHBOARD_PORT: String(dashPort),
    DASHBOARD_HOST: '0.0.0.0',
    BOT_DATA_DIR: botDataDir
  }

  if (cfg.allowTp !== false && state.worldProc) {
    try { state.worldProc.stdin.write(`op ${cleanUser}\n`) } catch (_) {}
  }

  const child = spawn(process.execPath, [path.join(ROOT_DIR, 'bot.js')], {
    cwd: ROOT_DIR,
    env,
    windowsHide: true
  })

  const member = {
    id: `${cleanUser}_${Date.now()}`,
    username: cleanUser,
    role: String(role || 'miner'),
    slot,
    dashboardPort: dashPort,
    proc: child,
    startedAt: Date.now(),
    logs: []
  }
  state.squad.push(member)

  attachLineReader(child.stdout, (l) => pushRingLog(member.logs, l, 40))
  attachLineReader(child.stderr, (l) => pushRingLog(member.logs, `[ERR] ${l}`, 40))
  child.on('error', (err) => pushRingLog(member.logs, `[ERR] ${err.message}`, 40))
  child.on('exit', () => {
    const idx = state.squad.indexOf(member)
    if (idx !== -1) state.squad.splice(idx, 1)
  })
  return { id: member.id, username: cleanUser, role: member.role, slot, dashboardPort: dashPort }
}

async function checkGithubUpdates() {
  const pkgPath = path.join(ROOT_DIR, 'package.json')
  let localVersion = '1.0.0'
  try { localVersion = JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version || '1.0.0' } catch (_) {}
  const latestCommit = await fetchJson('https://api.github.com/repos/CaracheoAdan/mineflayer-companion-bot-/commits/main')
  return {
    localVersion,
    latestSha: String(latestCommit?.sha || '').slice(0, 7),
    latestDate: latestCommit?.commit?.author?.date || '',
    latestMessage: String(latestCommit?.commit?.message || '').split('\n')[0],
    repoUrl: 'https://github.com/CaracheoAdan/mineflayer-companion-bot-'
  }
}

function isPortInUse(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const tester = net.createConnection({ port, host })
    let settled = false
    const done = (val) => {
      if (settled) return
      settled = true
      try { tester.destroy() } catch (_) {}
      resolve(val)
    }
    tester.once('connect', () => done(true))
    tester.once('error', () => done(false))
    setTimeout(() => done(false), 600)
  })
}

async function waitForPortFree(port, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (!(await isPortInUse(port))) return true
    await new Promise((r) => setTimeout(r, 350))
  }
  return !(await isPortInUse(port))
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

async function stopWorldProcessAndWait(worldPort = 25565) {
  stopBotProcess()
  stopAllSquadMembers()
  if (state.playitProc) {
    killProcTree(state.playitProc)
    state.playitProc = null
  }
  const ref = state.worldProc
  state.worldProc = null
  if (ref && !ref.killed) {
    await new Promise((resolve) => {
      let done = false
      const finish = () => { if (!done) { done = true; resolve() } }
      ref.once('exit', finish)
      try { ref.stdin.write('stop\n') } catch (_) {}
      setTimeout(() => {
        if (!done) killProcTree(ref)
      }, 3500)
      setTimeout(finish, 6000)
    })
  }
  state.world.running = false
  state.world.phase = 'detenido'
  state.world.publicIp = ''
  state.world.playitClaimUrl = ''
  await waitForPortFree(worldPort, 6000)
}

function resolveUniqueNewWorldName(baseSafeName) {
  ensureDirs()
  if (!fs.existsSync(path.join(WORLDS_DIR, baseSafeName))) return baseSafeName
  for (let i = 2; i <= 99; i++) {
    const candidate = `${baseSafeName.slice(0, 28)}_${i}`
    if (!fs.existsSync(path.join(WORLDS_DIR, candidate))) return candidate
  }
  return `${baseSafeName.slice(0, 22)}_${Date.now().toString().slice(-6)}`
}

async function createAndStartWorld(params = {}) {
  const worldPort = 25565
  await stopWorldProcessAndWait(worldPort)
  if (await isPortInUse(worldPort)) {
    throw new Error(`El puerto ${worldPort} sigue ocupado por otro servidor de Minecraft. Ciérralo antes de iniciar un mundo nuevo.`)
  }

  const cfg = loadConfig()
  const rawName = String(params.worldName || cfg.worldName || 'MiMundoBot').trim()
  const baseSafeName = rawName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'MiMundoBot'
  const isNewWorld = Boolean(params.isNew)
  const safeName = isNewWorld ? resolveUniqueNewWorldName(baseSafeName) : baseSafeName
  const gamemode = ['survival', 'creative', 'adventure'].includes(params.worldGamemode) ? params.worldGamemode : (cfg.worldGamemode || 'survival')
  const difficulty = ['peaceful', 'easy', 'normal', 'hard'].includes(params.worldDifficulty) ? params.worldDifficulty : (cfg.worldDifficulty || 'normal')
  const worldVersion = String(params.worldVersion || cfg.worldVersion || '1.21.11').replace(/[^0-9.a-zA-Z-]/g, '') || '1.21.11'
  const worldRamGb = Math.max(1, Math.min(16, Number(params.worldRamGb || cfg.worldRamGb || 2)))
  const worldPlugins = { ...(cfg.worldPlugins || {}), ...(params.worldPlugins || {}) }
  const allowTp = params.allowTp !== undefined ? Boolean(params.allowTp) : Boolean(cfg.allowTp)
  const customSeed = params.worldSeed !== undefined && String(params.worldSeed).trim() !== ''
    ? String(params.worldSeed).trim().slice(0, 64)
    : ''

  state.world = {
    running: true,
    phase: 'Preparando mundo...',
    worldName: safeName,
    port: worldPort,
    bedrockEnabled: Boolean(worldPlugins.geyser),
    bedrockPort: 19132,
    publicIp: '',
    playitClaimUrl: '',
    logs: []
  }

  const worldDir = path.join(WORLDS_DIR, safeName)
  const isFreshDir = !fs.existsSync(path.join(worldDir, safeName, 'level.dat'))
  if (!fs.existsSync(worldDir)) fs.mkdirSync(worldDir, { recursive: true })
  let prevMeta = {}
  const metaPath = path.join(worldDir, 'world-meta.json')
  try {
    if (fs.existsSync(metaPath)) {
      prevMeta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
    }
  } catch (_) {}
  const effectiveSeed = customSeed || prevMeta.seed || (isFreshDir ? String(Math.floor(Math.random() * 8999999999999) + 1000000000000) : '')
  try {
    fs.writeFileSync(metaPath, JSON.stringify({
      name: safeName,
      gamemode,
      difficulty,
      version: worldVersion,
      allowTp,
      seed: effectiveSeed,
      createdAt: prevMeta.createdAt || Date.now(),
      lastPlayedAt: Date.now()
    }, null, 2), 'utf8')
  } catch (_) {}

  const javaBin = await ensureJava21Binary()
  const jarPath = await ensurePaperJar(worldVersion)
  const pluginsDir = path.join(worldDir, 'plugins')
  if (!fs.existsSync(pluginsDir)) fs.mkdirSync(pluginsDir, { recursive: true })
  try {
    const viaJar = await ensureViaVersionJar()
    fs.copyFileSync(viaJar, path.join(pluginsDir, 'ViaVersion.jar'))
    pushRingLog(state.world.logs, '[Plugins] ViaVersion instalado en plugins/ (acepta clientes 1.21.11 -> 26.3).')
  } catch (err) {
    pushRingLog(state.world.logs, `[Plugins] Aviso ViaVersion: ${err.message}`)
  }

  for (const [key, enabled] of Object.entries(worldPlugins)) {
    if (!enabled) continue
    try {
      state.world.phase = `Instalando plugin ${key}...`
      const jars = await ensureExtraPluginJar(key)
      for (const j of jars) {
        fs.copyFileSync(j, path.join(pluginsDir, path.basename(j)))
      }
      if (key === 'geyser') {
        const geyserCfgDir = path.join(pluginsDir, 'Geyser-Spigot')
        const geyserCfgPath = path.join(geyserCfgDir, 'config.yml')
        if (!fs.existsSync(geyserCfgDir)) fs.mkdirSync(geyserCfgDir, { recursive: true })
        if (fs.existsSync(geyserCfgPath)) {
          try {
            let yml = fs.readFileSync(geyserCfgPath, 'utf8')
            yml = yml.replace(/auth-type:\s*\w+/i, 'auth-type: floodgate')
            fs.writeFileSync(geyserCfgPath, yml, 'utf8')
          } catch (_) {}
        }
      }
      pushRingLog(state.world.logs, `[Plugins] ${key} instalado correctamente.`)
    } catch (err) {
      pushRingLog(state.world.logs, `[Plugins] Aviso ${key}: ${err.message}`)
    }
  }
  fs.writeFileSync(path.join(worldDir, 'eula.txt'), 'eula=true\n', 'utf8')
  const props = [
    `level-name=${safeName}`,
    ...(effectiveSeed ? [`level-seed=${effectiveSeed}`] : []),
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

  state.world.phase = `Iniciando servidor PaperMC (${worldRamGb} GB RAM)...`
  pushRingLog(state.world.logs, `Arrancando servidor en ${worldDir} con ${worldRamGb} GB RAM...`)

  const mcProc = spawn(javaBin, [`-Xms${Math.min(1, worldRamGb)}G`, `-Xmx${worldRamGb}G`, '-jar', jarPath, '--nogui'], {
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
        worldVersion: body.worldVersion !== undefined ? String(body.worldVersion).trim() || '1.21.11' : (cfg.worldVersion || '1.21.11'),
        worldRamGb: body.worldRamGb !== undefined ? Math.max(1, Math.min(16, Number(body.worldRamGb) || 2)) : (cfg.worldRamGb || 2),
        worldPlugins: body.worldPlugins && typeof body.worldPlugins === 'object' ? { ...(cfg.worldPlugins || {}), ...body.worldPlugins } : (cfg.worldPlugins || {}),
        botPersonality: body.botPersonality !== undefined ? String(body.botPersonality) : (cfg.botPersonality || 'amigable'),
        ttsEnabled: body.ttsEnabled !== undefined ? Boolean(body.ttsEnabled) : Boolean(cfg.ttsEnabled),
        discordWebhook: body.discordWebhook !== undefined ? String(body.discordWebhook).trim() : (cfg.discordWebhook || '')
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
        bedrockEnabled: Boolean(state.world.bedrockEnabled),
        bedrockAddress: `${lanIp}:${state.world.bedrockPort || 19132}`,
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

  if (req.method === 'GET' && pathname === '/api/system/metrics') {
    return sendJson(res, 200, getSystemMetrics())
  }

  if (req.method === 'GET' && pathname === '/api/profiles') {
    const list = Array.isArray(cfg.serverProfiles) ? cfg.serverProfiles : []
    return sendJson(res, 200, { profiles: list })
  }

  if (req.method === 'POST' && pathname === '/api/profiles') {
    try {
      const body = await readJsonBody(req)
      const list = Array.isArray(cfg.serverProfiles) ? [...cfg.serverProfiles] : []
      const host = String(body.host || '').trim()
      if (!host) return sendJson(res, 400, { error: 'IP del servidor requerida.' })
      const name = String(body.name || host).trim().slice(0, 32)
      const entry = {
        id: String(body.id || `srv_${Date.now()}`),
        name,
        host,
        port: Number(body.port) || 25565,
        username: String(body.username || 'Gemini').trim() || 'Gemini',
        version: String(body.version || 'auto'),
        auth: String(body.auth || 'offline')
      }
      const existingIdx = list.findIndex((p) => p.name.toLowerCase() === name.toLowerCase() || (p.host === entry.host && p.port === entry.port))
      if (existingIdx >= 0) list[existingIdx] = entry
      else list.unshift(entry)
      saveConfig({ ...cfg, serverProfiles: list.slice(0, 20) })
      return sendJson(res, 200, { ok: true, profiles: list.slice(0, 20) })
    } catch (err) {
      return sendJson(res, 400, { error: err.message })
    }
  }

  if (req.method === 'POST' && pathname === '/api/profiles/delete') {
    try {
      const body = await readJsonBody(req)
      const list = (Array.isArray(cfg.serverProfiles) ? cfg.serverProfiles : []).filter((p) => p.id !== body.id)
      saveConfig({ ...cfg, serverProfiles: list })
      return sendJson(res, 200, { ok: true, profiles: list })
    } catch (err) {
      return sendJson(res, 400, { error: err.message })
    }
  }

  if (req.method === 'GET' && pathname === '/api/worlds') {
    return sendJson(res, 200, { worlds: listSavedWorlds() })
  }

  if (req.method === 'POST' && pathname === '/api/worlds/delete') {
    try {
      const body = await readJsonBody(req)
      deleteSavedWorld(body.worldName)
      return sendJson(res, 200, { ok: true, worlds: listSavedWorlds() })
    } catch (err) {
      return sendJson(res, 400, { error: err.message })
    }
  }

  if (req.method === 'GET' && pathname === '/api/worlds/backups') {
    const name = urlObj.searchParams.get('worldName') || ''
    return sendJson(res, 200, { backups: listWorldBackups(name) })
  }

  if (req.method === 'POST' && pathname === '/api/worlds/backup') {
    try {
      const body = await readJsonBody(req)
      const resB = await createWorldBackup(body.worldName)
      return sendJson(res, 200, { ok: true, ...resB })
    } catch (err) {
      return sendJson(res, 400, { error: err.message })
    }
  }

  if (req.method === 'POST' && pathname === '/api/worlds/restore') {
    try {
      const body = await readJsonBody(req)
      await restoreWorldBackup(body.worldName, body.file)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 400, { error: err.message })
    }
  }

  if (req.method === 'POST' && pathname === '/api/world/command') {
    try {
      const body = await readJsonBody(req)
      sendWorldServerCommand(body.command)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 400, { error: err.message })
    }
  }

  if (req.method === 'GET' && pathname === '/api/squad') {
    return sendJson(res, 200, { squad: listSquadMembers() })
  }

  if (req.method === 'POST' && pathname === '/api/squad/start') {
    try {
      const body = await readJsonBody(req)
      const member = await startSquadMember(body)
      return sendJson(res, 200, { ok: true, member, squad: listSquadMembers() })
    } catch (err) {
      return sendJson(res, 400, { error: err.message })
    }
  }

  if (req.method === 'POST' && pathname === '/api/squad/stop') {
    try {
      const body = await readJsonBody(req)
      if (body.all) stopAllSquadMembers()
      else stopSquadMember(body.id)
      return sendJson(res, 200, { ok: true, squad: listSquadMembers() })
    } catch (err) {
      return sendJson(res, 400, { error: err.message })
    }
  }

  if (req.method === 'GET' && pathname === '/api/updates/check') {
    try {
      const info = await checkGithubUpdates()
      return sendJson(res, 200, info)
    } catch (err) {
      return sendJson(res, 500, { error: err.message })
    }
  }

  if (req.method === 'POST' && pathname === '/api/world/stop') {
    stopBotProcess()
    stopAllSquadMembers()
    stopWorldProcess()
    return sendJson(res, 200, { ok: true })
  }

  sendJson(res, 404, { error: 'Ruta no encontrada' })
})

function cleanupAll() {
  stopBotProcess()
  stopAllSquadMembers()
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
