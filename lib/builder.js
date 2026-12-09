const fs = require('fs')
const path = require('path')
const { Vec3 } = require('vec3')
const { goals } = require('mineflayer-pathfinder')
const { GoalNear, GoalBlock } = goals
const { getMegaBlueprintSpec, generateMegaBlueprint } = require('./blueprints')

const BOT_DATA_DIR = process.env.BOT_DATA_DIR || path.join(__dirname, '..')
try { if (!fs.existsSync(BOT_DATA_DIR)) fs.mkdirSync(BOT_DATA_DIR, { recursive: true }) } catch (_) {}
const ACTIVE_BUILD_FILE = path.join(BOT_DATA_DIR, 'active_build.json')
const LAST_BUILD_FILE = path.join(BOT_DATA_DIR, 'last_build.json')
const BUILD_HISTORY_FILE = path.join(BOT_DATA_DIR, 'build_history.json')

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

const PRESERVED_INTERIOR_BLOCKS = new Set([
  'torch', 'wall_torch', 'soul_torch', 'soul_wall_torch', 'redstone_torch', 'redstone_wall_torch',
  'lantern', 'soul_lantern', 'ladder', 'bookshelf', 'lectern', 'jukebox', 'bell',
  'campfire', 'soul_campfire', 'composter', 'cauldron', 'water_cauldron', 'lava_cauldron',
  'grindstone', 'loom', 'smithing_table', 'stonecutter', 'cartography_table', 'fletching_table',
  'flower_pot', 'armor_stand', 'item_frame', 'glow_item_frame', 'painting'
])

function isPreservedInteriorBlock(block) {
  if (!block || !block.name) return true
  if (PROTECTED_BLOCKS.has(block.name) || PRESERVED_INTERIOR_BLOCKS.has(block.name)) return true
  if (
    block.name.endsWith('_bed') ||
    block.name.endsWith('_shulker_box') ||
    block.name.endsWith('_door') ||
    block.name.endsWith('_trapdoor') ||
    block.name.endsWith('_sign') ||
    block.name.endsWith('_hanging_sign') ||
    block.name.endsWith('_banner') ||
    block.name.endsWith('_carpet') ||
    block.name.endsWith('_button') ||
    block.name.endsWith('_pressure_plate')
  ) {
    return true
  }
  return false
}

/**
 * Virtual Build Chunk Diff: treats the blueprint's 3D bounding box as a strict voxel volume.
 * - Detects every blueprint coordinate that is missing or has the wrong material.
 * - Detects every non-blueprint coordinate in [minX..maxX, scanMinY..maxY, minZ..maxZ]
 *   that contains an unwanted solid block (dirt hills, trees, scaffolds, misplaced blocks).
 */
function computeBuildVolumeDiff({
  plan,
  getBlockAt,
  resolveExpectedNames,
  isProtected = (b) => isPreservedInteriorBlock(b),
  clearMinY = null
}) {
  if (!Array.isArray(plan) || plan.length === 0) {
    return { bounds: null, extras: [], missing: [], holes: 0, wrongMaterial: 0, correct: 0, total: 0 }
  }

  let minX = Infinity, maxX = -Infinity
  let minY = Infinity, maxY = -Infinity
  let minZ = Infinity, maxZ = -Infinity
  const planMap = new Map()

  for (const step of plan) {
    const p = step.pos
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
    if (p.z < minZ) minZ = p.z
    if (p.z > maxZ) maxZ = p.z
    planMap.set(`${p.x},${p.y},${p.z}`, step)
  }

  const scanMinY = clearMinY !== null && clearMinY !== undefined
    ? clearMinY
    : (maxY > minY ? minY + 1 : minY)

  const missing = []
  let holes = 0
  let wrongMaterial = 0
  let correct = 0

  for (const step of plan) {
    const existing = getBlockAt(step.pos)
    const expectedNames = resolveExpectedNames(step)
    if (existing && isProtected(existing)) {
      correct++
    } else if (existing && existing.boundingBox === 'block' && expectedNames.includes(existing.name)) {
      correct++
    } else {
      missing.push(step)
      if (existing && existing.boundingBox === 'block') {
        wrongMaterial++
      } else {
        holes++
      }
    }
  }

  const extras = []
  for (let y = maxY; y >= scanMinY; y--) {
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (planMap.has(`${x},${y},${z}`)) continue
        const pos = new Vec3(x, y, z)
        const b = getBlockAt(pos)
        if (!b || b.boundingBox !== 'block') continue
        if (isProtected(b) || isPreservedInteriorBlock(b)) continue
        if (b.diggable === false) continue
        extras.push({ pos, name: b.name })
      }
    }
  }

  extras.sort((a, b) => (b.pos.y - a.pos.y) || (a.pos.x - b.pos.x) || (a.pos.z - b.pos.z))

  const volume = (maxX - minX + 1) * Math.max(1, maxY - scanMinY + 1) * (maxZ - minZ + 1)
  return {
    bounds: { minX, maxX, minY, maxY, minZ, maxZ, clearMinY: scanMinY, volume },
    extras,
    missing,
    holes,
    wrongMaterial,
    correct,
    total: plan.length
  }
}

/**
 * Auto-detects the existing flat esplanade/terrace bounds [minX..maxX, minZ..maxZ] at floorY
 * using a fast 2D BFS flood-fill from the bot's standing position.
 */
function detectExistingEsplanadeBounds({ startPos, floorY, getBlockAt, maxScan = 36 }) {
  if (!startPos || !Number.isFinite(floorY) || typeof getBlockAt !== 'function') return null
  const sx = Math.floor(startPos.x)
  const sz = Math.floor(startPos.z)
  const startBlk = getBlockAt(new Vec3(sx, floorY, sz))
  if (!startBlk || startBlk.boundingBox !== 'block') return null

  const isSamePlatformBlock = (b) => {
    if (!b || b.boundingBox !== 'block') return false
    if (b.name.endsWith('_leaves') || b.name.includes('water') || b.name.includes('lava')) return false
    return true
  }

  const visited = new Set([`${sx},${sz}`])
  const queue = [[sx, sz]]
  let minX = sx, maxX = sx, minZ = sz, maxZ = sz
  let count = 0
  const maxCells = 2500

  while (queue.length > 0 && count < maxCells) {
    const [x, z] = queue.shift()
    count++
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z

    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx
      const nz = z + dz
      if (Math.abs(nx - sx) > maxScan || Math.abs(nz - sz) > maxScan) continue
      const k = `${nx},${nz}`
      if (visited.has(k)) continue
      const nb = getBlockAt(new Vec3(nx, floorY, nz))
      if (!isSamePlatformBlock(nb)) continue
      // Evitar desbordarse por montañas altas: solo seguir si arriba está libre o es interior/muro bajo
      const above1 = getBlockAt(new Vec3(nx, floorY + 1, nz))
      const above2 = getBlockAt(new Vec3(nx, floorY + 2, nz))
      if (above1 && above1.boundingBox === 'block' && above2 && above2.boundingBox === 'block' && !isPreservedInteriorBlock(above1)) {
        continue
      }
      visited.add(k)
      queue.push([nx, nz])
    }
  }

  return { minX, maxX, minZ, maxZ, width: maxX - minX + 1, length: maxZ - minZ + 1, cells: count }
}

/**
 * Generates a combined cut-and-fill esplanade/terrace plan:
 * - clearTargets: unwanted solid blocks above floorY (top-down) to flatten hills/bumps
 * - fillTargets: missing/non-solid blocks at floorY to extend the flat platform outward
 */
function generateEsplanadePlan({
  center,
  floorY,
  radius = 8,
  width = null,
  length = null,
  direction = null,
  clearHeight = 5,
  existingBounds = null,
  expandBy = null,
  getBlockAt,
  isProtected = (b) => isPreservedInteriorBlock(b)
}) {
  if (!center || !Number.isFinite(floorY)) return { clearTargets: [], fillTargets: [], bounds: null }
  const cx = Math.floor(center.x)
  const cz = Math.floor(center.z)
  const r = Math.max(2, Math.min(Number(radius) || 8, 35))
  const dir = direction ? String(direction).toLowerCase() : null

  let minX, maxX, minZ, maxZ
  if (existingBounds && !width && !length) {
    const ext = Math.max(2, Math.min(Number(expandBy || radius) || 6, 24))
    if (dir === 'norte' || dir === 'north') {
      minX = existingBounds.minX
      maxX = existingBounds.maxX
      minZ = existingBounds.minZ - ext
      maxZ = existingBounds.minZ
    } else if (dir === 'sur' || dir === 'south') {
      minX = existingBounds.minX
      maxX = existingBounds.maxX
      minZ = existingBounds.maxZ
      maxZ = existingBounds.maxZ + ext
    } else if (dir === 'este' || dir === 'east') {
      minX = existingBounds.maxX
      maxX = existingBounds.maxX + ext
      minZ = existingBounds.minZ
      maxZ = existingBounds.maxZ
    } else if (dir === 'oeste' || dir === 'west') {
      minX = existingBounds.minX - ext
      maxX = existingBounds.minX
      minZ = existingBounds.minZ
      maxZ = existingBounds.maxZ
    } else {
      minX = existingBounds.minX - ext
      maxX = existingBounds.maxX + ext
      minZ = existingBounds.minZ - ext
      maxZ = existingBounds.maxZ + ext
    }
  } else if (dir === 'norte' || dir === 'north') {
    const halfW = Math.max(2, Math.floor((Number(width) || r * 2) / 2))
    const depth = Math.max(3, Math.min(Number(length) || r, 45))
    minX = cx - halfW
    maxX = cx + halfW
    minZ = cz - depth
    maxZ = cz
  } else if (dir === 'sur' || dir === 'south') {
    const halfW = Math.max(2, Math.floor((Number(width) || r * 2) / 2))
    const depth = Math.max(3, Math.min(Number(length) || r, 45))
    minX = cx - halfW
    maxX = cx + halfW
    minZ = cz
    maxZ = cz + depth
  } else if (dir === 'este' || dir === 'east') {
    const halfL = Math.max(2, Math.floor((Number(length) || r * 2) / 2))
    const depth = Math.max(3, Math.min(Number(width) || r, 45))
    minX = cx
    maxX = cx + depth
    minZ = cz - halfL
    maxZ = cz + halfL
  } else if (dir === 'oeste' || dir === 'west') {
    const halfL = Math.max(2, Math.floor((Number(length) || r * 2) / 2))
    const depth = Math.max(3, Math.min(Number(width) || r, 45))
    minX = cx - depth
    maxX = cx
    minZ = cz - halfL
    maxZ = cz + halfL
  } else {
    const halfW = width ? Math.max(2, Math.min(Math.floor(Number(width) / 2), 35)) : r
    const halfL = length ? Math.max(2, Math.min(Math.floor(Number(length) / 2), 35)) : r
    minX = cx - halfW
    maxX = cx + halfW
    minZ = cz - halfL
    maxZ = cz + halfL
  }

  const maxClearY = floorY + Math.max(0, Math.min(Number(clearHeight) || 5, 16))
  const clearTargets = []
  const fillTargets = []

  for (let x = minX; x <= maxX; x++) {
    for (let z = minZ; z <= maxZ; z++) {
      const floorPos = new Vec3(x, floorY, z)
      const fb = typeof getBlockAt === 'function' ? getBlockAt(floorPos) : null
      if (!fb || fb.boundingBox !== 'block' || fb.name.endsWith('_leaves')) {
        fillTargets.push({ pos: floorPos, kind: 'main' })
      }
      for (let y = maxClearY; y >= floorY + 1; y--) {
        const cp = new Vec3(x, y, z)
        const cb = typeof getBlockAt === 'function' ? getBlockAt(cp) : null
        if (!cb || cb.boundingBox !== 'block') continue
        if (isProtected(cb) || isPreservedInteriorBlock(cb)) continue
        if (cb.diggable === false) continue
        clearTargets.push({ pos: cp, name: cb.name })
      }
    }
  }

  // Cortar de arriba hacia abajo; rellenar desde lo más cercano al centro hacia afuera
  clearTargets.sort((a, b) => (b.pos.y - a.pos.y) || (Math.hypot(a.pos.x - cx, a.pos.z - cz) - Math.hypot(b.pos.x - cx, b.pos.z - cz)))
  fillTargets.sort((a, b) => Math.hypot(a.pos.x - cx, a.pos.z - cz) - Math.hypot(b.pos.x - cx, b.pos.z - cz))

  return {
    clearTargets,
    fillTargets,
    bounds: { minX, maxX, minZ, maxZ, floorY, maxClearY, width: maxX - minX + 1, length: maxZ - minZ + 1 }
  }
}

/**
 * Generates a solid foundation/plinth plan extending downward from an elevated build's floor (origin.y - 1)
 * down to solid natural ground (or targetY), covering the entire perimeter plus interior support columns.
 */
function generateFoundationPlan({ origin, w, l, getBlockAt, targetY = null, maxDepth = 40 }) {
  if (!origin || !w || !l) return []
  const ox = Math.floor(origin.x)
  const oy = Math.floor(origin.y)
  const oz = Math.floor(origin.z)
  const floorY = oy - 1
  const minYLimit = Number.isFinite(Number(targetY))
    ? Math.max(-60, Math.min(floorY - 1, Math.floor(Number(targetY))))
    : Math.max(-60, floorY - Math.max(1, Math.min(Number(maxDepth) || 40, 64)))

  const steps = []
  for (let x = 0; x < w; x++) {
    for (let z = 0; z < l; z++) {
      const isPerim = x === 0 || x === w - 1 || z === 0 || z === l - 1
      const isPillar = (x % 6 === 0 && z % 6 === 0)
      if (!isPerim && !isPillar) continue
      for (let y = floorY - 1; y >= minYLimit; y--) {
        const pos = new Vec3(ox + x, y, oz + z)
        const existing = typeof getBlockAt === 'function' ? getBlockAt(pos) : null
        if (existing && existing.boundingBox === 'block' && !existing.name.endsWith('_leaves')) {
          break
        }
        steps.push({ pos, kind: 'main' })
      }
    }
  }
  // Ordenar de abajo hacia arriba para construir sobre terreno firme sin caerse
  steps.sort((a, b) => (a.pos.y - b.pos.y) || (a.pos.x - b.pos.x) || (a.pos.z - b.pos.z))
  return steps
}

/**
 * Generates a rich, structure-specific decoration plan for ANY building type:
 * catedral_gotica, templo, castillo, ciudadela, fortaleza, piramide, gran_piramide,
 * megatorre, rascacielos, torre, coliseo, casa, mansion, or generic structures.
 */
function generateDecorationPlan({ type = 'casa', origin, w = 11, l = 11, h = 8 }) {
  const kindNorm = String(type || 'casa').toLowerCase()
  const megaSpec = getMegaBlueprintSpec(kindNorm)
  const id = megaSpec ? megaSpec.id : (
    kindNorm.includes('torre') ? 'torre'
      : (kindNorm.includes('piso') || kindNorm.includes('plataform') || kindNorm.includes('suelo') || kindNorm.includes('muro') || kindNorm.includes('pared'))
        ? 'generic'
        : 'casa'
  )

  const midX = Math.floor(w / 2)
  const midZ = Math.floor(l / 2)
  const floor2Y = Math.max(4, Math.floor(h / 2))

  const doors = []
  const lights = []
  const carpets = []
  const furniture = []
  const lightSeen = new Set()
  const addLight = (x, y, z) => {
    if (x < -1 || x > w || z < -1 || z > l) return
    const k = `${x},${y},${z}`
    if (lightSeen.has(k)) return
    lightSeen.add(k)
    lights.push(origin.offset(x, y, z))
  }
  const carpetSeen = new Set()
  const addCarpet = (x, y, z) => {
    if (x <= 0 || x >= w - 1 || z <= 0 || z >= l - 1) return
    const k = `${x},${y},${z}`
    if (carpetSeen.has(k)) return
    carpetSeen.add(k)
    carpets.push(origin.offset(x, y, z))
  }
  const addFurn = (x, y, z, names, craft, label = craft) => {
    if (x <= 0 || x >= w - 1 || z <= 0 || z >= l - 1) return
    furniture.push({ pos: origin.offset(x, y, z), names, craft, label })
  }

  const BED_NAMES = [
    'red_bed', 'white_bed', 'blue_bed', 'black_bed', 'green_bed', 'yellow_bed',
    'orange_bed', 'purple_bed', 'cyan_bed', 'light_blue_bed', 'gray_bed', 'brown_bed'
  ]
  const STAIR_NAMES = ['oak_stairs', 'spruce_stairs', 'birch_stairs', 'dark_oak_stairs', 'cobblestone_stairs', 'stone_brick_stairs']
  const LIGHT_FURN = ['lantern', 'soul_lantern', 'torch']

  let cleanInteriorPillars = false
  let buildHouseStairs = false
  let summary = 'iluminación y mobiliario'

  if (id === 'catedral_gotica' || id === 'templo') {
    summary = 'alfombra central, altar, bancas, candelabros y puertas'
    doors.push(origin.offset(midX - 1, 0, 0), origin.offset(midX, 0, 0))
    // Alfombra ceremonial por el pasillo central hasta el altar
    for (let z = 2; z < l - 3; z++) {
      addCarpet(midX, 0, z)
      if (w >= 17) {
        addCarpet(midX - 1, 0, z)
        addCarpet(midX + 1, 0, z)
      }
    }
    // Iluminación del pórtico exterior y nave central
    addLight(Math.max(1, midX - 4), 0, -1)
    addLight(Math.min(w - 2, midX + 4), 0, -1)
    for (let z = 3; z < l - 2; z += 5) {
      addLight(Math.max(2, midX - 3), 0, z)
      addLight(Math.min(w - 3, midX + 3), 0, z)
      if (w >= 25) {
        addLight(3, 0, z)
        addLight(w - 4, 0, z)
      }
    }
    // Galería superior de catedral gótica
    if (id === 'catedral_gotica' && h >= 14) {
      for (let x = 4; x < w - 4; x += 6) {
        addLight(x, 10, 3)
        addLight(x, 10, l - 4)
      }
    }
    // Altar / santuario al fondo de la nave
    const altarZ = Math.max(3, l - 4)
    addFurn(midX, 0, altarZ, ['enchanting_table', 'lectern', 'crafting_table'], 'crafting_table', 'altar')
    addFurn(midX - 2, 0, altarZ, ['bookshelf', 'chest'], 'chest', 'cofre del altar')
    addFurn(midX + 2, 0, altarZ, ['bookshelf', 'chest'], 'chest', 'cofre del altar')
    addFurn(midX - 1, 0, altarZ + 1, LIGHT_FURN, 'lantern', 'candelabro')
    addFurn(midX + 1, 0, altarZ + 1, LIGHT_FURN, 'lantern', 'candelabro')
    // Bancas / asientos a ambos lados del pasillo central
    for (let z = 5; z < l - 7; z += 4) {
      if (midX - 5 >= 2) {
        addFurn(midX - 4, 0, z, STAIR_NAMES, 'oak_stairs', 'banca')
        addFurn(midX - 5, 0, z, STAIR_NAMES, 'oak_stairs', 'banca')
      }
      if (midX + 5 <= w - 3) {
        addFurn(midX + 4, 0, z, STAIR_NAMES, 'oak_stairs', 'banca')
        addFurn(midX + 5, 0, z, STAIR_NAMES, 'oak_stairs', 'banca')
      }
    }
  } else if (id === 'castillo' || id === 'ciudadela' || id === 'fortaleza') {
    summary = 'iluminación de patio y murallas, armería, forja y salón real'
    // Antorchas en portón y patio interior
    addLight(Math.max(1, midX - 3), 0, -1)
    addLight(Math.min(w - 2, midX + 3), 0, -1)
    for (let x = 3; x < w - 3; x += 6) {
      addLight(x, 0, 3)
      addLight(x, 0, l - 4)
    }
    for (let z = 3; z < l - 3; z += 6) {
      addLight(3, 0, z)
      addLight(w - 4, 0, z)
    }
    addLight(midX, 0, midZ)
    // Alfombra real desde la entrada hacia el centro
    for (let z = 2; z <= Math.min(l - 4, midZ + 2); z++) {
      addCarpet(midX, 0, z)
    }
    // Estación de forja, armería y tesorería dentro del patio/salón
    addFurn(3, 0, 3, ['crafting_table'], 'crafting_table', 'mesa de crafteo')
    addFurn(4, 0, 3, ['blast_furnace', 'furnace'], 'furnace', 'forja')
    addFurn(5, 0, 3, ['furnace'], 'furnace', 'horno')
    addFurn(w - 4, 0, 3, ['chest'], 'chest', 'cofre de armería')
    addFurn(w - 5, 0, 3, ['chest'], 'chest', 'cofre de tesorería')
    addFurn(w - 4, 0, 4, ['anvil', 'smithing_table', 'grindstone', 'barrel'], 'barrel', 'estación de armería')
    addFurn(midX, 0, Math.min(l - 4, midZ + 3), ['enchanting_table', 'chest'], 'chest', 'trono/tesoro')
  } else if (id === 'piramide' || id === 'gran_piramide') {
    summary = 'cámara del tesoro, pasillo iluminado y altar central'
    addLight(Math.max(1, midX - 2), 0, -1)
    addLight(Math.min(w - 2, midX + 2), 0, -1)
    for (let z = 2; z <= midZ; z += 4) {
      addLight(midX - 1, 0, z)
      addLight(midX + 1, 0, z)
      addCarpet(midX, 0, z)
    }
    // Cuatro esquinas iluminadas de la cámara central
    for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      addLight(midX + dx, 0, midZ + dz)
    }
    addFurn(midX, 0, midZ, ['chest'], 'chest', 'cofre del faraón')
    addFurn(midX + 1, 0, midZ, ['chest'], 'chest', 'cofre del tesoro')
    addFurn(midX - 2, 0, midZ, ['enchanting_table', 'crafting_table'], 'crafting_table', 'altar')
    addFurn(midX + 2, 0, midZ, ['furnace'], 'furnace', 'brasero')
  } else if (id === 'megatorre' || id === 'rascacielos' || id === 'torre') {
    summary = 'iluminación por pisos, puerta y estación base'
    doors.push(origin.offset(midX, 0, 0))
    addLight(Math.max(0, midX - 1), 0, -1)
    addLight(Math.min(w - 1, midX + 1), 0, -1)
    const floorStep = id === 'megatorre' ? 6 : 5
    for (let y = 0; y < h - 1; y += floorStep) {
      addLight(midX, y, midZ)
      if (w >= 9) {
        addLight(Math.min(w - 2, midX - 2), y, Math.min(l - 2, midZ - 2))
        addLight(Math.max(1, midX + 2), y, Math.max(1, midZ + 2))
      }
    }
    addFurn(Math.max(1, w - 2), 0, Math.min(l - 2, 2), ['crafting_table'], 'crafting_table', 'mesa')
    addFurn(Math.max(1, w - 2), 0, Math.min(l - 2, 3), ['furnace'], 'furnace', 'horno')
    addFurn(Math.min(w - 2, 2), 0, Math.max(1, l - 2), ['chest'], 'chest', 'cofre')
    addFurn(Math.min(w - 2, 3), 0, Math.max(1, l - 2), BED_NAMES, 'white_bed', 'cama')
  } else if (id === 'coliseo') {
    summary = 'iluminación de arena y estación de combate'
    addLight(Math.max(1, midX - 2), 0, -1)
    addLight(Math.min(w - 2, midX + 2), 0, -1)
    for (let x = 4; x < w - 4; x += 5) {
      addLight(x, 0, 4)
      addLight(x, 0, l - 5)
    }
    for (let z = 4; z < l - 4; z += 5) {
      addLight(4, 0, z)
      addLight(w - 5, 0, z)
    }
    addFurn(midX - 2, 0, 3, ['chest'], 'chest', 'cofre de gladiador')
    addFurn(midX + 2, 0, 3, ['crafting_table'], 'crafting_table', 'mesa de combate')
    addFurn(midX + 3, 0, 3, ['furnace'], 'furnace', 'horno')
  } else if (id === 'casa' || id === 'mansion') {
    summary = 'escalera de 2 bloques, puertas dobles, antorchas, alfombra, cama, cofres, mesa y hornos'
    cleanInteriorPillars = (id === 'casa')
    buildHouseStairs = (id === 'casa' && h >= 6)
    doors.push(origin.offset(midX - 1, 0, 0), origin.offset(midX, 0, 0))
    const torchYs = h >= 6 ? [0, floor2Y + 1] : [0]
    for (const ty of torchYs) {
      addLight(2, ty, 2)
      addLight(w - 3, ty, 2)
      addLight(2, ty, l - 3)
      addLight(w - 3, ty, l - 3)
      addLight(midX, ty, midZ)
      addLight(midX, ty, 2)
      addLight(midX, ty, l - 3)
    }
    addLight(Math.max(0, midX - 1), 0, -1)
    addLight(Math.min(w - 1, midX + 2), 0, -1)
    // Alfombra de sala en planta baja
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        addCarpet(midX + dx, 0, midZ + dz)
      }
    }
    addFurn(w - 2, 0, 2, ['crafting_table'], 'crafting_table', 'mesa de crafteo')
    addFurn(w - 2, 0, 3, ['furnace'], 'furnace', 'horno')
    addFurn(w - 2, 0, 4, ['furnace'], 'furnace', 'horno')
    addFurn(w - 2, 0, Math.max(5, l - 3), ['chest'], 'chest', 'cofre')
    addFurn(w - 2, 0, Math.max(6, l - 2), ['chest'], 'chest', 'cofre doble')
    addFurn(Math.max(2, w - 3), h >= 6 ? floor2Y + 1 : 0, l - 3, BED_NAMES, 'white_bed', 'cama')
    addFurn(Math.max(2, w - 4), 0, l - 2, ['bookshelf', 'barrel'], 'barrel', 'estantería')
  } else {
    summary = 'iluminación perimetral y estación útil'
    for (let x = 1; x < w - 1; x += 6) {
      addLight(x, 0, 1)
      addLight(x, 0, Math.max(1, l - 2))
    }
    for (let z = 1; z < l - 1; z += 6) {
      addLight(1, 0, z)
      addLight(Math.max(1, w - 2), 0, z)
    }
    addFurn(1, 0, 1, ['crafting_table'], 'crafting_table', 'mesa')
    addFurn(2, 0, 1, ['chest'], 'chest', 'cofre')
  }

  return {
    id,
    doors,
    lights,
    carpets,
    furniture,
    cleanInteriorPillars,
    buildHouseStairs,
    summary
  }
}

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

function isItemEnchanted(item) {
  if (!item) return false
  if (Array.isArray(item.enchants) && item.enchants.length > 0) return true
  try {
    if (Array.isArray(item.components)) {
      const ench = item.components.find((c) => c && (c.type === 'enchantments' || c.type === 'stored_enchantments'))
      if (ench && ench.data) {
        if (Array.isArray(ench.data.enchantments) && ench.data.enchantments.length > 0) return true
        if (typeof ench.data === 'object' && Object.keys(ench.data).length > 0) return true
      }
    }
    const nbtEnch = item.nbt?.value?.Enchantments?.value?.value || item.nbt?.value?.ench?.value?.value
    if (Array.isArray(nbtEnch) && nbtEnch.length > 0) return true
  } catch (_) {}
  return false
}

function isValuableToolNearBreak(item, minRemaining = 35) {
  if (!item || !item.name) return false
  const n = item.name
  const isValuable = n.startsWith('diamond_') || n.startsWith('netherite_') || isItemEnchanted(item)
  if (!isValuable) return false
  let maxDur = item.maxDurability || 0
  if (!maxDur) {
    if (n.startsWith('netherite_')) maxDur = 2031
    else if (n.startsWith('diamond_')) maxDur = 1561
    else if (n.startsWith('iron_')) maxDur = 250
    else if (n.startsWith('stone_')) maxDur = 131
    else if (n.startsWith('golden_')) maxDur = 32
    else if (n.startsWith('wooden_')) maxDur = 59
  }
  if (!maxDur) return false
  let used = typeof item.durabilityUsed === 'number' ? item.durabilityUsed : 0
  if (!used && Array.isArray(item.components)) {
    const dmg = item.components.find((c) => c && c.type === 'damage')
    if (dmg && typeof dmg.data === 'number') used = dmg.data
  }
  if (!used && item.nbt?.value?.Damage?.value) {
    used = Number(item.nbt.value.Damage.value) || 0
  }
  const left = Math.max(0, maxDur - used)
  return left <= minRemaining
}

function createBuilderHelpers(ctx) {
  const {
    getBot, getSafeMovements, getDigMovements, stopCurrentTasks, getCancelToken,
    setMode, sleep, formatCoords, openContainerSafe, isBadChest,
    equipFromList, PICKAXE_PRIORITY, AXE_PRIORITY, memory, onEnsureBuildReadiness, onEnsurePickaxe,
    teleportTo, allowTp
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

  function loadBuildHistory() {
    try {
      if (fs.existsSync(BUILD_HISTORY_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(BUILD_HISTORY_FILE, 'utf8'))
        if (parsed && typeof parsed === 'object') return parsed
      }
    } catch (_) {}
    return {}
  }

  function saveActiveBuild(data) {
    try {
      const record = { ...data, updatedAt: Date.now() }
      const payload = JSON.stringify(record, null, 2)
      fs.writeFileSync(ACTIVE_BUILD_FILE, payload, 'utf8')
      fs.writeFileSync(LAST_BUILD_FILE, payload, 'utf8')
      if (record.type && record.origin) {
        const hist = loadBuildHistory()
        const key = String(record.type).toLowerCase().replace(/\s+/g, '_')
        hist[key] = record
        fs.writeFileSync(BUILD_HISTORY_FILE, JSON.stringify(hist, null, 2), 'utf8')
      }
    } catch (_) {}
  }

  function findSavedBuildByType(preferredType) {
    if (!preferredType) return null
    const norm = String(preferredType).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '_')
    const mega = getMegaBlueprintSpec(norm)
    const targetId = mega ? mega.id : norm
    const active = loadActiveBuild()
    const matches = (b) => {
      if (!b || !b.type || !b.origin) return false
      const bt = String(b.type).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '_')
      return bt === targetId || bt.includes(targetId) || targetId.includes(bt)
    }
    if (matches(active)) return active
    const last = loadLastBuild()
    if (matches(last)) return last
    const hist = loadBuildHistory()
    const all = Object.values(hist).filter(matches).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    return all[0] || null
  }

  function loadActiveBuild() {
    try {
      if (fs.existsSync(ACTIVE_BUILD_FILE)) {
        return JSON.parse(fs.readFileSync(ACTIVE_BUILD_FILE, 'utf8'))
      }
    } catch (_) {}
    return null
  }

  function loadLastBuild() {
    const active = loadActiveBuild()
    if (active) return active
    try {
      if (fs.existsSync(LAST_BUILD_FILE)) {
        return JSON.parse(fs.readFileSync(LAST_BUILD_FILE, 'utf8'))
      }
    } catch (_) {}
    return null
  }

  function getKnownHouseBounds() {
    const saved = loadLastBuild()
    if (saved && saved.origin) {
      return {
        origin: new Vec3(saved.origin.x, saved.origin.y, saved.origin.z),
        w: saved.width || 11,
        l: saved.length || 11,
        h: saved.height || 8,
        minX: saved.origin.x,
        maxX: saved.origin.x + (saved.width || 11) - 1,
        minY: saved.origin.y,
        maxY: saved.origin.y + (saved.height || 8),
        minZ: saved.origin.z,
        maxZ: saved.origin.z + (saved.length || 11) - 1
      }
    }
    return null
  }

  function clearActiveBuild() {
    try {
      if (fs.existsSync(ACTIVE_BUILD_FILE)) fs.unlinkSync(ACTIVE_BUILD_FILE)
    } catch (_) {}
  }

  function pickSingleUniformBlock(materialNames, materialLabel) {
    const bot = getBot()
    const inv = bot ? bot.inventory.items() : []
    const labelLow = String(materialLabel || '').toLowerCase()
    const isWood = labelLow.includes('madera') || materialNames.some((n) => n.endsWith('_planks'))
    const isStone = labelLow.includes('piedra') || materialNames.includes('cobblestone')

    if (isStone && bot && bot.entity) {
      return bot.entity.position.y > 0 ? 'cobblestone' : 'cobbled_deepslate'
    }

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

  let activePlanKeys = new Set()
  let activeScaffoldBlocks = []
  let isGatheringOutside = false
  let lastPillarUpAt = 0
  const posKey = (p) => `${p.x},${p.y},${p.z}`

  async function cleanupTemporaryScaffolds(myToken) {
    const bot = getBot()
    if (!bot || !bot.entity || !activeScaffoldBlocks.length) return 0
    const toRemove = [...activeScaffoldBlocks].sort((a, b) => b.y - a.y)
    activeScaffoldBlocks = []
    let removed = 0
    for (const sp of toRemove) {
      if (myToken !== getCancelToken() || !isConnected()) break
      if (activePlanKeys.has(posKey(sp))) continue
      const b = bot.blockAt(sp)
      if (!b || b.boundingBox !== 'block' || isProtectedBlock(b)) continue
      const ok = await digBlockForBuild(b, myToken)
      if (ok) removed++
    }
    if (removed > 0) {
      console.log(`[Construcción] Retirados ${removed} bloque(s) temporales de andamio/pilar.`)
    }
    return removed
  }

  async function pillarUpTowardY(targetY, myToken) {
    const bot = getBot()
    const fillNames = ['cobblestone', 'cobbled_deepslate', 'dirt', 'stone', 'deepslate', 'oak_planks', 'spruce_planks', 'birch_planks']
    let climbed = 0
    while (myToken === getCancelToken() && isConnected() && Math.floor(bot.entity.position.y) < targetY && climbed < 36) {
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
        if (Math.floor(bot.entity.position.y) > feet.y) {
          climbed++
          lastPillarUpAt = Date.now()
          if (!activePlanKeys.has(posKey(feet))) {
            activeScaffoldBlocks.push(feet.clone())
          }
        } else break
      } catch (_) {
        try { bot.setControlState('jump', false) } catch (_) {}
        break
      }
    }
    return climbed > 0
  }

  async function safeDescendTowardY(targetY, myToken) {
    const bot = getBot()
    // No romper el pilar recién colocado para subir (evita bucle subir -> romper -> volver a subir)
    if (Date.now() - lastPillarUpAt < 8000) return false
    let stepped = 0
    while (myToken === getCancelToken() && isConnected() && Math.floor(bot.entity.position.y) > targetY + 3 && stepped < 8) {
      const feet = bot.entity.position.floored()
      const under = bot.blockAt(feet.offset(0, -1, 0))
      const under2 = bot.blockAt(feet.offset(0, -2, 0))
      if (!under || under.boundingBox !== 'block' || isProtectedBlock(under)) break
      // Jamás romper bloques que pertenecen al plano de la obra actual
      if (activePlanKeys.has(posKey(under.position))) break
      if (!under2 || under2.boundingBox !== 'block') break
      const dug = await digBlockForBuild(under, myToken)
      if (!dug) break
      await sleep(140)
      stepped++
    }
    return stepped > 0
  }

  async function steerDirectToward(pos, myToken, stopDist = 3.5) {
    const bot = getBot()
    const center = pos.offset(0.5, 0.5, 0.5)
    const startPos = bot.entity.position
    const horiz = Math.hypot(center.x - startPos.x, center.z - startPos.z)
    if (horiz > 9.5 || Math.abs(pos.y - startPos.y) > 1.2) return false

    bot.pathfinder.setGoal(null)
    const t0 = Date.now()
    try {
      while (myToken === getCancelToken() && isConnected() && Date.now() - t0 < 1050) {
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
        await sleep(35)
      }
    } finally {
      try {
        bot.setControlState('forward', false)
        bot.setControlState('sprint', false)
        bot.setControlState('jump', false)
      } catch (_) {}
    }
    return bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.5
  }

  function findSafeTpStandNear(pos) {
    const bot = getBot()
    if (!bot) return null
    const offsets = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [1, 1], [-1, 1], [1, -1], [-1, -1],
      [2, 0], [-2, 0], [0, 2], [0, -2],
      [2, 1], [-2, 1], [2, -1], [-2, -1],
      [1, 2], [-1, 2], [1, -2], [-1, -2],
      [3, 0], [-3, 0], [0, 3], [0, -3]
    ]
    for (const dy of [0, -1, 1, -2, 2, -3]) {
      for (const [dx, dz] of offsets) {
        const sp = pos.offset(dx, dy, dz)
        if (sp.equals(pos)) continue
        const bFeet = bot.blockAt(sp)
        const bHead = bot.blockAt(sp.offset(0, 1, 0))
        const bBelow = bot.blockAt(sp.offset(0, -1, 0))
        if (bFeet && bFeet.boundingBox === 'empty' && bHead && bHead.boundingBox === 'empty' && bBelow && bBelow.boundingBox === 'block') {
          if (sp.offset(0.5, 1.5, 0.5).distanceTo(pos.offset(0.5, 0.5, 0.5)) <= 4.35) {
            return sp
          }
        }
      }
    }
    return null
  }

  async function gotoReach(pos, myToken, range = 3) {
    const bot = getBot()
    const center = pos.offset(0.5, 0.5, 0.5)
    const eyeDist = bot.entity.position.offset(0, 1.5, 0).distanceTo(center)
    if (eyeDist <= 4.55) return true

    if (eyeDist <= 7.0 && Math.abs(pos.y - bot.entity.position.y) <= 1.1) {
      const okDirect = await steerDirectToward(pos, myToken, 3.6)
      if (okDirect || myToken !== getCancelToken()) return okDirect
    }

    // Teletransporte inteligente para distancias medias/alturas (respetando anti-spam del servidor)
    if (typeof teleportTo === 'function' && (!allowTp || allowTp()) && (eyeDist > 4.55 || Math.abs(pos.y - bot.entity.position.y) > 1.5)) {
      const stand = findSafeTpStandNear(pos)
      if (stand) {
        const tpOk = await teleportTo(stand.x, stand.y, stand.z)
        if (myToken !== getCancelToken()) return false
        if (tpOk && bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.65) {
          return true
        }
      }
    }

    if (pos.y > bot.entity.position.y + 3.5) {
      await gotoWithTimeout(new GoalNear(pos.x, pos.y - 1, pos.z, 2), 1800)
      if (myToken !== getCancelToken()) return false
      if (bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.6) return true
      if (pos.y > bot.entity.position.y + 3.5) {
        await gotoWithTimeout(new GoalNear(pos.x, Math.floor(bot.entity.position.y), pos.z, 2), 1600)
        await pillarUpTowardY(pos.y - 2, myToken)
        if (myToken !== getCancelToken()) return false
        if (bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.65) return true
      }
    }

    await gotoWithTimeout(new GoalNear(pos.x, pos.y, pos.z, Math.max(2, range)), 1500)
    if (myToken !== getCancelToken()) return false
    if (bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.65) return true

    if (bot.entity.position.y > pos.y + 4) {
      await safeDescendTowardY(pos.y, myToken)
      if (myToken !== getCancelToken()) return false
      await gotoWithTimeout(new GoalNear(pos.x, pos.y, pos.z, range), 1500)
      if (bot.entity.position.offset(0, 1.5, 0).distanceTo(center) <= 4.65) return true
    }

    if (activePlanKeys.size === 0 || isGatheringOutside) {
      try {
        bot.pathfinder.setMovements(getDigMovements())
        await Promise.race([
          bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, range)),
          new Promise((_, reject) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} reject(new Error('t')) }, 2000))
        ])
      } catch (_) {}
    } else {
      await gotoWithTimeout(new GoalNear(pos.x, pos.y, pos.z, Math.max(3, range)), 1400)
    }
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
    const needsPick = block.name && (block.name.includes('stone') || block.name.includes('cobble') || block.name.includes('brick') || block.name.includes('deepslate') || block.name.includes('obsidian'))
    const hasUsablePick = () => bot.inventory.items().some((i) => i.name.endsWith('_pickaxe') && !isValuableToolNearBreak(i))
    if (needsPick && onEnsurePickaxe && !hasUsablePick()) {
      await onEnsurePickaxe(1).catch(() => false)
      if (myToken !== getCancelToken() || !isConnected()) return false
      if (!hasUsablePick()) return false
    }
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
      await sleep(20)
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
      sourceNames = bot.entity.position.y > 10
        ? ['deepslate', 'stone']
        : ['deepslate']
    } else {
      sourceNames = ['stone']
    }

    const sourceIds = sourceNames
      .map((n) => bot.registry.blocksByName[n]?.id)
      .filter((id) => id !== undefined)
    if (!sourceIds.length) return false

    const isInsideHouse = (p) => {
      if (!houseBounds) return false
      return p.x >= houseBounds.minX - 2 && p.x <= houseBounds.maxX + 2 &&
        p.z >= houseBounds.minZ - 2 && p.z <= houseBounds.maxZ + 2 &&
        p.y >= houseBounds.minY - 4 && p.y <= houseBounds.maxY + 4
    }

    const targetDigs = isWood ? 192 : (activePlanKeys.size > 2000 ? 1024 : 384)
    let gathered = 0
    const countMatInInv = () => bot.inventory.items()
      .filter((i) => materialNames.includes(i.name) || (!isWood && !isDirt && (i.name === 'cobblestone' || i.name === 'cobbled_deepslate' || i.name === 'stone' || i.name === 'deepslate')))
      .reduce((s, i) => s + i.count, 0)
    const startInvCount = countMatInInv()
    const invGained = () => Math.max(0, countMatInInv() - startInvCount)
    buildProgressState.phase = isWood ? `Talando madera (0/${targetDigs})` : `Minando piedra (0/${targetDigs})`
    isGatheringOutside = true
    try {
    const startPosOnBuild = bot.entity.onGround ? bot.entity.position.floored().clone() : null
    const findSolidGroundY = (tx, tz, maxScanY = 240) => {
      const topY = Math.min(260, Math.floor(maxScanY))
      for (let y = topY; y >= -50; y--) {
        const below = bot.blockAt(new Vec3(tx, y - 1, tz))
        const bf = bot.blockAt(new Vec3(tx, y, tz))
        const bh = bot.blockAt(new Vec3(tx, y + 1, tz))
        if (
          below && below.boundingBox === 'block' &&
          !below.name.includes('lava') && !below.name.includes('water') && !below.name.endsWith('_leaves') &&
          bf && bf.boundingBox === 'empty' && !bf.name.includes('lava') &&
          bh && bh.boundingBox === 'empty' && !bh.name.includes('lava')
        ) {
          return y
        }
      }
      return null
    }

    if (houseBounds) {
      const midX = Math.floor((houseBounds.minX + houseBounds.maxX) / 2)
      const midZ = Math.floor((houseBounds.minZ + houseBounds.maxZ) / 2)
      const exitTargets = [
        new Vec3(midX, houseBounds.minY, houseBounds.minZ - 8),
        new Vec3(midX, houseBounds.minY, houseBounds.maxZ + 8),
        new Vec3(houseBounds.minX - 8, houseBounds.minY, midZ),
        new Vec3(houseBounds.maxX + 8, houseBounds.minY, midZ)
      ].map((ext) => {
        const gy = findSolidGroundY(ext.x, ext.z, Math.min(houseBounds.minY + 12, 240))
        if (gy !== null) ext.y = gy
        return ext
      }).sort((a, b) => a.distanceTo(bot.entity.position) - b.distanceTo(bot.entity.position))

      for (const ext of exitTargets) {
        if (!isInsideHouse(bot.entity.position.floored())) break
        if (myToken !== getCancelToken() || !isConnected()) return false
        if (typeof teleportTo === 'function' && (!allowTp || allowTp())) {
          const tpOut = await teleportTo(ext.x, ext.y, ext.z)
          if (tpOut && !isInsideHouse(bot.entity.position.floored())) break
        }
        await gotoWithTimeout(new GoalNear(ext.x, ext.y, ext.z, 3), 12000)
        if (!isInsideHouse(bot.entity.position.floored())) break
        try {
          bot.pathfinder.setMovements(getDigMovements())
          await Promise.race([
            bot.pathfinder.goto(new GoalNear(ext.x, ext.y, ext.z, 3)),
            new Promise((_, reject) => setTimeout(() => { try { bot.pathfinder.setGoal(null) } catch (_) {} reject(new Error('t')) }, 8000))
          ])
        } catch (_) {}
      }
    }

    const ensurePickaxeReady = async () => {
      if (isWood || isDirt) return true
      let hasPick = bot.inventory.items().some((i) => i.name.endsWith('_pickaxe') && !isValuableToolNearBreak(i))
      if (!hasPick && onEnsurePickaxe) {
        await onEnsurePickaxe(1).catch(() => false)
        hasPick = bot.inventory.items().some((i) => i.name.endsWith('_pickaxe') && !isValuableToolNearBreak(i))
      }
      return hasPick
    }

    if (!isWood && !isDirt) {
      const hasPick = await ensurePickaxeReady()
      if (!hasPick) {
        bot.chat('No tengo pico para picar piedra y no encontré madera/piedra cerca para hacer uno.')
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

    await freeInventorySpaceForBuild(6)

    bot.chat(isWood
      ? `Sin ${material}. Talando árboles (meta: ${targetDigs})...`
      : `Sin ${material}. Minando piedra (meta: ${targetDigs})...`)
    console.log(`[Construcción] Recolección masiva de ${material} (meta: ${targetDigs} bloques en inventario)...`)

    if (isWood) {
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
      const botSlot = Number(process.env.BOT_SLOT) || 0
      const isDeadlyNear = (pos) => {
        for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
          const nb = bot.blockAt(pos.offset(dx, dy, dz))
          if (nb && (nb.name === 'lava' || nb.name === 'flowing_lava' || nb.name === 'water' || nb.name === 'flowing_water')) return true
        }
        return false
      }

      const pickupNearbyStoneDrops = async (nearPos, maxDrops = 6) => {
        const botPosNow = bot.entity?.position
        if (!botPosNow) return
        const center = nearPos || botPosNow
        for (let sweep = 0; sweep < maxDrops && myToken === getCancelToken() && isConnected(); sweep++) {
          if (bot.inventory.emptySlotCount() <= 1) {
            const hasSpace = await freeInventorySpaceForBuild(3)
            if (!hasSpace) break
          }
          const cur = bot.entity.position
          const drops = Object.values(bot.entities)
            .filter((e) =>
              e && e.position && (e.name === 'item' || e.type === 'object') &&
              e.position.distanceTo(center) <= 7.5 &&
              Math.abs(e.position.y - cur.y) <= 4.5
            )
            .sort((a, b) => a.position.distanceTo(cur) - b.position.distanceTo(cur))
          if (!drops.length) break
          const d = drops[0]
          const dp = d.position.floored()
          const ok = await gotoWithTimeout(new GoalBlock(dp.x, dp.y, dp.z), 1800)
          if (!ok) {
            await gotoWithTimeout(new GoalNear(d.position.x, d.position.y, d.position.z, 0.5), 1400)
          }
          await sleep(130)
          const stillThere = bot.entities[d.id]
          if (stillThere && stillThere.position && stillThere.position.distanceTo(bot.entity.position) > 1.8) {
            break
          }
        }
      }

      const badTargets = new Set()
      let lastReportMilestone = 0
      let searchFails = 0

      while (invGained() < targetDigs && gathered < targetDigs * 2 && searchFails < 6 && myToken === getCancelToken() && isConnected()) {
        if (!await ensurePickaxeReady()) {
          console.log('[Construcción] Me quedé sin pico durante la recolección de piedra y no pude craftear otro.')
          break
        }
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
          maxDistance: 56,
          count: 140
        }).filter((p) => {
          if (!p || p.y < -52) return false
          if (isInsideHouse(p) || isDeadlyNear(p)) return false
          return !badTargets.has(`${p.x},${p.y},${p.z}`)
        })

        if (!foundPositions.length) break

        foundPositions.sort((a, b) => {
          const da = a.distanceTo(botPos) + Math.abs(a.y - botPos.y) * 1.8
          const db = b.distanceTo(botPos) + Math.abs(b.y - botPos.y) * 1.8
          return da - db
        })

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
            if (veinDug % 5 === 0) {
              await pickupNearbyStoneDrops(p, 3)
            }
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
          await pickupNearbyStoneDrops(lastDugPos, 6)
          await sleep(140)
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
          if (!await ensurePickaxeReady()) {
            console.log('[Construcción] Me quedé sin pico en la cantera y no pude craftear otro.')
            break
          }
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

      await pickupNearbyStoneDrops(bot.entity.position, 6)

      const canUseTp = typeof teleportTo === 'function' && (!allowTp || allowTp())
      if (!canUseTp && originPos && Math.floor(bot.entity.position.y) < originPos.y - 2) {
        await pillarUpTowardY(originPos.y, myToken)
      }
    }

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

    const canTpReturn = typeof teleportTo === 'function' && (!allowTp || allowTp())
    const isSolidStandSpot = (p) => {
      if (!p) return false
      const below = bot.blockAt(p.offset(0, -1, 0))
      const bf = bot.blockAt(p)
      const bh = bot.blockAt(p.offset(0, 1, 0))
      return Boolean(
        below && below.boundingBox === 'block' &&
        (!bf || bf.boundingBox === 'empty') &&
        (!bh || bh.boundingBox === 'empty')
      )
    }

    let returnSpot = null
    if (isSolidStandSpot(startPosOnBuild)) {
      returnSpot = startPosOnBuild
    } else if (originPos && isSolidStandSpot(originPos)) {
      returnSpot = originPos
    } else if (originPos && isSolidStandSpot(originPos.offset(0, 1, 0))) {
      returnSpot = originPos.offset(0, 1, 0)
    } else if (houseBounds) {
      const refPos = startPosOnBuild || originPos || bot.entity.position.floored()
      let bestDist = Infinity
      for (const tryY of [originPos ? originPos.y : houseBounds.minY + 1, originPos ? originPos.y + 1 : houseBounds.minY + 2]) {
        for (let x = houseBounds.minX; x <= houseBounds.maxX; x++) {
          for (let z = houseBounds.minZ; z <= houseBounds.maxZ; z++) {
            const cand = new Vec3(x, tryY, z)
            if (!isSolidStandSpot(cand)) continue
            const d = cand.distanceTo(refPos)
            if (d < bestDist) {
              bestDist = d
              returnSpot = cand
            }
          }
        }
        if (returnSpot) break
      }
    }
    if (!returnSpot && originPos) returnSpot = originPos.offset(0, 1, 0)

    if (returnSpot) {
      const tpBack = canTpReturn
        ? await teleportTo(returnSpot.x, returnSpot.y, returnSpot.z)
        : false
      if (!tpBack) {
        await gotoWithTimeout(new GoalNear(returnSpot.x, returnSpot.y, returnSpot.z, 3), 10000)
      }
    }

    let gotMat = Boolean(findMaterialItemInInventory(materialNames))
    if (!gotMat && !isWood && !isDirt) {
      for (const alt of ['cobblestone', 'stone', 'cobbled_deepslate', 'deepslate']) {
        if (bot.inventory.items().some((i) => i.name === alt)) {
          if (!materialNames.includes(alt)) materialNames.push(alt)
          gotMat = true
          console.log(`[Construcción] Detectado "${alt}" en inventario (ej. por Toque de Seda), aceptándolo para continuar la obra sin pausar.`)
        }
      }
    }
    if (gotMat) {
      const totalNow = countMatInInv()
      console.log(`[Construcción] Conseguí ${totalNow} de ${material} en inventario (${gathered} bloques picados), retomando obra...`)
      bot.chat(`Tengo ${totalNow} de ${material}. Regresando a construir.`)
    }
    return gotMat
    } finally {
      isGatheringOutside = false
    }
  }

  async function placeBlockAt(pos, materialNames, myToken, gatherCtx = null) {
    const bot = getBot()
    const existing = bot.blockAt(pos)
    if (existing && isProtectedBlock(existing)) return false
    if (existing && existing.boundingBox === 'block') {
      if (materialNames.includes(existing.name)) return false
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
    if (!ref) {
      // Intenta colocar un bloque temporal de soporte/andamio en un vecino vacío que SÍ tenga vecino sólido
      const scaffoldDirs = [
        new Vec3(0, -1, 0),
        new Vec3(1, 0, 0),
        new Vec3(-1, 0, 0),
        new Vec3(0, 0, 1),
        new Vec3(0, 0, -1)
      ]
      for (const sd of scaffoldDirs) {
        const scPos = pos.plus(sd)
        const scBlk = bot.blockAt(scPos)
        if (!scBlk || scBlk.boundingBox !== 'empty') continue
        let scRef = null
        let scFace = null
        for (const sf of faces) {
          const snb = bot.blockAt(scPos.plus(sf))
          if (snb && snb.boundingBox === 'block') {
            scRef = snb
            scFace = sf.scaled(-1)
            break
          }
        }
        if (!scRef) continue
        const scReached = await gotoReach(scPos, myToken, 3.5)
        if (!scReached || myToken !== getCancelToken()) continue
        await stepAwayIfInside(scPos, myToken)
        try {
          const scItem = findMaterialItemInInventory(materialNames)
          if (!scItem) return null
          if (!bot.heldItem || bot.heldItem.name !== scItem.name) await bot.equip(scItem, 'hand')
          if (typeof bot._genericPlace === 'function') {
            await bot._genericPlace(scRef, scFace, { forceLook: true, swingArm: 'right' })
            await sleep(75)
          } else {
            await Promise.race([
              bot.placeBlock(scRef, scFace),
              new Promise((_, reject) => setTimeout(() => reject(new Error('place_timeout')), 1500))
            ])
          }
          const placedSc = bot.blockAt(scPos)
          if (placedSc && placedSc.boundingBox === 'block') {
            if (!activePlanKeys.has(posKey(scPos))) {
              activeScaffoldBlocks.push(scPos.clone())
            }
            ref = placedSc
            faceVec = sd.scaled(-1)
            break
          }
        } catch (_) {}
      }
      if (!ref) return false
    }

    const reached = await gotoReach(pos, myToken, 3)
    if (!reached || myToken !== getCancelToken()) return false

    await stepAwayIfInside(pos, myToken)
    if (myToken !== getCancelToken()) return false

    const tuning = memory && typeof memory.getTuning === 'function' ? memory.getTuning() : { placeDelayMs: 45 }
    try {
      const freshItem = findMaterialItemInInventory(materialNames)
      if (!freshItem) return null
      if (!bot.heldItem || bot.heldItem.name !== freshItem.name) {
        await bot.equip(freshItem, 'hand')
      }
      if (typeof bot._genericPlace === 'function') {
        await bot._genericPlace(ref, faceVec, { forceLook: true, swingArm: 'right' })
        await sleep(Math.max(20, Math.min(45, tuning.placeDelayMs || 24)))
        let placed = bot.blockAt(pos)
        if (!placed || placed.boundingBox !== 'block') {
          await sleep(38)
          placed = bot.blockAt(pos)
        }
        const ok = Boolean(placed && placed.boundingBox === 'block')
        if (memory && typeof memory.recordBuildPlacement === 'function') memory.recordBuildPlacement(ok)
        return ok
      }
      await Promise.race([
        bot.placeBlock(ref, faceVec),
        new Promise((_, reject) => setTimeout(() => reject(new Error('place_timeout')), 1200))
      ])
      await sleep(Math.max(18, Math.min(35, tuning.placeDelayMs || 20)))
      const placed = bot.blockAt(pos)
      const ok = Boolean(placed && placed.boundingBox === 'block')
      if (memory && typeof memory.recordBuildPlacement === 'function') memory.recordBuildPlacement(ok)
      return ok
    } catch (_) {
      if (memory && typeof memory.recordBuildPlacement === 'function') memory.recordBuildPlacement(false)
      return false
    }
  }

  function itemHasSilkTouch(item) {
    if (!item) return false
    if (Array.isArray(item.enchants)) {
      if (item.enchants.some((e) => String(e.name || '').toLowerCase().includes('silk_touch'))) return true
    }
    try {
      const s = JSON.stringify(item.nbt || item.components || '')
      if (s.toLowerCase().includes('silk_touch')) return true
    } catch (_) {}
    return false
  }

  async function equipBestToolForBlock(block) {
    const bot = getBot()
    if (!block || !block.name) return
    const n = block.name
    if (n.includes('log') || n.includes('planks') || n.includes('wood')) {
      await equipFromList(AXE_PRIORITY)
    } else if (n.includes('stone') || n.includes('cobble') || n.includes('brick') || n.includes('deepslate') || n.includes('obsidian')) {
      const allPicks = bot.inventory.items().filter((i) => PICKAXE_PRIORITY.includes(i.name))
      const picks = allPicks.filter((i) => !isValuableToolNearBreak(i))
      if (picks.length === 0 && allPicks.length > 0) {
        console.log(`[Protección] Evitando romper pico valioso (${allPicks[0].name}) con poca durabilidad.`)
        if (onEnsurePickaxe) await onEnsurePickaxe(1).catch(() => false)
      }
      const safePicks = bot.inventory.items().filter((i) => PICKAXE_PRIORITY.includes(i.name) && !isValuableToolNearBreak(i))
      const nonSilk = safePicks.filter((i) => !itemHasSilkTouch(i))
      const pool = (n === 'stone' || n === 'deepslate') && nonSilk.length > 0 ? nonSilk : safePicks
      if (pool.length > 0) {
        pool.sort((a, b) => PICKAXE_PRIORITY.indexOf(a.name) - PICKAXE_PRIORITY.indexOf(b.name))
        if (!bot.heldItem || bot.heldItem.slot !== pool[0].slot) {
          try { await bot.equip(pool[0], 'hand') } catch (_) {}
        }
      }
    } else {
      const shovel = bot.inventory.items().find((i) => i.name.endsWith('_shovel') && !isValuableToolNearBreak(i))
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

    if (typeof onEnsureBuildReadiness === 'function') {
      try { await onEnsureBuildReadiness() } catch (_) {}
      if (!isConnected()) return
    }

    stopCurrentTasks('bridge', true)
    const myToken = getCancelToken()

    const safeRadius = Math.max(4, Math.min(Number(radius) || 12, 20))
    let positions = bot.findBlocks({ matching: fromIds, maxDistance: safeRadius, count: maxBlocks })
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

    if (!findMaterialItemInInventory(toNames)) {
      const ok = await restockMaterialFromChests(toNames, myToken)
      if (!ok) {
        bot.chat(`No traigo ${toMaterial} ni encontré en cofres cercanos para hacer el reemplazo vos.`)
        if (myToken === getCancelToken()) setMode('guard')
        return
      }
    }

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

  async function ensureFinishingItem(itemNames, craftTargetName, craftCount, myToken) {
    const bot = getBot()
    if (!bot || !bot.registry?.itemsByName) return null
    const findInInv = () => bot.inventory.items().find((i) => itemNames.includes(i.name))
    let item = findInInv()
    if (item) return item

    await restockMaterialFromChests(itemNames, myToken, 18)
    item = findInInv()
    if (item) return item

    // Preparar tablones y palos desde cualquier madera disponible en el inventario
    const logs = bot.inventory.items().filter((i) => i.name.endsWith('_log') || i.name.endsWith('_stem'))
    for (const lg of logs) {
      const pn = lg.name.replace(/_(log|stem)$/, '_planks')
      const pDef = bot.registry.itemsByName[pn]
      if (!pDef) continue
      const recs = bot.recipesFor(pDef.id, null, 1, null)
      if (recs.length) {
        try { await bot.craft(recs[0], Math.min(lg.count, 4), null); await sleep(80) } catch (_) {}
      }
    }
    if (['torch', 'lantern', 'oak_fence'].includes(craftTargetName) && !bot.inventory.items().some((i) => i.name === 'stick')) {
      const stickDef = bot.registry.itemsByName.stick
      if (stickDef) {
        const recs = bot.recipesFor(stickDef.id, null, 1, null)
        if (recs.length) {
          try { await bot.craft(recs[0], 4, null); await sleep(80) } catch (_) {}
        }
      }
    }

    // Si pide un ítem de madera (puerta/escalera), intentar primero el tipo de tablón que ya trae en inventario
    const candidates = [craftTargetName]
    const invPlank = bot.inventory.items().find((i) => i.name.endsWith('_planks'))
    if (invPlank) {
      const woodPrefix = invPlank.name.replace('_planks', '')
      if (craftTargetName.endsWith('_door')) candidates.unshift(`${woodPrefix}_door`)
      if (craftTargetName.endsWith('_stairs')) candidates.unshift(`${woodPrefix}_stairs`)
    }
    for (const alt of itemNames) {
      if (!candidates.includes(alt)) candidates.push(alt)
    }

    let tableBlock = bot.findBlock({
      maxDistance: 16,
      matching: (b) => b && b.name === 'crafting_table'
    })

    for (const candName of candidates) {
      const targetDef = bot.registry.itemsByName[candName]
      if (!targetDef) continue
      let recs = bot.recipesFor(targetDef.id, null, 1, null)
      let useTable = null
      if (!recs.length && tableBlock) {
        const reached = await gotoReach(tableBlock.position, myToken, 3)
        if (reached) {
          recs = bot.recipesFor(targetDef.id, null, 1, tableBlock)
          useTable = tableBlock
        }
      }
      if (recs.length) {
        try {
          await bot.craft(recs[0], craftCount, useTable)
          await sleep(120)
          const crafted = findInInv()
          if (crafted) return crafted
        } catch (_) {}
      }
    }
    return findInInv()
  }

  async function placeFinishingDoorsAndTorches(origin, w, l, h, myToken, structureType = 'casa') {
    const bot = getBot()
    if (!bot || !bot.entity) return { torches: 0, doors: 0, stairs: 0, furniture: 0, carpets: 0 }
    const deco = generateDecorationPlan({ type: structureType, origin, w, l, h })
    console.log(`[Decoración] Decorando ${structureType} (${w}x${l}x${h}): ${deco.summary}...`)
    let torchesPlaced = 0
    let doorsPlaced = 0
    let stairsFixed = 0
    let furniturePlaced = 0
    let carpetsPlaced = 0

    const floor2Y = Math.max(4, Math.floor(h / 2))
    if (deco.cleanInteriorPillars) {
      let cleanedPillars = 0
      const interiorFloors = h >= 6 ? [[0, floor2Y - 1], [floor2Y + 1, h - 1]] : [[0, h - 1]]
      for (const [yMin, yMax] of interiorFloors) {
        for (let y = yMax; y >= yMin; y--) {
          for (let x = 2; x < w - 2; x++) {
            for (let z = 2; z < l - 2; z++) {
              if (myToken !== getCancelToken() || !isConnected()) break
              if (x <= 2 && z <= Math.min(l - 2, 2 + floor2Y)) continue
              const p = origin.offset(x, y, z)
              const b = bot.blockAt(p)
              if (!b || !['cobblestone', 'cobbled_deepslate', 'dirt', 'stone'].includes(b.name)) continue
              const airNeighbors = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].filter(([dx, dy, dz]) => {
                const nb = bot.blockAt(p.offset(dx, dy, dz))
                return !nb || nb.boundingBox === 'empty'
              }).length
              if (airNeighbors >= 3) {
                const ok = await digBlockForBuild(b, myToken)
                if (ok) cleanedPillars++
              }
            }
          }
        }
      }
      if (cleanedPillars > 0) {
        console.log(`[Decoración] Limpiados ${cleanedPillars} bloque(s) de pilares sueltos dentro de la casa.`)
      }
    }

    if (deco.buildHouseStairs) {
      const stairMat = bot.inventory.items().some((i) => i.name === 'cobblestone_stairs')
        ? ['cobblestone_stairs', 'cobblestone']
        : ['cobblestone', 'cobbled_deepslate', 'stone', 'oak_planks', 'spruce_planks']
      for (let step = 0; step < floor2Y; step++) {
        if (myToken !== getCancelToken() || !isConnected()) break
        const sz = Math.min(l - 2, 2 + step)
        for (const sx of [1, 2]) {
          const stepPos = origin.offset(sx, step, sz)
          const cur = bot.blockAt(stepPos)
          if (!cur || (cur.boundingBox === 'empty' && !isProtectedBlock(cur))) {
            const ok = await placeBlockAt(stepPos, stairMat, myToken)
            if (ok) stairsFixed++
          }
          for (const headDy of [1, 2, 3]) {
            if (step + headDy >= h) continue
            const hp = origin.offset(sx, step + headDy, sz)
            const hb = bot.blockAt(hp)
            if (hb && hb.boundingBox === 'block' && !isProtectedBlock(hb)) {
              await digBlockForBuild(hb, myToken)
            }
          }
        }
      }
    }

    // 1. Puertas
    if (deco.doors.length > 0) {
      const doorNames = ['oak_door', 'spruce_door', 'birch_door', 'dark_oak_door', 'jungle_door', 'acacia_door', 'cherry_door', 'mangrove_door', 'pale_oak_door']
      let hasDoor = await ensureFinishingItem(doorNames, 'oak_door', 1, myToken)
      if (!hasDoor) {
        await restockMaterialFromChests(['oak_planks', 'spruce_planks', 'birch_planks', 'dark_oak_planks', 'oak_log', 'spruce_log', 'birch_log'], myToken, 18)
        hasDoor = await ensureFinishingItem(doorNames, 'oak_door', 1, myToken)
      }
      for (const doorPos of deco.doors) {
        if (myToken !== getCancelToken() || !isConnected()) break
        const doorItem = bot.inventory.items().find((i) => doorNames.includes(i.name))
        if (!doorItem) break
        const doorTop = doorPos.offset(0, 1, 0)
        const cur = bot.blockAt(doorPos)
        const curTop = bot.blockAt(doorTop)
        if (cur && cur.name.endsWith('_door')) continue
        if (cur && cur.boundingBox === 'block' && !isProtectedBlock(cur)) await digBlockForBuild(cur, myToken)
        if (curTop && curTop.boundingBox === 'block' && !isProtectedBlock(curTop)) await digBlockForBuild(curTop, myToken)
        const floor = bot.blockAt(doorPos.offset(0, -1, 0))
        if (floor && floor.boundingBox === 'block') {
          const reached = await gotoReach(doorPos.offset(0, 0, 1), myToken, 3)
          if (reached) {
            await stepAwayIfInside(doorPos, myToken)
            try {
              await bot.equip(doorItem, 'hand')
              await bot.placeBlock(floor, new Vec3(0, 1, 0))
              doorsPlaced++
              await sleep(140)
            } catch (_) {}
          }
        }
      }
    }

    // 2. Iluminación (antorchas / faroles)
    if (deco.lights.length > 0) {
      const lightNames = ['lantern', 'soul_lantern', 'torch']
      let hasLight = await ensureFinishingItem(lightNames, 'torch', Math.min(16, Math.ceil(deco.lights.length / 4) + 2), myToken)
      if (!hasLight) {
        await restockMaterialFromChests(['torch', 'lantern', 'coal', 'charcoal', 'stick'], myToken, 18)
        hasLight = await ensureFinishingItem(lightNames, 'torch', 8, myToken)
      }
      for (const sp of deco.lights) {
        if (myToken !== getCancelToken() || !isConnected()) break
        let lightItem = bot.inventory.items().find((i) => lightNames.includes(i.name))
        if (!lightItem) {
          lightItem = await ensureFinishingItem(lightNames, 'torch', 8, myToken)
          if (!lightItem) break
        }
        const existing = bot.blockAt(sp)
        const floor = bot.blockAt(sp.offset(0, -1, 0))
        if (!existing || existing.boundingBox !== 'empty' || !floor || floor.boundingBox !== 'block') continue
        const alreadyLit = bot.findBlock({
          point: sp,
          maxDistance: 3,
          matching: (b) => b && (b.name === 'torch' || b.name === 'wall_torch' || b.name === 'lantern' || b.name === 'soul_lantern')
        })
        if (alreadyLit) continue
        const reached = await gotoReach(sp, myToken, 3)
        if (!reached) continue
        try {
          await bot.equip(lightItem, 'hand')
          await bot.placeBlock(floor, new Vec3(0, 1, 0))
          torchesPlaced++
          await sleep(100)
        } catch (_) {}
      }
    }

    // 3. Alfombras decorativas (si hay alfombra o lana en inventario/cofres)
    if (deco.carpets.length > 0) {
      const carpetNames = [
        'red_carpet', 'blue_carpet', 'white_carpet', 'yellow_carpet', 'purple_carpet',
        'green_carpet', 'black_carpet', 'gray_carpet', 'light_gray_carpet', 'brown_carpet', 'orange_carpet'
      ]
      let hasCarpet = bot.inventory.items().find((i) => carpetNames.includes(i.name))
      if (!hasCarpet) {
        await restockMaterialFromChests([...carpetNames, 'red_wool', 'white_wool', 'blue_wool'], myToken, 18)
        hasCarpet = await ensureFinishingItem(carpetNames, 'red_carpet', 8, myToken)
      }
      if (hasCarpet) {
        for (const cp of deco.carpets) {
          if (myToken !== getCancelToken() || !isConnected()) break
          const carpetItem = bot.inventory.items().find((i) => carpetNames.includes(i.name))
          if (!carpetItem) break
          const cur = bot.blockAt(cp)
          const floor = bot.blockAt(cp.offset(0, -1, 0))
          if (!cur || cur.boundingBox !== 'empty' || !floor || floor.boundingBox !== 'block') continue
          const reached = await gotoReach(cp, myToken, 3.2)
          if (!reached) continue
          try {
            await bot.equip(carpetItem, 'hand')
            await bot.placeBlock(floor, new Vec3(0, 1, 0))
            carpetsPlaced++
            await sleep(80)
          } catch (_) {}
        }
      }
    }

    // 4. Mobiliario temático (mesas, hornos, cofres, camas, bancas, altar, estanterías)
    for (const fj of deco.furniture) {
      if (myToken !== getCancelToken() || !isConnected()) break
      const cur = bot.blockAt(fj.pos)
      const floor = bot.blockAt(fj.pos.offset(0, -1, 0))
      if (!cur || cur.boundingBox !== 'empty' || !floor || floor.boundingBox !== 'block') continue
      const item = await ensureFinishingItem(fj.names, fj.craft, 1, myToken)
      if (!item) continue
      const reached = await gotoReach(fj.pos, myToken, 3)
      if (!reached) continue
      await stepAwayIfInside(fj.pos, myToken)
      try {
        await bot.equip(item, 'hand')
        await bot.placeBlock(floor, new Vec3(0, 1, 0))
        furniturePlaced++
        await sleep(120)
      } catch (_) {}
    }

    return { torches: torchesPlaced, doors: doorsPlaced, stairs: stairsFixed, furniture: furniturePlaced, carpets: carpetsPlaced }
  }

  async function decorateHouse() {
    const bot = getBot()
    if (!bot || !bot.entity) return false
    if (bot.isSleeping) { try { await bot.wake(); await sleep(200) } catch (_) {} }
    stopCurrentTasks('bridge', true)
    const myToken = getCancelToken()

    const saved = loadActiveBuild() || loadLastBuild()
    let bounds = getKnownHouseBounds()
    const structType = (saved && saved.type) ? saved.type : 'casa'
    if (!bounds) {
      const origin = bot.entity.position.floored().offset(-5, 0, -5)
      bounds = { origin, w: 11, l: 11, h: 8 }
    }

    const centerSpot = bounds.origin.offset(Math.floor(bounds.w / 2), 1, Math.floor(bounds.l / 2))
    if (bot.entity.position.distanceTo(centerSpot) > 24) {
      let arrived = false
      if (typeof teleportTo === 'function' && (!allowTp || allowTp())) {
        arrived = await teleportTo(centerSpot.x, centerSpot.y, centerSpot.z)
      }
      if (!arrived) {
        await gotoWithTimeout(new GoalNear(centerSpot.x, centerSpot.y, centerSpot.z, 6), 12000)
      }
      await sleep(300)
      if (myToken !== getCancelToken() || !isConnected()) return false
    }

    const decoPreview = generateDecorationPlan({ type: structType, origin: bounds.origin, w: bounds.w, l: bounds.l, h: bounds.h })
    bot.chat(`Decorando ${structType} (${bounds.w}x${bounds.l}x${bounds.h}): ${decoPreview.summary}...`)
    buildProgressState = {
      active: true,
      type: `decoración (${structType})`,
      block: 'acabados',
      phase: `Decorando ${structType}...`,
      placed: 0,
      total: 1,
      pct: 50,
      currentY: bounds.origin.y
    }
    try {
      const res = await placeFinishingDoorsAndTorches(bounds.origin, bounds.w, bounds.l, bounds.h, myToken, structType)
      if (myToken === getCancelToken() && isConnected()) {
        bot.chat(`Decoración de ${structType} lista: ${res.doors} puerta(s), ${res.torches} luz(ces), ${res.carpets} alfombra(s), ${res.stairs} escalón(es), ${res.furniture} mueble(s).`)
      }
      return true
    } finally {
      buildProgressState.active = false
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  function generatePlanForStructure({ type = 'casa', origin, w, l, h, useGlass = false }) {
    const bot = getBot()
    const kindNorm = String(type || 'casa').toLowerCase()
    const megaSpec = getMegaBlueprintSpec(kindNorm)
    let plan = [] // { pos: Vec3, kind: 'main' | 'glass' }

    if (megaSpec) {
      plan = generateMegaBlueprint(megaSpec.id, origin, w, l, h, Boolean(useGlass))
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
      const doorX = Math.floor(w / 2)
      const midZ = Math.floor(l / 2)
      const floor2Y = Math.max(4, Math.floor(h / 2))

      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          plan.push({ pos: origin.offset(x, -1, z), kind: 'main', phase: 1 })
        }
      }

      for (let y = 0; y < h; y++) {
        const wallPhase = y < floor2Y ? 2 : 5
        for (let x = 0; x < w; x++) {
          for (let z = 0; z < l; z++) {
            const isWall = x === 0 || x === w - 1 || z === 0 || z === l - 1
            if (!isWall) continue
            if (z === 0 && (x === doorX || x === doorX - 1) && y >= 0 && y <= 2) continue
            const isWindowY = y === 1 || y === 2 || y === floor2Y + 1 || y === floor2Y + 2
            const isWindow = isWindowY && (
              ((x === 0 || x === w - 1) && Math.abs(z - midZ) <= 2) ||
              (z === l - 1 && Math.abs(x - doorX) <= 2) ||
              (z === 0 && y >= floor2Y + 1 && Math.abs(x - doorX) <= 2)
            )
            if (isWindow) {
              if (useGlass) {
                plan.push({ pos: origin.offset(x, y, z), kind: 'glass', phase: wallPhase })
              }
              continue
            }
            plan.push({ pos: origin.offset(x, y, z), kind: 'main', phase: wallPhase })
          }
        }
      }

      for (let step = 0; step < floor2Y; step++) {
        const sz = Math.min(l - 2, 2 + step)
        for (const sx of [1, 2]) {
          const p = origin.offset(sx, step, sz)
          const blk = bot ? bot.blockAt(p) : null
          if (!blk || !isProtectedBlock(blk)) {
            plan.push({ pos: p, kind: 'main', phase: 3 })
          }
        }
      }

      for (let x = 1; x < w - 1; x++) {
        for (let z = 1; z < l - 1; z++) {
          const isStairHole = (x === 1 || x === 2) && z >= 2 && z <= Math.min(l - 2, 2 + floor2Y)
          if (isStairHole) continue
          plan.push({ pos: origin.offset(x, floor2Y, z), kind: 'main', phase: 4 })
        }
      }

      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          plan.push({ pos: origin.offset(x, h, z), kind: 'main', phase: 6 })
        }
      }
    }

    return sortPlanByLayerAndProximity(plan)
  }

  async function freeVolumeClearInventorySpace(keepNames = []) {
    const bot = getBot()
    if (!bot || bot.inventory.emptySlotCount() >= 3) return
    const keepSet = new Set(keepNames)
    const tossJunk = new Set([
      'dirt', 'coarse_dirt', 'rooted_dirt', 'podzol', 'grass_block', 'gravel', 'sand', 'red_sand',
      'oak_leaves', 'spruce_leaves', 'birch_leaves', 'jungle_leaves', 'acacia_leaves', 'dark_oak_leaves',
      'oak_sapling', 'spruce_sapling', 'birch_sapling', 'short_grass', 'fern', 'vine', 'poppy', 'dandelion',
      'diorite', 'andesite', 'granite', 'tuff', 'calcite', 'rotten_flesh', 'wheat_seeds'
    ])
    for (const item of bot.inventory.items()) {
      if (bot.inventory.emptySlotCount() >= 5) break
      if (keepSet.has(item.name) || item.name === 'cobblestone' || item.name === 'cobbled_deepslate') continue
      if (!tossJunk.has(item.name)) continue
      try {
        await bot.tossStack(item)
        await sleep(50)
      } catch (_) {}
    }
  }

  async function clearExtraBlocksInVolume(extrasList, myToken, label = 'Despejando sobrantes', keepNames = []) {
    const bot = getBot()
    if (!bot || !bot.entity || !Array.isArray(extrasList) || extrasList.length === 0) return 0

    const pool = [...extrasList]
    const total = pool.length
    let dug = 0
    let failedConsecutive = 0

    while (pool.length > 0 && failedConsecutive < 60) {
      if (myToken !== getCancelToken() || !isConnected()) break
      if (bot.inventory.emptySlotCount() <= 1) {
        await freeVolumeClearInventorySpace(keepNames)
      }

      const eyePos = bot.entity.position.offset(0, 1.5, 0)
      let pickIdx = -1
      let bestScore = Infinity
      for (let i = 0; i < pool.length; i++) {
        const item = pool[i]
        const d = eyePos.distanceTo(item.pos.offset(0.5, 0.5, 0.5))
        if (d <= 4.6) {
          pickIdx = i
          break
        }
        // Priorizar bloques cercanos (penalizando grandes saltos verticales) para no trabarse arriba dejando el centro sucio
        const score = d + Math.abs(item.pos.y - bot.entity.position.y) * 1.4
        if (score < bestScore) {
          bestScore = score
          pickIdx = i
        }
      }
      if (pickIdx === -1) pickIdx = 0

      const target = pool[pickIdx]
      pool[pickIdx] = pool[pool.length - 1]
      pool.pop()
      const fresh = bot.blockAt(target.pos)
      if (!fresh || fresh.boundingBox !== 'block' || isProtectedBlock(fresh) || isPreservedInteriorBlock(fresh) || !fresh.diggable) {
        continue
      }

      const ok = await digBlockForBuild(fresh, myToken)
      if (ok) {
        dug++
        failedConsecutive = 0
        buildProgressState.phase = `${label} (${dug}/${total})`
        buildProgressState.currentY = target.pos.y
        if (dug % 25 === 0 || dug === 1) {
          console.log(`[ChunkObra] ${label}: ${dug}/${total} bloques quitados...`)
        }
      } else {
        failedConsecutive++
      }
    }

    return dug
  }

  async function reconcileBuildVolume({
    plan,
    resolveExpectedNames,
    clearMinY,
    myToken,
    gatherCtx = null,
    fallbackMatNames = null,
    maxPasses = 3
  }) {
    const bot = getBot()
    if (!bot || !bot.entity || !Array.isArray(plan) || plan.length === 0) {
      return { bounds: null, extras: [], missing: [], holes: 0, wrongMaterial: 0, correct: 0, total: 0, perfect: true }
    }

    const getBlockAt = (p) => bot.blockAt(p)

    for (let pass = 0; pass < maxPasses; pass++) {
      if (myToken !== getCancelToken() || !isConnected()) break

      const diff = computeBuildVolumeDiff({
        plan,
        getBlockAt,
        resolveExpectedNames,
        isProtected: isProtectedBlock,
        clearMinY
      })

      if (diff.extras.length === 0 && diff.missing.length === 0) {
        return { ...diff, perfect: true }
      }

      console.log(
        `[ChunkObra] Auditoría pasada ${pass + 1}/${maxPasses}: ${diff.correct}/${diff.total} exactos, ` +
        `${diff.missing.length} faltantes (${diff.holes} huecos, ${diff.wrongMaterial} incorrectos), ${diff.extras.length} sobrantes.`
      )

      let dugThisPass = 0
      let placedThisPass = 0

      if (diff.extras.length > 0) {
        if (pass === 0) {
          bot.chat(`Quitando ${diff.extras.length} bloque(s) sobrante(s) dentro de la obra...`)
        }
        dugThisPass = await clearExtraBlocksInVolume(diff.extras, myToken, 'Quitando sobrantes', fallbackMatNames || [])
      }

      if (diff.missing.length > 0 && myToken === getCancelToken() && isConnected()) {
        if (pass === 0) {
          bot.chat(`Rellenando ${diff.missing.length} bloque(s) faltante(s) en la obra...`)
        }
        const sortedMissing = sortPlanByLayerAndProximity(diff.missing)
        for (const step of sortedMissing) {
          if (myToken !== getCancelToken() || !isConnected()) break
          const existing = bot.blockAt(step.pos)
          if (existing && isProtectedBlock(existing)) continue
          const names = resolveExpectedNames(step)
          if (existing && existing.boundingBox === 'block' && names.includes(existing.name)) continue

          const res = await placeBlockAt(step.pos, names, myToken, gatherCtx)
          if (res === null && gatherCtx && fallbackMatNames && fallbackMatNames.length) {
            let gotMore = false
            for (let gTry = 0; gTry < 2 && !gotMore && myToken === getCancelToken() && isConnected(); gTry++) {
              gotMore = await gatherMaterialForBuild(gatherCtx.material, fallbackMatNames, gatherCtx.origin, gatherCtx.houseBounds, myToken)
            }
            if (!gotMore) break
            const retryRes = await placeBlockAt(step.pos, names, myToken, gatherCtx)
            if (retryRes) placedThisPass++
          } else if (res) {
            placedThisPass++
          }
        }
      }

      if (dugThisPass === 0 && placedThisPass === 0) break
    }

    const finalDiff = computeBuildVolumeDiff({
      plan,
      getBlockAt,
      resolveExpectedNames,
      isProtected: isProtectedBlock,
      clearMinY
    })
    return {
      ...finalDiff,
      perfect: finalDiff.extras.length === 0 && finalDiff.missing.length === 0
    }
  }

  async function buildStructure({ type = 'casa', material = 'piedra', width = null, length = null, height = null, username = null, resumeOrigin = null, chosenBlock = null, x = null, y = null, z = null } = {}) {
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
    let h = Math.max(isHouse ? 8 : 2, Math.min(Number(height) || (megaSpec ? megaSpec.h : (isHouse ? 8 : 4)), 48))

    if (typeof onEnsureBuildReadiness === 'function') {
      try { await onEnsureBuildReadiness() } catch (_) {}
      if (!isConnected()) return
    }

    stopCurrentTasks('bridge', true)
    const myToken = getCancelToken()

    const hasExplicitCoords = Number.isFinite(Number(x)) && Number.isFinite(Number(y)) && Number.isFinite(Number(z))
    const existingSaved = (!resumeOrigin && !hasExplicitCoords) ? loadActiveBuild() : null
    const dimCheck = bot.game ? String(bot.game.dimension) : 'overworld'
    const base = bot.entity.position.floored()
    if (!resumeOrigin && !hasExplicitCoords && existingSaved && existingSaved.type === type && (!existingSaved.dimension || existingSaved.dimension === dimCheck)) {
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
      : hasExplicitCoords
        ? new Vec3(Math.floor(Number(x)) - Math.floor(w / 2), Math.floor(Number(y)), Math.floor(Number(z)) - Math.floor(l / 2))
        : base.offset(-Math.floor(w / 2), 0, -Math.floor(l / 2))

    // Si estamos lejos del origen de la obra (ej. tras respawn o con coordenadas explícitas), viajar primero para cargar chunks
    const centerSpot = origin.offset(Math.floor(w / 2), 1, Math.floor(l / 2))
    if (bot.entity.position.distanceTo(centerSpot) > 24) {
      console.log(`[Construcción] Viajando al sitio de obra en ${formatCoords(centerSpot)} antes de escanear...`)
      let arrived = false
      if (typeof teleportTo === 'function' && (!allowTp || allowTp())) {
        arrived = await teleportTo(centerSpot.x, centerSpot.y, centerSpot.z)
      }
      if (!arrived) {
        await gotoWithTimeout(new GoalNear(centerSpot.x, centerSpot.y, centerSpot.z, 6), 12000)
      }
      await sleep(300)
      if (myToken !== getCancelToken() || !isConnected()) return
    }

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

    let plan = generatePlanForStructure({
      type,
      origin,
      w,
      l,
      h,
      useGlass: Boolean(findMaterialItemInInventory(glassNames))
    })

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
      // En mega-obras o al retomar, no perder minutos limpiando 39,000 voxeles antes de colocar:
      // placeBlockAt ya pica los bloques que estorban al vuelo y la auditoría final limpia sobrantes.
      if (!resumeOrigin && plan.length <= 2000) {
        const resolveNamesForStep = (st) => (st.kind === 'glass' ? glassNames : matNames)
        const initDiff = computeBuildVolumeDiff({
          plan,
          getBlockAt: (p) => bot.blockAt(p),
          resolveExpectedNames: resolveNamesForStep,
          isProtected: isProtectedBlock,
          clearMinY: origin.y
        })
        if (initDiff.extras.length > 0) {
          console.log(`[ChunkObra] Despejando ${initDiff.extras.length} bloque(s) sobrante(s) dentro del volumen de obra...`)
          bot.chat(`Despejando ${initDiff.extras.length} bloque(s) sobrante(s) del área de obra...`)
          await clearExtraBlocksInVolume(initDiff.extras, myToken, 'Despejando área', matNames)
        }
      }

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

      activePlanKeys = new Set(plan.map((st) => posKey(st.pos)))
      activeScaffoldBlocks = []
      const PHASE_NAMES = isHouse
        ? {
            1: 'Fase 1/7: Piso planta baja',
            2: 'Fase 2/7: Paredes 1er piso',
            3: 'Fase 3/7: Escalera 2 bloques',
            4: 'Fase 4/7: Piso 2do nivel',
            5: 'Fase 5/7: Paredes 2do piso',
            6: 'Fase 6/7: Techo'
          }
        : (megaSpec && megaSpec.id === 'castillo')
          ? {
              1: 'Fase 1/6: Gran patio del castillo (29x29)',
              2: 'Fase 2/6: Murallas, portón y pasarela',
              3: 'Fase 3/6: 4 Torres esquineras gigantes',
              4: 'Fase 4/6: Torres gemelas del portón',
              5: 'Fase 5/6: Gran Torreón Real (3 pisos)'
            }
          : {}
      const useStrictPhases = isHouse || Boolean(megaSpec && ['castillo', 'ciudadela', 'gran_piramide', 'catedral_gotica', 'megatorre'].includes(megaSpec.id))
      let lastAnnouncedPhase = 0
      const floor2YBuild = Math.max(4, Math.floor(h / 2))
      const maxPasses = plan.length > 5000 ? 60 : 25

      for (let pass = 0; pass < maxPasses && pending.length > 0; pass++) {
        const nextPending = []
        let placedThisPass = 0

        // Agrupar por (fase, Y) para evitar escaneo O(N^2) sobre 6,000+ bloques en cada colocación
        const layerMap = new Map()
        for (const st of pending) {
          const ph = st.phase || 1
          const key = `${ph}:${st.pos.y}`
          if (!layerMap.has(key)) layerMap.set(key, { phase: ph, y: st.pos.y, items: [] })
          layerMap.get(key).items.push(st)
        }
        const orderedLayers = [...layerMap.values()].sort((a, b) => (a.phase - b.phase) || (a.y - b.y))

        for (const layerObj of orderedLayers) {
          if (outOfMaterial || myToken !== getCancelToken() || !isConnected()) break
          const minPhase = layerObj.phase
          const layer = layerObj.items

          if (useStrictPhases && minPhase !== lastAnnouncedPhase) {
            // No retirar andamios entre fases (solo al terminar la obra) para evitar caer y volver a subir en bucle
            lastAnnouncedPhase = minPhase
            const phLabel = PHASE_NAMES[minPhase] || `Fase ${minPhase}`
            buildProgressState.phase = phLabel
            console.log(`[Construcción] ${phLabel}...`)
            bot.chat(`${phLabel}...`)
            if (isHouse && minPhase === 5 && bot.entity.position.y < origin.y + floor2YBuild) {
              const topStair = origin.offset(2, floor2YBuild + 1, Math.min(l - 2, 2 + floor2YBuild))
              await gotoWithTimeout(new GoalNear(topStair.x, topStair.y, topStair.z, 2), 4000)
            }
          }

          while (layer.length > 0) {
            if (myToken !== getCancelToken() || !isConnected()) return
            const eyePos = bot.entity.position.offset(0, 1.5, 0)

            let pickIdx = -1
            let bestDistSolid = Infinity
            let fallbackIdx = -1
            let bestDistAny = Infinity
            for (let i = 0; i < layer.length; i++) {
              const st = layer[i]
              const d = eyePos.distanceTo(st.pos.offset(0.5, 0.5, 0.5))
              if (d <= 4.55 && hasSolidNeighbor(st.pos)) {
                pickIdx = i
                break
              }
              if (d < bestDistAny) {
                bestDistAny = d
                fallbackIdx = i
              }
              if (d < bestDistSolid && hasSolidNeighbor(st.pos)) {
                bestDistSolid = d
                pickIdx = i
              }
            }
            if (pickIdx === -1) pickIdx = fallbackIdx !== -1 ? fallbackIdx : 0

            // Swap-and-pop O(1) en lugar de splice O(N)
            const step = layer[pickIdx]
            layer[pickIdx] = layer[layer.length - 1]
            layer.pop()

            const existing = bot.blockAt(step.pos)
            if (existing && isProtectedBlock(existing)) continue
            const names = step.kind === 'glass' ? glassNames : matNames
            if (existing && existing.boundingBox === 'block' && names.includes(existing.name)) continue
            const res = await placeBlockAt(step.pos, names, myToken, gatherCtx)
            if (res === null && step.kind === 'main') {
              let gotMore = false
              for (let gTry = 0; gTry < 3 && !gotMore && myToken === getCancelToken() && isConnected(); gTry++) {
                gotMore = await gatherMaterialForBuild(material, matNames, origin, houseBounds, myToken)
              }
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
              if (placed % 25 === 0 || placed === alreadyDone + 1) {
                const mins = Math.max(0.05, (Date.now() - buildStartMs) / 60000)
                const bpm = Math.round((placed - alreadyDone) / mins)
                if (memory && typeof memory.recordBuildSpeed === 'function') memory.recordBuildSpeed(bpm)
                console.log(`[Construcción] Colocados ${placed}/${plan.length} (${buildProgressState.pct}%, ${bpm} blq/min, faltan ${layer.length + nextPending.length})...`)
              }
            } else {
              nextPending.push(step)
            }
          }
        }
        if (outOfMaterial) break
        pending = nextPending

        if (pending.length === 0) {
          const missed = []
          for (const step of plan) {
            const existing = bot.blockAt(step.pos)
            const names = step.kind === 'glass' ? glassNames : matNames
            if (!existing || (!isProtectedBlock(existing) && !(existing.boundingBox === 'block' && names.includes(existing.name)))) {
              missed.push(step)
            }
          }
          if (missed.length > 0 && pass < maxPasses - 1) {
            console.log(`[Construcción] Auditoría anti-huecos detectó ${missed.length} bloque(s) faltante(s), rellenando...`)
            pending = missed
            placed = plan.length - missed.length
            continue
          }
        }
        if (placedThisPass === 0) {
          stalledPasses++
          if (stalledPasses >= 5) break
          if (pending.length > 0) {
            const anchored = pending.find((st) => hasSolidNeighbor(st.pos))
            const targetP = (anchored || pending[0]).pos
            console.log(`[Construcción] Reacomodándome para alcanzar ${formatCoords(targetP)} (intento ${stalledPasses}/5)...`)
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
        await cleanupTemporaryScaffolds(myToken)
        let finalAudit = null
        if (!outOfMaterial) {
          buildProgressState.phase = 'Auditoría 3D (0 huecos / 0 sobrantes)'
          finalAudit = await reconcileBuildVolume({
            plan,
            resolveExpectedNames: (st) => (st.kind === 'glass' ? glassNames : matNames),
            clearMinY: origin.y,
            myToken,
            gatherCtx,
            fallbackMatNames: matNames,
            maxPasses: 3
          })
          placed = finalAudit.correct
          pending = finalAudit.missing
        }

        const pctDone = plan.length > 0 ? placed / plan.length : 1
        const noExtrasLeft = !finalAudit || (finalAudit.extras && finalAudit.extras.length === 0)
        if (pending.length === 0 && noExtrasLeft) {
          clearActiveBuild()
        }
        if (pending.length === 0 || pctDone >= 0.85) {
          buildProgressState.phase = `Decoración y acabados (${type})`
          bot.chat(`Decorando ${type}: iluminación, puertas y mobiliario...`)
          await placeFinishingDoorsAndTorches(origin, w, l, h, myToken, type)
        }
        bot.chat(
          outOfMaterial
            ? `Pausado (${placed}/${plan.length}): sin más ${uniformBlock}.`
            : finalAudit && finalAudit.perfect
              ? `Terminé ${type} de ${uniformBlock} (${finalAudit.correct}/${plan.length} bloques, 0 huecos, 0 sobrantes).`
              : finalAudit
                ? `Avance ${type}: ${finalAudit.correct}/${plan.length} (${finalAudit.missing.length} faltantes, ${finalAudit.extras.length} sobrantes).`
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

  async function resumeSavedBuild(preferredType = null) {
    const saved = preferredType ? (findSavedBuildByType(preferredType) || loadActiveBuild()) : loadActiveBuild()
    const bot = getBot()
    if (!saved || !bot || !bot.entity) return false
    const dimNow = bot.game ? String(bot.game.dimension) : 'overworld'
    if (saved.dimension && saved.dimension !== dimNow) return false
    saveActiveBuild(saved)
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

    const frameCoords = [
      origin.offset(1, 0, 0), origin.offset(2, 0, 0),
      origin.offset(0, 0, 0), origin.offset(3, 0, 0),
      origin.offset(0, 1, 0), origin.offset(3, 1, 0),
      origin.offset(0, 2, 0), origin.offset(3, 2, 0),
      origin.offset(0, 3, 0), origin.offset(3, 3, 0),
      origin.offset(1, 4, 0), origin.offset(2, 4, 0)
    ]

    bot.chat(`¡Construyendo portal al Nether en ${formatCoords(origin)} vos!`)
    console.log(`[Portal] Construyendo portal al Nether en ${formatCoords(origin)}...`)

    try {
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
      activePlanKeys = new Set(plan.map((st) => posKey(st.pos)))
      const resolveCustomNames = (st) => (st.block === fallbackBlock ? [fallbackBlock] : [st.block, fallbackBlock])
      const customInitDiff = computeBuildVolumeDiff({
        plan,
        getBlockAt: (p) => bot.blockAt(p),
        resolveExpectedNames: resolveCustomNames,
        isProtected: isProtectedBlock,
        clearMinY: origin.y
      })
      if (customInitDiff.extras.length > 0) {
        await clearExtraBlocksInVolume(customInitDiff.extras, myToken, 'Despejando área', [fallbackBlock])
      }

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

          const candidateNames = resolveCustomNames(step)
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
        await cleanupTemporaryScaffolds(myToken)
        const finalAudit = await reconcileBuildVolume({
          plan,
          resolveExpectedNames: resolveCustomNames,
          clearMinY: origin.y,
          myToken,
          gatherCtx,
          fallbackMatNames: [fallbackBlock],
          maxPasses: 3
        })
        bot.chat(
          finalAudit.perfect
            ? `Plano "${name}" terminado al 100%: ${finalAudit.correct}/${plan.length} bloques, 0 huecos, 0 sobrantes.`
            : `Plano "${name}" avanzado: ${finalAudit.correct}/${plan.length} (${finalAudit.missing.length} faltantes, ${finalAudit.extras.length} sobrantes).`
        )
      }
      return true
    } finally {
      buildProgressState.active = false
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  async function verifyAndRepairBuild() {
    const bot = getBot()
    if (!bot || !bot.entity || !bot.registry?.blocksByName) return false

    const saved = loadActiveBuild() || loadLastBuild()
    if (!saved || !saved.origin) {
      bot.chat('No tengo ninguna obra guardada para verificar.')
      return false
    }

    const dimNow = bot.game ? String(bot.game.dimension) : 'overworld'
    if (saved.dimension && saved.dimension !== dimNow) {
      bot.chat(`La obra guardada está en otra dimensión (${saved.dimension}).`)
      return false
    }

    if (bot.isSleeping) { try { await bot.wake(); await sleep(250) } catch (_) {} }
    stopCurrentTasks('bridge', true)
    const myToken = getCancelToken()

    const type = saved.type || 'casa'
    const material = saved.material || 'piedra'
    const uniformBlock = saved.chosenBlock || pickSingleUniformBlock(resolveMaterialList(material, bot.registry), material)
    const matNames = [uniformBlock]
    const glassNames = MATERIAL_GROUPS.vidrio
    const w = saved.width || 11
    const l = saved.length || 11
    const h = saved.height || 8
    const origin = new Vec3(saved.origin.x, saved.origin.y, saved.origin.z)
    const houseBounds = {
      minX: origin.x,
      maxX: origin.x + w - 1,
      minY: origin.y - 1,
      maxY: origin.y + h,
      minZ: origin.z,
      maxZ: origin.z + l - 1
    }
    const gatherCtx = { material, origin, houseBounds }

    const plan = generatePlanForStructure({
      type,
      origin,
      w,
      l,
      h,
      useGlass: Boolean(findMaterialItemInInventory(glassNames))
    })
    const resolveNames = (st) => (st.kind === 'glass' ? glassNames : matNames)

    activePlanKeys = new Set(plan.map((st) => posKey(st.pos)))
    activeScaffoldBlocks = []

    const initialDiff = computeBuildVolumeDiff({
      plan,
      getBlockAt: (p) => bot.blockAt(p),
      resolveExpectedNames: resolveNames,
      isProtected: isProtectedBlock,
      clearMinY: origin.y
    })

    bot.chat(
      `Verificando obra (${type} ${w}x${l}x${h}): ${initialDiff.correct}/${initialDiff.total} exactos, ` +
      `${initialDiff.missing.length} faltantes, ${initialDiff.extras.length} sobrantes.`
    )
    console.log(
      `[ChunkObra] Verificación inicial de ${type} (${w}x${l}x${h}): ` +
      `${initialDiff.correct}/${initialDiff.total} exactos, ${initialDiff.missing.length} faltantes, ${initialDiff.extras.length} sobrantes.`
    )

    if (initialDiff.extras.length === 0 && initialDiff.missing.length === 0) {
      bot.chat('Obra verificada al 100%: 0 huecos, 0 sobrantes.')
      if (myToken === getCancelToken()) setMode('guard')
      return true
    }

    buildProgressState = {
      active: true,
      type: `verificación (${type})`,
      block: uniformBlock,
      phase: 'Auditando volumen 3D...',
      placed: initialDiff.correct,
      total: initialDiff.total,
      pct: Math.min(100, Math.round((initialDiff.correct / Math.max(1, initialDiff.total)) * 100)),
      currentY: origin.y
    }

    try {
      const result = await reconcileBuildVolume({
        plan,
        resolveExpectedNames: resolveNames,
        clearMinY: origin.y,
        myToken,
        gatherCtx,
        fallbackMatNames: matNames,
        maxPasses: 6
      })

      if (myToken === getCancelToken() && isConnected()) {
        await cleanupTemporaryScaffolds(myToken)
        if (result.perfect) {
          clearActiveBuild()
          bot.chat(`Obra verificada al 100%: ${result.correct}/${result.total} bloques, 0 huecos, 0 sobrantes.`)
        } else {
          bot.chat(`Reparación parcial: ${result.correct}/${result.total} exactos, ${result.missing.length} faltantes, ${result.extras.length} sobrantes.`)
        }
      }
      return result.perfect
    } finally {
      buildProgressState.active = false
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  async function extendBuildFoundation({ targetY = null, material = null } = {}) {
    const bot = getBot()
    if (!bot || !bot.entity || !bot.registry?.blocksByName) return false
    if (bot.isSleeping) { try { await bot.wake(); await sleep(200) } catch (_) {} }

    const saved = loadActiveBuild() || loadLastBuild()
    if (!saved || !saved.origin) {
      bot.chat('No tengo ninguna obra guardada para extender sus cimientos.')
      return false
    }

    const origin = new Vec3(saved.origin.x, saved.origin.y, saved.origin.z)
    const w = saved.width || 11
    const l = saved.length || 11
    const matLabel = material || saved.material || 'piedra'
    const rawMatNames = resolveMaterialList(matLabel, bot.registry)
    const uniformBlock = saved.chosenBlock || pickSingleUniformBlock(rawMatNames, matLabel)
    const matNames = [uniformBlock]

    stopCurrentTasks('bridge', true)
    const myToken = getCancelToken()

    const centerSpot = origin.offset(Math.floor(w / 2), 0, Math.floor(l / 2))
    if (bot.entity.position.distanceTo(centerSpot) > 24) {
      let arrived = false
      if (typeof teleportTo === 'function' && (!allowTp || allowTp())) {
        arrived = await teleportTo(centerSpot.x, centerSpot.y, centerSpot.z)
      }
      if (!arrived) {
        await gotoWithTimeout(new GoalNear(centerSpot.x, centerSpot.y, centerSpot.z, 6), 12000)
      }
      await sleep(300)
      if (myToken !== getCancelToken() || !isConnected()) return false
    }

    const plan = generateFoundationPlan({
      origin,
      w,
      l,
      getBlockAt: (p) => bot.blockAt(p),
      targetY,
      maxDepth: 40
    })

    if (plan.length === 0) {
      bot.chat(`Los cimientos de ${saved.type} ya llegan al terreno sólido (0 bloques faltantes).`)
      if (myToken === getCancelToken()) setMode('guard')
      return true
    }

    const houseBounds = {
      minX: origin.x,
      maxX: origin.x + w - 1,
      minY: plan[0].pos.y,
      maxY: origin.y + (saved.height || 10),
      minZ: origin.z,
      maxZ: origin.z + l - 1
    }
    const gatherCtx = { material: matLabel, origin, houseBounds }

    bot.chat(`Extendiendo cimientos de ${saved.type} hacia abajo con ${uniformBlock} (${plan.length} bloques)...`)
    console.log(`[Cimientos] Extendiendo base de ${saved.type} desde Y=${origin.y - 2} hacia abajo (${plan.length} bloques)...`)

    buildProgressState = {
      active: true,
      type: `cimientos (${saved.type})`,
      block: uniformBlock,
      phase: 'Construyendo cimientos...',
      placed: 0,
      total: plan.length,
      pct: 0,
      currentY: plan[0].pos.y
    }

    let placed = 0
    let outOfMaterial = false
    try {
      let pending = sortPlanByLayerAndProximity(plan)
      for (let pass = 0; pass < 12 && pending.length > 0; pass++) {
        const nextPending = []
        let placedThisPass = 0
        for (const step of pending) {
          if (myToken !== getCancelToken() || !isConnected()) return false
          const existing = bot.blockAt(step.pos)
          if (existing && (isProtectedBlock(existing) || (existing.boundingBox === 'block' && matNames.includes(existing.name)))) {
            placed++
            continue
          }
          const res = await placeBlockAt(step.pos, matNames, myToken, gatherCtx)
          if (res === null) {
            let gotMore = false
            for (let gTry = 0; gTry < 3 && !gotMore && myToken === getCancelToken() && isConnected(); gTry++) {
              gotMore = await gatherMaterialForBuild(matLabel, matNames, origin, houseBounds, myToken)
            }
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
            buildProgressState.placed = placed
            buildProgressState.pct = Math.min(100, Math.round((placed / Math.max(1, plan.length)) * 100))
            buildProgressState.currentY = step.pos.y
          } else {
            nextPending.push(step)
          }
        }
        if (outOfMaterial || placedThisPass === 0) break
        pending = nextPending
      }

      if (myToken === getCancelToken() && isConnected()) {
        await cleanupTemporaryScaffolds(myToken)
        bot.chat(
          outOfMaterial
            ? `Cimientos pausados (${placed}/${plan.length}): sin más ${uniformBlock}.`
            : `Cimientos listos: ${placed}/${plan.length} bloques colocados hasta el suelo.`
        )
      }
      return !outOfMaterial
    } finally {
      buildProgressState.active = false
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  async function buildOrExpandEsplanade({
    radius = 10,
    width = null,
    length = null,
    direction = null,
    material = null,
    clearHeight = 5,
    floorY = null
  } = {}) {
    const bot = getBot()
    if (!bot || !bot.entity || !bot.registry?.blocksByName) return false
    if (bot.isSleeping) { try { await bot.wake(); await sleep(200) } catch (_) {} }

    stopCurrentTasks('bridge', true)
    const myToken = getCancelToken()

    const feet = bot.entity.position.floored()
    const targetFloorY = Number.isFinite(Number(floorY)) ? Math.floor(Number(floorY)) : (feet.y - 1)

    // Detectar automáticamente el material del piso actual bajo los pies (ej. tierra/pasto -> dirt) si no se especificó
    let matLabel = material ? String(material).trim() : ''
    let matNames = []
    if (!matLabel) {
      const under = bot.blockAt(new Vec3(feet.x, targetFloorY, feet.z))
      if (under && under.boundingBox === 'block') {
        if (under.name === 'grass_block' || under.name === 'dirt' || under.name === 'coarse_dirt' || under.name === 'rooted_dirt') {
          matLabel = 'tierra'
          matNames = ['dirt', 'coarse_dirt', 'rooted_dirt', 'grass_block']
        } else if (under.name === 'stone' || under.name === 'cobblestone') {
          matLabel = 'piedra'
          matNames = ['cobblestone', 'stone', 'cobbled_deepslate']
        } else {
          matLabel = under.name
          matNames = [under.name]
        }
      } else {
        matLabel = 'tierra'
        matNames = ['dirt', 'cobblestone']
      }
    } else {
      const rawList = resolveMaterialList(matLabel, bot.registry)
      const uniform = pickSingleUniformBlock(rawList, matLabel)
      matNames = uniform === 'dirt' ? ['dirt', 'coarse_dirt', 'grass_block'] : [uniform]
    }

    // Auto-detectar los bordes reales de la explanada actual bajo los pies del bot (BFS 2D)
    const detectedBounds = (!width && !length)
      ? detectExistingEsplanadeBounds({ startPos: feet, floorY: targetFloorY, getBlockAt: (p) => bot.blockAt(p), maxScan: 36 })
      : null
    if (detectedBounds && detectedBounds.cells >= 9) {
      console.log(`[Explanada] Explanada actual detectada automáticamente: ${detectedBounds.width}x${detectedBounds.length} (${detectedBounds.cells} bloques en Y=${targetFloorY}).`)
    }

    const plan = generateEsplanadePlan({
      center: feet,
      floorY: targetFloorY,
      radius,
      width,
      length,
      direction,
      clearHeight,
      existingBounds: (detectedBounds && detectedBounds.cells >= 9) ? detectedBounds : null,
      expandBy: radius,
      getBlockAt: (p) => bot.blockAt(p),
      isProtected: isProtectedBlock
    })

    if (!plan.clearTargets.length && !plan.fillTargets.length) {
      bot.chat(`Esta explanada (${plan.bounds.width}x${plan.bounds.length} en Y=${targetFloorY}) ya está plana y completa.`)
      if (myToken === getCancelToken()) setMode('guard')
      return true
    }

    const b = plan.bounds
    const areaBounds = {
      minX: b.minX,
      maxX: b.maxX,
      minY: targetFloorY - 1,
      maxY: b.maxClearY,
      minZ: b.minZ,
      maxZ: b.maxZ
    }
    const origin = new Vec3(b.minX, targetFloorY + 1, b.minZ)
    const gatherCtx = { material: matLabel, origin, houseBounds: areaBounds }
    const totalWork = plan.clearTargets.length + plan.fillTargets.length

    bot.chat(
      `Haciendo/expandiendo explanada (${b.width}x${b.length}, Y=${targetFloorY}, ${matNames[0]}): ` +
      `${plan.clearTargets.length} bloques por aplanar y ${plan.fillTargets.length} por rellenar...`
    )
    console.log(
      `[Explanada] ${b.width}x${b.length} en Y=${targetFloorY} (${direction || 'centrada'}): ` +
      `aplanar=${plan.clearTargets.length}, rellenar=${plan.fillTargets.length}, material=${matNames[0]}`
    )

    buildProgressState = {
      active: true,
      type: 'explanada',
      block: matNames[0],
      phase: 'Aplanando terreno...',
      placed: 0,
      total: totalWork,
      pct: 0,
      currentY: targetFloorY
    }

    let dugCount = 0
    let filledCount = 0
    let outOfMaterial = false

    const hasSolidNeighbor = (p) => {
      for (const [dx, dy, dz] of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) {
        const nb = bot.blockAt(p.offset(dx, dy, dz))
        if (nb && nb.boundingBox === 'block') return true
      }
      return false
    }

    try {
      // 1. Primero aplanar/cortar elevaciones arriba de floorY (eso además nos da tierra/piedra gratis para rellenar!)
      if (plan.clearTargets.length > 0) {
        dugCount = await clearExtraBlocksInVolume(plan.clearTargets, myToken, 'Aplanando explanada', matNames)
      }

      // 2. Rellenar huecos/expandir la explanada al nivel floorY hacia afuera desde bloques sólidos
      let pending = [...plan.fillTargets]
      for (let pass = 0; pass < 16 && pending.length > 0; pass++) {
        const nextPending = []
        let placedThisPass = 0
        const layer = [...pending]

        while (layer.length > 0) {
          if (myToken !== getCancelToken() || !isConnected()) return false
          const eyePos = bot.entity.position.offset(0, 1.5, 0)
          let pickIdx = -1
          let bestDistSolid = Infinity
          let fallbackIdx = -1
          let bestDistAny = Infinity

          for (let i = 0; i < layer.length; i++) {
            const st = layer[i]
            const d = eyePos.distanceTo(st.pos.offset(0.5, 0.5, 0.5))
            if (d <= 4.55 && hasSolidNeighbor(st.pos)) {
              pickIdx = i
              break
            }
            if (d < bestDistAny) {
              bestDistAny = d
              fallbackIdx = i
            }
            if (d < bestDistSolid && hasSolidNeighbor(st.pos)) {
              bestDistSolid = d
              pickIdx = i
            }
          }
          if (pickIdx === -1) pickIdx = fallbackIdx !== -1 ? fallbackIdx : 0

          const step = layer[pickIdx]
          layer[pickIdx] = layer[layer.length - 1]
          layer.pop()

          const existing = bot.blockAt(step.pos)
          if (existing && existing.boundingBox === 'block' && !existing.name.endsWith('_leaves')) {
            filledCount++
            continue
          }
          const res = await placeBlockAt(step.pos, matNames, myToken, gatherCtx)
          if (res === null) {
            let gotMore = false
            for (let gTry = 0; gTry < 3 && !gotMore && myToken === getCancelToken() && isConnected(); gTry++) {
              gotMore = await gatherMaterialForBuild(matLabel, matNames, origin, areaBounds, myToken)
            }
            if (!gotMore) {
              outOfMaterial = true
              break
            }
            nextPending.push(step)
            continue
          }
          if (res) {
            filledCount++
            placedThisPass++
            buildProgressState.phase = `Expandiendo explanada (${filledCount}/${plan.fillTargets.length})`
            buildProgressState.placed = dugCount + filledCount
            buildProgressState.pct = Math.min(100, Math.round(((dugCount + filledCount) / Math.max(1, totalWork)) * 100))
          } else {
            nextPending.push(step)
          }
        }
        if (outOfMaterial || placedThisPass === 0) break
        pending = nextPending
      }

      if (myToken === getCancelToken() && isConnected()) {
        await cleanupTemporaryScaffolds(myToken)
        bot.chat(
          outOfMaterial
            ? `Explanada pausada (${dugCount} aplanados, ${filledCount}/${plan.fillTargets.length} rellenados): sin más ${matNames[0]}.`
            : `¡Explanada lista! (${b.width}x${b.length} en Y=${targetFloorY}: ${dugCount} bloque(s) aplanados, ${filledCount} rellenados).`
        )
      }
      return !outOfMaterial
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
    buildOrExpandEsplanade,
    loadActiveBuild,
    loadLastBuild,
    getKnownHouseBounds,
    clearActiveBuild,
    resumeSavedBuild,
    decorateHouse,
    decorateStructure: decorateHouse,
    verifyAndRepairBuild,
    extendBuildFoundation,
    getBuildProgress
  }
}

module.exports = {
  createBuilderHelpers,
  resolveMaterialList,
  computeBuildVolumeDiff,
  detectExistingEsplanadeBounds,
  generateEsplanadePlan,
  generateFoundationPlan,
  generateDecorationPlan,
  isPreservedInteriorBlock,
  isValuableToolNearBreak
}
