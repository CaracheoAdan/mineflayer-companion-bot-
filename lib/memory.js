const fs = require('fs')
const path = require('path')

const MEMORY_FILE = path.join(__dirname, '..', 'memory.json')

function defaultMemory() {
  return {
    oreSpots: {},
    dangerZones: [],
    stats: {
      totalMined: {},
      deaths: 0,
      tasksCompleted: 0,
      tasksFailed: 0
    },
    lessons: [],
    recentEvents: []
  }
}

let state = loadMemory()

function loadMemory() {
  try {
    if (fs.existsSync(MEMORY_FILE)) {
      const raw = JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf8'))
      return {
        ...defaultMemory(),
        ...raw,
        stats: { ...defaultMemory().stats, ...(raw.stats || {}) },
        oreSpots: raw.oreSpots || {},
        dangerZones: Array.isArray(raw.dangerZones) ? raw.dangerZones : [],
        lessons: Array.isArray(raw.lessons) ? raw.lessons : [],
        recentEvents: Array.isArray(raw.recentEvents) ? raw.recentEvents : []
      }
    }
  } catch (err) {
    console.error('[Memoria] Error cargando memory.json:', err.message)
  }
  return defaultMemory()
}

function saveMemory() {
  try {
    fs.writeFileSync(MEMORY_FILE, JSON.stringify(state, null, 2), 'utf8')
  } catch (err) {
    console.error('[Memoria] Error guardando memory.json:', err.message)
  }
}

function recordOreSpot(label, pos, dim = 'overworld', count = 1) {
  if (!label || !pos) return
  if (!state.oreSpots[label]) state.oreSpots[label] = []
  const x = Math.floor(pos.x)
  const y = Math.floor(pos.y)
  const z = Math.floor(pos.z)

  const existing = state.oreSpots[label].find(
    (s) => s.dim === dim && Math.hypot(s.x - x, s.y - y, s.z - z) < 16
  )
  if (existing) {
    existing.count += count
    existing.y = Math.round((existing.y + y) / 2)
    existing.ts = Date.now()
  } else {
    state.oreSpots[label].push({ x, y, z, dim, count, ts: Date.now() })
  }

  state.oreSpots[label].sort((a, b) => b.count - a.count)
  state.oreSpots[label] = state.oreSpots[label].slice(0, 10)
  state.stats.totalMined[label] = (state.stats.totalMined[label] || 0) + count
  saveMemory()
}

function getBestOreSpot(label, dim = 'overworld', currentPos = null, maxDist = 250) {
  const spots = state.oreSpots[label]
  if (!spots || !spots.length) return null
  const inDim = spots.filter((s) => s.dim === dim)
  if (!inDim.length) return null
  if (!currentPos) return inDim[0]

  const candidates = inDim
    .map((s) => ({
      ...s,
      dist: Math.hypot(s.x - currentPos.x, s.y - currentPos.y, s.z - currentPos.z)
    }))
    .filter((s) => s.dist <= maxDist)
    .sort((a, b) => (b.count * 10 - b.dist * 0.2) - (a.count * 10 - a.dist * 0.2))

  return candidates[0] || null
}

function recordDanger(pos, dim = 'overworld', reason = 'peligro') {
  if (!pos) return
  const x = Math.floor(pos.x)
  const y = Math.floor(pos.y)
  const z = Math.floor(pos.z)
  const dup = state.dangerZones.find(
    (d) => d.dim === dim && Math.hypot(d.x - x, d.y - y, d.z - z) < 6
  )
  if (dup) {
    dup.reason = reason
    dup.ts = Date.now()
  } else {
    state.dangerZones.push({ x, y, z, dim, reason, ts: Date.now() })
  }
  state.dangerZones = state.dangerZones.slice(-30)
  if (reason === 'muerte') {
    state.stats.deaths = (state.stats.deaths || 0) + 1
  }
  saveMemory()
}

function isNearDanger(pos, dim = 'overworld', radius = 5) {
  if (!pos) return false
  return state.dangerZones.some(
    (d) => d.dim === dim && Math.hypot(d.x - pos.x, d.y - pos.y, d.z - pos.z) <= radius
  )
}

function addLesson(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 140)
  if (!clean || clean.length < 8) return
  const exists = state.lessons.some((l) => l.text.toLowerCase() === clean.toLowerCase())
  if (exists) return
  state.lessons.push({ text: clean, ts: Date.now() })
  state.lessons = state.lessons.slice(-20)
  console.log(`[Aprendizaje] Nueva lección guardada: "${clean}"`)
  saveMemory()
}

function recordEvent(type, detail, success = true) {
  state.recentEvents.push({
    ts: Date.now(),
    type,
    detail: String(detail || '').slice(0, 120),
    success: Boolean(success)
  })
  state.recentEvents = state.recentEvents.slice(-30)
  if (success) state.stats.tasksCompleted++
  else state.stats.tasksFailed++
  saveMemory()
}

function buildMemorySummaryForAI() {
  const parts = []
  const minedEntries = Object.entries(state.stats.totalMined || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k, v]) => `${k}:${v}`)
  if (minedEntries.length) parts.push(`Minado histórico: ${minedEntries.join(', ')}`)
  if (state.stats.deaths > 0) parts.push(`Muertes previas: ${state.stats.deaths}`)

  const knownOres = Object.entries(state.oreSpots)
    .filter(([, arr]) => arr && arr.length)
    .slice(0, 5)
    .map(([k, arr]) => `${k} en (${arr[0].x},${arr[0].y},${arr[0].z})`)
  if (knownOres.length) parts.push(`Vetas conocidas: ${knownOres.join(' | ')}`)

  if (state.lessons.length) {
    const recentLessons = state.lessons.slice(-6).map((l) => `- ${l.text}`).join(' ')
    parts.push(`Lecciones aprendidas: ${recentLessons}`)
  }
  return parts.join(' | ') || 'Sin experiencia previa aún.'
}

function formatLearnedSummaryForChat() {
  const mined = Object.entries(state.stats.totalMined || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k, v]) => `${v} ${k}`)
    .join(', ')
  const oreCount = Object.keys(state.oreSpots).length
  const lastLesson = state.lessons[state.lessons.length - 1]?.text
  const bits = [
    `He completado ${state.stats.tasksCompleted} tareas (${state.stats.deaths} muertes)`,
    mined ? `he picado: ${mined}` : null,
    oreCount ? `conozco vetas de ${oreCount} mineral(es)` : null,
    lastLesson ? `última lección: "${lastLesson}"` : null
  ].filter(Boolean)
  return bits.join(' | ') + '.'
}

function clearDangerZones() {
  state.dangerZones = []
  saveMemory()
}

module.exports = {
  recordOreSpot,
  getBestOreSpot,
  recordDanger,
  isNearDanger,
  clearDangerZones,
  addLesson,
  recordEvent,
  buildMemorySummaryForAI,
  formatLearnedSummaryForChat
}
