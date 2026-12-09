const fs = require('fs')
const path = require('path')

const BOT_DATA_DIR = process.env.BOT_DATA_DIR || path.join(__dirname, '..')
try { if (!fs.existsSync(BOT_DATA_DIR)) fs.mkdirSync(BOT_DATA_DIR, { recursive: true }) } catch (_) {}
const MEMORY_FILE = path.join(BOT_DATA_DIR, 'memory.json')

function defaultPolicy() {
  return {
    eatAtHealth: 16,
    eatAtFood: 17,
    retreatAtHealth: 7,
    minTorches: 10,
    minFoodReserve: 10,
    crouchOnEdges: true,
    preferShieldMobs: ['creeper', 'skeleton']
  }
}

function defaultMemory() {
  return {
    oreSpots: {},
    dangerZones: [],
    yLayerStats: {},
    combatStats: {},
    skills: {},
    rlStrategies: {},
    heatmap: { danger: {}, resources: {} },
    planLibrary: {},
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
    policy: defaultPolicy(),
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

function normalizeLessonTokens(text) {
  return new Set(
    String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !['para', 'antes', 'con', 'los', 'las', 'del', 'una', 'que', 'por', 'modo'].includes(w))
  )
}

function lessonSimilarity(a, b) {
  const ta = normalizeLessonTokens(a)
  const tb = normalizeLessonTokens(b)
  if (!ta.size || !tb.size) return 0
  let inter = 0
  for (const w of ta) {
    if (tb.has(w)) inter++
  }
  return inter / Math.max(1, ta.size + tb.size - inter)
}

function inferLessonCategory(text, hint = null) {
  if (hint && ['combate', 'mineria', 'construccion', 'supervivencia', 'crafteo', 'exploracion'].includes(hint)) return hint
  const t = String(text || '').toLowerCase()
  if (/zombie|skeleton|esqueleto|creeper|spider|araña|escudo|combate|armadura|espada|arco|mob/.test(t)) return 'combate'
  if (/mina|mineral|diamante|hierro|oro|carbon|capa|y=-|lava|cueva|pico/.test(t)) return 'mineria'
  if (/constru|obra|catedral|castillo|casa|andamio|bloque|cimiento|decora/.test(t)) return 'construccion'
  if (/craft|horno|fundir|mesa|herramienta|cofre|inventario/.test(t)) return 'crafteo'
  if (/explora|bioma|aldea|nether|end|waypoint/.test(t)) return 'exploracion'
  return 'supervivencia'
}

function deduplicateLessonsList(list) {
  const result = []
  for (const item of list || []) {
    if (!item || !item.text) continue
    const clean = String(item.text).replace(/\s+/g, ' ').trim().slice(0, 140)
    if (clean.length < 8) continue
    const cat = inferLessonCategory(clean, item.category)
    const dupIdx = result.findIndex((r) => lessonSimilarity(r.text, clean) >= 0.55)
    if (dupIdx !== -1) {
      result[dupIdx] = { text: clean, category: cat, ts: item.ts || Date.now(), count: (result[dupIdx].count || 1) + 1 }
    } else {
      result.push({ text: clean, category: cat, ts: item.ts || Date.now(), count: item.count || 1 })
    }
  }
  return result.slice(-30)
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
        policy: { ...defaultPolicy(), ...(raw.policy || {}) },
        oreSpots: raw.oreSpots || {},
        yLayerStats: raw.yLayerStats || {},
        combatStats: raw.combatStats || {},
        skills: raw.skills || {},
        rlStrategies: raw.rlStrategies || {},
        heatmap: {
          danger: (raw.heatmap && raw.heatmap.danger) || {},
          resources: (raw.heatmap && raw.heatmap.resources) || {}
        },
        planLibrary: raw.planLibrary || {},
        dangerZones: Array.isArray(raw.dangerZones) ? raw.dangerZones : [],
        lessons: deduplicateLessonsList(Array.isArray(raw.lessons) ? raw.lessons : []),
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

function addLesson(text, category = null) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 140)
  if (!clean || clean.length < 8) return
  const cat = inferLessonCategory(clean, category)
  const dupIdx = state.lessons.findIndex((l) => lessonSimilarity(l.text, clean) >= 0.55)
  if (dupIdx !== -1) {
    state.lessons[dupIdx] = {
      text: clean,
      category: cat,
      ts: Date.now(),
      count: (state.lessons[dupIdx].count || 1) + 1
    }
    saveMemory()
    return
  }
  state.lessons.push({ text: clean, category: cat, ts: Date.now(), count: 1 })
  // Limitar a máximo 6 lecciones por categoría para mantener aprendizaje diverso y útil
  const byCat = {}
  const balanced = []
  for (let i = state.lessons.length - 1; i >= 0; i--) {
    const l = state.lessons[i]
    const lc = l.category || inferLessonCategory(l.text)
    byCat[lc] = (byCat[lc] || 0) + 1
    if (byCat[lc] <= 6) balanced.unshift({ ...l, category: lc })
  }
  state.lessons = balanced.slice(-30)
  console.log(`[Aprendizaje:${cat}] Nueva lección guardada: "${clean}"`)
  saveMemory()
}

function getAdaptivePolicy() {
  return { ...defaultPolicy(), ...(state.policy || {}) }
}

function updateAdaptivePolicy(patch = {}) {
  if (!state.policy) state.policy = defaultPolicy()
  const p = { ...defaultPolicy(), ...state.policy, ...patch }
  p.eatAtHealth = Math.max(12, Math.min(19, Number(p.eatAtHealth) || 16))
  p.eatAtFood = Math.max(14, Math.min(19, Number(p.eatAtFood) || 17))
  p.retreatAtHealth = Math.max(5, Math.min(12, Number(p.retreatAtHealth) || 7))
  p.minTorches = Math.max(8, Math.min(32, Number(p.minTorches) || 10))
  p.minFoodReserve = Math.max(6, Math.min(20, Number(p.minFoodReserve) || 10))
  p.crouchOnEdges = p.crouchOnEdges !== false
  p.preferShieldMobs = Array.isArray(p.preferShieldMobs)
    ? [...new Set(p.preferShieldMobs.map((m) => String(m).toLowerCase()))].slice(0, 12)
    : defaultPolicy().preferShieldMobs
  state.policy = p
  saveMemory()
  return p
}

function adaptPolicyFromEvent(eventType, ctx = {}) {
  const p = getAdaptivePolicy()
  if (eventType === 'death') {
    const mob = ctx.mob ? String(ctx.mob).toLowerCase() : null
    const next = {
      eatAtHealth: Math.min(19, p.eatAtHealth + 1),
      retreatAtHealth: Math.min(11, p.retreatAtHealth + 1)
    }
    if (mob) {
      next.preferShieldMobs = [...new Set([...p.preferShieldMobs, mob])]
    }
    if (ctx.isNight || ctx.inCave) {
      next.minTorches = Math.min(28, p.minTorches + 4)
    }
    if (ctx.lowFood) {
      next.minFoodReserve = Math.min(18, p.minFoodReserve + 2)
      next.eatAtFood = Math.min(19, p.eatAtFood + 1)
    }
    return updateAdaptivePolicy(next)
  }
  if (eventType === 'combat_win' && p.retreatAtHealth > 7 && (ctx.hpAfter || 0) >= 14) {
    return updateAdaptivePolicy({ retreatAtHealth: Math.max(7, p.retreatAtHealth - 1) })
  }
  if (eventType === 'food_shortage') {
    return updateAdaptivePolicy({ minFoodReserve: Math.min(18, p.minFoodReserve + 2) })
  }
  return p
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

function addReflection(event, cause, rule, category = null) {
  const cleanRule = String(rule || '').replace(/\s+/g, ' ').trim().slice(0, 160)
  if (!cleanRule || cleanRule.length < 8) return
  const cat = inferLessonCategory(cleanRule, category)
  const dup = state.reflections.find((r) => lessonSimilarity(r.rule, cleanRule) >= 0.6)
  if (dup) {
    dup.ts = Date.now()
    dup.rule = cleanRule
    dup.cause = String(cause || '').slice(0, 120)
  } else {
    state.reflections.push({
      ts: Date.now(),
      event: String(event || 'evento').slice(0, 40),
      category: cat,
      cause: String(cause || '').slice(0, 120),
      rule: cleanRule
    })
    state.reflections = state.reflections.slice(-30)
  }
  addLesson(cleanRule, cat)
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

function recordStrategyReward(domain, strategy, reward) {
  if (!domain || !strategy || !Number.isFinite(Number(reward))) return null
  if (!state.rlStrategies) state.rlStrategies = {}
  if (!state.rlStrategies[domain]) state.rlStrategies[domain] = {}
  const prev = state.rlStrategies[domain][strategy] || { count: 0, totalReward: 0, qValue: 0, lastUsed: 0 }
  const r = Number(reward)
  prev.count += 1
  prev.totalReward = Math.round((prev.totalReward + r) * 100) / 100
  // Media móvil exponencial para adaptarse rápido a cambios del entorno
  prev.qValue = prev.count === 1 ? r : Math.round((prev.qValue + 0.3 * (r - prev.qValue)) * 100) / 100
  prev.lastUsed = Date.now()
  state.rlStrategies[domain][strategy] = prev
  saveMemory()
  return prev
}

function selectBestStrategy(domain, candidates = [], exploreRate = 0.12) {
  if (!Array.isArray(candidates) || !candidates.length) return null
  const table = (state.rlStrategies && state.rlStrategies[domain]) || {}
  // Probar primero estrategias aún no exploradas
  const untried = candidates.filter((c) => !table[c] || table[c].count === 0)
  if (untried.length > 0 && Math.random() < Math.max(0.35, exploreRate)) {
    return untried[0]
  }
  if (Math.random() < exploreRate && candidates.length > 1) {
    return candidates[Math.floor(Math.random() * candidates.length)]
  }
  let best = candidates[0]
  let bestQ = -Infinity
  for (const c of candidates) {
    const q = table[c] ? table[c].qValue : 0
    if (q > bestQ) {
      bestQ = q
      best = c
    }
  }
  return best
}

function recordHeatmapCell(kind, pos, dim = 'overworld', weight = 1) {
  if (!kind || !pos) return
  if (!state.heatmap) state.heatmap = { danger: {}, resources: {} }
  const cx = Math.floor(Number(pos.x) / 8)
  const cz = Math.floor(Number(pos.z) / 8)
  const key = `${dim}:${cx},${cz}`
  if (kind === 'danger') {
    const prev = state.heatmap.danger[key] || { heat: 0, x: cx * 8 + 4, z: cz * 8 + 4, dim, ts: 0 }
    prev.heat = Math.min(100, Math.round((prev.heat + Math.max(1, Number(weight) || 1)) * 10) / 10)
    prev.ts = Date.now()
    state.heatmap.danger[key] = prev
    const keys = Object.keys(state.heatmap.danger)
    if (keys.length > 80) {
      keys.sort((a, b) => (state.heatmap.danger[a].ts || 0) - (state.heatmap.danger[b].ts || 0))
      for (const oldKey of keys.slice(0, keys.length - 80)) delete state.heatmap.danger[oldKey]
    }
  } else {
    if (!state.heatmap.resources[kind]) state.heatmap.resources[kind] = {}
    const prev = state.heatmap.resources[kind][key] || { heat: 0, x: cx * 8 + 4, y: Math.floor(Number(pos.y) || 64), z: cz * 8 + 4, dim, ts: 0 }
    prev.heat = Math.min(200, Math.round((prev.heat + Math.max(1, Number(weight) || 1)) * 10) / 10)
    prev.ts = Date.now()
    state.heatmap.resources[kind][key] = prev
  }
  saveMemory()
}

function getDangerHeatAt(pos, dim = 'overworld') {
  if (!pos || !state.heatmap || !state.heatmap.danger) return 0
  const cx = Math.floor(Number(pos.x) / 8)
  const cz = Math.floor(Number(pos.z) / 8)
  let total = 0
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const cell = state.heatmap.danger[`${dim}:${cx + dx},${cz + dz}`]
      if (cell) {
        total += (dx === 0 && dz === 0) ? cell.heat : cell.heat * 0.4
      }
    }
  }
  return Math.round(total * 10) / 10
}

function getTopResourceZones(kind, dim = 'overworld', limit = 5) {
  const bucket = state.heatmap?.resources?.[kind]
  if (!bucket) return []
  return Object.values(bucket)
    .filter((c) => c.dim === dim)
    .sort((a, b) => b.heat - a.heat)
    .slice(0, limit)
}

function recordPlanExecution(goalId, steps = [], success = true, durationMs = 0) {
  if (!goalId) return null
  if (!state.planLibrary) state.planLibrary = {}
  const prev = state.planLibrary[goalId] || { goalId, steps: [], success: 0, fail: 0, avgMs: 0, successRate: 0, lastUsed: 0 }
  if (success) prev.success += 1
  else prev.fail += 1
  const total = prev.success + prev.fail
  prev.successRate = Math.round((prev.success / Math.max(1, total)) * 100)
  prev.avgMs = Math.round(((prev.avgMs * (total - 1)) + Math.max(0, Number(durationMs) || 0)) / total)
  if (Array.isArray(steps) && steps.length && (success || !prev.steps.length)) {
    prev.steps = steps.slice(0, 12)
  }
  prev.lastUsed = Date.now()
  state.planLibrary[goalId] = prev
  saveMemory()
  return prev
}

function getBestPlanForGoal(goalId) {
  return (state.planLibrary && state.planLibrary[goalId]) || null
}

function getLearningSnapshot() {
  return {
    stats: state.stats,
    lessons: state.lessons.slice(-30),
    reflections: state.reflections.slice(-20),
    dangerZones: state.dangerZones.slice(-20),
    yLayerStats: state.yLayerStats,
    combatStats: state.combatStats,
    skills: state.skills,
    rlStrategies: state.rlStrategies || {},
    heatmap: state.heatmap || { danger: {}, resources: {} },
    planLibrary: state.planLibrary || {},
    curriculum: state.curriculum,
    tuning: getTuning(),
    policy: getAdaptivePolicy(),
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
  lessonSimilarity,
  getAdaptivePolicy,
  updateAdaptivePolicy,
  adaptPolicyFromEvent,
  recordStrategyReward,
  selectBestStrategy,
  recordHeatmapCell,
  getDangerHeatAt,
  getTopResourceZones,
  recordPlanExecution,
  getBestPlanForGoal,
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
