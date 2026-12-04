const { Vec3 } = require('vec3')
const { goals } = require('mineflayer-pathfinder')
const { GoalNear, GoalBlock, GoalFollow } = goals

const DEADLY_LIQUIDS = new Set(['lava', 'flowing_lava'])
const WATER_LIQUIDS = new Set(['water', 'flowing_water'])
const PROTECTED_MINE_BLOCKS = new Set([
  'chest', 'trapped_chest', 'ender_chest', 'barrel', 'crafting_table',
  'furnace', 'blast_furnace', 'smoker', 'anvil', 'enchanting_table', 'bedrock'
])

const ORE_PROFILES = {
  diamante: {
    blocks: ['diamond_ore', 'deepslate_diamond_ore'],
    minPickTier: 2, // 0=wood, 1=stone, 2=iron, 3=diamond/netherite
    targetY: -52,
    needsDigDown: true
  },
  hierro: {
    blocks: ['iron_ore', 'deepslate_iron_ore'],
    minPickTier: 1,
    targetY: 16,
    needsDigDown: true
  },
  oro: {
    blocks: ['gold_ore', 'deepslate_gold_ore', 'nether_gold_ore'],
    minPickTier: 2,
    targetY: -16,
    needsDigDown: true
  },
  carbon: {
    blocks: ['coal_ore', 'deepslate_coal_ore'],
    minPickTier: 0,
    targetY: 48,
    needsDigDown: true
  },
  cobre: {
    blocks: ['copper_ore', 'deepslate_copper_ore'],
    minPickTier: 1,
    targetY: 48,
    needsDigDown: true
  },
  redstone: {
    blocks: ['redstone_ore', 'deepslate_redstone_ore'],
    minPickTier: 2,
    targetY: -52,
    needsDigDown: true
  },
  lapislazuli: {
    blocks: ['lapis_ore', 'deepslate_lapis_ore'],
    minPickTier: 1,
    targetY: 0,
    needsDigDown: true
  },
  esmeralda: {
    blocks: ['emerald_ore', 'deepslate_emerald_ore'],
    minPickTier: 2,
    targetY: 64,
    needsDigDown: false
  },
  cuarzo: {
    blocks: ['nether_quartz_ore'],
    minPickTier: 0,
    targetY: 40,
    needsDigDown: false
  },
  obsidiana: {
    blocks: ['obsidian'],
    minPickTier: 3,
    targetY: null,
    needsDigDown: false
  },
  netherite: {
    blocks: ['ancient_debris'],
    minPickTier: 3,
    targetY: 15,
    needsDigDown: true
  },
  escombros: {
    blocks: ['ancient_debris'],
    minPickTier: 3,
    targetY: 15,
    needsDigDown: true
  },
  piedra: {
    blocks: ['stone', 'deepslate'],
    minPickTier: 0,
    targetY: null,
    needsDigDown: false
  },
  madera: {
    blocks: ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log', 'pale_oak_log'],
    minPickTier: -1,
    targetY: null,
    needsDigDown: false
  }
}

const PICKAXE_TIER = {
  wooden_pickaxe: 0,
  golden_pickaxe: 0,
  stone_pickaxe: 1,
  iron_pickaxe: 2,
  diamond_pickaxe: 3,
  netherite_pickaxe: 3
}

const FILL_BLOCKS = [
  'cobblestone', 'cobbled_deepslate', 'deepslate', 'stone', 'dirt', 'netherrack',
  'andesite', 'diorite', 'granite', 'tuff', 'oak_planks', 'spruce_planks'
]

const TUNNEL_DIRS = [
  new Vec3(1, 0, 0),
  new Vec3(0, 0, 1),
  new Vec3(-1, 0, 0),
  new Vec3(0, 0, -1)
]

const ORE_DROP_ITEMS = {
  diamante: ['diamond'],
  esmeralda: ['emerald'],
  hierro: ['raw_iron', 'iron_ore', 'deepslate_iron_ore'],
  oro: ['raw_gold', 'gold_ore', 'deepslate_gold_ore'],
  cobre: ['raw_copper'],
  carbon: ['coal'],
  redstone: ['redstone'],
  lapislazuli: ['lapis_lazuli'],
  cuarzo: ['quartz'],
  netherite: ['ancient_debris'],
  escombros: ['ancient_debris'],
  obsidiana: ['obsidian']
}

const JUNK_DROP_PRIORITY = [
  'rotten_flesh', 'poisonous_potato', 'spider_eye', 'bone', 'string',
  'dirt', 'coarse_dirt', 'rooted_dirt', 'gravel', 'sand', 'red_sand',
  'diorite', 'andesite', 'granite', 'tuff', 'calcite', 'netherrack',
  'wheat_seeds', 'beetroot_seeds', 'melon_seeds', 'pumpkin_seeds',
  'cobblestone', 'cobbled_deepslate', 'deepslate', 'stone', 'flint'
]

function createMinerHelpers(ctx) {
  const {
    getBot, getSafeMovements, getDigMovements, stopCurrentTasks, getCancelToken,
    setMode, setLooting, equipBestWeapon, equipBestArmorAndOffhand, equipFromList,
    tryEatIfNeeded, buildEmergencyBunker, openContainerSafe, PICKAXE_PRIORITY, AXE_PRIORITY, HOSTILE_MOB_NAMES,
    chestPosKey, sleep, formatCoords, memory, waypoints, learner, onReturnHomeDeposit, onEnsurePickaxe
  } = ctx

  function isConnected() {
    const bot = getBot()
    return Boolean(bot && bot._client && bot._client.state === 'play')
  }

  function getBestPickaxeTier() {
    const bot = getBot()
    let best = -1
    for (const item of bot.inventory.items()) {
      const t = PICKAXE_TIER[item.name]
      if (t !== undefined && t > best) best = t
    }
    return best
  }

  function getItemDamageUsed(item) {
    if (!item) return 0
    if (typeof item.durabilityUsed === 'number' && item.durabilityUsed > 0) return item.durabilityUsed
    try {
      if (Array.isArray(item.components)) {
        const dmg = item.components.find((c) => c && c.type === 'damage')
        if (dmg && typeof dmg.data === 'number') return dmg.data
      }
    } catch (_) {}
    return 0
  }

  function isBestPickaxeLowDurability(minTier = 0) {
    const bot = getBot()
    const valid = bot.inventory.items().filter((i) => (PICKAXE_TIER[i.name] ?? -1) >= minTier)
    if (!valid.length) return true
    for (const p of valid) {
      const maxDur = p.maxDurability || (p.name.startsWith('diamond') ? 1561 : p.name.startsWith('iron') ? 250 : p.name.startsWith('netherite') ? 2031 : 131)
      const used = getItemDamageUsed(p)
      if (maxDur - used > 20) return false
    }
    return true
  }

  async function ensurePlanksAndSticksInMine(minPlanksAfterSticks = 4, minSticks = 2) {
    const bot = getBot()
    const countPlanks = () => bot.inventory.items().filter((i) => i.name.endsWith('_planks')).reduce((a, b) => a + b.count, 0)
    const countSticks = () => bot.inventory.items().filter((i) => i.name === 'stick').reduce((a, b) => a + b.count, 0)
    const extraForSticks = countSticks() < minSticks ? 2 : 0
    const totalPlanksNeeded = minPlanksAfterSticks + extraForSticks

    const logs = bot.inventory.items().filter((i) => i.name.endsWith('_log') || i.name.endsWith('_stem'))
    for (const log of logs) {
      if (countPlanks() >= totalPlanksNeeded) break
      const wood = log.name.replace(/_(log|stem)$/, '')
      const plankDef = bot.registry.itemsByName[`${wood}_planks`]
      const pRec = plankDef ? bot.recipesFor(plankDef.id, null, 1, null) : []
      if (pRec.length) {
        const needLogs = Math.min(log.count, Math.ceil((totalPlanksNeeded - countPlanks()) / 4))
        if (needLogs > 0) {
          try { await bot.craft(pRec[0], needLogs, null); await sleep(100) } catch (_) {}
        }
      }
    }

    if (countSticks() < minSticks && bot.registry.itemsByName?.stick) {
      const stickRec = bot.recipesFor(bot.registry.itemsByName.stick.id, null, 1, null)
      if (stickRec.length) {
        try { await bot.craft(stickRec[0], 1, null); await sleep(100) } catch (_) {}
      }
    }
  }

  async function placeSimpleBlockNearFeet(itemName) {
    const bot = getBot()
    const item = bot.inventory.items().find((i) => i.name === itemName)
    if (!item) return null
    const feet = bot.entity.position.floored()
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
      const pos = feet.offset(dx, 0, dz)
      const cur = bot.blockAt(pos)
      const below = bot.blockAt(pos.offset(0, -1, 0))
      if (!cur || cur.boundingBox !== 'empty') continue
      if (!below || below.boundingBox !== 'block') continue
      try {
        await bot.equip(item, 'hand')
        await bot.placeBlock(below, new Vec3(0, 1, 0))
        await sleep(160)
        const placed = bot.blockAt(pos)
        if (placed && placed.name === itemName) return placed
      } catch (_) {}
    }
    return null
  }

  async function tryAutoCraftReplacementPickaxe(minTier, myToken) {
    const bot = getBot()
    if (myToken !== getCancelToken() || !isConnected()) return false
    const candidates = [
      { name: 'diamond_pickaxe', tier: 3, mat: 'diamond' },
      { name: 'iron_pickaxe', tier: 2, mat: 'iron_ingot' },
      { name: 'stone_pickaxe', tier: 1, mat: 'cobblestone' }
    ].filter((c) => c.tier >= minTier)

    const chosen = candidates.find((c) => {
      const count = bot.inventory.items().filter((i) => i.name === c.mat).reduce((a, b) => a + b.count, 0)
      return count >= 3
    })
    if (!chosen || !bot.registry.itemsByName?.[chosen.name]) {
      if (onEnsurePickaxe) {
        return await onEnsurePickaxe(Math.max(0, minTier)).catch(() => false)
      }
      return false
    }

    await ensurePlanksAndSticksInMine(4, 2)
    const tableId = bot.registry.blocksByName?.crafting_table?.id
    let table = tableId !== undefined ? bot.findBlock({ matching: tableId, maxDistance: 6 }) : null
    if (!table) {
      if (!bot.inventory.items().some((i) => i.name === 'crafting_table') && bot.registry.itemsByName?.crafting_table) {
        const tRec = bot.recipesFor(bot.registry.itemsByName.crafting_table.id, null, 1, null)
        if (tRec.length) {
          try { await bot.craft(tRec[0], 1, null); await sleep(120) } catch (_) {}
        }
      }
      table = await placeSimpleBlockNearFeet('crafting_table')
    }
    if (!table) {
      if (onEnsurePickaxe) {
        return await onEnsurePickaxe(Math.max(0, minTier)).catch(() => false)
      }
      return false
    }

    if (bot.entity.position.distanceTo(table.position.offset(0.5, 0.5, 0.5)) > 3.2) {
      try {
        bot.pathfinder.setMovements(getSafeMovements())
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(table.position.x, table.position.y, table.position.z, 2)),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3500))
        ])
      } catch (_) {}
    }

    const pickDef = bot.registry.itemsByName[chosen.name]
    const recs = bot.recipesFor(pickDef.id, null, 1, table)
    if (!recs.length) return false
    try {
      await bot.craft(recs[0], 1, table)
      console.log(`[Minería] ¡Auto-crafteé un ${chosen.name} de repuesto en plena mina!`)
      bot.chat(`¡Me crafteé un ${chosen.name} nuevo en la mina para seguir picando vos!`)
      await sleep(150)
      return true
    } catch (_) {
      return false
    }
  }

  // Guarda diamantes/esmeraldas/netherite en un cofre de seguridad en la mina si trae muchos
  async function stashValuablesInSafetyChest(myToken, sessionSafetyChests = null) {
    const bot = getBot()
    if (myToken !== getCancelToken() || !isConnected() || !openContainerSafe) return false
    const valuableNames = new Set(['diamond', 'emerald', 'ancient_debris', 'raw_gold', 'raw_iron'])
    const diamondCount = bot.inventory.items().filter((i) => i.name === 'diamond').reduce((a, b) => a + b.count, 0)
    if (diamondCount < 28) return false

    let chestBlock = null
    if (!bot.inventory.items().some((i) => i.name === 'chest')) {
      await ensurePlanksAndSticksInMine(12, 0)
      const tableId = bot.registry.blocksByName?.crafting_table?.id
      let table = tableId !== undefined ? bot.findBlock({ matching: tableId, maxDistance: 6 }) : null
      if (!table && bot.registry.itemsByName?.crafting_table) {
        const tRec = bot.recipesFor(bot.registry.itemsByName.crafting_table.id, null, 1, null)
        if (tRec.length) {
          try { await bot.craft(tRec[0], 1, null); await sleep(100) } catch (_) {}
        }
        table = await placeSimpleBlockNearFeet('crafting_table')
      }
      if (table && bot.registry.itemsByName?.chest) {
        const cRec = bot.recipesFor(bot.registry.itemsByName.chest.id, null, 1, table)
        if (cRec.length) {
          try { await bot.craft(cRec[0], 1, table); await sleep(120) } catch (_) {}
        }
      }
    }

    if (bot.inventory.items().some((i) => i.name === 'chest')) {
      chestBlock = await placeSimpleBlockNearFeet('chest')
    }
    if (!chestBlock) return false

    try {
      const chest = await openContainerSafe(chestBlock, 5000)
      let saved = 0
      try {
        for (const item of bot.inventory.items()) {
          if (!valuableNames.has(item.name)) continue
          try {
            await chest.deposit(item.type, null, item.count)
            saved += item.count
            await sleep(90)
          } catch (_) {}
        }
      } finally {
        try { chest.close() } catch (_) {}
      }
      if (saved > 0) {
        const dim = bot.game ? String(bot.game.dimension) : 'overworld'
        if (waypoints) waypoints.setWaypoint('cofre_mina', chestBlock.position, dim)
        if (Array.isArray(sessionSafetyChests)) {
          const p = chestBlock.position.floored()
          if (!sessionSafetyChests.some((c) => c.x === p.x && c.y === p.y && c.z === p.z)) {
            sessionSafetyChests.push({ x: p.x, y: p.y, z: p.z, dim })
          }
        }
        if (memory) memory.addLesson(`Guardé ${saved} minerales en cofre seguro en ${formatCoords(chestBlock.position)}`)
        bot.chat(`¡Puse cofre seguro en ${formatCoords(chestBlock.position)} y guardé ${saved} minerales (lo recogeré al regresar a casa)!`)
        console.log(`[Minería] Cofre de seguridad creado en ${formatCoords(chestBlock.position)} con ${saved} minerales.`)
        return true
      }
    } catch (_) {}
    return false
  }

  async function collectSafetyChestsBeforeReturn(myToken, dim, sessionSafetyChests = []) {
    const bot = getBot()
    const targets = [...sessionSafetyChests]
    const savedWp = waypoints ? waypoints.getWaypoint('cofre_mina') : null
    if (savedWp && (!savedWp.dimension || savedWp.dimension === dim)) {
      if (!targets.some((c) => c.x === savedWp.x && c.y === savedWp.y && c.z === savedWp.z)) {
        targets.push({ x: savedWp.x, y: savedWp.y, z: savedWp.z, dim })
      }
    }
    if (!targets.length) return

    let collectedTotal = 0
    for (const c of targets) {
      if (myToken !== getCancelToken() || !isConnected()) return
      const targetPos = new Vec3(c.x, c.y, c.z)
      if (bot.entity.position.distanceTo(targetPos) > 160) continue

      console.log(`[Minería] Pasando a recoger cofre seguro de la mina en ${formatCoords(targetPos)}...`)
      try {
        bot.pathfinder.setMovements(getSafeMovements())
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(c.x, c.y, c.z, 2)),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 18000))
        ])
      } catch (_) {}

      const chestBlock = bot.blockAt(targetPos)
      if (!chestBlock || (chestBlock.name !== 'chest' && chestBlock.name !== 'barrel')) continue

      let emptied = true
      try {
        const chest = await openContainerSafe(chestBlock, 5000)
        try {
          for (const item of chest.containerItems()) {
            if (bot.inventory.emptySlotCount() <= 0) {
              emptied = false
              break
            }
            try {
              await chest.withdraw(item.type, null, item.count)
              collectedTotal += item.count
              await sleep(90)
            } catch (_) {
              emptied = false
            }
          }
        } finally {
          try { chest.close() } catch (_) {}
        }
      } catch (err) {
        console.log(`[Minería] No pude abrir cofre seguro en ${formatCoords(targetPos)}: ${err.message}`)
        emptied = false
      }

      if (emptied) {
        try {
          await equipFromList(AXE_PRIORITY)
          await digWithTimeout(chestBlock, null)
          await sleep(250)
          await collectNearbyDrops(5, myToken, targetPos)
        } catch (_) {}
        if (waypoints && savedWp && savedWp.x === c.x && savedWp.y === c.y && savedWp.z === c.z) {
          waypoints.deleteWaypoint('cofre_mina')
        }
      }
    }

    if (collectedTotal > 0) {
      bot.chat(`¡Recogí ${collectedTotal} ítems de mis cofres de la mina antes de volver a casa!`)
      console.log(`[Minería] Recogidos ${collectedTotal} ítems de los cofres de seguridad.`)
    }
  }

  // Sube en escalera segura desde cuevas profundas hacia la superficie antes de caminar a casa
  async function climbStaircaseTowardY(targetY, myToken, maxSteps = 80) {
    const bot = getBot()
    let dirIdx = 0
    let climbed = 0
    let blocked = 0
    while (myToken === getCancelToken() && isConnected() && climbed < maxSteps) {
      const curY = Math.floor(bot.entity.position.y)
      if (curY >= targetY) return true
      const feet = bot.entity.position.floored()
      const dir = TUNNEL_DIRS[dirIdx]
      const headAbove = feet.offset(0, 2, 0)
      const stepFeet = feet.offset(dir.x, 1, dir.z)
      const stepHead = feet.offset(dir.x, 2, dir.z)
      const toClear = [headAbove, stepFeet, stepHead]

      if (toClear.some((p) => isLiquidAdjacent(p))) {
        dirIdx = (dirIdx + 1) % TUNNEL_DIRS.length
        blocked++
        if (blocked >= 8) return false
        await sleep(120)
        continue
      }

      let ok = true
      for (const p of toClear) {
        const b = bot.blockAt(p)
        if (!b || b.boundingBox !== 'block') continue
        if (PROTECTED_MINE_BLOCKS.has(b.name) || b.name.endsWith('_bed')) {
          ok = false
          break
        }
        const dug = await digBlockVerified(b, myToken)
        if (!dug) {
          ok = false
          break
        }
      }
      if (!ok) {
        dirIdx = (dirIdx + 1) % TUNNEL_DIRS.length
        blocked++
        if (blocked >= 8) return false
        await sleep(120)
        continue
      }

      // Asegura bloque sólido bajo stepFeet para poder subir
      const underStep = bot.blockAt(stepFeet.offset(0, -1, 0))
      if (!underStep || underStep.boundingBox !== 'block') {
        const fill = bot.inventory.items().find((i) => FILL_BLOCKS.includes(i.name))
        const ref = bot.blockAt(feet.offset(0, -1, 0))
        if (fill && ref && ref.boundingBox === 'block') {
          try {
            await bot.equip(fill, 'hand')
            await bot.placeBlock(ref, dir)
            await sleep(100)
          } catch (_) {}
        }
      }

      const moved = await walkOneStepTo(stepFeet, myToken)
      if (moved) {
        climbed++
        blocked = 0
      } else {
        dirIdx = (dirIdx + 1) % TUNNEL_DIRS.length
        blocked++
        if (blocked >= 8) return false
      }
    }
    return false
  }

  function hasFoodInInventory() {
    const bot = getBot()
    return bot.inventory.items().some((i) => Boolean(bot.registry?.foodsByName?.[i.name]))
  }

  // Tira ítems basura de poco valor cuando se llena el inventario (como un jugador real),
  // conservando siempre 1 stack de bloques de apoyo, comida, herramientas y los minerales buscados.
  async function dropJunkIfInventoryFull(keepBlockNames = []) {
    const bot = getBot()
    if (bot.inventory.emptySlotCount() > 2) return false
    const keepSet = new Set(keepBlockNames)
    let keptOneFillStack = false
    let dropped = 0

    for (const junkName of JUNK_DROP_PRIORITY) {
      if (bot.inventory.emptySlotCount() >= 4) break
      if (keepSet.has(junkName)) continue
      const stacks = bot.inventory.items().filter((i) => i.name === junkName)
      for (const stack of stacks) {
        if (bot.inventory.emptySlotCount() >= 4) break
        // Conserva al menos 1 stack de adoquín/tierra para tapar huecos
        if (FILL_BLOCKS.includes(stack.name) && !keptOneFillStack) {
          keptOneFillStack = true
          continue
        }
        try {
          await bot.tossStack(stack)
          dropped++
          console.log(`[Minería] Inventario lleno: tiré ${stack.count}x ${stack.name} para hacer espacio.`)
          await sleep(120)
        } catch (_) {}
      }
    }
    return dropped > 0
  }

  function isOverLava(pos, maxDepth = 6) {
    const bot = getBot()
    if (!pos) return false
    for (let dy = 0; dy <= maxDepth; dy++) {
      const b = bot.blockAt(pos.offset(0, -dy, 0))
      if (!b) continue
      if (DEADLY_LIQUIDS.has(b.name)) return true
      if (dy >= 1 && b.boundingBox === 'block') return false
    }
    return false
  }

  function isLiquidAdjacent(pos) {
    const bot = getBot()
    const selfBlock = bot.blockAt(pos)
    if (selfBlock && (DEADLY_LIQUIDS.has(selfBlock.name) || WATER_LIQUIDS.has(selfBlock.name))) return true
    if (isOverLava(pos, 6)) return true
    const offsets = [
      new Vec3(0, 1, 0),
      new Vec3(0, -1, 0),
      new Vec3(1, 0, 0),
      new Vec3(-1, 0, 0),
      new Vec3(0, 0, 1),
      new Vec3(0, 0, -1)
    ]
    for (const o of offsets) {
      const b = bot.blockAt(pos.plus(o))
      if (b && DEADLY_LIQUIDS.has(b.name)) return true
    }
    return false
  }

  async function tryAutoCraftTorchesInMine() {
    const bot = getBot()
    if (!bot.registry?.itemsByName?.torch) return false
    if (bot.inventory.items().some((i) => i.name === 'torch')) return true

    const hasFuel = bot.inventory.items().some((i) => i.name === 'coal' || i.name === 'charcoal')
    if (!hasFuel) return false

    // Convierte troncos -> tablones -> palos en 2x2 si faltan palos
    let hasStick = bot.inventory.items().some((i) => i.name === 'stick')
    if (!hasStick) {
      let hasPlanks = bot.inventory.items().some((i) => i.name.endsWith('_planks'))
      if (!hasPlanks) {
        const log = bot.inventory.items().find((i) => i.name.endsWith('_log') || i.name.endsWith('_stem'))
        if (log) {
          const wood = log.name.replace(/_(log|stem)$/, '')
          const plankDef = bot.registry.itemsByName[`${wood}_planks`]
          const pRec = plankDef ? bot.recipesFor(plankDef.id, null, 1, null) : []
          if (pRec.length) {
            try { await bot.craft(pRec[0], 1, null); await sleep(100) } catch (_) {}
          }
        }
      }
      const stickRec = bot.recipesFor(bot.registry.itemsByName.stick.id, null, 1, null)
      if (stickRec.length) {
        try { await bot.craft(stickRec[0], 1, null); await sleep(100) } catch (_) {}
      }
      hasStick = bot.inventory.items().some((i) => i.name === 'stick')
    }

    if (!hasStick) return false
    const torchRec = bot.recipesFor(bot.registry.itemsByName.torch.id, null, 1, null)
    if (!torchRec.length) return false
    try {
      await bot.craft(torchRec[0], Math.min(4, torchRec.length ? 2 : 1), null)
      console.log('[Minería] Crafteé antorchas nuevas automáticamente con el carbón.')
      await sleep(100)
      return true
    } catch (_) {
      return false
    }
  }

  async function placeTorchIfDark() {
    const bot = getBot()
    let torch = bot.inventory.items().find((i) => i.name === 'torch')
    if (!torch) {
      await tryAutoCraftTorchesInMine()
      torch = bot.inventory.items().find((i) => i.name === 'torch')
    }
    if (!torch) return
    const feet = bot.entity.position.floored()
    const here = bot.blockAt(feet)
    const floor = bot.blockAt(feet.offset(0, -1, 0))
    if (!here || !floor || floor.boundingBox !== 'block') return
    const light = typeof here.light === 'number' ? here.light : 15
    if (light > 5) return
    try {
      await bot.equip(torch, 'hand')
      await bot.placeBlock(floor, new Vec3(0, 1, 0))
      await sleep(100)
    } catch (_) {}
  }

  function countTargetDropItems(label) {
    const bot = getBot()
    const dropNames = ORE_DROP_ITEMS[label]
    if (!dropNames) return -1
    const set = new Set(dropNames)
    return bot.inventory.items()
      .filter((i) => set.has(i.name))
      .reduce((acc, i) => acc + i.count, 0)
  }

  async function ensureValuableDropCollected(label, orePos, beforeCount, myToken) {
    const bot = getBot()
    await collectNearbyDrops(7, myToken, orePos)
    if (beforeCount < 0) return true
    if (countTargetDropItems(label) > beforeCount) {
      const gained = countTargetDropItems(label) - beforeCount
      console.log(`[Minería] Confirmado en inventario: +${gained} ${label} (total: ${countTargetDropItems(label)})`)
      return true
    }

    // No subió en el inventario: intenta activamente abrir el hueco y entrar por el ítem (hasta 3 intentos)
    console.log(`[Minería] Aún no entra ${label} al inventario, buscando drop cerca de ${formatCoords(orePos)}...`)
    for (let retry = 1; retry <= 3; retry++) {
      if (myToken !== getCancelToken() || !isConnected()) return false
      if (countTargetDropItems(label) > beforeCount) {
        console.log(`[Minería] Recuperado ${label} en intento ${retry} (total: ${countTargetDropItems(label)})`)
        return true
      }

      // 1. Abre un corredor completo 1x2 (PIES/CINTURA y CABEZA) entre el bot y orePos
      // para que nunca quede un bloque abajo de la cintura impidiéndole pasar por el diamante
      const feet = bot.entity.position.floored()
      const feetY = feet.y
      const dx = Math.sign(orePos.x - feet.x)
      const dz = Math.sign(orePos.z - feet.z)
      const stepFront = Math.abs(orePos.x - feet.x) >= Math.abs(orePos.z - feet.z)
        ? feet.offset(dx, 0, 0)
        : feet.offset(0, 0, dz)

      const candidatesToClear = [
        // Bloque justo enfrente de sus piernas (abajo de la cintura) y cabeza
        stepFront,
        stepFront.offset(0, 1, 0),
        // Columna del mineral (pies y cabeza)
        new Vec3(orePos.x, feetY, orePos.z),
        new Vec3(orePos.x, feetY + 1, orePos.z),
        orePos.offset(0, 1, 0)
      ]
      if (orePos.y < feetY) {
        candidatesToClear.push(orePos.offset(0, 1, 0), new Vec3(orePos.x, feetY, orePos.z))
      } else if (orePos.y > feetY) {
        candidatesToClear.push(orePos.offset(0, -1, 0))
      }

      const blocker = getFirstObstructingBlock(orePos)
      if (blocker && blocker.boundingBox === 'block') candidatesToClear.unshift(blocker.position)

      const seenClear = new Set()
      for (const p of candidatesToClear) {
        const pk = chestPosKey(p)
        if (seenClear.has(pk)) continue
        seenClear.add(pk)
        const b = bot.blockAt(p)
        if (b && b.boundingBox === 'block' && !PROTECTED_MINE_BLOCKS.has(b.name) && !b.name.endsWith('_bed') && !isLiquidAdjacent(p)) {
          try { await digBlockVerified(b, myToken) } catch (_) {}
        }
      }

      // 2. Busca la entidad de ítem más cercana a orePos y camina exactamente encima
      const nearbyDrop = Object.values(bot.entities)
        .filter((e) => e && e.name === 'item' && e.position && e.position.distanceTo(orePos.offset(0.5, 0.5, 0.5)) <= 5.5)
        .sort((a, b) => a.position.distanceTo(orePos.offset(0.5, 0.5, 0.5)) - b.position.distanceTo(orePos.offset(0.5, 0.5, 0.5)))[0]

      const targetSpot = nearbyDrop ? nearbyDrop.position.floored() : orePos
      await walkOneStepTo(new Vec3(targetSpot.x, Math.max(feetY - 1, Math.min(feetY + 1, targetSpot.y)), targetSpot.z), myToken)
      await sleep(320)

      if (countTargetDropItems(label) > beforeCount) {
        console.log(`[Minería] Recuperado ${label} en intento ${retry} (total: ${countTargetDropItems(label)})`)
        return true
      }
    }

    console.log(`[Minería] No pude confirmar recogida de ${label} en ${formatCoords(orePos)} tras 3 intentos.`)
    return false
  }

  // Recoge drops cercanos y, si un mineral valioso quedó atrapado en un hueco 1x1 de pared/piso,
  // abre el bloque arriba/abajo para poder meterse físicamente y absorberlo al 100%.
  async function collectNearbyDrops(radius = 8, myToken, priorityPos = null) {
    const bot = getBot()
    await sleep(320)

    const findDroppedItems = () => Object.values(bot.entities).filter((e) =>
      e && e.name === 'item' && e.position &&
      bot.entity.position.distanceTo(e.position) < radius &&
      Math.abs(e.position.y - bot.entity.position.y) <= 4
    )

    const triedIds = new Set()
    for (let attempt = 0; attempt < 10; attempt++) {
      if (myToken !== getCancelToken() || !isConnected()) return
      const botPos = bot.entity.position
      const items = findDroppedItems().filter((e) => !triedIds.has(e.id))
      if (!items.length) break
      items.sort((a, b) => botPos.distanceTo(a.position) - botPos.distanceTo(b.position))
      const nearest = items[0]
      triedIds.add(nearest.id)

      const itemPos = nearest.position.clone()
      if (botPos.distanceTo(itemPos) <= 1.2) {
        await sleep(140)
        continue
      }

      try {
        bot.pathfinder.setMovements(getSafeMovements())
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(itemPos.x, itemPos.y, itemPos.z, 0)),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500))
        ])
        await sleep(160)
      } catch (_) {
        bot.pathfinder.setGoal(null)
        // Si el ítem sigue ahí (ej. atrapado en hueco 1x1 en la pared), abre espacio 1x2 para entrar
        const stillThere = bot.entities[nearest.id]
        if (stillThere && bot.entity.position.distanceTo(itemPos) <= 4.2) {
          const ip = itemPos.floored()
          const feetY = Math.floor(bot.entity.position.y)
          // Abre cabeza o pies en la columna del ítem para que el bot quepa
          const toOpen = ip.y > feetY
            ? [ip.offset(0, -1, 0), ip.offset(0, 1, 0)]
            : [ip.offset(0, 1, 0)]
          for (const p of toOpen) {
            const b = bot.blockAt(p)
            if (b && b.boundingBox === 'block' && !PROTECTED_MINE_BLOCKS.has(b.name) && !isLiquidAdjacent(p)) {
              try { await digBlockVerified(b, myToken) } catch (_) {}
            }
          }
          await walkOneStepTo(new Vec3(ip.x, Math.max(feetY - 1, Math.min(feetY + 1, ip.y)), ip.z), myToken)
          await sleep(180)
        }
      }
    }

    // Si se pasó la posición exacta de un mineral valioso y sigue habiendo un ítem muy cerca de esa posición, entra directo a ese bloque
    if (priorityPos && myToken === getCancelToken() && isConnected()) {
      const stillNearOre = findDroppedItems().some((e) => e.position.distanceTo(priorityPos.offset(0.5, 0.5, 0.5)) <= 1.8)
      if (stillNearOre) {
        const feetY = Math.floor(bot.entity.position.y)
        const toOpen = priorityPos.y > feetY
          ? [priorityPos.offset(0, -1, 0), priorityPos.offset(0, 1, 0)]
          : [priorityPos.offset(0, 1, 0)]
        for (const p of toOpen) {
          const b = bot.blockAt(p)
          if (b && b.boundingBox === 'block' && !PROTECTED_MINE_BLOCKS.has(b.name) && !isLiquidAdjacent(p)) {
            try { await digBlockVerified(b, myToken) } catch (_) {}
          }
        }
        await walkOneStepTo(new Vec3(priorityPos.x, Math.min(feetY + 1, Math.max(feetY - 1, priorityPos.y)), priorityPos.z), myToken)
        await sleep(200)
      }
    }
  }

  async function defendWhileMining(myToken) {
    const bot = getBot()
    const botPos = bot.entity.position
    let threat = null
    let bestDist = 9

    for (const entity of Object.values(bot.entities)) {
      if (!entity || !entity.position || entity === bot.entity) continue
      const n = (entity.name || '').toLowerCase()
      if (!HOSTILE_MOB_NAMES.has(n)) continue
      const d = botPos.distanceTo(entity.position)
      if (d < bestDist && Math.abs(entity.position.y - botPos.y) <= 4) {
        bestDist = d
        threat = entity
      }
    }

    if (!threat) return false

    console.log(`[Minería] ¡Mob hostil cerca (${threat.name})! Defendiéndome...`)
    await equipBestWeapon()
    const startFight = Date.now()
    const isCreeper = (threat.name || '').toLowerCase() === 'creeper'
    while (myToken === getCancelToken() && isConnected() && Date.now() - startFight < 12000) {
      if (threat.isValid === false || !bot.entities[threat.id]) break
      if (bot.health <= 13 || bot.food <= 14) {
        await tryEatIfNeeded(true)
        await equipBestWeapon()
      }
      const d = bot.entity.position.distanceTo(threat.position)
      if (d > 14) break

      // Contra Creepers en cueva: jamás quedarse pegado; retroceder + escudo y hit-and-run
      if (isCreeper && d <= 4.8) {
        const away = bot.entity.position.minus(threat.position)
        const len = Math.hypot(away.x, away.z) || 1
        const retreat = bot.entity.position.offset((away.x / len) * 5.5, 0, (away.z / len) * 5.5).floored()
        if (d <= 3.4) {
          try {
            await bot.lookAt(threat.position.offset(0, 1, 0), true)
            bot.attack(threat)
          } catch (_) {}
        }
        bot.pathfinder.setMovements(getSafeMovements())
        bot.pathfinder.setGoal(new GoalNear(retreat.x, retreat.y, retreat.z, 1), true)
        const hasShield = bot.inventory.slots[45]?.name === 'shield'
        if (hasShield) {
          try { bot.activateItem(true) } catch (_) {}
          await sleep(650)
          try { bot.deactivateItem() } catch (_) {}
        } else {
          await sleep(600)
        }
        continue
      }

      if (d <= 3.3) {
        bot.pathfinder.setGoal(null)
        try {
          await bot.lookAt(threat.position.offset(0, threat.height ? threat.height * 0.7 : 1, 0), true)
          bot.attack(threat)
        } catch (_) {}
        await sleep(560)
      } else {
        bot.pathfinder.setMovements(getSafeMovements())
        bot.pathfinder.setGoal(new GoalFollow(threat, isCreeper ? 3.2 : 2), true)
        await sleep(250)
      }
    }
    bot.pathfinder.setGoal(null)
    return true
  }

  async function escapeSuffocationIfNeeded(myToken) {
    const bot = getBot()
    if (!bot || !bot.entity) return false
    const headPos = bot.entity.position.floored().offset(0, 1, 0)
    const headBlock = bot.blockAt(headPos)
    if (!headBlock || headBlock.boundingBox !== 'block') return false
    if (PROTECTED_MINE_BLOCKS.has(headBlock.name) || !bot.canDigBlock(headBlock)) return false
    console.log(`[Minería] ¡Asfixia detectada (${headBlock.name}) en ${formatCoords(headPos)}! Rompiendo bloque de emergencia...`)
    await digBlockVerified(headBlock, myToken)
    return true
  }

  function countGoodFoodInInventory() {
    const bot = getBot()
    return bot.inventory.items()
      .filter((i) => Boolean(bot.registry?.foodsByName?.[i.name]) && i.name !== 'rotten_flesh' && i.name !== 'spider_eye' && i.name !== 'pufferfish')
      .reduce((acc, i) => acc + i.count, 0)
  }

  async function checkSafetyAndFood(myToken) {
    const bot = getBot()
    // 0. Liberar cabeza si cayó grava/arena encima para evitar morir asfixiado
    await escapeSuffocationIfNeeded(myToken)

    // 1. Comer temprano para mantener regeneración de vida siempre activa
    if (bot.health <= 16 || bot.food <= 17) {
      await tryEatIfNeeded(true)
    }

    // 2. Si está muy bajo de vida (<= 8) en cueva, se encierra en búnker seguro de inmediato para NO morir
    if (bot.health <= 8) {
      if (buildEmergencyBunker) {
        await buildEmergencyBunker(`vida baja (${Math.round(bot.health)}/20) minando`)
      }
      return false
    }

    // 3. Pelear contra mobs cercanos (si tiene vida segura)
    await defendWhileMining(myToken)
    if (bot.health <= 16 || bot.food <= 17) {
      await tryEatIfNeeded(true)
    }

    // 4. Si volvió a bajar de vida tras pelea o se quedó casi sin comida (<= 2) en cueva profunda, protege el botín
    if (bot.health <= 8 || (countGoodFoodInInventory() <= 1 && Math.floor(bot.entity.position.y) < 30)) {
      if (buildEmergencyBunker) {
        await buildEmergencyBunker(bot.health <= 8 ? 'poca vida en cueva' : 'casi sin comida en cueva profunda')
      } else {
        bot.chat('¡Aguas vos! Me queda poca vida o comida, detengo la minería para no morirme.')
      }
      return false
    }
    return true
  }

  function hasFortuneOrHighEnchant(item) {
    if (!item) return false
    try {
      const enchs = Array.isArray(item.enchants) ? item.enchants : []
      if (enchs.some((e) => String(e.name || '').includes('fortune') || (e.lvl || 0) >= 3)) return true
      const comp = item.components?.find?.((c) => c.type === 'enchantments')
      if (comp && comp.data && Object.keys(comp.data).length > 0) return true
    } catch (_) {}
    return false
  }

  async function equipBestToolForMineBlock(block) {
    const bot = getBot()
    if (!block || !block.name) {
      await equipFromList(PICKAXE_PRIORITY)
      return
    }
    const n = block.name
    if (n.includes('dirt') || n.includes('grass') || n.includes('sand') || n.includes('gravel') || n.includes('clay') || n.includes('snow')) {
      const shovel = bot.inventory.items().find((i) => i.name.endsWith('_shovel'))
      if (shovel) {
        try { await bot.equip(shovel, 'hand'); return } catch (_) {}
      }
    } else if (n.includes('log') || n.includes('planks') || n.includes('wood')) {
      await equipFromList(AXE_PRIORITY)
      return
    }

    // Doble pico inteligente: reserva el pico con Fortune/encantamientos para minerales valiosos,
    // y usa un pico secundario (si tiene otro) para piedra/deepslate común
    const isValuableOre = n.includes('_ore') || n === 'ancient_debris' || n === 'obsidian'
    if (!isValuableOre) {
      const picks = bot.inventory.items().filter((i) => PICKAXE_TIER[i.name] !== undefined)
      if (picks.length >= 2) {
        const plainPick = picks.find((p) => !hasFortuneOrHighEnchant(p))
        if (plainPick) {
          if (bot.heldItem?.slot !== plainPick.slot) {
            try { await bot.equip(plainPick, 'hand') } catch (_) {}
          }
          return
        }
      }
    }
    await equipFromList(PICKAXE_PRIORITY)
  }

  function getFirstObstructingBlock(targetPos) {
    const bot = getBot()
    if (!bot.world || typeof bot.world.raycast !== 'function') return null
    const eyePos = bot.entity.position.offset(0, bot.entity.eyeHeight || 1.62, 0)
    const targetCenter = targetPos.offset(0.5, 0.5, 0.5)
    const dir = targetCenter.minus(eyePos)
    const dist = dir.norm()
    if (dist <= 0.1) return null
    const hit = bot.world.raycast(eyePos, dir.scaled(1 / dist), Math.min(dist, 5))
    if (!hit || !hit.position) return null
    if (hit.position.equals(targetPos)) return null
    return bot.blockAt(hit.position)
  }

  async function digWithTimeout(block, raycastMode = null) {
    const bot = getBot()
    let estMs = 4500
    try {
      const dt = bot.digTime(block)
      if (Number.isFinite(dt) && dt > 0) estMs = Math.min(18000, Math.max(4500, dt + 3500))
    } catch (_) {}
    let timer = null
    try {
      const digPromise = raycastMode ? bot.dig(block, true, raycastMode) : bot.dig(block, true)
      await Promise.race([
        digPromise,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            try { bot.stopDigging() } catch (_) {}
            reject(new Error('dig_timeout'))
          }, estMs)
        })
      ])
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  async function digBlockVerified(block, myToken) {
    const bot = getBot()
    if (!block || block.boundingBox !== 'block') return false
    if (PROTECTED_MINE_BLOCKS.has(block.name) || block.name.endsWith('_bed')) return false
    if (!bot.canDigBlock(block)) return false

    await equipBestToolForMineBlock(block)
    await sleep(60)

    // Protección estricta: JAMÁS picar un mineral o piedra con espada (destruye el diamante sin dropearlo)
    const isOreOrHardStone = block.name.includes('_ore') || block.name === 'ancient_debris' || block.name === 'obsidian'
    if (isOreOrHardStone) {
      if (!bot.heldItem || PICKAXE_TIER[bot.heldItem.name] === undefined) {
        await equipFromList(PICKAXE_PRIORITY)
        await sleep(100)
      }
      if (!bot.heldItem || PICKAXE_TIER[bot.heldItem.name] === undefined) {
        console.log(`[Minería] Abortado picado de ${block.name}: no tengo pico equipado en mano (${bot.heldItem?.name || 'vacío'}).`)
        return false
      }
    }

    const pos = block.position.clone()
    await bot.lookAt(pos.offset(0.5, 0.5, 0.5), true)
    try {
      await digWithTimeout(block, 'raycast')
    } catch (_) {
      if (myToken !== getCancelToken() || !isConnected()) return false
      try {
        await digWithTimeout(block, null)
      } catch (err2) {
        console.log(`[Minería] Timeout/error picando ${block.name} en ${formatCoords(pos)}: ${err2.message}`)
        return false
      }
    }
    await sleep(110)
    const after = bot.blockAt(pos)
    const broken = Boolean(!after || after.boundingBox !== 'block' || after.type === 0)
    if (!broken) {
      console.log(`[Minería] El servidor restauró ${block.name} en ${formatCoords(pos)} (no se rompió realmente).`)
    }
    return broken
  }

  async function walkOneStepTo(nextFeet, myToken) {
    const bot = getBot()
    if (isOverLava(nextFeet, 6) || isLiquidAdjacent(nextFeet)) {
      console.log(`[Minería] Paso abortado: lava detectada bajo ${formatCoords(nextFeet)}`)
      return false
    }
    const targetCenter = nextFeet.offset(0.5, 0, 0.5)
    bot.pathfinder.setGoal(null)

    // Paso directo y limpio hacia el bloque recién picado (sin vueltas ni jitter del pathfinder)
    const startMs = Date.now()
    try {
      while (myToken === getCancelToken() && isConnected() && Date.now() - startMs < 900) {
        const pos = bot.entity.position
        const horizDist = Math.hypot(pos.x - targetCenter.x, pos.z - targetCenter.z)
        if (horizDist <= 0.42 && Math.abs(pos.y - nextFeet.y) <= 0.6) {
          break
        }
        await bot.lookAt(nextFeet.offset(0.5, 0.5, 0.5), true)
        bot.setControlState('forward', true)
        if (nextFeet.y > Math.floor(pos.y) && bot.entity.onGround) {
          bot.setControlState('jump', true)
        } else {
          bot.setControlState('jump', false)
        }
        await sleep(80)
      }
    } finally {
      try {
        bot.setControlState('forward', false)
        bot.setControlState('jump', false)
      } catch (_) {}
    }

    const finalDist = Math.hypot(bot.entity.position.x - targetCenter.x, bot.entity.position.z - targetCenter.z)
    if (finalDist <= 0.85) return true

    // Fallback breve con pathfinder solo si no llegó con el paso directo
    bot.pathfinder.setMovements(getSafeMovements())
    try {
      await Promise.race([
        bot.pathfinder.goto(new GoalBlock(nextFeet.x, nextFeet.y, nextFeet.z)),
        new Promise((_, reject) => setTimeout(() => reject(new Error('goto_timeout')), 2200))
      ])
      return true
    } catch (_) {
      bot.pathfinder.setGoal(null)
      return Math.hypot(bot.entity.position.x - targetCenter.x, bot.entity.position.z - targetCenter.z) <= 1.15
    }
  }

  // stepY puede ser -1 (bajar escalera), 0 (plano), o +1 (subir escalera)
  async function digSafeTunnelStep(dirVec, stepY, myToken) {
    const bot = getBot()
    const feet = bot.entity.position.floored()
    let dy = stepY === true ? -1 : stepY === false ? 0 : (Number(stepY) || 0)
    // Nunca bajar hacia la zona de bedrock (Y <= -54)
    if (dy < 0 && feet.y <= -54) dy = 0
    const nextFeet = feet.offset(dirVec.x, dy, dirVec.z)

    const toDig = dy < 0
      ? [nextFeet.offset(0, 2, 0), nextFeet.offset(0, 1, 0), nextFeet]
      : dy > 0
        ? [feet.offset(0, 2, 0), nextFeet.offset(0, 1, 0), nextFeet]
        : [nextFeet.offset(0, 1, 0), nextFeet]

    // Nunca picar hacia lava o agua directa (en el Nether revisa 2 bloques adelante por lava rápida)
    const inNether = bot.game && String(bot.game.dimension).includes('nether')
    for (const p of toDig) {
      if (isLiquidAdjacent(p)) {
        const blk = bot.blockAt(p)
        console.log(`[Minería] Peligro líquido en ${formatCoords(p)} (${blk ? blk.name : 'null'})`)
        return 'hazard'
      }
      if (inNether) {
        const ahead = bot.blockAt(p.offset(dirVec.x, 0, dirVec.z))
        if (ahead && DEADLY_LIQUIDS.has(ahead.name)) {
          console.log(`[Nether] Lava rápida detectada 2 bloques adelante en ${formatCoords(ahead.position)}`)
          return 'hazard'
        }
      }
    }

    // Verifica que no haya lava bajo el siguiente paso
    const underNext = bot.blockAt(nextFeet.offset(0, -1, 0))
    if (underNext && DEADLY_LIQUIDS.has(underNext.name)) {
      console.log(`[Minería] Lava debajo de ${formatCoords(nextFeet)}`)
      return 'hazard'
    }

    for (const p of toDig) {
      if (myToken !== getCancelToken() || !isConnected()) return 'cancel'
      const b = bot.blockAt(p)
      if (!b || b.boundingBox !== 'block') continue
      if (PROTECTED_MINE_BLOCKS.has(b.name) || b.name.endsWith('_bed')) {
        console.log(`[Minería] Bloque protegido ${b.name} en ${formatCoords(p)}`)
        return 'blocked'
      }
      if (!bot.canDigBlock(b)) {
        console.log(`[Minería] No puedo picar ${b.name} en ${formatCoords(p)} (diggable=${b.diggable})`)
        return 'blocked'
      }
      try {
        await equipBestToolForMineBlock(b)
        await bot.lookAt(p.offset(0.5, 0.5, 0.5), true)
        await digWithTimeout(b, null)
        await sleep(80)
      } catch (err) {
        console.log(`[Minería] Error al picar ${b.name} en ${formatCoords(p)}: ${err.message}`)
        return 'blocked'
      }
    }

    // Si no hay suelo firme debajo de nextFeet, intenta taparlo con bloques
    const floorCheck = bot.blockAt(nextFeet.offset(0, -1, 0))
    if (!floorCheck || floorCheck.boundingBox !== 'block') {
      const fillItem = bot.inventory.items().find((i) => FILL_BLOCKS.includes(i.name))
      const refFloor = bot.blockAt(feet.offset(0, -1, 0))
      if (fillItem && refFloor && refFloor.boundingBox === 'block') {
        try {
          await bot.equip(fillItem, 'hand')
          await bot.placeBlock(refFloor, dirVec)
          await sleep(100)
        } catch (err) {
          console.log(`[Minería] No pude tapar suelo en ${formatCoords(nextFeet)}: ${err.message}`)
          return 'hazard'
        }
      } else {
        console.log(`[Minería] Vacío debajo de ${formatCoords(nextFeet)} y sin bloques para taparlo`)
        return 'hazard'
      }
    }

    const moved = await walkOneStepTo(nextFeet, myToken)
    if (!moved) {
      console.log(`[Minería] No pude avanzar al bloque recién picado ${formatCoords(nextFeet)}`)
      return 'blocked'
    }
    return 'ok'
  }

  async function tryEscapeByDigging(myToken, preferUp = false) {
    const bot = getBot()
    if (!bot || !bot.entity) return false
    const feet = bot.entity.position.floored()
    console.log(`[Minería] Intentando destrabarme picando salida desde ${formatCoords(feet)}...`)

    const pillarUp = async () => {
      const aboveHead = bot.blockAt(feet.offset(0, 2, 0))
      const fillItem = bot.inventory.items().find((i) => FILL_BLOCKS.includes(i.name))
      if (!fillItem || (aboveHead && aboveHead.name === 'bedrock')) return false
      console.log(`[Minería] Haciendo pilar vertical hacia arriba desde Y=${feet.y}...`)
      let pillared = 0
      for (let up = 0; up < 4; up++) {
        if (myToken !== getCancelToken() || !isConnected()) return false
        const curFeet = bot.entity.position.floored()
        const ceilBlock = bot.blockAt(curFeet.offset(0, 2, 0))
        if (ceilBlock && ceilBlock.boundingBox === 'block') {
          if (PROTECTED_MINE_BLOCKS.has(ceilBlock.name) || isLiquidAdjacent(ceilBlock.position)) break
          const dug = await digBlockVerified(ceilBlock, myToken)
          if (!dug) break
        }
        const mat = bot.inventory.items().find((i) => FILL_BLOCKS.includes(i.name))
        const under = bot.blockAt(curFeet.offset(0, -1, 0))
        if (!mat || !under || under.boundingBox !== 'block') break
        try {
          await bot.equip(mat, 'hand')
          await bot.lookAt(curFeet.offset(0.5, -0.5, 0.5), true)
          bot.setControlState('jump', true)
          await sleep(230)
          await bot.placeBlock(under, new Vec3(0, 1, 0))
          await sleep(160)
          bot.setControlState('jump', false)
          if (Math.floor(bot.entity.position.y) > curFeet.y) {
            pillared++
          }
        } catch (_) {
          try { bot.setControlState('jump', false) } catch (_) {}
          break
        }
      }
      if (pillared > 0) {
        console.log(`[Minería] Escapé de la bedrock subiendo ${pillared} bloque(s) (Y=${Math.floor(bot.entity.position.y)}).`)
        return true
      }
      return false
    }

    // Si está en capa de bedrock (preferUp), prioriza subir en pilar antes de caminar de lado
    if (preferUp) {
      if (await pillarUp()) return true
    }

    // 1. Intenta abrir salida horizontal 1x2 hacia cualquiera de los 4 lados
    for (const dir of TUNNEL_DIRS) {
      if (myToken !== getCancelToken() || !isConnected()) return false
      const res = await digSafeTunnelStep(dir, false, myToken)
      if (res === 'ok') {
        console.log(`[Minería] Me destrabé abriendo salida hacia (${dir.x}, ${dir.z}).`)
        return true
      }
    }

    // 2. Si está en un hoyo, intenta subir 1 bloque en escalera hacia cualquiera de los 4 lados
    for (const dir of TUNNEL_DIRS) {
      if (myToken !== getCancelToken() || !isConnected()) return false
      const headAbove = feet.offset(0, 2, 0)
      const stepFeet = feet.offset(dir.x, 1, dir.z)
      const stepHead = feet.offset(dir.x, 2, dir.z)
      const toClear = [headAbove, stepFeet, stepHead]

      if (toClear.some((p) => isLiquidAdjacent(p))) continue
      let okClear = true
      for (const p of toClear) {
        const b = bot.blockAt(p)
        if (!b || b.boundingBox !== 'block') continue
        if (PROTECTED_MINE_BLOCKS.has(b.name) || b.name.endsWith('_bed')) {
          okClear = false
          break
        }
        const dug = await digBlockVerified(b, myToken)
        if (!dug) {
          okClear = false
          break
        }
      }
      if (!okClear) continue

      const moved = await walkOneStepTo(stepFeet, myToken)
      if (moved) {
        console.log(`[Minería] Salí del hoyo subiendo hacia ${formatCoords(stepFeet)}.`)
        return true
      }
    }

    if (!preferUp) {
      if (await pillarUp()) return true
    }

    return false
  }

  async function startSmartMiningTask(label, customBlockNames = null, maxCount = 16, opts = {}) {
    const bot = getBot()
    if (!bot || !bot.registry?.blocksByName) return

    const profile = ORE_PROFILES[label] || {
      blocks: customBlockNames || [label],
      minPickTier: 0,
      targetY: null,
      needsDigDown: false
    }

    const blockNames = customBlockNames && customBlockNames.length ? customBlockNames : profile.blocks
    const ids = blockNames
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)

    if (!ids.length) {
      bot.chat(`No conozco el bloque "${label}" vos.`)
      return
    }

    // Verifica que traiga el pico adecuado ANTES de salir a minar
    if (profile.minPickTier >= 0) {
      let tier = getBestPickaxeTier()
      if (tier < profile.minPickTier) {
        await tryAutoCraftReplacementPickaxe(profile.minPickTier, getCancelToken())
        tier = getBestPickaxeTier()
      }
      if (tier < profile.minPickTier) {
        const reqText = profile.minPickTier >= 3
          ? 'un pico de diamante o netherite'
          : profile.minPickTier === 2
            ? 'al menos un pico de hierro o diamante'
            : profile.minPickTier === 1
              ? 'al menos un pico de piedra'
              : 'un pico'
        bot.chat(`Necesito ${reqText} en mi inventario para poder picar ${label} vos.`)
        return
      }
    }

    if (opts && opts.preserveToken) {
      setMode('mine')
    } else {
      stopCurrentTasks('mine')
    }
    const myToken = getCancelToken()
    await equipBestArmorAndOffhand()

    const startPos = bot.entity.position.floored()
    const dim = bot.game ? String(bot.game.dimension) : 'overworld'
    if ((label === 'netherite' || label === 'escombros') && !dim.includes('nether')) {
      bot.chat('¡Los escombros ancestrales (Netherite) solo están en el Nether vos! Llévame por el portal_nether y ahí mino en Y=15.')
      setMode('guard')
      return
    }
    const skipped = new Set()
    const oreAttempts = new Map()
    const sessionSafetyChests = []
    let branchState = 'straight' // 'straight' (18 bloques) -> 'offset' (3 bloques de lado) -> 'return_parallel'
    let branchCounter = 0
    let mined = 0
    let dirIdx = 0
    let tunnelSteps = 0
    let announcedDigDown = false
    let consecutiveBlocked = 0
    let bedrockClimbFails = 0
    const MAX_TUNNEL_STEPS = Math.min(20000, Math.max(600, maxCount * 20))

    const learnedTargetY = learner ? learner.getLearnedMiningY(label, profile.targetY) : profile.targetY
    bot.chat(`¡A minar pue! Voy a buscar y picar ${label} (meta: ${maxCount}, capa Y=${learnedTargetY ?? 'actual'}, cuidando comida, lava, inventario y mobs). Di "para" para regresar.`)
    console.log(`[Minería] Iniciando expedición de ${label} (meta: ${maxCount}, Y actual: ${startPos.y}, Y objetivo aprendida: ${learnedTargetY ?? 'actual'})`)

    // Si en su memoria ya aprendió dónde hay una buena veta de este mineral, intenta ir hacia allá primero (evitando capa bedrock y zonas peligrosas)
    const learnedSpot = memory ? memory.getBestOreSpot(label, dim, startPos, 140) : null
    if (learnedSpot && learnedSpot.y > -56 && (!memory || !memory.isNearDanger(learnedSpot, dim, 6)) && startPos.distanceTo(new Vec3(learnedSpot.x, learnedSpot.y, learnedSpot.z)) > 14) {
      console.log(`[Memoria] Recuerdo una veta de ${label} en X:${learnedSpot.x} Y:${learnedSpot.y} Z:${learnedSpot.z}, yendo hacia allá...`)
      try {
        bot.pathfinder.setMovements(getSafeMovements())
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(learnedSpot.x, learnedSpot.y, learnedSpot.z, 5)),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 10000))
        ])
      } catch (_) {}
    }

    try {
      while (myToken === getCancelToken() && currentModeIsMine() && isConnected() && mined < maxCount) {
        // Evita crecimiento ilimitado de memoria en sesiones largas de minería
        if (skipped.size > 600) {
          const oldest = skipped.values().next().value
          if (oldest !== undefined) skipped.delete(oldest)
        }
        if (oreAttempts.size > 400) {
          const oldestKey = oreAttempts.keys().next().value
          if (oldestKey !== undefined) oreAttempts.delete(oldestKey)
        }

        // 1. Comida, vida y defensa contra mobs
        const safe = await checkSafetyAndFood(myToken)
        if (!safe) break

        // Verifica si se quedó sin pico o si está a punto de romperse -> intenta auto-craftear uno nuevo
        if (profile.minPickTier >= 0 && (getBestPickaxeTier() < profile.minPickTier || isBestPickaxeLowDurability(profile.minPickTier))) {
          const craftedNew = await tryAutoCraftReplacementPickaxe(profile.minPickTier, myToken)
          if (!craftedNew && getBestPickaxeTier() < profile.minPickTier) {
            bot.chat(`Se me rompió o acabó el pico adecuado para ${label} (piqué ${mined}). Detengo la minería vos.`)
            if (memory) memory.addLesson(`Llevar pico de repuesto al minar ${label} porque se rompió tras ${mined} bloques`)
            break
          }
        }
        // Cada 28 diamantes en la mochila, intenta guardarlos en un cofre de seguridad para no arriesgarlos
        if (mined > 0 && mined % 28 === 0) {
          await stashValuablesInSafetyChest(myToken, sessionSafetyChests)
        }
        // Si el inventario está lleno, tira basura (tierra, grava, exceso de adoquín) como jugador normal
        if (bot.inventory.emptySlotCount() <= 1) {
          const freed = await dropJunkIfInventoryFull(blockNames)
          if (!freed && bot.inventory.emptySlotCount() <= 1) {
            bot.chat(`¡Ya se me llenó el inventario de puras cosas buenas vos! Recolecté ${mined} de ${label}, regreso.`)
            break
          }
        }

        // 1.5 Si está demasiado cerca de bedrock (Y <= -55), sube a capa segura Y=-52 antes de buscar minerales
        const curYTop = Math.floor(bot.entity.position.y)
        if (curYTop <= -55) {
          console.log(`[Minería] Muy cerca de bedrock (Y=${curYTop}), subiendo a capa segura Y=-52...`)
          const climbed = await climbStaircaseTowardY(-52, myToken, 12)
          if (!climbed || Math.floor(bot.entity.position.y) <= -55) {
            await tryEscapeByDigging(myToken, true)
          }
          await sleep(300)
          if (Math.floor(bot.entity.position.y) <= -55) {
            bedrockClimbFails++
            if (bedrockClimbFails >= 4) {
              bot.chat(`Estoy atorado muy cerca de la bedrock en Y=${Math.floor(bot.entity.position.y)} y no pude subir, detengo la minería vos.`)
              break
            }
          } else {
            bedrockClimbFails = 0
          }
          continue
        }
        bedrockClimbFails = 0

        // 2. Buscar mineral/bloque cercano: prioriza primero los que ya están al alcance (<= 4.5 bloques)
        // para picar la veta completa de golpe sin dar vueltas innecesarias
        const findOre = (maxDist) => bot.findBlock({
          maxDistance: maxDist,
          matching: (b) => {
            if (!ids.includes(b.type)) return false
            if (!b.position) return true
            if (b.position.y <= -56) return false
            if (Math.abs(b.position.y - bot.entity.position.y) > 4) return false
            if (skipped.has(chestPosKey(b.position))) return false
            if (memory && memory.isNearDanger(b.position, dim, 5)) return false
            return true
          }
        })

        const block = findOre(4.5) || findOre(16)

        if (block) {
          const key = chestPosKey(block.position)
          const failCount = oreAttempts.get(key) || 0
          if (failCount >= 4) {
            skipped.add(key)
            console.log(`[Minería] Omitido ${block.name} en ${formatCoords(block.position)} tras ${failCount} fallos reales.`)
            await tryEscapeByDigging(myToken)
            continue
          }

          if (isLiquidAdjacent(block.position)) {
            skipped.add(key)
            console.log(`[Minería] Omitido ${block.name} en ${formatCoords(block.position)} por lava/agua adyacente.`)
            await sleep(60)
            continue
          }

          const stepTowardOre = async (targetPos) => {
            const feet = bot.entity.position.floored()
            const dx = targetPos.x - feet.x
            const dz = targetPos.z - feet.z
            const dy = targetPos.y - feet.y
            const stepY = dy < 0 ? -1 : dy > 1 ? 1 : 0
            const primary = Math.abs(dx) >= Math.abs(dz)
              ? new Vec3(Math.sign(dx) || 1, 0, 0)
              : new Vec3(0, 0, Math.sign(dz) || 1)
            const secondary = Math.abs(dx) >= Math.abs(dz)
              ? (dz !== 0 ? new Vec3(0, 0, Math.sign(dz)) : new Vec3(0, 0, 1))
              : (dx !== 0 ? new Vec3(Math.sign(dx), 0, 0) : new Vec3(1, 0, 0))

            const beforeD = bot.entity.position.distanceTo(targetPos.offset(0.5, 0.5, 0.5))
            let res = await digSafeTunnelStep(primary, stepY, myToken)
            if (res !== 'ok') {
              res = await digSafeTunnelStep(secondary, stepY, myToken)
            }
            if (res !== 'ok' && stepY !== 0) {
              res = await digSafeTunnelStep(primary, 0, myToken)
            }
            const afterD = bot.entity.position.distanceTo(targetPos.offset(0.5, 0.5, 0.5))
            if (res === 'ok' && afterD < beforeD - 0.35) {
              // Avance real hacia el mineral: reinicia contador de fallos para que no lo omita a mitad de camino
              oreAttempts.set(key, 0)
              return true
            }
            oreAttempts.set(key, failCount + 1)
            return false
          }

          try {
            const center = block.position.offset(0.5, 0.5, 0.5)
            const distNow = bot.entity.position.distanceTo(center)

            if (distNow > 4.2) {
              // Si está cerca (<= 11 bloques) y tapado por pared, pica directo en vez de dar vueltas
              const directBlocker = getFirstObstructingBlock(block.position)
              const isBuriedNear = distNow <= 11 && directBlocker && directBlocker.boundingBox === 'block'

              if (isBuriedNear) {
                bot.pathfinder.setGoal(null)
                console.log(`[Minería] Picando directo hacia ${block.name} en ${formatCoords(block.position)}...`)
                await stepTowardOre(block.position)
                continue
              }

              console.log(`[Minería] Caminando hacia ${block.name} en ${formatCoords(block.position)}...`)
              bot.pathfinder.setMovements(getSafeMovements())
              try {
                await Promise.race([
                  bot.pathfinder.goto(new GoalNear(block.position.x, block.position.y, block.position.z, 2)),
                  new Promise((_, reject) => setTimeout(() => reject(new Error('walk_timeout')), 2800))
                ])
              } catch (_) {
                bot.pathfinder.setGoal(null)
                if (bot.entity.position.distanceTo(center) > 4.2) {
                  await stepTowardOre(block.position)
                  continue
                }
              }
            }
            if (myToken !== getCancelToken()) return

            bot.pathfinder.setGoal(null)
            const fresh = bot.blockAt(block.position)
            if (fresh && ids.includes(fresh.type) && !isLiquidAdjacent(fresh.position) && bot.canDigBlock(fresh)) {
              if (bot.entity.position.distanceTo(center) > 4.6) {
                await stepTowardOre(fresh.position)
                continue
              }

              // Si hay 1 o 2 bloques tapando el mineral enfrente, los rompe inmediatamente antes de picar el mineral
              for (let clearTry = 0; clearTry < 3; clearTry++) {
                if (myToken !== getCancelToken() || !isConnected()) return
                const blocker = getFirstObstructingBlock(fresh.position)
                if (!blocker || blocker.boundingBox !== 'block') break
                if (PROTECTED_MINE_BLOCKS.has(blocker.name) || blocker.name.endsWith('_bed') || isLiquidAdjacent(blocker.position)) {
                  break
                }
                console.log(`[Minería] Rompiendo bloqueo ${blocker.name} en ${formatCoords(blocker.position)}...`)
                const cleared = await digBlockVerified(blocker, myToken)
                if (!cleared) break
              }

              // Si aún sigue bloqueado, da 1 paso picando hacia él (soportando bajar, plano o subir)
              const stillBlocked = getFirstObstructingBlock(fresh.position)
              if (stillBlocked && stillBlocked.boundingBox === 'block') {
                await stepTowardOre(fresh.position)
                continue
              }

              console.log(`[Minería] Picando ${fresh.name} en ${formatCoords(fresh.position)}...`)
              const beforeDropCount = countTargetDropItems(label)
              const orePos = fresh.position.clone()
              const okBroken = await digBlockVerified(fresh, myToken)
              if (okBroken) {
                mined++
                oreAttempts.delete(key)
                if (memory) {
                  memory.recordOreSpot(label, orePos, dim, 1)
                  memory.recordYLayerOre(label, orePos.y, 1)
                }
                console.log(`[Minería] Picado ${fresh.name} (${mined}/${maxCount})`)
                const isHighValue = ['diamante', 'esmeralda', 'netherite', 'escombros', 'oro', 'hierro'].includes(label)
                if (isHighValue) {
                  await ensureValuableDropCollected(label, orePos, beforeDropCount, myToken)
                } else if (!findOre(4.2) || mined % 3 === 0) {
                  await collectNearbyDrops(7, myToken, orePos)
                }
              } else {
                oreAttempts.set(key, failCount + 1)
              }
            } else if (fresh && ids.includes(fresh.type)) {
              const feet = bot.entity.position.floored()
              const horiz = Math.hypot(fresh.position.x - feet.x, fresh.position.z - feet.z)
              if (horiz <= 1.2 && fresh.position.y < feet.y && feet.y > -54) {
                const underFeet = bot.blockAt(feet.offset(0, -1, 0))
                if (underFeet && underFeet.boundingBox === 'block' && !isLiquidAdjacent(underFeet.position) && !isLiquidAdjacent(fresh.position.offset(0, -1, 0))) {
                  await digBlockVerified(underFeet, myToken)
                  continue
                }
              }
              await stepTowardOre(fresh.position)
            }
          } catch (err) {
            oreAttempts.set(key, failCount + 1)
            console.log(`[Minería] Error intentando picar ${formatCoords(block.position)}: ${err.message}`)
            await sleep(200)
          }
          continue
        }

        // 3. Si no hay mineral cerca y este recurso requiere bajar / hacer strip-mine
        if (!profile.needsDigDown || tunnelSteps >= MAX_TUNNEL_STEPS) {
          bot.chat(`Ya no encontré más ${label} por aquí (piqué ${mined}). Regreso a modo guardia vos.`)
          break
        }

        const curY = Math.floor(bot.entity.position.y)
        const needGoDown = learnedTargetY !== null && curY > learnedTargetY + 2

        if (!announcedDigDown && needGoDown) {
          announcedDigDown = true
          bot.chat(`No veo ${label} aquí en Y=${curY}, voy bajando en escalera segura hacia Y=${learnedTargetY}...`)
          console.log(`[Minería] Bajando en escalera segura desde Y=${curY} hacia Y=${learnedTargetY}...`)
        } else if (tunnelSteps > 0 && tunnelSteps % 16 === 0) {
          console.log(`[Minería] Buscando ${label}... (Y=${curY}, pasos=${tunnelSteps}, picados=${mined}/${maxCount})`)
        }
        if (memory && tunnelSteps % 4 === 0) memory.recordYLayerStep(label, curY)

        const stepRes = await digSafeTunnelStep(TUNNEL_DIRS[dirIdx], needGoDown, myToken)
        if (stepRes === 'cancel') return
        if (stepRes === 'hazard' || stepRes === 'blocked') {
          consecutiveBlocked++
          dirIdx = (dirIdx + 1) % TUNNEL_DIRS.length
          console.log(`[Minería] Obstáculo/peligro en Y=${curY} (intento ${consecutiveBlocked}/12), girando dirección...`)
          if (consecutiveBlocked === 4 || consecutiveBlocked === 8) {
            const escaped = await tryEscapeByDigging(myToken)
            if (escaped) {
              consecutiveBlocked = 0
              continue
            }
            // Si tampoco pudo picar salida, camina 18-30 bloques lejos para buscar terreno despejado
            const distJump = consecutiveBlocked === 4 ? 18 : 30
            const escapeDir = TUNNEL_DIRS[dirIdx]
            const target = bot.entity.position.floored().offset(escapeDir.x * distJump, 0, escapeDir.z * distJump)
            console.log(`[Minería] Alejándome ${distJump} bloques hacia ${formatCoords(target)} para buscar terreno libre...`)
            try {
              bot.pathfinder.setMovements(getSafeMovements())
              await Promise.race([
                bot.pathfinder.goto(new GoalNear(target.x, target.y, target.z, 3)),
                new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 10000))
              ])
            } catch (_) {}
          }
          if (consecutiveBlocked >= 12) {
            if (memory) memory.recordDanger(bot.entity.position, dim, 'ruta_bloqueada')
            if (learner) learner.reflectOnEvent('mine_blocked', { label, pos: formatCoords(bot.entity.position) }).catch(() => {})
            bot.chat(`No pude abrir túnel ni alejándome en ${formatCoords(bot.entity.position)} (revisa la consola para ver qué bloque lo impidió).`)
            break
          }
          await sleep(300)
          continue
        }

        consecutiveBlocked = 0
        tunnelSteps++
        // Branch mining profesional: en la capa objetivo hace ramales paralelos cada 3 bloques (expone 3x más vetas)
        if (!needGoDown) {
          branchCounter++
          if (branchState === 'straight' && branchCounter >= 18) {
            dirIdx = (dirIdx + 1) % TUNNEL_DIRS.length
            branchState = 'offset'
            branchCounter = 0
          } else if (branchState === 'offset' && branchCounter >= 3) {
            dirIdx = (dirIdx + 1) % TUNNEL_DIRS.length
            branchState = 'straight'
            branchCounter = 0
          }
        }
        if (tunnelSteps % 7 === 0) {
          await placeTorchIfDark()
        }
        await sleep(40)
      }

      if (myToken === getCancelToken() && isConnected()) {
        await collectNearbyDrops(8, myToken)
        if (memory) {
          memory.recordEvent('mine', `${label}: ${mined}/${maxCount} en Y=${Math.floor(bot.entity.position.y)}`, mined > 0)
          if (mined >= 4) {
            memory.addLesson(`Buena zona para ${label} alrededor de Y=${Math.floor(bot.entity.position.y)}`)
          }
        }

        // Recoger primero el botín guardado en cofres de seguridad de la mina antes de regresar a casa
        await collectSafetyChestsBeforeReturn(myToken, dim, sessionSafetyChests)

        // Regreso automático a casa (waypoint 'casa') o al punto de partida (subiendo escalera si está muy profundo)
        const homeWp = waypoints ? waypoints.getWaypoint('casa') : null
        const returnTarget = (homeWp && (!homeWp.dimension || homeWp.dimension === dim))
          ? new Vec3(homeWp.x, homeWp.y, homeWp.z)
          : startPos
        const destName = homeWp ? `casa (${formatCoords(returnTarget)})` : `donde salí (${formatCoords(returnTarget)})`
        const curYEnd = Math.floor(bot.entity.position.y)
        if (curYEnd < returnTarget.y - 10) {
          console.log(`[Minería] Subiendo en escalera segura desde Y=${curYEnd} hacia Y=${returnTarget.y}...`)
          await climbStaircaseTowardY(returnTarget.y, myToken, 120)
        }

        const initialDist = Math.round(bot.entity.position.distanceTo(returnTarget))
        if (initialDist > 5) {
          bot.chat(`¡Listo vos! Conseguí ${mined} de ${label}, voy regresando a ${destName} (${initialDist}m)...`)
          console.log(`[Minería] Iniciando regreso a ${destName} (distancia: ${initialDist}m)...`)
          // Viaje por tramos de ~40 bloques para soportar distancias largas (>140m) sin timeout de pathfinder
          for (let leg = 0; leg < 14; leg++) {
            if (myToken !== getCancelToken() || !isConnected()) break
            const curPos = bot.entity.position
            const rem = curPos.distanceTo(returnTarget)
            if (rem <= 5) break

            const stepDist = Math.min(40, rem)
            const dir = returnTarget.minus(curPos)
            const stepTarget = rem <= 42
              ? returnTarget
              : curPos.offset((dir.x / rem) * stepDist, 0, (dir.z / rem) * stepDist).floored()

            try {
              bot.pathfinder.setMovements(getSafeMovements())
              await Promise.race([
                bot.pathfinder.goto(new GoalNear(stepTarget.x, stepTarget.y, stepTarget.z, 3)),
                new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 18000))
              ])
            } catch (_) {
              bot.pathfinder.setGoal(null)
              // Si quedó encerrado en cueva/túnel, sube escalera o pica salida
              if (Math.floor(bot.entity.position.y) < returnTarget.y - 6) {
                await climbStaircaseTowardY(returnTarget.y, myToken, 20)
              } else {
                await tryEscapeByDigging(myToken, false)
              }
            }
          }
        }

        // Si ya llegó a casa, guarda automáticamente lo minado en los cofres de la base
        if (homeWp && typeof onReturnHomeDeposit === 'function' && bot.entity.position.distanceTo(returnTarget) <= 18) {
          try { await onReturnHomeDeposit() } catch (_) {}
        }

        setMode('guard')
        setLooting(true)
        bot.chat(`¡Terminé de minar ${label} vos! Piqué ${mined} bloque(s) y estoy en ${formatCoords(bot.entity.position)}.`)
      }
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  function currentModeIsMine() {
    return ctx.getMode ? ctx.getMode() === 'mine' : true
  }

  return {
    startSmartMiningTask,
    ORE_PROFILES
  }
}

module.exports = { createMinerHelpers, ORE_PROFILES }
