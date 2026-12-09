const fs = require('fs')
const path = require('path')
const mineflayer = require('mineflayer')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')
const { Vec3 } = require('vec3')
const waypoints = require('./lib/waypoints')
const memory = require('./lib/memory')
const { startDashboardServer, pushLog } = require('./lib/dashboard')
const { createSurvivalHelpers } = require('./lib/survival')
const { createGatheringHelpers } = require('./lib/gathering')
const { createChestHelpers } = require('./lib/chests')
const { createBuilderHelpers } = require('./lib/builder')
const { createMinerHelpers } = require('./lib/miner')
const { createAiBrain } = require('./lib/ai-brain')
const { createLearner } = require('./lib/learner')
const { createAiBuilder } = require('./lib/ai-builder')
const schematics = require('./lib/schematics')

const { GoalFollow, GoalNear, GoalBlock } = goals

const envPath = path.join(__dirname, '.env')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx > 0) {
      const k = trimmed.slice(0, idx).trim()
      const v = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
      if (!process.env[k]) process.env[k] = v
    }
  }
}

const BOT_CONFIG = {
  host: process.env.BOT_HOST || '127.0.0.1',
  port: Number(process.env.BOT_PORT) || 25568,
  username: process.env.BOT_USERNAME || 'Gemini',
  auth: process.env.BOT_AUTH || 'offline',
  version: process.env.BOT_VERSION === 'auto' ? false : (process.env.BOT_VERSION || '1.21.11'),
  physicsEnabled: true,
  checkTimeoutInterval: 60000,
  hideErrors: true
}

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || ''
const BOT_PERSONALITY = String(process.env.BOT_PERSONALITY || 'amigable').toLowerCase()
const DISCORD_WEBHOOK = String(process.env.DISCORD_WEBHOOK || '').trim()

function sendBotDiscordAlert(title, description) {
  if (!/^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\//i.test(DISCORD_WEBHOOK)) return
  try {
    fetch(DISCORD_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: BOT_CONFIG.username || 'Gemini Bot',
        embeds: [{ title: String(title), description: String(description), color: 0x22c55e, timestamp: new Date().toISOString() }]
      })
    }).catch(() => {})
  } catch (_) {}
}
const ALLOWED_PLAYERS = new Set(
  String(process.env.ALLOWED_PLAYERS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
)
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-3.8-flash']
const chatHistory = []
let lastAiReplyAt = 0

const DEFEND_RADIUS = 24
const FOLLOW_DISTANCE = 3
const ATTACK_RANGE = 3.3
const BOW_MIN_RANGE = 6
const BOW_MAX_RANGE = 22
const ATTACK_COOLDOWN_MS = 580
const MAIN_LOOP_MS = 320

const NON_COMBAT_ENTITY_NAMES = new Set([
  'item', 'item_frame', 'glow_item_frame', 'experience_orb', 'arrow', 'spectral_arrow',
  'trident', 'boat', 'chest_boat', 'minecart', 'armor_stand', 'painting', 'leash_knot',
  'falling_block', 'tnt', 'end_crystal', 'area_effect_cloud', 'firework_rocket',
  'ender_pearl', 'snowball', 'egg', 'potion', 'fishing_bobber', 'lightning_bolt',
  'text_display', 'block_display', 'item_display', 'interaction', 'marker',
  'iron_golem', 'copper_golem', 'snow_golem', 'villager', 'wandering_trader',
  'wolf', 'cat', 'ocelot', 'parrot', 'horse', 'skeleton_horse', 'zombie_horse', 'donkey', 'mule', 'llama',
  'trader_llama', 'camel', 'allay', 'axolotl', 'sniffer', 'armadillo', 'happy_ghast', 'bat'
])

const HOSTILE_MOB_NAMES = new Set([
  'zombie', 'zombie_villager', 'husk', 'drowned',
  'skeleton', 'stray', 'bogged', 'wither_skeleton',
  'creeper', 'spider', 'cave_spider', 'witch',
  'slime', 'magma_cube', 'phantom', 'silverfish', 'endermite',
  'shulker', 'blaze', 'ghast', 'hoglin', 'zoglin', 'piglin_brute',
  'pillager', 'vindicator', 'evoker', 'vex', 'ravager', 'breeze', 'warden'
])

const WEAPON_PRIORITY = [
  'netherite_sword', 'diamond_sword', 'iron_sword', 'stone_sword', 'golden_sword', 'wooden_sword',
  'netherite_axe', 'diamond_axe', 'iron_axe', 'stone_axe', 'golden_axe', 'wooden_axe'
]

const PICKAXE_PRIORITY = [
  'netherite_pickaxe', 'diamond_pickaxe', 'iron_pickaxe', 'stone_pickaxe', 'golden_pickaxe', 'wooden_pickaxe'
]

const AXE_PRIORITY = [
  'netherite_axe', 'diamond_axe', 'iron_axe', 'stone_axe', 'golden_axe', 'wooden_axe'
]

const ARMOR_SLOTS = [
  { slot: 'head', suffixes: ['_helmet', 'turtle_helmet'] },
  { slot: 'torso', suffixes: ['_chestplate'] },
  { slot: 'legs', suffixes: ['_leggings'] },
  { slot: 'feet', suffixes: ['_boots'] }
]
const ARMOR_MATERIAL_RANK = ['netherite', 'diamond', 'iron', 'chainmail', 'golden', 'leather', 'turtle']

const BRIDGE_BLOCKS = [
  'cobblestone', 'cobbled_deepslate', 'end_stone', 'dirt', 'netherrack',
  'stone', 'andesite', 'diorite', 'granite', 'oak_planks', 'spruce_planks',
  'birch_planks', 'purpur_block', 'sandstone', 'deepslate'
]

const SCAN_RADIUS = 128
const HIGH_PRIORITY_BLOCKS = ['dragon_wall_head', 'dragon_head', 'brewing_stand']
const HIGH_PRIORITY_ENTITIES = ['item_frame']
const MEDIUM_PRIORITY_BLOCKS = ['purpur_block', 'purpur_pillar', 'end_rod']
const MEDIUM_PRIORITY_ENTITIES = ['shulker']

const SEARCH_PRESETS = {
  diamante: ['diamond_ore', 'deepslate_diamond_ore'],
  hierro: ['iron_ore', 'deepslate_iron_ore'],
  oro: ['gold_ore', 'deepslate_gold_ore', 'nether_gold_ore'],
  carbon: ['coal_ore', 'deepslate_coal_ore'],
  cobre: ['copper_ore', 'deepslate_copper_ore'],
  redstone: ['redstone_ore', 'deepslate_redstone_ore'],
  lapislazuli: ['lapis_ore', 'deepslate_lapis_ore'],
  esmeralda: ['emerald_ore', 'deepslate_emerald_ore'],
  cuarzo: ['nether_quartz_ore'],
  obsidiana: ['obsidian'],
  piedra: ['stone', 'deepslate'],
  madera: ['oak_log', 'spruce_log', 'birch_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log', 'pale_oak_log'],
  netherite: ['ancient_debris'],
  escombros: ['ancient_debris'],
  cofre: ['chest', 'trapped_chest', 'barrel'],
  spawner: ['spawner'],
  portal: ['nether_portal', 'end_portal', 'end_portal_frame']
}

const DIRECTIONS = {
  norte: new Vec3(0, 0, -1),
  sur: new Vec3(0, 0, 1),
  este: new Vec3(1, 0, 0),
  oeste: new Vec3(-1, 0, 0)
}

const CROPS_MATURE = {
  wheat: { maxAge: 7, seed: 'wheat_seeds' },
  carrots: { maxAge: 7, seed: 'carrot' },
  potatoes: { maxAge: 7, seed: 'potato' },
  beetroots: { maxAge: 3, seed: 'beetroot_seeds' },
  nether_wart: { maxAge: 3, seed: 'nether_wart' }
}

let bot = null
let isShuttingDown = false
let reconnectTimer = null
const MOVEMENT_PACKETS = new Set(['position', 'position_look', 'look', 'flying'])

let safeMovements = null
let digMovements = null
let tickEndInterval = null
let mainInterval = null
let spawnResumeTimer = null
let spawnRoleTimer = null
let lastParseErrorLogAt = 0
let suppressedParseErrors = 0

function isBotConnected() {
  return Boolean(bot && bot.entity && bot._client && !bot._client.ended && bot._client.state === 'play')
}

let currentMode = 'guard'
let isDefendEnabled = true
let attackAllMobs = true
let autoTorchEnabled = true
let onlyRespondWhenAddressed = true // Solo obedece/responde si lo llaman ("gemini ...", "bot ...", "!...") o desde PanelWeb
let isLooting = false
let followTargetName = null
let duelPlayerName = null
let pvpAllOthersOwner = null
let forcedMobTargetName = null
let currentEnemyId = null
let lastAttackAt = 0
let isBusyAction = false // comer, disparar arco, minar un bloque, pescar, etc.
let taskCancelToken = 0
let pendingResumeMine = null
let activeUserTask = null
const commandQueue = []
let isProcessingQueue = false

let sweepTimer = null
let sweepVisited = new Set()

const aiBrain = createAiBrain({ apiKey: GEMINI_API_KEY, models: GEMINI_MODELS })
const aiBuilder = createAiBuilder({ apiKey: GEMINI_API_KEY, models: GEMINI_MODELS })
const BOT_ROLE = String(process.env.BOT_ROLE || '').trim().toLowerCase()
const learner = createLearner({
  memory,
  getBot: () => bot,
  askGeminiReflection: (prompt) => aiBrain.reflectLesson(prompt)
})

function normalizeText(str) {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

function formatCoords(pos) {
  return `X: ${Math.floor(pos.x)}, Y: ${Math.floor(pos.y)}, Z: ${Math.floor(pos.z)}`
}

function formatTpCoords(pos) {
  return `${Math.floor(pos.x)} ${Math.floor(pos.y)} ${Math.floor(pos.z)}`
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isWalkableDoorBlock(block) {
  if (!block || !block.name) return false
  const n = block.name.toLowerCase()
  return (n.endsWith('_door') && n !== 'iron_door') || n.endsWith('_fence_gate')
}

function createMovements(canDig = false) {
  const movements = new Movements(bot)
  movements.canDig = canDig
  movements.allow1by1towers = false
  movements.allowParkour = false
  movements.allowSprinting = true
  movements.maxDropDown = 3
  movements.canOpenDoors = false
  movements.scafoldingBlocks = []

  const origGetBlock = movements.getBlock.bind(movements)
  movements.getBlock = (pos, dx, dy, dz) => {
    const b = origGetBlock(pos, dx, dy, dz)
    if (b && isWalkableDoorBlock(b)) {
      b.safe = true
      b.physical = false
      b.height = pos ? pos.y + dy : dy
    }
    return b
  }

  return movements
}

let lastDoorOpenAt = 0
let lastMoveCheckPos = null
let lastMoveProgressAt = Date.now()
let lastUnstuckAt = 0

async function tryAutoOpenNearbyDoor(forceCheck = false) {
  if (!bot || !bot.entity || !bot.registry) return false
  if (bot.currentWindow) return false
  const now = Date.now()
  if (!forceCheck && now - lastDoorOpenAt < 450) return false

  if (!forceCheck && (!bot.pathfinder || !bot.pathfinder.isMoving())) return false

  const doorBlock = bot.findBlock({
    maxDistance: 3.0,
    matching: (b) => {
      if (!isWalkableDoorBlock(b)) return false
      const props = b.getProperties ? b.getProperties() : {}
      if (props.open === true || props.open === 'true') return false
      if (props.half === 'upper') return false
      return true
    }
  })

  if (!doorBlock) return false
  lastDoorOpenAt = now
  const doorPos = doorBlock.position.clone()
  try {
    await bot.lookAt(doorPos.offset(0.5, 0.5, 0.5), true)
    await bot.activateBlock(doorBlock)
    console.log(`[Puertas] Abrí ${doorBlock.name} en ${formatCoords(doorPos)}`)
    setTimeout(async () => {
      try {
        if (!bot || !bot.entity || bot.currentWindow) return
        if (bot.entity.position.distanceTo(doorPos.offset(0.5, 0.5, 0.5)) < 1.4) return
        const freshDoor = bot.blockAt(doorPos)
        if (!freshDoor || !isWalkableDoorBlock(freshDoor)) return
        const props = freshDoor.getProperties ? freshDoor.getProperties() : {}
        if (props.open === true || props.open === 'true') {
          await bot.activateBlock(freshDoor)
          console.log(`[Puertas] Cerré ${freshDoor.name} en ${formatCoords(doorPos)}`)
        }
      } catch (_) {}
    }, 1600)
    return true
  } catch (_) {
    return false
  }
}

let lastWaterExtinguishAt = 0
async function tryExtinguishFireWithWater() {
  if (!bot || !bot.entity || !bot.entity.onGround || isBusyAction || bot.currentWindow) return
  if (!bot.entity.isOnFire && !bot.entity.onFire) return
  if (bot.game && String(bot.game.dimension).includes('nether')) return
  const now = Date.now()
  if (now - lastWaterExtinguishAt < 4000) return

  const waterBucket = bot.inventory.items().find((i) => i.name === 'water_bucket')
  if (!waterBucket) return
  const below = bot.blockAt(bot.entity.position.floored().offset(0, -1, 0))
  if (!below || below.boundingBox !== 'block') return

  lastWaterExtinguishAt = now
  isBusyAction = true
  try {
    await bot.equip(waterBucket, 'hand')
    await bot.lookAt(bot.entity.position.floored().offset(0.5, 0, 0.5), true)
    await bot.activateItem()
    console.log('[Supervivencia] Me apagué el fuego con cubeta de agua.')
    await sleep(450)
    const emptyBucket = bot.inventory.items().find((i) => i.name === 'bucket')
    if (emptyBucket) {
      await bot.equip(emptyBucket, 'hand')
      await bot.lookAt(bot.entity.position.floored().offset(0.5, 0, 0.5), true)
      await bot.activateItem()
    }
  } catch (_) {
  } finally {
    isBusyAction = false
  }
}

let lastPotionDrinkAt = 0
async function tryEmergencyTotemAndPotion() {
  if (!bot || !bot.entity || !bot.inventory) return

  if (bot.health <= 10) {
    const offhand = bot.inventory.slots[45]
    if (!offhand || offhand.name !== 'totem_of_undying') {
      const totem = bot.inventory.items().find((i) => i.name === 'totem_of_undying')
      if (totem) {
        try {
          await bot.equip(totem, 'off-hand')
          console.log('[Supervivencia] ¡Equipé tótem de inmortalidad en mano secundaria!')
        } catch (_) {}
      }
    }
  }

  const now = Date.now()
  if (isBusyAction || bot.currentWindow || now - lastPotionDrinkAt < 8000) return
  const needsPotion = bot.health <= 10 || bot.entity.isOnFire || bot.entity.onFire
  if (!needsPotion) return

  const potion = bot.inventory.items().find((i) => i.name === 'potion')
  if (!potion) return

  lastPotionDrinkAt = now
  isBusyAction = true
  try {
    await bot.equip(potion, 'hand')
    await Promise.race([
      bot.consume(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('potion_timeout')), 3200))
    ])
    console.log(`[Supervivencia] Tomé una poción de emergencia (vida: ${Math.round(bot.health)})`)
  } catch (_) {
    try { bot.deactivateItem() } catch (_) {}
  } finally {
    isBusyAction = false
  }
}

async function processCommandQueue() {
  if (isProcessingQueue) return
  isProcessingQueue = true
  try {
    while (commandQueue.length > 0 && bot && bot._client && bot._client.state === 'play') {
      const next = commandQueue.shift()
      if (!next || !next.command) continue
      console.log(`[Cola] Ejecutando misión (${commandQueue.length} restantes): "${next.command}"`)
      try {
        await handleChatMessage(next.sender || 'PanelWeb', next.command, true)
      } catch (err) {
        console.log(`[Cola] Error en "${next.command}": ${err.message}`)
      }
      await sleep(800)
    }
  } finally {
    isProcessingQueue = false
  }
}

function hasMendingEnchant(item) {
  if (!item) return false
  try {
    const enchs = Array.isArray(item.enchants) ? item.enchants : []
    if (enchs.some((e) => String(e.name || '').toLowerCase().includes('mending'))) return true
    const comp = item.components?.find?.((c) => c.type === 'enchantments')
    if (comp && comp.data && JSON.stringify(comp.data).toLowerCase().includes('mending')) return true
  } catch (_) {}
  return false
}

let lastMendingCheckAt = 0
async function tryMaintainMendingGear() {
  if (!bot || !bot.entity || currentMode !== 'guard' || currentEnemyId !== null || isBusyAction || bot.currentWindow) return
  const now = Date.now()
  if (now - lastMendingCheckAt < 5000) return
  lastMendingCheckAt = now

  const damagedMending = bot.inventory.items().find((item) => {
    if (!hasMendingEnchant(item)) return false
    const info = getItemDurabilityInfo(item)
    return info && info.pct <= 30
  })
  if (!damagedMending) return

  const xpOrb = bot.nearestEntity((e) =>
    e && e.position && (e.type === 'orb' || (e.name || '').toLowerCase().includes('experience_orb')) &&
    bot.entity.position.distanceTo(e.position) <= 12
  )
  if (!xpOrb) return

  const info = getItemDurabilityInfo(damagedMending)
  console.log(`[Mending] Equipando ${damagedMending.name} (${info?.pct}%) para reparar con orbes de XP cercanas...`)
  try {
    await bot.equip(damagedMending, 'hand')
    bot.pathfinder.setMovements(safeMovements)
    await bot.pathfinder.goto(new GoalNear(xpOrb.position.x, xpOrb.position.y, xpOrb.position.z, 1))
  } catch (_) {}
}

let lastSelfDefendAt = 0
async function defendImmediateSelfThreat() {
  if (!bot || !bot.entity || isBusyAction || bot.currentWindow) return
  if (currentMode === 'guard' || currentMode === 'mine') return
  const now = Date.now()
  if (now - lastSelfDefendAt < 500) return

  const botPos = bot.entity.position
  let threat = null
  let bestDist = 5.8
  for (const e of Object.values(bot.entities)) {
    if (!e || !e.position || e === bot.entity) continue
    const n = (e.name || '').toLowerCase()
    if (!HOSTILE_MOB_NAMES.has(n)) continue
    if (Math.abs(e.position.y - botPos.y) > 3) continue
    const d = botPos.distanceTo(e.position)
    if (d < bestDist) {
      bestDist = d
      threat = e
    }
  }
  if (!threat) return

  lastSelfDefendAt = now
  const tName = (threat.name || '').toLowerCase()
  console.log(`[Defensa] ¡${tName} atacándome mientras hago "${currentMode}" (${bestDist.toFixed(1)}m)! Defendiéndome...`)
  if (bot.health <= 15) await tryEatIfNeeded(true)
  await equipBestWeapon()

  if (tName === 'creeper' && bestDist <= 4.5) {
    const away = botPos.minus(threat.position)
    const len = Math.hypot(away.x, away.z) || 1
    const retreat = botPos.offset((away.x / len) * 5, 0, (away.z / len) * 5).floored()
    bot.pathfinder.setMovements(safeMovements)
    bot.pathfinder.setGoal(new GoalNear(retreat.x, retreat.y, retreat.z, 1), true)
    if (bot.inventory.slots[45]?.name === 'shield') {
      try { bot.activateItem(true) } catch (_) {}
      setTimeout(() => { try { if (bot) bot.deactivateItem() } catch (_) {} }, 600)
    }
    return
  }

  try {
    await bot.lookAt(threat.position.offset(0, threat.height ? threat.height * 0.7 : 1, 0), true)
    if (bestDist <= 3.6) {
      bot.attack(threat)
    }
  } catch (_) {}
}

let lastBootstrapAt = 0
async function autoBootstrapFreshBot() {
  if (!bot || !bot.entity || !bot.registry?.itemsByName) return
  if (activeUserTask) return

  if (Date.now() - lastBootstrapAt < 300000) return

  const homeWp = waypoints.getWaypoint('casa')
  const dimNow = bot.game ? String(bot.game.dimension) : 'overworld'
  if (homeWp && (!homeWp.dimension || homeWp.dimension === dimNow)) {
    const distHome = bot.entity.position.distanceTo(new Vec3(homeWp.x, homeWp.y, homeWp.z))
    if (distHome > 28 && distHome <= 220) {
      console.log(`[Bootstrap] ${bot.username} apareció a ${Math.round(distHome)}m de casa (${homeWp.x}, ${homeWp.y}, ${homeWp.z}), viajando hacia la base primero...`)
      await goToCoords(homeWp.x, homeWp.y, homeWp.z, 'casa')
      if (!isConnectedNow()) return
    } else if (distHome > 220) {
      console.log(`[Bootstrap] Waypoint "casa" está a ${Math.round(distHome)}m (>220m, parece otro mundo); omitiendo viaje a base vieja.`)
    }
  }

  const inv = () => bot.inventory.items()
  const hasStoneOrBetterPick = inv().some((i) => ['stone_pickaxe', 'iron_pickaxe', 'diamond_pickaxe', 'netherite_pickaxe'].includes(i.name))
  const hasIronOrBetterPick = inv().some((i) => ['iron_pickaxe', 'diamond_pickaxe', 'netherite_pickaxe'].includes(i.name))
  const foodCount = inv()
    .filter((i) => Boolean(bot.registry?.foodsByName?.[i.name]) && !['rotten_flesh', 'spider_eye', 'pufferfish', 'poisonous_potato'].includes(i.name))
    .reduce((a, b) => a + b.count, 0)

  const chestIds = ['chest', 'trapped_chest', 'barrel']
    .map((n) => bot.registry.blocksByName?.[n]?.id)
    .filter((id) => id !== undefined)
  const rawChestPositions = bot.findBlocks({ matching: chestIds, maxDistance: 24, count: 80 })

  if (rawChestPositions.length > 0) {
    if (hasIronOrBetterPick && (foodCount >= 1 || bot.food >= 14)) {
      lastBootstrapAt = Date.now()
      return
    }
  } else {
    if (hasStoneOrBetterPick && (foodCount >= 2 || bot.food >= 14)) {
      lastBootstrapAt = Date.now()
      return
    }
  }

  lastBootstrapAt = Date.now()

  // ===== MODO MUNDO NUEVO DESDE CERO (SIN COFRES) =====
  if (rawChestPositions.length === 0) {
    console.log(`[Bootstrap] Mundo nuevo sin cofres: iniciando supervivencia desde cero (madera -> piedra -> herramientas -> comida)...`)
    bot.chat('Mundo nuevo desde cero: talando madera y fabricando mis primeras herramientas...')

    await ensurePickaxeAtAllCosts(1).catch(() => false)
    if (!isBotConnected()) return

    const countCobble = () => inv().filter((i) => i.name === 'cobblestone' || i.name === 'cobbled_deepslate').reduce((a, b) => a + b.count, 0)
    const needSword = !inv().some((i) => i.name.endsWith('_sword'))
    const needAxe = !inv().some((i) => i.name.endsWith('_axe'))
    const needFurnace = !inv().some((i) => i.name === 'furnace')
    if ((needSword || needAxe || needFurnace) && countCobble() < 13 && getBestPickaxeTierNow() >= 0) {
      await startMiningTask('piedra', SEARCH_PRESETS.piedra, 14, { preserveToken: true }).catch(() => {})
    }
    if (!isBotConnected()) return
    if (!inv().some((i) => i.name.endsWith('_sword'))) {
      await survival.craftItem('stone_sword', 1, null, { preserveTask: true }).catch(() => {})
    }
    if (!inv().some((i) => i.name.endsWith('_axe'))) {
      await survival.craftItem('stone_axe', 1, null, { preserveTask: true }).catch(() => {})
    }
    if (!inv().some((i) => i.name === 'furnace') && countCobble() >= 8) {
      await survival.craftItem('furnace', 1, null, { preserveTask: true }).catch(() => {})
    }

    const foodNow = inv()
      .filter((i) => Boolean(bot.registry?.foodsByName?.[i.name]) && !['rotten_flesh', 'spider_eye', 'pufferfish', 'poisonous_potato'].includes(i.name))
      .reduce((a, b) => a + b.count, 0)
    if (foodNow < 3 && isBotConnected()) {
      await gathering.startHuntFoodTask(3).catch(() => {})
    }

    await equipBestArmorAndOffhand()
    await equipBestWeapon()
    console.log(`[Bootstrap] ¡${bot.username} listo desde cero con herramientas básicas y comida!`)
    bot.chat('¡Listo desde cero! Ya hice mis herramientas básicas y conseguí recursos.')
    return
  }

  console.log(`[Bootstrap] ${bot.username} revisando cofres de la base (pico hierro+=${hasIronOrBetterPick}, comida=${foodCount})...`)
  bot.chat('Preparando pico de hierro y comida...')

  const chestPositions = []
  const seenDouble = new Set()
  for (const p of rawChestPositions) {
    const key = `${p.x},${p.y},${p.z}`
    if (seenDouble.has(key)) continue
    chestPositions.push(p)
    seenDouble.add(key)
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nb = bot.blockAt(p.offset(dx, 0, dz))
      if (nb && (nb.name === 'chest' || nb.name === 'trapped_chest')) {
        seenDouble.add(`${p.x + dx},${p.y},${p.z + dz}`)
      }
    }
  }
  const wantNames = new Set([
    'iron_block', 'iron_ingot', 'diamond', 'oak_log', 'spruce_log', 'birch_log',
    'oak_planks', 'spruce_planks', 'birch_planks', 'stick', 'coal', 'torch',
    'cooked_beef', 'cooked_porkchop', 'cooked_chicken', 'cooked_mutton', 'bread', 'golden_carrot', 'apple', 'baked_potato',
    'iron_pickaxe', 'diamond_pickaxe', 'iron_sword', 'diamond_sword', 'iron_axe', 'iron_shovel', 'shield', 'water_bucket',
    'iron_helmet', 'iron_chestplate', 'iron_leggings', 'iron_boots'
  ])

  const scanStart = Date.now()
  for (const pos of chestPositions) {
    if (!isConnectedNow()) return
    if (Date.now() - scanStart > 18000) break
    if (isBadChest(pos)) continue
    const blk = bot.blockAt(pos)
    if (!blk) continue
    try {
      if (bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5)) > 3.2) {
        bot.pathfinder.setMovements(safeMovements)
        await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 2))
      }
      const chest = await openContainerSafe(blk, 4500)
      try {
        for (const item of chest.containerItems()) {
          if (bot.inventory.emptySlotCount() <= 4) break
          if (!wantNames.has(item.name)) continue
          const take = item.name === 'iron_block' ? Math.min(item.count, 5)
            : item.name === 'iron_ingot' ? Math.min(item.count, 40)
              : item.name.endsWith('_log') ? Math.min(item.count, 16)
                : item.name.endsWith('_planks') ? Math.min(item.count, 32)
                  : bot.registry.foodsByName?.[item.name] ? Math.min(item.count, 24)
                    : Math.min(item.count, 1)
          if (take > 0) {
            if (bot.inventory.emptySlotCount() === 0) {
              const expendable = bot.inventory.items().find((i) =>
                ['dirt', 'gravel', 'diorite', 'andesite', 'granite', 'tuff', 'rotten_flesh', 'flint', 'wheat_seeds', 'cobblestone', 'cobbled_deepslate'].includes(i.name)
              )
              if (expendable) {
                try { await chest.deposit(expendable.type, expendable.metadata ?? null, expendable.count); await sleep(60) } catch (_) {
                  try { await bot.tossStack(expendable); await sleep(60) } catch (__) {}
                }
              }
            }
            try { await chest.withdraw(item.type, null, take); await sleep(80) } catch (_) {}
          }
        }
      } finally {
        try { chest.close() } catch (_) {}
      }
    } catch (_) {}
    const ironTotal = inv().filter((i) => i.name === 'iron_ingot').reduce((a, b) => a + b.count, 0) +
      inv().filter((i) => i.name === 'iron_block').reduce((a, b) => a + b.count * 9, 0)
    if (ironTotal >= 36 && inv().some((i) => i.name.endsWith('_log') || i.name.endsWith('_planks'))) break
  }

  const ironBlocks = inv().filter((i) => i.name === 'iron_block')
  if (ironBlocks.length && bot.registry.itemsByName?.iron_ingot) {
    const ingotId = bot.registry.itemsByName.iron_ingot.id
    const recs = bot.recipesFor(ingotId, null, 1, null)
    const blockRec = recs.find((r) => r.delta?.some((d) => d.count === 9) || r.inShape?.flat?.().some((c) => c && c.id === bot.registry.itemsByName.iron_block.id)) || recs[0]
    if (blockRec) {
      const qty = Math.min(4, ironBlocks.reduce((s, i) => s + i.count, 0))
      try {
        await bot.craft(blockRec, qty, null)
        await sleep(120)
        console.log(`[Bootstrap] Convertidos ${qty} bloque(s) de hierro en ${qty * 9} lingotes.`)
      } catch (_) {}
    }
  }

  const ironIngotsNow = inv().filter((i) => i.name === 'iron_ingot').reduce((a, b) => a + b.count, 0)
  if (!inv().some((i) => ['iron_pickaxe', 'diamond_pickaxe', 'netherite_pickaxe'].includes(i.name))) {
    if (ironIngotsNow >= 3) {
      await survival.craftItem('iron_pickaxe', 1, null, { preserveTask: true }).catch(() => {})
    } else if (getBestPickaxeTierNow() < 0) {
      await ensurePickaxeAtAllCosts(1).catch(() => false)
    }
  }
  await equipBestArmorAndOffhand()
  await equipBestWeapon()
  console.log(`[Bootstrap] ¡${bot.username} listo con lo que tiene, pasando a trabajar!`)
}

let isRecoveringFromDeath = false

async function resumeActiveTaskAfterSpawn(justDied) {
  if (!isBotConnected()) return

  if (!justDied) {
    await autoBootstrapFreshBot().catch(() => {})
  }

  if (justDied) {
    isRecoveringFromDeath = true
    try {
      const deathWp = waypoints.getWaypoint('ultima_muerte')
      const dim = bot.game ? String(bot.game.dimension) : 'overworld'
      if (deathWp && (!deathWp.dimension || deathWp.dimension === dim)) {
        const deathVec = new Vec3(deathWp.x, deathWp.y, deathWp.z)
        const dist = bot.entity.position.distanceTo(deathVec)
        if (ALLOW_TP || dist <= 80) {
          console.log(`[Supervivencia] Recuperando loot de muerte en X:${deathWp.x} Y:${deathWp.y} Z:${deathWp.z} (${Math.round(dist)}m)...`)
          bot.chat('Reviví. Haciendo TP a mi loot...')
          try {
            let tpOk = false
            if (ALLOW_TP) {
              tpOk = await teleportTo(deathWp.x, deathWp.y, deathWp.z)
              if (!tpOk) {
                await sleep(350)
                tpOk = await teleportTo(deathWp.x, deathWp.y, deathWp.z)
              }
            }
            if (!tpOk && dist <= 80) {
              bot.pathfinder.setMovements(safeMovements)
              await bot.pathfinder.goto(new GoalNear(deathWp.x, deathWp.y, deathWp.z, 2))
            }
            await sleep(500)

            for (let sweep = 0; sweep < 24; sweep++) {
              if (!bot || !bot.entity || !bot._client || bot._client.state !== 'play') break
              if (bot.health <= 8) break
              const cur = bot.entity.position
              const drops = Object.values(bot.entities)
                .filter((e) => e && (e.name === 'item' || e.displayName === 'Item') && e.position && e.position.distanceTo(deathVec) <= 12)
                .sort((a, b) => cur.distanceTo(a.position) - cur.distanceTo(b.position))
              if (!drops.length) break
              const drop = drops[0]
              if (cur.distanceTo(drop.position) > 1.8) {
                if (ALLOW_TP) {
                  await teleportTo(drop.position.x, drop.position.y, drop.position.z)
                } else {
                  try {
                    bot.pathfinder.setMovements(safeMovements)
                    await bot.pathfinder.goto(new GoalNear(drop.position.x, drop.position.y, drop.position.z, 1))
                  } catch (_) {}
                }
              }
              await sleep(160)
            }

            await equipBestArmorAndOffhand()
            await equipBestWeapon()

            if (ALLOW_TP) {
              const safeSpot = getEmergencySafeSpot(true)
              if (safeSpot) {
                await teleportTo(safeSpot.x, safeSpot.y, safeSpot.z)
                await sleep(300)
              }
            }
            await tryEatIfNeeded(true)
            const hasPendingBuild = Boolean(builder.loadActiveBuild() || (activeUserTask && activeUserTask.kind === 'build'))
            bot.chat(hasPendingBuild ? 'Loot recuperado y en lugar seguro. Continuando con la obra...' : 'Loot recuperado y a salvo.')
          } catch (_) {}
        }
      }
    } finally {
      isRecoveringFromDeath = false
    }
  }

  if (!isBotConnected()) return
  await ensureArmorAlways({ force: true, allowChests: true, allowCraft: true }).catch(() => false)

  if (pendingResumeMine) {
    const resume = { ...pendingResumeMine }
    console.log(`[Retomar] Retomando minería automática de ${resume.label}...`)
    startMiningTask(resume.label, resume.blockNames, resume.maxCount).catch(() => {})
    return
  }

  const dimNow = bot.game ? String(bot.game.dimension) : 'overworld'
  const savedBuild = builder.loadActiveBuild()
  if (savedBuild && savedBuild.origin && (!savedBuild.dimension || savedBuild.dimension === dimNow)) {
    const distToBuild = bot.entity.position.distanceTo(new Vec3(savedBuild.origin.x, savedBuild.origin.y, savedBuild.origin.z))
    if (distToBuild > 220) {
      console.log(`[Retomar] Obra guardada (${savedBuild.type}) está a ${Math.round(distToBuild)}m (>220m, parece otro mundo). Omitiendo auto-reanudación.`)
      buildPausedByUser = true
    } else if (!builder.getBuildProgress().active) {
      console.log(`[Retomar] Reanudando obra exacta en disco (${savedBuild.type} de ${savedBuild.chosenBlock} en X:${savedBuild.origin.x} Y:${savedBuild.origin.y} Z:${savedBuild.origin.z})...`)
      activeUserTask = {
        kind: 'build',
        params: {
          type: savedBuild.type,
          material: savedBuild.material,
          username: savedBuild.username,
          resumeOrigin: savedBuild.origin,
          chosenBlock: savedBuild.chosenBlock,
          width: savedBuild.width,
          length: savedBuild.length,
          height: savedBuild.height
        },
        label: `construir ${savedBuild.type} de ${savedBuild.material}`
      }
      builder.resumeSavedBuild()
        .then(() => {
          if (!wasDeadBeforeSpawn && !builder.loadActiveBuild() && activeUserTask && activeUserTask.kind === 'build') {
            activeUserTask = null
          }
        })
        .catch(() => {})
      return
    }
  }

  if (activeUserTask) {
    const task = { ...activeUserTask }
    console.log(`[Retomar] Retomando tarea pendiente: ${task.label}...`)
    bot.chat(`¡Retomando mi tarea pendiente: ${task.label}!`)
    if (task.kind === 'build') {
      builder.buildStructure(task.params)
        .then(() => { if (!wasDeadBeforeSpawn && !builder.loadActiveBuild() && activeUserTask && activeUserTask.kind === 'build') activeUserTask = null })
        .catch(() => {})
    } else if (task.kind === 'autonomous') {
      startAutonomousPlayMode().catch(() => {})
    } else if (task.kind === 'worker') {
      startBaseWorkerMode().catch(() => {})
    } else if (task.kind === 'patrol') {
      startPatrolMode().catch(() => {})
    } else if (task.kind === 'farm') {
      startFarmingTask().catch(() => {})
    } else if (task.kind === 'bodyguard' && task.params?.username) {
      startBodyguardMode(task.params.username).catch(() => {})
    } else if (task.kind === 'chest_room') {
      chests.consolidateChestRoom(builder.getKnownHouseBounds(), 28)
        .then(() => { if (activeUserTask && activeUserTask.kind === 'chest_room') activeUserTask = null })
        .catch(() => {})
    } else if (task.kind === 'explore') {
      startExplorerMode(task.params?.maxLegs || 24).catch(() => {})
    }
    return
  }
}

let isEnsuringPickaxe = false
let lastEnsurePickaxeFailAt = 0

function isValuableToolNearBreak(item, minRemaining = 35) {
  if (!item || !item.name) return false
  const n = item.name
  const isValuable = n.startsWith('diamond_') || n.startsWith('netherite_') || getItemEnchantScore(item) > 0
  if (!isValuable) return false
  const info = getItemDurabilityInfo(item)
  if (!info) return false
  return info.left <= minRemaining
}

function getBestPickaxeTierNow() {
  if (!bot || !bot.inventory) return -1
  const usable = bot.inventory.items().filter((i) => i.name.endsWith('_pickaxe') && !isValuableToolNearBreak(i))
  const names = new Set(usable.map((i) => i.name))
  if (names.has('netherite_pickaxe') || names.has('diamond_pickaxe')) return 3
  if (names.has('iron_pickaxe')) return 2
  if (names.has('stone_pickaxe')) return 1
  if (names.has('wooden_pickaxe') || names.has('golden_pickaxe')) return 0
  return -1
}

async function ensurePickaxeAtAllCosts(minTier = 1) {
  if (!isBotConnected() || !bot.registry?.blocksByName) return false
  if (getBestPickaxeTierNow() >= minTier) return true
  if (isEnsuringPickaxe) return false
  isEnsuringPickaxe = true

  const safeJunk = new Set([
    'dirt', 'coarse_dirt', 'rooted_dirt', 'podzol', 'gravel', 'sand', 'red_sand',
    'diorite', 'andesite', 'granite', 'tuff', 'calcite', 'rotten_flesh', 'spider_eye',
    'flint', 'wheat_seeds', 'beetroot_seeds', 'feather', 'snowball', 'netherrack'
  ])
  const freeSlotSafe = async () => {
    if (bot.inventory.emptySlotCount() >= 2) return
    for (const it of bot.inventory.items()) {
      if (bot.inventory.emptySlotCount() >= 3) break
      if (!safeJunk.has(it.name)) continue
      try { await bot.tossStack(it); await sleep(60) } catch (_) {}
    }
  }
  const collectDropsNear = async (centerPos) => {
    await sleep(220)
    const drops = Object.values(bot.entities)
      .filter((e) => e && (e.name === 'item' || e.displayName === 'Item') && e.position && e.position.distanceTo(centerPos) <= 6)
      .slice(0, 4)
    for (const d of drops) {
      if (!isBotConnected()) break
      try {
        bot.pathfinder.setMovements(safeMovements)
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(d.position.x, d.position.y, d.position.z, 1)),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2500))
        ])
        await sleep(120)
      } catch (_) {}
    }
  }
  const digNearbyBlocks = async (blockNames, targetCount, maxDist = 56) => {
    const ids = blockNames.map((n) => bot.registry.blocksByName?.[n]?.id).filter((id) => id !== undefined)
    if (!ids.length) return 0
    const badTargets = new Set()
    let dug = 0
    for (let attempt = 0; attempt < targetCount * 4 && dug < targetCount; attempt++) {
      if (!isBotConnected()) break
      const botPos = bot.entity.position
      const positions = bot.findBlocks({ matching: ids, maxDistance: maxDist, count: 40 })
        .filter((p) => !badTargets.has(`${p.x},${p.y},${p.z}`))
        .sort((a, b) => a.distanceTo(botPos) - b.distanceTo(botPos))
      if (!positions.length) break
      const targetPos = positions[0]
      const key = `${targetPos.x},${targetPos.y},${targetPos.z}`
      try {
        if (ALLOW_TP && botPos.distanceTo(targetPos) > 18) {
          await teleportTo(targetPos.x, targetPos.y + 1, targetPos.z)
        } else {
          bot.pathfinder.setMovements(safeMovements)
          await Promise.race([
            bot.pathfinder.goto(new GoalNear(targetPos.x, targetPos.y, targetPos.z, 2)),
            new Promise((_, rej) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} rej(new Error('timeout')) }, 7000))
          ])
        }
        const fresh = bot.blockAt(targetPos)
        if (!fresh || !ids.includes(fresh.type)) {
          badTargets.add(key)
          continue
        }
        if (bot.entity.position.offset(0, 1.5, 0).distanceTo(targetPos.offset(0.5, 0.5, 0.5)) > 4.8) {
          badTargets.add(key)
          continue
        }
        await equipBestToolForBlock(fresh)
        await bot.dig(fresh, true)
        dug++
        await collectDropsNear(targetPos)
      } catch (_) {
        badTargets.add(key)
      }
    }
    return dug
  }

  const preparePlanksAndSticks = async () => {
    if (!isBotConnected()) return
    // Convertir cualquier tipo de tronco a tablones en el inventario 2x2 (no requiere mesa)
    const logs = bot.inventory.items().filter((i) => i.name.endsWith('_log') || i.name.endsWith('_stem'))
    for (const log of logs) {
      const plankName = log.name.replace(/_(log|stem)$/, '_planks')
      const plankDef = bot.registry.itemsByName?.[plankName]
      if (!plankDef) continue
      const recs = bot.recipesFor(plankDef.id, null, 1, null)
      if (recs.length) {
        try {
          await bot.craft(recs[0], Math.min(log.count, 4), null)
          await sleep(100)
        } catch (_) {}
      }
    }
    const stickCount = bot.inventory.items().filter((i) => i.name === 'stick').reduce((a, b) => a + b.count, 0)
    if (stickCount < 2) {
      const stickDef = bot.registry.itemsByName?.stick
      if (stickDef) {
        const recs = bot.recipesFor(stickDef.id, null, 1, null)
        if (recs.length) {
          try {
            await bot.craft(recs[0], 1, null)
            await sleep(100)
          } catch (_) {}
        }
      }
    }
  }

  try {
    console.log(`[Auto-Herramientas] Sin pico suficiente (actual=${getBestPickaxeTierNow()}, req=${minTier}). Consiguiendo/crafteando uno...`)
    bot.chat('Me quedé sin pico, voy a conseguir o craftear uno...')
    await freeSlotSafe()

    const chestIds = ['chest', 'trapped_chest', 'barrel']
      .map((n) => bot.registry.blocksByName?.[n]?.id)
      .filter((id) => id !== undefined)
    const wantPicks = PICKAXE_PRIORITY.filter((n) => {
      if (minTier >= 3) return n === 'netherite_pickaxe' || n === 'diamond_pickaxe'
      if (minTier === 2) return n === 'netherite_pickaxe' || n === 'diamond_pickaxe' || n === 'iron_pickaxe'
      if (minTier === 1) return n !== 'wooden_pickaxe' && n !== 'golden_pickaxe'
      return true
    })
    const chestPositions = bot.findBlocks({ matching: chestIds, maxDistance: 24, count: 16 })
    for (const pos of chestPositions) {
      if (!isBotConnected() || getBestPickaxeTierNow() >= minTier) break
      if (isBadChest(pos)) continue
      const blk = bot.blockAt(pos)
      if (!blk) continue
      try {
        if (bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5)) > 3.2) {
          bot.pathfinder.setMovements(safeMovements)
          await Promise.race([
            bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 2)),
            new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))
          ])
        }
        const chest = await openContainerSafe(blk, 4000)
        try {
          const found = chest.containerItems().find((it) => wantPicks.includes(it.name))
          if (found) {
            await freeSlotSafe()
            await chest.withdraw(found.type, null, 1)
            await sleep(100)
          }
        } finally {
          try { chest.close() } catch (_) {}
        }
      } catch (_) {}
    }
    if (getBestPickaxeTierNow() >= minTier) return true

    const tryCraftTier = async (name) => {
      await freeSlotSafe()
      await preparePlanksAndSticks()
      const ok = await survival.craftItem(name, 1, null, { preserveTask: true }).catch(() => false)
      return Boolean(ok) || getBestPickaxeTierNow() >= minTier
    }
    if (minTier <= 3 && bot.inventory.items().filter((i) => i.name === 'diamond').reduce((a, b) => a + b.count, 0) >= 3) {
      await tryCraftTier('diamond_pickaxe')
      if (getBestPickaxeTierNow() >= minTier) return true
    }
    if (minTier <= 2 && bot.inventory.items().filter((i) => i.name === 'iron_ingot').reduce((a, b) => a + b.count, 0) >= 3) {
      await tryCraftTier('iron_pickaxe')
      if (getBestPickaxeTierNow() >= minTier) return true
    }
    if (minTier <= 1 && bot.inventory.items().filter((i) => i.name === 'cobblestone' || i.name === 'cobbled_deepslate').reduce((a, b) => a + b.count, 0) >= 3) {
      await tryCraftTier('stone_pickaxe')
      if (getBestPickaxeTierNow() >= minTier) return true
    }

    const countWood = () => bot.inventory.items()
      .filter((i) => i.name.endsWith('_log') || i.name.endsWith('_stem') || i.name.endsWith('_planks'))
      .reduce((a, b) => a + b.count, 0)
    if (countWood() < 4) {
      console.log('[Auto-Herramientas] Sin madera, talando árboles cercanos...')
      await digNearbyBlocks(SEARCH_PRESETS.madera, 5, 64)
    }

    const cobbleAfterWood = bot.inventory.items()
      .filter((i) => i.name === 'cobblestone' || i.name === 'cobbled_deepslate')
      .reduce((a, b) => a + b.count, 0)
    if (minTier <= 1 && cobbleAfterWood >= 3) {
      await tryCraftTier('stone_pickaxe')
      if (getBestPickaxeTierNow() >= minTier) return true
    }

    if (getBestPickaxeTierNow() < 0) {
      await tryCraftTier('wooden_pickaxe')
    }
    if (getBestPickaxeTierNow() >= minTier) return true

    if (minTier >= 1 && getBestPickaxeTierNow() >= 0 && getBestPickaxeTierNow() < 1) {
      const cobble = () => bot.inventory.items()
        .filter((i) => i.name === 'cobblestone' || i.name === 'cobbled_deepslate')
        .reduce((a, b) => a + b.count, 0)
      if (cobble() < 3) {
        console.log('[Auto-Herramientas] Minando piedra cercana para craftear pico de piedra...')
        await digNearbyBlocks(['stone', 'deepslate', 'cobblestone'], 4, 48)
      }
      await tryCraftTier('stone_pickaxe')
    }
    if (getBestPickaxeTierNow() >= minTier) return true

    if (minTier >= 2 && getBestPickaxeTierNow() >= 1 && getBestPickaxeTierNow() < 2) {
      const countIron = () => bot.inventory.items().filter((i) => i.name === 'iron_ingot').reduce((a, b) => a + b.count, 0)
      const countRawIron = () => bot.inventory.items().filter((i) => i.name === 'raw_iron').reduce((a, b) => a + b.count, 0)
      if (countIron() < 3 && countRawIron() < 3) {
        await digNearbyBlocks(['iron_ore', 'deepslate_iron_ore'], 4, 48)
      }
      if (countIron() < 3 && countRawIron() >= 3) {
        await survival.smeltInNearestFurnace(null).catch(() => {})
      }
      await tryCraftTier('iron_pickaxe')
    }

    const okFinal = getBestPickaxeTierNow() >= minTier || getBestPickaxeTierNow() >= 0
    if (!okFinal) lastEnsurePickaxeFailAt = Date.now()
    return getBestPickaxeTierNow() >= minTier
  } finally {
    isEnsuringPickaxe = false
  }
}

let lastEssentialsCheckAt = 0
const failedAutoCraftUntil = new Map()
async function autoMaintainEssentials(force = false) {
  if (!bot || !bot.entity || !bot.registry?.itemsByName) return false
  if (isBusyAction || bot.currentWindow || bot.targetDigBlock) return false
  if (!force && (currentMode !== 'guard' || currentEnemyId !== null || activeUserTask)) return false
  const now = Date.now()
  if (!force && now - lastEssentialsCheckAt < 25000) return false
  lastEssentialsCheckAt = now
  const canTryAutoCraft = (key) => force || (failedAutoCraftUntil.get(key) || 0) <= now
  const markAutoCraftResult = (key, ok) => {
    if (!ok) failedAutoCraftUntil.set(key, Date.now() + 10 * 60 * 1000)
  }

  if (getBestPickaxeTierNow() < 0 && (force || now - lastEnsurePickaxeFailAt > 90000)) {
    const gotPick = await ensurePickaxeAtAllCosts(1)
    if (gotPick) return true
  }

  const inv = bot.inventory.items()
  const countName = (n) => inv.filter((i) => i.name === n).reduce((a, b) => a + b.count, 0)
  const hasWood = inv.some((i) => i.name.endsWith('_log') || i.name.endsWith('_stem') || i.name.endsWith('_planks') || i.name === 'stick')

  if (bot.inventory.emptySlotCount() <= 12 && bot.findBlock({ maxDistance: 14, matching: (b) => b && (b.name === 'chest' || b.name === 'trapped_chest' || b.name === 'barrel') })) {
    console.log(`[Auto-Inventario] Inventario con pocos huecos (${bot.inventory.emptySlotCount()}), guardando sobrante en cofres...`)
    await chests.depositInventorySmart(14, false)
    return true
  }

  const policy = memory.getAdaptivePolicy ? memory.getAdaptivePolicy() : { minFoodReserve: 10, minTorches: 10 }
  const foodCount = inv
    .filter((i) => Boolean(bot.registry?.foodsByName?.[i.name]) && !['rotten_flesh', 'spider_eye', 'pufferfish', 'poisonous_potato'].includes(i.name))
    .reduce((a, b) => a + b.count, 0)
  if (foodCount < policy.minFoodReserve && countName('wheat') >= 3) {
    console.log('[Auto-Equipo] Poca comida y traigo trigo, crafteando pan...')
    const ok = await survival.craftItem('bread', Math.min(4, Math.floor(countName('wheat') / 3)), null, { preserveTask: true })
    memory.recordSkillOutcome('craft_food', Boolean(ok))
    return true
  }

  // Cocinar carne cruda o hierro crudo si hay un horno cerca
  const rawMeatCount = inv.filter((i) => ['beef', 'porkchop', 'mutton', 'chicken', 'rabbit', 'cod', 'salmon'].includes(i.name)).reduce((a, b) => a + b.count, 0)
  const rawIronCount = countName('raw_iron')
  const nearbyFurnace = (rawMeatCount >= 4 || rawIronCount >= 4)
    ? bot.findBlock({ maxDistance: 14, matching: (b) => b && (b.name === 'furnace' || b.name === 'smoker' || b.name === 'blast_furnace') })
    : null
  if (nearbyFurnace && canTryAutoCraft('auto_smelt')) {
    console.log(`[Auto-Equipo] Fundiendo/cocinando en horno cercano (carne=${rawMeatCount}, hierro=${rawIronCount})...`)
    const ok = await survival.smeltInNearestFurnace(rawMeatCount >= 4 ? 'comida' : 'hierro').catch(() => false)
    markAutoCraftResult('auto_smelt', Boolean(ok))
    memory.recordSkillOutcome('smelt_basics', Boolean(ok))
    return true
  }

  if (countName('torch') < policy.minTorches && (countName('coal') >= 2 || countName('charcoal') >= 2) && hasWood) {
    console.log('[Auto-Equipo] Pocas antorchas, crafteando más automáticamente...')
    const ok = await survival.craftItem('torch', 4, null, { preserveTask: true })
    memory.recordSkillOutcome('craft_torches', Boolean(ok))
    return true
  }

  const hasSword = inv.some((i) => i.name.endsWith('_sword'))
  if (!hasSword && hasWood && canTryAutoCraft('sword') && (countName('diamond') >= 2 || countName('iron_ingot') >= 2 || countName('cobblestone') >= 2)) {
    const swordName = countName('diamond') >= 2 ? 'diamond_sword' : countName('iron_ingot') >= 2 ? 'iron_sword' : 'stone_sword'
    console.log(`[Auto-Equipo] Sin espada, crafteando ${swordName}...`)
    const ok = await survival.craftItem(swordName, 1, null, { preserveTask: true })
    markAutoCraftResult('sword', ok)
    await equipBestWeapon()
    return true
  }

  const offhand = bot.inventory.slots[45]
  const hasShieldOrTotem = Boolean(
    (offhand && (offhand.name === 'shield' || offhand.name === 'totem_of_undying')) ||
    inv.some((i) => i.name === 'shield' || i.name === 'totem_of_undying')
  )
  if (!hasShieldOrTotem && countName('iron_ingot') >= 1 && hasWood && canTryAutoCraft('shield')) {
    console.log('[Auto-Equipo] Sin escudo, crafteando shield...')
    const ok = await survival.craftItem('shield', 1, null, { preserveTask: true })
    markAutoCraftResult('shield', ok)
    if (ok) await equipBestArmorAndOffhand()
    return true
  }

  // Auto-armadura básica si faltan piezas y tiene hierro o diamantes
  const missingArmorCount = [5, 6, 7, 8].filter((idx) => !bot.inventory.slots[idx]).length
  if (missingArmorCount > 0 && canTryAutoCraft('auto_armor')) {
    console.log(`[Auto-Equipo] Faltan ${missingArmorCount} pieza(s) de armadura, asegurando armadura automáticamente...`)
    const ok = await ensureArmorAlways({ force: true, allowChests: true, allowCraft: true }).catch(() => false)
    markAutoCraftResult('auto_armor', Boolean(ok))
    memory.recordSkillOutcome('craft_armor', Boolean(ok))
    return true
  }

  const toolSpecs = [
    { suffix: '_pickaxe', kind: 'pickaxe', cost: 3 },
    { suffix: '_axe', kind: 'axe', cost: 3 },
    { suffix: '_shovel', kind: 'shovel', cost: 1 },
    { suffix: '_hoe', kind: 'hoe', cost: 2 }
  ]
  for (const spec of toolSpecs) {
    const hasTool = inv.some((i) => i.name.endsWith(spec.suffix))
    if (!hasTool && hasWood) {
      let tier = null
      if (countName('diamond') >= spec.cost && (spec.kind === 'pickaxe' || countName('diamond') >= 6)) tier = 'diamond'
      else if (countName('iron_ingot') >= spec.cost) tier = 'iron'
      else if (countName('cobblestone') >= spec.cost || countName('cobbled_deepslate') >= spec.cost) tier = 'stone'
      if (tier) {
        const toolName = `${tier}_${spec.kind}`
        if (!force && (failedAutoCraftUntil.get(toolName) || 0) > now) continue
        console.log(`[Auto-Equipo] Sin ${spec.kind}, crafteando ${toolName}...`)
        const ok = await survival.craftItem(toolName, 1, null, { preserveTask: true })
        if (!ok) failedAutoCraftUntil.set(toolName, Date.now() + 120000)
        return true
      }
    }
  }

  const hasWaterBucket = countName('water_bucket') > 0
  if (!hasWaterBucket) {
    let hasEmptyBucket = countName('bucket') > 0
    if (!hasEmptyBucket && countName('iron_ingot') >= 3) {
      console.log('[Auto-Equipo] Sin cubo de agua, crafteando bucket con hierro...')
      hasEmptyBucket = await survival.craftItem('bucket', 1, null)
    }
    const dim = bot.game ? String(bot.game.dimension) : 'overworld'
    if (hasEmptyBucket && !dim.includes('nether')) {
      const waterBlock = bot.findBlock({
        maxDistance: 24,
        matching: (b) => b && b.name === 'water' && b.metadata === 0
      })
      if (waterBlock) {
        console.log(`[Auto-Equipo] Llenando cubo de agua en ${formatCoords(waterBlock.position)}...`)
        try {
          bot.pathfinder.setMovements(safeMovements)
          await Promise.race([
            bot.pathfinder.goto(new GoalNear(waterBlock.position.x, waterBlock.position.y, waterBlock.position.z, 3)),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000))
          ])
          const bucketItem = bot.inventory.items().find((i) => i.name === 'bucket')
          if (bucketItem) {
            await bot.equip(bucketItem, 'hand')
            await bot.lookAt(waterBlock.position.offset(0.5, 0.5, 0.5), true)
            bot.activateItem()
            await sleep(250)
            console.log('[Auto-Equipo] ¡Cubo de agua listo para MLG y emergencias!')
            return true
          }
        } catch (_) {}
      }
    }
  }

  const missingArmorSlots = [5, 6, 7, 8].filter((s) => !bot.inventory.slots[s])
  if (missingArmorSlots.length > 0 && (countName('diamond') >= 4 || countName('iron_ingot') >= 4)) {
    console.log('[Auto-Equipo] Faltan piezas de armadura, crafteando automáticamente...')
    await survival.craftMissingArmor(null)
    return true
  }

  return false
}

async function startPatrolMode() {
  stopCurrentTasks('guard')
  const myToken = taskCancelToken
  const dim = bot.game ? String(bot.game.dimension) : 'overworld'
  const homeWp = waypoints.getWaypoint('casa')
  const center = (homeWp && (!homeWp.dimension || homeWp.dimension === dim))
    ? new Vec3(homeWp.x, homeWp.y, homeWp.z)
    : bot.entity.position.floored()

  const patrolPoints = [
    center.offset(10, 0, 0),
    center.offset(0, 0, 10),
    center.offset(-10, 0, 0),
    center.offset(0, 0, -10)
  ]
  bot.chat(`¡Modo patrulla activado alrededor de ${formatCoords(center)} vos! Di "para" para detenerme.`)
  console.log(`[Patrulla] Iniciando patrulla perimetral en ${formatCoords(center)}...`)

  let idx = 0
  while (myToken === taskCancelToken && currentMode === 'guard' && bot && bot._client && bot._client.state === 'play') {
    if (currentEnemyId === null && !isBusyAction) {
      const target = patrolPoints[idx % patrolPoints.length]
      idx++
      try {
        bot.pathfinder.setMovements(safeMovements)
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(target.x, target.y, target.z, 2)),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 9000))
        ])
      } catch (_) {}
      if (autoTorchEnabled) {
        await survival.tryAutoPlaceTorch()
      }
    }
    await sleep(2200)
  }
}

async function inspectAndTradeVillagers() {
  if (!bot || !bot.entity) return
  const villagers = Object.values(bot.entities || {})
    .filter((e) => e && e.name === 'villager' && e.position && bot.entity.position.distanceTo(e.position) <= 18)
    .sort((a, b) => bot.entity.position.distanceTo(a.position) - bot.entity.position.distanceTo(b.position))

  if (!villagers.length) {
    bot.chat('No veo ningún aldeano en 18 bloques vos.')
    return
  }

  stopCurrentTasks('idle')
  const myToken = taskCancelToken
  let traded = 0
  const offersSummary = []

  try {
    for (const v of villagers.slice(0, 4)) {
      if (myToken !== taskCancelToken) return
      try {
        bot.pathfinder.setMovements(safeMovements)
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(v.position.x, v.position.y, v.position.z, 2)),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000))
        ])
        const villager = await bot.openVillager(v)
        try {
          const trades = villager.trades || []
          for (let i = 0; i < trades.length; i++) {
            const tr = trades[i]
            if (!tr || tr.tradeDisabled) continue
            const in1 = tr.inputItem1?.name || ''
            const out = tr.outputItem?.name || ''
            if (out === 'enchanted_book' || out === 'emerald' || out.includes('diamond')) {
              offersSummary.push(`${in1}->${out}`)
            }
            if (out === 'emerald' && ['stick', 'paper', 'wheat', 'coal'].includes(in1)) {
              const have = bot.inventory.items().filter((it) => it.name === in1).reduce((a, b) => a + b.count, 0)
              const req = tr.inputItem1?.count || 99
              if (have >= req && tr.maximumNbTradeUses > tr.nbTradeUses) {
                try {
                  await bot.trade(villager, i, 1)
                  traded++
                  await sleep(250)
                } catch (_) {}
              }
            }
          }
        } finally {
          try { villager.close() } catch (_) {}
        }
      } catch (_) {}
    }

    if (myToken === taskCancelToken) {
      const sample = [...new Set(offersSummary)].slice(0, 4).join(', ')
      bot.chat(
        traded > 0
          ? `¡Chulo vos! Hice ${traded} intercambio(s) con aldeanos${sample ? ` (ofertas: ${sample})` : ''}.`
          : sample
            ? `Revisé los aldeanos cercanos, ofrecen: ${sample}.`
            : 'Revisé los aldeanos cercanos pero no tenían intercambios disponibles con lo que traigo.'
      )
    }
  } finally {
    if (myToken === taskCancelToken) currentMode = 'guard'
  }
}

async function ensureNetherGoldArmor() {
  if (!bot || !bot.game || !String(bot.game.dimension).includes('nether')) return
  const wornGold = [5, 6, 7, 8].some((s) => bot.inventory.slots[s]?.name?.startsWith('golden_'))
  if (wornGold) return
  const goldPiece = bot.inventory.items().find((i) =>
    i.name === 'golden_boots' || i.name === 'golden_helmet' || i.name === 'golden_leggings' || i.name === 'golden_chestplate'
  )
  if (!goldPiece) return
  const dest = goldPiece.name.endsWith('_helmet') ? 'head'
    : goldPiece.name.endsWith('_chestplate') ? 'torso'
      : goldPiece.name.endsWith('_leggings') ? 'legs' : 'feet'
  try {
    await bot.equip(goldPiece, dest)
    console.log(`[Nether] Equipé ${goldPiece.name} para evitar ataques de Piglins.`)
  } catch (_) {}
}

async function ensureFullToolKit() {
  if (!bot || !bot.entity || !bot.registry?.itemsByName) return
  stopCurrentTasks('idle')
  const myToken = taskCancelToken

  const getInv = () => bot.inventory.items()
  const countName = (n) => getInv().filter((i) => i.name === n).reduce((a, b) => a + b.count, 0)
  const hasSuffix = (s) => getInv().some((i) => i.name.endsWith(s))

  bot.chat('¡Va pue! Revisando y preparando mi kit completo (espada, pico, hacha, pala, azada y cubo con agua)...')
  console.log('[Kit-Herramientas] Verificando kit completo de 6 herramientas...')

  const hasAnyWood = () => getInv().some((i) => i.name.endsWith('_log') || i.name.endsWith('_planks') || i.name === 'stick')
  if (!hasAnyWood()) {
    console.log('[Kit-Herramientas] Sin madera, buscando troncos cercanos...')
    const logBlk = bot.findBlock({
      maxDistance: 28,
      matching: (b) => b && b.name && b.name.endsWith('_log')
    })
    if (logBlk) {
      try {
        bot.pathfinder.setMovements(safeMovements)
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(logBlk.position.x, logBlk.position.y, logBlk.position.z, 2)),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 10000))
        ])
        for (let dy = 0; dy < 4; dy++) {
          if (myToken !== taskCancelToken) return
          const b = bot.blockAt(logBlk.position.offset(0, dy, 0))
          if (b && b.name && b.name.endsWith('_log') && bot.canDigBlock(b)) {
            await equipFromList(AXE_PRIORITY)
            await bot.dig(b, true)
            await sleep(120)
          }
        }
        await sleep(300)
      } catch (_) {}
    }
  }

  const hasStoneOrIron = () =>
    countName('diamond') >= 3 || countName('iron_ingot') >= 3 ||
    countName('cobblestone') >= 10 || countName('cobbled_deepslate') >= 10
  if (!hasStoneOrIron() && hasSuffix('_pickaxe')) {
    console.log('[Kit-Herramientas] Consiguiendo piedra cercana para fabricar herramientas...')
    for (let i = 0; i < 10; i++) {
      if (myToken !== taskCancelToken) return
      const st = bot.findBlock({
        maxDistance: 18,
        matching: (b) => b && (b.name === 'stone' || b.name === 'cobblestone' || b.name === 'deepslate')
      })
      if (!st) break
      try {
        bot.pathfinder.setMovements(safeMovements)
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(st.position.x, st.position.y, st.position.z, 3)),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000))
        ])
        await equipFromList(PICKAXE_PRIORITY)
        await bot.dig(st, true)
        await sleep(120)
      } catch (_) { break }
    }
  }

  const required = [
    { suffix: '_pickaxe', kind: 'pickaxe', es: 'pico', cost: 3 },
    { suffix: '_sword', kind: 'sword', es: 'espada', cost: 2 },
    { suffix: '_axe', kind: 'axe', es: 'hacha', cost: 3 },
    { suffix: '_shovel', kind: 'shovel', es: 'pala', cost: 1 },
    { suffix: '_hoe', kind: 'hoe', es: 'azada', cost: 2 }
  ]

  const craftedList = []
  for (const req of required) {
    if (myToken !== taskCancelToken) return
    if (hasSuffix(req.suffix)) continue

    let tier = 'stone'
    if (countName('diamond') >= req.cost && (req.kind === 'pickaxe' || req.kind === 'sword' || countName('diamond') >= 8)) {
      tier = 'diamond'
    } else if (countName('iron_ingot') >= req.cost) {
      tier = 'iron'
    } else if (countName('cobblestone') < req.cost && countName('cobbled_deepslate') < req.cost) {
      tier = 'wooden'
    }

    const ok = await survival.craftItem(`${tier}_${req.kind}`, 1, null)
    if (ok) {
      craftedList.push(req.es)
    } else if (tier !== 'stone') {
      const okStone = await survival.craftItem(`stone_${req.kind}`, 1, null)
      if (okStone) craftedList.push(req.es)
      else {
        const okWood = await survival.craftItem(`wooden_${req.kind}`, 1, null)
        if (okWood) craftedList.push(req.es)
      }
    }
  }

  if (countName('water_bucket') === 0) {
    let hasBucket = countName('bucket') > 0
    if (!hasBucket) {
      hasBucket = await survival.craftItem('bucket', 1, null)
    }
    const dim = bot.game ? String(bot.game.dimension) : 'overworld'
    if (hasBucket && !dim.includes('nether')) {
      const waterBlock = bot.findBlock({
        maxDistance: 32,
        matching: (b) => b && b.name === 'water' && b.metadata === 0
      })
      if (waterBlock) {
        try {
          bot.pathfinder.setMovements(safeMovements)
          await Promise.race([
            bot.pathfinder.goto(new GoalNear(waterBlock.position.x, waterBlock.position.y, waterBlock.position.z, 3)),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 12000))
          ])
          const bItem = getInv().find((i) => i.name === 'bucket')
          if (bItem) {
            await bot.equip(bItem, 'hand')
            await bot.lookAt(waterBlock.position.offset(0.5, 0.5, 0.5), true)
            bot.activateItem()
            await sleep(250)
            if (countName('water_bucket') > 0) craftedList.push('cubo con agua')
          }
        } catch (_) {}
      }
    }
  }

  const missing = []
  if (!hasSuffix('_sword')) missing.push('espada')
  if (!hasSuffix('_pickaxe')) missing.push('pico')
  if (!hasSuffix('_axe')) missing.push('hacha')
  if (!hasSuffix('_shovel')) missing.push('pala')
  if (!hasSuffix('_hoe')) missing.push('azada')
  if (countName('water_bucket') === 0) missing.push('cubo con agua')

  if (myToken === taskCancelToken) currentMode = 'guard'
  if (missing.length === 0) {
    bot.chat(`¡Kit completo listo vos!${craftedList.length ? ` Conseguí/crafteé: ${craftedList.join(', ')}.` : ' Ya traigo mis 6 herramientas y cubo con agua.'}`)
  } else {
    bot.chat(`Listo lo que pude${craftedList.length ? ` (${craftedList.join(', ')})` : ''}, aún me faltó: ${missing.join(', ')} (sin agua/hierro/madera cerca).`)
  }
}

let lastAutoSleepAt = 0
async function tryAutoSleepAtNight() {
  if (!bot || !bot.entity || !bot.time || currentMode !== 'guard' || isBusyAction || bot.isSleeping) return
  if (currentEnemyId !== null || duelPlayerName || pvpAllOthersOwner) return
  if (activeUserTask || pendingResumeMine || (builder && builder.loadActiveBuild())) return
  if (bot.game && !String(bot.game.dimension).includes('overworld')) return

  const tod = bot.time.timeOfDay
  if (tod < 12600 || tod > 23000) return
  const now = Date.now()
  if (now - lastAutoSleepAt < 45000) return

  let bedBlock = bot.findBlock({
    maxDistance: 14,
    matching: (b) => {
      if (!b || !b.name || !b.name.endsWith('_bed')) return false
      try {
        const props = typeof b.getProperties === 'function' ? b.getProperties() : null
        if (props && props.occupied === true) return false
      } catch (_) {}
      return true
    }
  })

  if (!bedBlock) {
    lastAutoSleepAt = now
    const hasBedItem = bot.inventory.items().some((i) => i.name.endsWith('_bed'))
    if (!hasBedItem) {
      const wool = bot.inventory.items().find((i) => i.name.endsWith('_wool') && i.count >= 3)
      if (!wool) return
      const bedTarget = wool.name.replace('_wool', '_bed')
      await survival.craftItem(bedTarget, 1, null).catch(() => {})
    }
    if (bot.inventory.items().some((i) => i.name.endsWith('_bed'))) {
      bedBlock = await placeBedNearPlayer(null)
    }
    if (!bedBlock) return
  }

  lastAutoSleepAt = now
  console.log(`[Sueño] Se hizo de noche (t=${tod}), yendo a dormir en ${formatCoords(bedBlock.position)}...`)
  try {
    bot.pathfinder.setMovements(safeMovements)
    await Promise.race([
      bot.pathfinder.goto(new GoalNear(bedBlock.position.x, bedBlock.position.y, bedBlock.position.z, 2)),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000))
    ])
    await bot.sleep(bedBlock)
    const dim = bot.game ? String(bot.game.dimension) : 'overworld'
    waypoints.setWaypoint('casa', bedBlock.position, dim)
    console.log(`[Casa] Casa actualizada automáticamente al spawn de la cama en ${formatCoords(bedBlock.position)}`)
    bot.chat('Ya se hizo de noche vos, me echo una pestañita pue (guardé mi casa aquí en la cama).')
  } catch (_) {}
}

function reportStatusAndInventory() {
  if (!bot || !bot.entity) return
  const hp = Math.round(bot.health || 0)
  const food = Math.round(bot.food || 0)
  const armorNames = [5, 6, 7, 8]
    .map((s) => bot.inventory.slots[s]?.name)
    .filter(Boolean)
  const counts = new Map()
  for (const item of bot.inventory.items()) {
    counts.set(item.name, (counts.get(item.name) || 0) + item.count)
  }
  const topItems = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([n, c]) => `${n}x${c}`)
    .join(', ')
  bot.chat(`Vida ${hp}/20, hambre ${food}/20, armadura: ${armorNames.length}/4. Traigo: ${topItems || 'nada'}.`)
}

const BOSS_AND_RAID_MOBS = new Set([
  'ender_dragon', 'end_crystal', 'wither', 'warden', 'elder_guardian',
  'ravager', 'evoker', 'vindicator', 'pillager', 'illusioner', 'witch', 'vex'
])

async function startBossHunterMode(targetHint = '') {
  stopCurrentTasks('guard')
  const myToken = taskCancelToken
  isDefendEnabled = true
  activeUserTask = { kind: 'boss', params: { targetHint }, label: 'cazar bosses/raids' }
  bot.chat('¡Modo Cazador de Bosses y Raids activado! Equipando armadura, arco, escudo y pociones. Di "para" para detenerme.')
  console.log(`[BossHunter] Activado (filtro="${targetHint || 'todos'}")`)

  await equipBestArmorAndOffhand()
  await equipBestWeapon()

  const buffPotion = bot.inventory.items().find((i) => i.name === 'potion' || i.name === 'splash_potion')
  if (buffPotion) {
    try {
      await bot.equip(buffPotion, 'hand')
      await Promise.race([bot.consume(), new Promise((_, r) => setTimeout(() => r(new Error('t')), 3000))])
    } catch (_) {}
  }

  while (myToken === taskCancelToken && currentMode === 'guard' && bot && bot._client && bot._client.state === 'play') {
    if (bot.health <= 16 || bot.food <= 17) await tryEatIfNeeded(true)
    const botPos = bot.entity.position

    let target = null
    let bestScore = Infinity
    for (const e of Object.values(bot.entities)) {
      if (!e || !e.position || e === bot.entity) continue
      const n = (e.name || '').toLowerCase()
      if (!BOSS_AND_RAID_MOBS.has(n)) continue
      const d = botPos.distanceTo(e.position)
      if (d > 64) continue
      let score = d
      if (n === 'end_crystal') score -= 40
      if (n === 'ender_dragon' || n === 'wither') score -= 25
      if (targetHint && n.includes(targetHint)) score -= 30
      if (score < bestScore) {
        bestScore = score
        target = e
      }
    }

    if (!target) {
      await sleep(700)
      continue
    }

    const dist = botPos.distanceTo(target.position)
    const tName = (target.name || '').toLowerCase()
    if ((dist > 4.2 || tName === 'end_crystal' || tName === 'ender_dragon' || tName === 'wither') && hasBowAndArrows()) {
      const strafe = (Math.floor(Date.now() / 700) % 2 === 0) ? 'left' : 'right'
      try {
        bot.setControlState(strafe, true)
        setTimeout(() => { try { if (bot) bot.setControlState(strafe, false) } catch (_) {} }, 300)
      } catch (_) {}
      await shootBowAt(target)
      await sleep(300)
    } else if (dist <= 4.2) {
      await equipBestWeapon()
      try {
        await bot.lookAt(target.position.offset(0, target.height ? target.height * 0.6 : 1, 0), true)
        if (bot.entity.onGround) {
          bot.setControlState('jump', true)
          await sleep(110)
          bot.setControlState('jump', false)
          await sleep(130)
        }
        bot.attack(target)
      } catch (_) {}
      await sleep(450)
    } else {
      bot.pathfinder.setMovements(safeMovements)
      bot.pathfinder.setGoal(new GoalFollow(target, 3), true)
      await sleep(400)
    }
  }
}

async function startAfkFishingMode() {
  stopCurrentTasks('fish')
  const myToken = taskCancelToken
  activeUserTask = { kind: 'afk_fish', params: {}, label: 'pesca AFK y tesoros' }

  const rods = bot.inventory.items().filter((i) => i.name === 'fishing_rod')
  if (!rods.length) {
    bot.chat('No tengo caña de pescar para la granja AFK vos.')
    currentMode = 'guard'
    return
  }
  rods.sort((a, b) => getItemEnchantScore(b) - getItemEnchantScore(a))
  const bestRod = rods[0]

  const water = bot.findBlock({
    maxDistance: 20,
    matching: (b) => b && (b.name === 'water' || b.name === 'flowing_water')
  })
  if (!water) {
    bot.chat('No encontré agua cerca para ponerme a pescar AFK vos.')
    currentMode = 'guard'
    return
  }

  bot.chat('¡Granja de pesca AFK activada vos! Guardaré libros encantados, monturas y tesoros en el cofre cercano. Di "para" para detenerme.')
  console.log(`[PescaAFK] Iniciando pesca continua en ${formatCoords(water.position)}...`)

  let catches = 0
  const treasureNames = new Set([
    'enchanted_book', 'saddle', 'name_tag', 'bow', 'fishing_rod', 'nautilus_shell',
    'cod', 'salmon', 'tropical_fish', 'pufferfish', 'lily_pad', 'leather', 'ink_sac'
  ])

  while (myToken === taskCancelToken && currentMode === 'fish' && bot && bot._client && bot._client.state === 'play') {
    if (bot.health <= 16 || bot.food <= 17) await tryEatIfNeeded(true)
    if (bot.entity.position.distanceTo(water.position.offset(0.5, 0.5, 0.5)) > 4) {
      try {
        bot.pathfinder.setMovements(safeMovements)
        await bot.pathfinder.goto(new GoalNear(water.position.x, water.position.y, water.position.z, 2))
      } catch (_) {}
    }
    try {
      await bot.equip(bestRod, 'hand')
      await bot.lookAt(water.position.offset(0.5, 0.5, 0.5), true)
      await Promise.race([
        bot.fish(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('fish_timeout')), 35000))
      ])
      catches++
      if (catches % 5 === 0) console.log(`[PescaAFK] Capturas en esta sesión: ${catches}`)
    } catch (_) {
      await sleep(500)
    }

    if (catches > 0 && (catches % 12 === 0 || bot.inventory.emptySlotCount() <= 4)) {
      const chestBlock = bot.findBlock({
        maxDistance: 14,
        matching: (b) => b && (b.name === 'chest' || b.name === 'barrel')
      })
      if (chestBlock) {
        try {
          bot.pathfinder.setMovements(safeMovements)
          await bot.pathfinder.goto(new GoalNear(chestBlock.position.x, chestBlock.position.y, chestBlock.position.z, 2))
          const chest = await openContainerSafe(chestBlock, 5000)
          let stored = 0
          try {
            for (const item of bot.inventory.items()) {
              if (!treasureNames.has(item.name)) continue
              if (item.slot === bestRod.slot) continue
              try {
                await chest.deposit(item.type, null, item.count)
                stored += item.count
                await sleep(80)
              } catch (_) {}
            }
          } finally {
            try { chest.close() } catch (_) {}
          }
          if (stored > 0) console.log(`[PescaAFK] Guardados ${stored} ítems/tesoros de pesca en cofre.`)
        } catch (_) {}
      }
    }
  }
}

async function startExplorerMode(maxLegs = 24) {
  stopCurrentTasks('travel')
  const myToken = taskCancelToken
  activeUserTask = { kind: 'explore', params: { maxLegs }, label: 'explorar y cartografiar estructuras' }
  bot.chat('¡Modo Explorador/Cartógrafo activado vos! Voy en espiral buscando aldeas, portales en ruinas, spawners y geodas, y guardaré waypoints automáticamente. Di "para" para regresar.')
  console.log('[Explorador] Iniciando exploración en espiral...')

  const startPos = bot.entity.position.floored()
  const dim = bot.game ? String(bot.game.dimension) : 'overworld'
  const discovered = new Set()
  const dirs = [new Vec3(1, 0, 0), new Vec3(0, 0, 1), new Vec3(-1, 0, 0), new Vec3(0, 0, -1)]
  let dirIdx = 0
  let stepLen = 36
  let legsDone = 0

  const scanStructures = () => {
    const probes = [
      { key: 'aldea', label: 'Aldea', blocks: ['bell', 'lectern', 'composter', 'hay_block'] },
      { key: 'portal_ruinas', label: 'Portal en ruinas', blocks: ['crying_obsidian'] },
      { key: 'spawner', label: 'Dungeon / Spawner', blocks: ['spawner'] },
      { key: 'geoda', label: 'Geoda de amatista', blocks: ['budding_amethyst', 'amethyst_block'] },
      { key: 'stronghold', label: 'Stronghold', blocks: ['end_portal_frame'] }
    ]
    for (const p of probes) {
      const ids = p.blocks.map((n) => bot.registry?.blocksByName?.[n]?.id).filter((id) => id !== undefined)
      if (!ids.length) continue
      const found = bot.findBlock({ matching: ids, maxDistance: 44 })
      if (!found || !found.position) continue
      const bucketKey = `${p.key}:${Math.round(found.position.x / 48)},${Math.round(found.position.z / 48)}`
      if (discovered.has(bucketKey)) continue
      discovered.add(bucketKey)
      const wpName = `${p.key}_${Math.abs(Math.floor(found.position.x))}`
      waypoints.setWaypoint(wpName, found.position, dim)
      if (memory) memory.addLesson(`Descubrí ${p.label} en ${formatCoords(found.position)} (waypoint "${wpName}")`)
      bot.chat(`¡Hallazgo vos! Encontré ${p.label} en ${formatCoords(found.position)} (guardado como "${wpName}").`)
      console.log(`[Explorador] ¡Descubierto ${p.label} en ${formatCoords(found.position)} -> waypoint "${wpName}"!`)
    }
  }

  try {
    while (myToken === taskCancelToken && isConnectedNow() && legsDone < maxLegs) {
      await tryEatIfNeeded(false)
      scanStructures()
      const dir = dirs[dirIdx % 4]
      const target = bot.entity.position.floored().offset(dir.x * stepLen, 0, dir.z * stepLen)
      console.log(`[Explorador] Tramo ${legsDone + 1}/${maxLegs} hacia ${formatCoords(target)}...`)
      try {
        bot.pathfinder.setMovements(safeMovements)
        await bot.pathfinder.goto(new GoalNear(target.x, target.y, target.z, 4))
      } catch (_) {}
      scanStructures()
      dirIdx++
      legsDone++
      if (legsDone % 2 === 0) stepLen = Math.min(120, stepLen + 24)
      await sleep(300)
    }
    if (myToken === taskCancelToken && isConnectedNow()) {
      bot.chat(`¡Exploración terminada vos! Descubrí ${discovered.size} estructura(s). Regresando a casa...`)
      const home = waypoints.getWaypoint('casa')
      if (home) await goToCoords(home.x, home.y, home.z, 'casa')
      else await goToCoords(startPos.x, startPos.y, startPos.z, 'inicio')
    }
  } finally {
    if (myToken === taskCancelToken) currentMode = 'guard'
  }
}

function isConnectedNow() {
  return Boolean(bot && bot._client && bot._client.state === 'play')
}

let bodyguardTargetName = null
async function startBodyguardMode(username) {
  stopCurrentTasks('guard')
  bodyguardTargetName = username
  autoTorchEnabled = true
  isDefendEnabled = true
  activeUserTask = { kind: 'bodyguard', params: { username }, label: `escoltar a ${username}` }
  const myToken = taskCancelToken
  bot.chat(`¡Modo Guardaespaldas Pro activado para ${username}! Te cubro con escudo, arco, antorchas y rescato tu loot si caes. Di "para" para detenerme.`)
  console.log(`[Escolta] Modo Guardaespaldas activado para ${username}`)

  let lastKnownOwnerPos = null
  while (myToken === taskCancelToken && currentMode === 'guard' && bot && bot._client && bot._client.state === 'play') {
    const p = bot.players[username]
    if (p && p.entity && p.entity.position) {
      lastKnownOwnerPos = p.entity.position.clone()
      const dist = bot.entity.position.distanceTo(lastKnownOwnerPos)
      if (currentEnemyId === null && dist > 3.5 && dist < 80) {
        bot.pathfinder.setMovements(safeMovements)
        bot.pathfinder.setGoal(new GoalFollow(p.entity, 2.5), true)
      }
      if (autoTorchEnabled) {
        await survival.tryAutoPlaceTorch().catch(() => {})
      }
    } else if (lastKnownOwnerPos && currentEnemyId === null) {
      const distLast = bot.entity.position.distanceTo(lastKnownOwnerPos)
      if (distLast <= 35) {
        const dropNearby = Object.values(bot.entities).find((e) =>
          e && e.name === 'item' && e.position && e.position.distanceTo(lastKnownOwnerPos) <= 6
        )
        if (dropNearby) {
          bot.chat(`¡Rescatando el loot de ${username} antes de que desaparezca!`)
          console.log(`[Escolta] Rescatando ítems caídos cerca de ${formatCoords(lastKnownOwnerPos)}...`)
          isLooting = true
          try {
            bot.pathfinder.setMovements(safeMovements)
            await bot.pathfinder.goto(new GoalNear(lastKnownOwnerPos.x, lastKnownOwnerPos.y, lastKnownOwnerPos.z, 2))
            await sleep(1800)
          } catch (_) {}
          lastKnownOwnerPos = null
        }
      }
    }
    await sleep(700)
  }
  if (myToken === taskCancelToken) bodyguardTargetName = null
}

async function startBaseWorkerMode() {
  stopCurrentTasks('idle')
  activeUserTask = { kind: 'worker', params: {}, label: 'trabajo de base' }
  const myToken = taskCancelToken
  bot.chat('¡Modo trabajador/economía de base activado vos! Cosecho, reproduzco animales, fundo minerales, cocino comida, ordeno cofres y tradeo.')
  console.log('[Base] Iniciando ciclo autónomo de mantenimiento y economía de base...')
  try {
    await startFarmingTask()
    if (myToken !== taskCancelToken) return
    await gathering.breedNearbyAnimals().catch(() => {})
    if (myToken !== taskCancelToken) return
    await survival.smeltInNearestFurnace(null)
    if (myToken !== taskCancelToken) return
    await inspectAndTradeVillagers().catch(() => {})
    if (myToken !== taskCancelToken) return
    await chests.depositInventorySmart(14, false)
    if (myToken !== taskCancelToken) return
    bot.chat('¡Listo vos! Terminé el mantenimiento de la base, vuelvo a modo guardia.')
  } finally {
    if (myToken === taskCancelToken) currentMode = 'guard'
  }
}

async function startDragonCampaignMode() {
  stopCurrentTasks('idle')
  activeUserTask = { kind: 'autonomous', params: { campaign: 'dragon' }, label: 'campaña hasta el Dragón' }
  const myToken = taskCancelToken
  bot.chat('Campaña Dragón activada: Día 1 -> Hierro -> Diamante -> Nether -> End.')
  sendBotDiscordAlert('Campaña Dragón iniciada', `${bot.username} inició la campaña completa de supervivencia hasta el Dragón del End.`)

  try {
    await autoBootstrapFreshBot().catch(() => {})
    if (myToken !== taskCancelToken || !isBotConnected()) return

    const curr = learner.evaluateCurriculum(bot)
    if (curr.progressPct < 75) {
      bot.chat(`Campaña Dragón: progreso actual ${curr.progressPct}%. Equipándome hasta diamante...`)
      await startAutonomousPlayMode()
      if (myToken !== taskCancelToken || !isBotConnected()) return
    }

    const dim = bot.game ? String(bot.game.dimension) : 'overworld'
    if (dim.includes('overworld')) {
      bot.chat('Campaña Dragón: preparando portal al Nether...')
      await builder.buildNetherPortal().catch(() => {})
    }
    sendBotDiscordAlert('Campaña Dragón: fase avanzada', `${bot.username} completó la preparación inicial y está listo para Nether/End.`)
  } finally {
    if (myToken === taskCancelToken) currentMode = 'guard'
  }
}

async function startAutonomousPlayMode() {
  buildPausedByUser = true
  stopCurrentTasks('idle')
  activeUserTask = { kind: 'autonomous', params: {}, label: 'modo supervivencia autónoma (hasta el Dragón)' }
  const myToken = taskCancelToken
  bot.chat('Modo autónomo activado: empezaré desde cero (madera -> piedra -> comida -> hierro -> diamantes -> Nether/End). Di "para" cuando quieras.')
  console.log('[Autónomo] Iniciando progresión autónoma completa desde cero...')

  let cycle = 0
  let idleStrikes = 0
  const wanderToExplore = async (dist = 28) => {
    if (!isBotConnected() || myToken !== taskCancelToken) return
    const angle = Math.random() * Math.PI * 2
    const cur = bot.entity.position.floored()
    const tx = cur.x + Math.round(Math.cos(angle) * dist)
    const tz = cur.z + Math.round(Math.sin(angle) * dist)
    console.log(`[Autónomo] Explorando nueva zona hacia X:${tx} Z:${tz} en busca de recursos...`)
    try {
      bot.pathfinder.setMovements(safeMovements)
      await Promise.race([
        bot.pathfinder.goto(new GoalNear(tx, cur.y, tz, 4)),
        new Promise((_, rej) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} rej(new Error('timeout')) }, 10000))
      ])
    } catch (_) {}
  }

  try {
    while (myToken === taskCancelToken && isBotConnected()) {
      cycle++
      const posBefore = bot.entity.position.clone()
      const countInv = (fn) => bot.inventory.items().filter(fn).reduce((a, b) => a + b.count, 0)
      const countByName = (n) => countInv((i) => i.name === n)

      await tryEatIfNeeded(false)
      await equipBestArmorAndOffhand()
      await equipBestWeapon()

      // Dormir si es de noche y hay cama (o refugio rápido en noche 1 si estamos sin armadura)
      await tryAutoSleepAtNight()
      if (myToken !== taskCancelToken) return

      const tod = bot.time ? bot.time.timeOfDay : 0
      const isNight = tod >= 12600 && tod <= 23200
      const armorCount = [5, 6, 7, 8].filter((s) => Boolean(bot.inventory.slots[s])).length

      // 1. PRIORIDAD DÍA 1: Tener al menos pico de piedra, espada de piedra y horno ANTES de cazar o bajar a minas
      const hasStoneOrBetterPick = bot.inventory.items().some((i) => ['stone_pickaxe', 'iron_pickaxe', 'diamond_pickaxe', 'netherite_pickaxe'].includes(i.name))
      if (!hasStoneOrBetterPick) {
        console.log(`[Autónomo] Ciclo ${cycle}: Fase Día 1 -> consiguiendo madera, pico de piedra y herramientas básicas...`)
        const gotPick = await ensurePickaxeAtAllCosts(1).catch(() => false)
        if (myToken !== taskCancelToken) return
        const cobbleNow = countInv((i) => i.name === 'cobblestone' || i.name === 'cobbled_deepslate')
        if (cobbleNow < 13 && getBestPickaxeTierNow() >= 0) {
          await startMiningTask('piedra', SEARCH_PRESETS.piedra, 16, { preserveToken: true })
          if (myToken !== taskCancelToken) return
        }
        if (!bot.inventory.items().some((i) => i.name.endsWith('_sword'))) {
          await survival.craftItem('stone_sword', 1, null, { preserveTask: true }).catch(() => false)
        }
        if (!bot.inventory.items().some((i) => i.name.endsWith('_axe'))) {
          await survival.craftItem('stone_axe', 1, null, { preserveTask: true }).catch(() => false)
        }
        if (!bot.inventory.items().some((i) => i.name === 'furnace') && countInv((i) => i.name === 'cobblestone' || i.name === 'cobbled_deepslate') >= 8) {
          await survival.craftItem('furnace', 1, null, { preserveTask: true }).catch(() => false)
        }
        await equipBestWeapon()
        if (!gotPick) {
          await wanderToExplore(32)
        }
        continue
      }

      // 2. Cocinar carne cruda o hierro/oro crudo si tiene horno (o craftear horno si tiene 8 de piedra)
      const hasRawFoodOrOre = bot.inventory.items().some((i) => ['raw_iron', 'raw_gold', 'beef', 'porkchop', 'mutton', 'chicken', 'rabbit', 'cod', 'salmon'].includes(i.name))
      if (hasRawFoodOrOre) {
        if (!bot.findBlock({ maxDistance: 16, matching: (b) => b && (b.name === 'furnace' || b.name === 'smoker' || b.name === 'blast_furnace') }) && !bot.inventory.items().some((i) => i.name === 'furnace')) {
          if (countInv((i) => i.name === 'cobblestone' || i.name === 'cobbled_deepslate') >= 8) {
            await survival.craftItem('furnace', 1, null, { preserveTask: true }).catch(() => false)
          }
        }
        await survival.smeltInNearestFurnace(null, { preserveTask: true }).catch(() => false)
        if (myToken !== taskCancelToken) return
      }

      // 3. Supervivencia básica y provisión de comida (meta mínima: 16 comidas buenas y cocinadas antes de bajar a minas)
      const countGoodFoodNow = () => bot.inventory.items()
        .filter((i) => Boolean(bot.registry?.foodsByName?.[i.name]) && !['rotten_flesh', 'spider_eye', 'pufferfish', 'poisonous_potato'].includes(i.name))
        .reduce((acc, i) => acc + i.count, 0)
      const foodCount = countGoodFoodNow()
      if (foodCount < 14) {
        if (countByName('wheat') >= 3) {
          await survival.craftItem('bread', Math.min(12, Math.floor(countByName('wheat') / 3)), null, { preserveTask: true }).catch(() => false)
        }
        if (countGoodFoodNow() < 14) {
          const animalsToHunt = Math.max(6, Math.min(12, Math.ceil((16 - countGoodFoodNow()) / 1.5)))
          console.log(`[Autónomo] Ciclo ${cycle}: poca comida (${countGoodFoodNow()}/16), cazando hasta ${animalsToHunt} animales para ir bien equipado...`)
          await gathering.startHuntFoodTask(animalsToHunt, { preserveTask: true }).catch(() => false)
          if (myToken !== taskCancelToken) return
          // Cocinar inmediatamente toda la carne cruda cazada para duplicar saturación
          const rawMeatAfter = bot.inventory.items().some((i) => ['beef', 'porkchop', 'mutton', 'chicken', 'rabbit', 'cod', 'salmon'].includes(i.name))
          if (rawMeatAfter) {
            if (!bot.findBlock({ maxDistance: 16, matching: (b) => b && (b.name === 'furnace' || b.name === 'smoker') }) && !bot.inventory.items().some((i) => i.name === 'furnace')) {
              if (countInv((i) => i.name === 'cobblestone' || i.name === 'cobbled_deepslate') >= 8) {
                await survival.craftItem('furnace', 1, null, { preserveTask: true }).catch(() => false)
              }
            }
            await survival.smeltInNearestFurnace('comida', { preserveTask: true }).catch(() => false)
            if (myToken !== taskCancelToken) return
          }
          if (countGoodFoodNow() <= foodCount) {
            await wanderToExplore(35)
          }
          continue
        }
      }

      // Asegurar antorchas suficientes (>= 16) y escudo/espada antes de bajar a cuevas
      if (countByName('torch') < 16 && (countByName('coal') >= 2 || countByName('charcoal') >= 2)) {
        await survival.craftItem('torch', 8, null, { preserveTask: true }).catch(() => false)
      }
      if (!bot.inventory.items().some((i) => i.name.endsWith('_sword'))) {
        const sw = countByName('diamond') >= 2 ? 'diamond_sword' : countByName('iron_ingot') >= 2 ? 'iron_sword' : 'stone_sword'
        await survival.craftItem(sw, 1, null, { preserveTask: true }).catch(() => false)
        await equipBestWeapon()
      }
      if (!bot.inventory.items().some((i) => i.name === 'shield') && bot.inventory.slots[45]?.name !== 'shield' && countByName('iron_ingot') >= 1) {
        await survival.craftItem('shield', 1, null, { preserveTask: true }).catch(() => false)
        await equipBestArmorAndOffhand()
      }

      if (isNight && armorCount < 2 && countInv((i) => ['cobblestone', 'dirt', 'oak_planks', 'spruce_planks', 'birch_planks'].includes(i.name)) >= 24) {
        const hasNearbyBed = Boolean(bot.findBlock({ maxDistance: 16, matching: (b) => b && b.name.endsWith('_bed') }))
        if (!hasNearbyBed) {
          console.log('[Autónomo] Noche sin armadura ni cama: construyendo refugio rápido para sobrevivir...')
          await gathering.buildQuickShelter({ preserveTask: true }).catch(() => false)
          if (myToken !== taskCancelToken) return
        }
      }

      // 4. Equipar / craftear armadura y escudo en segundo plano sin cancelar el modo autónomo
      if (armorCount < 4) {
        await ensureArmorAlways({ force: false, allowChests: true, allowCraft: true }).catch(() => false)
        if (myToken !== taskCancelToken) return
      }

      if (bot.inventory.emptySlotCount() <= 4 && bot.findBlock({ maxDistance: 14, matching: (b) => b && (b.name === 'chest' || b.name === 'barrel') })) {
        await chests.depositInventorySmart(14, false).catch(() => false)
        if (myToken !== taskCancelToken) return
      }

      // 5. Currículo progresivo completo hacia pasarse Minecraft (Madera -> Comida -> Hierro/Escudo -> Diamantes -> Obsidiana/Encantamientos -> Portal Nether -> Dragón)
      const currBefore = learner.evaluateCurriculum(bot)
      const goal = currBefore.nextGoal
      const startedAt = Date.now()
      console.log(`[Autónomo] Ciclo ${cycle}: Progreso ${currBefore.progressPct}% -> Meta: "${goal.title}" (${goal.action.kind})`)

      let stepOk = true
      try {
        if (goal.action.kind === 'wood_and_pick') {
          await ensurePickaxeAtAllCosts(1)
        } else if (goal.action.kind === 'food') {
          await gathering.startHuntFoodTask(6, { preserveTask: true })
          await survival.smeltInNearestFurnace('comida', { preserveTask: true }).catch(() => false)
        } else if (goal.action.kind === 'iron_gear') {
          if (countByName('coal') + countByName('charcoal') < 6) {
            await startMiningTask('carbon', SEARCH_PRESETS.carbon, 10, { preserveToken: true })
            if (myToken !== taskCancelToken) return
          }
          if (countByName('torch') < 12 && (countByName('coal') >= 2 || countByName('charcoal') >= 2)) {
            await survival.craftItem('torch', 4, null, { preserveTask: true }).catch(() => false)
          }
          await startMiningTask('hierro', SEARCH_PRESETS.hierro, 18, { preserveToken: true })
          if (myToken !== taskCancelToken) return
          await survival.smeltInNearestFurnace('hierro', { preserveTask: true }).catch(() => false)
          await survival.craftItem('iron_pickaxe', 1, null, { preserveTask: true }).catch(() => false)
          await survival.craftItem('shield', 1, null, { preserveTask: true }).catch(() => false)
          await survival.craftItem('iron_sword', 1, null, { preserveTask: true }).catch(() => false)
          await survival.craftItem('bucket', 1, null, { preserveTask: true }).catch(() => false)
          await survival.craftMissingArmor(null, { preserveTask: true }).catch(() => false)
          await equipBestArmorAndOffhand()
          await equipBestWeapon()
        } else if (goal.action.kind === 'diamond_armor') {
          await startMiningTask('diamante', SEARCH_PRESETS.diamante, 16, { preserveToken: true })
          if (myToken !== taskCancelToken) return
          await survival.craftItem('diamond_pickaxe', 1, null, { preserveTask: true }).catch(() => false)
          await survival.craftItem('diamond_sword', 1, null, { preserveTask: true }).catch(() => false)
          await survival.craftMissingArmor(null, { preserveTask: true }).catch(() => false)
          await equipBestArmorAndOffhand()
          await equipBestWeapon()
        } else if (goal.action.kind === 'enchant') {
          await survival.enchantGearAtNearestTable({ preserveTask: true })
        } else {
          const oreLabel = goal.action.label || 'diamante'
          await startMiningTask(oreLabel, SEARCH_PRESETS[oreLabel] || SEARCH_PRESETS.diamante, goal.action.count || 12, { preserveToken: true })
          if (myToken !== taskCancelToken) return
          if (oreLabel === 'diamante' && countByName('diamond') >= 3 && !bot.inventory.items().some((i) => i.name === 'diamond_pickaxe')) {
            await survival.craftItem('diamond_pickaxe', 1, null, { preserveTask: true }).catch(() => false)
          }
          if (oreLabel === 'obsidiana' && countByName('obsidian') >= 10) {
            await builder.buildNetherPortal(null).catch(() => false)
          }
        }
      } catch (err) {
        stepOk = false
        console.log(`[Autónomo] Error ejecutando meta "${goal.title}": ${err.message}`)
      }
      if (myToken !== taskCancelToken) return

      const currAfter = learner.evaluateCurriculum(bot)
      const unlockedNew = currAfter.completedIds.length > currBefore.completedIds.length
      memory.recordSkillOutcome(goal.id, stepOk || unlockedNew, Date.now() - startedAt)
      if (typeof memory.recordPlanExecution === 'function') {
        memory.recordPlanExecution(goal.id, [goal.action?.kind || 'task', goal.action?.label || goal.title], stepOk || unlockedNew, Date.now() - startedAt)
      }
      memory.recordEvent('autonomous_cycle', `Meta ${goal.title} (${currAfter.progressPct}%)`, stepOk)
      if (unlockedNew) {
        bot.chat(`¡Nivel superado! Completé "${goal.title}" (Progreso: ${currAfter.progressPct}%).`)
        learner.reflectOnEvent('milestone', { goal: goal.title, progressPct: currAfter.progressPct }).catch(() => {})
      } else if (!stepOk) {
        learner.reflectOnEvent('goal_failed', { goal: goal.title, pos: formatCoords(bot.entity.position) }).catch(() => {})
      }

      // Si no se movió ni avanzó en el ciclo, explorar una nueva dirección en vez de quedarse quieto
      if (bot.entity.position.distanceTo(posBefore) < 2 && !unlockedNew) {
        idleStrikes++
        if (idleStrikes >= 2) {
          idleStrikes = 0
          await wanderToExplore(35)
        }
      } else {
        idleStrikes = 0
      }
      await sleep(1200)
    }
  } finally {
    if (myToken === taskCancelToken) currentMode = 'guard'
  }
}

let stuckEscalation = 0
let lastUnstuckTpAt = 0
let unstuckTpConsecutive = 0
const recentUnstuckTpSpots = []
function isProtectedUnstuckBlock(name) {
  return !name || name === 'bedrock' || name === 'obsidian' || name === 'crying_obsidian' ||
    name === 'spawner' || name === 'end_portal_frame' || name === 'nether_portal' ||
    name.includes('chest') || name.includes('shulker') || name.includes('barrel') ||
    name.includes('bed') || name.includes('door') || name.includes('furnace') ||
    name.includes('crafting_table') || name.includes('enchanting_table') ||
    name.includes('anvil') || name.includes('beacon')
}

async function equipBestToolForBlock(block) {
  if (!bot || !block || !block.name) return
  const n = block.name
  try {
    if (n.includes('log') || n.includes('planks') || n.includes('wood') || n.includes('fence')) {
      await equipFromList(AXE_PRIORITY)
    } else if (n.includes('stone') || n.includes('cobble') || n.includes('brick') || n.includes('deepslate') || n.includes('obsidian') || n.includes('ore')) {
      await equipFromList(PICKAXE_PRIORITY)
    } else if (n.includes('dirt') || n.includes('grass') || n.includes('sand') || n.includes('gravel') || n.includes('snow') || n.includes('clay') || n.includes('mud')) {
      await equipFromList(['netherite_shovel', 'diamond_shovel', 'iron_shovel', 'stone_shovel', 'golden_shovel', 'wooden_shovel'])
    }
  } catch (_) {}
}

async function checkAntiStuckWhileMoving() {
  if (!bot || !bot.entity || !bot.pathfinder || isBusyAction || bot.currentWindow || bot.targetDigBlock) {
    lastMoveCheckPos = null
    stuckEscalation = 0
    return
  }

  const curFeet = bot.entity.position.floored()
  const insideHead = bot.blockAt(curFeet.offset(0, 1, 0))
  const suffocatingBlk =
    (insideHead && insideHead.boundingBox === 'block' && insideHead.diggable &&
     !isProtectedUnstuckBlock(insideHead.name) &&
     !insideHead.name.includes('farmland') && !insideHead.name.includes('path') &&
     !insideHead.name.includes('slab') && !insideHead.name.includes('stairs')) ? insideHead : null
  if (suffocatingBlk && bot.canDigBlock(suffocatingBlk)) {
    console.log(`[Destrabe] Bloque dentro del cuerpo (${suffocatingBlk.name}), rompiendo al instante...`)
    try {
      await equipBestToolForBlock(suffocatingBlk)
      await bot.lookAt(suffocatingBlk.position.offset(0.5, 0.5, 0.5), true)
      await Promise.race([
        bot.dig(suffocatingBlk, true),
        new Promise((_, reject) => setTimeout(() => { try { bot.stopDigging() } catch (_) {} reject(new Error('t')) }, 4000))
      ])
    } catch (_) {}
    lastMoveProgressAt = Date.now()
    stuckEscalation = 0
    return
  }

  if (bot.pathfinder.isMining() || bot.pathfinder.isBuilding()) {
    lastMoveCheckPos = null
    stuckEscalation = 0
    return
  }

  const isTryingToMove = Boolean(
    bot.pathfinder.isMoving() ||
    bot.controlState?.forward ||
    (bot.entity.isCollidedHorizontally && currentMode !== 'idle' && currentMode !== 'fish')
  )
  if (!isTryingToMove) {
    lastMoveCheckPos = null
    stuckEscalation = 0
    return
  }

  const now = Date.now()
  const curPos = bot.entity.position.clone()
  if (!lastMoveCheckPos) {
    lastMoveCheckPos = curPos
    lastMoveProgressAt = now
    stuckEscalation = 0
    if (now - lastUnstuckTpAt > 2500) unstuckTpConsecutive = 0
    return
  }

  const horizDist = Math.hypot(curPos.x - lastMoveCheckPos.x, curPos.z - lastMoveCheckPos.z)
  if (horizDist >= 0.35 || Math.abs(curPos.y - lastMoveCheckPos.y) >= 0.45) {
    lastMoveCheckPos = curPos
    lastMoveProgressAt = now
    stuckEscalation = 0
    if (now - lastUnstuckTpAt > 2500) unstuckTpConsecutive = 0
    return
  }

  const stuckThresholdMs = currentMode === 'bridge' ? 1800 : 1000
  const unstuckCooldownMs = currentMode === 'bridge' ? 2000 : 1200
  if (now - lastMoveProgressAt >= stuckThresholdMs && now - lastUnstuckAt >= unstuckCooldownMs) {
    lastUnstuckAt = now
    stuckEscalation++
    const openedDoor = await tryAutoOpenNearbyDoor(true)
    if (openedDoor) {
      lastMoveProgressAt = now
      return
    }

    if (stuckEscalation === 1) {
      bot.setControlState('forward', true)
      if (bot.entity.onGround) bot.setControlState('jump', true)
      setTimeout(() => {
        try {
          if (!bot) return
          bot.setControlState('forward', false)
          bot.setControlState('jump', false)
        } catch (_) {}
      }, 340)
    } else if (stuckEscalation === 2 && ALLOW_TP) {
      const tpCooldown = unstuckTpConsecutive >= 2 ? 9000 : 4000
      if (now - lastUnstuckTpAt < tpCooldown || unstuckTpConsecutive >= 3) {
        if (unstuckTpConsecutive >= 3) {
          try { bot.pathfinder.setGoal(null) } catch (_) {}
          unstuckTpConsecutive = 0
          lastMoveProgressAt = now
          return
        }
      } else {
        while (recentUnstuckTpSpots.length && now - recentUnstuckTpSpots[0].at > 15000) {
          recentUnstuckTpSpots.shift()
        }
        const feet = bot.entity.position.floored()
        const yaw = bot.entity.yaw || 0
        let dirX = Math.round(-Math.sin(yaw))
        let dirZ = Math.round(-Math.cos(yaw))
        const goal = bot.pathfinder.goal
        const tpCandidates = []
        if (goal && typeof goal.x === 'number' && typeof goal.z === 'number') {
          const gdx = goal.x - feet.x
          const gdz = goal.z - feet.z
          const glen = Math.hypot(gdx, gdz)
          if (glen >= 2.5 && glen <= 24 && typeof goal.y === 'number') {
            tpCandidates.push(new Vec3(Math.floor(goal.x), Math.floor(goal.y), Math.floor(goal.z)))
          }
          if (glen > 0.5) {
            dirX = Math.round(gdx / glen)
            dirZ = Math.round(gdz / glen)
          }
        }
        for (const dist of [3, 4, 2]) {
          for (const dy of [1, 0, 2, -1]) {
            tpCandidates.push(feet.offset(dirX * dist, dy, dirZ * dist))
          }
        }
        tpCandidates.push(feet.offset(0, 2, 0), feet.offset(2, 1, 0), feet.offset(-2, 1, 0), feet.offset(0, 1, 2), feet.offset(0, 1, -2))
        const safeSpot = tpCandidates.find((sp) => {
          if (sp.distanceTo(feet) < 1.8) return false
          if (recentUnstuckTpSpots.some((r) => now - r.at < 15000 && Math.hypot(r.x - sp.x, r.z - sp.z) <= 1.8)) return false
          const bF = bot.blockAt(sp)
          const bH = bot.blockAt(sp.offset(0, 1, 0))
          const bB = bot.blockAt(sp.offset(0, -1, 0))
          return bF && bF.boundingBox === 'empty' && !isDangerousBlockName(bF.name) &&
            bH && bH.boundingBox === 'empty' && !isDangerousBlockName(bH.name) &&
            bB && bB.boundingBox === 'block' && !isDangerousBlockName(bB.name)
        })
        if (safeSpot) {
          const savedGoal = bot.pathfinder.goal
          recentUnstuckTpSpots.push({ x: feet.x, y: feet.y, z: feet.z, at: now })
          const okTp = await teleportTo(safeSpot.x, safeSpot.y, safeSpot.z)
          if (okTp) {
            lastUnstuckTpAt = Date.now()
            unstuckTpConsecutive++
            recentUnstuckTpSpots.push({ x: safeSpot.x, y: safeSpot.y, z: safeSpot.z, at: lastUnstuckTpAt })
            console.log(`[Destrabe] Salto /tp instantáneo a ${formatCoords(safeSpot)} (${unstuckTpConsecutive}/3).`)
            if (savedGoal && bot && bot.pathfinder && !bot.pathfinder.goal) {
              try { bot.pathfinder.setGoal(savedGoal) } catch (_) {}
            }
            lastMoveProgressAt = Date.now()
            return
          }
        }
      }
    } else {
      // En modo construcción (bridge), NUNCA romper bloques por anti-atasco (rompía sus propios andamios/pilares de subida)
      if (currentMode === 'bridge') {
        try { bot.pathfinder.setGoal(null) } catch (_) {}
        stuckEscalation = 0
        lastMoveProgressAt = now
        return
      }
      const feet = bot.entity.position.floored()
      const yaw = bot.entity.yaw || 0
      const dx = Math.round(-Math.sin(yaw))
      const dz = Math.round(-Math.cos(yaw))
      const frontPos = feet.offset(dx, 0, dz)
      const frontHead = frontPos.offset(0, 1, 0)
      const aboveHead = feet.offset(0, 2, 0)

      const knownHouse = (currentMode === 'bridge' || currentMode === 'work') && builder && typeof builder.getKnownHouseBounds === 'function'
        ? builder.getKnownHouseBounds()
        : null
      const isHouseMaterialBlock = (b) => {
        if (!knownHouse || !b || !b.position) return false
        const p = b.position
        const inside = p.x >= knownHouse.minX && p.x <= knownHouse.maxX &&
          p.z >= knownHouse.minZ && p.z <= knownHouse.maxZ &&
          p.y >= knownHouse.minY - 1 && p.y <= knownHouse.maxY
        if (!inside) return false
        return b.name === 'cobblestone' || b.name === 'cobbled_deepslate' || b.name.endsWith('_planks') || b.name.includes('glass') || b.name.endsWith('_stairs')
      }

      const canBreakObstacle = (b) =>
        b && b.boundingBox === 'block' && b.diggable && bot.canDigBlock(b) &&
        !isProtectedUnstuckBlock(b.name) && !isHouseMaterialBlock(b)

      const candidates = [
        bot.blockAt(frontHead),
        bot.blockAt(frontPos),
        bot.blockAt(aboveHead),
        bot.blockAt(feet.offset(1, 1, 0)),
        bot.blockAt(feet.offset(-1, 1, 0)),
        bot.blockAt(feet.offset(0, 1, 1)),
        bot.blockAt(feet.offset(0, 1, -1)),
        bot.blockAt(feet.offset(1, 0, 0)),
        bot.blockAt(feet.offset(-1, 0, 0)),
        bot.blockAt(feet.offset(0, 0, 1)),
        bot.blockAt(feet.offset(0, 0, -1))
      ]
      const targetB = candidates.find((b) => canBreakObstacle(b)) || null

      if (targetB) {
        console.log(`[Destrabe] Rompiendo ${targetB.name} en ${formatCoords(targetB.position)} para seguir avanzando...`)
        const savedGoal = bot.pathfinder.goal
        try {
          bot.pathfinder.setGoal(null)
          bot.clearControlStates()
          await equipBestToolForBlock(targetB)
          await bot.lookAt(targetB.position.offset(0.5, 0.5, 0.5), true)
          await Promise.race([
            bot.dig(targetB, true),
            new Promise((_, reject) => setTimeout(() => { try { bot.stopDigging() } catch (_) {} reject(new Error('t')) }, 4500))
          ])
          if (targetB.position.equals(frontHead)) {
            const lowerB = bot.blockAt(frontPos)
            if (canBreakObstacle(lowerB)) {
              await equipBestToolForBlock(lowerB)
              await bot.lookAt(lowerB.position.offset(0.5, 0.5, 0.5), true)
              await Promise.race([
                bot.dig(lowerB, true),
                new Promise((_, reject) => setTimeout(() => { try { bot.stopDigging() } catch (_) {} reject(new Error('t')) }, 4500))
              ])
            }
          }
          stuckEscalation = 0
        } catch (_) {
          bot.setControlState('back', true)
          bot.setControlState('jump', true)
          setTimeout(() => {
            try {
              if (!bot) return
              bot.setControlState('back', false)
              bot.setControlState('jump', false)
            } catch (_) {}
          }, 380)
        } finally {
          if (savedGoal && bot && bot.pathfinder && !bot.pathfinder.goal) {
            try { bot.pathfinder.setGoal(savedGoal) } catch (_) {}
          }
        }
      } else {
        const around = [feet.offset(1, 0, 0), feet.offset(-1, 0, 0), feet.offset(0, 0, 1), feet.offset(0, 0, -1)]
        const blockedSides = around.filter((p) => {
          const b = bot.blockAt(p)
          return b && b.boundingBox === 'block'
        }).length
        const underFeet = bot.blockAt(feet.offset(0, -1, 0))
        const fillItem = bot.inventory.items().find((i) =>
          ['cobblestone', 'cobbled_deepslate', 'dirt', 'stone', 'deepslate', 'oak_planks', 'spruce_planks'].includes(i.name)
        )
        if (blockedSides >= 3 && fillItem && underFeet && underFeet.boundingBox === 'block' && (!bot.blockAt(aboveHead) || bot.blockAt(aboveHead).boundingBox !== 'block')) {
          try {
            await bot.equip(fillItem, 'hand')
            await bot.lookAt(feet.offset(0.5, -0.5, 0.5), true)
            bot.setControlState('jump', true)
            await sleep(220)
            await bot.placeBlock(underFeet, new Vec3(0, 1, 0))
            await sleep(140)
            bot.setControlState('jump', false)
          } catch (_) {
            try { bot.setControlState('jump', false) } catch (_) {}
          }
        } else {
          bot.setControlState('back', true)
          bot.setControlState('jump', true)
          setTimeout(() => {
            try {
              if (!bot) return
              bot.setControlState('back', false)
              bot.setControlState('jump', false)
            } catch (_) {}
          }, 400)
        }
        stuckEscalation = 0
      }
    }
    lastMoveProgressAt = now
  }
}

function hasSolidGroundBelow(pos, maxDepth = 6) {
  const bx = Math.floor(pos.x)
  const by = Math.floor(pos.y)
  const bz = Math.floor(pos.z)

  for (let dy = 1; dy <= maxDepth; dy++) {
    const block = bot.blockAt(new Vec3(bx, by - dy, bz))
    if (!block) return false
    if (block.boundingBox === 'block') return true
  }
  return false
}

function stopCurrentTasks(newMode = 'idle', keepResume = false, clearQueueAndBuild = false) {
  taskCancelToken++
  if (!keepResume) {
    pendingResumeMine = null
    activeUserTask = null
  }
  if (clearQueueAndBuild) {
    commandQueue.length = 0
    if (typeof builder !== 'undefined' && builder && typeof builder.clearActiveBuild === 'function') {
      builder.clearActiveBuild()
    }
  }
  currentMode = newMode
  isLooting = false
  duelPlayerName = null
  pvpAllOthersOwner = null
  forcedMobTargetName = null
  currentEnemyId = null
  isBusyAction = false
  if (sweepTimer) {
    clearTimeout(sweepTimer)
    sweepTimer = null
  }
  bot.pathfinder.setGoal(null)
  bot.clearControlStates()
  try {
    bot.stopDigging()
  } catch (_) {}
}

async function equipBestArmorAndOffhand() {
  if (!bot || !bot.inventory) return
  const items = bot.inventory.items()
  const slotIndexMap = { head: 5, torso: 6, legs: 7, feet: 8 }
  const rankArmor = (item) => {
    if (!item || !item.name) return 999
    const r = ARMOR_MATERIAL_RANK.findIndex((m) => item.name.startsWith(m))
    return (r === -1 ? 99 : r) * 1000 - getItemEnchantScore(item)
  }

  if (items.length) {
    for (const { slot, suffixes } of ARMOR_SLOTS) {
      const candidates = items.filter((item) =>
        suffixes.some((s) => item.name.endsWith(s) || item.name === s)
      )
      if (!candidates.length) continue
      candidates.sort((a, b) => rankArmor(a) - rankArmor(b))
      const best = candidates[0]
      const current = bot.inventory.slots[slotIndexMap[slot]]
      if (current && rankArmor(current) <= rankArmor(best)) continue
      try {
        await bot.equip(best, slot)
      } catch (_) {}
    }

    const totem = items.find((i) => i.name === 'totem_of_undying')
    const shield = items.find((i) => i.name === 'shield')
    const offhandItem = totem || shield
    if (offhandItem) {
      const currentOffhand = bot.inventory.slots[45]
      if (!currentOffhand || (totem && currentOffhand.name !== 'totem_of_undying') || (!totem && currentOffhand.type !== offhandItem.type)) {
        try {
          await bot.equip(offhandItem, 'off-hand')
        } catch (_) {}
      }
    }
  }
}

let isEnsuringArmor = false
let lastEnsureArmorAt = 0
async function ensureArmorAlways({ allowCraft = true, allowChests = true, force = false } = {}) {
  if (!isBotConnected() || !bot.inventory || !bot.registry?.blocksByName) return false
  if (isEnsuringArmor) return false
  const now = Date.now()
  if (!force && now - lastEnsureArmorAt < 45000) return false

  await equipBestArmorAndOffhand()
  const slotDefs = [
    { idx: 5, suffix: '_helmet' },
    { idx: 6, suffix: '_chestplate' },
    { idx: 7, suffix: '_leggings' },
    { idx: 8, suffix: '_boots' }
  ]
  const getMissing = () => slotDefs.filter((s) => !bot.inventory.slots[s.idx])
  const missingBefore = getMissing()
  const needsShield = !(bot.inventory.slots[45] && (bot.inventory.slots[45].name === 'shield' || bot.inventory.slots[45].name === 'totem_of_undying'))
  if (!missingBefore.length && !needsShield) return true

  isEnsuringArmor = true
  lastEnsureArmorAt = now
  try {
    if (allowChests) {
      const chestIds = ['chest', 'trapped_chest', 'barrel']
        .map((n) => bot.registry.blocksByName?.[n]?.id)
        .filter((id) => id !== undefined)
      const chestPositions = bot.findBlocks({ matching: chestIds, maxDistance: 24, count: 16 })
      for (const pos of chestPositions) {
        if (!isBotConnected()) break
        const stillMissing = getMissing()
        const stillNeedShield = !(bot.inventory.slots[45] && (bot.inventory.slots[45].name === 'shield' || bot.inventory.slots[45].name === 'totem_of_undying'))
        if (!stillMissing.length && !stillNeedShield) break
        if (isBadChest(pos)) continue
        const blk = bot.blockAt(pos)
        if (!blk) continue
        try {
          if (bot.entity.position.distanceTo(pos.offset(0.5, 0.5, 0.5)) > 3.2) {
            bot.pathfinder.setMovements(safeMovements)
            await Promise.race([
              bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 2)),
              new Promise((_, rej) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} rej(new Error('timeout')) }, 5000))
            ])
          }
          const chest = await openContainerSafe(blk, 4000)
          try {
            const cItems = chest.containerItems()
            for (const ms of stillMissing) {
              const found = cItems
                .filter((it) => it.name.endsWith(ms.suffix))
                .sort((a, b) => {
                  const ra = ARMOR_MATERIAL_RANK.findIndex((m) => a.name.startsWith(m))
                  const rb = ARMOR_MATERIAL_RANK.findIndex((m) => b.name.startsWith(m))
                  return (ra === -1 ? 99 : ra) - (rb === -1 ? 99 : rb)
                })[0]
              if (found && bot.inventory.emptySlotCount() >= 1) {
                try { await chest.withdraw(found.type, null, 1); await sleep(80) } catch (_) {}
              }
            }
            if (stillNeedShield) {
              const sh = cItems.find((it) => it.name === 'totem_of_undying' || it.name === 'shield')
              if (sh && bot.inventory.emptySlotCount() >= 1) {
                try { await chest.withdraw(sh.type, null, 1); await sleep(80) } catch (_) {}
              }
            }
          } finally {
            try { chest.close() } catch (_) {}
          }
          await equipBestArmorAndOffhand()
        } catch (_) {}
      }
    }

    if (allowCraft && getMissing().length > 0) {
      await survival.craftMissingArmor(null, { preserveTask: true }).catch(() => false)
      await equipBestArmorAndOffhand()
    }
    return getMissing().length === 0
  } finally {
    isEnsuringArmor = false
  }
}

function getItemEnchantScore(item) {
  if (!item) return 0
  let score = 0
  try {
    if (Array.isArray(item.enchants)) {
      for (const e of item.enchants) {
        const lvl = Number(e?.lvl || e?.level || 1)
        const n = String(e?.name || '').toLowerCase()
        if (n.includes('fortune') || n.includes('sharpness') || n.includes('protection')) score += 50 * lvl
        else if (n.includes('efficiency') || n.includes('unbreaking') || n.includes('mending') || n.includes('looting')) score += 30 * lvl
        else score += 15 * lvl
      }
    }
  } catch (_) {}

  try {
    if (Array.isArray(item.components)) {
      for (const c of item.components) {
        if (c && (c.type === 'enchantments' || c.type === 'stored_enchantments')) {
          const list = c.data?.enchantments || c.data || []
          if (Array.isArray(list)) {
            for (const e of list) {
              score += 40 * Number(e?.level || 1)
            }
          } else if (list && typeof list === 'object') {
            for (const lvl of Object.values(list)) {
              score += 40 * Number(lvl || 1)
            }
          }
        }
      }
    }
  } catch (_) {}

  try {
    const nbtEnch = item.nbt?.value?.Enchantments?.value?.value || item.nbt?.value?.ench?.value?.value
    if (Array.isArray(nbtEnch)) {
      for (const e of nbtEnch) {
        score += 35 * Number(e?.lvl?.value || 1)
      }
    }
  } catch (_) {}

  return score
}

async function equipFromList(priorityList) {
  const items = bot.inventory.items()
  for (const name of priorityList) {
    const matches = items.filter((item) => item.name === name && !isValuableToolNearBreak(item))
    if (matches.length) {
      matches.sort((a, b) => getItemEnchantScore(b) - getItemEnchantScore(a))
      const best = matches[0]
      if (bot.heldItem && bot.heldItem.slot === best.slot) return best
      try {
        await bot.equip(best, 'hand')
        return best
      } catch (_) {}
    }
  }
  return null
}

async function equipBestWeapon() {
  return equipFromList(WEAPON_PRIORITY)
}

function hasAnyWeaponOrArmor() {
  const slots = bot.inventory.slots
  const hasArmor = [5, 6, 7, 8].some((i) => Boolean(slots[i]))
  const hasWeapon = bot.inventory.items().some((item) => WEAPON_PRIORITY.includes(item.name))
  return hasArmor || hasWeapon
}

function hasBowAndArrows() {
  const items = bot.inventory.items()
  const bow = items.find((i) => i.name === 'bow')
  const arrow = items.find((i) => i.name.includes('arrow'))
  return Boolean(bow && arrow)
}

async function tryEatIfNeeded(force = false) {
  if (isBusyAction) return false
  if (!bot || !bot.registry || !bot.registry.foodsByName) return false

  const policy = memory.getAdaptivePolicy ? memory.getAdaptivePolicy() : { eatAtHealth: 16, eatAtFood: 17 }
  const canEatNormalFood = bot.food < 20
  if (!force && bot.food >= policy.eatAtFood && bot.health >= policy.eatAtHealth) return false
  if (!canEatNormalFood && bot.health >= policy.eatAtHealth) return false

  const badFoods = new Set(['rotten_flesh', 'spider_eye', 'pufferfish', 'poisonous_potato'])
  const rawPenalty = new Set(['beef', 'porkchop', 'mutton', 'chicken', 'rabbit', 'cod', 'salmon'])
  const candidates = bot.inventory.items().filter((item) => {
    const food = bot.registry.foodsByName[item.name]
    if (!food) return false
    if (!canEatNormalFood) {
      return item.name === 'golden_apple' || item.name === 'enchanted_golden_apple'
    }
    if (badFoods.has(item.name)) {
      return item.name === 'rotten_flesh' && bot.food <= 6
    }
    return true
  })

  if (!candidates.length) {
    if (bot.food <= 10) {
      learner.learnFromExperience('food_shortage', { food: bot.food, hp: bot.health })
    }
    return false
  }

  // Elegir la mejor comida disponible (cocinada y con mayor saturación/puntos primero)
  candidates.sort((a, b) => {
    const fa = bot.registry.foodsByName[a.name] || { foodPoints: 1, saturation: 0 }
    const fb = bot.registry.foodsByName[b.name] || { foodPoints: 1, saturation: 0 }
    const scoreA = (fa.foodPoints || 0) + (fa.saturation || 0) - (rawPenalty.has(a.name) ? 4 : 0) - (badFoods.has(a.name) ? 10 : 0)
    const scoreB = (fb.foodPoints || 0) + (fb.saturation || 0) - (rawPenalty.has(b.name) ? 4 : 0) - (badFoods.has(b.name) ? 10 : 0)
    return scoreB - scoreA
  })
  const foodItem = candidates[0]

  isBusyAction = true
  try {
    await bot.equip(foodItem, 'hand')
    await Promise.race([
      bot.consume(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('consume_timeout')), 3500))
    ])
    console.log(`[Bot] Comí ${foodItem.name} (vida: ${Math.round(bot.health)}, hambre: ${bot.food})`)
    return true
  } catch (_) {
    try { bot.deactivateItem() } catch (_) {}
    return false
  } finally {
    isBusyAction = false
  }
}

function findOnlinePlayerByName(rawQuery) {
  if (!bot || !bot.players || !rawQuery) return null
  const q = String(rawQuery).toLowerCase().trim()
  if (!q) return null
  const names = Object.keys(bot.players).filter((n) => n !== bot.username)
  return (
    names.find((n) => n.toLowerCase() === q) ||
    names.find((n) => n.toLowerCase().startsWith(q)) ||
    names.find((n) => n.toLowerCase().includes(q)) ||
    null
  )
}

function getVisibleAllies() {
  const allies = []
  for (const [name, player] of Object.entries(bot.players)) {
    if (name === bot.username) continue
    if (duelPlayerName && name.toLowerCase() === duelPlayerName.toLowerCase()) continue
    if (pvpAllOthersOwner && name.toLowerCase() !== pvpAllOthersOwner.toLowerCase()) continue
    if (player && player.entity && player.entity.position) {
      allies.push({ name, entity: player.entity })
    }
  }
  return allies
}

function findNearestDroppedItem(maxDistance = 12) {
  if (!bot.entity) return null
  const botPos = bot.entity.position
  let best = null
  let bestDist = Infinity

  for (const entity of Object.values(bot.entities)) {
    if (!entity || !entity.position) continue
    if ((entity.name || '').toLowerCase() !== 'item') continue

    const dist = botPos.distanceTo(entity.position)
    if (dist <= maxDistance && dist < bestDist) {
      bestDist = dist
      best = entity
    }
  }
  return best
}

function findNearestThreat(allies) {
  if (!bot.entity || !isDefendEnabled) return null

  if (duelPlayerName) {
    const targetPlayer = Object.entries(bot.players).find(
      ([n, p]) => n.toLowerCase() === duelPlayerName.toLowerCase() && p && p.entity
    )
    if (targetPlayer) return targetPlayer[1].entity
  }

  if (pvpAllOthersOwner) {
    const botPosNow = bot.entity.position
    let nearestPlayer = null
    let nearestPlayerDist = Infinity
    for (const [n, p] of Object.entries(bot.players)) {
      if (n === bot.username) continue
      if (n.toLowerCase() === pvpAllOthersOwner.toLowerCase()) continue
      if (!p || !p.entity || !p.entity.position) continue
      const d = botPosNow.distanceTo(p.entity.position)
      if (d <= 36 && d < nearestPlayerDist) {
        nearestPlayerDist = d
        nearestPlayer = p.entity
      }
    }
    if (nearestPlayer) return nearestPlayer
  }

  const botPos = bot.entity.position
  let bestEnemy = null
  let bestScore = Infinity

  for (const entity of Object.values(bot.entities)) {
    if (!entity || !entity.position || entity === bot.entity) continue
    if (entity.type === 'player') continue

    const name = (entity.name || '').toLowerCase()
    if (NON_COMBAT_ENTITY_NAMES.has(name)) continue
    if (entity.type === 'object' || entity.type === 'orb' || entity.type === 'projectile' || entity.type === 'global' || entity.type === 'other') continue

    const matchesForced = forcedMobTargetName && name.includes(forcedMobTargetName)

    if (!matchesForced && !attackAllMobs) {
      if (name === 'enderman' || name === 'zombified_piglin') continue
      const isHostile = HOSTILE_MOB_NAMES.has(name) || entity.type === 'hostile'
      if (!isHostile) continue
    }

    const distToBot = botPos.distanceTo(entity.position)
    let minDistToAlly = Infinity
    for (const ally of allies) {
      const d = ally.entity.position.distanceTo(entity.position)
      if (d < minDistToAlly) minDistToAlly = d
    }

    const radius = matchesForced ? 28 : DEFEND_RADIUS
    if (distToBot > radius && minDistToAlly > radius) continue

    if (!matchesForced && Math.abs(entity.position.y - botPos.y) > 5) continue

    if (!matchesForced && distToBot > 4.5 && bot.world && typeof bot.world.raycast === 'function') {
      const eyePos = botPos.offset(0, 1.62, 0)
      const targetPos = entity.position.offset(0, entity.height ? entity.height * 0.6 : 0.9, 0)
      const vec = targetPos.minus(eyePos)
      const len = vec.norm()
      if (len > 0.5) {
        const hit = bot.world.raycast(eyePos, vec.scaled(1 / len), len - 0.6)
        if (hit && hit.position) {
          const hitBlock = bot.blockAt(hit.position)
          if (hitBlock && hitBlock.boundingBox === 'block') continue
        }
      }
    }

    const score = matchesForced ? distToBot - 100 : Math.min(distToBot, minDistToAlly)
    if (score < bestScore) {
      bestScore = score
      bestEnemy = entity
    }
  }

  return bestEnemy
}

async function shootBowAt(target) {
  if (isBusyAction) return
  const bow = bot.inventory.items().find((i) => i.name === 'bow')
  if (!bow) return

  isBusyAction = true
  try {
    bot.pathfinder.setGoal(null)
    await bot.equip(bow, 'hand')
    const dist = bot.entity.position.distanceTo(target.position)
    const aimOffset = (target.height ? target.height * 0.7 : 1) + dist * 0.08
    await bot.lookAt(target.position.offset(0, aimOffset, 0), true)
    bot.activateItem()
    await sleep(1050)
    if (target.isValid !== false && target.position) {
      await bot.lookAt(target.position.offset(0, aimOffset, 0), true)
    }
    bot.deactivateItem()
    lastAttackAt = Date.now()
  } catch (_) {
    try { bot.deactivateItem() } catch (_) {}
  } finally {
    isBusyAction = false
  }
}

const EMERGENCY_BLOCKS = [
  'cobblestone', 'cobbled_deepslate', 'deepslate', 'stone', 'dirt',
  'netherrack', 'andesite', 'diorite', 'granite', 'oak_planks', 'spruce_planks'
]

function hasCombatReadyGear() {
  if (!bot || !bot.inventory) return false
  const hasWeapon = bot.inventory.items().some((i) => WEAPON_PRIORITY.includes(i.name))
  const armorCount = [5, 6, 7, 8].filter((s) => Boolean(bot.inventory.slots[s])).length
  const hasShield = bot.inventory.slots[45]?.name === 'shield'
  return hasWeapon && (armorCount >= 1 || hasShield)
}

async function buildEmergencyBunker(reason = 'vida crítica') {
  if (!bot || !bot.entity) return false
  stopCurrentTasks('idle')
  bot.pathfinder.setGoal(null)
  bot.clearControlStates()

  const feet = bot.entity.position.floored()
  console.log(`[Supervivencia] ¡EMERGENCIA (${reason})! Construyendo búnker seguro en ${formatCoords(feet)}...`)

  const blockItem = bot.inventory.items().find((i) => EMERGENCY_BLOCKS.includes(i.name))
  if (blockItem) {
    const wallPositions = [
      feet.offset(1, 0, 0), feet.offset(-1, 0, 0), feet.offset(0, 0, 1), feet.offset(0, 0, -1),
      feet.offset(1, 1, 0), feet.offset(-1, 1, 0), feet.offset(0, 1, 1), feet.offset(0, 1, -1),
      feet.offset(0, 2, 0)
    ]
    const faces = [
      new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(-1, 0, 0),
      new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, 1, 0)
    ]
    for (const pos of wallPositions) {
      const cur = bot.blockAt(pos)
      if (!cur || cur.boundingBox === 'block') continue
      const freshMat = bot.inventory.items().find((i) => EMERGENCY_BLOCKS.includes(i.name))
      if (!freshMat) break
      for (const f of faces) {
        const ref = bot.blockAt(pos.plus(f))
        if (ref && ref.boundingBox === 'block') {
          try {
            await bot.equip(freshMat, 'hand')
            await bot.placeBlock(ref, f.scaled(-1))
            await sleep(70)
          } catch (_) {}
          break
        }
      }
    }
  }

  await tryEatIfNeeded(true)
  bot.chat(`¡Me encerré en un refugio seguro en ${formatCoords(feet)} por ${reason} para no morir ni perder mis cosas vos!`)
  return true
}

async function guardTick() {
  if (currentMode !== 'guard' || !bot.entity || !safeMovements || isBusyAction) return

  const inTheEnd = bot.game && String(bot.game.dimension).includes('end')
  if (inTheEnd && !bot.entity.onGround && !hasSolidGroundBelow(bot.entity.position, 8)) {
    bot.pathfinder.setGoal(null)
    bot.clearControlStates()
    return
  }

  await tryEatIfNeeded(false)
  if (isBusyAction) return

  if (autoTorchEnabled) {
    await survival.tryAutoPlaceTorch()
  }

  const allies = getVisibleAllies()
  const immediateThreat = findNearestThreat(allies)
  if (immediateThreat && bot.health <= 8) {
    const distT = bot.entity.position.distanceTo(immediateThreat.position)
    if (distT <= 10) {
      if (ALLOW_TP && triggerEmergencyTpRescue('mob peligroso', { preferHome: true, threatPos: immediateThreat.position, eatAfter: true })) {
        return
      }
      const ate = await tryEatIfNeeded(true)
      if (!ate && bot.health <= 6) {
        await buildEmergencyBunker('poca vida y sin comida')
        return
      }
      const away = bot.entity.position.minus(immediateThreat.position)
      const len = Math.hypot(away.x, away.z) || 1
      const fleePos = bot.entity.position.offset((away.x / len) * 7, 0, (away.z / len) * 7).floored()
      bot.pathfinder.setMovements(safeMovements)
      bot.pathfinder.setGoal(new GoalNear(fleePos.x, fleePos.y, fleePos.z, 1), true)
      if (bot.inventory.slots[45]?.name === 'shield') {
        try { bot.activateItem(true) } catch (_) {}
        setTimeout(() => { try { if (bot) bot.deactivateItem() } catch (_) {} }, 600)
      }
      return
    }
  }

  const droppedItem = findNearestDroppedItem(isLooting ? 18 : 10)
  if (droppedItem && (isLooting || !hasAnyWeaponOrArmor())) {
    bot.pathfinder.setMovements(safeMovements)
    bot.pathfinder.setGoal(new GoalFollow(droppedItem, 0), true)
    return
  } else if (isLooting && !droppedItem) {
    isLooting = false
    await equipBestArmorAndOffhand()
    await equipBestWeapon()
    bot.chat('¡Listo, ya recogí y me equipé lo que había en el suelo!')
  }

  const combatPolicy = memory.getAdaptivePolicy ? memory.getAdaptivePolicy() : { retreatAtHealth: 7, preferShieldMobs: ['creeper', 'skeleton'] }
  const dimNowGuard = bot.game ? String(bot.game.dimension) : 'overworld'
  const localDangerHeat = learner.getDangerHeat ? learner.getDangerHeat(bot.entity.position, dimNowGuard) : 0
  if (localDangerHeat >= 15 && bot.health <= 18) {
    tryEatIfNeeded(false).catch(() => {})
  }
  const canFight = (hasCombatReadyGear() && bot.health >= Math.max(8, combatPolicy.retreatAtHealth + (localDangerHeat >= 15 ? 3 : 2))) || Boolean(forcedMobTargetName) || Boolean(duelPlayerName) || Boolean(pvpAllOthersOwner)
  const threat = canFight ? immediateThreat : null

  if (threat) {
    if (currentEnemyId !== threat.id) {
      currentEnemyId = threat.id
      guardTick._lastEnemyName = (threat.name || threat.username || 'mob').toLowerCase()
      guardTick._lastEnemyTactic = learner.getCombatAdvice(guardTick._lastEnemyName).tactic
      console.log(`[Combate] Objetivo: ${threat.username || threat.name} en ${formatCoords(threat.position)}`)
    }

    const dist = bot.entity.position.distanceTo(threat.position)
    const threatName = (threat.name || '').toLowerCase()
    const hasShieldOffhand = bot.inventory.slots[45]?.name === 'shield'
    const combatAdvice = learner.getCombatAdvice(threatName)
    const shieldPreferred = Array.isArray(combatPolicy.preferShieldMobs) && combatPolicy.preferShieldMobs.includes(threatName)

    if ((threatName === 'creeper' || combatAdvice.tactic === 'shield_kite' || (shieldPreferred && bot.health <= 14)) && dist <= 4.5 && (threatName === 'creeper' || bot.health <= 14)) {
      const awayVec = bot.entity.position.minus(threat.position)
      const len = Math.hypot(awayVec.x, awayVec.z) || 1
      const retreatPos = bot.entity.position.offset((awayVec.x / len) * 5, 0, (awayVec.z / len) * 5).floored()
      bot.pathfinder.setMovements(safeMovements)
      bot.pathfinder.setGoal(new GoalNear(retreatPos.x, retreatPos.y, retreatPos.z, 1), true)
      if (hasShieldOffhand) {
        try { bot.activateItem(true) } catch (_) {}
        setTimeout(() => { try { if (bot) bot.deactivateItem() } catch (_) {} }, 700)
      }
      return
    }

    if ((threatName === 'skeleton' || threatName === 'stray' || threatName === 'bogged' || threatName === 'pillager') && dist > ATTACK_RANGE && dist <= 15) {
      const strafeDir = (Math.floor(Date.now() / 650) % 2 === 0) ? 'left' : 'right'
      try {
        bot.setControlState(strafeDir, true)
        setTimeout(() => { try { if (bot) bot.setControlState(strafeDir, false) } catch (_) {} }, 260)
      } catch (_) {}
      if (hasShieldOffhand) {
        try { bot.activateItem(true) } catch (_) {}
        setTimeout(() => { try { if (bot) bot.deactivateItem() } catch (_) {} }, 350)
      }
    }

    if ((dist >= BOW_MIN_RANGE || combatAdvice.tactic === 'ranged') && dist <= BOW_MAX_RANGE && hasBowAndArrows()) {
      await shootBowAt(threat)
      return
    }

    await equipBestWeapon()

    if (dist <= ATTACK_RANGE) {
      bot.pathfinder.setGoal(null)
      const now = Date.now()
      if (now - lastAttackAt >= ATTACK_COOLDOWN_MS) {
        lastAttackAt = now
        try {
          await bot.lookAt(threat.position.offset(0, threat.height ? threat.height * 0.7 : 1, 0), true)
          if (bot.entity.onGround && (!inTheEnd || hasSolidGroundBelow(bot.entity.position, 3))) {
            bot.setControlState('jump', true)
            await sleep(110)
            bot.setControlState('jump', false)
            await sleep(140)
          }
          if (bot && threat && threat.isValid !== false && bot.entity.position.distanceTo(threat.position) <= ATTACK_RANGE + 0.7) {
            await bot.lookAt(threat.position.offset(0, threat.height ? threat.height * 0.7 : 1, 0), true)
            bot.attack(threat)
          }
        } catch (_) {
          try { bot.setControlState('jump', false) } catch (_) {}
        }
      }
    } else {
      bot.pathfinder.setMovements(safeMovements)
      bot.pathfinder.setGoal(new GoalFollow(threat, 2), true)
    }
    return
  }

  if (currentEnemyId !== null) {
    if (guardTick._lastEnemyName && bot.health > 0) {
      memory.recordCombatOutcome(guardTick._lastEnemyName, { killed: true, tactic: guardTick._lastEnemyTactic || 'melee' })
      learner.learnFromExperience('combat_win', { mob: guardTick._lastEnemyName, hpAfter: bot.health, tactic: guardTick._lastEnemyTactic || 'melee', skill: 'combat' })
    }
    guardTick._lastEnemyName = null
    currentEnemyId = null
    forcedMobTargetName = null
  }

  if (!allies.length) return

  let targetAlly = null
  if (followTargetName) {
    targetAlly = allies.find((a) => a.name.toLowerCase() === followTargetName.toLowerCase())
  }
  if (!targetAlly) {
    allies.sort((a, b) =>
      bot.entity.position.distanceTo(a.entity.position) -
      bot.entity.position.distanceTo(b.entity.position)
    )
    targetAlly = allies[0]
  }

  const distToAlly = bot.entity.position.distanceTo(targetAlly.entity.position)
  if (distToAlly > FOLLOW_DISTANCE + 1) {
    bot.pathfinder.setMovements(safeMovements)
    bot.pathfinder.setGoal(new GoalFollow(targetAlly.entity, FOLLOW_DISTANCE), true)
  } else {
    bot.pathfinder.setGoal(null)
  }
}

async function startMiningTask(label, blockNames, maxCount = 16, opts = {}) {
  if (bot && bot.isSleeping) { try { await bot.wake(); await sleep(300) } catch (_) {} }
  pendingResumeMine = { label, blockNames, maxCount }
  try {
    await miner.startSmartMiningTask(label, blockNames, maxCount, opts)
  } finally {
    if (isBotConnected()) {
      pendingResumeMine = null
    }
  }
}

async function depositInNearestChest(depositAll = false) {
  return chests.depositInventorySmart(14, depositAll)
}

function getItemSortRank(name) {
  if (!name) return 99
  if (name.endsWith('_sword') || name.endsWith('_axe') || name.endsWith('_pickaxe') ||
      name.endsWith('_shovel') || name.endsWith('_hoe') || name === 'bow' ||
      name === 'crossbow' || name === 'trident' || name === 'shield' || name === 'mace') return 1
  if (name.endsWith('_helmet') || name.endsWith('_chestplate') ||
      name.endsWith('_leggings') || name.endsWith('_boots') ||
      name === 'elytra' || name === 'totem_of_undying') return 2
  if (bot.registry && bot.registry.foodsByName && bot.registry.foodsByName[name]) return 3
  if (name.includes('diamond') || name.includes('netherite') || name.includes('emerald') ||
      name.includes('gold') || name.includes('iron') || name.includes('coal') ||
      name.includes('copper') || name.includes('lapis') || name.includes('redstone') ||
      name.includes('quartz') || name.includes('amethyst') || name.includes('ancient_debris')) return 4
  if (name.includes('log') || name.includes('planks') || name.includes('wood') ||
      name.includes('stick') || name.includes('sapling') || name.includes('leaves')) return 5
  if (name.includes('stone') || name.includes('deepslate') || name.includes('dirt') ||
      name.includes('sand') || name.includes('gravel') || name.includes('obsidian') ||
      name.includes('netherrack') || name.includes('brick') || name.includes('concrete') ||
      name.includes('terracotta') || name.includes('wool') || name.includes('glass')) return 6
  if (name.includes('potion') || name.includes('book') || name.includes('ender') ||
      name.includes('blaze') || name.includes('arrow') || name.includes('firework')) return 7
  return 8
}

function compareContainerItems(a, b) {
  const rankDiff = getItemSortRank(a.name) - getItemSortRank(b.name)
  if (rankDiff !== 0) return rankDiff
  const nameDiff = a.name.localeCompare(b.name)
  if (nameDiff !== 0) return nameDiff
  return b.count - a.count
}

function canMergeItems(a, b) {
  if (!a || !b) return false
  if (a.type !== b.type || a.metadata !== b.metadata) return false
  if (a.count >= a.stackSize) return false
  return JSON.stringify(a.nbt || null) === JSON.stringify(b.nbt || null)
}

async function sortChestWindow(chest, myToken) {
  const containerSize = chest.inventoryStart || 27
  let moves = 0

  for (let i = 0; i < containerSize; i++) {
    if (myToken !== taskCancelToken) return moves
    const target = chest.slots[i]
    if (!target || target.count >= target.stackSize) continue

    for (let j = i + 1; j < containerSize; j++) {
      if (myToken !== taskCancelToken) return moves
      const donor = chest.slots[j]
      if (!donor || !canMergeItems(chest.slots[i], donor)) continue

      await bot.moveSlotItem(j, i)
      moves++
      await sleep(90)
      if (!chest.slots[i] || chest.slots[i].count >= chest.slots[i].stackSize) break
    }
  }

  for (let i = 0; i < containerSize; i++) {
    if (myToken !== taskCancelToken) return moves
    let bestIdx = -1
    for (let j = i; j < containerSize; j++) {
      const candidate = chest.slots[j]
      if (!candidate) continue
      if (bestIdx === -1 || compareContainerItems(candidate, chest.slots[bestIdx]) < 0) {
        bestIdx = j
      }
    }

    if (bestIdx === -1) break
    if (bestIdx !== i) {
      await bot.moveSlotItem(bestIdx, i)
      moves++
      await sleep(90)
    }
  }

  return moves
}

const badChestKeys = new Set()
let currentOpeningChestPos = null

function chestPosKey(pos) {
  if (!pos) return ''
  return `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`
}

function isBadChest(pos) {
  return Boolean(pos && badChestKeys.has(chestPosKey(pos)))
}

function markBadChest(pos) {
  if (!pos) return
  const base = pos.floored ? pos.floored() : new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z))
  badChestKeys.add(chestPosKey(base))
  if (bot) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nb = bot.blockAt(base.offset(dx, 0, dz))
      if (nb && nb.name && nb.name.includes('chest')) {
        badChestKeys.add(chestPosKey(nb.position))
      }
    }
  }
  console.log(`[Cofres] Marcado cofre con error de lectura en ${formatCoords(base)} (se omitirá en adelante)`)
}

async function openContainerSafe(chestBlock, timeoutMs = 6000) {
  const activeBot = bot
  if (activeBot && activeBot.currentWindow) {
    try { activeBot.closeWindow(activeBot.currentWindow) } catch (_) {}
    await sleep(120)
  }
  currentOpeningChestPos = chestBlock.position
  return new Promise((resolve, reject) => {
    let settled = false
    const cleanup = () => {
      clearTimeout(timer)
      if (activeBot) activeBot.removeListener('end', onDisconnect)
    }
    const onDisconnect = (reason) => {
      if (settled) return
      settled = true
      cleanup()
      currentOpeningChestPos = null
      reject(new Error(`Conexión cerrada al abrir el cofre (${reason || 'end'})`))
    }
    if (activeBot) activeBot.once('end', onDisconnect)

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      cleanup()
      currentOpeningChestPos = null
      reject(new Error(`Tiempo agotado (${timeoutMs}ms) al abrir el cofre (posible bloqueo o error de protocolo)`))
    }, timeoutMs)

    activeBot.openContainer(chestBlock).then(
      (chest) => {
        if (settled) {
          try { chest.close() } catch (_) {}
          return
        }
        settled = true
        cleanup()
        currentOpeningChestPos = null
        resolve(chest)
      },
      (err) => {
        if (settled) return
        settled = true
        cleanup()
        currentOpeningChestPos = null
        reject(err)
      }
    )
  })
}

async function organizeNearbyChests(maxDistance = 12) {
  return chests.organizeChestsByCategory({
    maxDistance,
    includeInventory: true,
    createChestsIfNeeded: true,
    sortInside: true
  })
}

function isReplaceableForBed(block) {
  if (!block) return false
  return block.boundingBox === 'empty' && !block.name.includes('water') && !block.name.includes('lava')
}

async function placeBedNearPlayer(username) {
  const bedItem = bot.inventory.items().find((i) => i.name.endsWith('_bed'))
  if (!bedItem) {
    bot.chat('No traigo ninguna cama en mi inventario vos, tírame una y la pongo pue.')
    return null
  }

  stopCurrentTasks('idle')
  const myToken = taskCancelToken

  try {
    const requester = bot.players[username]
    const anchor = (requester && requester.entity ? requester.entity.position : bot.entity.position).floored()

    const horizontalDirs = [
      { dx: 1, dz: 0 },
      { dx: -1, dz: 0 },
      { dx: 0, dz: 1 },
      { dx: 0, dz: -1 }
    ]

    const candidates = []
    for (let radius = 1; radius <= 4; radius++) {
      for (let ox = -radius; ox <= radius; ox++) {
        for (let oz = -radius; oz <= radius; oz++) {
          if (Math.max(Math.abs(ox), Math.abs(oz)) !== radius) continue
          for (const dy of [0, 1, -1]) {
            const footPos = anchor.offset(ox, dy, oz)
            const footBlock = bot.blockAt(footPos)
            const footBelow = bot.blockAt(footPos.offset(0, -1, 0))
            if (!isReplaceableForBed(footBlock) || !footBelow || footBelow.boundingBox !== 'block') continue

            for (const dir of horizontalDirs) {
              const headPos = footPos.offset(dir.dx, 0, dir.dz)
              const headBlock = bot.blockAt(headPos)
              const headBelow = bot.blockAt(headPos.offset(0, -1, 0))
              if (!isReplaceableForBed(headBlock) || !headBelow || headBelow.boundingBox !== 'block') continue
              candidates.push({ footPos, headPos, footBelow, dir })
              break
            }
          }
        }
      }
    }

    if (!candidates.length) {
      bot.chat('No encontré un espacio libre de 2 bloques planos cerca para poner la cama.')
      return null
    }

    for (const spot of candidates.slice(0, 6)) {
      if (myToken !== taskCancelToken) return null

      const botFeet = bot.entity.position.floored()
      const standingOnSpot =
        botFeet.equals(spot.footPos) ||
        botFeet.equals(spot.headPos)

      if (standingOnSpot || bot.entity.position.distanceTo(spot.footPos) > 3.5) {
        const standPos = spot.footPos.offset(-spot.dir.dx, 0, -spot.dir.dz)
        const standBlock = bot.blockAt(standPos)
        const standBelow = bot.blockAt(standPos.offset(0, -1, 0))
        bot.pathfinder.setMovements(safeMovements)
        try {
          if (standBlock && standBlock.boundingBox === 'empty' && standBelow && standBelow.boundingBox === 'block') {
            await bot.pathfinder.goto(new GoalBlock(standPos.x, standPos.y, standPos.z))
          } else {
            await bot.pathfinder.goto(new GoalNear(spot.footPos.x, spot.footPos.y, spot.footPos.z, 2))
          }
        } catch (_) {
          continue
        }
      }

      if (myToken !== taskCancelToken) return null

      const currentFeet = bot.entity.position.floored()
      if (currentFeet.equals(spot.footPos) || currentFeet.equals(spot.headPos)) continue

      const yaw = Math.atan2(-spot.dir.dx, -spot.dir.dz)
      await bot.look(yaw, -0.35, true)
      await bot.equip(bedItem, 'hand')

      try {
        await bot.placeBlock(spot.footBelow, new Vec3(0, 1, 0))
        await sleep(200)
        const placed = bot.blockAt(spot.footPos)
        if (placed && placed.name.endsWith('_bed')) {
          bot.chat(`¡Listo vos! Ya puse la cama en ${formatCoords(spot.footPos)}.`)
          return placed
        }
      } catch (err) {
        console.error('[Cama] Intento fallido:', err.message)
      }
    }

    bot.chat('Intenté poner la cama pero el servidor no me dejó colocarla aquí (quizá está protegido o sin espacio).')
    return null
  } finally {
    if (myToken === taskCancelToken) currentMode = 'guard'
  }
}

async function sleepInNearestBed(username) {
  const dim = bot.game ? String(bot.game.dimension) : ''
  if (dim.includes('nether') || dim.includes('end')) {
    bot.chat('¡Ni loco duermo en el Nether o el End vos, eso explota!')
    return
  }

  let bedBlock = bot.findBlock({
    maxDistance: 24,
    matching: (b) => Boolean(b && b.name && b.name.endsWith('_bed'))
  })

  if (!bedBlock) {
    bedBlock = await placeBedNearPlayer(username)
    if (!bedBlock) return
  }

  stopCurrentTasks('idle')
  const myToken = taskCancelToken

  try {
    bot.pathfinder.setMovements(safeMovements)
    await bot.pathfinder.goto(new GoalNear(bedBlock.position.x, bedBlock.position.y, bedBlock.position.z, 2))
    if (myToken !== taskCancelToken) return
    await bot.sleep(bedBlock)
    const dimStr = bot.game ? String(bot.game.dimension) : 'overworld'
    waypoints.setWaypoint('casa', bedBlock.position, dimStr)
    console.log(`[Casa] Casa actualizada automáticamente al spawn de la cama en ${formatCoords(bedBlock.position)}`)
    bot.chat(`¡A mimir pue! Guardé mi casa aquí en la cama (${formatCoords(bedBlock.position)}).`)
  } catch (err) {
    bot.chat(`No pude dormir: ${err.message}`)
  } finally {
    if (myToken === taskCancelToken) currentMode = 'guard'
  }
}

async function startBridgeTask(dirName, length = 15) {
  const dirVec = DIRECTIONS[dirName]
  if (!dirVec) {
    bot.chat('Dime la dirección del puente: "puente norte", "puente sur", "puente este" o "puente oeste".')
    return
  }

  stopCurrentTasks('bridge')
  const myToken = taskCancelToken
  bot.chat(`Construyendo puente hacia el ${dirName} (hasta ${length} bloques). Di "para" para detenerme.`)

  let placed = 0
  bot.setControlState('sneak', true)

  try {
    while (myToken === taskCancelToken && currentMode === 'bridge' && placed < length) {
      const blockItem = bot.inventory.items().find((i) => BRIDGE_BLOCKS.includes(i.name))
      if (!blockItem) {
        bot.chat(`Me quedé sin bloques de construcción (puse ${placed}).`)
        break
      }

      await bot.equip(blockItem, 'hand')

      const feet = bot.entity.position.floored()
      const underFeet = bot.blockAt(feet.offset(0, -1, 0))
      const targetPos = feet.offset(dirVec.x, -1, dirVec.z)
      const targetBlock = bot.blockAt(targetPos)

      if (targetBlock && targetBlock.boundingBox === 'empty' && underFeet && underFeet.boundingBox === 'block') {
        try {
          await bot.placeBlock(underFeet, dirVec)
          placed++
        } catch (_) {}
      }

      const nextStep = feet.offset(dirVec.x, 0, dirVec.z)
      const nextGround = bot.blockAt(nextStep.offset(0, -1, 0))
      if (nextGround && nextGround.boundingBox === 'block') {
        bot.pathfinder.setMovements(safeMovements)
        try {
          await bot.pathfinder.goto(new GoalBlock(nextStep.x, nextStep.y, nextStep.z))
        } catch (_) {
          break
        }
      } else {
        bot.chat(`No pude colocar el siguiente bloque del puente hacia el ${dirName}, me detengo para no caer.`)
        break
      }

      await sleep(200)
    }
  } finally {
    bot.setControlState('sneak', false)
    if (myToken === taskCancelToken) {
      currentMode = 'guard'
      bot.chat(`Puente terminado (${placed} bloques puestos).`)
    }
  }
}

async function startFishingTask() {
  const rod = bot.inventory.items().find((i) => i.name === 'fishing_rod')
  if (!rod) {
    bot.chat('Necesito una caña de pescar (fishing_rod) para pescar.')
    return
  }

  stopCurrentTasks('fish')
  const myToken = taskCancelToken
  bot.chat('¡Modo pesca activado! Di "para" cuando quieras que deje de pescar.')

  while (myToken === taskCancelToken && currentMode === 'fish') {
    const currentRod = bot.inventory.items().find((i) => i.name === 'fishing_rod')
    if (!currentRod) {
      bot.chat('Se me acabó la caña de pescar.')
      break
    }
    try {
      await bot.equip(currentRod, 'hand')
      await bot.fish()
    } catch (_) {
      await sleep(1000)
    }
  }

  if (myToken === taskCancelToken && isBotConnected()) {
    await gathering.breedNearbyAnimals().catch(() => {})
    await survival.smeltInNearestFurnace('comida').catch(() => {})
  }
  if (myToken === taskCancelToken) currentMode = 'guard'
}

async function startFarmingTask() {
  stopCurrentTasks('farm')
  const myToken = taskCancelToken
  bot.chat('¡Modo granjero activado! Cosechando cultivos maduros y sembrando tierra arada...')
  console.log('[Granja] Iniciando modo granjero (cosechar + sembrar)...')

  const PLANTABLE_SEEDS = ['wheat_seeds', 'carrot', 'potato', 'beetroot_seeds']
  const skipped = new Set()
  let harvested = 0
  let planted = 0

  while (myToken === taskCancelToken && currentMode === 'farm') {
    if (!bot || !bot._client || bot._client.state !== 'play') break

    const cropBlock = bot.findBlock({
      maxDistance: 24,
      matching: (block) => {
        const info = CROPS_MATURE[block.name]
        if (!info) return false
        const age = block.getProperties ? block.getProperties().age : block.metadata
        if (Number(age) < info.maxAge) return false
        if (block.position && skipped.has(chestPosKey(block.position))) return false
        return true
      }
    })

    if (cropBlock) {
      const key = chestPosKey(cropBlock.position)
      try {
        const info = CROPS_MATURE[cropBlock.name]
        console.log(`[Granja] Yendo a cosechar ${cropBlock.name} en ${formatCoords(cropBlock.position)}...`)
        bot.pathfinder.setMovements(safeMovements)
        try {
          await bot.pathfinder.goto(new GoalNear(cropBlock.position.x, cropBlock.position.y, cropBlock.position.z, 2))
        } catch (_) {
          await bot.pathfinder.goto(new GoalNear(cropBlock.position.x, cropBlock.position.y, cropBlock.position.z, 3))
        }
        if (myToken !== taskCancelToken) return

        const freshCrop = bot.blockAt(cropBlock.position)
        if (!freshCrop || !CROPS_MATURE[freshCrop.name]) continue

        await bot.lookAt(freshCrop.position.offset(0.5, 0.3, 0.5), true)
        await bot.dig(freshCrop)
        harvested++
        console.log(`[Granja] Cosechado ${freshCrop.name} (${harvested} total)`)
        await sleep(220)

        const seedItem = bot.inventory.items().find((i) => i.name === info.seed)
        const farmland = bot.blockAt(cropBlock.position.offset(0, -1, 0))
        if (seedItem && farmland && (farmland.name === 'farmland' || farmland.name === 'soul_sand')) {
          await bot.equip(seedItem, 'hand')
          try {
            await bot.placeBlock(farmland, new Vec3(0, 1, 0))
            planted++
          } catch (_) {}
        }
        await sleep(180)
      } catch (err) {
        skipped.add(key)
        console.log(`[Granja] Omitido cultivo inaccesible en ${formatCoords(cropBlock.position)}: ${err.message}`)
        await sleep(250)
      }
      continue
    }

    const seedInInv = bot.inventory.items().find((i) => PLANTABLE_SEEDS.includes(i.name))
    const wartInInv = bot.inventory.items().find((i) => i.name === 'nether_wart')
    let emptyPlot = null
    let chosenSeed = null

    if (seedInInv) {
      emptyPlot = bot.findBlock({
        maxDistance: 20,
        matching: (block) => {
          if (block.name !== 'farmland') return false
          if (!block.position) return true
          if (skipped.has(chestPosKey(block.position))) return false
          const above = bot.blockAt(block.position.offset(0, 1, 0))
          return Boolean(above && above.name === 'air')
        }
      })
      chosenSeed = seedInInv
    }
    if (!emptyPlot && wartInInv) {
      emptyPlot = bot.findBlock({
        maxDistance: 20,
        matching: (block) => {
          if (block.name !== 'soul_sand') return false
          if (!block.position) return true
          if (skipped.has(chestPosKey(block.position))) return false
          const above = bot.blockAt(block.position.offset(0, 1, 0))
          return Boolean(above && above.name === 'air')
        }
      })
      chosenSeed = wartInInv
    }

    if (emptyPlot && chosenSeed) {
      const key = chestPosKey(emptyPlot.position)
      try {
        console.log(`[Granja] Sembrando ${chosenSeed.name} en ${formatCoords(emptyPlot.position)}...`)
        bot.pathfinder.setMovements(safeMovements)
        try {
          await bot.pathfinder.goto(new GoalNear(emptyPlot.position.x, emptyPlot.position.y + 1, emptyPlot.position.z, 2))
        } catch (_) {
          await bot.pathfinder.goto(new GoalNear(emptyPlot.position.x, emptyPlot.position.y + 1, emptyPlot.position.z, 3))
        }
        if (myToken !== taskCancelToken) return

        const freshPlot = bot.blockAt(emptyPlot.position)
        const above = freshPlot ? bot.blockAt(freshPlot.position.offset(0, 1, 0)) : null
        const freshSeed = bot.inventory.items().find((i) => i.name === chosenSeed.name)
        if (freshPlot && above && above.name === 'air' && freshSeed) {
          await bot.equip(freshSeed, 'hand')
          await bot.lookAt(freshPlot.position.offset(0.5, 1, 0.5), true)
          await bot.placeBlock(freshPlot, new Vec3(0, 1, 0))
          planted++
        }
        await sleep(180)
      } catch (err) {
        skipped.add(key)
        console.log(`[Granja] No pude sembrar en ${formatCoords(emptyPlot.position)}: ${err.message}`)
        await sleep(200)
      }
      continue
    }

    console.log(`[Granja] Terminado: coseché ${harvested}, sembré ${planted}.`)
    bot.chat(
      harvested > 0 || planted > 0
        ? `¡Listo vos! Coseché ${harvested} cultivo(s) y sembré ${planted}. Vuelvo a modo guardia.`
        : 'No veo cultivos maduros ni tierra arada vacía con semillas cerca vos. Vuelvo a modo guardia.'
    )
    break
  }

  if (myToken === taskCancelToken && isBotConnected()) {
    await gathering.breedNearbyAnimals().catch(() => {})
    await survival.smeltInNearestFurnace('comida').catch(() => {})
  }
  if (myToken === taskCancelToken) currentMode = 'guard'
}

function runElytraScan(announceEmpty = true) {
  if (!bot.entity || !bot.registry) return false

  for (const name of HIGH_PRIORITY_BLOCKS) {
    const def = bot.registry.blocksByName[name]
    if (!def) continue
    const block = bot.findBlock({ matching: def.id, maxDistance: SCAN_RADIUS })
    if (block) {
      bot.chat(`¡BARCO DETECTADO! /tp @s ${formatTpCoords(block.position)} (${name})`)
      console.log(`[Radar] BARCO (${name}) en ${formatCoords(block.position)}`)
      return true
    }
  }

  for (const entity of Object.values(bot.entities)) {
    if (!entity || !entity.position) continue
    if (HIGH_PRIORITY_ENTITIES.includes((entity.name || '').toLowerCase()) &&
        bot.entity.position.distanceTo(entity.position) <= SCAN_RADIUS) {
      bot.chat(`¡BARCO DETECTADO! /tp @s ${formatTpCoords(entity.position)} (item_frame)`)
      console.log(`[Radar] BARCO (item_frame) en ${formatCoords(entity.position)}`)
      return true
    }
  }

  for (const name of MEDIUM_PRIORITY_BLOCKS) {
    const def = bot.registry.blocksByName[name]
    if (!def) continue
    const block = bot.findBlock({ matching: def.id, maxDistance: SCAN_RADIUS })
    if (block) {
      const key = `${Math.floor(block.position.x / 64)},${Math.floor(block.position.z / 64)}`
      if (!sweepVisited.has(key)) {
        sweepVisited.add(key)
        bot.chat(`[End City] Detectada (${name}) en: /tp @s ${formatTpCoords(block.position)}`)
      }
      return false
    }
  }

  if (announceEmpty) {
    bot.chat(`Escaneé ${SCAN_RADIUS} bloques y no encontré barcos ni End Cities cerca.`)
  }
  return false
}

function startEndSpiralSweep() {
  stopCurrentTasks('sweep')
  const myToken = taskCancelToken
  sweepVisited.clear()

  const startX = Math.floor(bot.entity.position.x)
  const startZ = Math.floor(bot.entity.position.z)
  const stepSize = 200

  let x = 0
  let z = 0
  let dx = 0
  let dz = -1
  let steps = 0

  bot.chat('¡Iniciando barrido en espiral del End con /tp (requiere que tenga OP)! Di "para" para detenerme.')

  const nextJump = () => {
    if (myToken !== taskCancelToken || currentMode !== 'sweep') return

    const foundShip = runElytraScan(false)
    if (foundShip) {
      bot.chat('¡Encontré un Barco del End! Detengo el barrido aquí para que vengan.')
      currentMode = 'idle'
      return
    }

    if (x === z || (x < 0 && x === -z) || (x > 0 && x === 1 - z)) {
      const tmp = dx
      dx = -dz
      dz = tmp
    }
    x += dx
    z += dz
    steps++

    const tx = startX + x * stepSize
    const tz = startZ + z * stepSize
    console.log(`[Barrido #${steps}] Saltando a ${tx}, 125, ${tz}`)
    bot.chat(`/tp @s ${tx} 125 ${tz}`)

    sweepTimer = setTimeout(nextJump, 2600)
  }

  sweepTimer = setTimeout(nextJump, 1500)
}

function searchBlockPreset(label, blockNames) {
  if (!bot.registry || !bot.registry.blocksByName) return
  const ids = blockNames
    .map((n) => bot.registry.blocksByName[n]?.id)
    .filter((id) => id !== undefined)

  if (!ids.length) return

  const found = bot.findBlock({ matching: ids, maxDistance: 64 })
  if (found) {
    bot.chat(`Encontré ${label} (${found.name}) en ${formatCoords(found.position)} -> /tp @s ${formatTpCoords(found.position)}`)
  } else {
    bot.chat(`No encontré ${label} en un radio de 64 bloques.`)
  }
}

async function dropItemsForPlayer(username, filterKeyword = null) {
  const player = bot.players[username]
  if (player && player.entity) {
    try {
      await bot.lookAt(player.entity.position.offset(0, 1.5, 0), true)
    } catch (_) {}
  }

  const items = bot.inventory.items()
  if (!items.length) {
    bot.chat('No traigo nada en el inventario.')
    return
  }

  let dropped = 0
  for (const item of items) {
    if (filterKeyword) {
      if (filterKeyword.startsWith('exact:')) {
        if (item.name !== filterKeyword.slice(6)) continue
      } else if (!item.name.includes(filterKeyword)) {
        continue
      }
    }
    try {
      await bot.tossStack(item)
      dropped++
    } catch (_) {}
  }

  bot.chat(dropped > 0
    ? `Listo ${username}, solté ${dropped} stack(s) de ítems.`
    : `No tengo ningún ítem que coincida con "${filterKeyword}".`)
}

const ALLOW_TP = process.env.ALLOW_TP !== 'false'
let lastTeleportAt = 0
let lastServerChatOrCmdAt = 0

async function teleportTo(x, y, z) {
  if (!ALLOW_TP || !bot || !bot.entity || !bot._client || bot._client.state !== 'play') return false
  // Minecraft suma +20 ticks (1000ms) al contador anti-spam por cada /tp o chat y expulsa con disconnect.spam al llegar a 200.
  // Espaciar a >= 1150ms garantiza que el contador SIEMPRE baje a 0 y jamás expulse por spam.
  const now = Date.now()
  const lastAny = Math.max(lastTeleportAt, lastServerChatOrCmdAt)
  if (now - lastAny < 1150) {
    await sleep(1150 - (now - lastAny))
  }
  if (!bot || !bot.entity || !bot._client || bot._client.state !== 'play') return false
  let tx = Math.floor(Number(x))
  let ty = Math.floor(Number(y))
  let tz = Math.floor(Number(z))
  if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(tz)) return false

  const bFeet = bot.blockAt(new Vec3(tx, ty, tz))
  const bHead = bot.blockAt(new Vec3(tx, ty + 1, tz))
  if ((bFeet && bFeet.boundingBox === 'block') || (bHead && bHead.boundingBox === 'block')) {
    for (let dy = 1; dy <= 5; dy++) {
      const bf = bot.blockAt(new Vec3(tx, ty + dy, tz))
      const bh = bot.blockAt(new Vec3(tx, ty + dy + 1, tz))
      if ((!bf || bf.boundingBox === 'empty') && (!bh || bh.boundingBox === 'empty')) {
        ty += dy
        break
      }
    }
  }

  const prevPos = bot.entity.position.clone()
  try { bot.pathfinder.setGoal(null) } catch (_) {}
  try { bot.clearControlStates() } catch (_) {}
  lastTeleportAt = Date.now()
  lastServerChatOrCmdAt = lastTeleportAt
  const cmd = `/tp ${bot.username} ${tx} ${ty} ${tz}`
  try {
    if (typeof bot._sendSlashCommand === 'function') bot._sendSlashCommand(cmd)
    else bot.chat(cmd)
  } catch (_) {
    return false
  }
  const t0 = Date.now()
  while (Date.now() - t0 < 550) {
    await sleep(60)
    if (!bot || !bot.entity) return false
    if (bot.entity.position.distanceTo(new Vec3(tx + 0.5, ty, tz + 0.5)) <= 2.5) return true
    if (bot.entity.position.distanceTo(prevPos) >= 2.0) return true
  }
  return Boolean(bot && bot.entity && bot.entity.position.distanceTo(new Vec3(tx + 0.5, ty, tz + 0.5)) <= 3.0)
}

let lastSafeGroundPos = null
let fallStartY = null
let lastEmergencyTpAt = 0
let lastEmergencyChatAt = 0
let lastHazardScanAt = 0

function isDangerousBlockName(name) {
  return name === 'lava' || name === 'flowing_lava' || name === 'fire' || name === 'soul_fire' || name === 'magma_block' || name === 'cactus' || name === 'sweet_berry_bush'
}

function getEmergencySafeSpot(preferHome = false, threatPos = null) {
  if (!bot || !bot.entity) return null
  const dim = bot.game ? String(bot.game.dimension) : 'overworld'
  const curPos = bot.entity.position

  const isWetOrDangerous = (b) => {
    if (!b) return false
    const n = String(b.name || '')
    return isDangerousBlockName(n) || n === 'water' || n === 'flowing_water' || n === 'bubble_column'
  }

  const adjustSafeY = (tx, ty, tz) => {
    const x = Math.floor(tx)
    const y0 = Math.floor(ty)
    const z = Math.floor(tz)
    const baseBlock = bot.blockAt(new Vec3(x, y0, z))
    if (!baseBlock) return { x, y: y0, z }
    for (let dy = 0; dy <= 16; dy++) {
      const bf = bot.blockAt(new Vec3(x, y0 + dy, z))
      const bh = bot.blockAt(new Vec3(x, y0 + dy + 1, z))
      if (
        (!bf || (bf.boundingBox === 'empty' && !isWetOrDangerous(bf))) &&
        (!bh || (bh.boundingBox === 'empty' && !isWetOrDangerous(bh)))
      ) {
        return { x, y: y0 + dy, z }
      }
    }
    return { x, y: y0 + 4, z }
  }

  const isRecentlyUsedSpot = (p) => {
    const now = Date.now()
    return recentEmergencySpots.some((s) =>
      now - s.at < 15000 && Math.hypot(s.x - p.x, s.z - p.z) <= 8
    )
  }

  const isSafeCandidate = (p) => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return false
    if (isRecentlyUsedSpot(p)) return false
    if (threatPos && Math.hypot(p.x - threatPos.x, p.z - threatPos.z) < 6) return false
    const bf = bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)))
    const bh = bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y) + 1, Math.floor(p.z)))
    if (bf && isWetOrDangerous(bf)) return false
    if (bh && isWetOrDangerous(bh)) return false
    return true
  }

  const candidates = []
  const homeWp = waypoints.getWaypoint('casa')
  const validHome = homeWp && (!homeWp.dimension || homeWp.dimension === dim) ? homeWp : null
  const bounds = typeof builder?.getKnownHouseBounds === 'function' ? builder.getKnownHouseBounds() : null
  const houseCenter = bounds
    ? {
        x: bounds.origin.x + Math.floor(bounds.w / 2),
        y: bounds.origin.y,
        z: bounds.origin.z + Math.floor(bounds.l / 2)
      }
    : null
  const validSafeGround = lastSafeGroundPos && lastSafeGroundPos.dim === dim ? lastSafeGroundPos : null

  if (!preferHome) {
    if (validSafeGround) candidates.push(validSafeGround)
    if (validHome) candidates.push(validHome)
    if (houseCenter) candidates.push(houseCenter)
  } else {
    if (validHome && Math.hypot(validHome.x - curPos.x, validHome.z - curPos.z) > 6) candidates.push(validHome)
    if (houseCenter && Math.hypot(houseCenter.x - curPos.x, houseCenter.z - curPos.z) > 6) candidates.push(houseCenter)
    if (validSafeGround && Math.hypot(validSafeGround.x - curPos.x, validSafeGround.z - curPos.z) > 6) candidates.push(validSafeGround)
  }

  for (const c of candidates) {
    if (isSafeCandidate(c)) {
      return adjustSafeY(c.x, c.y, c.z)
    }
  }

  let dx = 24
  let dz = 0
  if (threatPos) {
    const vx = curPos.x - threatPos.x
    const vz = curPos.z - threatPos.z
    const len = Math.hypot(vx, vz) || 1
    dx = Math.round((vx / len) * 24)
    dz = Math.round((vz / len) * 24)
  }
  const ex = Math.floor(curPos.x + dx)
  const ez = Math.floor(curPos.z + dz)
  const baseY = Math.floor(curPos.y)
  for (let y = baseY + 12; y >= baseY - 12; y--) {
    const below = bot.blockAt(new Vec3(ex, y - 1, ez))
    const bf = bot.blockAt(new Vec3(ex, y, ez))
    const bh = bot.blockAt(new Vec3(ex, y + 1, ez))
    if (
      below && below.boundingBox === 'block' && !isDangerousBlockName(below.name) &&
      bf && bf.boundingBox === 'empty' && !isDangerousBlockName(bf.name) &&
      bh && bh.boundingBox === 'empty' && !isDangerousBlockName(bh.name)
    ) {
      return { x: ex, y, z: ez }
    }
  }
  return adjustSafeY(ex, baseY + 2, ez)
}

const recentEmergencySpots = []
let emergencyBurstCount = 0
let emergencyBurstWindowStart = 0

function triggerEmergencyTpRescue(reason, { preferHome = false, threatPos = null, eatAfter = false } = {}) {
  if (!ALLOW_TP || !bot || !bot.entity || !bot._client || bot._client.state !== 'play') return false
  const now = Date.now()
  if (now - emergencyBurstWindowStart > 20000) {
    emergencyBurstCount = 0
    emergencyBurstWindowStart = now
  }
  const minCooldown = emergencyBurstCount >= 4 ? 10000 : emergencyBurstCount >= 2 ? 4500 : 1800
  if (now - lastEmergencyTpAt < minCooldown) return false

  while (recentEmergencySpots.length && now - recentEmergencySpots[0].at > 15000) {
    recentEmergencySpots.shift()
  }
  const cur = bot.entity.position.floored()
  recentEmergencySpots.push({ x: cur.x, y: cur.y, z: cur.z, at: now })

  const spot = getEmergencySafeSpot(preferHome, threatPos)
  if (!spot) return false

  lastEmergencyTpAt = now
  lastTeleportAt = now
  emergencyBurstCount++
  fallStartY = null
  recentEmergencySpots.push({ x: spot.x, y: spot.y, z: spot.z, at: now })

  try { bot.pathfinder.setGoal(null) } catch (_) {}
  try { bot.clearControlStates() } catch (_) {}

  const cmd = `/tp ${bot.username} ${spot.x} ${spot.y} ${spot.z}`
  try {
    if (typeof bot._sendSlashCommand === 'function') bot._sendSlashCommand(cmd)
    else bot.chat(cmd)
  } catch (_) {
    return false
  }

  console.log(`[Rescate-TP] ${reason} -> TP inmediato a X:${spot.x} Y:${spot.y} Z:${spot.z}`)
  if (now - lastEmergencyChatAt >= 8000) {
    lastEmergencyChatAt = now
    try {
      bot.chat(`Rescate TP (${reason}): a salvo en X:${spot.x} Y:${spot.y} Z:${spot.z}.`)
    } catch (_) {}
  }
  if (eatAfter) {
    setTimeout(() => {
      tryEatIfNeeded(true).catch(() => {})
    }, 350)
  }
  return true
}

async function teleportToPlayer(targetName) {
  if (!ALLOW_TP || !bot || !bot.entity || !targetName) return false
  const now = Date.now()
  if (now - lastTeleportAt < 650) await sleep(650 - (now - lastTeleportAt))
  const prevPos = bot.entity.position.clone()
  try { bot.pathfinder.setGoal(null) } catch (_) {}
  try { bot.clearControlStates() } catch (_) {}
  lastTeleportAt = Date.now()
  const cmd = `/tp ${bot.username} ${targetName}`
  try {
    if (typeof bot._sendSlashCommand === 'function') bot._sendSlashCommand(cmd)
    else bot.chat(cmd)
  } catch (_) {
    return false
  }
  const t0 = Date.now()
  while (Date.now() - t0 < 600) {
    await sleep(60)
    if (!bot || !bot.entity) return false
    if (bot.entity.position.distanceTo(prevPos) >= 2.0) return true
  }
  return false
}

const helperCtx = {
  getBot: () => bot,
  getSafeMovements: () => safeMovements,
  getDigMovements: () => digMovements,
  stopCurrentTasks,
  getCancelToken: () => taskCancelToken,
  getMode: () => currentMode,
  setMode: (m) => { currentMode = m },
  setLooting: (v) => { isLooting = Boolean(v) },
  teleportTo,
  teleportToPlayer,
  allowTp: () => ALLOW_TP,
  equipBestWeapon,
  equipBestArmorAndOffhand,
  equipFromList,
  tryEatIfNeeded,
  buildEmergencyBunker,
  openContainerSafe,
  isBadChest,
  sortChestWindow,
  chestPosKey,
  WEAPON_PRIORITY,
  PICKAXE_PRIORITY,
  AXE_PRIORITY,
  HOSTILE_MOB_NAMES,
  DIRECTIONS,
  sleep,
  formatCoords,
  memory,
  waypoints,
  learner
}

const survival = createSurvivalHelpers(helperCtx)
const gathering = createGatheringHelpers(helperCtx)
const chests = createChestHelpers(helperCtx)
const builder = createBuilderHelpers({
  ...helperCtx,
  onEnsureBuildReadiness: async () => {
    await ensureArmorAlways({ force: true, allowChests: true, allowCraft: true }).catch(() => false)
    await autoBootstrapFreshBot()
  },
  onEnsurePickaxe: (minTier = 1) => ensurePickaxeAtAllCosts(minTier)
})
const miner = createMinerHelpers({
  ...helperCtx,
  onReturnHomeDeposit: () => chests.depositInventorySmart(14, false),
  onEnsurePickaxe: (minTier = 1) => ensurePickaxeAtAllCosts(minTier)
})

async function goToCoords(x, y, z, label = null) {
  stopCurrentTasks('travel')
  const myToken = taskCancelToken
  const target = new Vec3(x, y, z)
  const desc = label ? `${label} (${x}, ${y}, ${z})` : `X: ${x}, Y: ${y}, Z: ${z}`

  if (ALLOW_TP && bot && bot.entity && bot.entity.position.distanceTo(target) > 10) {
    const tpOk = await teleportTo(x, y, z)
    if (tpOk) {
      bot.chat(`Llegué a ${desc}.`)
      if (myToken === taskCancelToken) currentMode = 'guard'
      return true
    }
  }

  bot.chat(`Yendo hacia ${desc}...`)

  try {
    for (let leg = 0; leg < 16; leg++) {
      if (myToken !== taskCancelToken || !bot || !bot.entity) return false
      const curPos = bot.entity.position
      const rem = curPos.distanceTo(target)
      if (rem <= 3.5) {
        bot.chat(`¡Llegué a ${desc} pue!`)
        return true
      }
      const stepDist = Math.min(40, rem)
      const dir = target.minus(curPos)
      const stepTarget = rem <= 42
        ? target
        : curPos.offset((dir.x / rem) * stepDist, 0, (dir.z / rem) * stepDist).floored()

      try {
        bot.pathfinder.setMovements(safeMovements)
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(stepTarget.x, stepTarget.y, stepTarget.z, 2)),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 18000))
        ])
      } catch (err) {
        if (myToken !== taskCancelToken) return false
        const msg = err && err.message ? err.message : ''
        if (msg.includes('goal was changed') || msg.includes('timeout')) {
          await sleep(250)
          continue
        }
        try {
          bot.pathfinder.setMovements(digMovements)
          await Promise.race([
            bot.pathfinder.goto(new GoalNear(stepTarget.x, stepTarget.y, stepTarget.z, 2)),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 18000))
          ])
        } catch (err2) {
          if (myToken !== taskCancelToken) return false
          bot.chat(`No pude llegar a ${desc}: ${err2.message}`)
          return false
        }
      }
    }
    if (bot && bot.entity && bot.entity.position.distanceTo(target) <= 6) {
      bot.chat(`¡Llegué a ${desc} pue!`)
      return true
    }
    bot.chat(`Me acerqué bastante a ${desc}, estoy en ${formatCoords(bot.entity.position)}.`)
    return false
  } finally {
    if (myToken === taskCancelToken) currentMode = 'guard'
  }
}

async function goToWaypoint(name) {
  const wp = waypoints.getWaypoint(name)
  if (!wp) {
    const names = Object.keys(waypoints.listWaypoints())
    bot.chat(names.length
      ? `No tengo guardado "${name}". Lugares guardados: ${names.join(', ')}.`
      : `No tengo ningún lugar guardado todavía vos. Usa "guarda casa" para guardar uno.`)
    return false
  }
  return goToCoords(wp.x, wp.y, wp.z, name)
}

async function recoverDeathLoot() {
  const wp = waypoints.getWaypoint('ultima_muerte')
  if (!wp) {
    bot.chat('No tengo registrada ninguna muerte reciente vos.')
    return false
  }
  const arrived = await goToCoords(wp.x, wp.y, wp.z, 'donde morí')
  if (arrived) {
    currentMode = 'guard'
    isLooting = true
    bot.chat('¡Ya llegué a donde morí, recogiendo mi loot!')
  }
  return arrived
}

function pushChatHistory(role, text) {
  chatHistory.push(`${role}: ${text}`)
  if (chatHistory.length > 10) chatHistory.shift()
}

function buildStateSummary() {
  const dim = bot.game ? bot.game.dimension : 'desconocida'
  const posStr = bot.entity ? formatCoords(bot.entity.position) : 'desconocida'
  const arma = bot.heldItem ? bot.heldItem.name : 'ninguna'
  const allies = getVisibleAllies().map((a) => a.name).join(', ') || 'ninguno cerca'
  const invSummary = bot.inventory.items().slice(0, 10).map((i) => `${i.count}x ${i.name}`).join(', ') || 'vacío'
  const wpNames = Object.keys(waypoints.listWaypoints()).join(', ') || 'ninguno'
  return `${posStr} (${dim}), vida ${Math.round(bot.health || 20)}/20, hambre ${bot.food || 20}/20, modo ${currentMode}, autoAntorcha ${autoTorchEnabled ? 'on' : 'off'}, arma ${arma}, jugadores visibles: ${allies}, waypoints: ${wpNames}, inventario: ${invSummary}`
}

async function executeAiAction(action, username) {
  if (!action || !action.name) return
  const args = action.args || {}

  switch (action.name) {
    case 'stop':
      stopCurrentTasks('idle')
      break
    case 'follow':
      stopCurrentTasks('guard')
      isDefendEnabled = true
      followTargetName = args.target === 'all' ? null : username
      break
    case 'attack_mode':
      if (args.mode === 'peaceful') {
        isDefendEnabled = false
        duelPlayerName = null
        currentEnemyId = null
        forcedMobTargetName = null
      } else if (args.mode === 'mob' && args.mob) {
        stopCurrentTasks('guard')
        isDefendEnabled = true
        forcedMobTargetName = String(args.mob).toLowerCase()
      } else {
        stopCurrentTasks('guard')
        isDefendEnabled = true
        attackAllMobs = true
      }
      break
    case 'duel':
    case 'attack_player': {
      const target = String(args.player || username).trim()
      if (/^(others|otros|todos|all|jugadores)$/i.test(target)) {
        stopCurrentTasks('guard')
        isDefendEnabled = true
        pvpAllOthersOwner = username
      } else {
        const matched = findOnlinePlayerByName(target)
        if (matched && matched !== bot.username) {
          stopCurrentTasks('guard')
          isDefendEnabled = true
          duelPlayerName = matched
        }
      }
      break
    }
    case 'loot':
      currentMode = 'guard'
      isLooting = true
      currentEnemyId = null
      await equipBestArmorAndOffhand()
      await equipBestWeapon()
      break
    case 'mine': {
      const mat = String(args.material || 'piedra').toLowerCase()
      const blocks = SEARCH_PRESETS[mat]
      const defaultAmt = mat === 'piedra' ? 640 : mat === 'madera' ? 160 : 32
      if (blocks) await startMiningTask(mat, blocks, Math.max(1, Math.min(Number(args.count) || defaultAmt, 10000)))
      break
    }
    case 'tunnel':
      await gathering.startTunnelMine(String(args.direction || 'norte').toLowerCase(), Math.min(Number(args.length) || 16, 64), args.mode === 'stairs' ? 'stairs' : 'flat')
      break
    case 'deposit_chest':
      await depositInNearestChest()
      break
    case 'sort_chests':
      await organizeNearbyChests(10)
      break
    case 'fetch_chest':
      if (args.item) await survival.fetchItemFromChests(String(args.item), username, 12)
      break
    case 'equip_from_chests':
      await survival.equipFromNearbyChests(args.kind === 'armor' ? 'armor' : 'all', 12)
      break
    case 'place_bed':
      await placeBedNearPlayer(username)
      break
    case 'sleep':
      await sleepInNearestBed(username)
      break
    case 'place_block':
      if (args.block) await survival.placeUtilityBlock(String(args.block), username)
      break
    case 'craft':
      if (args.item) await survival.craftItem(String(args.item), Number(args.count) || 1, username)
      break
    case 'craft_armor':
      await survival.craftMissingArmor(username)
      break
    case 'smelt':
      await survival.smeltInNearestFurnace(args.item ? String(args.item) : null)
      break
    case 'auto_torch':
      autoTorchEnabled = args.enabled !== false
      break
    case 'bridge':
      await startBridgeTask(String(args.direction || 'norte').toLowerCase(), Math.min(Number(args.length) || 15, 64))
      break
    case 'shelter':
      await gathering.buildQuickShelter()
      break
    case 'replace_blocks':
      await builder.replaceBlocksNearby({
        fromMaterial: String(args.from || 'madera'),
        toMaterial: String(args.to || 'piedra'),
        radius: Number(args.radius) || 12
      })
      break
    case 'decorate_house':
      await builder.decorateHouse()
      break
    case 'consolidate_chest_room':
      await chests.consolidateChestRoom(builder.getKnownHouseBounds(), 28)
      break
    case 'build_structure': {
      const bParams = {
        type: String(args.type || 'casa'),
        material: String(args.material || 'piedra'),
        width: Number(args.width) || null,
        length: Number(args.length) || null,
        height: Number(args.height) || null,
        x: Number.isFinite(Number(args.x)) ? Math.floor(Number(args.x)) : null,
        y: Number.isFinite(Number(args.y)) ? Math.floor(Number(args.y)) : null,
        z: Number.isFinite(Number(args.z)) ? Math.floor(Number(args.z)) : null,
        username
      }
      activeUserTask = { kind: 'build', params: bParams, label: `construir ${bParams.type} de ${bParams.material}` }
      await builder.buildStructure(bParams)
      if (!wasDeadBeforeSpawn && !builder.loadActiveBuild() && activeUserTask && activeUserTask.kind === 'build') activeUserTask = null
      break
    }
    case 'resume_build': {
      buildPausedByUser = false
      const wantedType = args.type ? String(args.type) : null
      const ok = await builder.resumeSavedBuild(wantedType)
      if (!ok) bot.chat('No encontré esa obra guardada para retomar.')
      break
    }
    case 'extend_foundation': {
      await builder.extendBuildFoundation({
        targetY: Number.isFinite(Number(args.targetY)) ? Math.floor(Number(args.targetY)) : null,
        material: args.material ? String(args.material) : null
      })
      break
    }
    case 'clear_area':
      await builder.clearArea({
        radius: Number(args.radius) || 4,
        height: Number(args.height) || 3
      })
      break
    case 'build_esplanade':
      await builder.buildOrExpandEsplanade({
        radius: Number(args.radius) || 10,
        width: Number(args.width) || null,
        length: Number(args.length) || null,
        direction: args.direction ? String(args.direction).toLowerCase() : null,
        material: args.material ? String(args.material) : null,
        clearHeight: Number(args.clearHeight) || 5
      })
      break
    case 'fish':
      startFishingTask()
      break
    case 'farm':
      await startFarmingTask()
      break
    case 'hunt':
      await gathering.startHuntFoodTask(Math.min(Number(args.count) || 5, 15))
      break
    case 'breed':
      await gathering.breedNearbyAnimals()
      break
    case 'save_waypoint': {
      const wpName = String(args.name || 'casa').toLowerCase()
      const dim = bot.game ? bot.game.dimension : 'overworld'
      waypoints.setWaypoint(wpName, bot.entity.position, dim)
      break
    }
    case 'go_waypoint':
      if (args.name) await goToWaypoint(String(args.name))
      break
    case 'go_coords':
      if (Number.isFinite(Number(args.x)) && Number.isFinite(Number(args.y)) && Number.isFinite(Number(args.z))) {
        await goToCoords(Math.floor(Number(args.x)), Math.floor(Number(args.y)), Math.floor(Number(args.z)))
      }
      break
    case 'list_waypoints': {
      const all = waypoints.listWaypoints()
      const list = Object.entries(all).map(([k, v]) => `${k} (${v.x},${v.y},${v.z})`).join(' | ')
      bot.chat(list ? `Lugares guardados: ${list}` : 'Aún no tengo lugares guardados vos.')
      break
    }
    case 'recover_death_loot':
      await recoverDeathLoot()
      break
    case 'scan_elytra':
      runElytraScan(true)
      break
    case 'sweep_end':
      startEndSpiralSweep()
      break
    case 'drop':
      await dropItemsForPlayer(username, args.filter ? String(args.filter) : null)
      break
    case 'eat':
      await tryEatIfNeeded(true)
      break
    case 'status':
      reportStatusAndInventory()
      break
    case 'base_work':
      await startBaseWorkerMode()
      break
    case 'autonomous_play':
      startAutonomousPlayMode()
      break
    case 'memory_report':
      bot.chat(memory.formatLearnedSummaryForChat())
      break
    case 'enchant':
      await survival.enchantGearAtNearestTable()
      break
    case 'patrol':
      startPatrolMode()
      break
    case 'trade':
      await inspectAndTradeVillagers()
      break
    default:
      console.log(`[IA] Acción desconocida ignorada: ${action.name}`)
  }
}

async function askGeminiWithActions(username, rawMessage) {
  if (!GEMINI_API_KEY) return false
  console.log(`[IA] Pensando respuesta para ${username}...`)
  const result = await aiBrain.decideReplyAndActions({
    username,
    message: rawMessage,
    stateSummary: buildStateSummary(),
    memorySummary: memory.buildMemorySummaryForAI(),
    chatHistory
  })
  if (!result) {
    console.log('[IA] Sin respuesta de Gemini (rate-limit o error de red).')
    return false
  }

  if (result.reply) {
    pushChatHistory('Gemini', result.reply)
    bot.chat(result.reply)
  }

  let lastRequestedCoords = null
  for (const action of result.actions) {
    try {
      if (action?.name === 'go_coords' && action.args && Number.isFinite(Number(action.args.x)) && Number.isFinite(Number(action.args.y)) && Number.isFinite(Number(action.args.z))) {
        lastRequestedCoords = {
          x: Math.floor(Number(action.args.x)),
          y: Math.floor(Number(action.args.y)),
          z: Math.floor(Number(action.args.z))
        }
      }
      if (action?.name === 'build_structure' && lastRequestedCoords) {
        action.args = action.args || {}
        if (!Number.isFinite(Number(action.args.x))) action.args.x = lastRequestedCoords.x
        if (!Number.isFinite(Number(action.args.y))) action.args.y = lastRequestedCoords.y
        if (!Number.isFinite(Number(action.args.z))) action.args.z = lastRequestedCoords.z
      }
      console.log(`[IA] Ejecutando acción: ${action.name} ${JSON.stringify(action.args || {})}`)
      await executeAiAction(action, username)
    } catch (err) {
      console.error(`[IA] Error ejecutando acción ${action?.name}:`, err.message)
    }
  }
  return true
}

async function handleChatMessage(username, rawMessage, fromQueue = false) {
  const rawNorm = normalizeText(rawMessage)
  console.log(`[Chat] <${username}> ${rawMessage}`)

  const fromPanel = username === 'PanelWeb'
  const senderLow = String(username || '').toLowerCase()
  const TEAM_BOT_NAMES = new Set(['gemini', 'atlas', 'nova', 'geminiminer', 'geminibuilder', 'geminiguard'])
  if (!fromPanel && TEAM_BOT_NAMES.has(senderLow)) {
    return
  }
  if (!fromPanel && ALLOWED_PLAYERS.size > 0 && !ALLOWED_PLAYERS.has(senderLow)) {
    return
  }
  const trimmedRaw = String(rawMessage || '').trim()
  const startsWithBang = trimmedRaw.startsWith('!')
  const myNameLow = String(bot?.username || 'gemini').toLowerCase()
  const mentionsMe = new RegExp(`\\b${myNameLow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(rawNorm)
  const mentionsTeam = /\b(equipo|todos|bots|gemi|bot)\b/.test(rawNorm)
  const mentionsOtherBot = /\b(gemini|atlas|nova)\b/.test(rawNorm) && !mentionsMe && !mentionsTeam
  const mentionsBot = mentionsMe || mentionsTeam

  if (!fromQueue && !fromPanel && mentionsOtherBot) {
    return
  }

  if (!fromQueue && onlyRespondWhenAddressed && !fromPanel && !startsWithBang && !mentionsBot) {
    return
  }

  if (bot && bot.isSleeping) {
    try { await bot.wake(); await sleep(200) } catch (_) {}
  }

  const cleanRawMessage = trimmedRaw
    .replace(/^!\s*/, '')
    .replace(/^@?(?:gemini|gemi|atlas|nova|equipo|todos|bots|bot)\b[\s,:\-]*/i, '')
    .trim()

  if (!fromQueue && /(?:;|,\s*(?:luego|despues|después)\s+|\s+(?:luego|despues|después)\s+)/i.test(cleanRawMessage)) {
    const steps = cleanRawMessage
      .split(/\s*(?:;|,\s*(?:luego|despues|después)\s+|\s+(?:luego|despues|después)\s+)\s*/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
    if (steps.length >= 2) {
      for (const s of steps) {
        commandQueue.push({ sender: username, command: s, addedAt: Date.now() })
      }
      bot.chat(`¡Anotado vos! Puse ${steps.length} misiones en cola: ${steps.join(' → ')}.`)
      processCommandQueue().catch(() => {})
      return
    }
  }
  const text = normalizeText(cleanRawMessage || rawMessage)
  pushChatHistory(username, cleanRawMessage || rawMessage)

  if (!fromPanel && bot && bot.entity && !bot.targetDigBlock && currentEnemyId === null) {
    const speaker = bot.players[username]?.entity
    if (speaker && speaker.position && bot.entity.position.distanceTo(speaker.position) <= 14) {
      bot.lookAt(speaker.position.offset(0, 1.6, 0), false).catch(() => {})
    }
  }

  if (/(escucha todo|responde a todo|modo libre)/.test(text)) {
    onlyRespondWhenAddressed = false
    bot.chat('Va pue, ahora escucho todos los mensajes del chat. Di "gemini solo cuando te llame" para volver a ignorar pláticas.')
    return
  }
  if (/(solo cuando te llame|ignora el chat|no interrumpas|modo prefijo)/.test(text)) {
    onlyRespondWhenAddressed = true
    bot.chat('¡Enterado vos! Solo te hago caso cuando me digas "gemini ...", "bot ..." o "!comando" para no interrumpir.')
    return
  }

  if (/(cancela|borra|elimina|olvida)\s+(?:la\s+|esta\s+)?(obra|casa|construccion|construcción|edificio|plano)/.test(text)) {
    stopCurrentTasks('idle', false, true)
    bot.chat('Obra guardada cancelada.')
    return
  }

  const isDirectStop =
    /^(?:para|para ya|parale|párale|perate|esperate|detente|quieto|espera|esperame|aguanta|calmate|tranquilo|no te muevas|quedate|quedate aqui|quedate quieto|alto|stop|tregua)[!.?\s]*$/.test(text) ||
    /\b(detente|no te muevas|quedate quieto|quedate aqui|para ya|parale|párale|deja de hacer|cancela todo|stop|tregua)\b/.test(text)
  if (isDirectStop) {
    commandQueue.length = 0
    stopCurrentTasks('idle', false, false)
    buildPausedByUser = Boolean(builder.loadActiveBuild())
    bot.chat(buildPausedByUser
      ? `Detenido en ${formatCoords(bot.entity.position)}. Obra en pausa (di "continua la obra" para seguir).`
      : `Detenido en ${formatCoords(bot.entity.position)}.`)
    return
  }

  if (/^(hola|buenas|ey|hey|que onda|que tal|saludos|wenas)(\b|!|\s|$)/.test(text)) {
    bot.chat(`Hola ${username}, listo para órdenes.`)
    return
  }
  if (/\b(gracias|grax|thx|te rifaste|buen bot|crack|god)\b/.test(text)) {
    bot.chat(`De nada, ${username}.`)
    return
  }

  if (/\b(que traes|inventario|como vas|estado|tu vida|cuanta vida)\b/.test(text)) {
    reportStatusAndInventory()
    return
  }
  if (/\b(patrulla|patrullar|vigila la casa|cuida los alrededores)\b/.test(text)) {
    startPatrolMode()
    return
  }
  if (/\b(tradea|tradear|comercia|aldeanos|intercambia)\b/.test(text)) {
    await inspectAndTradeVillagers()
    return
  }
  if (/\b(encanta|encantar|encantamiento|encantamientos)\b/.test(text)) {
    await survival.enchantGearAtNearestTable()
    return
  }
  if (/(crea|haz|craftea|fabrica|consigue|prepara).*(herramienta|herramientas|kit|utiles)/.test(text)) {
    await ensureFullToolKit()
    return
  }
  if (/(que has aprendido|tu memoria|que sabes|aprendizaje|progreso|curr[ií]culo)/.test(text)) {
    const curr = learner.evaluateCurriculum(bot)
    bot.chat(`Progreso: ${curr.progressPct}% (Siguiente meta: ${curr.nextGoal.title}). ${memory.formatLearnedSummaryForChat()}`)
    return
  }
  if (/(campana dragon|campaña dragon|speedrun|mata al dragon|matar al dragon|sobrevivir hasta el dragon|ir al dragon)/.test(text)) {
    startDragonCampaignMode()
    return
  }
  if (/(juega solo|aprende solo|modo autonomo|haz tu vida|juega por tu cuenta)/.test(text)) {
    startAutonomousPlayMode()
    return
  }
  if (/(guardaespaldas|escolta|escoltame|cubreme|protegeme)/.test(text)) {
    const targetUser = fromPanel ? (Object.keys(bot.players).find((n) => n !== bot.username) || username) : username
    startBodyguardMode(targetUser)
    return
  }
  if (/(ponte a trabajar|modo trabajador|cuida la base|mantenimiento|trabaja en la base)/.test(text)) {
    await startBaseWorkerMode()
    return
  }
  if (/(que puedes hacer|ayuda|comandos|como funcionas)/.test(text)) {
    bot.chat('¡Háblame normal o usa: "ordena cofres", "traeme <item>", "craftea <item>", "cocina/funde", "pon cama/antorcha/mesa/horno", "duerme", "refugio", "tunel <dir>", "caza comida", "alimenta animales", "guarda casa", "ve a casa", "ve por tu loot", "mina/tala", "puente", "pesca", "cosecha"!')
    return
  }

  if (/(busca|saca|consigue|equipate|ponte|pontela|agarrate).*(armadur|equipo|casco|pechera|espada|escudo)/.test(text) && /(cofre|busca|consigue|pontela|equipate)/.test(text)) {
    const kind = /(armadur|casco|pechera|pantalon|bota)/.test(text) && !/(espada|arco|escudo|equipo)/.test(text) ? 'armor' : 'all'
    await survival.equipFromNearbyChests(kind, 12)
    return
  }
  if (/\b(agarra|recoge|toma|equipate|ponte|pontela)\b/.test(text) && /(armadur|espada|cosa|item|loot|todo|equipo|arco|escudo|totem)/.test(text)) {
    currentMode = 'guard'
    isLooting = true
    currentEnemyId = null
    const item = findNearestDroppedItem(18)
    if (item) {
      bot.chat(`¡Voy por las cosas del suelo, ${username}!`)
    } else {
      isLooting = false
      await equipBestArmorAndOffhand()
      await equipBestWeapon()
      bot.chat('No veo ítems tirados cerca, pero ya me equipé lo mejor que traigo (armadura, arma y escudo/tótem).')
    }
    return
  }

  if (/(ataca|mata|pelea|pegale|golpea|caza).*(otros jugadores|jugadores|a todos los jugadores)|\b(modo pvp|pvp libre|ataca jugadores)\b/.test(text)) {
    stopCurrentTasks('guard')
    isDefendEnabled = true
    pvpAllOthersOwner = username
    bot.chat(`¡Modo PvP activado vos! Atacaré a cualquier otro jugador que se acerque (a ti no ${username}). Di "para" o "pacifico" para detenerme.`)
    return
  }
  if (/(pelea conmigo|duelo conmigo|pvp conmigo|atacame|pegale a mi|matame)/.test(text)) {
    stopCurrentTasks('guard')
    isDefendEnabled = true
    duelPlayerName = username
    bot.chat(`¡Órale ${username}, dale al duelo! Di "tregua" o "para" cuando te rindas.`)
    return
  }
  const duelOther = text.match(/(?:pelea con|duelo con|pvp con|ataca a|mata a|pegale a|golpea a|caza a|persigue a)\s+([a-z0-9_]+)/)
  if (duelOther) {
    const targetName = duelOther[1]
    const matchedPlayer = findOnlinePlayerByName(targetName)
    if (matchedPlayer && matchedPlayer !== bot.username) {
      stopCurrentTasks('guard')
      isDefendEnabled = true
      duelPlayerName = matchedPlayer
      const visible = Boolean(bot.players[matchedPlayer]?.entity)
      bot.chat(
        visible
          ? `¡Va pue! Voy a atacar a ${matchedPlayer}. (Di "para" para detenerme).`
          : `¡Va pue! En cuanto vea cerca a ${matchedPlayer} lo ataco. (Di "para" para detenerme).`
      )
      return
    }
  }

  if (/\b(siguenos|guardia|acompananos|defiendenos|protegenos|cubrenos)\b/.test(text)) {
    stopCurrentTasks('guard')
    isDefendEnabled = true
    followTargetName = null
    const allies = getVisibleAllies()
    if (!allies.length) {
      const dim = bot.game ? bot.game.dimension : 'desconocida'
      bot.chat(`Modo guardia activo, pero no los veo cerca. Estoy en ${formatCoords(bot.entity.position)} (${dim}). Tráeme con /tp ${bot.username} ${username}`)
    } else {
      bot.chat(`¡A la orden! Veo a ${allies.map((a) => a.name).join(' y ')}. Los sigo y los defiendo.`)
    }
    return
  }

  if (/\b(tp|teletransportate|ven|vente|sigueme|acompaname|defiendeme|protegeme|camina conmigo)\b/.test(text)) {
    stopCurrentTasks('guard')
    isDefendEnabled = true
    followTargetName = username
    const p = bot.players[username]
    const dist = p && p.entity && bot.entity ? Math.round(bot.entity.position.distanceTo(p.entity.position)) : Infinity
    if (ALLOW_TP && !fromPanel && (/\b(tp|teletransportate|ven|vente)\b/.test(text) || dist > 16)) {
      const okTp = await teleportToPlayer(username)
      if (okTp) {
        bot.chat(`Aquí estoy, ${username}.`)
        return
      }
    }
    if (!p || !p.entity) {
      const dim = bot.game ? bot.game.dimension : 'desconocida'
      bot.chat(`No te veo cerca, ${username}. Estoy en ${formatCoords(bot.entity.position)} (${dim}).`)
    } else {
      bot.chat(`Te sigo, ${username} (${dist}m).`)
    }
    return
  }

  if (/\b(madrazos|mata todo|ataca todo|destruye|berserker)\b/.test(text)) {
    stopCurrentTasks('guard')
    isDefendEnabled = true
    attackAllMobs = true
    bot.chat('¡Modo berserker! Me agarro a madrazos con todo lo que no sean ustedes.')
    return
  }
  if (/\b(no ataques|pacifico|no pelees)\b/.test(text)) {
    isDefendEnabled = false
    duelPlayerName = null
    pvpAllOthersOwner = null
    currentEnemyId = null
    forcedMobTargetName = null
    bot.chat('Ok, modo pacífico: solo los sigo sin atacar.')
    return
  }
  if (/\b(ataca|mata|pelea|pegale|dale)\b/.test(text)) {
    stopCurrentTasks('guard')
    isDefendEnabled = true
    const mobMatch = text.match(/\b(enderman|zombie|esqueleto|skeleton|creeper|arana|spider|shulker|slime|bruja|witch|phantom|blaze|pillager|vindicator)\b/)
    if (mobMatch) {
      const mapEs = { esqueleto: 'skeleton', arana: 'spider', bruja: 'witch' }
      forcedMobTargetName = mapEs[mobMatch[1]] || mobMatch[1]
      bot.chat(`¡Voy por ese ${mobMatch[1]}!`)
    } else {
      attackAllMobs = true
      bot.chat('¡Defensa total lista!')
    }
    return
  }

  if (/\b(tala|corta)\b/.test(text) && /(madera|arbol|tronco)/.test(text)) {
    startMiningTask('madera', SEARCH_PRESETS.madera, 48)
    return
  }
  if (/\b(mina|minar|pica|picar|recolecta|busca|ve por|consigue)\b/.test(text) && !/(cofre|cofres|barril|barriles|armadura|elitras|elytra)/.test(text)) {
    const mineKeys = [
      ['diamante', 'diamante'], ['diamantes', 'diamante'],
      ['hierro', 'hierro'], ['oro', 'oro'],
      ['carbon', 'carbon'], ['cobre', 'cobre'],
      ['redstone', 'redstone'], ['lapislazuli', 'lapislazuli'], ['lapis', 'lapislazuli'],
      ['esmeralda', 'esmeralda'], ['esmeraldas', 'esmeralda'],
      ['cuarzo', 'cuarzo'], ['obsidiana', 'obsidiana'],
      ['piedra', 'piedra'], ['netherite', 'netherite'], ['escombros', 'escombros'],
      ['madera', 'madera']
    ]
    for (const [kw, presetKey] of mineKeys) {
      if (text.includes(kw)) {
        const countMatch = text.match(/\b(\d{1,5})\b/)
        const fallbackAmt = presetKey === 'piedra' ? 640 : presetKey === 'madera' ? 160 : 32
        const targetCount = countMatch ? Math.max(1, Math.min(Number(countMatch[1]), 10000)) : fallbackAmt
        startMiningTask(presetKey, SEARCH_PRESETS[presetKey], targetCount)
        return
      }
    }
    if (/\b(mina|minar|pica|picar)\b/.test(text)) {
      bot.chat('Dime qué minar: "pica diamantes", "mina hierro", "mina oro", "mina carbon", "mina redstone", "mina piedra" o "tala madera".')
      return
    }
  }

  if (/(ordena|organiza|acomoda|arregla).*(cofre|cofres|barril|barriles|cosas|inventario|items|bloques)/.test(text)) {
    await organizeNearbyChests(12)
    return
  }
  if (/(guarda|deposita|mete).*(cofre|cofres|barril|barriles|cosas|inventario|todo)/.test(text)) {
    const depositAll = /\b(todo|toda|entero|completo|vacia)\b/.test(text)
    await depositInNearestChest(depositAll)
    return
  }
  const searchInChestMatch = text.match(/\b(?:busca|encuentra|checa|revisa)\s+(?:un |una |unos |unas |el |la |los |las )?([a-z0-9_ ]+?)\s+(?:en|dentro de)\s+(?:el |los |un |unos )?(?:cofres?|barriles?)\b/)
  if (searchInChestMatch) {
    const query = searchInChestMatch[1].trim()
    if (query) {
      await survival.fetchItemFromChests(query, username, 12)
      return
    }
  }
  const fetchMatch = text.match(/(?:traeme|saca|busca en cofres?)\s+(?:un |una |unos |unas |el |la |los |las )?([a-z0-9_ ]+)/)
  if (fetchMatch && !/(elitras|elytra|barco|end city)/.test(text)) {
    const query = fetchMatch[1].replace(/\b(del?|en|el|la|los|las|cofres?|barriles?)\b/g, '').trim()
    if (query) {
      await survival.fetchItemFromChests(query, username, 12)
      return
    }
  }
  if (/(preparate|armate bien|equipate bien|hazte todo lo que necesites)/.test(text)) {
    bot.chat('¡Va pue! Reviso qué me falta (armadura, espada, escudo, pico, antorchas, pan) y me lo crafteo...')
    await autoMaintainEssentials(true)
    return
  }
  if (/(craftea|fabrica|hazme|hazte|crea|create|crearte|arma).*(armadura|piezas de armadura)/.test(text)) {
    await survival.craftMissingArmor(username)
    return
  }
  const craftMatch = text.match(/\b(?:craftea|fabrica|hazme|hazte|crea|create|crearte)\s+(?:(\d+)\s+)?(?:un |una |unos |unas |el |la |los |las )?([a-z0-9_ ]+)/)
  if (craftMatch && !/(puente|casita|refugio|casa|torre|muro|pared|piso|plataforma|techo)/.test(text)) {
    const qty = craftMatch[1] ? Number(craftMatch[1]) : 1
    const itemQuery = craftMatch[2].trim()
    await survival.craftItem(itemQuery, qty, username)
    return
  }
  if (/\b(cocina|funde|hornea|horno)\b/.test(text) && !/\b(pon|pone|coloca|craftea)\b/.test(text)) {
    const kw = text.includes('hierro') ? 'hierro' : text.includes('oro') ? 'oro' : (text.includes('comida') || text.includes('carne')) ? 'comida' : null
    await survival.smeltInNearestFurnace(kw)
    return
  }
  if (/(pon|pone|coloca|instala|arma).*(cama)/.test(text)) {
    await placeBedNearPlayer(username)
    return
  }
  const placeBlockMatch = text.match(/\b(?:pon|pone|coloca)\s+(?:un |una )?(antorcha|antorchas|mesa de crafteo|mesa|horno|cofre|barril)\b/)
  if (placeBlockMatch) {
    await survival.placeUtilityBlock(placeBlockMatch[1], username)
    return
  }
  if (/\b(duerme|dormir|a dormir|acuestate|mimir)\b/.test(text)) {
    await sleepInNearestBed(username)
    return
  }
  if (/(auto antorcha|antorchas auto|ilumina|no ilumines)/.test(text)) {
    autoTorchEnabled = !/(no ilumines|apaga|off|desactiva)/.test(text)
    bot.chat(autoTorchEnabled
      ? '¡Auto-antorchas activadas vos! Pondré antorchas cuando esté oscuro.'
      : 'Auto-antorchas desactivadas.')
    return
  }

  const replaceMatch = text.match(/\b(?:remplaza|reemplaza|cambia|sustituye)\s+(.+?)\s+por\s+(.+)/)
  if (replaceMatch) {
    const fromMaterial = replaceMatch[1].trim()
    const toMaterial = replaceMatch[2].trim()
    await builder.replaceBlocksNearby({ fromMaterial, toMaterial, radius: 12 })
    return
  }
  if (/(explora|explorador|cartografo|cartógrafo|busca aldeas|busca estructuras|busca templos)/.test(text)) {
    startExplorerMode()
    return
  }
  if (/(caza\s*boss|mata\s*(?:al\s*)?dragon|mata\s*(?:al\s*)?wither|defiende\s*raid|caza\s*pillager|modo\s*boss)/.test(text)) {
    const hint = text.includes('dragon') ? 'dragon' : text.includes('wither') ? 'wither' : text.includes('raid') || text.includes('pillager') ? 'pillager' : ''
    startBossHunterMode(hint)
    return
  }
  if (/(pesca\s*afk|granja\s*de\s*pesca|pesca\s*tesoros|pesca\s*libros)/.test(text)) {
    startAfkFishingMode()
    return
  }
  if (/(lista\s*planos|planos\s*disponibles|que\s*planos\s*tienes|schematics)/.test(text)) {
    const list = schematics.listSchematics()
    bot.chat(list.length
      ? `Planos en schematics/: ${list.join(', ')}. Usa "construye plano <nombre>".`
      : 'La carpeta schematics/ está vacía. Coloca archivos .schem, .litematic o .json ahí y dime "construye plano <nombre>".')
    return
  }
  const importPlanMatch = text.match(/\b(?:construye|importa|carga|arma)\s+(?:el\s+)?(?:plano|schematic|schem|litematic)\s+(.+)/)
  if (importPlanMatch) {
    const fname = importPlanMatch[1].trim()
    try {
      const loaded = await schematics.loadSchematicFile(fname)
      await builder.buildCustomPlan({ name: loaded.name, entries: loaded.entries, fallbackMaterial: 'piedra' })
    } catch (err) {
      bot.chat(`No pude cargar el plano: ${err.message}`)
    }
    return
  }
  const aiDesignMatch = text.match(/\b(?:disena|diseña)(?:\s+y\s+construye)?\s+(.+)/)
  if (aiDesignMatch) {
    const desc = aiDesignMatch[1].trim()
    bot.chat(`¡Órale vos! Diseñando plano 3D con IA para "${desc}"...`)
    try {
      const bp = await aiBuilder.generate3DBlueprint(desc, 'cobblestone')
      if (!bp.entries.length) {
        bot.chat('La IA no devolvió bloques para ese diseño, intenta describirlo más claro.')
        return
      }
      await builder.buildCustomPlan({ name: bp.name, entries: bp.entries, fallbackMaterial: 'piedra' })
    } catch (err) {
      bot.chat(`No pude diseñar el plano con IA: ${err.message}`)
    }
    return
  }
  if (/(sala de cofres|reacomoda.*cofre|consolida.*cofre|rompe.*cofres? viej|junta.*cofre|arregla.*cofre)/.test(text)) {
    activeUserTask = { kind: 'chest_room', params: {}, label: 'sala de cofres' }
    await chests.consolidateChestRoom(builder.getKnownHouseBounds(), 28)
    if (activeUserTask && activeUserTask.kind === 'chest_room') activeUserTask = null
    return
  }
  if (/(extiende|expande|baja|rellena|haz|pon).*(cimientos|base|pilares|debajo de la (obra|catedral|casa|castillo|construccion|construcción))|(expande|extiende|baja).*(construccion|construcción|catedral|obra).*(abajo|suelo|tierra|hasta\s*(?:y\s*=?\s*)?-?\d+)/.test(text)) {
    const yMatch = text.match(/(?:hasta|a)\s*(?:y\s*=?\s*)?(-?\d+)/)
    const targetY = yMatch ? Number(yMatch[1]) : null
    await builder.extendBuildFoundation({ targetY })
    return
  }
  if (/(verifica|revisa|audita|repara|corrige|arregla).*(obra|construccion|construcción|casa|castillo|ciudadela|piramide|catedral|torre|mansion|huecos|sobrantes)|(quita|limpia).*(sobrantes|bloques de mas|bloques de más)|(rellena|tapa).*(huecos|agujeros|faltantes)/.test(text)) {
    await builder.verifyAndRepairBuild()
    return
  }
  if (/(decora.*(casa|catedral|castillo|ciudadela|piramide|pirámide|torre|megatorre|rascacielos|coliseo|templo|mansion|mansión|fortaleza|obra|construccion|construcción|interior)|termina.*(detalles|acabados)|acabados.*(casa|obra|catedral|castillo)|pon (puertas|antorchas|decoracion|decoración|muebles|alfombra)|arregla.*escalera|mejora.*escalera)/.test(text)) {
    await builder.decorateStructure()
    return
  }
  if (/(sigue|sigan|continua|continúa|continuen|continúen|reanuda|reanuden|retoma|retomen|termina|acaba).*(construy|casa|obra|edificio|castillo|mansion|piramide|coliseo|templo|torre|ciudadela|catedral)/.test(text)) {
    buildPausedByUser = false
    const wantedMatch = text.match(/\b(gran piramide|megapiramide|catedral gotica|megacatedral|ciudadela|megatorre|babel|zigurat|casa|torre|muro|pared|piso|plataforma|techo|castillo|mansion|piramide|coliseo|arena|templo|catedral|rascacielos|faro|fortaleza|muralla)\b/)
    const wantedType = wantedMatch ? wantedMatch[1] : null
    const ok = await builder.resumeSavedBuild(wantedType)
    if (!ok) {
      const fallbackMatch = text.match(/\b(gran piramide|megapiramide|catedral gotica|megacatedral|ciudadela|megatorre|babel|zigurat|casa|torre|muro|pared|piso|plataforma|techo|castillo|mansion|piramide|coliseo|arena|templo|catedral|rascacielos|faro|fortaleza|muralla)(?:\s+de\s+([a-z0-9_ ]+))?/)
      if (fallbackMatch) {
        const structType = fallbackMatch[1]
        const material = fallbackMatch[2] ? fallbackMatch[2].trim() : 'piedra'
        const bParams = { type: structType, material, username }
        activeUserTask = { kind: 'build', params: bParams, label: `construir ${structType} de ${material}` }
        await builder.buildStructure(bParams)
        if (!wasDeadBeforeSpawn && !builder.loadActiveBuild() && activeUserTask && activeUserTask.kind === 'build') activeUserTask = null
      } else {
        bot.chat('No tengo ninguna obra pendiente guardada en disco.')
      }
    }
    return
  }
  if (/(portal.*nether|portal del nether|construye.*portal|haz.*portal|crea.*portal)/.test(text)) {
    await builder.buildNetherPortal(username)
    return
  }
  const buildStructMatch = text.match(/\b(?:construye|hazme|haz|arma|edifica|crea)\s+(?:un |una )?(gran piramide|megapiramide|catedral gotica|megacatedral|ciudadela|megatorre|babel|zigurat|casa|torre|muro|pared|piso|plataforma|techo|castillo|mansion|piramide|coliseo|arena|templo|catedral|rascacielos|faro|fortaleza|muralla)(?:\s+de\s+([a-z0-9_ ]+?))?(?:\s+en\s+(-?\d+)\s+(-?\d+)\s+(-?\d+))?(?:\s|$)/)
  if (buildStructMatch) {
    buildPausedByUser = false
    const structType = buildStructMatch[1]
    const material = buildStructMatch[2] ? buildStructMatch[2].trim() : 'piedra'
    const bx = buildStructMatch[3] !== undefined ? Number(buildStructMatch[3]) : null
    const by = buildStructMatch[4] !== undefined ? Number(buildStructMatch[4]) : null
    const bz = buildStructMatch[5] !== undefined ? Number(buildStructMatch[5]) : null
    const bParams = { type: structType, material, x: bx, y: by, z: bz, username }
    activeUserTask = { kind: 'build', params: bParams, label: `construir ${structType} de ${material}` }
    await builder.buildStructure(bParams)
    if (!wasDeadBeforeSpawn && !builder.loadActiveBuild() && activeUserTask && activeUserTask.kind === 'build') activeUserTask = null
    return
  }
  if (/\b(explanada|expande.*(explanada|terreno|piso|plataforma|suelo)|agranda.*(explanada|piso|terreno)|extiende.*(explanada|piso|terreno)|aplana.*(terreno|todo|zona|montana|montaña|colina)|nivela.*(terreno|zona|piso))\b/.test(text)) {
    const dimMatch = text.match(/(\d+)\s*[xX×]\s*(\d+)/)
    const numMatch = text.match(/\b(\d+)\b/)
    const dirMatch = text.match(/\b(norte|sur|este|oeste)\b/)
    const matMatch = text.match(/\bde\s+(tierra|piedra|madera|adoquin|arena|cuarzo|ladrillo)\b/)
    const wVal = dimMatch ? Number(dimMatch[1]) : null
    const lVal = dimMatch ? Number(dimMatch[2]) : null
    const rVal = !dimMatch && numMatch ? Number(numMatch[1]) : 10
    await builder.buildOrExpandEsplanade({
      radius: rVal,
      width: wVal,
      length: lVal,
      direction: dirMatch ? dirMatch[1] : null,
      material: matMatch ? matMatch[1] : null,
      clearHeight: 6
    })
    return
  }
  if (/\b(aplana|nivela|limpia el terreno|limpia esta zona|despeja)\b/.test(text)) {
    await builder.buildOrExpandEsplanade({ radius: 8, clearHeight: 5 })
    return
  }
  if (/\b(refugio|casita)\b/.test(text)) {
    gathering.buildQuickShelter()
    return
  }
  if (/\b(tunel|escalera hacia abajo|mina tunel)\b/.test(text)) {
    const dirMatch = text.match(/\b(norte|sur|este|oeste)\b/)
    const isStairs = /escalera/.test(text)
    gathering.startTunnelMine(dirMatch ? dirMatch[1] : null, 16, isStairs ? 'stairs' : 'flat')
    return
  }
  if (/\b(puente|construye puente|haz puente)\b/.test(text)) {
    const dirMatch = text.match(/\b(norte|sur|este|oeste)\b/)
    startBridgeTask(dirMatch ? dirMatch[1] : null, 15)
    return
  }

  if (/\b(pesca|pescar)\b/.test(text)) {
    startFishingTask()
    return
  }
  if (/\b(cosecha|cosechar|granja|cultivos|cultiva|cultivar|siembra|sembrar)\b/.test(text)) {
    startFarmingTask()
    return
  }
  if (/\b(caza|cazar)\b/.test(text)) {
    gathering.startHuntFoodTask(5)
    return
  }
  if (/\b(alimenta|reproduce|da de comer)\b/.test(text) && /(animal|vaca|cerdo|oveja|pollo|granja)/.test(text)) {
    await gathering.breedNearbyAnimals()
    return
  }

  if (/(ve por tu loot|recupera tu loot|donde moriste|busca tu loot)/.test(text)) {
    await recoverDeathLoot()
    return
  }
  const saveWpMatch = text.match(/\b(?:guarda|marca)\s+(?:lugar\s+|punto\s+|waypoint\s+)?([a-z0-9_]+)$/)
  if (saveWpMatch && !/(cofre|barril|todo)/.test(saveWpMatch[1])) {
    const wpName = saveWpMatch[1]
    const dim = bot.game ? bot.game.dimension : 'overworld'
    const saved = waypoints.setWaypoint(wpName, bot.entity.position, dim)
    bot.chat(`¡Listo vos! Guardé "${wpName}" en X: ${saved.x}, Y: ${saved.y}, Z: ${saved.z}.`)
    return
  }
  if (/\b(waypoints|lugares guardados|mis lugares)\b/.test(text)) {
    const all = waypoints.listWaypoints()
    const list = Object.entries(all).map(([k, v]) => `${k} (${v.x},${v.y},${v.z})`).join(' | ')
    bot.chat(list ? `Lugares guardados: ${list}` : 'Aún no tengo lugares guardados vos. Di "guarda casa" para guardar uno.')
    return
  }
  const goCoordsMatch = text.match(/\b(?:ve a|ir a|camina a)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\b/)
  if (goCoordsMatch) {
    await goToCoords(Number(goCoordsMatch[1]), Number(goCoordsMatch[2]), Number(goCoordsMatch[3]))
    return
  }
  const goWpMatch = text.match(/\b(?:ve a|ir a|regresa a|vuelve a)\s+(?:la |el )?([a-z0-9_]+)$/)
  if (goWpMatch) {
    await goToWaypoint(goWpMatch[1])
    return
  }

  if (/(barre el end|barrido|espiral|busca elitras auto)/.test(text)) {
    startEndSpiralSweep()
    return
  }

  if (/(donde estas|donde andas|ubicacion|coordenadas|coords|\bdonde\b)/.test(text)) {
    const dim = bot.game ? bot.game.dimension : 'desconocida'
    const allies = getVisibleAllies().map((a) => a.name)
    bot.chat(`Estoy en ${formatCoords(bot.entity.position)} (${dim}) | Modo: ${currentMode} | Veo a: ${allies.length ? allies.join(', ') : 'nadie cerca'}.`)
    return
  }
  if (/(como estas|tu vida|cuanta vida|hambre|\bestado\b)/.test(text)) {
    const arma = bot.heldItem ? bot.heldItem.name : 'manos vacías'
    bot.chat(`Vida: ${Math.round(bot.health)}/20 | Hambre: ${bot.food}/20 | Arma: ${arma} | Modo: ${currentMode}.`)
    return
  }
  if (/(que tienes|inventario|que traes|items|objetos)/.test(text)) {
    const items = bot.inventory.items()
    if (!items.length) {
      bot.chat('Inventario vacío. Tírame espada, arco, escudo, armadura, pico o comida y me los equipo.')
    } else {
      const summary = items.slice(0, 8).map((i) => `${i.count}x ${i.name}`).join(', ')
      bot.chat(`Traigo: ${summary}${items.length > 8 ? ` (+${items.length - 8} más)` : ''}.`)
    }
    return
  }

  if (/(dame|suelta|tira|dropea)/.test(text)) {
    if (/\btodo\b/.test(text)) await dropItemsForPlayer(username, null)
    else if (/diamantes?/.test(text)) await dropItemsForPlayer(username, 'exact:diamond')
    else if (/hierro/.test(text)) await dropItemsForPlayer(username, 'iron')
    else if (/oro/.test(text)) await dropItemsForPlayer(username, 'gold')
    else if (/carbon/.test(text)) await dropItemsForPlayer(username, 'coal')
    else if (/esmeraldas?/.test(text)) await dropItemsForPlayer(username, 'exact:emerald')
    else if (/redstone/.test(text)) await dropItemsForPlayer(username, 'redstone')
    else if (/lapis/.test(text)) await dropItemsForPlayer(username, 'lapis_lazuli')
    else if (/madera|tronco|tablones/.test(text)) await dropItemsForPlayer(username, 'planks')
    else if (/piedra|adoquin/.test(text)) await dropItemsForPlayer(username, 'cobblestone')
    else if (/comida|carne|pan/.test(text)) await dropItemsForPlayer(username, 'cooked_')
    else if (/antorchas?/.test(text)) await dropItemsForPlayer(username, 'torch')
    else if (/espada/.test(text)) await dropItemsForPlayer(username, 'sword')
    else if (/pico/.test(text)) await dropItemsForPlayer(username, 'pickaxe')
    else if (/hacha/.test(text)) await dropItemsForPlayer(username, 'axe')
    else await dropItemsForPlayer(username, null)
    return
  }
  if (/\b(come|comer|alimentate)\b/.test(text)) {
    const ate = await tryEatIfNeeded(true)
    bot.chat(ate ? 'Listo, ya comí.' : 'No pude comer (o no traigo comida o ya estoy lleno).')
    return
  }
  if (/\b(salta|brinca)\b/.test(text)) {
    bot.setControlState('jump', true)
    setTimeout(() => bot.setControlState('jump', false), 350)
    bot.chat('¡Brinco!')
    return
  }
  if (/\b(mirame|voltea)\b/.test(text)) {
    const p = bot.players[username]
    if (p && p.entity) {
      await bot.lookAt(p.entity.position.offset(0, 1.6, 0), true)
      bot.chat(`Te estoy viendo, ${username}.`)
    }
    return
  }
  if (/\b(agachate|shift)\b/.test(text)) {
    const sneaking = !bot.getControlState('sneak')
    bot.setControlState('sneak', sneaking)
    bot.chat(sneaking ? 'Agachado.' : 'Ya me paré.')
    return
  }

  if (/(escanear|elitras|elytra|barco|end city)/.test(text)) {
    runElytraScan(true)
    return
  }
  if (/\b(busca|encuentra|hay)\b/.test(text)) {
    for (const [key, blocks] of Object.entries(SEARCH_PRESETS)) {
      if (text.includes(key)) {
        searchBlockPreset(key, blocks)
        return
      }
    }
  }

  if (GEMINI_API_KEY) {
    const handled = await askGeminiWithActions(username, cleanRawMessage || rawMessage)
    if (handled) return
  }

  if (/\b(bot|gemini)\b/.test(text) || text.endsWith('?')) {
    bot.chat(`¿Qué onda ${username}? Si ocupas algo dime "ayuda" para ver todo lo que puedo hacer.`)
  }
}

let reconnectAttempts = 0
let wasDeadBeforeSpawn = false
let isMainTickRunning = false
let watchdogLastPos = null
let watchdogLastMoveAt = Date.now()
let watchdogLastInvSig = ''

function stopTimers() {
  isMainTickRunning = false
  if (tickEndInterval) {
    clearInterval(tickEndInterval)
    tickEndInterval = null
  }
  if (mainInterval) {
    clearInterval(mainInterval)
    mainInterval = null
  }
  if (sweepTimer) {
    clearTimeout(sweepTimer)
    sweepTimer = null
  }
  if (spawnResumeTimer) {
    clearTimeout(spawnResumeTimer)
    spawnResumeTimer = null
  }
  if (spawnRoleTimer) {
    clearTimeout(spawnRoleTimer)
    spawnRoleTimer = null
  }
}

function scheduleReconnect(reason, delayMs = 4000) {
  if (isShuttingDown || reconnectTimer) return
  const effectiveDelay = Math.min(30000, Math.round(delayMs * Math.pow(1.5, Math.min(reconnectAttempts, 5))))
  reconnectAttempts++
  console.log(`[Reconexión] Intento #${reconnectAttempts} en ${Math.round(effectiveDelay / 1000)}s (motivo: ${reason})...`)
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    if (!isShuttingDown) startBot()
  }, effectiveDelay)
}

let lastServerPacketAt = Date.now()
let busyActionSince = 0

// ===== Supervisor de obra persistente =====
let buildPausedByUser = false
let buildSupervisorRunning = false
let buildSupervisorIdleSince = 0
let buildSupervisorAttempts = 0
let buildSupervisorNextAt = 0
let buildSupervisorLastPlaced = -1

async function superviseActiveBuild() {
  if (!isBotConnected()) return
  if (buildSupervisorRunning || buildPausedByUser || isRecoveringFromDeath) return

  const progress = builder.getBuildProgress()
  if (progress.active) {
    if (progress.placed !== buildSupervisorLastPlaced) {
      buildSupervisorLastPlaced = progress.placed
      buildSupervisorAttempts = 0
    }
    buildSupervisorIdleSince = 0
    return
  }

  const saved = builder.loadActiveBuild()
  if (!saved || !saved.origin) {
    buildSupervisorAttempts = 0
    buildSupervisorIdleSince = 0
    return
  }
  const dim = bot.game ? String(bot.game.dimension) : 'overworld'
  if (saved.dimension && saved.dimension !== dim) return
  if (bot.entity.position.distanceTo(new Vec3(saved.origin.x, saved.origin.y, saved.origin.z)) > 220) {
    return
  }

  const isIdle = (currentMode === 'guard' || currentMode === 'idle') &&
    !isBusyAction && currentEnemyId === null && !bot.currentWindow && !bot.isSleeping &&
    !pendingResumeMine && !(activeUserTask && activeUserTask.kind !== 'build') &&
    (bot.health || 0) > 8
  if (!isIdle) {
    buildSupervisorIdleSince = 0
    return
  }

  const now = Date.now()
  if (!buildSupervisorIdleSince) buildSupervisorIdleSince = now
  if (now - buildSupervisorIdleSince < 6000 || now < buildSupervisorNextAt) return

  buildSupervisorRunning = true
  buildSupervisorAttempts++
  const backoff = [6000, 15000, 30000, 60000][Math.min(buildSupervisorAttempts - 1, 3)]
  buildSupervisorNextAt = now + backoff
  console.log(`[Supervisor] Obra pendiente (${saved.type} en X:${saved.origin.x} Y:${saved.origin.y} Z:${saved.origin.z}). Retomando automáticamente (intento ${buildSupervisorAttempts})...`)
  if (buildSupervisorAttempts === 1) bot.chat(`Retomando ${saved.type}...`)

  activeUserTask = {
    kind: 'build',
    params: {
      type: saved.type,
      material: saved.material,
      username: saved.username,
      resumeOrigin: saved.origin,
      chosenBlock: saved.chosenBlock,
      width: saved.width,
      length: saved.length,
      height: saved.height
    },
    label: `construir ${saved.type} de ${saved.material}`
  }

  builder.resumeSavedBuild()
    .catch((err) => console.error('[Supervisor] Error retomando obra:', err && err.message ? err.message : err))
    .finally(() => {
      buildSupervisorRunning = false
      buildSupervisorIdleSince = 0
      if (!builder.loadActiveBuild()) {
        buildSupervisorAttempts = 0
        if (activeUserTask && activeUserTask.kind === 'build') activeUserTask = null
      }
    })
}

async function checkActivityWatchdog() {
  if (!bot || !bot.entity || !bot._client || bot._client.state !== 'play') return

  if (isBusyAction) {
    if (!busyActionSince) busyActionSince = Date.now()
    else if (Date.now() - busyActionSince > 18000) {
      console.log('[Watchdog] isBusyAction bloqueado >18s, liberando automáticamente...')
      isBusyAction = false
      busyActionSince = 0
    }
  } else {
    busyActionSince = 0
  }

  if (Date.now() - lastServerPacketAt > 75000) {
    lastServerPacketAt = Date.now()
    console.log('[Watchdog] Más de 75s sin paquetes del servidor/ViaProxy. Reconectando automáticamente...')
    stopTimers()
    try { bot.end('socket_silence') } catch (_) {}
    scheduleReconnect('socket_silence', 4000)
    return
  }

  if (currentMode === 'guard' && currentEnemyId === null && !isBusyAction && !bot.pathfinder.isMoving()) {
    if (!checkActivityWatchdog._lastAfkAt) checkActivityWatchdog._lastAfkAt = Date.now()
    if (Date.now() - checkActivityWatchdog._lastAfkAt > 45000) {
      checkActivityWatchdog._lastAfkAt = Date.now()
      try {
        const ny = (bot.entity.yaw || 0) + (Math.random() < 0.5 ? 0.12 : -0.12)
        bot.look(ny, bot.entity.pitch || 0, false).catch(() => {})
      } catch (_) {}
    }
  }

  const activeModes = new Set(['mine', 'build', 'bridge', 'farm', 'worker', 'gather', 'travel'])
  if (!activeModes.has(currentMode)) {
    watchdogLastPos = bot.entity.position.clone()
    watchdogLastMoveAt = Date.now()
    return
  }

  const pos = bot.entity.position
  const invSig = bot.inventory.items().map((i) => `${i.name}:${i.count}`).join(',')
  const isDigging = Boolean(bot.targetDigBlock)

  if (!watchdogLastPos || pos.distanceTo(watchdogLastPos) > 0.6 || invSig !== watchdogLastInvSig || isDigging) {
    watchdogLastPos = pos.clone()
    watchdogLastInvSig = invSig
    watchdogLastMoveAt = Date.now()
    return
  }

  if (Date.now() - watchdogLastMoveAt > 75000) {
    watchdogLastMoveAt = Date.now()
    console.log(`[Watchdog] Bot congelado >75s en modo "${currentMode}" en ${formatCoords(pos)}. Intentando recuperación automática...`)
    try { bot.stopDigging() } catch (_) {}
    try { bot.pathfinder.setGoal(null) } catch (_) {}
    try { bot.clearControlStates() } catch (_) {}
    if (currentMode === 'mine' && pendingResumeMine) {
      const resume = { ...pendingResumeMine }
      console.log(`[Watchdog] Reiniciando expedición de minería (${resume.label})...`)
      startMiningTask(resume.label, resume.blockNames, resume.maxCount).catch(() => {})
    } else if (currentMode === 'bridge' && builder.loadActiveBuild()) {
      console.log('[Watchdog] Reiniciando construcción trabada desde active_build.json...')
      builder.resumeSavedBuild().catch(() => {})
    }
  }
}

function startBot() {
  stopTimers()
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }

  console.log(`[Conexión] Conectando ${BOT_CONFIG.username} a ${BOT_CONFIG.host}:${BOT_CONFIG.port} (v${BOT_CONFIG.version || 'auto'})...`)
  try {
    bot = mineflayer.createBot(BOT_CONFIG)
  } catch (err) {
    const msg = err && err.message ? err.message : String(err)
    console.error(`[Conexión] Error en el bot: ${msg}`)
    if (/unsupported protocol version|No data available for version/i.test(msg)) {
      console.error(`[Conexión] La versión "${BOT_CONFIG.version}" no es soportada directamente por Mineflayer; se requiere ViaProxy (traduciendo a 1.21.11).`)
      return
    }
    scheduleReconnect('create_bot_error', 5000)
    return
  }
  bot.setMaxListeners(30)
  bot.loadPlugin(pathfinder)

  let loginWatchdog = setTimeout(() => {
    loginWatchdog = null
    if (isShuttingDown) return
    console.warn('[Conexión] Sin respuesta de ViaProxy/servidor tras 20s (revisa si ViaProxy quedó colgado o el servidor está apagado). Reintentando...')
    try { bot.end('login_timeout') } catch (_) {}
    scheduleReconnect('login_timeout', 4000)
  }, 20000)

  bot.once('login', () => {
    if (typeof bot.chat === 'function' && !bot._chatLoggedWrapped) {
      const originalChat = bot.chat.bind(bot)
      bot._sendSlashCommand = (cmd) => {
        lastServerChatOrCmdAt = Date.now()
        return originalChat(String(cmd || '').trim())
      }
      let lastChatSentAt = 0
      let lastChatText = ''
      function sanitizeChatMsg(raw) {
        let s = String(raw || '').replace(/\s+/g, ' ').trim()
        if (!s) return ''
        s = s
          .replace(/¡(?:Qué pasó|Va|Listo|Chulo|Órale|Enterado|Anotado|Hallazgo|Aguas|Nivel superado)\s+(?:vos|pue)!?\s*/gi, '')
          .replace(/¡A (?:construir|picar|darle|mimir)\s+pue!?\s*/gi, '')
          .replace(/\s+de\s+Chiapas(?:\s+pue)?/gi, '')
          .replace(/,?\s*qué\s+galán!?/gi, '')
          .replace(/\bpa\s+eso\s+estamos\b/gi, 'para eso estamos')
          .replace(/\bpa\s+/gi, 'para ')
          .replace(/,?\s*\b(?:vos|pue)\b(?=[.!?,;:\s]|$)/gi, '')
          .replace(/\s+([.!?,;:])/g, '$1')
          .replace(/\s{2,}/g, ' ')
          .trim()
        if (s.length > 115) s = s.slice(0, 112).trimEnd() + '...'
        return s
      }
      bot.chat = (msg) => {
        const clean = sanitizeChatMsg(msg)
        if (!clean) return
        console.log(`[Bot] ${clean}`)
        const now = Date.now()
        if (clean === lastChatText && now - lastChatSentAt < 15000) return
        if (now - lastChatSentAt < 2500 || now - lastServerChatOrCmdAt < 1150) return
        lastChatSentAt = now
        lastChatText = clean
        lastServerChatOrCmdAt = now
        return originalChat(clean)
      }
      bot._chatLoggedWrapped = true
    }

    lastServerPacketAt = Date.now()
    if (bot._client && !bot._packetWatchAttached) {
      bot._packetWatchAttached = true
      const touchPacket = () => { lastServerPacketAt = Date.now() }
      bot._client.on('packet', touchPacket)
      bot._client.on('raw', touchPacket)
    }
    if (bot.pathfinder && typeof bot.pathfinder.goto === 'function' && !bot.pathfinder._gotoTimeoutWrapped) {
      const origGoto = bot.pathfinder.goto.bind(bot.pathfinder)
      bot.pathfinder.goto = (goal) => {
        let t = null
        return Promise.race([
          origGoto(goal),
          new Promise((_, reject) => {
            t = setTimeout(() => {
              try { bot.pathfinder.setGoal(null) } catch (_) {}
              reject(new Error('global_goto_timeout'))
            }, 16000)
          })
        ]).finally(() => { if (t) clearTimeout(t) })
      }
      bot.pathfinder._gotoTimeoutWrapped = true
    }
    if (typeof bot.placeBlock === 'function' && !bot._placeTimeoutWrapped) {
      const origPlace = bot.placeBlock.bind(bot)
      bot.placeBlock = (ref, face) => {
        let t = null
        return Promise.race([
          origPlace(ref, face),
          new Promise((_, reject) => {
            t = setTimeout(() => reject(new Error('global_place_timeout')), 4000)
          })
        ]).finally(() => { if (t) clearTimeout(t) })
      }
      bot._placeTimeoutWrapped = true
    }
    if (typeof bot.craft === 'function' && !bot._craftTimeoutWrapped) {
      const origCraft = bot.craft.bind(bot)
      bot.craft = (recipe, count, table) => {
        let t = null
        return Promise.race([
          origCraft(recipe, count, table),
          new Promise((_, reject) => {
            t = setTimeout(() => {
              try { if (bot.currentWindow) bot.closeWindow(bot.currentWindow) } catch (_) {}
              reject(new Error('global_craft_timeout'))
            }, 12000)
          })
        ]).finally(() => { if (t) clearTimeout(t) })
      }
      bot._craftTimeoutWrapped = true
    }

    bot.digTime = (block) => {
      if (!block) return Infinity
      const toEnchArray = (item) => {
        if (!item) return []
        try {
          const e = item.enchants
          if (Array.isArray(e)) return e
        } catch (_) {}
        return []
      }
      const held = bot.heldItem
      const type = held ? held.type : null
      let enchantments = toEnchArray(held)
      const headSlot = typeof bot.getEquipmentDestSlot === 'function' ? bot.getEquipmentDestSlot('head') : 5
      const helmet = bot.inventory?.slots?.[headSlot]
      if (helmet) {
        enchantments = enchantments.concat(toEnchArray(helmet))
      }
      const creative = bot.game?.gameMode === 'creative'
      const inWater = ['water', 'flowing_water'].includes(bot._getBlockAtEyeLevel?.()?.name)
      const baseMs = block.digTime(
        type,
        creative,
        inWater,
        !bot.entity?.onGround,
        enchantments,
        bot.entity?.effects || {}
      )
      if (!Number.isFinite(baseMs) || baseMs <= 0) return baseMs
      return baseMs + 120
    }
  })

  let digSequence = 1
  const originalWrite = bot._client.write.bind(bot._client)
  bot._client.write = (name, params) => {
    if (name === 'block_dig' && params && (params.sequence === undefined || params.sequence === 0)) {
      params = { ...params, sequence: digSequence++ }
    }
    const res = originalWrite(name, params)
    if (MOVEMENT_PACKETS.has(name) && bot._client.state === 'play') {
      originalWrite('tick_end', {})
    }
    return res
  }

  bot.on('playerCollect', (collector) => {
    if (collector === bot.entity) {
      setTimeout(() => {
        equipBestArmorAndOffhand()
        if (currentMode === 'guard' && !bot.targetDigBlock) {
          equipBestWeapon()
        }
      }, 300)
    }
  })

  bot.on('death', () => {
    wasDeadBeforeSpawn = true
    stopCurrentTasks('guard', true)
    if (bot.entity && bot.entity.position) {
      const dim = bot.game ? bot.game.dimension : 'overworld'
      const saved = waypoints.setWaypoint('ultima_muerte', bot.entity.position, dim)
      const nearMob = bot.nearestEntity((e) => e && e !== bot.entity && e.position && HOSTILE_MOB_NAMES.has((e.name || '').toLowerCase()) && bot.entity.position.distanceTo(e.position) <= 10)
      const killerMob = nearMob ? (nearMob.name || '').toLowerCase() : null
      if (killerMob) {
        memory.recordCombatOutcome(killerMob, { died: true, damageTaken: 10 })
      }
      memory.recordDanger(bot.entity.position, dim, killerMob ? `muerte_${killerMob}` : 'muerte')
      memory.recordEvent('death', `Morí en X:${saved.x} Y:${saved.y} Z:${saved.z} (${dim})${killerMob ? ` por ${killerMob}` : ''}`, false)
      const todDeath = bot.time ? bot.time.timeOfDay : 0
      learner.reflectOnEvent('death', {
        pos: `X:${saved.x} Y:${saved.y} Z:${saved.z}`,
        posObj: { x: saved.x, y: saved.y, z: saved.z },
        dim,
        mode: currentMode,
        food: bot.food,
        lowFood: (bot.food || 0) <= 12,
        isNight: todDeath >= 12500 && todDeath <= 23500,
        mob: killerMob,
        tactic: guardTick._lastEnemyTactic || 'melee',
        cause: killerMob ? `matado por ${killerMob}` : `muerte en modo ${currentMode}`
      }).catch(() => {})
      console.log(`[Muerte] Guardado waypoint ultima_muerte en X:${saved.x} Y:${saved.y} Z:${saved.z} (${dim})`)
      setTimeout(() => {
        try {
          bot.chat(`¡Me morí vos en X: ${saved.x}, Y: ${saved.y}, Z: ${saved.z} (${dim})! Si quieres que vaya por mis cosas dime "ve por tu loot".`)
        } catch (_) {}
      }, 1500)
    }
  })

  bot.on('health', () => {
    if (!ALLOW_TP || !bot || !bot.entity || !bot.health || bot.health <= 0) return
    if (bot.health <= 8) {
      const nearMob = bot.nearestEntity((e) => {
        if (!e || e === bot.entity || !e.position) return false
        const n = (e.name || '').toLowerCase()
        return (HOSTILE_MOB_NAMES.has(n) || e.type === 'hostile') && bot.entity.position.distanceTo(e.position) <= 12
      })
      triggerEmergencyTpRescue('daño crítico', {
        preferHome: true,
        threatPos: nearMob ? nearMob.position : null,
        eatAfter: true
      })
    }
  })

  let mlgBusy = false
  bot.on('physicsTick', () => {
    tpsTicksCount++
    const now = Date.now()
    if (now - lastTpsSampleAt >= 2000) {
      const elapsedSec = (now - lastTpsSampleAt) / 1000
      estimatedTps = Math.min(20, tpsTicksCount / elapsedSec)
      tpsTicksCount = 0
      lastTpsSampleAt = now
    }

    if (bot && bot.entity && bot.entity.position) {
      const dim = bot.game ? String(bot.game.dimension) : 'overworld'
      const feet = bot.entity.position.floored()
      const bFeet = bot.blockAt(feet)
      const bHead = bot.blockAt(feet.offset(0, 1, 0))
      const bBelow = bot.blockAt(feet.offset(0, -1, 0))

      if (bot.entity.onGround) {
        fallStartY = null
        if (
          bBelow && bBelow.boundingBox === 'block' && !isDangerousBlockName(bBelow.name) &&
          (!bFeet || (bFeet.boundingBox === 'empty' && !isDangerousBlockName(bFeet.name) && !bFeet.name.includes('water'))) &&
          (!bHead || (bHead.boundingBox === 'empty' && !isDangerousBlockName(bHead.name) && !bHead.name.includes('water'))) &&
          (bot.health || 20) > 8
        ) {
          lastSafeGroundPos = { x: feet.x, y: feet.y, z: feet.z, dim }
        }
      } else {
        if (bFeet && (bFeet.name === 'water' || bFeet.name === 'flowing_water')) {
          fallStartY = null
        } else if (fallStartY === null) {
          fallStartY = bot.entity.position.y
        }

        if (ALLOW_TP && (bot.health || 20) > 0) {
          const isVoid = bot.entity.position.y < -58
          const isLethalFall = bot.entity.velocity.y < -0.55 && fallStartY !== null && (fallStartY - bot.entity.position.y >= 3.5)
          if (isVoid || isLethalFall) {
            const rescued = triggerEmergencyTpRescue(isVoid ? 'caída al vacío' : 'caída desde altura', {
              preferHome: isVoid,
              eatAfter: false
            })
            if (rescued) return
          }
        }
      }

      if (ALLOW_TP && (bot.health || 20) > 0 && now - lastHazardScanAt >= 250) {
        lastHazardScanAt = now
        const inLava = (bFeet && (bFeet.name === 'lava' || bFeet.name === 'flowing_lava')) ||
          (bHead && (bHead.name === 'lava' || bHead.name === 'flowing_lava'))
        const burningLow = Boolean(bot.entity.isOnFire || bot.entity.onFire) && bot.health <= 12
        if (inLava || burningLow) {
          if (triggerEmergencyTpRescue('lava/fuego', { preferHome: true, eatAfter: true })) return
        }

        const headInWater = Boolean(bHead && (bHead.name === 'water' || bHead.name === 'flowing_water' || bHead.name === 'bubble_column'))
        const drowning = headInWater && typeof bot.oxygenLevel === 'number' && bot.oxygenLevel <= 4
        const suffocating = Boolean(bHead && bHead.boundingBox === 'block' && bHead.name !== 'air') && bot.health <= 14
        if (drowning || suffocating) {
          if (triggerEmergencyTpRescue('asfixia/ahogo', { preferHome: true, eatAfter: true })) return
        }

        let nearestHostile = null
        let minDist = Infinity
        let closeCount = 0
        let nearCreeper = null
        for (const id of Object.keys(bot.entities)) {
          const e = bot.entities[id]
          if (!e || e === bot.entity || !e.position) continue
          const n = (e.name || '').toLowerCase()
          if (!HOSTILE_MOB_NAMES.has(n) && e.type !== 'hostile') continue
          const d = bot.entity.position.distanceTo(e.position)
          if (d <= 12) {
            if (d < minDist) {
              minDist = d
              nearestHostile = e
            }
            if (d <= 6) closeCount++
            if (n === 'creeper' && d <= 4.2) nearCreeper = e
          }
        }

        if (nearCreeper) {
          if (triggerEmergencyTpRescue('creeper muy cerca', { preferHome: true, threatPos: nearCreeper.position, eatAfter: true })) return
        } else if (bot.health <= 8 && nearestHostile) {
          if (triggerEmergencyTpRescue('vida crítica con mobs', { preferHome: true, threatPos: nearestHostile.position, eatAfter: true })) return
        } else if (bot.health <= 6) {
          if (triggerEmergencyTpRescue('vida crítica', { preferHome: true, eatAfter: true })) return
        } else if (!isRecoveringFromDeath && closeCount >= 2 && (bot.health <= 14 || currentMode === 'bridge' || currentMode === 'mine')) {
          if (triggerEmergencyTpRescue('rodeado de mobs', { preferHome: true, threatPos: nearestHostile?.position || null, eatAfter: true })) return
        }
      }
    }

    if (!mlgBusy && bot && bot.entity && !bot.entity.onGround && bot.entity.velocity.y < -0.62) {
      const dim = bot.game ? String(bot.game.dimension) : ''
      if (!dim.includes('nether')) {
        const waterBucket = bot.inventory.items().find((i) => i.name === 'water_bucket')
        if (waterBucket) {
          const feet = bot.entity.position.floored()
          let groundBlock = null
          for (let dy = 1; dy <= 4; dy++) {
            const b = bot.blockAt(feet.offset(0, -dy, 0))
            if (b && b.boundingBox === 'block') {
              groundBlock = b
              break
            }
          }
          if (groundBlock) {
            mlgBusy = true
            ;(async () => {
              try {
                await bot.equip(waterBucket, 'hand')
                await bot.lookAt(groundBlock.position.offset(0.5, 1, 0.5), true)
                bot.activateItem()
                console.log(`[MLG] ¡Water bucket clutch en ${formatCoords(groundBlock.position)}!`)
                await sleep(650)
                const emptyBucket = bot.inventory.items().find((i) => i.name === 'bucket')
                if (emptyBucket && bot.entity) {
                  await bot.equip(emptyBucket, 'hand')
                  await bot.lookAt(groundBlock.position.offset(0.5, 1, 0.5), true)
                  bot.activateItem()
                }
              } catch (_) {
              } finally {
                setTimeout(() => { mlgBusy = false }, 1200)
              }
            })()
          }
        }
      }
    }
  })

  bot.on('chat', (username, message) => {
    if (username === bot.username) return
    handleChatMessage(username, message).catch((err) => {
      console.error('[Chat] Error procesando mensaje:', err)
    })
  })

  bot.on('spawn', () => {
    if (loginWatchdog) {
      clearTimeout(loginWatchdog)
      loginWatchdog = null
    }
    safeMovements = createMovements(false)
    digMovements = createMovements(true)
    bot.pathfinder.thinkTimeout = 4500
    bot.pathfinder.tickTimeout = 40
    bot.pathfinder.setMovements(safeMovements)

    const dim = bot.game ? bot.game.dimension : 'desconocida'
    const gm = bot.game ? bot.game.gameMode : 'desconocido'
    const justDied = wasDeadBeforeSpawn
    if (bot.entity && bot.entity.position && (justDied || (!waypoints.getWaypoint('casa') && bot.entity.position.y >= 50))) {
      waypoints.setWaypoint('casa', bot.entity.position, String(dim))
      console.log(`[Casa] Waypoint "casa" actualizado en el spawn ${formatCoords(bot.entity.position)}`)
    }
    wasDeadBeforeSpawn = false
    console.log(`[spawn] ${bot.username} conectado en ${formatCoords(bot.entity.position)} (dim: ${dim}, gamemode: ${gm})`)
    bot.chat(`Conectado en ${formatCoords(bot.entity.position)}.`)

    equipBestArmorAndOffhand()
    equipBestWeapon()

    reconnectAttempts = 0
    fallStartY = null
    if (bot.entity && bot.entity.position) {
      const sp = bot.entity.position.floored()
      lastSafeGroundPos = { x: sp.x, y: sp.y, z: sp.z, dim: String(dim) }
    }
    watchdogLastPos = bot.entity.position.clone()
    watchdogLastMoveAt = Date.now()

    stopTimers()

    tickEndInterval = setInterval(() => {
      if (isBotConnected()) {
        try { bot._client.write('tick_end', {}) } catch (_) {}
      }
    }, 50)

    mainInterval = setInterval(async () => {
      if (isMainTickRunning) return
      isMainTickRunning = true
      try {
        await tryAutoOpenNearbyDoor().catch(() => {})
        await checkAntiStuckWhileMoving().catch(() => {})
        await tryExtinguishFireWithWater().catch(() => {})
        await tryEmergencyTotemAndPotion().catch(() => {})
        await ensureNetherGoldArmor().catch(() => {})
        await tryAutoSleepAtNight().catch(() => {})
        if (!isRecoveringFromDeath) {
          await ensureArmorAlways({ force: false, allowChests: true, allowCraft: true }).catch(() => {})
          await autoMaintainEssentials(false).catch(() => {})
        }
        await tryMaintainMendingGear().catch(() => {})
        if (!isRecoveringFromDeath) {
          await checkActivityWatchdog().catch(() => {})
        }
        await defendImmediateSelfThreat().catch(() => {})
        const isDiggingNow = Boolean(bot && (bot.targetDigBlock || bot.pathfinder?.isMining()))
        const eatPolicy = memory.getAdaptivePolicy ? memory.getAdaptivePolicy() : { eatAtHealth: 16, eatAtFood: 17 }
        if (bot && bot.entity && !isBusyAction && !bot.currentWindow && (!isDiggingNow || bot.health <= 10) && (bot.health <= eatPolicy.eatAtHealth || bot.food <= eatPolicy.eatAtFood)) {
          await tryEatIfNeeded(false).catch(() => {})
        }
        if (!isRecoveringFromDeath) {
          await learner.runPeriodicReview(bot).catch(() => {})
          await guardTick().catch((err) => console.error('[Loop] Error:', err))
          await superviseActiveBuild().catch(() => {})
        }
      } finally {
        isMainTickRunning = false
      }
    }, MAIN_LOOP_MS)

    if (pendingResumeMine || activeUserTask || justDied || builder.loadActiveBuild() || !bot.inventory.items().some((i) => i.name.endsWith('_pickaxe'))) {
      const slotDelay = (Number(process.env.BOT_SLOT) || 0) * 1500
      spawnResumeTimer = setTimeout(() => {
        spawnResumeTimer = null
        resumeActiveTaskAfterSpawn(justDied).catch(() => {})
      }, 2500 + slotDelay)
    } else if (BOT_ROLE) {
      spawnRoleTimer = setTimeout(() => {
        spawnRoleTimer = null
        if (!isBotConnected()) return
        console.log(`[MultiBot] Iniciando rol automático: ${BOT_ROLE}`)
        if (BOT_ROLE === 'miner') startMiningTask('diamante', SEARCH_PRESETS.diamante, 64).catch(() => {})
        else if (BOT_ROLE === 'worker') startBaseWorkerMode().catch(() => {})
        else if (BOT_ROLE === 'autolearn') startAutonomousPlayMode().catch(() => {})
        else if (BOT_ROLE === 'fish') startAfkFishingMode().catch(() => {})
        else if (BOT_ROLE === 'patrol') startPatrolMode().catch(() => {})
      }, 5000)
    }
  })

  bot.on('kicked', (reason, loggedIn) => {
    if (loginWatchdog) {
      clearTimeout(loginWatchdog)
      loginWatchdog = null
    }
    console.error(`[kicked] Expulsado del servidor (loggedIn=${loggedIn}):`, reason)
    stopTimers()
    scheduleReconnect('kicked')
  })

  bot.on('error', (err) => {
    const msg = err && err.message ? err.message : String(err)
    if (msg.includes('Parse error') || msg.includes('PartialReadError') || msg.includes('abnormally large')) {
      if (currentOpeningChestPos) {
        markBadChest(currentOpeningChestPos)
        currentOpeningChestPos = null
        try { if (bot && bot.currentWindow) bot.closeWindow(bot.currentWindow) } catch (_) {}
      }
      // minecraft-protocol descarta solo el paquete malformado (ej. SlotComponent en 1.21.11)
      const now = Date.now()
      if (now - lastParseErrorLogAt >= 15000) {
        const extra = suppressedParseErrors > 0 ? ` (+${suppressedParseErrors} omitidos)` : ''
        console.warn(`[Protocolo] Paquete ignorado sin desconectar${extra}: ${msg}`)
        lastParseErrorLogAt = now
        suppressedParseErrors = 0
      } else {
        suppressedParseErrors++
      }
      return
    }
    console.error('[error] Error en el bot:', msg)
    if (msg.includes('timed out')) {
      stopTimers()
      try { bot.end('timeout') } catch (_) {}
      scheduleReconnect('timeout', 4000)
    }
  })

  bot.on('end', (reason) => {
    if (loginWatchdog) {
      clearTimeout(loginWatchdog)
      loginWatchdog = null
    }
    console.log(`[end] Conexión terminada. Motivo: ${reason}`)
    stopCurrentTasks('guard', true)
    stopTimers()
    scheduleReconnect(reason || 'end', 3500)
  })
}

process.on('SIGINT', () => {
  isShuttingDown = true
  stopTimers()
  if (reconnectTimer) clearTimeout(reconnectTimer)
  try { if (bot) bot.quit('Cerrando bot') } catch (_) {}
  process.exit(0)
})

process.on('SIGTERM', () => {
  isShuttingDown = true
  stopTimers()
  if (reconnectTimer) clearTimeout(reconnectTimer)
  try { if (bot) bot.quit('Cerrando bot') } catch (_) {}
  process.exit(0)
})

process.on('unhandledRejection', (reason) => {
  console.error('[Error no controlado - Promise]:', reason && reason.stack ? reason.stack : reason)
})

process.on('uncaughtException', (err) => {
  console.error('[Error no controlado]:', err && err.stack ? err.stack : err)
})

const serverChatFeed = []
const botTrail = []
const metricsHistory = []
const sessionStartedAt = Date.now()
let lastMetricSampleAt = 0
let lastTpsSampleAt = Date.now()
let tpsTicksCount = 0
let estimatedTps = 20.0
let radarCache = { ts: 0, ores: [], chests: [], lava: [] }

function pushServerChat(sender, text) {
  const ts = new Date().toLocaleTimeString('es-MX', { hour12: false })
  serverChatFeed.push({ ts, sender, text: String(text || '') })
  if (serverChatFeed.length > 80) serverChatFeed.shift()
}

function getItemDurabilityInfo(item) {
  if (!item) return null
  const name = item.name || ''
  let maxDur = item.maxDurability || 0
  if (!maxDur) {
    if (name.includes('netherite_')) maxDur = name.includes('helmet') ? 407 : name.includes('chestplate') ? 592 : name.includes('leggings') ? 555 : name.includes('boots') ? 481 : 2031
    else if (name.includes('diamond_')) maxDur = name.includes('helmet') ? 363 : name.includes('chestplate') ? 528 : name.includes('leggings') ? 495 : name.includes('boots') ? 429 : 1561
    else if (name.includes('iron_')) maxDur = name.includes('helmet') ? 165 : name.includes('chestplate') ? 240 : name.includes('leggings') ? 225 : name.includes('boots') ? 195 : 250
    else if (name.includes('golden_')) maxDur = 77
    else if (name.includes('stone_')) maxDur = 131
    else if (name === 'shield') maxDur = 336
  }
  if (!maxDur) return null
  let used = typeof item.durabilityUsed === 'number' ? item.durabilityUsed : 0
  if (!used && Array.isArray(item.components)) {
    const dmg = item.components.find((c) => c && c.type === 'damage')
    if (dmg && typeof dmg.data === 'number') used = dmg.data
  }
  const left = Math.max(0, maxDur - used)
  return { name, left, max: maxDur, pct: Math.round((left / maxDur) * 100) }
}

function blockToMapColor(name, isWall = false) {
  if (!name || name === 'air' || name === 'cave_air') return null
  if (name.includes('lava')) return '#f97316'
  if (name.includes('water')) return '#2563eb'
  if (name.includes('diamond_ore')) return '#22d3ee'
  if (name.includes('emerald_ore')) return '#10b981'
  if (name.includes('gold_ore')) return '#facc15'
  if (name.includes('iron_ore')) return '#d6b28d'
  if (name.includes('coal_ore')) return '#334155'
  if (name.includes('redstone_ore')) return '#ef4444'
  if (name.includes('lapis_ore')) return '#3b82f6'
  if (name.includes('chest') || name === 'barrel') return '#d97706'
  if (name.includes('bedrock')) return '#0f172a'
  if (name.includes('deepslate')) return isWall ? '#1e2430' : '#333c4d'
  if (name.includes('grass_block')) return '#4d8b31'
  if (name.includes('leaves')) return '#2f6b27'
  if (name.includes('dirt') || name.includes('mud') || name.includes('farmland')) return '#7c5638'
  if (name.includes('sand')) return '#d6c68b'
  if (name.includes('snow') || name.includes('ice')) return '#cbd5e1'
  if (name.includes('log') || name.includes('planks') || name.includes('wood') || name.includes('door')) return '#9a6b3e'
  if (name.includes('stone') || name.includes('cobble') || name.includes('andesite') || name.includes('diorite') || name.includes('granite') || name.includes('tuff')) {
    return isWall ? '#3b4252' : '#5b6475'
  }
  return isWall ? '#2b3240' : '#4b5563'
}

function getRadarBlocksCached() {
  const now = Date.now()
  if (now - radarCache.ts < 2000 || !bot || !bot.entity || !bot.registry?.blocksByName) {
    return radarCache
  }
  const bPos = bot.entity.position.floored()
  const pickIds = (names) => names.map((n) => bot.registry.blocksByName[n]?.id).filter((id) => id !== undefined)
  const oreIds = pickIds(['diamond_ore', 'deepslate_diamond_ore', 'iron_ore', 'deepslate_iron_ore', 'gold_ore', 'deepslate_gold_ore', 'coal_ore', 'deepslate_coal_ore', 'ancient_debris'])
  const chestIds = pickIds(['chest', 'trapped_chest', 'barrel', 'ender_chest'])
  const lavaIds = pickIds(['lava'])

  const toRel = (positions, kind) => positions
    .filter((p) => Math.abs(p.y - bPos.y) <= 10)
    .map((p) => {
      const blk = bot.blockAt(p)
      return { dx: Math.round(p.x - bPos.x), dy: Math.round(p.y - bPos.y), dz: Math.round(p.z - bPos.z), name: blk?.name || kind }
    })

  let hasRoof = false
  for (let ry = 3; ry <= 10; ry++) {
    const rb = bot.blockAt(bPos.offset(0, ry, 0))
    if (rb && rb.boundingBox === 'block') { hasRoof = true; break }
  }

  const R = 24
  const tiles = []
  for (let dz = -R; dz <= R; dz++) {
    for (let dx = -R; dx <= R; dx++) {
      let color = null
      let elev = 0
      if (hasRoof) {
        const atHead = bot.blockAt(bPos.offset(dx, 1, dz))
        const atFeet = bot.blockAt(bPos.offset(dx, 0, dz))
        const atFloor = bot.blockAt(bPos.offset(dx, -1, dz))
        if (atFeet && (atFeet.name === 'lava' || atFeet.name === 'flowing_lava')) {
          color = '#f97316'
        } else if (atHead && atHead.boundingBox === 'block') {
          color = blockToMapColor(atHead.name, true)
          elev = 1
        } else if (atFeet && atFeet.boundingBox === 'block') {
          color = blockToMapColor(atFeet.name, true)
        } else if (atFloor && atFloor.name && atFloor.name !== 'air') {
          color = blockToMapColor(atFloor.name, false)
          elev = -1
        } else {
          for (let dy = -2; dy >= -5; dy--) {
            const below = bot.blockAt(bPos.offset(dx, dy, dz))
            if (below && below.name && below.name !== 'air' && below.name !== 'cave_air') {
              color = blockToMapColor(below.name, false)
              elev = -2
              break
            }
          }
        }
      } else {
        for (let dy = 8; dy >= -8; dy--) {
          const blk = bot.blockAt(bPos.offset(dx, dy, dz))
          if (blk && blk.name && blk.name !== 'air' && blk.name !== 'cave_air') {
            color = blockToMapColor(blk.name, false)
            elev = dy > 1 ? 1 : dy < -1 ? -1 : 0
            break
          }
        }
      }
      if (color) tiles.push([dx, dz, color, elev])
    }
  }

  radarCache = {
    ts: now,
    gridR: R,
    originX: bPos.x,
    originY: bPos.y,
    originZ: bPos.z,
    caveMode: hasRoof,
    tiles,
    ores: oreIds.length ? toRel(bot.findBlocks({ matching: oreIds, maxDistance: 24, count: 35 }), 'ore') : [],
    chests: chestIds.length ? toRel(bot.findBlocks({ matching: chestIds, maxDistance: 24, count: 25 }), 'chest') : [],
    lava: lavaIds.length ? toRel(bot.findBlocks({ matching: lavaIds, maxDistance: 22, count: 30 }), 'lava') : []
  }
  return radarCache
}

const origConsoleLog = console.log.bind(console)
const origConsoleError = console.error.bind(console)
console.log = (...args) => {
  const line = args.map(String).join(' ')
  pushLog(line)
  if (line.startsWith('[Chat] <')) {
    const m = line.match(/^\[Chat\] <([^>]+)> (.*)$/)
    if (m) pushServerChat(m[1], m[2])
  } else if (line.startsWith('[Bot] ')) {
    pushServerChat(BOT_CONFIG.username, line.slice(6))
  }
  return origConsoleLog(...args)
}
console.error = (...args) => {
  pushLog('[ERR] ' + args.map(String).join(' '))
  return origConsoleError(...args)
}

startDashboardServer({
  port: Number(process.env.DASHBOARD_PORT) || 3000,
  getState: () => {
    const connected = Boolean(bot && bot._client && bot._client.state === 'play' && bot.entity)
    if (!connected) {
      return {
        connected: false,
        health: 0,
        food: 0,
        mode: currentMode,
        position: 'Offline',
        dimension: '-',
        xpLevel: 0,
        armor: [],
        equipment: [],
        inventory: [],
        players: [],
        entities: [],
        radar: { ores: [], chests: [], lava: [], trail: [], yaw: 0 },
        world: { timeOfDay: 0, isNight: false, weather: '-', light: 0, tps: 0, diamondsPerHour: 0, sessionDiamonds: 0 },
        waypoints: waypoints.listWaypoints(),
        chat: serverChatFeed,
        memorySummary: memory.buildMemorySummaryForAI()
      }
    }

    const pos = bot.entity.position
    if (!botTrail.length || Math.hypot(pos.x - botTrail[botTrail.length - 1].x, pos.z - botTrail[botTrail.length - 1].z) >= 1.5) {
      botTrail.push({ x: Math.round(pos.x), z: Math.round(pos.z) })
      if (botTrail.length > 60) botTrail.shift()
    }

    const counts = new Map()
    for (const it of bot.inventory.items()) {
      counts.set(it.name, (counts.get(it.name) || 0) + it.count)
    }
    const inventory = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }))

    const armor = [5, 6, 7, 8].map((s) => bot.inventory.slots[s]?.name).filter(Boolean)

    const bestPick = PICKAXE_PRIORITY.map((n) => bot.inventory.items().find((i) => i.name === n)).find(Boolean)
    const bestSword = WEAPON_PRIORITY.map((n) => bot.inventory.items().find((i) => i.name === n)).find(Boolean)
    const equipment = [
      { slot: 'HEAD', info: getItemDurabilityInfo(bot.inventory.slots[5]) },
      { slot: 'CHEST', info: getItemDurabilityInfo(bot.inventory.slots[6]) },
      { slot: 'LEGS', info: getItemDurabilityInfo(bot.inventory.slots[7]) },
      { slot: 'FEET', info: getItemDurabilityInfo(bot.inventory.slots[8]) },
      { slot: 'PICK', info: getItemDurabilityInfo(bestPick) },
      { slot: 'WEAPON', info: getItemDurabilityInfo(bestSword) },
      { slot: 'OFFHAND', info: getItemDurabilityInfo(bot.inventory.slots[45]) }
    ].filter((e) => e.info)

    const players = Object.entries(bot.players || {})
      .filter(([name]) => name !== bot.username)
      .map(([name, p]) => {
        const ep = p?.entity?.position
        return {
          name,
          ping: p?.ping ?? 0,
          visible: Boolean(ep),
          dist: ep ? Math.round(pos.distanceTo(ep) * 10) / 10 : null,
          dx: ep ? Math.round(ep.x - pos.x) : null,
          dz: ep ? Math.round(ep.z - pos.z) : null,
          coords: ep ? `${Math.floor(ep.x)}, ${Math.floor(ep.y)}, ${Math.floor(ep.z)}` : 'Out of range'
        }
      })
      .sort((a, b) => (a.dist ?? 9999) - (b.dist ?? 9999))

    const entities = Object.values(bot.entities || {})
      .filter((e) => e && e !== bot.entity && e.position && e.type !== 'player')
      .map((e) => {
        const name = (e.name || e.type || 'entity').toLowerCase()
        const kind = HOSTILE_MOB_NAMES.has(name) ? 'hostile' : name === 'item' ? 'item' : 'passive'
        return {
          name,
          kind,
          dist: Math.round(pos.distanceTo(e.position) * 10) / 10,
          dx: Math.round(e.position.x - pos.x),
          dz: Math.round(e.position.z - pos.z),
          coords: `${Math.floor(e.position.x)}, ${Math.floor(e.position.y)}, ${Math.floor(e.position.z)}`
        }
      })
      .filter((e) => e.dist <= 32)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 40)

    const rb = getRadarBlocksCached()
    const trailRel = botTrail.map((pt) => ({ dx: pt.x - Math.round(pos.x), dz: pt.z - Math.round(pos.z) }))

    const tod = bot.time ? bot.time.timeOfDay : 0
    const isNight = tod >= 12500 && tod <= 23500
    const weather = bot.thunderState > 0 ? 'Thunder' : bot.isRaining ? 'Rain' : 'Clear'
    const feetBlock = bot.blockAt(pos.floored())
    const light = typeof feetBlock?.light === 'number' ? feetBlock.light : 15
    const sessionDiamonds = counts.get('diamond') || 0
    const hoursElapsed = Math.max(0.05, (Date.now() - sessionStartedAt) / 3600000)
    const nowSample = Date.now()
    if (nowSample - lastMetricSampleAt >= 4000) {
      lastMetricSampleAt = nowSample
      metricsHistory.push({
        tps: Math.round(estimatedTps * 10) / 10,
        hp: Math.round(bot.health || 0),
        dia: sessionDiamonds
      })
      if (metricsHistory.length > 60) metricsHistory.shift()
    }

    return {
      connected: true,
      username: bot.username,
      health: Math.round(bot.health || 0),
      food: Math.round(bot.food || 0),
      mode: currentMode,
      position: formatCoords(pos),
      dimension: bot.game ? String(bot.game.dimension) : 'overworld',
      xpLevel: bot.experience?.level || 0,
      armor,
      equipment,
      inventory,
      players,
      entities,
      radar: {
        ores: rb.ores,
        chests: rb.chests,
        lava: rb.lava,
        tiles: rb.tiles || [],
        gridR: rb.gridR || 24,
        originX: Math.floor(pos.x),
        originY: Math.floor(pos.y),
        originZ: Math.floor(pos.z),
        caveMode: Boolean(rb.caveMode),
        trail: trailRel,
        yaw: bot.entity.yaw || 0
      },
      world: {
        timeOfDay: tod,
        isNight,
        weather,
        light,
        tps: Math.round(estimatedTps * 10) / 10,
        sessionDiamonds,
        diamondsPerHour: Math.round(sessionDiamonds / hoursElapsed),
        history: metricsHistory
      },
      waypoints: waypoints.listWaypoints(),
      chat: serverChatFeed,
      memorySummary: memory.buildMemorySummaryForAI(),
      learning: learner.getDashboardLearningData(bot),
      buildProgress: builder.getBuildProgress(),
      savedBuild: builder.loadActiveBuild(),
      schematics: schematics.listSchematics(),
      queue: commandQueue.map((q, idx) => ({ idx, command: q.command, sender: q.sender }))
    }
  },
  onEquipItem: async ({ name }) => {
    if (!bot || !bot.entity || bot._client?.state !== 'play' || !name) return
    const item = bot.inventory.items().find((i) => i.name === String(name))
    if (!item) return
    try {
      await bot.equip(item, 'hand')
      console.log(`[PanelWeb] Equipado en mano: ${item.name}`)
    } catch (_) {}
  },
  onDropJunk: async () => {
    if (!bot || !bot.entity || bot._client?.state !== 'play') return
    const junk = new Set(['dirt', 'coarse_dirt', 'gravel', 'sand', 'rotten_flesh', 'spider_eye', 'poisonous_potato', 'diorite', 'andesite', 'granite', 'tuff', 'flint', 'wheat_seeds'])
    let dropped = 0
    for (const item of bot.inventory.items()) {
      if (!junk.has(item.name)) continue
      try {
        await bot.tossStack(item)
        dropped++
      } catch (_) {}
    }
    console.log(`[PanelWeb] Basura tirada: ${dropped} stack(s)`)
  },
  onQueue: ({ op, command, index }) => {
    if (op === 'add' && command) {
      commandQueue.push({ sender: 'PanelWeb', command: String(command).trim(), addedAt: Date.now() })
      processCommandQueue().catch(() => {})
    } else if (op === 'remove') {
      const idx = Number(index)
      if (idx >= 0 && idx < commandQueue.length) commandQueue.splice(idx, 1)
    } else if (op === 'clear') {
      commandQueue.length = 0
    }
  },
  onDropItem: async ({ name }) => {
    if (!bot || !bot.entity || bot._client?.state !== 'play' || !name) return
    const stack = bot.inventory.items().find((i) => i.name === String(name))
    if (!stack) return
    try {
      await bot.tossStack(stack)
      console.log(`[PanelWeb] Soltado 1 stack de ${stack.name} (${stack.count})`)
    } catch (err) {
      console.log(`[PanelWeb] No pude soltar ${stack.name}: ${err.message}`)
    }
  },
  onLearning: async ({ op, index }) => {
    if (op === 'delete_lesson') {
      memory.deleteLesson(Number(index))
    } else if (op === 'clear_dangers') {
      memory.clearDangerZones()
      console.log('[Aprendizaje] Zonas peligrosas limpiadas desde PanelWeb.')
    } else if (op === 'reflect') {
      const pos = bot && bot.entity ? formatCoords(bot.entity.position) : 'desconocida'
      const curr = learner.evaluateCurriculum(bot)
      await learner.reflectOnEvent('manual_reflection', {
        pos,
        mode: currentMode,
        goal: curr.nextGoal?.title,
        progressPct: curr.progressPct
      })
    }
  },
  onCommand: (cmd) => {
    if (bot && bot._client && bot._client.state === 'play') {
      handleChatMessage('PanelWeb', cmd).catch((err) => console.error('[PanelWeb] Error:', err.message))
    }
  },
  onSay: (msg) => {
    if (bot && bot._client && bot._client.state === 'play' && msg) {
      bot.chat(String(msg).slice(0, 220))
    }
  },
  onControl: ({ action, state, dyaw, dpitch }) => {
    if (!bot || !bot.entity || bot._client?.state !== 'play') return
    if (['forward', 'back', 'left', 'right', 'jump', 'sneak', 'sprint'].includes(action)) {
      if (state) stopCurrentTasks('idle')
      try { bot.setControlState(action, Boolean(state)) } catch (_) {}
      return
    }
    if (action === 'look') {
      const ny = (bot.entity.yaw || 0) + (Number(dyaw) || 0)
      const np = Math.max(-1.4, Math.min(1.4, (bot.entity.pitch || 0) + (Number(dpitch) || 0)))
      bot.look(ny, np, true).catch(() => {})
      return
    }
    if (action === 'attack') {
      const target = bot.nearestEntity((e) => e && e !== bot.entity && e.position && bot.entity.position.distanceTo(e.position) <= 4.5)
      if (target) {
        try { bot.attack(target) } catch (_) {}
      } else {
        try { bot.swingArm() } catch (_) {}
      }
      return
    }
    if (action === 'eat') {
      tryEatIfNeeded(true).catch(() => {})
      return
    }
    if (action === 'stop') {
      stopCurrentTasks('idle')
      try { bot.clearControlStates() } catch (_) {}
    }
  },
  onWaypoint: ({ op, name }) => {
    const clean = String(name || '').trim().toLowerCase()
    if (!clean) return
    if (op === 'delete') {
      waypoints.deleteWaypoint(clean)
      console.log(`[Waypoints] Eliminado "${clean}" desde PanelWeb`)
    } else if (op === 'save' && bot && bot.entity) {
      const dim = bot.game ? String(bot.game.dimension) : 'overworld'
      waypoints.setWaypoint(clean, bot.entity.position, dim)
      console.log(`[Waypoints] Guardado "${clean}" en ${formatCoords(bot.entity.position)}`)
    }
  },
  onClearMemory: () => {
    memory.clearDangerZones()
    console.log('[Memoria] Zonas de peligro reiniciadas desde PanelWeb.')
  }
})

startBot()
