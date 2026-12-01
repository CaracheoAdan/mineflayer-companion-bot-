const { Vec3 } = require('vec3')
const { goals } = require('mineflayer-pathfinder')
const { GoalNear } = goals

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
    getBot, getSafeMovements, stopCurrentTasks, getCancelToken,
    setMode, sleep, formatCoords, openContainerSafe, isBadChest,
    equipFromList, PICKAXE_PRIORITY, AXE_PRIORITY
  } = ctx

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

  async function gotoReach(pos, myToken, range = 3) {
    const bot = getBot()
    const center = pos.offset(0.5, 0.5, 0.5)
    if (bot.entity.position.distanceTo(center) <= range + 0.8) return true
    bot.pathfinder.setMovements(getSafeMovements())
    try {
      await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, range))
      return myToken === getCancelToken()
    } catch (_) {
      try {
        await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, range + 1))
        return myToken === getCancelToken() && bot.entity.position.distanceTo(center) <= 4.5
      } catch (_) {
        return bot.entity.position.distanceTo(center) <= 4.5
      }
    }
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
        try {
          bot.pathfinder.setMovements(getSafeMovements())
          await bot.pathfinder.goto(new GoalNear(candidate.x, candidate.y, candidate.z, 0))
          return
        } catch (_) {}
      }
    }
  }

  async function placeBlockAt(pos, materialNames, myToken) {
    const bot = getBot()
    const existing = bot.blockAt(pos)
    if (!existing || existing.boundingBox === 'block') return false

    let item = findMaterialItemInInventory(materialNames)
    if (!item) {
      const okRestock = await restockMaterialFromChests(materialNames, myToken)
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
      await bot.placeBlock(ref, faceVec)
      await sleep(110)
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

    stopCurrentTasks('bridge')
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

  async function buildStructure({ type = 'casa', material = 'piedra', width = 7, length = 7, height = 4, username = null } = {}) {
    const bot = getBot()
    if (!bot || !bot.registry?.blocksByName) return

    const matNames = resolveMaterialList(material, bot.registry)
    const glassNames = MATERIAL_GROUPS.vidrio
    const w = Math.max(3, Math.min(Number(width) || 7, 15))
    const l = Math.max(3, Math.min(Number(length) || 7, 15))
    const h = Math.max(2, Math.min(Number(height) || 4, 14))

    stopCurrentTasks('bridge')
    const myToken = getCancelToken()

    if (!findMaterialItemInInventory(matNames)) {
      const ok = await restockMaterialFromChests(matNames, myToken)
      if (!ok) {
        bot.chat(`No traigo ${material} ni encontré en cofres cercanos para construir vos.`)
        if (myToken === getCancelToken()) setMode('guard')
        return
      }
    }

    const requester = username ? bot.players[username] : null
    const base = (requester && requester.entity ? requester.entity.position : bot.entity.position).floored()
    // Desplaza un poco la estructura para no construir encima del jugador
    const origin = base.offset(2, 0, 2)

    const plan = [] // { pos: Vec3, kind: 'main' | 'glass' }
    const kindNorm = String(type || 'casa').toLowerCase()

    if (kindNorm.includes('piso') || kindNorm.includes('plataform') || kindNorm.includes('suelo')) {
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
      // Casa completa: piso, paredes con ventanas, entrada 1x2 y techo
      const doorX = Math.floor(w / 2)
      const midZ = Math.floor(l / 2)
      // Piso
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          plan.push({ pos: origin.offset(x, -1, z), kind: 'main' })
        }
      }
      // Paredes con entrada y ventanas
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          for (let z = 0; z < l; z++) {
            const isWall = x === 0 || x === w - 1 || z === 0 || z === l - 1
            if (!isWall) continue
            if (z === 0 && x === doorX && (y === 0 || y === 1)) continue // Puerta
            const isWindow = y === 1 && (
              ((x === 0 || x === w - 1) && Math.abs(z - midZ) <= 1) ||
              (z === l - 1 && Math.abs(x - doorX) <= 1)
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
      // Techo
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          plan.push({ pos: origin.offset(x, h, z), kind: 'main' })
        }
      }
    }

    // Ordena estrictamente por capa Y ascendente
    plan.sort((a, b) => a.pos.y - b.pos.y)

    bot.chat(`¡A construir pue! Armando ${type} de ${material} (${plan.length} bloques) cerca de ${formatCoords(origin)}. Di "para" para detenerme.`)
    console.log(`[Construcción] Construyendo ${type} (${plan.length} bloques) en ${formatCoords(origin)}...`)

    let placed = 0
    let outOfMaterial = false

    try {
      for (const step of plan) {
        if (myToken !== getCancelToken() || !isConnected()) return
        const names = step.kind === 'glass' ? glassNames : matNames
        const res = await placeBlockAt(step.pos, names, myToken)
        if (res === null && step.kind === 'main') {
          outOfMaterial = true
          break
        }
        if (res) {
          placed++
          if (placed % 15 === 0 || placed === 1) {
            console.log(`[Construcción] Colocados ${placed}/${plan.length} bloques...`)
          }
        }
      }

      if (myToken === getCancelToken() && isConnected()) {
        bot.chat(
          outOfMaterial
            ? `Puse ${placed} bloque(s) de la estructura, pero me quedé sin más ${material} vos.`
            : `¡Chulo vos! Terminé de construir ${type} (${placed} bloques colocados).`
        )
      }
    } finally {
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

  return {
    replaceBlocksNearby,
    buildStructure,
    clearArea
  }
}

module.exports = { createBuilderHelpers, resolveMaterialList }
