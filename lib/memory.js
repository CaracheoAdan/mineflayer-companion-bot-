const fs = require('fs')
const path = require('path')

const BOT_DATA_DIR = process.env.BOT_DATA_DIR || path.join(__dirname, '..')
try { if (!fs.existsSync(BOT_DATA_DIR)) fs.mkdirSync(BOT_DATA_DIR, { recursive: true }) } catch (_) {}
const MEMORY_FILE = path.join(BOT_DATA_DIR, 'memory.json')

function defaultMemory() {
  return {
    oreSpots: {},
    dangerZones: [],
    yLayerStats: {},
    combatStats: {},
    skills: {},
    reflections: [],
    curriculum: {
      completed: [],
      activeGoal: null,
      lastUpdated: 0
    },
    tuning: {
      placeDelayMs: 22,
      reachDist: 4.4,
      placeOk: 0,
      placeFail: 0,
      bestBlocksPerMin: 0
    },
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
        curriculum: { ...defaultMemory().curriculum, ...(raw.curriculum || {}) },
        tuning: { ...defaultMemory().tuning, ...(raw.tuning || {}) },
        oreSpots: raw.oreSpots || {},
        yLayerStats: raw.yLayerStats || {},
        combatStats: raw.combatStats || {},
        skills: raw.skills || {},
        dangerZones: Array.isArray(raw.dangerZones) ? raw.dangerZones : [],
        lessons: Array.isArray(raw.lessons) ? raw.lessons : [],
        reflections: Array.isArray(raw.reflections) ? raw.reflections : [],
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

function recordYLayerOre(label, y, count = 1) {
  if (!label || !Number.isFinite(y)) return
  const bucket = Math.round(y / 2) * 2
  if (!state.yLayerStats[label]) state.yLayerStats[label] = {}
  if (!state.yLayerStats[label][bucket]) state.yLayerStats[label][bucket] = { ores: 0, steps: 0 }
  state.yLayerStats[label][bucket].ores += count
  saveMemory()
}

function recordYLayerStep(label, y) {
  if (!label || !Number.isFinite(y)) return
  const bucket = Math.round(y / 2) * 2
  if (!state.yLayerStats[label]) state.yLayerStats[label] = {}
  if (!state.yLayerStats[label][bucket]) state.yLayerStats[label][bucket] = { ores: 0, steps: 0 }
  state.yLayerStats[label][bucket].steps += 1
  if (state.yLayerStats[label][bucket].steps % 10 === 0) saveMemory()
}

function getOptimalY(label, fallbackY, minSafeY = -52) {
  const layers = state.yLayerStats[label]
  if (!layers) return fallbackY
  let bestY = null
  let bestScore = -1
  for (const [yStr, data] of Object.entries(layers)) {
    const y = Number(yStr)
    if (!Number.isFinite(y) || y < minSafeY) continue
    if ((data.ores || 0) < 3) continue
    const rate = (data.ores || 0) / Math.max(10, data.steps || 10)
    if (rate > bestScore) {
      bestScore = rate
      bestY = y
    }
  }
  return bestY !== null ? bestY : fallbackY
}

function recordCombatOutcome(mobName, { killed = false, died = false, damageTaken = 0, tactic = 'melee' } = {}) {
  const mob = String(mobName || '').toLowerCase().trim()
  if (!mob) return
  if (!state.combatStats[mob]) {
    state.combatStats[mob] = { kills: 0, deaths: 0, damageTaken: 0, encounters: 0, bestTactic: tactic }
  }
  const entry = state.combatStats[mob]
  entry.encounters += 1
  if (killed) entry.kills += 1
  if (died) entry.deaths += 1
  entry.damageTaken = Math.round((entry.damageTaken + Math.max(0, damageTaken)) * 10) / 10
  // Si causó muerte o daño promedio alto (>5), recomienda estrategia defensiva/a distancia
  const avgDmg = entry.damageTaken / Math.max(1, entry.encounters)
  if (mob === 'creeper' || entry.deaths > 0 || avgDmg >= 5) {
    entry.bestTactic = mob === 'creeper' ? 'shield_kite' : 'ranged'
  } else if (avgDmg >= 3) {
    entry.bestTactic = 'shield_kite'
  } else {
    entry.bestTactic = tactic || 'melee'
  }
  saveMemory()
}

function getCombatTactic(mobName) {
  const mob = String(mobName || '').toLowerCase().trim()
  return state.combatStats[mob]?.bestTactic || (mob === 'creeper' ? 'shield_kite' : 'melee')
}

function recordSkillOutcome(skillName, success, durationMs = 0) {
  if (!skillName) return
  if (!state.skills[skillName]) {
    state.skills[skillName] = { success: 0, fail: 0, avgMs: 0, lastUsed: 0 }
  }
  const s = state.skills[skillName]
  if (success) s.success += 1
  else s.fail += 1
  const total = s.success + s.fail
  s.avgMs = Math.round(((s.avgMs * (total - 1)) + durationMs) / total)
  s.lastUsed = Date.now()
  saveMemory()
}

function addReflection(event, cause, rule) {
  const cleanRule = String(rule || '').replace(/\s+/g, ' ').trim().slice(0, 160)
  if (!cleanRule || cleanRule.length < 8) return
  state.reflections.push({
    ts: Date.now(),
    event: String(event || 'evento').slice(0, 40),
    cause: String(cause || '').slice(0, 120),
    rule: cleanRule
  })
  state.reflections = state.reflections.slice(-25)
  addLesson(cleanRule)
  saveMemory()
}

function updateCurriculumState(completed, activeGoal) {
  state.curriculum = {
    completed: Array.isArray(completed) ? completed : [],
    activeGoal: activeGoal || null,
    lastUpdated: Date.now()
  }
  saveMemory()
}

function deleteLesson(index) {
  if (index >= 0 && index < state.lessons.length) {
    state.lessons.splice(index, 1)
    saveMemory()
    return true
  }
  return false
}

function recordBuildPlacement(ok) {
  if (!state.tuning) state.tuning = defaultMemory().tuning
  if (ok) state.tuning.placeOk++
  else state.tuning.placeFail++
  const total = state.tuning.placeOk + state.tuning.placeFail
  if (total >= 25) {
    const failRate = state.tuning.placeFail / total
    if (failRate > 0.2) {
      state.tuning.placeDelayMs = Math.min(85, state.tuning.placeDelayMs + 10)
    } else if (failRate < 0.06) {
      state.tuning.placeDelayMs = Math.max(10, state.tuning.placeDelayMs - 4)
    }
    state.tuning.placeOk = 0
    state.tuning.placeFail = 0
    saveMemory()
  }
}

function recordBuildSpeed(blocksPerMin) {
  if (!state.tuning) state.tuning = defaultMemory().tuning
  if (blocksPerMin > (state.tuning.bestBlocksPerMin || 0)) {
    state.tuning.bestBlocksPerMin = Math.round(blocksPerMin)
    saveMemory()
  }
}

function getTuning() {
  return { ...defaultMemory().tuning, ...(state.tuning || {}) }
}

function getLearningSnapshot() {
  return {
    stats: state.stats,
    lessons: state.lessons.slice(-20),
    reflections: state.reflections.slice(-15),
    dangerZones: state.dangerZones.slice(-20),
    yLayerStats: state.yLayerStats,
    combatStats: state.combatStats,
    skills: state.skills,
    curriculum: state.curriculum,
    tuning: getTuning(),
    oreSpots: state.oreSpots
  }
}

module.exports = {
  recordOreSpot,
  getBestOreSpot,
  recordDanger,
  isNearDanger,
  clearDangerZones,
  addLesson,
  deleteLesson,
  recordEvent,
  recordYLayerOre,
  recordYLayerStep,
  getOptimalY,
  recordCombatOutcome,
  getCombatTactic,
  recordSkillOutcome,
  recordBuildPlacement,
  recordBuildSpeed,
  getTuning,
  addReflection,
  updateCurriculumState,
  getLearningSnapshot,
  buildMemorySummaryForAI,
  formatLearnedSummaryForChat
}
