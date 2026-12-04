const { Vec3 } = require('vec3')
const { goals } = require('mineflayer-pathfinder')
const { GoalNear } = goals

const CATEGORY_ORDER = ['comida', 'madera', 'piedra', 'minerales', 'equipo', 'otros']

const CATEGORY_LABELS = {
  comida: 'comida',
  madera: 'madera',
  piedra: 'piedra/bloques',
  minerales: 'minerales',
  equipo: 'equipo',
  otros: 'otros'
}

const FOOD_EXTRA_ITEMS = new Set([
  'wheat', 'wheat_seeds', 'beetroot_seeds', 'pumpkin_seeds', 'melon_seeds',
  'torchflower_seeds', 'pitcher_pod', 'sugar_cane', 'cocoa_beans', 'nether_wart',
  'egg', 'milk_bucket', 'cake', 'hay_block', 'sugar', 'honey_bottle', 'bone_meal'
])

const EQUIPMENT_EXACT = new Set([
  'bow', 'crossbow', 'trident', 'shield', 'mace', 'arrow', 'spectral_arrow', 'tipped_arrow',
  'elytra', 'totem_of_undying', 'fishing_rod', 'flint_and_steel', 'shears',
  'bucket', 'water_bucket', 'lava_bucket', 'powder_snow_bucket',
  'spyglass', 'compass', 'recovery_compass', 'clock', 'lead', 'name_tag',
  'saddle', 'wolf_armor', 'brush', 'firework_rocket'
])

const MINERAL_EXACT = new Set([
  'diamond', 'emerald', 'coal', 'charcoal', 'lapis_lazuli', 'redstone',
  'quartz', 'amethyst_shard', 'ancient_debris', 'netherite_scrap', 'flint',
  'glowstone_dust', 'prismarine_shard', 'prismarine_crystals',
  'iron_block', 'gold_block', 'diamond_block', 'emerald_block', 'copper_block',
  'coal_block', 'lapis_block', 'redstone_block', 'netherite_block', 'quartz_block',
  'amethyst_block', 'raw_iron_block', 'raw_gold_block', 'raw_copper_block',
  'redstone_torch', 'repeater', 'comparator', 'piston', 'sticky_piston',
  'observer', 'hopper', 'dropper', 'dispenser', 'lever', 'tnt'
])

const WOOD_EXACT = new Set([
  'stick', 'bamboo', 'bamboo_block', 'ladder', 'scaffolding', 'bookshelf',
  'chiseled_bookshelf', 'barrel', 'chest', 'trapped_chest', 'crafting_table',
  'composter', 'lectern', 'loom', 'cartography_table', 'fletching_table',
  'smithing_table', 'bowl', 'mangrove_roots', 'muddy_mangrove_roots'
])

const WOOD_PREFIXES = [
  'oak_', 'spruce_', 'birch_', 'jungle_', 'acacia_', 'dark_oak_',
  'mangrove_', 'cherry_', 'bamboo_', 'crimson_', 'warped_', 'pale_oak_', 'stripped_'
]

const STONE_BLOCK_KEYWORDS = [
  'stone', 'cobblestone', 'deepslate', 'diorite', 'andesite', 'granite',
  'tuff', 'calcite', 'dripstone', 'basalt', 'blackstone', 'obsidian',
  'netherrack', 'soul_sand', 'soul_soil', 'dirt', 'grass_block', 'podzol',
  'mycelium', 'mud', 'clay', 'sand', 'gravel', 'brick', 'concrete',
  'terracotta', 'glass', 'wool', 'carpet', 'purpur', 'prismarine',
  'snow_block', 'ice', 'magma_block', 'glowstone', 'sea_lantern', 'copper'
]

function getItemCategory(name, registry) {
  if (!name) return 'otros'

  // 1. Equipo, armas, herramientas y armaduras
  if (
    EQUIPMENT_EXACT.has(name) ||
    name.endsWith('_sword') || name.endsWith('_axe') || name.endsWith('_pickaxe') ||
    name.endsWith('_shovel') || name.endsWith('_hoe') ||
    name.endsWith('_helmet') || name.endsWith('_chestplate') ||
    name.endsWith('_leggings') || name.endsWith('_boots') ||
    name.endsWith('_horse_armor') || name.endsWith('_arrow')
  ) {
    return 'equipo'
  }

  // 2. Comida y cultivos
  if ((registry && registry.foodsByName && registry.foodsByName[name]) || FOOD_EXTRA_ITEMS.has(name)) {
    return 'comida'
  }

  // 3. Minerales, lingotes y redstone
  if (
    MINERAL_EXACT.has(name) ||
    name.endsWith('_ore') || name.endsWith('_ingot') || name.endsWith('_nugget') ||
    name.startsWith('raw_')
  ) {
    return 'minerales'
  }

  // 4. Madera y derivados
  if (
    WOOD_EXACT.has(name) ||
    name.endsWith('_log') || name.endsWith('_stem') || name.endsWith('_wood') ||
    name.endsWith('_hyphae') || name.endsWith('_planks') || name.endsWith('_sapling') ||
    name.endsWith('_leaves') || name.endsWith('_boat') || name.endsWith('_raft') ||
    WOOD_PREFIXES.some((p) => name.startsWith(p))
  ) {
    return 'madera'
  }

  // 5. Piedra y bloques de construcción
  if (
    STONE_BLOCK_KEYWORDS.some((kw) => name.includes(kw)) ||
    name.endsWith('_stairs') || name.endsWith('_slab') || name.endsWith('_wall')
  ) {
    return 'piedra'
  }

  return 'otros'
}

function createChestHelpers(ctx) {
  const {
    getBot, getSafeMovements, stopCurrentTasks, getCancelToken,
    setMode, sleep, formatCoords, openContainerSafe, isBadChest,
    sortChestWindow, chestPosKey, equipFromList,
    WEAPON_PRIORITY, PICKAXE_PRIORITY, AXE_PRIORITY
  } = ctx

  function isBotConnected() {
    const bot = getBot()
    return Boolean(bot && bot._client && bot._client.state === 'play')
  }

  async function gotoNearBlock(pos, myToken) {
    const bot = getBot()
    const center = pos.offset(0.5, 0.5, 0.5)
    if (bot.entity.position.distanceTo(center) <= 2.6) return true
    bot.pathfinder.setMovements(getSafeMovements())
    try {
      await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 2))
      return myToken === getCancelToken()
    } catch (_) {
      try {
        await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 3))
        return myToken === getCancelToken() && bot.entity.position.distanceTo(center) <= 3.8
      } catch (_) {
        return bot.entity.position.distanceTo(center) <= 3.6
      }
    }
  }

  async function openChestClean(chestBlock, timeoutMs = 6000) {
    const bot = getBot()
    if (bot.currentWindow) {
      try { bot.closeWindow(bot.currentWindow) } catch (_) {}
      await sleep(120)
    }
    return openContainerSafe(chestBlock, timeoutMs)
  }

  function findNearbyUniqueChests(maxDistance = 12) {
    const bot = getBot()
    if (!bot.registry || !bot.registry.blocksByName) return []
    const chestIds = ['chest', 'trapped_chest', 'barrel']
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)

    const positions = bot.findBlocks({ matching: chestIds, maxDistance: Math.max(maxDistance, 20), count: 80 })
    const botPos = bot.entity.position
    positions.sort((a, b) => botPos.distanceTo(a) - botPos.distanceTo(b))

    const uniqueBlocks = []
    for (const pos of positions) {
      if (Math.abs(pos.y - botPos.y) > 3) continue
      if (isBadChest(pos)) continue
      const block = bot.blockAt(pos)
      if (!block) continue
      const isDoubleHalf = uniqueBlocks.some((existing) =>
        existing.name === block.name &&
        block.name.includes('chest') &&
        existing.position.y === pos.y &&
        Math.abs(existing.position.x - pos.x) + Math.abs(existing.position.z - pos.z) === 1
      )
      if (!isDoubleHalf) uniqueBlocks.push(block)
    }
    return uniqueBlocks
  }

  // Decide qué ítems del inventario del bot se pueden guardar (conserva 1 set básico de combate/herramientas/comida)
  function isProtectedToolOrGear(name) {
    if (!name) return false
    if (
      name.endsWith('_pickaxe') ||
      name.endsWith('_axe') ||
      name.endsWith('_sword') ||
      name.endsWith('_shovel') ||
      name.endsWith('_hoe') ||
      name.endsWith('_helmet') ||
      name.endsWith('_chestplate') ||
      name.endsWith('_leggings') ||
      name.endsWith('_boots')
    ) return true
    return ['shield', 'totem_of_undying', 'elytra', 'bow', 'crossbow', 'water_bucket', 'flint_and_steel', 'shears', 'fishing_rod'].includes(name)
  }

  function getDepositableInventoryItems() {
    const bot = getBot()
    const items = bot.inventory.items()
    const keepSlots = new Set()

    // NUNCA depositar ni tirar herramientas, armas, armadura o equipo esencial (conserva todos los picos que le den)
    for (const it of items) {
      if (isProtectedToolOrGear(it.name)) {
        keepSlots.add(it.slot)
      }
    }

    // Conserva 1 stack de flechas
    const arrowStack = items.find((i) => i.name.includes('arrow') && !keepSlots.has(i.slot))
    if (arrowStack) keepSlots.add(arrowStack.slot)

    // Conserva el stack más grande de comida
    const foodStacks = items
      .filter((i) => bot.registry?.foodsByName?.[i.name] && !keepSlots.has(i.slot))
      .sort((a, b) => b.count - a.count)
    if (foodStacks[0]) keepSlots.add(foodStacks[0].slot)

    // Conserva 1 stack de antorchas
    const torchStack = items.find((i) => i.name === 'torch' && !keepSlots.has(i.slot))
    if (torchStack) keepSlots.add(torchStack.slot)

    return items.filter((i) => !keepSlots.has(i.slot))
  }

  async function convertLogsToPlanksInInventory(minPlanksNeeded = 8) {
    const bot = getBot()
    const countPlanks = () => bot.inventory.items()
      .filter((i) => i.name.endsWith('_planks'))
      .reduce((acc, i) => acc + i.count, 0)

    if (countPlanks() >= minPlanksNeeded) return countPlanks()

    const logs = bot.inventory.items().filter((i) => i.name.endsWith('_log') || i.name.endsWith('_stem'))
    for (const log of logs) {
      if (countPlanks() >= minPlanksNeeded) break
      const woodType = log.name.replace(/_(log|stem)$/, '')
      const plankDef = bot.registry.itemsByName[`${woodType}_planks`]
      if (!plankDef) continue
      const recipes = bot.recipesFor(plankDef.id, null, 1, null)
      if (!recipes.length) continue
      const logsNeeded = Math.min(log.count, Math.ceil((minPlanksNeeded - countPlanks()) / 4))
      if (logsNeeded <= 0) continue
      try {
        await bot.craft(recipes[0], logsNeeded, null)
        await sleep(120)
      } catch (_) {}
    }

    return countPlanks()
  }

  async function placeBlockOnClearFloor(itemName, anchorPos, myToken, avoidChestNeighbor = false) {
    const bot = getBot()
    const item = bot.inventory.items().find((i) => i.name === itemName)
    if (!item) return null

    const center = (anchorPos || bot.entity.position).floored()
    const botFeet = bot.entity.position.floored()

    for (let r = 1; r <= 5; r++) {
      for (let ox = -r; ox <= r; ox++) {
        for (let oz = -r; oz <= r; oz++) {
          if (Math.max(Math.abs(ox), Math.abs(oz)) !== r) continue
          for (const dy of [0, 1, -1]) {
            if (myToken !== getCancelToken()) return null
            const targetPos = center.offset(ox, dy, oz)
            if (targetPos.equals(botFeet) || targetPos.equals(botFeet.offset(0, 1, 0))) continue

            const targetBlock = bot.blockAt(targetPos)
            const below = bot.blockAt(targetPos.offset(0, -1, 0))
            const above = bot.blockAt(targetPos.offset(0, 1, 0))
            if (!targetBlock || targetBlock.boundingBox !== 'empty') continue
            if (!below || below.boundingBox !== 'block') continue
            if (below.name && (below.name.includes('chest') || below.name === 'barrel')) continue
            if (itemName === 'chest' && (!above || above.boundingBox !== 'empty')) continue

            if (avoidChestNeighbor && itemName === 'chest') {
              // Evita fusionarse accidentalmente con un cofre existente de otra categoría
              const touchesChest = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => {
                const nb = bot.blockAt(targetPos.offset(dx, 0, dz))
                return nb && nb.name && nb.name.includes('chest')
              })
              if (touchesChest) continue
            }

            try {
              const reached = await gotoNearBlock(targetPos, myToken)
              if (!reached) continue
              const freshItem = bot.inventory.items().find((i) => i.name === itemName)
              if (!freshItem) return null
              await bot.equip(freshItem, 'hand')
              await bot.placeBlock(below, new Vec3(0, 1, 0))
              await sleep(180)
              const placed = bot.blockAt(targetPos)
              if (placed && placed.name === itemName) {
                return placed
              }
            } catch (_) {}
          }
        }
      }
    }
    return null
  }

  async function pullWoodFromChestsIfNeeded(scannedChests, planksNeeded, myToken) {
    const bot = getBot()
    let planks = await convertLogsToPlanksInInventory(planksNeeded)
    if (planks >= planksNeeded) return true

    for (const info of scannedChests) {
      if (myToken !== getCancelToken() || !isBotConnected()) return false
      if (planks >= planksNeeded) return true

      const hasWood = info.items.some((i) =>
        i.name === 'chest' || i.name.endsWith('_planks') || i.name.endsWith('_log') || i.name.endsWith('_stem')
      )
      if (!hasWood) continue
      if (bot.inventory.emptySlotCount() < 1) break

      try {
        const reached = await gotoNearBlock(info.block.position, myToken)
        if (!reached) continue
        await bot.lookAt(info.block.position.offset(0.5, 0.5, 0.5), true)
        const chest = await openChestClean(info.block, 6000)
        try {
          const chestItems = chest.containerItems()
          // 1. Si hay un cofre ya hecho, sácalo directo
          const existingChest = chestItems.find((i) => i.name === 'chest')
          if (existingChest) {
            await chest.withdraw(existingChest.type, null, 1)
            await sleep(100)
            return true
          }
          // 2. Saca tablones
          for (const item of chestItems) {
            if (planks >= planksNeeded) break
            if (!item.name.endsWith('_planks')) continue
            const take = Math.min(item.count, planksNeeded - planks)
            if (take > 0) {
              await chest.withdraw(item.type, null, take)
              planks += take
              await sleep(100)
            }
          }
          // 3. Saca troncos si aún faltan tablones
          for (const item of chestItems) {
            if (planks >= planksNeeded) break
            if (!item.name.endsWith('_log') && !item.name.endsWith('_stem')) continue
            const take = Math.min(item.count, Math.ceil((planksNeeded - planks) / 4))
            if (take > 0) {
              await chest.withdraw(item.type, null, take)
              planks += take * 4
              await sleep(100)
            }
          }
        } finally {
          try { chest.close() } catch (_) {}
        }
        planks = await convertLogsToPlanksInInventory(planksNeeded)
      } catch (_) {}
    }

    return planks >= planksNeeded || bot.inventory.items().some((i) => i.name === 'chest')
  }

  async function craftAndPlaceNewChest(anchorPos, scannedChests, myToken) {
    const bot = getBot()
    if (!bot.registry?.itemsByName?.chest) return null

    // Si ya trae un cofre en inventario, colócalo directo
    let hasChest = bot.inventory.items().some((i) => i.name === 'chest')

    if (!hasChest) {
      const tableId = bot.registry.blocksByName.crafting_table?.id
      let craftingTable = tableId !== undefined ? bot.findBlock({ matching: tableId, maxDistance: 16 }) : null
      const needsTableCraft = !craftingTable && !bot.inventory.items().some((i) => i.name === 'crafting_table')
      const planksNeeded = needsTableCraft ? 12 : 8

      const okWood = await pullWoodFromChestsIfNeeded(scannedChests, planksNeeded, myToken)
      if (!okWood) return null

      hasChest = bot.inventory.items().some((i) => i.name === 'chest')
      if (!hasChest) {
        if (!craftingTable && bot.inventory.items().some((i) => i.name === 'crafting_table')) {
          craftingTable = await placeBlockOnClearFloor('crafting_table', anchorPos, myToken, false)
        }
        if (!craftingTable) {
          const tableDef = bot.registry.itemsByName.crafting_table
          const tableRecipes = tableDef ? bot.recipesFor(tableDef.id, null, 1, null) : []
          if (tableRecipes.length) {
            try {
              await bot.craft(tableRecipes[0], 1, null)
              await sleep(120)
              craftingTable = await placeBlockOnClearFloor('crafting_table', anchorPos, myToken, false)
            } catch (_) {}
          }
        }

        if (!craftingTable) return null
        const reachedTable = await gotoNearBlock(craftingTable.position, myToken)
        if (!reachedTable) return null

        const chestDef = bot.registry.itemsByName.chest
        const chestRecipes = bot.recipesFor(chestDef.id, null, 1, craftingTable)
        if (!chestRecipes.length) return null

        try {
          await bot.craft(chestRecipes[0], 1, craftingTable)
          await sleep(150)
          hasChest = bot.inventory.items().some((i) => i.name === 'chest')
        } catch (err) {
          console.error('[Cofres] Error crafteando cofre:', err.message)
          return null
        }
      }
    }

    if (!hasChest) return null

    // Intenta colocar separado de otros cofres para no mezclar categorías; si no hay espacio, permite adyacente
    let placed = await placeBlockOnClearFloor('chest', anchorPos, myToken, true)
    if (!placed) {
      placed = await placeBlockOnClearFloor('chest', anchorPos, myToken, false)
    }
    if (placed) {
      console.log(`[Cofres] Nuevo cofre colocado en ${formatCoords(placed.position)}`)
    }
    return placed
  }

  async function scanChestInfo(chestBlock, myToken, index = 1, total = 1) {
    const bot = getBot()
    console.log(`[Cofres] Leyendo cofre ${index}/${total} en ${formatCoords(chestBlock.position)}...`)
    const reached = await gotoNearBlock(chestBlock.position, myToken)
    if (!reached) {
      console.log(`[Cofres] No pude acercarme al cofre ${index}/${total} en ${formatCoords(chestBlock.position)} (omitido).`)
      return null
    }
    await bot.lookAt(chestBlock.position.offset(0.5, 0.5, 0.5), true)
    const chest = await openChestClean(chestBlock, 6000)
    try {
      const capacity = chest.inventoryStart || 27
      const items = chest.containerItems()
      const categoryCounts = {}
      let usedSlots = 0
      for (let i = 0; i < capacity; i++) {
        if (chest.slots[i]) usedSlots++
      }
      for (const item of items) {
        const cat = getItemCategory(item.name, bot.registry)
        categoryCounts[cat] = (categoryCounts[cat] || 0) + item.count
      }
      return {
        block: chestBlock,
        key: chestPosKey(chestBlock.position),
        capacity,
        usedSlots,
        emptySlots: Math.max(0, capacity - usedSlots),
        categoryCounts,
        items: items.map((i) => ({ name: i.name, type: i.type, count: i.count })),
        category: null
      }
    } finally {
      try { chest.close() } catch (_) {}
      await sleep(180)
    }
  }

  async function depositItemsToCategoryChests(categoryToChests, itemsToDeposit, anchorPos, allChestInfos, createChestsIfNeeded, myToken) {
    const bot = getBot()
    let depositedStacks = 0
    let createdChests = 0

    // Agrupa por categoría para visitar cada cofre una sola vez
    const byCat = new Map()
    for (const item of itemsToDeposit) {
      const cat = getItemCategory(item.name, bot.registry)
      if (!byCat.has(cat)) byCat.set(cat, [])
      byCat.get(cat).push(item)
    }

    for (const [cat, catItems] of byCat.entries()) {
      if (myToken !== getCancelToken() || !isBotConnected()) break
      let targetChests = categoryToChests.get(cat) || []

      if (!targetChests.length && createChestsIfNeeded) {
        const placed = await craftAndPlaceNewChest(anchorPos, allChestInfos, myToken)
        if (placed) {
          const newInfo = {
            block: placed,
            key: chestPosKey(placed.position),
            capacity: 27,
            usedSlots: 0,
            emptySlots: 27,
            categoryCounts: {},
            items: [],
            category: cat
          }
          allChestInfos.push(newInfo)
          targetChests = [newInfo]
          categoryToChests.set(cat, targetChests)
          createdChests++
        }
      }

      if (!targetChests.length) {
        // Fallback: cualquier cofre con espacio libre
        const fallback = allChestInfos.find((c) => c.emptySlots > 0) || allChestInfos[0]
        if (fallback) targetChests = [fallback]
      }
      if (!targetChests.length) continue

      for (let idx = 0; idx < targetChests.length; idx++) {
        if (myToken !== getCancelToken() || !isBotConnected()) break
        const targetInfo = targetChests[idx]

        // Verifica qué ítems de esta categoría aún siguen en el inventario del bot
        const pendingNames = new Set(catItems.map((i) => i.name))
        const stillInInv = getDepositableInventoryItems().filter(
          (i) => pendingNames.has(i.name) && getItemCategory(i.name, bot.registry) === cat
        )
        if (!stillInInv.length) break

        try {
          const reached = await gotoNearBlock(targetInfo.block.position, myToken)
          if (!reached) continue
          await bot.lookAt(targetInfo.block.position.offset(0.5, 0.5, 0.5), true)
          const chest = await openChestClean(targetInfo.block, 6000)
          try {
            for (const invItem of stillInInv) {
              if (myToken !== getCancelToken()) break
              try {
                await chest.deposit(invItem.type, null, invItem.count)
                depositedStacks++
                await sleep(90)
              } catch (_) {
                // Cofre lleno
              }
            }
            // Actualiza slots libres
            const cap = chest.inventoryStart || 27
            let used = 0
            for (let s = 0; s < cap; s++) if (chest.slots[s]) used++
            targetInfo.capacity = cap
            targetInfo.usedSlots = used
            targetInfo.emptySlots = Math.max(0, cap - used)
          } finally {
            try { chest.close() } catch (_) {}
            await sleep(160)
          }
        } catch (err) {
          console.error(`[Cofres] Error depositando en ${formatCoords(targetInfo.block.position)}:`, err.message)
        }

        // Si todavía quedan ítems de esta categoría y es el último cofre asignado, crea un cofre extra
        const remaining = getDepositableInventoryItems().filter(
          (i) => pendingNames.has(i.name) && getItemCategory(i.name, bot.registry) === cat
        )
        if (remaining.length > 0 && idx === targetChests.length - 1 && createChestsIfNeeded) {
          const placed = await craftAndPlaceNewChest(anchorPos, allChestInfos, myToken)
          if (placed) {
            const newInfo = {
              block: placed,
              key: chestPosKey(placed.position),
              capacity: 27,
              usedSlots: 0,
              emptySlots: 27,
              categoryCounts: {},
              items: [],
              category: cat
            }
            allChestInfos.push(newInfo)
            targetChests.push(newInfo)
            createdChests++
          }
        }
      }
    }

    return { depositedStacks, createdChests }
  }

  async function organizeChestsByCategory({
    maxDistance = 12,
    includeInventory = true,
    createChestsIfNeeded = true,
    sortInside = true
  } = {}) {
    const bot = getBot()
    if (!bot || !bot.registry || !bot.registry.blocksByName) return

    stopCurrentTasks('idle')
    const myToken = getCancelToken()

    let chestBlocks = findNearbyUniqueChests(maxDistance)
    const anchorPos = chestBlocks[0] ? chestBlocks[0].position : bot.entity.position.floored()
    let totalCreatedChests = 0
    let totalDepositedFromInv = 0
    let totalMovedBetweenChests = 0

    try {
      if (!chestBlocks.length && createChestsIfNeeded) {
        bot.chat('No veo cofres cerca, voy a intentar craftear y poner uno vos...')
        const placed = await craftAndPlaceNewChest(anchorPos, [], myToken)
        if (placed) {
          chestBlocks = [placed]
          totalCreatedChests++
        }
      }

      if (!chestBlocks.length) {
        bot.chat(`No encontré cofres cerca (radio ${maxDistance}) ni madera suficiente para hacer uno vos.`)
        return
      }

      bot.chat(`¡Va pue! Revisando ${chestBlocks.length} cofre(s) y mi inventario para ordenar todo por categoría...`)

      // 1. Escanear contenido de cada cofre cercano
      console.log(`[Cofres] Escaneando ${chestBlocks.length} cofre(s) cercano(s)...`)
      const chestInfos = []
      for (let i = 0; i < chestBlocks.length; i++) {
        const block = chestBlocks[i]
        if (myToken !== getCancelToken() || !isBotConnected()) return
        try {
          const info = await scanChestInfo(block, myToken, i + 1, chestBlocks.length)
          if (myToken !== getCancelToken() || !isBotConnected()) return
          if (info) chestInfos.push(info)
        } catch (err) {
          if (myToken !== getCancelToken() || !isBotConnected()) return
          console.error(`[Cofres] No pude leer ${formatCoords(block.position)}:`, err.message)
        }
      }
      if (myToken !== getCancelToken() || !isBotConnected()) return

      if (!chestInfos.length) {
        bot.chat('No pude abrir ningún cofre accesible (revisa que no estén bloqueados).')
        return
      }

      // 2. Detectar qué categorías existen en cofres + inventario del bot
      const activeCategories = new Set()
      for (const info of chestInfos) {
        for (const cat of Object.keys(info.categoryCounts)) {
          if (info.categoryCounts[cat] > 0) activeCategories.add(cat)
        }
      }
      const initialInvItems = includeInventory ? getDepositableInventoryItems() : []
      for (const item of initialInvItems) {
        activeCategories.add(getItemCategory(item.name, bot.registry))
      }

      const orderedActiveCats = CATEGORY_ORDER.filter((c) => activeCategories.has(c))

      // 3. Asignar cofres a cada categoría (priorizando cofres donde ya predomina esa categoría)
      const categoryToChests = new Map()
      const unassignedChests = [...chestInfos]

      // 3a. Cofres que ya tienen ítems: asigna al par (cofre, categoría) con mayor cantidad
      const assignedCats = new Set()
      while (unassignedChests.length > 0 && assignedCats.size < orderedActiveCats.length) {
        let bestChestIdx = -1
        let bestCat = null
        let bestScore = 0
        for (let i = 0; i < unassignedChests.length; i++) {
          const info = unassignedChests[i]
          for (const cat of orderedActiveCats) {
            if (assignedCats.has(cat)) continue
            const count = info.categoryCounts[cat] || 0
            if (count > bestScore) {
              bestScore = count
              bestCat = cat
              bestChestIdx = i
            }
          }
        }
        if (bestChestIdx === -1) break
        const chosen = unassignedChests.splice(bestChestIdx, 1)[0]
        chosen.category = bestCat
        categoryToChests.set(bestCat, [chosen])
        assignedCats.add(bestCat)
      }

      // 3b. Asigna cofres restantes (vacíos o sobrantes) a categorías sin cofre
      for (const cat of orderedActiveCats) {
        if (assignedCats.has(cat)) continue
        if (unassignedChests.length > 0) {
          // Prefiere el cofre más vacío
          unassignedChests.sort((a, b) => b.emptySlots - a.emptySlots)
          const chosen = unassignedChests.shift()
          chosen.category = cat
          categoryToChests.set(cat, [chosen])
          assignedCats.add(cat)
        } else if (createChestsIfNeeded) {
          // Craftea y coloca un nuevo cofre para esta categoría
          const placed = await craftAndPlaceNewChest(anchorPos, chestInfos, myToken)
          if (placed) {
            const newInfo = {
              block: placed,
              key: chestPosKey(placed.position),
              capacity: 27,
              usedSlots: 0,
              emptySlots: 27,
              categoryCounts: {},
              items: [],
              category: cat
            }
            chestInfos.push(newInfo)
            categoryToChests.set(cat, [newInfo])
            assignedCats.add(cat)
            totalCreatedChests++
          }
        }
      }

      // 3c. Si sobran cofres sin asignar, déjalos como apoyo para la categoría con menos espacio
      for (const extra of unassignedChests) {
        let targetCat = orderedActiveCats[0] || 'otros'
        let maxUsed = -1
        for (const cat of orderedActiveCats) {
          const list = categoryToChests.get(cat) || []
          const used = list.reduce((acc, c) => acc + c.usedSlots, 0)
          if (used > maxUsed) {
            maxUsed = used
            targetCat = cat
          }
        }
        extra.category = targetCat
        if (!categoryToChests.has(targetCat)) categoryToChests.set(targetCat, [])
        categoryToChests.get(targetCat).push(extra)
      }

      // Log de asignación de cofres
      for (const [cat, list] of categoryToChests.entries()) {
        const coords = list.map((c) => formatCoords(c.block.position)).join(' | ')
        console.log(`[Cofres] Categoría ${cat} -> ${coords}`)
      }

      // 4. Guardar ítems del inventario del bot en sus cofres de categoría (libera slots del inventario primero)
      if (includeInventory) {
        const toDeposit = getDepositableInventoryItems()
        if (toDeposit.length > 0) {
          const res = await depositItemsToCategoryChests(
            categoryToChests, toDeposit, anchorPos, chestInfos, createChestsIfNeeded, myToken
          )
          totalDepositedFromInv += res.depositedStacks
          totalCreatedChests += res.createdChests
        }
      }

      // 5. Mover ítems mal ubicados entre cofres (solo si hay más de 1 categoría con cofres distintos)
      if (categoryToChests.size >= 2) {
        for (let pass = 0; pass < 3; pass++) {
          if (myToken !== getCancelToken() || !isBotConnected()) break
          let movedThisPass = 0

          for (const sourceInfo of [...chestInfos]) {
            if (myToken !== getCancelToken() || !isBotConnected()) break
            if (!sourceInfo.category) continue

            // Retira ítems de otra categoría que tengan un cofre destino distinto
            const pickedUp = []
            try {
              const reached = await gotoNearBlock(sourceInfo.block.position, myToken)
              if (!reached) continue
              await bot.lookAt(sourceInfo.block.position.offset(0.5, 0.5, 0.5), true)
              const chest = await openChestClean(sourceInfo.block, 6000)
              try {
                const containerItems = chest.containerItems()
                for (const item of containerItems) {
                  if (myToken !== getCancelToken()) break
                  if (bot.inventory.emptySlotCount() <= 2) break
                  const itemCat = getItemCategory(item.name, bot.registry)
                  if (itemCat === sourceInfo.category) continue
                  const destList = categoryToChests.get(itemCat)
                  if (!destList || !destList.length) continue
                  if (destList.some((d) => d.key === sourceInfo.key)) continue

                  try {
                    await chest.withdraw(item.type, null, item.count)
                    pickedUp.push({ name: item.name, type: item.type, count: item.count })
                    await sleep(90)
                  } catch (_) {}
                }
              } finally {
                try { chest.close() } catch (_) {}
                await sleep(160)
              }
            } catch (err) {
              console.error(`[Cofres] Error sacando ítems de ${formatCoords(sourceInfo.block.position)}:`, err.message)
            }

            if (pickedUp.length > 0) {
              const res = await depositItemsToCategoryChests(
                categoryToChests, pickedUp, anchorPos, chestInfos, createChestsIfNeeded, myToken
              )
              totalMovedBetweenChests += res.depositedStacks
              totalCreatedChests += res.createdChests
              movedThisPass += res.depositedStacks
            }
          }

          if (movedThisPass === 0) break
        }
      }

      // 6. Ordenar internamente cada cofre (juntar stacks + orden alfabético/categoría)
      let sortedChests = 0
      if (sortInside) {
        for (const info of chestInfos) {
          if (myToken !== getCancelToken() || !isBotConnected()) break
          try {
            const reached = await gotoNearBlock(info.block.position, myToken)
            if (!reached) continue
            await bot.lookAt(info.block.position.offset(0.5, 0.5, 0.5), true)
            const chest = await openChestClean(info.block, 6000)
            try {
              const moves = await sortChestWindow(chest, myToken)
              console.log(`[Cofres] Ordenado interno (${info.category || 'general'}) en ${formatCoords(info.block.position)} (${moves} movs)`)
              sortedChests++
            } finally {
              try { chest.close() } catch (_) {}
              await sleep(160)
            }
          } catch (err) {
            console.error(`[Cofres] No pude ordenar interno ${formatCoords(info.block.position)}:`, err.message)
          }
        }
      }

      if (myToken === getCancelToken() && isBotConnected()) {
        const catsSummary = [...categoryToChests.keys()].map((c) => CATEGORY_LABELS[c] || c).join(', ')
        const parts = [`¡Listo vos! Organicé ${sortedChests || chestInfos.length} cofre(s) por categoría (${catsSummary})`]
        if (totalDepositedFromInv > 0) parts.push(`guardé ${totalDepositedFromInv} stack(s) de mi inventario`)
        if (totalMovedBetweenChests > 0) parts.push(`reubiqué ${totalMovedBetweenChests} stack(s) entre cofres`)
        if (totalCreatedChests > 0) parts.push(`creé ${totalCreatedChests} cofre(s) nuevo(s)`)
        bot.chat(`${parts.join(', ')}.`)
      }
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  // Guardar inventario del bot RÁPIDO en cofres cercanos (sin escanear 18 cofres primero)
  async function depositInventorySmart(maxDistance = 14, depositAll = false) {
    const bot = getBot()
    if (!bot || !bot.registry || !bot.registry.blocksByName) return

    stopCurrentTasks('idle')
    const myToken = getCancelToken()

    const getItemsToStore = () => (depositAll ? bot.inventory.items() : getDepositableInventoryItems())
    const initialItems = getItemsToStore()
    if (!initialItems.length) {
      bot.chat(depositAll
        ? 'Ya tengo el inventario vacío vos.'
        : 'Solo traigo mi equipo básico y comida, no tengo nada extra que guardar vos.')
      setMode('guard')
      return
    }

    let chestBlocks = findNearbyUniqueChests(maxDistance)
    const anchorPos = chestBlocks[0] ? chestBlocks[0].position : bot.entity.position.floored()
    let storedStacks = 0
    let createdChests = 0

    try {
      bot.chat(`¡Va pue! Voy a guardar ${initialItems.length} stack(s) de mi inventario en los cofres cercanos...`)
      console.log(`[Cofres] Guardando ${initialItems.length} stack(s) del inventario (depositAll=${depositAll})...`)

      if (!chestBlocks.length) {
        const placed = await craftAndPlaceNewChest(anchorPos, [], myToken)
        if (placed) {
          chestBlocks = [placed]
          createdChests++
        }
      }

      if (!chestBlocks.length) {
        bot.chat(`No veo cofres en ${maxDistance} bloques ni tengo madera para hacer uno vos.`)
        return
      }

      for (let i = 0; i < chestBlocks.length; i++) {
        if (myToken !== getCancelToken() || !isBotConnected()) return
        const remaining = getItemsToStore()
        if (!remaining.length) break

        const chestBlock = chestBlocks[i]
        console.log(`[Cofres] Yendo a guardar en cofre ${i + 1}/${chestBlocks.length} en ${formatCoords(chestBlock.position)}...`)
        const reached = await gotoNearBlock(chestBlock.position, myToken)
        if (!reached || myToken !== getCancelToken()) continue

        try {
          await bot.lookAt(chestBlock.position.offset(0.5, 0.5, 0.5), true)
          const chest = await openChestClean(chestBlock, 6000)
          try {
            const cap = chest.inventoryStart || 27
            let emptySlots = 0
            for (let s = 0; s < cap; s++) if (!chest.slots[s]) emptySlots++
            if (emptySlots === 0 && chest.containerItems().length > 0) {
              // Solo intenta depositar ítems que puedan apilarse con los existentes
              const existingTypes = new Set(chest.containerItems().map((it) => it.type))
              for (const item of remaining) {
                if (myToken !== getCancelToken()) break
                if (!existingTypes.has(item.type)) continue
                try {
                  await chest.deposit(item.type, null, item.count)
                  storedStacks++
                  await sleep(90)
                } catch (_) {}
              }
            } else {
              // Si el cofre ya tiene ítems de ciertas categorías, prioriza guardar esos primero
              const existingCats = new Set(chest.containerItems().map((it) => getItemCategory(it.name, bot.registry)))
              const sortedToStore = [...remaining].sort((a, b) => {
                const aMatch = existingCats.has(getItemCategory(a.name, bot.registry)) ? 0 : 1
                const bMatch = existingCats.has(getItemCategory(b.name, bot.registry)) ? 0 : 1
                return aMatch - bMatch
              })
              for (const item of sortedToStore) {
                if (myToken !== getCancelToken()) break
                try {
                  await chest.deposit(item.type, null, item.count)
                  storedStacks++
                  await sleep(90)
                } catch (_) {
                  // Cofre lleno, pasamos al siguiente
                  break
                }
              }
            }
          } finally {
            try { chest.close() } catch (_) {}
            await sleep(160)
          }
        } catch (err) {
          console.error(`[Cofres] No pude guardar en ${formatCoords(chestBlock.position)}:`, err.message)
        }
      }

      // Si aún quedaron ítems porque todos los cofres estaban llenos, crea un cofre nuevo
      if (myToken === getCancelToken() && isBotConnected() && getItemsToStore().length > 0) {
        const placed = await craftAndPlaceNewChest(anchorPos, [], myToken)
        if (placed) {
          createdChests++
          const reached = await gotoNearBlock(placed.position, myToken)
          if (reached) {
            try {
              await bot.lookAt(placed.position.offset(0.5, 0.5, 0.5), true)
              const chest = await openChestClean(placed, 6000)
              try {
                for (const item of getItemsToStore()) {
                  if (myToken !== getCancelToken()) break
                  try {
                    await chest.deposit(item.type, null, item.count)
                    storedStacks++
                    await sleep(90)
                  } catch (_) {
                    break
                  }
                }
              } finally {
                try { chest.close() } catch (_) {}
              }
            } catch (_) {}
          }
        }
      }

      if (myToken === getCancelToken() && isBotConnected()) {
        const left = getItemsToStore().length
        bot.chat(
          storedStacks > 0
            ? `¡Listo vos! Guardé ${storedStacks} stack(s) de mi inventario${createdChests ? ` (creé ${createdChests} cofre nuevo)` : ''}${left ? ` y me quedaron ${left} stack(s)` : ''}.`
            : 'No pude guardar nada (los cofres cercanos estaban llenos o inaccesibles).'
        )
      }
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  // Construye una sala de cofres ordenada (2 filas x 6 categorías = 12 cofres limpios contra la pared),
  // vacía todos los cofres viejos/dispersos, clasifica cada ítem en su categoría y rompe los cofres viejos vacíos.
  async function consolidateChestRoom(houseBounds = null, maxDistance = 28) {
    const bot = getBot()
    if (!bot || !bot.entity || !bot.registry?.blocksByName) return false

    stopCurrentTasks('work')
    const myToken = getCancelToken()

    // 1. TODOS los cofres existentes al iniciar se consideran "cofres viejos" para reacomodarlos todos
    const initialOldChests = findNearbyUniqueChests(maxDistance)
    const initialOldKeys = new Set(initialOldChests.map((b) => chestPosKey(b.position)))

    // 2. DETECTA una barda sólida existente con AIRE 100% LIBRE enfrente (sin cofres viejos encima) y piso firme debajo
    const roomSlots = [] // { pos: Vec3, pos2: Vec3, cat: string, backDir: Vec3 }
    const roomSlotKeys = new Set()
    const baseY = houseBounds ? houseBounds.minY : Math.floor(bot.entity.position.y)

    const isSolidWallBlock = (b) =>
      b && b.boundingBox === 'block' && !b.name.includes('chest') && !b.name.includes('door') && !b.name.includes('bed') && !b.name.includes('glass')
    const isStrictlyEmptyAir = (b) => b && b.boundingBox === 'empty'

    const wallCandidates = []
    if (houseBounds && houseBounds.w >= 7 && houseBounds.l >= 7) {
      wallCandidates.push({
        name: 'Sur (+Z)',
        backDir: new Vec3(0, 0, 1),
        alongDir: new Vec3(1, 0, 0),
        startPos: new Vec3(houseBounds.minX + 2, baseY, houseBounds.maxZ - 1),
        maxSpan: houseBounds.w - 4
      })
      wallCandidates.push({
        name: 'Este (+X)',
        backDir: new Vec3(1, 0, 0),
        alongDir: new Vec3(0, 0, 1),
        startPos: new Vec3(houseBounds.maxX - 1, baseY, houseBounds.minZ + 2),
        maxSpan: houseBounds.l - 4
      })
      wallCandidates.push({
        name: 'Oeste (-X)',
        backDir: new Vec3(-1, 0, 0),
        alongDir: new Vec3(0, 0, 1),
        startPos: new Vec3(houseBounds.minX + 1, baseY, houseBounds.minZ + 2),
        maxSpan: houseBounds.l - 4
      })
      wallCandidates.push({
        name: 'Norte (-Z)',
        backDir: new Vec3(0, 0, -1),
        alongDir: new Vec3(1, 0, 0),
        startPos: new Vec3(houseBounds.minX + 2, baseY, houseBounds.minZ + 1),
        maxSpan: houseBounds.w - 4
      })
    } else {
      const origin = bot.entity.position.floored()
      for (const [name, backDir, alongDir] of [
        ['Sur (+Z)', new Vec3(0, 0, 1), new Vec3(1, 0, 0)],
        ['Norte (-Z)', new Vec3(0, 0, -1), new Vec3(1, 0, 0)],
        ['Este (+X)', new Vec3(1, 0, 0), new Vec3(0, 0, 1)],
        ['Oeste (-X)', new Vec3(-1, 0, 0), new Vec3(0, 0, 1)]
      ]) {
        for (let d = 2; d <= 10; d++) {
          const checkWall = origin.plus(backDir.scaled(d))
          if (isSolidWallBlock(bot.blockAt(checkWall)) && isStrictlyEmptyAir(bot.blockAt(checkWall.minus(backDir)))) {
            wallCandidates.push({
              name,
              backDir,
              alongDir,
              startPos: checkWall.minus(backDir).minus(alongDir.scaled(4)),
              maxSpan: 11
            })
            break
          }
        }
      }
    }

    const validDoublePos = (leftPos, backDir, alongDir, allowOccupiedFront = false) => {
      const rightPos = leftPos.plus(alongDir)
      for (const p of [leftPos, rightPos]) {
        const cur = bot.blockAt(p)
        const behind = bot.blockAt(p.plus(backDir))
        const front = bot.blockAt(p.minus(backDir))
        const below = bot.blockAt(p.offset(0, -1, 0))
        if (!isStrictlyEmptyAir(cur)) return false
        if (!behind || behind.boundingBox !== 'block' || behind.name.includes('door')) return false
        if (!allowOccupiedFront && (!front || front.boundingBox !== 'empty')) return false
        if (!below || below.boundingBox !== 'block') return false
      }
      return true
    }

    const allCats = [
      ...CATEGORY_ORDER,
      ...Array(24).fill('overflow')
    ]
    let catIdx = 0

    // Función reutilizable para descubrir columnas de cofres dobles en las 4 bardas (3 filas de alto: Y, Y+1, Y+2)
    // Se ejecuta al inicio Y también dinámicamente cuando se van quitando cofres viejos que liberan más barda
    const discoverWallSlots = (isRescan = false) => {
      const addedBefore = roomSlots.length
      const wrList = []
      for (const cand of wallCandidates) {
        const cols = []
        for (let off = 0; off + 1 < cand.maxSpan; off += 3) {
          const leftBase = cand.startPos.plus(cand.alongDir.scaled(off))
          if (validDoublePos(leftBase, cand.backDir, cand.alongDir, isRescan)) {
            cols.push(leftBase)
          }
        }
        if (cols.length < 3) {
          for (let off = 0; off + 1 < cand.maxSpan; off += 3) {
            const leftBase = cand.startPos.plus(cand.alongDir.scaled(off))
            if (cols.some((c) => c.equals(leftBase))) continue
            if (validDoublePos(leftBase, cand.backDir, cand.alongDir, true)) {
              cols.push(leftBase)
            }
          }
        }
        if (cols.length > 0) wrList.push({ cand, cols })
      }
      wrList.sort((a, b) => b.cols.length - a.cols.length)

      for (const wr of wrList) {
        // 3 filas apiladas (dy=0, 1, 2): todas alcanzables desde el piso y con techo libre arriba
        for (const dy of [0, 1, 2]) {
          for (const leftBase of wr.cols) {
            if (catIdx >= allCats.length || roomSlots.length >= 24) break
            const leftPos = leftBase.offset(0, dy, 0)
            const rightPos = leftPos.plus(wr.cand.alongDir)
            if (roomSlotKeys.has(chestPosKey(leftPos)) || roomSlotKeys.has(chestPosKey(rightPos))) continue
            if (dy >= 1) {
              if (!isStrictlyEmptyAir(bot.blockAt(leftPos)) || !isStrictlyEmptyAir(bot.blockAt(rightPos))) continue
            }
            roomSlots.push({ pos: leftPos, pos2: rightPos, cat: allCats[catIdx], backDir: wr.cand.backDir })
            roomSlotKeys.add(chestPosKey(leftPos))
            roomSlotKeys.add(chestPosKey(rightPos))
            catIdx++
          }
        }
        if (roomSlots.length >= 24) break
      }
      return { wrList, added: roomSlots.length - addedBefore }
    }

    const initScan = discoverWallSlots(false)
    if (!initScan.wrList.length || roomSlots.length === 0) {
      bot.chat('No detecté una barda libre sin cofres para armar la sala de cofres.')
      return false
    }

    const bestWall = initScan.wrList[0].cand
    console.log(`[SalaCofres] Barda principal: ${bestWall.name} (${initScan.wrList[0].cols.length} columnas x 3 filas = ${roomSlots.length} cofres dobles disponibles).`)

    const gotoNearPos = async (pos, range = 2, timeoutMs = 6000) => {
      if (bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5)) <= range + 1.2) return true
      bot.pathfinder.setMovements(getSafeMovements())
      try {
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, range)),
          new Promise((_, reject) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} reject(new Error('t')) }, timeoutMs))
        ])
        return true
      } catch (_) {
        return bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5)) <= 4.5
      }
    }

    const placeOneChestHalf = async (targetPos, backDir) => {
      const existing = bot.blockAt(targetPos)
      if (existing && (existing.name === 'chest' || existing.name === 'trapped_chest' || existing.name === 'barrel')) {
        return existing
      }
      // JAMÁS rompe la barda ni bloques sólidos; solo coloca en aire libre pegado a la barda
      if (!existing || existing.boundingBox !== 'empty') return null

      let chestItem = bot.inventory.items().find((i) => i.name === 'chest')
      if (!chestItem) {
        const chestDef = bot.registry.itemsByName.chest
        if (chestDef) {
          const table = bot.findBlock({ maxDistance: 16, matching: (b) => b && b.name === 'crafting_table' })
          if (table) {
            await gotoNearPos(table.position, 2, 5000)
            const recs = bot.recipesFor(chestDef.id, null, 1, table)
            if (recs.length) {
              try { await bot.craft(recs[0], 2, table); await sleep(120) } catch (_) {}
            }
          }
        }
        chestItem = bot.inventory.items().find((i) => i.name === 'chest')
      }
      if (!chestItem) {
        console.log(`[SalaCofres] Sin ítem "chest" en inventario para colocar en ${formatCoords(targetPos)}.`)
        return null
      }

      const backWall = bot.blockAt(targetPos.plus(backDir))
      const below = bot.blockAt(targetPos.offset(0, -1, 0))
      const hasBackWall = Boolean(backWall && backWall.boundingBox === 'block' && !backWall.name.includes('door'))
      const hasBelow = Boolean(below && below.boundingBox === 'block')
      if (!hasBackWall && !hasBelow) {
        console.log(`[SalaCofres] Sin barda ni apoyo debajo de ${formatCoords(targetPos)}.`)
        return null
      }

      // Se para 2 bloques ENFRENTE del bloque (targetPos - 2*backDir) y fija el YAW CARDINAL EXACTO mirando hacia la barda (backDir).
      // Usamos _genericPlace con forceLook:'ignore' para que Mineflayer NO gire la cabeza al suelo ni de lado:
      // así el cofre SIEMPRE mira 100% derecho hacia el interior de la casa (-backDir) y las 2 mitades se unen en COFRE DOBLE.
      const stand2 = targetPos.minus(backDir.scaled(2))
      const stand1 = targetPos.minus(backDir)
      const canStand2 = bot.blockAt(new Vec3(stand2.x, baseY, stand2.z))?.boundingBox === 'empty'
      const standPos = canStand2 ? new Vec3(stand2.x, baseY, stand2.z) : new Vec3(stand1.x, baseY, stand1.z)
      await gotoNearPos(standPos, 0, 5000)
      try {
        const belowIsChest = Boolean(below && (below.name === 'chest' || below.name === 'trapped_chest'))
        const useBelow = hasBelow && (!belowIsChest || !hasBackWall)
        const refBlk = useBelow ? below : backWall
        const faceVec = useBelow ? new Vec3(0, 1, 0) : backDir.scaled(-1)
        // Si apoya sobre otro cofre (cuando hay ventana atrás), agacha un instante para no abrir el cofre inferior
        bot.setControlState('sneak', Boolean(useBelow && belowIsChest))
        await bot.equip(chestItem, 'hand')
        const exactYaw = Math.atan2(-backDir.x, -backDir.z)
        await bot.look(exactYaw, 0.2, true)
        await sleep(100)
        if (typeof bot._genericPlace === 'function') {
          await bot._genericPlace(refBlk, faceVec, { forceLook: 'ignore', swingArm: 'right' })
        } else {
          await bot.placeBlock(refBlk, faceVec)
        }
        bot.setControlState('sneak', false)
        await sleep(200)
        const placedBlk = bot.blockAt(targetPos)
        if (placedBlk && (placedBlk.name === 'chest' || placedBlk.name === 'trapped_chest')) {
          console.log(`[SalaCofres] Colocado cofre en ${formatCoords(targetPos)} mirando hacia adentro.`)
          return placedBlk
        }
        return null
      } catch (err) {
        console.log(`[SalaCofres] Error colocando cofre en ${formatCoords(targetPos)}: ${err.message}`)
        return null
      }
    }

    const ensureRoomChestAt = async (slot) => {
      const hasLeft = (() => {
        const b = bot.blockAt(slot.pos)
        return Boolean(b && (b.name === 'chest' || b.name === 'trapped_chest'))
      })()
      const hasRight = (() => {
        const b = bot.blockAt(slot.pos2)
        return Boolean(b && (b.name === 'chest' || b.name === 'trapped_chest'))
      })()
      const chestsInInv = bot.inventory.items().filter((i) => i.name === 'chest').reduce((s, i) => s + i.count, 0)
      // Si no tiene al menos 2 cofres para armar el COFRE DOBLE completo (cuando faltan ambas mitades),
      // intenta primero completar uno existente o esperar a juntar 2 cofres para no dejar cofres solos
      if (!hasLeft && !hasRight && chestsInInv < 2) {
        // Intenta craftear los que faltan si trae madera
        const chestDef = bot.registry.itemsByName.chest
        if (chestDef) {
          const table = bot.findBlock({ maxDistance: 16, matching: (b) => b && b.name === 'crafting_table' })
          if (table) {
            await gotoNearPos(table.position, 2, 4000)
            const recs = bot.recipesFor(chestDef.id, null, 1, table)
            if (recs.length) {
              try { await bot.craft(recs[0], 2, table); await sleep(120) } catch (_) {}
            }
          }
        }
      }
      const leftBlk = await placeOneChestHalf(slot.pos, slot.backDir)
      if (!leftBlk) return null
      // Siempre coloca la segunda mitad pegada contra la misma barda para formar COFRE DOBLE (54 slots)
      await placeOneChestHalf(slot.pos2, slot.backDir)
      return bot.blockAt(slot.pos) || leftBlk
    }

    const pickupDroppedItemsNear = async (centerPos, maxSweeps = 6) => {
      for (let sw = 0; sw < maxSweeps && myToken === getCancelToken() && isBotConnected(); sw++) {
        if (bot.inventory.emptySlotCount() <= 0) break
        const cur = bot.entity.position
        const drops = Object.values(bot.entities)
          .filter((e) =>
            e && e.position && (e.name === 'item' || e.type === 'object') &&
            e.position.distanceTo(centerPos) <= 6.5 &&
            Math.abs(e.position.y - cur.y) <= 3.5
          )
          .sort((a, b) => a.position.distanceTo(cur) - b.position.distanceTo(cur))
        if (!drops.length) break
        const d = drops[0]
        await gotoNearPos(d.position.floored(), 0, 1800)
        await sleep(140)
      }
    }

    const isChestPlacedAt = (p) => {
      const b = bot.blockAt(p)
      return Boolean(b && (b.name === 'chest' || b.name === 'trapped_chest' || b.name === 'barrel'))
    }

    let movedStacks = 0
    const depositCarriedToRoom = async (includeChests = false) => {
      const toStore = getDepositableInventoryItems().filter((i) => includeChests || (i.name !== 'chest' && i.name !== 'trapped_chest'))
      if (!toStore.length) return

      // Agrupa por categoría
      const byCat = new Map()
      for (const item of toStore) {
        const cat = getItemCategory(item.name, bot.registry)
        if (!byCat.has(cat)) byCat.set(cat, [])
        byCat.get(cat).push(item)
      }

      for (const [cat, items] of byCat.entries()) {
        if (myToken !== getCancelToken() || !isBotConnected()) return
        // 1) Cofre doble de su categoría exacta, 2) Cofres de desborde, 3) Cualquier cofre doble YA puesto en la barda
        // (para nunca trabarse mientras aún se están construyendo las demás categorías)
        const targetSlots = [
          ...roomSlots.filter((s) => s.cat === cat),
          ...roomSlots.filter((s) => s.cat === 'overflow'),
          ...roomSlots.filter((s) => s.cat !== cat && s.cat !== 'overflow' && isChestPlacedAt(s.pos))
        ]
        for (const slot of targetSlots) {
          const remaining = items.filter((it) => bot.inventory.items().some((inv) => inv.slot === it.slot && inv.name === it.name))
          if (!remaining.length) break
          const isFallbackSlot = slot.cat !== cat && slot.cat !== 'overflow'
          const chestBlk = isFallbackSlot ? bot.blockAt(slot.pos) : await ensureRoomChestAt(slot)
          if (!chestBlk || !(chestBlk.name === 'chest' || chestBlk.name === 'trapped_chest' || chestBlk.name === 'barrel')) continue
          const reached = await gotoNearPos(chestBlk.position, 2, 5000)
          if (!reached) continue
          try {
            const chest = await openChestClean(chestBlk, 5000)
            try {
              for (const it of remaining) {
                if (myToken !== getCancelToken() || !isBotConnected()) break
                try {
                  await chest.deposit(it.type, it.metadata ?? null, it.count)
                  movedStacks++
                  await sleep(65)
                } catch (_) {
                  break // cofre lleno -> pasa al siguiente slot de la misma categoría
                }
              }
            } finally {
              try { chest.close() } catch (_) {}
              await sleep(100)
            }
          } catch (_) {}
        }
      }
    }

    const breakEmptyOldChest = async (chestBlk) => {
      const toBreak = [chestBlk.position.clone()]
      // Si el cofre viejo era un cofre doble, también marca su segunda mitad para quitarlo completo
      if (chestBlk.name === 'chest' || chestBlk.name === 'trapped_chest') {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const np = chestBlk.position.offset(dx, 0, dz)
          if (roomSlotKeys.has(chestPosKey(np))) continue
          const nb = bot.blockAt(np)
          if (nb && nb.name === chestBlk.name) {
            toBreak.push(np)
            break
          }
        }
      }
      let brokeAny = false
      for (const bp of toBreak) {
        const reached = await gotoNearPos(bp, 3, 5000)
        if (!reached) continue
        const fresh = bot.blockAt(bp)
        if (!fresh || !(fresh.name === 'chest' || fresh.name === 'trapped_chest' || fresh.name === 'barrel')) continue
        if (typeof equipFromList === 'function') await equipFromList(AXE_PRIORITY)
        try {
          await bot.lookAt(fresh.position.offset(0.5, 0.5, 0.5), true)
          await Promise.race([
            bot.dig(fresh, true),
            new Promise((_, reject) => setTimeout(() => { try { bot.stopDigging() } catch (_) {} reject(new Error('t')) }, 5000))
          ])
          await sleep(150)
          await gotoNearPos(fresh.position, 1, 2000)
          await sleep(120)
          brokeAny = true
        } catch (_) {}
      }
      return brokeAny
    }

    try {
      const oldChests = initialOldChests

      if (!oldChests.length) {
        bot.chat('No encontré cofres viejos cerca para reacomodar.')
        return false
      }

      bot.chat(`Armando sala de cofres dobles en barda ${bestWall.name} (${oldChests.length} cofres viejos)...`)
      console.log(`[SalaCofres] Consolidando ${oldChests.length} cofre(s) viejos en ${roomSlots.length} cofres dobles...`)

      // 0. Tira basura básica si trae inventario lleno para tener espacio de trabajo
      if (bot.inventory.emptySlotCount() <= 4) {
        const junk = new Set(['dirt', 'coarse_dirt', 'gravel', 'sand', 'diorite', 'andesite', 'granite', 'tuff', 'rotten_flesh', 'flint', 'wheat_seeds', 'feather', 'snowball'])
        for (const it of bot.inventory.items()) {
          if (bot.inventory.emptySlotCount() >= 8) break
          if (!junk.has(it.name)) continue
          try { await bot.tossStack(it); await sleep(60) } catch (_) {}
        }
      }

      // 1. Prepara cofres para la sala ANTES de mover ítems:
      //    - Rompe SOLO cofres viejos que YA estén 100% vacíos
      //    - Saca cofres o madera (troncos/tablones) de los cofres viejos y craftea hasta 12 cofres
      let brokenCount = 0
      const countChestsInInv = () => bot.inventory.items().filter((i) => i.name === 'chest').reduce((s, i) => s + i.count, 0)
      const neededChests = Math.min(roomSlots.length * 2, 16)
      const scannedCounts = [] // { blk, count }

      for (let i = 0; i < Math.min(oldChests.length, 30) && countChestsInInv() < neededChests; i++) {
        if (myToken !== getCancelToken() || !isBotConnected()) return false
        const blk = oldChests[i]
        const fresh = bot.blockAt(blk.position)
        if (!fresh || !(fresh.name === 'chest' || fresh.name === 'trapped_chest' || fresh.name === 'barrel')) continue
        const reached = await gotoNearPos(fresh.position, 2, 5000)
        if (!reached) continue
        let emptyNow = false
        try {
          const chest = await openChestClean(fresh, 4500)
          try {
            const items = chest.containerItems()
            const cap = typeof chest.inventoryStart === 'number' && chest.inventoryStart > 0 ? chest.inventoryStart : 27
            if (items.length === 0) {
              emptyNow = true
            } else {
              scannedCounts.push({ blk: fresh, count: items.length, capacity: cap })
              for (const it of items) {
                if (bot.inventory.emptySlotCount() <= 1) break
                if (it.name === 'chest' || it.name.endsWith('_log') || it.name.endsWith('_planks')) {
                  try { await chest.withdraw(it.type, null, Math.min(it.count, 32)); await sleep(65) } catch (_) {}
                }
              }
              if (chest.containerItems().length === 0) emptyNow = true
            }
          } finally {
            try { chest.close() } catch (_) {}
            await sleep(100)
          }
        } catch (_) {}
        if (emptyNow) {
          const broke = await breakEmptyOldChest(fresh)
          if (broke) brokenCount++
        }
      }

      // Convierte troncos a tablones y craftea los cofres que falten para armar TODOS los cofres dobles de una vez
      if (countChestsInInv() < neededChests) {
        const logs = bot.inventory.items().filter((i) => i.name.endsWith('_log'))
        for (const lg of logs) {
          const pDef = bot.registry.itemsByName[lg.name.replace('_log', '_planks')]
          if (!pDef) continue
          const recs = bot.recipesFor(pDef.id, null, 1, null)
          if (recs.length) {
            try { await bot.craft(recs[0], Math.min(lg.count, 16), null); await sleep(80) } catch (_) {}
          }
        }
        const chestDef = bot.registry.itemsByName.chest
        const table = bot.findBlock({ maxDistance: 18, matching: (b) => b && b.name === 'crafting_table' })
        if (chestDef && table) {
          await gotoNearPos(table.position, 2, 5000)
          const recs = bot.recipesFor(chestDef.id, null, 1, table)
          const wantCraft = Math.max(0, neededChests - countChestsInInv())
          if (recs.length && wantCraft > 0) {
            try { await bot.craft(recs[0], wantCraft, table); await sleep(140) } catch (_) {}
          }
        }
      }

      // 1b. Si todavía faltan cofres para armar los cofres dobles, SALE A TALAR MADERA AFUERA y los craftea
      const craftAllChestsFromInv = async () => {
        const logs = bot.inventory.items().filter((i) => i.name.endsWith('_log'))
        for (const lg of logs) {
          const pDef = bot.registry.itemsByName[lg.name.replace('_log', '_planks')]
          if (!pDef) continue
          const recs = bot.recipesFor(pDef.id, null, 1, null)
          if (recs.length) {
            try { await bot.craft(recs[0], Math.min(lg.count, 32), null); await sleep(80) } catch (_) {}
          }
        }
        const chestDef = bot.registry.itemsByName.chest
        let table = bot.findBlock({ maxDistance: 24, matching: (b) => b && b.name === 'crafting_table' })
        if (!table && bot.registry.itemsByName.crafting_table) {
          // Si no hay mesa cerca, craftea una y la coloca al lado
          const tRecs = bot.recipesFor(bot.registry.itemsByName.crafting_table.id, null, 1, null)
          if (tRecs.length) {
            try { await bot.craft(tRecs[0], 1, null); await sleep(100) } catch (_) {}
          }
          const tItem = bot.inventory.items().find((i) => i.name === 'crafting_table')
          if (tItem) {
            const p = bot.entity.position.floored().offset(1, 0, 0)
            const bel = bot.blockAt(p.offset(0, -1, 0))
            if (bot.blockAt(p)?.boundingBox === 'empty' && bel?.boundingBox === 'block') {
              try { await bot.equip(tItem, 'hand'); await bot.placeBlock(bel, new Vec3(0, 1, 0)); await sleep(140) } catch (_) {}
            }
          }
          table = bot.findBlock({ maxDistance: 12, matching: (b) => b && b.name === 'crafting_table' })
        }
        if (chestDef && table) {
          await gotoNearPos(table.position, 2, 6000)
          // Craftea de 1 en 1 para aprovechar TODOS los tipos de madera (oak, spruce, birch, etc.)
          for (let cTry = 0; cTry < 16 && countChestsInInv() < neededChests; cTry++) {
            const recs = bot.recipesFor(chestDef.id, null, 1, table)
            if (!recs.length) break
            try {
              await bot.craft(recs[0], 1, table)
              await sleep(100)
            } catch (_) {
              break
            }
          }
        }
      }

      if (countChestsInInv() < neededChests) {
        const missingChests = neededChests - countChestsInInv()
        const logsNeeded = Math.min(24, missingChests * 2)
        bot.chat(`Sin cofres suficientes. Talando ${logsNeeded} troncos para hacer ${missingChests} cofres...`)
        console.log(`[SalaCofres] Saliendo a talar ${logsNeeded} troncos para craftear ${missingChests} cofres...`)

        // Libera al menos 3 espacios tirando SOLO basura si el inventario está lleno (jamás herramientas)
        if (bot.inventory.emptySlotCount() < 3) {
          const safeJunk = new Set([
            'dirt', 'coarse_dirt', 'rooted_dirt', 'gravel', 'sand', 'red_sand',
            'diorite', 'andesite', 'granite', 'tuff', 'calcite', 'rotten_flesh',
            'flint', 'wheat_seeds', 'beetroot_seeds', 'feather', 'snowball',
            'cobblestone', 'cobbled_deepslate', 'netherrack'
          ])
          const toDrop = getDepositableInventoryItems()
            .filter((it) => !isProtectedToolOrGear(it.name) && safeJunk.has(it.name))
            .slice(0, 3)
          for (const d of toDrop) {
            if (bot.inventory.emptySlotCount() >= 3) break
            try { await bot.tossStack(d); await sleep(70) } catch (_) {}
          }
        }

        const logIds = ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log', 'pale_oak_log']
          .map((n) => bot.registry.blocksByName[n]?.id)
          .filter((id) => id !== undefined)

        const isInsideHouseBox = (p) => {
          if (!houseBounds || !p) return false
          return p.x >= houseBounds.minX - 1 && p.x <= houseBounds.maxX + 1 &&
            p.z >= houseBounds.minZ - 1 && p.z <= houseBounds.maxZ + 1 &&
            p.y >= houseBounds.minY - 1 && p.y <= houseBounds.maxY + 1
        }

        // Primero sale por la puerta principal de la casa para poder llegar sin trabarse a los árboles de afuera
        if (houseBounds) {
          const doorX = Math.floor((houseBounds.minX + houseBounds.maxX) / 2)
          await gotoNearPos(new Vec3(doorX, baseY, houseBounds.minZ - 3), 2, 7000)
        }

        let logsChopped = 0
        let treeFails = 0
        while (logsChopped < logsNeeded && treeFails < 6 && myToken === getCancelToken() && isBotConnected()) {
          const logPositions = bot.findBlocks({ matching: logIds, maxDistance: 64, count: 40 })
            .filter((p) => p && !isInsideHouseBox(p))
            .sort((a, b) => a.distanceTo(bot.entity.position) - b.distanceTo(bot.entity.position))
          if (!logPositions.length) break
          const basePos = logPositions[0]
          const reached = await gotoNearPos(basePos, 3, 12000)
          if (!reached) { treeFails++; continue }
          treeFails = 0
          if (typeof equipFromList === 'function') await equipFromList(AXE_PRIORITY)
          let cutHere = 0
          for (let dy = -1; dy <= 6 && logsChopped < logsNeeded; dy++) {
            if (myToken !== getCancelToken() || !isBotConnected()) break
            const p = basePos.offset(0, dy, 0)
            const b = bot.blockAt(p)
            if (!b || !logIds.includes(b.type) || !bot.canDigBlock(b)) continue
            try {
              await bot.lookAt(p.offset(0.5, 0.5, 0.5), true)
              await Promise.race([
                bot.dig(b, true),
                new Promise((_, reject) => setTimeout(() => { try { bot.stopDigging() } catch (_) {} reject(new Error('t')) }, 5000))
              ])
              logsChopped++
              cutHere++
              await sleep(70)
            } catch (_) {}
          }
          if (cutHere > 0) {
            await pickupDroppedItemsNear(basePos, 5)
          } else {
            treeFails++
          }
        }

        // Regresa a la casa y craftea los cofres con la madera recién talada
        if (houseBounds) {
          await gotoNearPos(new Vec3(Math.floor((houseBounds.minX + houseBounds.maxX) / 2), baseY, Math.floor((houseBounds.minZ + houseBounds.maxZ) / 2)), 3, 9000)
        }
        await craftAllChestsFromInv()
        console.log(`[SalaCofres] Tras talar (${logsChopped} troncos), cofres en inventario: ${countChestsInInv()}.`)
      }

      // 1c. Respaldo si no había árboles cerca: libera los 2 cofres viejos MÁS CHICOS moviendo sus pocos ítems
      // a otros cofres viejos con espacio libre -> los rompe vacíos y arranca el 1er cofre doble
      if (countChestsInInv() < 2) {
        if (scannedCounts.length < 2 && oldChests.length >= 2) {
          for (const oc of oldChests.slice(0, 12)) {
            if (!scannedCounts.some((s) => s.blk.position.equals(oc.position))) {
              scannedCounts.push({ blk: oc, count: 10, capacity: 27 })
            }
          }
        }
      }
      if (countChestsInInv() < 2 && scannedCounts.length >= 2) {
        scannedCounts.sort((a, b) => a.count - b.count)
        console.log(`[SalaCofres] Sin madera cerca; buscando cofre más chico entre ${scannedCounts.length} cofres (mín=${scannedCounts[0].count} ítems)...`)
        for (const small of scannedCounts) {
          if (countChestsInInv() >= 2 || myToken !== getCancelToken() || !isBotConnected()) break
          const freshSmall = bot.blockAt(small.blk.position)
          if (!freshSmall || !(freshSmall.name === 'chest' || freshSmall.name === 'trapped_chest')) continue
          const buffers = scannedCounts
            .filter((e) => !e.blk.position.equals(small.blk.position) && (e.capacity - e.count) >= 2)
            .sort((a, b) => (b.capacity - b.count) - (a.capacity - a.count))
            .slice(0, 8)
          if (!buffers.length) {
            console.log('[SalaCofres] Todos los demás cofres están llenos, no hay cofre puente con espacio.')
            break
          }

          // Asegura al menos 2 huecos libres en el inventario antes de vaciar el cofre chico
          if (bot.inventory.emptySlotCount() < 2) {
            const toPark = getDepositableInventoryItems().filter((it) => it.name !== 'chest').slice(0, 4)
            for (const bufE of buffers) {
              if (bot.inventory.emptySlotCount() >= 3) break
              if (!(await gotoNearPos(bufE.blk.position, 2, 5000))) continue
              try {
                const bc = await openChestClean(bufE.blk, 4500)
                try {
                  for (const tp of toPark) {
                    if (bot.inventory.emptySlotCount() >= 3) break
                    try { await bc.deposit(tp.type, tp.metadata ?? null, tp.count); await sleep(60) } catch (_) { break }
                  }
                } finally {
                  try { bc.close() } catch (_) {}
                  await sleep(100)
                }
              } catch (_) {}
            }
          }

          let emptied = false
          for (let p = 0; p < 10; p++) {
            if (!(await gotoNearPos(freshSmall.position, 2, 5000))) break
            const movedItems = []
            try {
              const c = await openChestClean(freshSmall, 4500)
              try {
                for (const it of c.containerItems()) {
                  if (bot.inventory.emptySlotCount() <= 0) break
                  try {
                    await c.withdraw(it.type, it.metadata ?? null, it.count)
                    movedItems.push({ type: it.type, metadata: it.metadata ?? null, count: it.count })
                    await sleep(60)
                  } catch (_) { break }
                }
                if (c.containerItems().length === 0) emptied = true
              } finally {
                try { c.close() } catch (_) {}
                await sleep(100)
              }
            } catch (_) { break }
            if (movedItems.length) {
              for (const bufE of buffers) {
                const leftToPark = movedItems.filter((mi) => bot.inventory.items().some((inv) => inv.type === mi.type))
                if (!leftToPark.length) break
                if (!(await gotoNearPos(bufE.blk.position, 2, 5000))) continue
                try {
                  const buf = await openChestClean(bufE.blk, 4500)
                  try {
                    for (const mi of leftToPark) {
                      try { await buf.deposit(mi.type, mi.metadata, mi.count); await sleep(60) } catch (_) { break }
                    }
                  } finally {
                    try { buf.close() } catch (_) {}
                    await sleep(100)
                  }
                } catch (_) {}
              }
            }
            if (emptied || !movedItems.length) break
          }
          if (emptied) {
            const broke = await breakEmptyOldChest(freshSmall)
            if (broke) brokenCount++
          }
        }
      }

      // 2. COLOCA PRIMERO LOS COFRES DOBLES ALINEADOS EN LA BARDA (incluso si solo trae 1 cofre, pone la 1ra mitad para destrabar y luego completa el doble)
      let builtDoubles = 0
      for (const slot of roomSlots) {
        if (myToken !== getCancelToken() || !isBotConnected()) return false
        if (countChestsInInv() < 1) break
        const left = await placeOneChestHalf(slot.pos, slot.backDir)
        if (!left) continue
        if (countChestsInInv() >= 1) {
          const right = await placeOneChestHalf(slot.pos2, slot.backDir)
          if (right) builtDoubles++
        }
      }
      console.log(`[SalaCofres] Cofres dobles listos en barda ${bestWall.name}: ${builtDoubles}.`)

      // Guarda lo que ya traiga el bot en los cofres dobles recién puestos
      await depositCarriedToRoom()

      // Si el inventario SIGUE casi lleno (ej. 25 stacks de cobblestone) porque aún no caben en la sala,
      // intenta depositar temporalmente algunos stacks en el primer cofre viejo con espacio para poder trabajar
      if (bot.inventory.emptySlotCount() <= 2 && oldChests.length > 0) {
        const tempItems = getDepositableInventoryItems().filter((i) => i.name !== 'chest' && i.name !== 'trapped_chest').slice(0, 8)
        if (tempItems.length > 0) {
          for (const tempBlk of oldChests.slice(0, 5)) {
            if (bot.inventory.emptySlotCount() >= 6) break
            const okWalk = await gotoNearPos(tempBlk.position, 2, 4000)
            if (!okWalk) continue
            try {
              const chest = await openChestClean(tempBlk, 4000)
              try {
                for (const ti of tempItems) {
                  if (bot.inventory.emptySlotCount() >= 6) break
                  try { await chest.deposit(ti.type, ti.metadata ?? null, ti.count); await sleep(60) } catch (_) { break }
                }
              } finally {
                try { chest.close() } catch (_) {}
                await sleep(100)
              }
            } catch (_) {}
          }
        }
      }

      const maxToProcess = Math.min(oldChests.length, 60)

      // Hasta 12 rondas completas y re-escaneo dinámico de bardas liberadas para vaciar y retirar TODOS los cofres viejos
      for (let round = 0; round < 12; round++) {
        let roundProgress = 0
        if (round > 0) {
          const rescanned = discoverWallSlots(true)
          if (rescanned.added > 0) {
            console.log(`[SalaCofres] Ronda ${round + 1}: descubiertos +${rescanned.added} espacios nuevos de cofre doble en bardas liberadas (total: ${roomSlots.length}).`)
          }
        }
        for (let i = 0; i < maxToProcess; i++) {
          if (myToken !== getCancelToken() || !isBotConnected()) return false
          const oldBlk = oldChests[i]
          const freshCheck = bot.blockAt(oldBlk.position)
          if (!freshCheck || !(freshCheck.name === 'chest' || freshCheck.name === 'trapped_chest' || freshCheck.name === 'barrel')) continue

          let isEmpty = false
          for (let pass = 0; pass < 8; pass++) {
            if (myToken !== getCancelToken() || !isBotConnected()) return false
            const reached = await gotoNearPos(freshCheck.position, 2, 6000)
            if (!reached) break

            let withdrewAny = false
            try {
              const chest = await openChestClean(freshCheck, 5000)
              try {
                const contents = chest.containerItems()
                if (!contents.length) {
                  isEmpty = true
                } else {
                  for (const item of contents) {
                    if (myToken !== getCancelToken() || !isBotConnected()) break
                    if (bot.inventory.emptySlotCount() <= 1) break
                    try {
                      await chest.withdraw(item.type, item.metadata ?? null, item.count)
                      withdrewAny = true
                      roundProgress++
                      await sleep(65)
                    } catch (_) {
                      break
                    }
                  }
                  if (chest.containerItems().length === 0) {
                    isEmpty = true
                  }
                }
              } finally {
                try { chest.close() } catch (_) {}
                await sleep(100)
              }
            } catch (_) {
              break
            }

            if (withdrewAny) {
              await depositCarriedToRoom()
            }
            if (isEmpty || !withdrewAny) break
          }

          // SOLO rompe el cofre viejo cuando quedó 100% VERIFICADO VACÍO (jamás tira loot al suelo)
          if (isEmpty) {
            const freshPos = freshCheck.position.clone()
            const broke = await breakEmptyOldChest(freshCheck)
            if (broke) {
              brokenCount++
              roundProgress++
              await pickupDroppedItemsNear(freshPos, 3)
              // Si recuperó cofres y todavía faltan cofres dobles en la barda, completa otro cofre doble de inmediato
              while (countChestsInInv() >= 2) {
                const nextEmptySlot = roomSlots.find((slot) => {
                  const b1 = bot.blockAt(slot.pos)
                  const b2 = bot.blockAt(slot.pos2)
                  return !(b1 && b2 && b1.name === 'chest' && b2.name === 'chest')
                })
                if (!nextEmptySlot) break
                const l = await placeOneChestHalf(nextEmptySlot.pos, nextEmptySlot.backDir)
                if (!l) break
                await placeOneChestHalf(nextEmptySlot.pos2, nextEmptySlot.backDir)
              }
              if (brokenCount % 3 === 0) {
                bot.chat(`Sala de cofres: ${brokenCount}/${maxToProcess} cofres viejos retirados.`)
              }
            }
          }
        }
        if (roundProgress === 0) break
      }

      // Deposita cualquier ítem sobrante (incluidos cofres extra) para dejar el inventario limpio solo con lo esencial
      await depositCarriedToRoom(true)

      // Pase final de clasificación estricta: si durante el arranque se guardó temporalmente algún ítem en otro cofre doble de la barda,
      // lo mueve ahora a su categoría exacta ahora que todos los cofres dobles están construidos
      if (brokenCount > 0 && myToken === getCancelToken() && isBotConnected()) {
        for (const slot of roomSlots) {
          if (myToken !== getCancelToken() || !isBotConnected()) break
          if (slot.cat === 'overflow') continue
          const blk = bot.blockAt(slot.pos)
          if (!blk || !(blk.name === 'chest' || blk.name === 'trapped_chest')) continue
          if (!(await gotoNearPos(blk.position, 2, 5000))) continue
          let pulledMisplaced = false
          try {
            const c = await openChestClean(blk, 4500)
            try {
              for (const it of c.containerItems()) {
                if (bot.inventory.emptySlotCount() <= 1) break
                const itemCat = getItemCategory(it.name, bot.registry)
                if (itemCat === slot.cat) continue
                // Solo lo saca si ya existe un cofre doble puesto para su categoría correcta
                const hasRightCatChest = roomSlots.some((rs) => rs.cat === itemCat && isChestPlacedAt(rs.pos))
                if (!hasRightCatChest) continue
                try {
                  await c.withdraw(it.type, it.metadata ?? null, it.count)
                  pulledMisplaced = true
                  await sleep(60)
                } catch (_) { break }
              }
            } finally {
              try { c.close() } catch (_) {}
              await sleep(100)
            }
          } catch (_) {}
          if (pulledMisplaced) {
            await depositCarriedToRoom()
          }
        }
      }

      if (myToken === getCancelToken() && isBotConnected()) {
        bot.chat(`Sala de cofres lista: ${brokenCount} cofres viejos retirados, ${movedStacks} stacks clasificados.`)
      }
      return true
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  return {
    getItemCategory,
    organizeChestsByCategory,
    getDepositableInventoryItems,
    isProtectedToolOrGear,
    depositInventorySmart,
    consolidateChestRoom
  }
}

module.exports = { createChestHelpers, getItemCategory }
