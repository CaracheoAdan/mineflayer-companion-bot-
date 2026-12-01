const fs = require('fs')
const path = require('path')
const { Vec3 } = require('vec3')
const { goals } = require('mineflayer-pathfinder')
const { GoalNear, GoalBlock } = goals
const { getMegaBlueprintSpec, generateMegaBlueprint } = require('./blueprints')

const ACTIVE_BUILD_FILE = path.join(__dirname, '..', 'active_build.json')

const MATERIAL_GROUPS = {
  madera: [
    'oak_planks', 'spruce_planks', 'birch_planks', 'jungle_planks', 'acacia_planks',
    'dark_oak_planks', 'mangrove_planks', 'cherry_planks', 'bamboo_planks', 'pale_oak_planks',
    'crimson_planks', 'warped_planks',
    'oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log',
    'dark_oak_log', 'mangrove_log', 'cherry_log', 'pale_oak_log',
    'stripped_oak_log', 'stripped_spruce_log', 'stripped_birch_log', 'stripped_dark_oak_log',
    'oak_wood', 'spruce_wood', 'birch_wood', 'dark_oak_wood'
  ],
  tablones: [
    'oak_planks', 'spruce_planks', 'birch_planks', 'jungle_planks', 'acacia_planks',
    'dark_oak_planks', 'mangrove_planks', 'cherry_planks', 'bamboo_planks', 'pale_oak_planks'
  ],
  tronco: [
    'oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log',
    'dark_oak_log', 'mangrove_log', 'cherry_log', 'pale_oak_log'
  ],
  piedra: [
    'cobblestone', 'stone', 'stone_bricks', 'cobbled_deepslate', 'deepslate_bricks',
    'deepslate', 'andesite', 'polished_andesite', 'diorite', 'granite', 'smooth_stone',
    'mossy_cobblestone', 'blackstone', 'polished_blackstone_bricks', 'tuff'
  ],
  adoquin: ['cobblestone', 'cobbled_deepslate'],
  ladrillo: ['stone_bricks', 'bricks', 'deepslate_bricks', 'mud_bricks', 'nether_bricks'],
  ladrillos: ['stone_bricks', 'bricks', 'deepslate_bricks', 'mud_bricks', 'nether_bricks'],
  tierra: ['dirt', 'grass_block', 'coarse_dirt', 'rooted_dirt', 'mud'],
  arena: ['sand', 'red_sand', 'sandstone'],
  vidrio: ['glass', 'white_stained_glass', 'light_gray_stained_glass', 'gray_stained_glass', 'black_stained_glass'],
  cristal: ['glass', 'white_stained_glass', 'light_gray_stained_glass'],
  lana: ['white_wool', 'light_gray_wool', 'gray_wool', 'black_wool', 'red_wool', 'blue_wool', 'green_wool', 'yellow_wool'],
  obsidiana: ['obsidian'],
  cuarzo: ['quartz_block', 'smooth_quartz', 'quartz_bricks'],
  bloques: [
    'cobblestone', 'stone_bricks', 'stone', 'cobbled_deepslate', 'oak_planks',
    'spruce_planks', 'birch_planks', 'deepslate', 'andesite', 'dirt', 'netherrack', 'sandstone'
  ]
}

const PROTECTED_BLOCKS = new Set([
  'chest', 'trapped_chest', 'ender_chest', 'barrel', 'shulker_box',
  'crafting_table', 'furnace', 'blast_furnace', 'smoker', 'anvil', 'chipped_anvil', 'damaged_anvil',
  'enchanting_table', 'brewing_stand', 'beacon', 'spawner', 'bedrock', 'end_portal_frame'
])

function resolveMaterialList(rawMaterial, registry) {
  const clean = String(rawMaterial || 'piedra')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(toda|todo|todos|todas|la|el|los|las|de|del|casa|pared|paredes|piso|techo)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (!clean) return MATERIAL_GROUPS.piedra
  if (MATERIAL_GROUPS[clean]) return MATERIAL_GROUPS[clean]

  if (clean.includes('mader') || clean.includes('meder')) return MATERIAL_GROUPS.madera
  if (clean.includes('tablon')) return MATERIAL_GROUPS.tablones
  if (clean.includes('tronc')) return MATERIAL_GROUPS.tronco
  if (clean.includes('piedr') || clean.includes('roca') || clean.includes('cobble')) return MATERIAL_GROUPS.piedra
  if (clean.includes('ladrill')) return MATERIAL_GROUPS.ladrillo
  if (clean.includes('tierr')) return MATERIAL_GROUPS.tierra
  if (clean.includes('vidri') || clean.includes('cristal')) return MATERIAL_GROUPS.vidrio
  if (clean.includes('aren')) return MATERIAL_GROUPS.arena
  if (clean.includes('obsid')) return MATERIAL_GROUPS.obsidiana
  if (clean.includes('cuarz')) return MATERIAL_GROUPS.cuarzo

  const asId = clean.replace(/\s+/g, '_')
  if (registry?.blocksByName?.[asId] || registry?.itemsByName?.[asId]) return [asId]

  if (registry?.blocksByName) {
    const partial = Object.keys(registry.blocksByName).filter((n) => n.includes(asId)).slice(0, 12)
    if (partial.length) return partial
  }
  return MATERIAL_GROUPS.piedra
}

function createBuilderHelpers(ctx) {
  const {
    getBot, getSafeMovements, getDigMovements, stopCurrentTasks, getCancelToken,
    setMode, sleep, formatCoords, openContainerSafe, isBadChest,
    equipFromList, PICKAXE_PRIORITY, AXE_PRIORITY, memory, onEnsureBuildReadiness
  } = ctx

  let buildProgressState = {
    active: false,
    type: null,
    block: null,
    phase: 'idle',
    placed: 0,
    total: 0,
    pct: 0,
    currentY: null
  }

  function getBuildProgress() {
    return { ...buildProgressState }
  }

  function saveActiveBuild(data) {
    try {
      fs.writeFileSync(ACTIVE_BUILD_FILE, JSON.stringify({ ...data, updatedAt: Date.now() }, null, 2), 'utf8')
    } catch (_) {}
  }

  function loadActiveBuild() {
    try {
      if (fs.existsSync(ACTIVE_BUILD_FILE)) {
        return JSON.parse(fs.readFileSync(ACTIVE_BUILD_FILE, 'utf8'))
      }
    } catch (_) {}
    return null
  }

  function clearActiveBuild() {
    try {
      if (fs.existsSync(ACTIVE_BUILD_FILE)) fs.unlinkSync(ACTIVE_BUILD_FILE)
    } catch (_) {}
  }

  // Elige UN SOLO bloque uniforme que sea fácil y abundante de conseguir en la zona actual del bot
  function pickSingleUniformBlock(materialNames, materialLabel) {
    const bot = getBot()
    const inv = bot ? bot.inventory.items() : []
    const labelLow = String(materialLabel || '').toLowerCase()
    const isWood = labelLow.includes('madera') || materialNames.some((n) => n.endsWith('_planks'))
    const isStone = labelLow.includes('piedra') || materialNames.includes('cobblestone')

    // Para piedra: en superficie (Y > 0) siempre usa cobblestone (infinita bajo la tierra);
    // bajo tierra (Y <= 0) usa cobbled_deepslate (infinita en capas profundas).
    if (isStone && bot && bot.entity) {
      return bot.entity.position.y > 0 ? 'cobblestone' : 'cobbled_deepslate'
    }

    // Para madera: elige exactamente la madera de los árboles cercanos para poder conseguir más sin cambiar de bloque
    if (isWood && bot && bot.entity) {
      const nearLog = bot.findBlock({
        maxDistance: 36,
        matching: (b) => b && b.name && b.name.endsWith('_log')
      })
      if (nearLog && nearLog.name) {
        const matchingPlank = nearLog.name.replace('_log', '_planks')
        if (bot.registry?.itemsByName?.[matchingPlank]) return matchingPlank
      }
    }

    const counts = new Map()
    for (const item of inv) {
      if (materialNames.includes(item.name)) {
        counts.set(item.name, (counts.get(item.name) || 0) + item.count)
      }
    }
    const cleanCandidates = materialNames.filter((n) => (isWood ? n.endsWith('_planks') : true))
    const pool = cleanCandidates.length ? cleanCandidates : materialNames

    let best = null
    let bestCount = 0
    for (const name of pool) {
      const c = counts.get(name) || 0
      if (c > bestCount) {
        bestCount = c
        best = name
      }
    }
    if (best) return best
    if (isWood) return 'oak_planks'
    if (isStone) return 'cobblestone'
    return pool[0] || 'cobblestone'
  }

  function isConnected() {
    const bot = getBot()
    return Boolean(bot && bot._client && bot._client.state === 'play')
  }

  function isProtectedBlock(block) {
    if (!block || !block.name) return true
    if (PROTECTED_BLOCKS.has(block.name)) return true
    if (block.name.endsWith('_bed') || block.name.endsWith('_shulker_box')) return true
    return false
  }

  function findMaterialItemInInventory(materialNames) {
    const bot = getBot()
    const set = new Set(materialNames)
    return bot.inventory.items().find((i) => set.has(i.name)) || null
  }

  async function restockMaterialFromChests(materialNames, myToken, maxDistance = 14) {
    const bot = getBot()
    if (!bot.registry?.blocksByName) return false
    if (bot.inventory.emptySlotCount() <= 0) return false

    const set = new Set(materialNames)
    const chestIds = ['chest', 'trapped_chest', 'barrel']
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)

    const rawPositions = bot.findBlocks({ matching: chestIds, maxDistance: Math.max(maxDistance, 20), count: 80 })
    const botPos = bot.entity.position
    rawPositions.sort((a, b) => botPos.distanceTo(a) - botPos.distanceTo(b))

    // Deduplica cofres dobles para no abrir el mismo cofre dos veces
    const positions = []
    const seenDouble = new Set()
    for (const p of rawPositions) {
      const k = `${p.x},${p.y},${p.z}`
      if (seenDouble.has(k)) continue
      positions.push(p)
      seenDouble.add(k)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nb = bot.blockAt(p.offset(dx, 0, dz))
        if (nb && (nb.name === 'chest' || nb.name === 'trapped_chest')) {
          seenDouble.add(`${p.x + dx},${p.y},${p.z + dz}`)
        }
      }
    }

    const startRestockAt = Date.now()
    let pulled = 0
    for (const pos of positions) {
      if (myToken !== getCancelToken() || !isConnected()) return false
      // Presupuesto máximo de 15s buscando en cofres; si no hay, pasa directo a minar cantera sin congelarse
      if (Date.now() - startRestockAt > 15000) break
      if (Math.abs(pos.y - botPos.y) > 3) continue
      if (isBadChest && isBadChest(pos)) continue
      const block = bot.blockAt(pos)
      if (!block) continue

      try {
        if (bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5)) > 3.2) {
          const okWalk = await gotoWithTimeout(new GoalNear(pos.x, pos.y, pos.z, 2), 2800)
          if (!okWalk && bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5)) > 4.0) continue
        }
        if (myToken !== getCancelToken()) return false

        await bot.lookAt(pos.offset(0.5, 0.5, 0.5), true)
        const chest = openContainerSafe
          ? await openContainerSafe(block, 2800)
          : await bot.openContainer(block)
        try {
          const matches = chest.containerItems().filter((i) => set.has(i.name))
          for (const item of matches) {
            if (bot.inventory.emptySlotCount() <= 1 || pulled >= 192) break
            await chest.withdraw(item.type, null, item.count)
            pulled += item.count
            await sleep(70)
          }
        } finally {
          try { chest.close() } catch (_) {}
          await sleep(100)
        }
        if (pulled >= 64) break
      } catch (_) {}
    }

    if (pulled > 0) {
      console.log(`[Construcción] Saqué ${pulled} bloque(s) de material de cofres cercanos.`)
    }
    return pulled > 0
  }

  async function gotoWithTimeout(goal, timeoutMs = 5000) {
    const bot = getBot()
    bot.pathfinder.setMovements(getSafeMovements())
    let timer = null
    try {
      await Promise.race([
        bot.pathfinder.goto(goal),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            try { bot.pathfinder.setGoal(null) } catch (_) {}
            reject(new Error('goto_timeout'))
          }, timeoutMs)
        })
      ])
      return true
    } catch (_) {
      try { bot.pathfinder.setGoal(null) } catch (_) {}
      return false
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  function sortPlanByLayerAndProximity(plan) {
    const byY = new Map()
    for (const step of plan) {
      const y = step.pos.y
      if (!byY.has(y)) byY.set(y, [])
      byY.get(y).push(step)
    }
    const sorted = []
    const ys = [...byY.keys()].sort((a, b) => a - b)
    for (const y of ys) {
      const layer = byY.get(y)
      if (layer.length <= 2) {
        sorted.push(...layer)
        continue
      }
      // Recorrido vecino más cercano por capa para caminar fluido sin cruzar de punta a punta
      const used = new Uint8Array(layer.length)
      let curIdx = 0
      used[0] = 1
      sorted.push(layer[0])
      for (let k = 1; k < layer.length; k++) {
        const curPos = layer[curIdx].pos
        let bestIdx = -1
        let bestD = Infinity
        for (let j = 0; j < layer.length; j++) {
          if (used[j]) continue
          const d = Math.abs(layer[j].pos.x - curPos.x) + Math.abs(layer[j].pos.z - curPos.z)
          if (d < bestD) {
            bestD = d
            bestIdx = j
            if (d === 1) break
          }
        }
        if (bestIdx === -1) break
        used[bestIdx] = 1
        curIdx = bestIdx
        sorted.push(layer[bestIdx])
      }
    }
    return sorted
  }

  async function pillarUpTowardY(targetY, myToken) {
    const bot = getBot()
    const fillNames = ['cobblestone', 'cobbled_deepslate', 'dirt', 'stone', 'deepslate', 'oak_planks', 'spruce_planks', 'birch_planks']
    let climbed = 0
    while (myToken === getCancelToken() && isConnected() && Math.floor(bot.entity.position.y) < targetY && climbed < 14) {
      const feet = bot.entity.position.floored()
      const above2 = bot.blockAt(feet.offset(0, 2, 0))
      if (above2 && above2.boundingBox === 'block') {
        if (isProtectedBlock(above2)) break
        const dug = await digBlockForBuild(above2, myToken)
        if (!dug) break
      }
      const under = bot.blockAt(feet.offset(0, -1, 0))
      const mat = bot.inventory.items().find((i) => fillNames.includes(i.name))
      if (!under || under.boundingBox !== 'block' || !mat) break
      try {
        await bot.equip(mat, 'hand')
        await bot.lookAt(feet.offset(0.5, -0.5, 0.5), true)
        bot.setControlState('jump', true)
        await sleep(220)
        await bot.placeBlock(under, new Vec3(0, 1, 0))
        await sleep(140)
        bot.setControlState('jump', false)
        if (Math.floor(bot.entity.position.y) > feet.y) climbed++
        else break
      } catch (_) {
        try { bot.setControlState('jump', false) } catch (_) {}
        break
      }
    }
    return climbed > 0
  }

  async function safeDescendTowardY(targetY, myToken) {
    const bot = getBot()
    let stepped = 0
    while (myToken === getCancelToken() && isConnected() && Math.floor(bot.entity.position.y) > targetY + 3 && stepped < 8) {
      const feet = bot.entity.position.floored()
      const under = bot.blockAt(feet.offset(0, -1, 0))
      const under2 = bot.blockAt(feet.offset(0, -2, 0))
      if (!under || under.boundingBox !== 'block' || isProtectedBlock(under)) break
      if (!under2 || under2.boundingBox !== 'block') break
      const dug = await digBlockForBuild(under, myToken)
      if (!dug) break
      await sleep(140)
      stepped++
    }
    return stepped > 0
  }

  // Locomoción vectorial directa para distancias cortas (1-6.5 bloques) sin pausas de cálculo A*
  async function steerDirectToward(pos, myToken, stopDist = 3.2) {
    const bot = getBot()
    const center = pos.offset(0.5, 0.5, 0.5)
    const startPos = bot.entity.position
    const horiz = Math.hypot(center.x - startPos.x, center.z - startPos.z)
    if (horiz > 7.0 || Math.abs(pos.y - startPos.y) > 1.5) return false

    bot.pathfinder.setGoal(null)
    const t0 = Date.now()
    try {
      while (myToken === getCancelToken() && isConnected() && Date.now() - t0 < 850) {
        const cur = bot.entity.position
        if (cur.offset(0, 1.5, 0).distanceTo(center) <= stopDist) break
        await bot.lookAt(center, true)
        bot.setControlState('forward', true)
        bot.setControlState('sprint', true)
        if (bot.entity.isCollidedHorizontally && bot.entity.onGround) {
          bot.setControlState('jump', true)
        } else {
          bot.setControlState('jump', false)
        }
        await sleep(50)
      }
    } finally {
      try {
        bot.setControlState('forward', false)
        bot.setControlState('sprint', false)
        bot.setControlState('jump', false)
      } catch (_) {}
    }
    return bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.35
  }

  async function gotoReach(pos, myToken, range = 3) {
    const bot = getBot()
    const center = pos.offset(0.5, 0.5, 0.5)
    const eyeDist = bot.entity.position.offset(0, 1.5, 0).distanceTo(center)
    // Si ya está al alcance real de Minecraft (<= 4.35 bloques), NO llama a pathfinder: coloca al instante
    if (eyeDist <= 4.35) return true

    // Intento 0 (ultra-fluido): locomoción directa sin A* solo en terreno plano al mismo nivel
    if (eyeDist <= 6.0 && Math.abs(pos.y - bot.entity.position.y) <= 0.6) {
      const okDirect = await steerDirectToward(pos, myToken, 3.2)
      if (okDirect || myToken !== getCancelToken()) return okDirect
    }

    // Si el bloque está alto (2do piso, torres o techo), sube rápido caminando o con pilar
    if (pos.y > bot.entity.position.y + 3.5) {
      await gotoWithTimeout(new GoalNear(pos.x, pos.y - 1, pos.z, 2), 3200)
      if (myToken !== getCancelToken()) return false
      if (bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.5) return true
      if (pos.y > bot.entity.position.y + 3.5) {
        await gotoWithTimeout(new GoalNear(pos.x, Math.floor(bot.entity.position.y), pos.z, 2), 2800)
        await pillarUpTowardY(pos.y - 2, myToken)
        if (myToken !== getCancelToken()) return false
        if (bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.6) return true
      }
    }

    await gotoWithTimeout(new GoalNear(pos.x, pos.y, pos.z, Math.max(2, range)), 2600)
    if (myToken !== getCancelToken()) return false
    if (bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.6) return true

    // Si quedó varado muy arriba en un pilar y el siguiente bloque está mucho más abajo, desciende seguro
    if (bot.entity.position.y > pos.y + 4) {
      await safeDescendTowardY(pos.y, myToken)
      if (myToken !== getCancelToken()) return false
      await gotoWithTimeout(new GoalNear(pos.x, pos.y, pos.z, range), 2600)
      if (bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.6) return true
    }

    // Último recurso imparable: usa digMovements para romper cualquier obstáculo que bloquee el paso
    try {
      bot.pathfinder.setMovements(getDigMovements())
      await Promise.race([
        bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, range)),
        new Promise((_, reject) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} reject(new Error('t')) }, 3000))
      ])
    } catch (_) {}
    return myToken === getCancelToken() && bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.8
  }

  async function stepAwayIfInside(pos, myToken) {
    const bot = getBot()
    const feet = bot.entity.position.floored()
    if (!feet.equals(pos) && !feet.offset(0, 1, 0).equals(pos)) return
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const candidate = feet.offset(dx, 0, dz)
      if (candidate.equals(pos)) continue
      const b = bot.blockAt(candidate)
      const bUp = bot.blockAt(candidate.offset(0, 1, 0))
      const below = bot.blockAt(candidate.offset(0, -1, 0))
      if (b && b.boundingBox === 'empty' && bUp && bUp.boundingBox === 'empty' && below && below.boundingBox === 'block') {
        const ok = await gotoWithTimeout(new GoalBlock(candidate.x, candidate.y, candidate.z), 2500)
        if (ok || myToken !== getCancelToken()) return
      }
    }
  }

  async function digBlockForBuild(block, myToken) {
    const bot = getBot()
    if (!block || block.boundingBox !== 'block') return false
    if (isProtectedBlock(block) || !block.diggable) return false
    const reached = await gotoReach(block.position, myToken, 3.5)
    if (!reached || myToken !== getCancelToken()) return false
    const fresh = bot.blockAt(block.position)
    if (!fresh || fresh.boundingBox !== 'block' || !bot.canDigBlock(fresh)) return false
    await equipBestToolForBlock(fresh)
    let timer = null
    try {
      await bot.lookAt(fresh.position.offset(0.5, 0.5, 0.5), true)
      await Promise.race([
        bot.dig(fresh, true),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            try { bot.stopDigging() } catch (_) {}
            reject(new Error('dig_timeout'))
          }, 6000)
        })
      ])
      await sleep(60)
      return true
    } catch (_) {
      return false
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  async function gatherMaterialForBuild(material, materialNames, originPos, houseBounds, myToken) {
    const bot = getBot()
    if (!bot || !bot.entity || !bot.registry?.blocksByName) return false
    if (bot.isSleeping) { try { await bot.wake(); await sleep(300) } catch (_) {} }

    const primaryBlock = materialNames[0] || ''
    const isWood = primaryBlock.endsWith('_planks') || primaryBlock.endsWith('_log') || String(material || '').toLowerCase().includes('madera')
    const isDirt = primaryBlock === 'dirt' || String(material || '').toLowerCase().includes('tierra')

    let sourceNames
    if (isWood) {
      const exactLog = primaryBlock.endsWith('_planks') ? primaryBlock.replace('_planks', '_log') : primaryBlock
      sourceNames = exactLog.endsWith('_log')
        ? [exactLog]
        : ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log', 'pale_oak_log']
    } else if (isDirt) {
      sourceNames = ['dirt', 'grass_block', 'coarse_dirt']
    } else if (primaryBlock === 'cobbled_deepslate' || primaryBlock === 'deepslate') {
      // Solo pica piedra/deepslate NATURAL (jamás cobblestone ya construido)
      sourceNames = bot.entity.position.y > 10
        ? ['deepslate', 'stone']
        : ['deepslate']
    } else {
      // Solo pica 'stone' natural (al picar stone siempre dropea cobblestone, y JAMÁS toca la casa de cobblestone)
      sourceNames = ['stone']
    }

    const sourceIds = sourceNames
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)
    if (!sourceIds.length) return false

    const isInsideHouse = (p) => {
      if (!houseBounds) return false
      return p.x >= houseBounds.minX - 4 && p.x <= houseBounds.maxX + 4 &&
        p.z >= houseBounds.minZ - 4 && p.z <= houseBounds.maxZ + 4 &&
        p.y >= houseBounds.minY - 3 && p.y <= houseBounds.maxY + 4
    }

    const targetDigs = isWood ? 160 : 320
    let gathered = 0
    const countMatInInv = () => bot.inventory.items()
      .filter((i) => materialNames.includes(i.name) || (!isWood && !isDirt && (i.name === 'cobblestone' || i.name === 'cobbled_deepslate')))
      .reduce((s, i) => s + i.count, 0)
    const startInvCount = countMatInInv()
    const invGained = () => Math.max(0, countMatInInv() - startInvCount)
    buildProgressState.phase = isWood ? `Talando madera (0/${targetDigs})` : `Minando piedra (0/${targetDigs})`

    if (!isWood && !isDirt) {
      const hasPick = bot.inventory.items().some((i) => i.name.endsWith('_pickaxe'))
      if (!hasPick) {
        bot.chat('No tengo pico para picar piedra.')
        return false
      }
    }

    const junkSet = new Set([
      'dirt', 'coarse_dirt', 'rooted_dirt', 'podzol', 'gravel', 'sand', 'red_sand',
      'diorite', 'andesite', 'granite', 'tuff', 'calcite', 'clay_ball', 'dripstone_block',
      'rotten_flesh', 'bone', 'string', 'spider_eye', 'flint', 'feather', 'egg', 'snowball',
      'wheat_seeds', 'beetroot_seeds', 'melon_seeds', 'pumpkin_seeds',
      'poppy', 'dandelion', 'cornflower', 'oxeye_daisy', 'short_grass', 'fern', 'vine',
      'oak_sapling', 'spruce_sapling', 'birch_sapling', 'dark_oak_sapling', 'acacia_sapling', 'jungle_sapling',
      'netherrack', 'soul_sand', 'soul_soil', 'basalt'
    ])
    const freeInventorySpaceForBuild = async (minFree = 4) => {
      if (bot.inventory.emptySlotCount() >= minFree) return true
      let tossed = 0
      for (const item of bot.inventory.items()) {
        if (bot.inventory.emptySlotCount() >= Math.max(minFree, 6)) break
        if (materialNames.includes(item.name)) continue
        if (!isWood && !isDirt && (item.name === 'cobblestone' || item.name === 'cobbled_deepslate')) continue
        if (!junkSet.has(item.name)) continue
        try {
          await bot.tossStack(item)
          tossed++
          await sleep(60)
        } catch (_) {}
      }
      if (tossed > 0) {
        console.log(`[Construcción] Tiré ${tossed} stack(s) de basura para hacer espacio (libres: ${bot.inventory.emptySlotCount()}).`)
      }
      return bot.inventory.emptySlotCount() >= 2
    }

    // Libera espacio antes de empezar a minar/talar
    await freeInventorySpaceForBuild(6)

    bot.chat(isWood
      ? `Sin ${material}. Talando árboles (meta: ${targetDigs})...`
      : `Sin ${material}. Minando piedra (meta: ${targetDigs})...`)
    console.log(`[Construcción] Recolección masiva de ${material} (meta: ${targetDigs} bloques en inventario)...`)

    if (isWood) {
      // Tala rápida de árboles completos (tronco entero de abajo hacia arriba)
      let failTrees = 0
      while (gathered < targetDigs && failTrees < 5 && myToken === getCancelToken() && isConnected()) {
        if (bot.inventory.emptySlotCount() <= 1) break
        const logBlk = bot.findBlock({
          maxDistance: 48,
          matching: (b) => b && sourceIds.includes(b.type) && (!b.position || !isInsideHouse(b.position))
        })
        if (!logBlk) break
        const basePos = logBlk.position.clone()
        const reached = await gotoReach(basePos, myToken, 3)
        if (!reached) {
          failTrees++
          continue
        }
        let treeCut = 0
        for (let dy = -1; dy <= 7 && gathered < targetDigs; dy++) {
          if (myToken !== getCancelToken() || !isConnected()) return false
          const p = basePos.offset(0, dy, 0)
          const b = bot.blockAt(p)
          if (b && sourceIds.includes(b.type)) {
            const ok = await digBlockForBuild(b, myToken)
            if (ok) {
              gathered++
              treeCut++
            }
          }
        }
        if (treeCut === 0) failTrees++
        else {
          failTrees = 0
          await gotoWithTimeout(new GoalNear(basePos.x, basePos.y, basePos.z, 1), 2000)
        }
      }
    } else {
      // Recolección inteligente de piedra (stone/deepslate -> cobblestone):
      // 1) Busca vetas de piedra natural cercanas en la superficie/ladera y las pica en bloque (3x3x3).
      // 2) Si no hay piedra visible cerca, baja en escalera real hasta entrar en piedra sólida y pica túnel.
      const botSlot = Number(process.env.BOT_SLOT) || 0
      const isDeadlyNear = (pos) => {
        for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
          const nb = bot.blockAt(pos.offset(dx, dy, dz))
          if (nb && (nb.name === 'lava' || nb.name === 'flowing_lava' || nb.name === 'water' || nb.name === 'flowing_water')) return true
        }
        return false
      }

      const pickupNearbyStoneDrops = async (nearPos) => {
        const drop = Object.values(bot.entities).find((e) =>
          e && e.position && (e.name === 'item' || e.type === 'object') &&
          e.position.distanceTo(nearPos) <= 5.5
        )
        if (drop) {
          await gotoWithTimeout(new GoalNear(drop.position.x, drop.position.y, drop.position.z, 1), 1800)
        }
      }

      const badTargets = new Set()
      let lastReportMilestone = 0
      let searchFails = 0

      // FASE 1: Minar piedra natural cercana detectada con bot.findBlocks (cuenta lo que realmente entra al inventario)
      while (invGained() < targetDigs && gathered < targetDigs * 2 && searchFails < 6 && myToken === getCancelToken() && isConnected()) {
        if (bot.inventory.emptySlotCount() <= 2) {
          const hasSpace = await freeInventorySpaceForBuild(4)
          if (!hasSpace && invGained() > 0) {
            console.log(`[Construcción] Inventario lleno con ${countMatInInv()} de ${material}, volviendo a construir...`)
            break
          }
          if (!hasSpace) break
        }
        const botPos = bot.entity.position
        const foundPositions = bot.findBlocks({
          matching: sourceIds,
          maxDistance: 40,
          count: 100
        }).filter((p) => {
          if (!p || p.y < -52) return false
          if (isInsideHouse(p) || isDeadlyNear(p)) return false
          return !badTargets.has(`${p.x},${p.y},${p.z}`)
        })

        if (!foundPositions.length) break

        // Ordena por cercanía real (priorizando altura similar para evitar precipicios)
        foundPositions.sort((a, b) => {
          const da = a.distanceTo(botPos) + Math.abs(a.y - botPos.y) * 1.8
          const db = b.distanceTo(botPos) + Math.abs(b.y - botPos.y) * 1.8
          return da - db
        })

        // Reparte ligeramente entre los 3 bots para que no piquen exactamente el mismo bloque
        const pickIdx = Math.min(botSlot * 3, foundPositions.length - 1)
        const targetPos = foundPositions[pickIdx]
        const targetBlk = bot.blockAt(targetPos)
        if (!targetBlk || !sourceIds.includes(targetBlk.type)) {
          badTargets.add(`${targetPos.x},${targetPos.y},${targetPos.z}`)
          continue
        }

        const reached = await gotoReach(targetPos, myToken, 3.5)
        if (!reached) {
          badTargets.add(`${targetPos.x},${targetPos.y},${targetPos.z}`)
          searchFails++
          continue
        }
        searchFails = 0

        // Pica la veta en un cubo 3x3x3 alrededor del punto sin moverse de más
        let veinDug = 0
        let lastDugPos = targetPos
        const offsets = []
        for (let dy = 1; dy >= -1; dy--) {
          for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
              offsets.push([dx, dy, dz])
            }
          }
        }
        for (const [dx, dy, dz] of offsets) {
          if (invGained() >= targetDigs || gathered >= targetDigs * 2 || myToken !== getCancelToken() || !isConnected()) break
          if (bot.inventory.emptySlotCount() <= 1) {
            const hasSpace = await freeInventorySpaceForBuild(3)
            if (!hasSpace) break
          }
          const p = targetPos.offset(dx, dy, dz)
          if (isInsideHouse(p) || isDeadlyNear(p)) continue
          // Nunca picar el bloque exacto bajo los pies si debajo hay aire
          const feet = bot.entity.position.floored()
          if (p.x === feet.x && p.z === feet.z && p.y === feet.y - 1) {
            const below2 = bot.blockAt(p.offset(0, -1, 0))
            if (!below2 || below2.boundingBox !== 'block') continue
          }
          const b = bot.blockAt(p)
          if (!b || !sourceIds.includes(b.type)) continue
          if (bot.entity.position.offset(0, 1.5, 0).distanceTo(p.offset(0.5, 0.5, 0.5)) > 4.6) continue
          const ok = await digBlockForBuild(b, myToken)
          if (ok) {
            gathered++
            veinDug++
            lastDugPos = p
            const realInv = invGained()
            buildProgressState.phase = `Minando piedra (${realInv}/${targetDigs} en inv)`
            if (realInv - lastReportMilestone >= 64) {
              lastReportMilestone = realInv
              console.log(`[Construcción] Piedra en inventario: ${realInv}/${targetDigs}`)
              bot.chat(`Piedra recolectada: ${realInv}/${targetDigs}.`)
            }
          }
        }

        if (veinDug > 0) {
          await pickupNearbyStoneDrops(lastDugPos)
          await sleep(120)
          const realAfter = invGained()
          buildProgressState.phase = `Minando piedra (${realAfter}/${targetDigs} en inv)`
          if (realAfter - lastReportMilestone >= 64) {
            lastReportMilestone = realAfter
            console.log(`[Construcción] Piedra en inventario: ${realAfter}/${targetDigs}`)
            bot.chat(`Piedra recolectada: ${realAfter}/${targetDigs}.`)
          }
        } else {
          badTargets.add(`${targetPos.x},${targetPos.y},${targetPos.z}`)
          searchFails++
        }
      }

      // FASE 2 (respaldo si no había piedra expuesta cerca): baja en escalera hasta piedra sólida y pica túnel 1x2
      if (invGained() < 64 && myToken === getCancelToken() && isConnected()) {
        const quarryDirs = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)]
        let qDirIdx = botSlot % 4
        let inSolidStone = false

        for (let down = 0; down < 16 && !inSolidStone && myToken === getCancelToken() && isConnected(); down++) {
          const curDir = quarryDirs[qDirIdx]
          const feet = bot.entity.position.floored()
          const f0 = bot.blockAt(feet.offset(curDir.x, 0, curDir.z))
          const f1 = bot.blockAt(feet.offset(curDir.x, 1, curDir.z))
          if (f0 && f1 && sourceIds.includes(f0.type) && sourceIds.includes(f1.type) && !isInsideHouse(f0.position)) {
            inSolidStone = true
            break
          }
          const nextFeet = feet.offset(curDir.x, -1, curDir.z)
          const toDig = [nextFeet.offset(0, 2, 0), nextFeet.offset(0, 1, 0), nextFeet]
          if (toDig.some((p) => isDeadlyNear(p) || isInsideHouse(p))) {
            qDirIdx = (qDirIdx + 1) % 4
            continue
          }
          for (const p of toDig) {
            const b = bot.blockAt(p)
            if (b && b.boundingBox === 'block' && !isProtectedBlock(b)) {
              const dug = await digBlockForBuild(b, myToken)
              if (dug && sourceIds.includes(b.type)) gathered++
            }
          }
          await gotoWithTimeout(new GoalBlock(nextFeet.x, nextFeet.y, nextFeet.z), 3000)
        }

        let tunnelMiss = 0
        while (invGained() < targetDigs && gathered < targetDigs * 2 && tunnelMiss < 8 && myToken === getCancelToken() && isConnected()) {
          if (bot.inventory.emptySlotCount() <= 2) {
            const hasSpace = await freeInventorySpaceForBuild(4)
            if (!hasSpace) break
          }
          const curDir = quarryDirs[qDirIdx]
          const feet = bot.entity.position.floored()
          const nextFeet = feet.offset(curDir.x, 0, curDir.z)
          const stepBlocks = [nextFeet.offset(0, 1, 0), nextFeet]
          if (stepBlocks.some((p) => isDeadlyNear(p) || isInsideHouse(p))) {
            qDirIdx = (qDirIdx + 1) % 4
            tunnelMiss++
            continue
          }
          let dugAny = false
          for (const p of stepBlocks) {
            const b = bot.blockAt(p)
            if (b && b.boundingBox === 'block' && !isProtectedBlock(b)) {
              const ok = await digBlockForBuild(b, myToken)
              if (ok) {
                dugAny = true
                if (sourceIds.includes(b.type)) {
                  gathered++
                  buildProgressState.phase = `Minando piedra (${gathered}/${targetDigs})`
                }
              }
            }
          }
          if (!dugAny) {
            tunnelMiss++
            qDirIdx = (qDirIdx + 1) % 4
          } else {
            tunnelMiss = 0
            await gotoWithTimeout(new GoalBlock(nextFeet.x, nextFeet.y, nextFeet.z), 3000)
          }
        }
      }

      // 4. Sube de regreso a la altura de la obra si quedó bajo tierra
      if (originPos && Math.floor(bot.entity.position.y) < originPos.y - 2) {
        await pillarUpTowardY(originPos.y, myToken)
      }
    }

    // Si taló madera, convierte troncos a tablones para cuadruplicar bloques
    if (isWood) {
      const logs = bot.inventory.items().filter((i) => i.name.endsWith('_log'))
      for (const log of logs) {
        const plankName = log.name.replace('_log', '_planks')
        const plankItem = bot.registry.itemsByName[plankName]
        if (!plankItem) continue
        const recs = bot.recipesFor(plankItem.id, null, 1, null)
        if (recs.length) {
          try { await bot.craft(recs[0], log.count, null); await sleep(80) } catch (_) {}
        }
      }
    }

    // Regresa cerca de la obra
    if (originPos) {
      await gotoWithTimeout(new GoalNear(originPos.x, originPos.y, originPos.z, 3), 10000)
    }

    const gotMat = Boolean(findMaterialItemInInventory(materialNames))
    if (!gotMat && (primaryBlock === 'cobbled_deepslate' || primaryBlock === 'deepslate')) {
      // Si se acabó el deepslate en superficie y picó cobblestone, agrega cobblestone como respaldo limpio
      if (bot.inventory.items().some((i) => i.name === 'cobblestone')) {
        if (!materialNames.includes('cobblestone')) materialNames.push('cobblestone')
        console.log(`[Construcción] Sin más ${primaryBlock} en superficie; usando cobblestone (${gathered} picados) para terminar la obra...`)
        return true
      }
    }
    if (gotMat) {
      const totalNow = countMatInInv()
      console.log(`[Construcción] Conseguí ${totalNow} de ${material} en inventario (${gathered} bloques picados), retomando obra...`)
      bot.chat(`Tengo ${totalNow} de ${material}. Regresando a construir.`)
    }
    return gotMat
  }

  async function placeBlockAt(pos, materialNames, myToken, gatherCtx = null) {
    const bot = getBot()
    const existing = bot.blockAt(pos)
    if (existing && isProtectedBlock(existing)) return false
    if (existing && existing.boundingBox === 'block') {
      // Si ya es del material correcto, no hace falta reemplazarlo
      if (materialNames.includes(existing.name)) return false
      // Si estorba otro bloque (tierra, pasto, piedra, hojas, etc.), lo rompe primero
      const dug = await digBlockForBuild(existing, myToken)
      if (!dug) return false
    }

    let item = findMaterialItemInInventory(materialNames)
    if (!item) {
      let okRestock = await restockMaterialFromChests(materialNames, myToken)
      if (!okRestock && gatherCtx) {
        okRestock = await gatherMaterialForBuild(gatherCtx.material, materialNames, gatherCtx.origin, gatherCtx.houseBounds, myToken)
      }
      if (!okRestock) return null // null = sin material disponible
      item = findMaterialItemInInventory(materialNames)
      if (!item) return null
    }

    const faces = [
      new Vec3(0, -1, 0),
      new Vec3(1, 0, 0),
      new Vec3(-1, 0, 0),
      new Vec3(0, 0, 1),
      new Vec3(0, 0, -1),
      new Vec3(0, 1, 0)
    ]

    let ref = null
    let faceVec = null
    for (const f of faces) {
      const nb = bot.blockAt(pos.plus(f))
      if (nb && nb.boundingBox === 'block') {
        ref = nb
        faceVec = f.scaled(-1)
        break
      }
    }
    if (!ref) return false

    const reached = await gotoReach(pos, myToken, 3)
    if (!reached || myToken !== getCancelToken()) return false

    await stepAwayIfInside(pos, myToken)
    if (myToken !== getCancelToken()) return false

    const tuning = memory && typeof memory.getTuning === 'function' ? memory.getTuning() : { placeDelayMs: 22 }
    try {
      const freshItem = findMaterialItemInInventory(materialNames)
      if (!freshItem) return null
      if (!bot.heldItem || bot.heldItem.name !== freshItem.name) {
        await bot.equip(freshItem, 'hand')
      }
      await bot.lookAt(ref.position.offset(0.5 + faceVec.x * 0.5, 0.5 + faceVec.y * 0.5, 0.5 + faceVec.z * 0.5), true)
      await Promise.race([
        bot.placeBlock(ref, faceVec),
        new Promise((_, reject) => setTimeout(() => reject(new Error('place_timeout')), 1500))
      ])
      await sleep(tuning.placeDelayMs || 22)
      const placed = bot.blockAt(pos)
      const ok = Boolean(placed && placed.boundingBox === 'block')
      if (memory && typeof memory.recordBuildPlacement === 'function') memory.recordBuildPlacement(ok)
      return ok
    } catch (_) {
      if (memory && typeof memory.recordBuildPlacement === 'function') memory.recordBuildPlacement(false)
      return false
    }
  }

  async function equipBestToolForBlock(block) {
    const bot = getBot()
    if (!block || !block.name) return
    const n = block.name
    if (n.includes('log') || n.includes('planks') || n.includes('wood')) {
      await equipFromList(AXE_PRIORITY)
    } else if (n.includes('stone') || n.includes('cobble') || n.includes('brick') || n.includes('deepslate') || n.includes('obsidian')) {
      await equipFromList(PICKAXE_PRIORITY)
    } else {
      const shovel = bot.inventory.items().find((i) => i.name.endsWith('_shovel'))
      if (shovel && (n.includes('dirt') || n.includes('sand') || n.includes('gravel') || n.includes('grass'))) {
        try { await bot.equip(shovel, 'hand') } catch (_) {}
      }
    }
  }

  async function replaceBlocksNearby({ fromMaterial = 'madera', toMaterial = 'piedra', radius = 12, maxBlocks = 250 } = {}) {
    const bot = getBot()
    if (!bot || !bot.registry?.blocksByName) return

    const fromNames = resolveMaterialList(fromMaterial, bot.registry)
    const toNames = resolveMaterialList(toMaterial, bot.registry)
    const toSet = new Set(toNames)
    const fromIds = fromNames
      .filter((n) => !toSet.has(n))
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)

    if (!fromIds.length) {
      bot.chat(`No ubico qué bloque es "${fromMaterial}" para reemplazar vos.`)
      return
    }

    // Antes de empezar a construir, verifica que traiga comida (>=8), pico, hacha, espada y armadura
    if (typeof onEnsureBuildReadiness === 'function') {
      try { await onEnsureBuildReadiness() } catch (_) {}
      if (!isConnected()) return
    }

    stopCurrentTasks('bridge', true)
    const myToken = getCancelToken()

    const safeRadius = Math.max(4, Math.min(Number(radius) || 12, 20))
    let positions = bot.findBlocks({ matching: fromIds, maxDistance: safeRadius, count: maxBlocks })
    // Filtra bloques protegidos y limita altura razonable respecto al bot (-3 a +7)
    const baseY = Math.floor(bot.entity.position.y)
    positions = positions.filter((p) => {
      if (p.y < baseY - 2 || p.y > baseY + 7) return false
      const b = bot.blockAt(p)
      return b && !isProtectedBlock(b) && bot.canDigBlock(b)
    })

    if (!positions.length) {
      bot.chat(`No encontré bloques de ${fromMaterial} en ${safeRadius} bloques para reemplazar vos.`)
      if (myToken === getCancelToken()) setMode('guard')
      return
    }

    // Verifica que tengamos material destino (o podamos sacarlo de cofres)
    if (!findMaterialItemInInventory(toNames)) {
      const ok = await restockMaterialFromChests(toNames, myToken)
      if (!ok) {
        bot.chat(`No traigo ${toMaterial} ni encontré en cofres cercanos para hacer el reemplazo vos.`)
        if (myToken === getCancelToken()) setMode('guard')
        return
      }
    }

    // Ordena de abajo hacia arriba y de más cercano a más lejano
    const startPos = bot.entity.position.clone()
    positions.sort((a, b) => (a.y - b.y) || (startPos.distanceTo(a) - startPos.distanceTo(b)))

    bot.chat(`¡Va pue! Encontré ${positions.length} bloque(s) de ${fromMaterial}, los voy a reemplazar por ${toMaterial}. Di "para" para detenerme.`)
    console.log(`[Construcción] Reemplazando ${positions.length} bloque(s) (${fromMaterial} -> ${toMaterial})...`)

    let replaced = 0
    let failed = 0
    let outOfMaterial = false

    try {
      for (let i = 0; i < positions.length; i++) {
        if (myToken !== getCancelToken() || !isConnected()) return
        const pos = positions[i]
        const block = bot.blockAt(pos)
        if (!block || !fromIds.includes(block.type) || isProtectedBlock(block)) continue

        // Verifica material antes de romper para no dejar huecos si ya no hay
        if (!findMaterialItemInInventory(toNames)) {
          const ok = await restockMaterialFromChests(toNames, myToken)
          if (!ok) {
            outOfMaterial = true
            break
          }
        }

        const reached = await gotoReach(pos, myToken, 3)
        if (!reached) {
          failed++
          continue
        }

        try {
          await equipBestToolForBlock(block)
          await bot.lookAt(pos.offset(0.5, 0.5, 0.5), true)
          await bot.dig(block)
          await sleep(100)

          const res = await placeBlockAt(pos, toNames, myToken)
          if (res === null) {
            outOfMaterial = true
            break
          }
          if (res) {
            replaced++
            if (replaced % 10 === 0 || replaced === 1) {
              console.log(`[Construcción] Reemplazados ${replaced}/${positions.length} bloques...`)
            }
          } else {
            failed++
          }
        } catch (err) {
          failed++
          console.log(`[Construcción] Omitido ${formatCoords(pos)}: ${err.message}`)
        }
      }

      if (myToken === getCancelToken() && isConnected()) {
        if (outOfMaterial) {
          bot.chat(`Reemplacé ${replaced} bloque(s) de ${fromMaterial} por ${toMaterial}, pero me quedé sin más ${toMaterial} vos.`)
        } else {
          bot.chat(`¡Listo vos! Reemplacé ${replaced} bloque(s) de ${fromMaterial} por ${toMaterial}${failed ? ` (${failed} inaccesibles)` : ''}.`)
        }
      }
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  async function placeFinishingDoorsAndTorches(origin, w, l, h, myToken) {
    const bot = getBot()
    if (!bot || !bot.entity) return
    console.log('[Construcción] Colocando acabados interiores (antorchas y puertas)...')

    // 1. Antorchas interiores en esquinas de cada piso para evitar spawns de mobs
    const torchYs = h >= 6 ? [0, Math.floor(h / 2) + 1] : [0]
    for (const ty of torchYs) {
      const spots = [
        origin.offset(2, ty, 2),
        origin.offset(w - 3, ty, 2),
        origin.offset(2, ty, l - 3),
        origin.offset(w - 3, ty, l - 3)
      ]
      for (const sp of spots) {
        if (myToken !== getCancelToken() || !isConnected()) return
        const torchItem = bot.inventory.items().find((i) => i.name === 'torch')
        if (!torchItem) break
        const existing = bot.blockAt(sp)
        const floor = bot.blockAt(sp.offset(0, -1, 0))
        if (!existing || existing.boundingBox !== 'empty' || !floor || floor.boundingBox !== 'block') continue
        const reached = await gotoReach(sp, myToken, 3)
        if (!reached) continue
        try {
          await bot.equip(torchItem, 'hand')
          await bot.placeBlock(floor, new Vec3(0, 1, 0))
          await sleep(100)
        } catch (_) {}
      }
    }

    // 2. Puerta en la entrada principal (si trae alguna puerta en inventario)
    const doorItem = bot.inventory.items().find((i) => i.name.endsWith('_door') && !i.name.includes('trapdoor'))
    if (doorItem) {
      const doorPos = origin.offset(Math.floor(w / 2), 0, 0)
      const floor = bot.blockAt(doorPos.offset(0, -1, 0))
      const cur = bot.blockAt(doorPos)
      if (floor && floor.boundingBox === 'block' && cur && cur.boundingBox === 'empty') {
        const reached = await gotoReach(doorPos, myToken, 3)
        if (reached) {
          try {
            await bot.equip(doorItem, 'hand')
            await bot.placeBlock(floor, new Vec3(0, 1, 0))
            await sleep(120)
          } catch (_) {}
        }
      }
    }
  }

  async function buildStructure({ type = 'casa', material = 'piedra', width = null, length = null, height = null, username = null, resumeOrigin = null, chosenBlock = null } = {}) {
    const bot = getBot()
    if (!bot || !bot.registry?.blocksByName) return
    if (bot.isSleeping) { try { await bot.wake(); await sleep(300) } catch (_) {} }

    const rawMatNames = resolveMaterialList(material, bot.registry)
    const uniformBlock = chosenBlock || pickSingleUniformBlock(rawMatNames, material)
    const matNames = [uniformBlock]
    const glassNames = MATERIAL_GROUPS.vidrio
    const kindNorm = String(type || 'casa').toLowerCase()
    const megaSpec = getMegaBlueprintSpec(kindNorm)
    const isHouse = !megaSpec && !kindNorm.includes('piso') && !kindNorm.includes('plataform') && !kindNorm.includes('suelo') &&
      !kindNorm.includes('techo') && !kindNorm.includes('muro') && !kindNorm.includes('pared') && !kindNorm.includes('torre')

    const maxDim = megaSpec ? megaSpec.allowUpTo : 19
    let w = Math.max(3, Math.min(Number(width) || (megaSpec ? megaSpec.w : (isHouse ? 11 : 7)), maxDim))
    let l = Math.max(3, Math.min(Number(length) || (megaSpec ? megaSpec.l : (isHouse ? 11 : 7)), maxDim))
    let h = Math.max(isHouse ? 8 : 2, Math.min(Number(height) || (megaSpec ? megaSpec.h : (isHouse ? 8 : 4)), 24))

    // Antes de empezar a construir, verifica que traiga comida (>=8), pico, hacha, espada y armadura
    if (typeof onEnsureBuildReadiness === 'function') {
      try { await onEnsureBuildReadiness() } catch (_) {}
      if (!isConnected()) return
    }

    stopCurrentTasks('bridge', true)
    const myToken = getCancelToken()

    // Si ya había una obra guardada del mismo tipo muy cerca (<= 30 bloques), mantiene sus coordenadas EXACTAS
    // para que al reiniciar nunca se recorra el piso 2 bloques abajo ni se mueva el origen
    const existingSaved = !resumeOrigin ? loadActiveBuild() : null
    const dimCheck = bot.game ? String(bot.game.dimension) : 'overworld'
    const base = bot.entity.position.floored()
    if (!resumeOrigin && existingSaved && existingSaved.type === type && (!existingSaved.dimension || existingSaved.dimension === dimCheck)) {
      const savedPos = new Vec3(existingSaved.origin.x, existingSaved.origin.y, existingSaved.origin.z)
      if (base.distanceTo(savedPos) <= 30) {
        resumeOrigin = existingSaved.origin
        w = existingSaved.width || w
        l = existingSaved.length || l
        h = existingSaved.height || h
        if (existingSaved.chosenBlock) {
          matNames.length = 0
          matNames.push(existingSaved.chosenBlock)
          material = existingSaved.material || material
        }
        console.log(`[Construcción] Reusando obra guardada exacta: ${type} de ${matNames[0]} en ${formatCoords(savedPos)} (Y=${savedPos.y})`)
      }
    }

    let origin = resumeOrigin
      ? new Vec3(resumeOrigin.x, resumeOrigin.y, resumeOrigin.z)
      : base.offset(-Math.floor(w / 2), 0, -Math.floor(l / 2))

    // Para casas y mega-bases nuevas: detecta cofres cercanos para dejarlos adentro
    if (!resumeOrigin && (isHouse || (megaSpec && ['castillo', 'mansion', 'fortaleza', 'templo'].includes(megaSpec.id)))) {
      const chestLikeIds = ['chest', 'trapped_chest', 'barrel', 'furnace', 'blast_furnace', 'smoker', 'crafting_table', 'enchanting_table']
        .map((n) => bot.registry.blocksByName[n]?.id)
        .filter((id) => id !== undefined)
      const nearbyUtilities = bot.findBlocks({
        maxDistance: 14,
        count: 60,
        matching: (b) => {
          if (!b) return false
          if (chestLikeIds.includes(b.type)) return true
          return Boolean(b.name && b.name.endsWith('_bed'))
        }
      }).filter((p) => Math.abs(p.y - base.y) <= 3)

      if (nearbyUtilities.length > 0) {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
        for (const p of nearbyUtilities) {
          if (p.x < minX) minX = p.x
          if (p.x > maxX) maxX = p.x
          if (p.z < minZ) minZ = p.z
          if (p.z > maxZ) maxZ = p.z
        }
        // Margen interior de 2 bloques + 1 de muro por cada lado
        const neededW = Math.min(19, Math.max(w, (maxX - minX + 1) + 6))
        const neededL = Math.min(19, Math.max(l, (maxZ - minZ + 1) + 6))
        w = neededW
        l = neededL
        const padX = Math.max(2, Math.floor((w - (maxX - minX + 1)) / 2))
        const padZ = Math.max(2, Math.floor((l - (maxZ - minZ + 1)) / 2))
        origin = new Vec3(minX - padX, base.y, minZ - padZ)
        console.log(`[Construcción] Detectados ${nearbyUtilities.length} cofre(s)/utilidades: ajustando casa de 2 pisos (${w}x${l}x${h}) en ${formatCoords(origin)} (base Y=${base.y}).`)
      }
    }

    const houseBounds = {
      minX: origin.x,
      maxX: origin.x + w - 1,
      minY: origin.y - 1,
      maxY: origin.y + h,
      minZ: origin.z,
      maxZ: origin.z + l - 1
    }
    const gatherCtx = { material, origin, houseBounds }

    // Guarda active_build.json de inmediato (ANTES de salir a minar material) para no perder nunca el origen exacto
    const dimEarly = bot.game ? String(bot.game.dimension) : 'overworld'
    saveActiveBuild({
      type,
      material,
      chosenBlock: uniformBlock,
      width: w,
      length: l,
      height: h,
      username,
      dimension: dimEarly,
      origin: { x: origin.x, y: origin.y, z: origin.z }
    })

    if (!findMaterialItemInInventory(matNames)) {
      let ok = await restockMaterialFromChests(matNames, myToken)
      if (!ok) {
        ok = await gatherMaterialForBuild(material, matNames, origin, houseBounds, myToken)
      }
      if (!ok) {
        bot.chat(`No traigo ${material}, no encontré en cofres ni cerca para recolectar vos.`)
        if (myToken === getCancelToken()) setMode('guard')
        return
      }
    }

    let plan = [] // { pos: Vec3, kind: 'main' | 'glass' }

    if (megaSpec) {
      plan = generateMegaBlueprint(megaSpec.id, origin, w, l, h, Boolean(findMaterialItemInInventory(glassNames)))
    } else if (kindNorm.includes('piso') || kindNorm.includes('plataform') || kindNorm.includes('suelo')) {
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          plan.push({ pos: origin.offset(x, -1, z), kind: 'main' })
        }
      }
    } else if (kindNorm.includes('techo')) {
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          plan.push({ pos: origin.offset(x, h, z), kind: 'main' })
        }
      }
    } else if (kindNorm.includes('muro') || kindNorm.includes('pared')) {
      const wallLen = Math.max(w, l, 8)
      const wallH = Math.max(2, Math.min(h, 6))
      for (let y = 0; y < wallH; y++) {
        for (let x = 0; x < wallLen; x++) {
          plan.push({ pos: origin.offset(x, y, 0), kind: 'main' })
        }
      }
    } else if (kindNorm.includes('torre')) {
      const tw = Math.min(w, 6)
      const th = Math.max(h, 8)
      const doorX = Math.floor(tw / 2)
      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          for (let z = 0; z < tw; z++) {
            const isEdge = x === 0 || x === tw - 1 || z === 0 || z === tw - 1
            if (!isEdge) continue
            if (z === 0 && x === doorX && (y === 0 || y === 1)) continue // Entrada
            plan.push({ pos: origin.offset(x, y, z), kind: 'main' })
          }
        }
      }
      // Plataforma superior + almenas
      for (let x = 0; x < tw; x++) {
        for (let z = 0; z < tw; z++) {
          plan.push({ pos: origin.offset(x, th, z), kind: 'main' })
          const isEdge = x === 0 || x === tw - 1 || z === 0 || z === tw - 1
          if (isEdge && (x + z) % 2 === 0) {
            plan.push({ pos: origin.offset(x, th + 1, z), kind: 'main' })
          }
        }
      }
    } else {
      // Casa grande de 2 pisos: piso 1 (y=0..3), entrepiso con hueco de escalera (y=4), piso 2 (y=5..7) y techo (y=8)
      const doorX = Math.floor(w / 2)
      const midZ = Math.floor(l / 2)
      const floor2Y = Math.max(4, Math.floor(h / 2))

      // 1. Piso base (y = -1): reemplaza exactamente 1 bloque de suelo bajo sus patas por el material de la casa
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          plan.push({ pos: origin.offset(x, -1, z), kind: 'main' })
        }
      }

      // 2. Paredes exteriores de ambos pisos (y = 0 .. h-1) con entrada amplia 2x3 y ventanas panorámicas
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          for (let z = 0; z < l; z++) {
            const isWall = x === 0 || x === w - 1 || z === 0 || z === l - 1
            if (!isWall) continue
            // Entrada principal amplia (2 de ancho x 3 de alto)
            if (z === 0 && (x === doorX || x === doorX - 1) && y >= 0 && y <= 2) continue
            const isWindowY = y === 1 || y === 2 || y === floor2Y + 1 || y === floor2Y + 2
            const isWindow = isWindowY && (
              ((x === 0 || x === w - 1) && Math.abs(z - midZ) <= 2) ||
              (z === l - 1 && Math.abs(x - doorX) <= 2) ||
              (z === 0 && y >= floor2Y + 1 && Math.abs(x - doorX) <= 2)
            )
            if (isWindow) {
              if (findMaterialItemInInventory(glassNames)) {
                plan.push({ pos: origin.offset(x, y, z), kind: 'glass' })
              }
              continue
            }
            plan.push({ pos: origin.offset(x, y, z), kind: 'main' })
          }
        }
      }

      // 3. Escalera interior pegada a la pared izquierda (x=1, z=2..5) para subir al 2do piso
      for (let step = 0; step < floor2Y; step++) {
        const sz = Math.min(l - 2, 2 + step)
        const p = origin.offset(1, step, sz)
        const blk = bot.blockAt(p)
        if (!blk || !isProtectedBlock(blk)) {
          plan.push({ pos: p, kind: 'main' })
        }
      }

      // 4. Entrepiso (2do piso en y = floor2Y), dejando libre el hueco de escalera (x=1..2, z=2..6)
      for (let x = 1; x < w - 1; x++) {
        for (let z = 1; z < l - 1; z++) {
          const isStairHole = (x === 1 || x === 2) && z >= 2 && z <= Math.min(l - 2, 2 + floor2Y)
          if (isStairHole) continue
          plan.push({ pos: origin.offset(x, floor2Y, z), kind: 'main' })
        }
      }

      // 5. Techo completo (y = h)
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          plan.push({ pos: origin.offset(x, h, z), kind: 'main' })
        }
      }
    }

    // Ordena por capa Y ascendente y por vecino más cercano dentro de cada capa (2x-3x más rápido)
    plan = sortPlanByLayerAndProximity(plan)

    // Guarda la obra en disco (active_build.json) para poder reanudarla exactamente igual tras reiniciar el bot
    const dimNow = bot.game ? String(bot.game.dimension) : 'overworld'
    saveActiveBuild({
      type,
      material,
      chosenBlock: uniformBlock,
      width: w,
      length: l,
      height: h,
      username,
      dimension: dimNow,
      origin: { x: origin.x, y: origin.y, z: origin.z }
    })

    bot.chat(`${resumeOrigin ? 'Retomando' : 'Construyendo'} ${type} de ${uniformBlock} (${w}x${l}x${h}, ${plan.length} blq).`)
    console.log(`[Construcción] ${resumeOrigin ? 'Retomando' : 'Construyendo'} ${type} de ${uniformBlock} (${w}x${l}x${h}, ${plan.length} bloques) en ${formatCoords(origin)}...`)

    let placed = 0
    let outOfMaterial = false
    buildProgressState = {
      active: true,
      type,
      block: uniformBlock,
      phase: 'Escaneando progreso y despejando',
      placed: 0,
      total: plan.length,
      pct: 0,
      currentY: origin.y
    }

    try {
      // Despejar bloques que estorben dentro del interior de la casa nueva (se omite al reanudar y tiene tope de 15s)
      if (isHouse && !resumeOrigin) {
        console.log('[Construcción] Despejando bloques que estorban dentro del área de la casa...')
        const clearStart = Date.now()
        outerClear:
        for (let y = 0; y < h; y++) {
          for (let x = 1; x < w - 1; x++) {
            for (let z = 1; z < l - 1; z++) {
              if (myToken !== getCancelToken() || !isConnected()) return
              if (Date.now() - clearStart > 15000) break outerClear
              const p = origin.offset(x, y, z)
              const b = bot.blockAt(p)
              if (b && b.boundingBox === 'block' && !isProtectedBlock(b)) {
                await digBlockForBuild(b, myToken)
              }
            }
          }
        }
      }

      // Filtra los bloques que YA están colocados en el mundo para mostrar el progreso real al reanudar
      let pending = []
      let alreadyDone = 0
      for (const step of plan) {
        const existing = bot.blockAt(step.pos)
        const names = step.kind === 'glass' ? glassNames : matNames
        if (existing && (isProtectedBlock(existing) || (existing.boundingBox === 'block' && names.includes(existing.name)))) {
          alreadyDone++
        } else {
          pending.push(step)
        }
      }
      placed = alreadyDone
      buildProgressState.placed = placed
      buildProgressState.pct = Math.min(100, Math.round((placed / Math.max(1, plan.length)) * 100))
      if (alreadyDone > 0) {
        console.log(`[Construcción] Progreso real detectado en el mundo: ${alreadyDone}/${plan.length} bloques ya puestos (faltan ${pending.length}).`)
      }

      const buildStartMs = Date.now()
      let stalledPasses = 0
      const hasSolidNeighbor = (p) => {
        for (const [dx, dy, dz] of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) {
          const nb = bot.blockAt(p.offset(dx, dy, dz))
          if (nb && nb.boundingBox === 'block') return true
        }
        return false
      }

      for (let pass = 0; pass < 25 && pending.length > 0; pass++) {
        const nextPending = []
        let placedThisPass = 0
        const pool = [...pending]

        while (pool.length > 0) {
          if (myToken !== getCancelToken() || !isConnected()) return
          const eyePos = bot.entity.position.offset(0, 1.5, 0)
          // Encuentra la capa Y mínima actual para construir ordenado de abajo hacia arriba
          let minY = Infinity
          for (const st of pool) if (st.pos.y < minY) minY = st.pos.y

          // MODO RÁFAGA (Burst-Place): prioriza primero cualquier bloque ya al alcance (<= 4.35) con apoyo sólido
          let pickIdx = -1
          let bestDist = Infinity
          for (let i = 0; i < pool.length; i++) {
            const st = pool[i]
            if (st.pos.y > minY + 1) continue
            const d = eyePos.distanceTo(st.pos.offset(0.5, 0.5, 0.5))
            if (d <= 4.35 && hasSolidNeighbor(st.pos)) {
              pickIdx = i
              break
            }
            if (st.pos.y === minY && d < bestDist) {
              bestDist = d
              pickIdx = i
            }
          }
          if (pickIdx === -1) pickIdx = 0

          const step = pool.splice(pickIdx, 1)[0]
          const existing = bot.blockAt(step.pos)
          if (existing && isProtectedBlock(existing)) continue
          const names = step.kind === 'glass' ? glassNames : matNames
          if (existing && existing.boundingBox === 'block' && names.includes(existing.name)) continue
          const res = await placeBlockAt(step.pos, names, myToken, gatherCtx)
          if (res === null && step.kind === 'main') {
            const gotMore = await gatherMaterialForBuild(material, matNames, origin, houseBounds, myToken)
            if (!gotMore) {
              outOfMaterial = true
              break
            }
            nextPending.push(step)
            continue
          }
          if (res) {
            placed++
            placedThisPass++
            buildProgressState.phase = `Construyendo capa Y=${step.pos.y}`
            buildProgressState.placed = placed
            buildProgressState.pct = Math.min(100, Math.round((placed / Math.max(1, plan.length)) * 100))
            buildProgressState.currentY = step.pos.y
            if (placed % 15 === 0 || placed === alreadyDone + 1) {
              const mins = Math.max(0.05, (Date.now() - buildStartMs) / 60000)
              const bpm = Math.round((placed - alreadyDone) / mins)
              if (memory && typeof memory.recordBuildSpeed === 'function') memory.recordBuildSpeed(bpm)
              console.log(`[Construcción] Colocados ${placed}/${plan.length} (${buildProgressState.pct}%, ${bpm} blq/min, faltan ${pool.length + nextPending.length})...`)
            }
          } else {
            nextPending.push(step)
          }
        }
        if (outOfMaterial) break
        pending = nextPending
        if (placedThisPass === 0) {
          stalledPasses++
          if (stalledPasses >= 3) break
          // Si se trabó en una capa alta, se acerca al primer bloque pendiente y hace pilar hacia su altura
          if (pending.length > 0) {
            const targetP = pending[0].pos
            console.log(`[Construcción] Reacomodándome para alcanzar ${formatCoords(targetP)} (intento ${stalledPasses}/3)...`)
            await gotoWithTimeout(new GoalNear(targetP.x, Math.floor(bot.entity.position.y), targetP.z, 2), 6000)
            if (targetP.y > bot.entity.position.y + 2) {
              await pillarUpTowardY(targetP.y - 1, myToken)
            }
          }
        } else {
          stalledPasses = 0
        }
      }

      if (myToken === getCancelToken() && isConnected()) {
        if (pending.length === 0) {
          clearActiveBuild()
          if (isHouse || (megaSpec && ['castillo', 'mansion', 'templo'].includes(megaSpec.id))) {
            await placeFinishingDoorsAndTorches(origin, w, l, h, myToken)
          }
        }
        bot.chat(
          outOfMaterial
            ? `Pausado (${placed}/${plan.length}): sin más ${uniformBlock}.`
            : pending.length > 0
              ? `Avance ${type}: ${placed}/${plan.length} (${pending.length} fuera de alcance).`
              : `Terminé ${type} de ${uniformBlock} (${placed} bloques).`
        )
      }
    } finally {
      buildProgressState.active = false
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  async function clearArea({ radius = 4, height = 3 } = {}) {
    const bot = getBot()
    if (!bot || !bot.entity) return

    const r = Math.max(2, Math.min(Number(radius) || 4, 8))
    const h = Math.max(2, Math.min(Number(height) || 3, 5))

    stopCurrentTasks('mine')
    const myToken = getCancelToken()
    const center = bot.entity.position.floored()

    const targets = []
    for (let y = h - 1; y >= 0; y--) {
      for (let x = -r; x <= r; x++) {
        for (let z = -r; z <= r; z++) {
          const p = center.offset(x, y, z)
          const b = bot.blockAt(p)
          if (b && b.boundingBox === 'block' && !isProtectedBlock(b) && bot.canDigBlock(b)) {
            targets.push(p)
          }
        }
      }
    }

    if (!targets.length) {
      bot.chat('Esta zona ya está despejada vos.')
      if (myToken === getCancelToken()) setMode('guard')
      return
    }

    bot.chat(`¡Va pue! Aplanando la zona (${targets.length} bloques en radio ${r})...`)
    console.log(`[Construcción] Limpiando/aplanando ${targets.length} bloques...`)

    let dug = 0
    try {
      for (const pos of targets) {
        if (myToken !== getCancelToken() || !isConnected()) return
        const b = bot.blockAt(pos)
        if (!b || b.boundingBox !== 'block' || isProtectedBlock(b)) continue
        const reached = await gotoReach(pos, myToken, 3)
        if (!reached) continue
        try {
          await equipBestToolForBlock(b)
          await bot.lookAt(pos.offset(0.5, 0.5, 0.5), true)
          await bot.dig(b)
          dug++
          await sleep(80)
        } catch (_) {}
      }

      if (myToken === getCancelToken() && isConnected()) {
        bot.chat(`¡Listo vos! Aplané la zona (${dug} bloques quitados).`)
      }
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  async function resumeSavedBuild() {
    const saved = loadActiveBuild()
    const bot = getBot()
    if (!saved || !bot || !bot.entity) return false
    const dimNow = bot.game ? String(bot.game.dimension) : 'overworld'
    if (saved.dimension && saved.dimension !== dimNow) return false
    await buildStructure({
      type: saved.type,
      material: saved.material,
      chosenBlock: saved.chosenBlock,
      width: saved.width,
      length: saved.length,
      height: saved.height,
      username: saved.username,
      resumeOrigin: saved.origin
    })
    return true
  }

  async function buildNetherPortal(username = null) {
    const bot = getBot()
    if (!bot || !bot.entity || !bot.registry?.blocksByName) return false

    stopCurrentTasks('bridge')
    const myToken = getCancelToken()

    const countObs = () => bot.inventory.items().filter((i) => i.name === 'obsidian').reduce((s, i) => s + i.count, 0)
    if (countObs() < 10) {
      await restockMaterialFromChests(['obsidian'], myToken, 16)
    }
    if (countObs() < 10) {
      bot.chat(`Necesito al menos 10 bloques de obsidiana para el portal al Nether (tengo ${countObs()}).`)
      if (myToken === getCancelToken()) setMode('guard')
      return false
    }

    const base = bot.entity.position.floored()
    const origin = base.offset(2, 0, -1)

    // Marco estándar 4x5 de 10 obsidianas (sin esquinas obligatorias)
    const frameCoords = [
      // Base y=0
      origin.offset(1, 0, 0), origin.offset(2, 0, 0),
      // Pilares y=1..3 (requiere bloques temporales en esquinas y=0 si están vacías, o coloca desde abajo)
      origin.offset(0, 0, 0), origin.offset(3, 0, 0),
      origin.offset(0, 1, 0), origin.offset(3, 1, 0),
      origin.offset(0, 2, 0), origin.offset(3, 2, 0),
      origin.offset(0, 3, 0), origin.offset(3, 3, 0),
      // Techo y=4
      origin.offset(1, 4, 0), origin.offset(2, 4, 0)
    ]

    bot.chat(`¡Construyendo portal al Nether en ${formatCoords(origin)} vos!`)
    console.log(`[Portal] Construyendo portal al Nether en ${formatCoords(origin)}...`)

    try {
      // Despejar el interior 2x3 (x=1..2, y=1..3)
      for (let y = 1; y <= 3; y++) {
        for (let x = 1; x <= 2; x++) {
          if (myToken !== getCancelToken()) return false
          const p = origin.offset(x, y, 0)
          const b = bot.blockAt(p)
          if (b && b.boundingBox === 'block' && !isProtectedBlock(b)) {
            await digBlockForBuild(b, myToken)
          }
        }
      }

      // Colocar marco (las esquinas y=0 usan piedra si hay, o obsidiana si sobra)
      for (let pass = 0; pass < 4; pass++) {
        let missing = 0
        for (let idx = 0; idx < frameCoords.length; idx++) {
          if (myToken !== getCancelToken()) return false
          const p = frameCoords[idx]
          const isCornerBase = idx === 2 || idx === 3
          const existing = bot.blockAt(p)
          if (existing && existing.name === 'obsidian') continue
          if (isCornerBase && existing && existing.boundingBox === 'block') continue
          const mat = isCornerBase ? ['cobblestone', 'stone', 'dirt', 'obsidian'] : ['obsidian']
          const ok = await placeBlockAt(p, mat, myToken)
          if (!ok) missing++
        }
        if (missing === 0) break
      }

      // Encender el portal con flint_and_steel
      let lighter = bot.inventory.items().find((i) => i.name === 'flint_and_steel')
      if (!lighter) {
        await restockMaterialFromChests(['flint_and_steel'], myToken, 16)
        lighter = bot.inventory.items().find((i) => i.name === 'flint_and_steel')
      }
      if (!lighter && bot.registry.itemsByName?.flint_and_steel) {
        const rec = bot.recipesFor(bot.registry.itemsByName.flint_and_steel.id, null, 1, null)
        if (rec.length) {
          try { await bot.craft(rec[0], 1, null); await sleep(120) } catch (_) {}
          lighter = bot.inventory.items().find((i) => i.name === 'flint_and_steel')
        }
      }

      const baseObs = bot.blockAt(origin.offset(1, 0, 0))
      if (lighter && baseObs) {
        await gotoReach(origin.offset(1, 1, 0), myToken, 3)
        try {
          await bot.equip(lighter, 'hand')
          await bot.lookAt(baseObs.position.offset(0.5, 1, 0.5), true)
          await bot.placeBlock(baseObs, new Vec3(0, 1, 0))
          await sleep(250)
          bot.chat(`¡Portal al Nether listo y encendido en ${formatCoords(origin)} vos! Guardé el waypoint "portal_nether".`)
        } catch (_) {
          bot.chat(`¡Armé el marco del portal al Nether en ${formatCoords(origin)}, pero no pude encenderlo automáticamente!`)
        }
      } else {
        bot.chat(`¡Armé el marco del portal al Nether en ${formatCoords(origin)}! Solo falta encenderlo con mechero (flint_and_steel).`)
      }

      if (ctx.waypoints) {
        const dim = bot.game ? String(bot.game.dimension) : 'overworld'
        ctx.waypoints.setWaypoint('portal_nether', origin.offset(1, 1, 0), dim)
      }
      return true
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  async function buildCustomPlan({ name = 'diseño', entries = [], fallbackMaterial = 'piedra' } = {}) {
    const bot = getBot()
    if (!bot || !bot.entity || !Array.isArray(entries) || !entries.length) {
      if (bot) bot.chat('El plano está vacío o no pude cargarlo vos.')
      return false
    }

    // Antes de empezar a construir, verifica que traiga comida (>=8), pico, hacha, espada y armadura
    if (typeof onEnsureBuildReadiness === 'function') {
      try { await onEnsureBuildReadiness() } catch (_) {}
      if (!isConnected()) return
    }

    stopCurrentTasks('bridge', true)
    const myToken = getCancelToken()
    const base = bot.entity.position.floored()
    const origin = base.offset(2, 0, 2)
    const fallbackBlock = pickSingleUniformBlock(resolveMaterialList(fallbackMaterial, bot.registry), fallbackMaterial)

    let plan = entries.map((e) => ({
      pos: origin.plus(e.offset),
      block: e.block || fallbackBlock
    }))
    plan = sortPlanByLayerAndProximity(plan)

    buildProgressState = {
      active: true,
      type: name,
      block: fallbackBlock,
      placed: 0,
      total: plan.length,
      pct: 0,
      currentY: origin.y
    }

    bot.chat(`¡Construyendo plano "${name}" (${plan.length} bloques) desde ${formatCoords(origin)}! Di "para" para detenerme.`)
    console.log(`[Plano] Construyendo "${name}" (${plan.length} bloques) en ${formatCoords(origin)}...`)

    const gatherCtx = { material: fallbackMaterial, origin, houseBounds: null }
    let placed = 0

    try {
      let pending = plan
      let stalledPasses = 0
      for (let pass = 0; pass < 18 && pending.length > 0; pass++) {
        const nextPending = []
        let placedThisPass = 0
        for (const step of pending) {
          if (myToken !== getCancelToken() || !isConnected()) return false
          const existing = bot.blockAt(step.pos)
          if (existing && isProtectedBlock(existing)) continue
          if (existing && existing.boundingBox === 'block' && existing.name === step.block) continue

          // Intenta el bloque exacto del plano; si no existe en inventario/cofres, usa bloque de respaldo limpio
          const candidateNames = step.block === fallbackBlock ? [fallbackBlock] : [step.block, fallbackBlock]
          const res = await placeBlockAt(step.pos, candidateNames, myToken, gatherCtx)
          if (res === null) {
            const gotMore = await gatherMaterialForBuild(fallbackMaterial, [fallbackBlock], origin, null, myToken)
            if (!gotMore) break
            nextPending.push(step)
            continue
          }
          if (res) {
            placed++
            placedThisPass++
            buildProgressState.phase = `Construyendo capa Y=${step.pos.y}`
            buildProgressState.placed = placed
            buildProgressState.pct = Math.min(100, Math.round((placed / Math.max(1, plan.length)) * 100))
            buildProgressState.currentY = step.pos.y
            if (placed % 15 === 0 || placed === 1) {
              console.log(`[Plano:${name}] Colocados ${placed}/${plan.length} (${buildProgressState.pct}%)...`)
            }
          } else {
            nextPending.push(step)
          }
        }
        pending = nextPending
        if (placedThisPass === 0) {
          stalledPasses++
          if (stalledPasses >= 3) break
          if (pending.length > 0) {
            const tp = pending[0].pos
            await gotoWithTimeout(new GoalNear(tp.x, Math.floor(bot.entity.position.y), tp.z, 2), 5000)
            if (tp.y > bot.entity.position.y + 2) await pillarUpTowardY(tp.y - 1, myToken)
          }
        } else {
          stalledPasses = 0
        }
      }

      if (myToken === getCancelToken() && isConnected()) {
        bot.chat(`¡Listo vos! Plano "${name}" avanzado: ${placed}/${plan.length} bloques colocados.`)
      }
      return true
    } finally {
      buildProgressState.active = false
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  return {
    replaceBlocksNearby,
    buildStructure,
    buildCustomPlan,
    buildNetherPortal,
    clearArea,
    loadActiveBuild,
    clearActiveBuild,
    resumeSavedBuild,
    getBuildProgress
  }
}

module.exports = { createBuilderHelpers, resolveMaterialList }
