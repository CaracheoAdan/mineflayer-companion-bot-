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
    sortChestWindow, chestPosKey,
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
  function getDepositableInventoryItems() {
    const bot = getBot()
    const items = bot.inventory.items()
    const keepSlots = new Set()

    const pickBestSlot = (priorityList) => {
      for (const name of priorityList) {
        const found = items.find((i) => i.name === name && !keepSlots.has(i.slot))
        if (found) {
          keepSlots.add(found.slot)
          return
        }
      }
    }

    pickBestSlot(WEAPON_PRIORITY)
    pickBestSlot(PICKAXE_PRIORITY)
    pickBestSlot(AXE_PRIORITY)
    pickBestSlot(['netherite_shovel', 'diamond_shovel', 'iron_shovel', 'stone_shovel', 'golden_shovel', 'wooden_shovel'])
    pickBestSlot(['netherite_hoe', 'diamond_hoe', 'iron_hoe', 'stone_hoe', 'golden_hoe', 'wooden_hoe'])

    for (const exact of ['shield', 'totem_of_undying', 'bow', 'water_bucket']) {
      const found = items.find((i) => i.name === exact && !keepSlots.has(i.slot))
      if (found) keepSlots.add(found.slot)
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

  return {
    getItemCategory,
    organizeChestsByCategory,
    depositInventorySmart
  }
}

module.exports = { createChestHelpers, getItemCategory }
