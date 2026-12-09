const { Vec3 } = require('vec3')
const { goals } = require('mineflayer-pathfinder')
const { GoalNear, GoalBlock } = goals

const CRAFT_ALIASES = {
  antorcha: 'torch',
  antorchas: 'torch',
  'antorcha de redstone': 'redstone_torch',
  linterna: 'lantern',
  farol: 'lantern',
  fogata: 'campfire',
  mesa: 'crafting_table',
  'mesa de crafteo': 'crafting_table',
  'mesa de encantamientos': 'enchanting_table',
  'mesa de herreria': 'smithing_table',
  'mesa de cartografia': 'cartography_table',
  'mesa de flechas': 'fletching_table',
  horno: 'furnace',
  'alto horno': 'blast_furnace',
  ahumador: 'smoker',
  yunque: 'anvil',
  piedra_afiladora: 'grindstone',
  afiladora: 'grindstone',
  cortapiedras: 'stonecutter',
  telar: 'loom',
  compostador: 'composter',
  atril: 'lectern',
  soporte: 'brewing_stand',
  'soporte de pociones': 'brewing_stand',
  caldero: 'cauldron',
  cofre: 'chest',
  cofres: 'chest',
  'cofre de ender': 'ender_chest',
  barril: 'barrel',
  barriles: 'barrel',
  tolva: 'hopper',
  palos: 'stick',
  palo: 'stick',
  tablones: 'oak_planks',
  madera: 'oak_planks',
  pan: 'bread',
  pastel: 'cake',
  galleta: 'cookie',
  'manzana dorada': 'golden_apple',
  'zanahoria dorada': 'golden_carrot',
  escudo: 'shield',
  arco: 'bow',
  ballesta: 'crossbow',
  flechas: 'arrow',
  flecha: 'arrow',
  cohete: 'firework_rocket',
  cohetes: 'firework_rocket',
  cama: 'white_bed',
  puerta: 'oak_door',
  trampilla: 'oak_trapdoor',
  valla: 'oak_fence',
  escaleras: 'ladder',
  escalera: 'ladder',
  andamio: 'scaffolding',
  cubeta: 'bucket',
  balde: 'bucket',
  barco: 'oak_boat',
  bote: 'oak_boat',
  vagoneta: 'minecart',
  riel: 'rail',
  rieles: 'rail',
  cana: 'fishing_rod',
  'cana de pescar': 'fishing_rod',
  tijeras: 'shears',
  mechero: 'flint_and_steel',
  encendedor: 'flint_and_steel',
  brujula: 'compass',
  reloj: 'clock',
  catalejo: 'spyglass',
  rienda: 'lead',
  papel: 'paper',
  libro: 'book',
  estanteria: 'bookshelf',
  librero: 'bookshelf',
  mapa: 'map',
  cuadro: 'painting',
  marco: 'item_frame',
  cartel: 'oak_sign',
  letrero: 'oak_sign',
  cama_blanca: 'white_bed',
  tnt: 'tnt',
  piston: 'piston',
  'piston pegajoso': 'sticky_piston',
  observador: 'observer',
  repetidor: 'repeater',
  comparador: 'comparator',
  dispensador: 'dispenser',
  soltador: 'dropper',
  palanca: 'lever',
  'ojo de ender': 'ender_eye',
  'polvo de blaze': 'blaze_powder',
  'polvo de hueso': 'bone_meal',
  'bloque de hierro': 'iron_block',
  'bloque de oro': 'gold_block',
  'bloque de diamante': 'diamond_block',
  'bloque de carbon': 'coal_block',
  'bloque de cobre': 'copper_block',
  'bloque de redstone': 'redstone_block',
  'bloque de esmeralda': 'emerald_block',
  'bloque de lapislazuli': 'lapis_block',
  'lingote de hierro': 'iron_ingot',
  'lingote de oro': 'gold_ingot',
  'lingote de cobre': 'copper_ingot',
  'pico de madera': 'wooden_pickaxe',
  'pico de piedra': 'stone_pickaxe',
  'pico de hierro': 'iron_pickaxe',
  'pico de oro': 'golden_pickaxe',
  'pico de diamante': 'diamond_pickaxe',
  'espada de madera': 'wooden_sword',
  'espada de piedra': 'stone_sword',
  'espada de hierro': 'iron_sword',
  'espada de oro': 'golden_sword',
  'espada de diamante': 'diamond_sword',
  'hacha de madera': 'wooden_axe',
  'hacha de piedra': 'stone_axe',
  'hacha de hierro': 'iron_axe',
  'hacha de oro': 'golden_axe',
  'hacha de diamante': 'diamond_axe',
  'pala de madera': 'wooden_shovel',
  'pala de piedra': 'stone_shovel',
  'pala de hierro': 'iron_shovel',
  'pala de oro': 'golden_shovel',
  'pala de diamante': 'diamond_shovel',
  'azada de madera': 'wooden_hoe',
  'azada de piedra': 'stone_hoe',
  'azada de hierro': 'iron_hoe',
  'azada de oro': 'golden_hoe',
  'azada de diamante': 'diamond_hoe',
  'casco de cuero': 'leather_helmet',
  'casco de hierro': 'iron_helmet',
  'casco de oro': 'golden_helmet',
  'casco de diamante': 'diamond_helmet',
  'pechera de cuero': 'leather_chestplate',
  'pechera de hierro': 'iron_chestplate',
  'pechera de oro': 'golden_chestplate',
  'pechera de diamante': 'diamond_chestplate',
  'pantalon de cuero': 'leather_leggings',
  'pantalon de hierro': 'iron_leggings',
  'pantalon de oro': 'golden_leggings',
  'pantalon de diamante': 'diamond_leggings',
  'pantalones de cuero': 'leather_leggings',
  'pantalones de hierro': 'iron_leggings',
  'pantalones de oro': 'golden_leggings',
  'pantalones de diamante': 'diamond_leggings',
  'botas de cuero': 'leather_boots',
  'botas de hierro': 'iron_boots',
  'botas de oro': 'golden_boots',
  'botas de diamante': 'diamond_boots'
}

const ES_MATERIALS = {
  madera: 'wooden',
  piedra: 'stone',
  hierro: 'iron',
  oro: 'golden',
  diamante: 'diamond',
  cuero: 'leather',
  cobre: 'copper',
  netherite: 'netherite',
  roble: 'oak',
  abeto: 'spruce',
  abedul: 'birch',
  jungla: 'jungle',
  acacia: 'acacia',
  'roble oscuro': 'dark_oak',
  cerezo: 'cherry',
  manglar: 'mangrove',
  bambu: 'bamboo'
}

const ES_PIECES = {
  casco: 'helmet',
  yelmo: 'helmet',
  pechera: 'chestplate',
  peto: 'chestplate',
  coraza: 'chestplate',
  pantalon: 'leggings',
  pantalones: 'leggings',
  grebas: 'leggings',
  botas: 'boots',
  espada: 'sword',
  pico: 'pickaxe',
  hacha: 'axe',
  pala: 'shovel',
  azada: 'hoe',
  bloque: 'block',
  puerta: 'door',
  trampilla: 'trapdoor',
  valla: 'fence',
  escalera: 'stairs',
  escaleras: 'stairs',
  losa: 'slab',
  losas: 'slab',
  barco: 'boat',
  bote: 'boat',
  cartel: 'sign',
  letrero: 'sign',
  boton: 'button',
  placa: 'pressure_plate',
  tablones: 'planks'
}

const ARMOR_MATERIALS_ORDER = [
  { prefix: 'diamond', ingredient: 'diamond' },
  { prefix: 'iron', ingredient: 'iron_ingot' },
  { prefix: 'golden', ingredient: 'gold_ingot' },
  { prefix: 'leather', ingredient: 'leather' }
]

const TOOL_MATERIALS_ORDER = [
  { prefix: 'diamond', ingredient: 'diamond' },
  { prefix: 'iron', ingredient: 'iron_ingot' },
  { prefix: 'stone', ingredient: 'cobblestone' },
  { prefix: 'golden', ingredient: 'gold_ingot' },
  { prefix: 'wooden', ingredient: 'oak_planks' }
]

const PLACE_ALIASES = {
  antorcha: 'torch',
  antorchas: 'torch',
  mesa: 'crafting_table',
  'mesa de crafteo': 'crafting_table',
  horno: 'furnace',
  cofre: 'chest',
  barril: 'barrel',
  bloque: 'cobblestone',
  piedra: 'cobblestone',
  tierra: 'dirt'
}

const SMELTABLE_KEYWORDS = [
  'raw_iron', 'raw_gold', 'raw_copper', 'iron_ore', 'gold_ore', 'copper_ore',
  'deepslate_iron_ore', 'deepslate_gold_ore', 'deepslate_copper_ore',
  'beef', 'porkchop', 'mutton', 'chicken', 'rabbit', 'cod', 'salmon', 'potato',
  'sand', 'cobblestone', 'clay_ball', 'kelp', 'ancient_debris'
]

const FUEL_PRIORITY = [
  'coal', 'charcoal', 'coal_block', 'blaze_rod',
  'oak_planks', 'spruce_planks', 'birch_planks', 'jungle_planks', 'acacia_planks', 'dark_oak_planks',
  'oak_log', 'spruce_log', 'birch_log', 'stick'
]

const ITEM_SEARCH_ES = {
  comida: ['cooked_beef', 'cooked_porkchop', 'cooked_mutton', 'cooked_chicken', 'bread', 'golden_carrot', 'apple', 'baked_potato', 'cooked_salmon', 'cooked_cod', 'golden_apple'],
  carne: ['cooked_beef', 'cooked_porkchop', 'cooked_mutton', 'cooked_chicken', 'beef', 'porkchop', 'mutton', 'chicken'],
  pan: ['bread'],
  manzana: ['apple', 'golden_apple', 'enchanted_golden_apple'],
  flechas: ['arrow', 'spectral_arrow', 'tipped_arrow'],
  flecha: ['arrow', 'spectral_arrow', 'tipped_arrow'],
  antorchas: ['torch'],
  antorcha: ['torch'],
  madera: ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log', 'oak_planks', 'spruce_planks', 'birch_planks'],
  tronco: ['_log'],
  tablones: ['_planks'],
  piedra: ['cobblestone', 'stone', 'cobbled_deepslate', 'deepslate'],
  tierra: ['dirt', 'grass_block'],
  arena: ['sand', 'red_sand'],
  obsidiana: ['obsidian'],
  hierro: ['iron_ingot', 'raw_iron', 'iron_block', 'iron_nugget'],
  diamante: ['diamond', 'diamond_block'],
  diamantes: ['diamond', 'diamond_block'],
  netherite: ['netherite_ingot', 'netherite_scrap', 'ancient_debris'],
  esmeralda: ['emerald', 'emerald_block'],
  esmeraldas: ['emerald', 'emerald_block'],
  oro: ['gold_ingot', 'raw_gold', 'gold_block'],
  cobre: ['copper_ingot', 'raw_copper'],
  carbon: ['coal', 'charcoal', 'coal_block'],
  redstone: ['redstone', 'redstone_block'],
  lapislazuli: ['lapis_lazuli'],
  lapis: ['lapis_lazuli'],
  pico: ['netherite_pickaxe', 'diamond_pickaxe', 'iron_pickaxe', 'stone_pickaxe'],
  espada: ['netherite_sword', 'diamond_sword', 'iron_sword', 'stone_sword'],
  hacha: ['netherite_axe', 'diamond_axe', 'iron_axe', 'stone_axe'],
  pala: ['netherite_shovel', 'diamond_shovel', 'iron_shovel', 'stone_shovel'],
  armadura: ['_helmet', '_chestplate', '_leggings', '_boots'],
  casco: ['_helmet'],
  pechera: ['_chestplate'],
  pantalones: ['_leggings'],
  botas: ['_boots'],
  escudo: ['shield'],
  totem: ['totem_of_undying'],
  arco: ['bow'],
  ballesta: ['crossbow'],
  elitras: ['elytra'],
  cohetes: ['firework_rocket'],
  perla: ['ender_pearl'],
  perlas: ['ender_pearl'],
  ojo: ['ender_eye'],
  ojos: ['ender_eye'],
  cama: ['_bed'],
  cofre: ['chest', 'barrel'],
  horno: ['furnace'],
  mesa: ['crafting_table'],
  libro: ['book', 'enchanted_book'],
  libros: ['book', 'enchanted_book'],
  pocion: ['potion', 'splash_potion'],
  pociones: ['potion', 'splash_potion'],
  lana: ['_wool'],
  cuero: ['leather'],
  hilo: ['string'],
  polvora: ['gunpowder'],
  hueso: ['bone'],
  huesos: ['bone'],
  trigo: ['wheat'],
  semillas: ['wheat_seeds', 'melon_seeds', 'pumpkin_seeds', 'beetroot_seeds'],
  zanahoria: ['carrot', 'golden_carrot'],
  papa: ['potato', 'baked_potato'],
  cubeta: ['bucket', 'water_bucket', 'lava_bucket'],
  agua: ['water_bucket'],
  lava: ['lava_bucket'],
  tnt: ['tnt'],
  bloques: ['cobblestone', 'cobbled_deepslate', 'dirt', 'netherrack', 'end_stone', 'oak_planks', 'stone']
}

function createSurvivalHelpers(ctx) {
  const {
    getBot, getSafeMovements, stopCurrentTasks, getCancelToken,
    setMode, sleep, formatCoords, openContainerSafe, isBadChest,
    equipBestArmorAndOffhand, equipBestWeapon
  } = ctx

  function resolveItemName(query, aliasMap) {
    const bot = getBot()
    const clean = String(query || '').toLowerCase().trim()
    if (!clean) return null
    if (aliasMap[clean]) return aliasMap[clean]
    if (bot.registry?.itemsByName?.[clean]) return clean
    for (const [k, v] of Object.entries(aliasMap)) {
      if (clean.includes(k)) return v
    }
    if (bot.registry?.itemsByName) {
      const match = Object.keys(bot.registry.itemsByName).find((n) => n.includes(clean.replace(/\s+/g, '_')))
      if (match) return match
    }
    return null
  }

  async function placeSingleBlockNear(itemName, username) {
    const bot = getBot()
    const item = bot.inventory.items().find((i) => i.name === itemName || i.name.endsWith(`_${itemName}`))
    if (!item) {
      bot.chat(`No traigo ${itemName} en mi inventario vos.`)
      return null
    }

    const requester = username ? bot.players[username] : null
    const anchor = (requester && requester.entity ? requester.entity.position : bot.entity.position).floored()
    const botFeet = bot.entity.position.floored()

    for (let r = 1; r <= 3; r++) {
      for (let ox = -r; ox <= r; ox++) {
        for (let oz = -r; oz <= r; oz++) {
          if (Math.max(Math.abs(ox), Math.abs(oz)) !== r) continue
          for (const dy of [0, 1, -1]) {
            const targetPos = anchor.offset(ox, dy, oz)
            if (targetPos.equals(botFeet) || targetPos.equals(botFeet.offset(0, 1, 0))) continue
            const targetBlock = bot.blockAt(targetPos)
            const below = bot.blockAt(targetPos.offset(0, -1, 0))
            if (!targetBlock || targetBlock.boundingBox !== 'empty') continue
            if (!below || below.boundingBox !== 'block') continue

            try {
              if (bot.entity.position.distanceTo(targetPos) > 3.5) {
                bot.pathfinder.setMovements(getSafeMovements())
                await bot.pathfinder.goto(new GoalNear(targetPos.x, targetPos.y, targetPos.z, 2))
              }
              await bot.equip(item, 'hand')
              await bot.placeBlock(below, new Vec3(0, 1, 0))
              await sleep(150)
              const placed = bot.blockAt(targetPos)
              if (placed && placed.boundingBox !== 'empty' || (placed && placed.name.includes('torch'))) {
                return placed
              }
            } catch (_) {}
          }
        }
      }
    }
    return null
  }

  async function placeUtilityBlock(rawName, username) {
    const bot = getBot()
    const itemName = resolveItemName(rawName, PLACE_ALIASES)
    if (!itemName) {
      bot.chat(`No ubico qué bloque es "${rawName}". Prueba: antorcha, mesa, horno, cofre o cama.`)
      return false
    }
    stopCurrentTasks('idle')
    const myToken = getCancelToken()
    try {
      const placed = await placeSingleBlockNear(itemName, username)
      if (myToken !== getCancelToken()) return false
      if (placed) {
        bot.chat(`¡Listo vos! Puse ${itemName} en ${formatCoords(placed.position)}.`)
        return true
      }
      bot.chat(`No pude colocar ${itemName} por aquí (revisa si traigo el ítem y hay espacio).`)
      return false
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  function countInventoryItem(itemId) {
    const bot = getBot()
    return bot.inventory.items()
      .filter((i) => i.type === itemId)
      .reduce((acc, i) => acc + i.count, 0)
  }

  function resolveCraftTargetName(rawName) {
    const bot = getBot()
    const clean = String(rawName || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\b(que te falta|que te faltan|que falta|que faltan|por favor|porfa|vos|pue)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!clean) return null

    if (CRAFT_ALIASES[clean]) return CRAFT_ALIASES[clean]

    const asId = clean.replace(/\s+/g, '_')
    if (bot.registry?.itemsByName?.[asId]) return asId

    const compMatch = clean.match(/^([a-z_]+)\s+de\s+([a-z_ ]+)$/)
    if (compMatch) {
      const piece = ES_PIECES[compMatch[1].trim()]
      const mat = ES_MATERIALS[compMatch[2].trim()]
      if (piece && mat) {
        const candidate = `${mat}_${piece}`
        if (bot.registry?.itemsByName?.[candidate]) return candidate
      }
    }

    const pieceKey = ES_PIECES[clean]
    if (pieceKey && ['helmet', 'chestplate', 'leggings', 'boots'].includes(pieceKey)) {
      for (const m of ARMOR_MATERIALS_ORDER) {
        const ing = bot.registry.itemsByName[m.ingredient]
        if (ing && countInventoryItem(ing.id) > 0) return `${m.prefix}_${pieceKey}`
      }
      return `iron_${pieceKey}`
    }
    if (pieceKey && ['sword', 'pickaxe', 'axe', 'shovel', 'hoe'].includes(pieceKey)) {
      for (const m of TOOL_MATERIALS_ORDER) {
        const ing = bot.registry.itemsByName[m.ingredient]
        if (ing && countInventoryItem(ing.id) > 0) return `${m.prefix}_${pieceKey}`
      }
      return `iron_${pieceKey}`
    }

    return resolveItemName(clean, CRAFT_ALIASES)
  }

  async function makeRoomInInventoryFor(chest, keepNames = []) {
    const bot = getBot()
    if (!bot || bot.inventory.emptySlotCount() >= 2) return true
    const keepSet = new Set(keepNames)
    const isProtected = (name) => {
      if (!name || keepSet.has(name)) return true
      if (name.endsWith('_pickaxe') || name.endsWith('_axe') || name.endsWith('_sword') || name.endsWith('_shovel') || name.endsWith('_hoe')) return true
      if (name.endsWith('_helmet') || name.endsWith('_chestplate') || name.endsWith('_leggings') || name.endsWith('_boots')) return true
      if (['shield', 'totem_of_undying', 'elytra', 'water_bucket', 'torch', 'bow', 'crossbow', 'arrow', 'diamond', 'netherite_ingot', 'iron_ingot', 'golden_apple', 'enchanted_golden_apple'].includes(name)) return true
      if (bot.registry?.foodsByName?.[name] && !['rotten_flesh', 'spider_eye', 'pufferfish', 'poisonous_potato'].includes(name)) return true
      return false
    }
    const lowPriorityOrder = [
      'dirt', 'coarse_dirt', 'gravel', 'sand', 'diorite', 'andesite', 'granite', 'tuff', 'calcite',
      'rotten_flesh', 'spider_eye', 'flint', 'wheat_seeds', 'beetroot_seeds', 'feather', 'snowball',
      'netherrack', 'cobblestone', 'cobbled_deepslate', 'stone', 'deepslate'
    ]
    const invItems = bot.inventory.items().filter((i) => !isProtected(i.name))
    invItems.sort((a, b) => {
      const ia = lowPriorityOrder.indexOf(a.name)
      const ib = lowPriorityOrder.indexOf(b.name)
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib)
    })
    for (const sacrifice of invItems.slice(0, 2)) {
      if (bot.inventory.emptySlotCount() >= 2) break
      let freed = false
      if (chest && typeof chest.deposit === 'function') {
        try {
          await chest.deposit(sacrifice.type, sacrifice.metadata ?? null, sacrifice.count)
          freed = true
          await sleep(70)
        } catch (_) {}
      }
      if (!freed) {
        try {
          await bot.tossStack(sacrifice)
          await sleep(70)
        } catch (_) {}
      }
    }
    return bot.inventory.emptySlotCount() >= 1
  }

  async function pullItemFromNearbyChests(itemId, neededCount, myToken, chestBlockList) {
    const bot = getBot()
    if (neededCount <= 0 || !chestBlockList.length) return 0

    let pulled = 0
    for (const chestBlock of chestBlockList) {
      if (myToken !== getCancelToken() || pulled >= neededCount) break
      if (isBadChest && isBadChest(chestBlock.position)) continue
      try {
        const dist = bot.entity.position.distanceTo(chestBlock.position.offset(0.5, 0.5, 0.5))
        if (dist > 2.8) {
          bot.pathfinder.setMovements(getSafeMovements())
          try {
            await Promise.race([
              bot.pathfinder.goto(new GoalNear(chestBlock.position.x, chestBlock.position.y, chestBlock.position.z, 2)),
              new Promise((_, reject) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} reject(new Error('timeout')) }, 6500))
            ])
          } catch (_) {
            try {
              await Promise.race([
                bot.pathfinder.goto(new GoalNear(chestBlock.position.x, chestBlock.position.y, chestBlock.position.z, 3)),
                new Promise((_, reject) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} reject(new Error('timeout')) }, 4500))
              ])
            } catch (_) { continue }
          }
        }
        if (myToken !== getCancelToken()) break
        await bot.lookAt(chestBlock.position.offset(0.5, 0.5, 0.5), true)
        const chest = openContainerSafe
          ? await openContainerSafe(chestBlock, 5000)
          : await bot.openContainer(chestBlock)
        try {
          const matching = chest.containerItems().filter((i) => i.type === itemId)
          for (const item of matching) {
            if (pulled >= neededCount) break
            const take = Math.min(item.count, neededCount - pulled)
            if (take > 0) {
              await makeRoomInInventoryFor(chest, [item.name])
              await chest.withdraw(item.type, null, take)
              pulled += take
              await sleep(90)
            }
          }
        } finally {
          try { chest.close() } catch (_) {}
          await sleep(140)
        }
      } catch (_) {}
    }
    return pulled
  }

  function findAccessibleChestsForCrafting(maxDistance = 12) {
    const bot = getBot()
    if (!bot.registry?.blocksByName) return []
    const chestIds = ['chest', 'trapped_chest', 'barrel']
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)
    const positions = bot.findBlocks({ matching: chestIds, maxDistance: Math.max(maxDistance, 20), count: 80 })
    const botPos = bot.entity.position
    positions.sort((a, b) => botPos.distanceTo(a) - botPos.distanceTo(b))
    const unique = []
    for (const pos of positions) {
      if (Math.abs(pos.y - botPos.y) > 3) continue
      if (isBadChest && isBadChest(pos)) continue
      const b = bot.blockAt(pos)
      if (!b) continue
      const isDouble = unique.some((e) =>
        e.name === b.name && b.name.includes('chest') &&
        e.position.y === pos.y &&
        Math.abs(e.position.x - pos.x) + Math.abs(e.position.z - pos.z) === 1
      )
      if (!isDouble) unique.push(b)
    }
    return unique
  }

  async function ensureCraftingTableNearby(myToken, username, chestBlocks, visiting) {
    const bot = getBot()
    const tableId = bot.registry.blocksByName.crafting_table?.id
    if (tableId === undefined) return null

    const botY = bot.entity?.position ? bot.entity.position.y : 0
    let table = bot.findBlock({
      maxDistance: 16,
      matching: (b) => b && b.type === tableId && (!b.position || Math.abs(b.position.y - botY) <= 2)
    })
    if (!table && bot.inventory.items().some((i) => i.name === 'crafting_table')) {
      table = await placeSingleBlockNear('crafting_table', username)
    }
    if (!table) {
      const tableItemDef = bot.registry.itemsByName.crafting_table
      if (tableItemDef && !visiting.has(tableItemDef.id)) {
        const ok = await ensureCraftRecursive(tableItemDef.id, 1, myToken, username, chestBlocks, visiting, 1)
        if (ok) {
          table = await placeSingleBlockNear('crafting_table', username)
        }
      }
    }
    if (table) {
      let dist = bot.entity.position.distanceTo(table.position.offset(0.5, 0.5, 0.5))
      if (dist > 2.8) {
        bot.pathfinder.setMovements(getSafeMovements())
        try {
          await Promise.race([
            bot.pathfinder.goto(new GoalNear(table.position.x, table.position.y, table.position.z, 2)),
            new Promise((_, reject) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} reject(new Error('timeout')) }, 6500))
          ])
        } catch (_) {
          try {
            await Promise.race([
              bot.pathfinder.goto(new GoalNear(table.position.x, table.position.y, table.position.z, 3)),
              new Promise((_, reject) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} reject(new Error('timeout')) }, 4500))
            ])
          } catch (_) {}
        }
        dist = bot.entity.position.distanceTo(table.position.offset(0.5, 0.5, 0.5))
      }
      if (dist > 3.5) {
        console.log(`[Crafteo] No pude acercarme a la mesa en ${formatCoords(table.position)} (dist=${dist.toFixed(1)}), intentando poner una aquí...`)
        table = null
        if (bot.inventory.items().some((i) => i.name === 'crafting_table')) {
          table = await placeSingleBlockNear('crafting_table', username)
        } else {
          const tableItemDef = bot.registry.itemsByName.crafting_table
          if (tableItemDef && !visiting.has(tableItemDef.id)) {
            const ok = await ensureCraftRecursive(tableItemDef.id, 1, myToken, username, chestBlocks, visiting, 1)
            if (ok) table = await placeSingleBlockNear('crafting_table', username)
          }
        }
      } else {
        try { await bot.lookAt(table.position.offset(0.5, 0.5, 0.5), true) } catch (_) {}
      }
    }
    return table
  }

  async function ensureCraftRecursive(itemId, neededCount, myToken, username, chestBlocks, visiting, depth = 0) {
    const bot = getBot()
    if (myToken !== getCancelToken()) return false
    if (depth > 4) return false

    let have = countInventoryItem(itemId)
    if (have >= neededCount) return true

    if (depth > 0 && chestBlocks.length > 0) {
      await pullItemFromNearbyChests(itemId, neededCount - have, myToken, chestBlocks)
      have = countInventoryItem(itemId)
      if (have >= neededCount) return true
    }

    if (visiting.has(itemId)) return false
    visiting.add(itemId)

    try {
      const allRecipes = bot.recipesAll(itemId, null, true)
      if (!allRecipes || !allRecipes.length) return false

      const invNames = new Set(bot.inventory.items().map((i) => i.name))
      const scored = allRecipes.map((r) => {
        const ingredients = (r.delta || []).filter((d) => d.count < 0)
        let missingTypes = 0
        let totalMissing = 0
        let matchesWoodInInv = 0
        for (const ing of ingredients) {
          const cur = countInventoryItem(ing.id)
          const req = -ing.count
          if (cur < req) {
            missingTypes++
            totalMissing += (req - cur)
            const ingName = bot.registry.items[ing.id]?.name || ''
            if (ingName.endsWith('_planks')) {
              const woodPrefix = ingName.replace('_planks', '')
              if (invNames.has(`${woodPrefix}_log`) || invNames.has(`${woodPrefix}_stem`) || invNames.has(`${woodPrefix}_wood`)) {
                matchesWoodInInv++
              }
            }
          }
        }
        return { recipe: r, ingredients, missingTypes, totalMissing, matchesWoodInInv, requiresTable: Boolean(r.requiresTable) }
      })
      scored.sort((a, b) =>
        (a.missingTypes - b.missingTypes) ||
        (b.matchesWoodInInv - a.matchesWoodInInv) ||
        (a.totalMissing - b.totalMissing) ||
        (Number(a.requiresTable) - Number(b.requiresTable))
      )

      const maxCandidates = Math.min(scored.length, 24)
      for (let i = 0; i < maxCandidates; i++) {
        if (myToken !== getCancelToken()) return false
        const { recipe, ingredients, requiresTable } = scored[i]
        const outPerCraft = Math.max(1, recipe.result?.count || 1)
        const stillNeed = Math.max(0, neededCount - countInventoryItem(itemId))
        if (stillNeed === 0) return true
        const times = Math.ceil(stillNeed / outPerCraft)

        let allIngsReady = true
        for (const ing of ingredients) {
          const reqTotal = -ing.count * times
          const okIng = await ensureCraftRecursive(ing.id, reqTotal, myToken, username, chestBlocks, visiting, depth + 1)
          if (!okIng) {
            allIngsReady = false
            break
          }
        }
        if (!allIngsReady) continue

        let table = null
        if (requiresTable) {
          table = await ensureCraftingTableNearby(myToken, username, chestBlocks, visiting)
          if (!table) continue
        }

        const liveRecipes = bot.recipesFor(itemId, null, 1, table)
        if (!liveRecipes.length) continue

        const itemName = bot.registry.items[itemId]?.name || String(itemId)
        console.log(`[Crafteo] Crafteando ${times * outPerCraft}x ${itemName}${table ? ' (con mesa)' : ' (2x2)'}...`)
        await bot.craft(liveRecipes[0], times, table)
        await sleep(140)
        if (countInventoryItem(itemId) >= neededCount) return true
      }

      return countInventoryItem(itemId) >= neededCount
    } finally {
      visiting.delete(itemId)
    }
  }

  async function craftItem(rawName, count = 1, username = null, opts = {}) {
    const bot = getBot()
    if (!bot.registry?.itemsByName) return false
    const preserveTask = Boolean(opts && opts.preserveTask)

    let itemName = resolveCraftTargetName(rawName)
    if (itemName === 'oak_planks') {
      const log = bot.inventory.items().find((i) => i.name.endsWith('_log') || i.name.endsWith('_stem'))
      if (log) {
        const woodType = log.name.replace(/_(log|stem)$/, '')
        if (bot.registry.itemsByName[`${woodType}_planks`]) {
          itemName = `${woodType}_planks`
        }
      }
    }

    if (!itemName || !bot.registry.itemsByName[itemName]) {
      if (!preserveTask) {
        bot.chat(`No conozco el ítem "${rawName}" vos. Puedes decirme su nombre en español o inglés (ej. "pantalon de hierro", "yunque", "blast_furnace").`)
      }
      return false
    }

    const itemDef = bot.registry.itemsByName[itemName]
    const times = Math.max(1, Math.min(Number(count) || 1, 64))
    if (!preserveTask) {
      stopCurrentTasks('idle')
    }
    const myToken = getCancelToken()

    try {
      console.log(`[Crafteo] Solicitud: ${times}x ${itemName}${preserveTask ? ' (en segundo plano)' : ''}`)
      const chestBlocks = findAccessibleChestsForCrafting(12)
      const beforeCount = countInventoryItem(itemDef.id)
      const targetTotal = beforeCount + times
      const visiting = new Set()

      const ok = await ensureCraftRecursive(itemDef.id, targetTotal, myToken, username, chestBlocks, visiting, 0)
      if (myToken !== getCancelToken()) return false

      if (ok) {
        const craftedQty = Math.max(1, countInventoryItem(itemDef.id) - beforeCount)
        bot.chat(`Crafteé ${craftedQty}x ${itemName}.`)
        if (equipBestArmorAndOffhand && /_(helmet|chestplate|leggings|boots)$/.test(itemName)) {
          await equipBestArmorAndOffhand()
        }
        if (equipBestWeapon && /_(sword|axe)$/.test(itemName)) {
          await equipBestWeapon()
        }
        return true
      }

      if (!preserveTask) {
        bot.chat(`Me faltan materiales en mi inventario y cofres cercanos para craftear ${itemName}.`)
      }
      return false
    } catch (err) {
      if (!preserveTask) {
        bot.chat(`No pude craftear ${itemName}: ${err.message}`)
      }
      return false
    } finally {
      if (!preserveTask && myToken === getCancelToken()) setMode('guard')
    }
  }

  async function craftMissingArmor(username = null, opts = {}) {
    const bot = getBot()
    if (!bot.registry?.itemsByName) return false
    const preserveTask = Boolean(opts && opts.preserveTask)

    const armorChecks = [
      { slotIndex: 5, suffix: 'helmet', label: 'casco' },
      { slotIndex: 6, suffix: 'chestplate', label: 'pechera' },
      { slotIndex: 7, suffix: 'leggings', label: 'pantalones' },
      { slotIndex: 8, suffix: 'boots', label: 'botas' }
    ]

    const missing = armorChecks.filter((a) => !bot.inventory.slots[a.slotIndex])
    if (!missing.length) {
      if (!preserveTask) bot.chat('¡Ya traigo armadura completa puesta!')
      return true
    }

    if (!preserveTask) {
      stopCurrentTasks('idle')
    }
    const myToken = getCancelToken()
    if (!preserveTask) {
      bot.chat(`Me falta: ${missing.map((m) => m.label).join(', ')}. Voy a buscar materiales y craftearlo...`)
    } else {
      console.log(`[Auto-Armadura] Me falta: ${missing.map((m) => m.label).join(', ')}. Crafteando en segundo plano...`)
    }

    const craftedNames = []
    try {
      const chestBlocks = findAccessibleChestsForCrafting(16)
      for (const piece of missing) {
        if (myToken !== getCancelToken()) return false
        let made = false
        for (const mat of ARMOR_MATERIALS_ORDER) {
          const itemName = `${mat.prefix}_${piece.suffix}`
          const def = bot.registry.itemsByName[itemName]
          if (!def) continue
          const before = countInventoryItem(def.id)
          const ok = await ensureCraftRecursive(def.id, before + 1, myToken, username, chestBlocks, new Set(), 0)
          if (ok) {
            craftedNames.push(itemName)
            made = true
            break
          }
        }
        if (!made) {
          console.log(`[Crafteo] No alcancé materiales para ${piece.label}`)
        }
      }

      if (equipBestArmorAndOffhand) await equipBestArmorAndOffhand()

      if (myToken === getCancelToken()) {
        if (craftedNames.length > 0) {
          bot.chat(`Crafteé y me equipé armadura: ${craftedNames.join(', ')}.`)
        } else if (!preserveTask) {
          bot.chat('No encontré suficientes diamantes, hierro, oro o cuero (ni en cofres cercanos) para craftear la armadura que me falta.')
        }
      }
      return craftedNames.length > 0
    } finally {
      if (!preserveTask && myToken === getCancelToken()) setMode('guard')
    }
  }

  async function smeltInNearestFurnace(filterKeyword = null, opts = {}) {
    const bot = getBot()
    if (!bot.registry?.blocksByName) return false
    const preserveTask = Boolean(opts && opts.preserveTask)

    const furnaceIds = ['furnace', 'blast_furnace', 'smoker']
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)

    let furnaceBlock = bot.findBlock({ matching: furnaceIds, maxDistance: 16 })
    if (!furnaceBlock && bot.inventory.items().some((i) => i.name === 'furnace')) {
      furnaceBlock = await placeSingleBlockNear('furnace', null)
    }
    if (!furnaceBlock) {
      if (!preserveTask) bot.chat('No veo ningún horno cerca (en 16 bloques) ni traigo uno en el inventario.')
      return false
    }

    if (!preserveTask) stopCurrentTasks('idle')
    const myToken = getCancelToken()

    try {
      bot.pathfinder.setMovements(getSafeMovements())
      await bot.pathfinder.goto(new GoalNear(furnaceBlock.position.x, furnaceBlock.position.y, furnaceBlock.position.z, 2))
      if (myToken !== getCancelToken()) return false

      await bot.lookAt(furnaceBlock.position.offset(0.5, 0.5, 0.5), true)
      const furnace = await bot.openFurnace(furnaceBlock)

      try {
        let collected = null
        if (furnace.outputItem()) {
          collected = furnace.outputItem().name
          await furnace.takeOutput()
        }

        const items = bot.inventory.items()
        const inputItem = items.find((i) => {
          if (filterKeyword) {
            const norm = filterKeyword.toLowerCase()
            if (norm === 'hierro') return i.name.includes('iron')
            if (norm === 'oro') return i.name.includes('gold')
            if (norm === 'comida' || norm === 'carne') return ['beef', 'porkchop', 'mutton', 'chicken', 'rabbit', 'cod', 'salmon', 'potato'].includes(i.name)
            return i.name.includes(norm)
          }
          return SMELTABLE_KEYWORDS.includes(i.name)
        })

        const fuelItem = FUEL_PRIORITY.map((n) => items.find((i) => i.name === n)).find(Boolean)

        let putInput = false
        let putFuel = false

        if (fuelItem && !furnace.fuelItem()) {
          await furnace.putFuel(fuelItem.type, null, Math.min(fuelItem.count, 16))
          putFuel = true
        }
        if (inputItem && !furnace.inputItem()) {
          await furnace.putInput(inputItem.type, null, inputItem.count)
          putInput = true
        }

        const msgs = []
        if (collected) msgs.push(`saqué ${collected}`)
        if (putInput) msgs.push(`metí ${inputItem.count}x ${inputItem.name}`)
        if (putFuel) msgs.push(`puse combustible (${fuelItem.name})`)

        if (msgs.length) {
          bot.chat(`¡Horno listo vos! ${msgs.join(', ')}.`)
        } else {
          bot.chat('Revisé el horno, pero no tenía qué meter o ya estaba ocupado.')
        }
        return true
      } finally {
        furnace.close()
      }
    } catch (err) {
      bot.chat(`No pude usar el horno: ${err.message}`)
      return false
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  async function fetchItemFromChests(rawQuery, username, maxDistance = 12) {
    const bot = getBot()
    if (!bot.registry?.blocksByName) return false

    const q = String(rawQuery || '').toLowerCase().trim()
    const targetNames = ITEM_SEARCH_ES[q] || [q.replace(/\s+/g, '_')]

    const chestIds = ['chest', 'trapped_chest', 'barrel']
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)

    const botPos = bot.entity.position
    const positions = bot.findBlocks({ matching: chestIds, maxDistance: Math.max(maxDistance, 20), count: 80 })
      .filter((pos) => Math.abs(pos.y - botPos.y) <= 3 && (!isBadChest || !isBadChest(pos)))
      .sort((a, b) => botPos.distanceTo(a) - botPos.distanceTo(b))

    if (!positions.length) {
      bot.chat(`No veo cofres accesibles cerca para buscar "${q}".`)
      return false
    }

    stopCurrentTasks('idle')
    const myToken = getCancelToken()
    bot.chat(`Voy a buscar "${q}" en los cofres cercanos vos...`)

    try {
      let grabbed = null
      for (const pos of positions) {
        if (myToken !== getCancelToken()) return false
        if (!bot || !bot._client || bot._client.state !== 'play') return false
        if (isBadChest && isBadChest(pos)) continue

        const chestBlock = bot.blockAt(pos)
        if (!chestBlock) continue

        try {
          bot.pathfinder.setMovements(getSafeMovements())
          await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 2))
          if (myToken !== getCancelToken()) return false

          await bot.lookAt(pos.offset(0.5, 0.5, 0.5), true)
          const chest = openContainerSafe
            ? await openContainerSafe(chestBlock, 6000)
            : await bot.openContainer(chestBlock)
          try {
            const isFoodQuery = /\b(comida|alimento|food|comer|pan|carne)\b/i.test(q)
            const found = chest.containerItems().find((it) => {
              if (isFoodQuery && bot.registry?.foodsByName?.[it.name] && !['rotten_flesh', 'spider_eye', 'pufferfish', 'poisonous_potato'].includes(it.name)) {
                return true
              }
              return targetNames.some((t) => it.name === t || it.name.includes(t))
            })
            if (found) {
              const qty = Math.min(found.count, 32)
              await makeRoomInInventoryFor(chest, [found.name])
              await chest.withdraw(found.type, null, qty)
              grabbed = { name: found.name, count: qty }
              break
            }
          } finally {
            try { chest.close() } catch (_) {}
          }
        } catch (_) {}
      }

      if (!grabbed) {
        bot.chat(`Revisé los cofres pero no encontré "${q}" vos.`)
        return false
      }

      const player = username ? bot.players[username] : null
      if (player && player.entity) {
        bot.pathfinder.setMovements(getSafeMovements())
        await bot.pathfinder.goto(new GoalNear(player.entity.position.x, player.entity.position.y, player.entity.position.z, 2))
        await bot.lookAt(player.entity.position.offset(0, 1.4, 0), true)
        const invItem = bot.inventory.items().find((i) => i.name === grabbed.name)
        if (invItem) {
          await bot.toss(invItem.type, null, Math.min(invItem.count, grabbed.count))
        }
        bot.chat(`¡Aquí tenés pue ${username}! Te traje ${grabbed.count}x ${grabbed.name}.`)
      } else {
        bot.chat(`Encontré ${grabbed.count}x ${grabbed.name} y ya lo traigo en mi inventario.`)
      }
      return true
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  async function equipFromNearbyChests(kind = 'all', maxDistance = 12) {
    const bot = getBot()
    if (!bot.registry?.blocksByName) return false

    const chestIds = ['chest', 'trapped_chest', 'barrel']
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)

    const botPos = bot.entity.position
    const positions = bot.findBlocks({ matching: chestIds, maxDistance: Math.max(maxDistance, 20), count: 80 })
      .filter((pos) => Math.abs(pos.y - botPos.y) <= 3 && (!isBadChest || !isBadChest(pos)))
      .sort((a, b) => botPos.distanceTo(a) - botPos.distanceTo(b))

    if (!positions.length) {
      bot.chat('No veo cofres accesibles cerca para buscar equipo vos.')
      return false
    }

    stopCurrentTasks('idle')
    const myToken = getCancelToken()
    bot.chat('¡Ahorita pue! Voy a revisar los cofres para buscar armadura y equipo...')

    const wantedSuffixes = kind === 'armor'
      ? ['_helmet', '_chestplate', '_leggings', '_boots', 'turtle_helmet']
      : ['_helmet', '_chestplate', '_leggings', '_boots', 'turtle_helmet', '_sword', 'shield', 'totem_of_undying', 'bow']

    let took = 0
    try {
      for (const pos of positions) {
        if (myToken !== getCancelToken()) return false
        if (!bot || !bot._client || bot._client.state !== 'play') return false
        if (isBadChest && isBadChest(pos)) continue

        const chestBlock = bot.blockAt(pos)
        if (!chestBlock) continue

        try {
          bot.pathfinder.setMovements(getSafeMovements())
          await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 2))
          if (myToken !== getCancelToken()) return false

          await bot.lookAt(pos.offset(0.5, 0.5, 0.5), true)
          const chest = openContainerSafe
            ? await openContainerSafe(chestBlock, 6000)
            : await bot.openContainer(chestBlock)
          try {
            const gear = chest.containerItems().filter((it) =>
              wantedSuffixes.some((s) => it.name === s || it.name.endsWith(s))
            )
            for (const item of gear) {
              if (myToken !== getCancelToken()) break
              try {
                await makeRoomInInventoryFor(chest, [item.name])
                await chest.withdraw(item.type, null, 1)
                took++
              } catch (_) {}
            }
          } finally {
            try { chest.close() } catch (_) {}
          }
        } catch (_) {}
      }

      if (equipBestArmorAndOffhand) await equipBestArmorAndOffhand()
      if (equipBestWeapon) await equipBestWeapon()

      if (myToken === getCancelToken()) {
        bot.chat(took > 0
          ? `¡Chulo vos! Saqué ${took} pieza(s) de equipo de los cofres y ya me las puse.`
          : 'Revisé los cofres pero no encontré armadura o equipo disponible, ya me equipé lo mejor que traía.')
      }
      return took > 0
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  let lastAutoTorchAt = 0
  async function tryAutoPlaceTorch() {
    const bot = getBot()
    if (!bot.entity || !bot.entity.onGround) return
    const now = Date.now()
    if (now - lastAutoTorchAt < 5000) return

    const torch = bot.inventory.items().find((i) => i.name === 'torch')
    if (!torch) return

    const feet = bot.entity.position.floored()
    const blockAtFeet = bot.blockAt(feet)
    const below = bot.blockAt(feet.offset(0, -1, 0))
    if (!blockAtFeet || !below || below.boundingBox !== 'block') return

    const light = typeof blockAtFeet.light === 'number' ? blockAtFeet.light : 15
    if (light > 4) return

    const torchId = bot.registry?.blocksByName?.torch?.id
    if (torchId !== undefined && bot.findBlock({ matching: torchId, maxDistance: 6 })) return

    lastAutoTorchAt = now
    try {
      await bot.equip(torch, 'hand')
      await bot.placeBlock(below, new Vec3(0, 1, 0))
    } catch (_) {}
  }

  async function enchantGearAtNearestTable(opts = {}) {
    const bot = getBot()
    if (!bot || !bot.registry?.blocksByName?.enchanting_table) return false
    const preserveTask = Boolean(opts && opts.preserveTask)
    const tableId = bot.registry.blocksByName.enchanting_table.id
    const tableBlock = bot.findBlock({ matching: tableId, maxDistance: 16 })
    if (!tableBlock) {
      if (!preserveTask) bot.chat('No veo ninguna mesa de encantamientos en 16 bloques.')
      return false
    }

    const lapis = bot.inventory.items().find((i) => i.name === 'lapis_lazuli')
    if (!lapis || lapis.count < 1) {
      bot.chat('Necesito lapislázuli en mi inventario para encantar vos.')
      return false
    }

    const xpLevel = bot.experience?.level || 0
    if (xpLevel < 1) {
      bot.chat('No tengo niveles de experiencia (XP) para encantar todavía vos.')
      return false
    }

    const enchantablePriorities = [
      'netherite_pickaxe', 'diamond_pickaxe', 'iron_pickaxe',
      'netherite_sword', 'diamond_sword', 'iron_sword',
      'diamond_chestplate', 'diamond_leggings', 'diamond_helmet', 'diamond_boots',
      'iron_chestplate', 'iron_leggings', 'iron_helmet', 'iron_boots', 'bow'
    ]

    const targetItem = enchantablePriorities
      .map((n) => bot.inventory.items().find((i) => i.name === n && (!Array.isArray(i.enchants) || i.enchants.length === 0)))
      .find(Boolean)

    if (!targetItem) {
      if (!preserveTask) bot.chat('No traigo herramientas o armadura sin encantar en mi inventario (quítame la que quieras encantar o dámela).')
      return false
    }

    if (!preserveTask) stopCurrentTasks('idle')
    const myToken = getCancelToken()
    try {
      bot.pathfinder.setMovements(getSafeMovements())
      await bot.pathfinder.goto(new GoalNear(tableBlock.position.x, tableBlock.position.y, tableBlock.position.z, 2))
      if (myToken !== getCancelToken()) return false

      const table = await bot.openEnchantmentTable(tableBlock)
      try {
        await table.putTargetItem(targetItem)
        const freshLapis = bot.inventory.items().find((i) => i.name === 'lapis_lazuli')
        if (freshLapis) await table.putLapis(freshLapis)
        await sleep(500)

        let chosenIdx = -1
        for (let idx = 2; idx >= 0; idx--) {
          const opt = table.enchantments?.[idx]
          if (opt && opt.level > 0 && opt.level <= xpLevel) {
            chosenIdx = idx
            break
          }
        }

        if (chosenIdx === -1) {
          bot.chat(`Mis niveles (${xpLevel}) no alcanzan para las opciones de la mesa vos.`)
          await table.takeTargetItem()
          return false
        }

        await table.enchant(chosenIdx)
        await sleep(300)
        await table.takeTargetItem()
        bot.chat(`¡Chulo vos! Encanté mi ${targetItem.name} en la mesa de encantamientos (nivel ${table.enchantments[chosenIdx].level}).`)
        console.log(`[Encantamientos] Encantado ${targetItem.name} en opción ${chosenIdx + 1}`)
        return true
      } finally {
        try { table.close() } catch (_) {}
      }
    } catch (err) {
      bot.chat(`No pude encantar ${targetItem.name}: ${err.message}`)
      return false
    } finally {
      if (!preserveTask && myToken === getCancelToken()) setMode('guard')
    }
  }

  return {
    placeUtilityBlock,
    placeSingleBlockNear,
    craftItem,
    craftItemUniversal: craftItem,
    craftMissingArmor,
    smeltInNearestFurnace,
    fetchItemFromChests,
    equipFromNearbyChests,
    tryAutoPlaceTorch,
    enchantGearAtNearestTable
  }
}

module.exports = { createSurvivalHelpers }
