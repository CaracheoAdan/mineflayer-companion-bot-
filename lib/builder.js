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
    equipFromList, PICKAXE_PRIORITY, AXE_PRIORITY
  } = ctx

  let buildProgressState = {
    active: false,
    type: null,
    block: null,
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

  // Elige UN SOLO bloque uniforme para que la construcción no mezcle 10 tipos distintos de madera o piedra
  function pickSingleUniformBlock(materialNames, materialLabel) {
    const bot = getBot()
    const inv = bot ? bot.inventory.items() : []
    const counts = new Map()
    for (const item of inv) {
      if (materialNames.includes(item.name)) {
        counts.set(item.name, (counts.get(item.name) || 0) + item.count)
      }
    }
    const labelLow = String(materialLabel || '').toLowerCase()
    const isWood = labelLow.includes('madera') || materialNames.some((n) => n.endsWith('_planks'))
    const isStone = labelLow.includes('piedra') || materialNames.includes('cobblestone')

    // Filtra candidatos limpios (en madera prefiere tablones sobre troncos; en piedra prefiere adoquín/ladrillo sobre diorita/granito)
    const cleanCandidates = materialNames.filter((n) => {
      if (isWood) return n.endsWith('_planks')
      if (isStone) return ['cobblestone', 'stone_bricks', 'cobbled_deepslate', 'deepslate_bricks', 'stone', 'deepslate'].includes(n)
      return true
    })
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

    const positions = bot.findBlocks({ matching: chestIds, maxDistance, count: 14 })
    const botPos = bot.entity.position
    positions.sort((a, b) => botPos.distanceTo(a) - botPos.distanceTo(b))

    let pulled = 0
    for (const pos of positions) {
      if (myToken !== getCancelToken() || !isConnected()) return false
      if (Math.abs(pos.y - botPos.y) > 3) continue
      if (isBadChest && isBadChest(pos)) continue
      const block = bot.blockAt(pos)
      if (!block) continue

      try {
        if (bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5)) > 2.8) {
          bot.pathfinder.setMovements(getSafeMovements())
          try {
            await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 2))
          } catch (_) {
            await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 3))
          }
        }
        if (myToken !== getCancelToken()) return false

        await bot.lookAt(pos.offset(0.5, 0.5, 0.5), true)
        const chest = openContainerSafe
          ? await openContainerSafe(block, 5000)
          : await bot.openContainer(block)
        try {
          const matches = chest.containerItems().filter((i) => set.has(i.name))
          for (const item of matches) {
            if (bot.inventory.emptySlotCount() <= 1 || pulled >= 192) break
            await chest.withdraw(item.type, null, item.count)
            pulled += item.count
            await sleep(90)
          }
        } finally {
          try { chest.close() } catch (_) {}
          await sleep(140)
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
    const fillNames = ['cobblestone', 'cobbled_deepslate', 'dirt', 'stone', 'deepslate', 'oak_planks', 'spruce_planks']
    let climbed = 0
    while (myToken === getCancelToken() && isConnected() && Math.floor(bot.entity.position.y) < targetY && climbed < 5) {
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

  async function gotoReach(pos, myToken, range = 3) {
    const bot = getBot()
    const center = pos.offset(0.5, 0.5, 0.5)
    if (bot.entity.position.distanceTo(center) <= range + 0.8) return true
    // Si el bloque está alto (2do piso, torres o techo), intenta subir caminando o haciendo andamio/pilar
    if (pos.y > bot.entity.position.y + 3.5) {
      await gotoWithTimeout(new GoalNear(pos.x, pos.y - 1, pos.z, 2), 5000)
      if (myToken !== getCancelToken()) return false
      if (bot.entity.position.distanceTo(center) <= 4.6) return true
      if (pos.y > bot.entity.position.y + 3.5) {
        await gotoWithTimeout(new GoalNear(pos.x, Math.floor(bot.entity.position.y), pos.z, 2), 4000)
        await pillarUpTowardY(pos.y - 2, myToken)
        if (myToken !== getCancelToken()) return false
        if (bot.entity.position.distanceTo(center) <= 4.8) return true
      }
    }
    await gotoWithTimeout(new GoalNear(pos.x, pos.y, pos.z, range), 4500)
    if (myToken !== getCancelToken()) return false
    if (bot.entity.position.distanceTo(center) <= 4.5) return true
    await gotoWithTimeout(new GoalNear(pos.x, pos.y, pos.z, range + 1), 3500)
    if (myToken !== getCancelToken()) return false
    if (bot.entity.position.distanceTo(center) <= 4.8) return true

    // Último recurso imparable: usa digMovements para romper cualquier obstáculo que bloquee el paso
    try {
      bot.pathfinder.setMovements(getDigMovements())
      await Promise.race([
        bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, range)),
        new Promise((_, reject) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} reject(new Error('t')) }, 5000))
      ])
    } catch (_) {}
    return myToken === getCancelToken() && bot.entity.position.distanceTo(center) <= 5.0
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
    if (isProtectedBlock(block) || !bot.canDigBlock(block)) return false
    const reached = await gotoReach(block.position, myToken, 3.5)
    if (!reached || myToken !== getCancelToken()) return false
    await equipBestToolForBlock(block)
    let timer = null
    try {
      await bot.lookAt(block.position.offset(0.5, 0.5, 0.5), true)
      await Promise.race([
        bot.dig(block, true),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            try { bot.stopDigging() } catch (_) {}
            reject(new Error('dig_timeout'))
          }, 6000)
        })
      ])
      await sleep(70)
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
      sourceNames = ['deepslate', 'cobbled_deepslate']
    } else {
      // Para cobblestone / piedra uniforme: solo pica stone y cobblestone (evita mezclar granito/diorita/andesita)
      sourceNames = ['stone', 'cobblestone']
    }

    const sourceIds = sourceNames
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)
    if (!sourceIds.length) return false

    const isInsideHouse = (p) => {
      if (!houseBounds) return false
      return p.x >= houseBounds.minX - 1 && p.x <= houseBounds.maxX + 1 &&
        p.z >= houseBounds.minZ - 1 && p.z <= houseBounds.maxZ + 1 &&
        p.y >= houseBounds.minY - 1 && p.y <= houseBounds.maxY + 1
    }

    bot.chat(`Me quedé sin ${material} en inventario y cofres, voy a buscar más cerca para seguir construyendo...`)
    console.log(`[Construcción] Buscando material (${material}) en los alrededores...`)

    const targetDigs = isWood ? 16 : 48
    let gathered = 0

    for (let i = 0; i < targetDigs; i++) {
      if (myToken !== getCancelToken() || !isConnected()) return false
      let blk = bot.findBlock({
        maxDistance: 48,
        matching: (b) => {
          if (!b || !sourceIds.includes(b.type)) return false
          if (!b.position) return true
          if (isInsideHouse(b.position)) return false
          if (Math.abs(b.position.y - bot.entity.position.y) > 14) return false
          return true
        }
      })
      // Si busca piedra y solo hay tierra/pasto encima, excava 2-4 bloques abajo fuera de la casa para llegar a la piedra
      if (!blk && !isWood && !isDirt) {
        const quarryBase = houseBounds
          ? new Vec3(houseBounds.maxX + 4, Math.floor(bot.entity.position.y), houseBounds.maxZ + 4)
          : bot.entity.position.floored().offset(5, 0, 5)
        await gotoWithTimeout(new GoalNear(quarryBase.x, quarryBase.y, quarryBase.z, 2), 8000)
        for (let d = 1; d <= 5; d++) {
          const under = bot.blockAt(bot.entity.position.floored().offset(0, -1, 0))
          if (under && under.boundingBox === 'block' && !isProtectedBlock(under)) {
            await digBlockForBuild(under, myToken)
            if (sourceIds.includes(under.type)) {
              gathered++
              break
            }
          }
        }
        blk = bot.findBlock({
          maxDistance: 16,
          matching: (b) => b && sourceIds.includes(b.type) && (!b.position || !isInsideHouse(b.position))
        })
      }
      if (!blk) break
      const ok = await digBlockForBuild(blk, myToken)
      if (!ok) continue
      gathered++
      if (gathered % 4 === 0) {
        await gotoWithTimeout(new GoalNear(blk.position.x, blk.position.y, blk.position.z, 1), 2000)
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
    if (gotMat) {
      console.log(`[Construcción] Conseguí más ${material} (${gathered} bloques picados), retomando obra...`)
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

    try {
      const freshItem = findMaterialItemInInventory(materialNames)
      if (!freshItem) return null
      await bot.equip(freshItem, 'hand')
      await bot.lookAt(ref.position.offset(0.5 + faceVec.x * 0.5, 0.5 + faceVec.y * 0.5, 0.5 + faceVec.z * 0.5), true)
      await Promise.race([
        bot.placeBlock(ref, faceVec),
        new Promise((_, reject) => setTimeout(() => reject(new Error('place_timeout')), 2500))
      ])
      await sleep(80)
      const placed = bot.blockAt(pos)
      return Boolean(placed && placed.boundingBox === 'block')
    } catch (_) {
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

    stopCurrentTasks('bridge', true)
    const myToken = getCancelToken()

    // Si viene de reanudar obra guardada en disco, usa exactamente el mismo origen, tamaño y bloque
    const base = bot.entity.position.floored()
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

    bot.chat(`¡A construir pue! ${resumeOrigin ? 'Retomando' : 'Armando'} ${type} de ${uniformBlock} (${w}x${l}x${h}, ${plan.length} bloques) en ${formatCoords(origin)}, dejando los cofres adentro. Di "para" para detenerme.`)
    console.log(`[Construcción] ${resumeOrigin ? 'Retomando' : 'Construyendo'} ${type} de ${uniformBlock} (${w}x${l}x${h}, ${plan.length} bloques) en ${formatCoords(origin)}...`)

    let placed = 0
    let outOfMaterial = false
    buildProgressState = {
      active: true,
      type,
      block: uniformBlock,
      placed: 0,
      total: plan.length,
      pct: 0,
      currentY: origin.y
    }

    try {
      // Despejar bloques que estorben dentro del interior de la casa (sin tocar cofres/camas/hornos)
      if (isHouse) {
        console.log('[Construcción] Despejando bloques que estorban dentro del área de la casa...')
        for (let y = 0; y < h; y++) {
          for (let x = 1; x < w - 1; x++) {
            for (let z = 1; z < l - 1; z++) {
              if (myToken !== getCancelToken() || !isConnected()) return
              const p = origin.offset(x, y, z)
              const b = bot.blockAt(p)
              if (b && b.boundingBox === 'block' && !isProtectedBlock(b)) {
                await digBlockForBuild(b, myToken)
              }
            }
          }
        }
      }

      let pending = plan
      let stalledPasses = 0
      for (let pass = 0; pass < 25 && pending.length > 0; pass++) {
        const nextPending = []
        let placedThisPass = 0
        for (const step of pending) {
          if (myToken !== getCancelToken() || !isConnected()) return
          const existing = bot.blockAt(step.pos)
          if (existing && isProtectedBlock(existing)) continue
          const names = step.kind === 'glass' ? glassNames : matNames
          if (existing && existing.boundingBox === 'block' && names.includes(existing.name)) continue
          const res = await placeBlockAt(step.pos, names, myToken, gatherCtx)
          if (res === null && step.kind === 'main') {
            // Reintenta recolectar material sin rendirse a la primera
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
            buildProgressState.placed = plan.length - nextPending.length
            buildProgressState.pct = Math.min(100, Math.round((placed / Math.max(1, plan.length)) * 100))
            buildProgressState.currentY = step.pos.y
            if (placed % 10 === 0 || placed === 1) {
              console.log(`[Construcción] Colocados ${placed}/${plan.length} bloques (pasada ${pass + 1}, faltan ${pending.length})...`)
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
            ? `Puse ${placed}/${plan.length} bloque(s) de ${uniformBlock}, pero me quedé sin más material vos.`
            : pending.length > 0
              ? `Avancé ${placed}/${plan.length} bloques de ${type} (${pending.length} quedaron fuera de alcance).`
              : `¡Chulo vos! Terminé de construir ${type} de ${uniformBlock} (${placed} bloques colocados, iluminada).`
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

  return {
    replaceBlocksNearby,
    buildStructure,
    clearArea,
    loadActiveBuild,
    clearActiveBuild,
    resumeSavedBuild,
    getBuildProgress
  }
}

module.exports = { createBuilderHelpers, resolveMaterialList }
