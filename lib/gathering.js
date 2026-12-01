const { Vec3 } = require('vec3')
const { goals } = require('mineflayer-pathfinder')
const { GoalNear, GoalBlock, GoalFollow } = goals

const FOOD_ANIMALS = new Set(['cow', 'pig', 'sheep', 'chicken', 'rabbit', 'mooshroom'])

const BREED_FOOD = {
  cow: ['wheat'],
  mooshroom: ['wheat'],
  sheep: ['wheat'],
  goat: ['wheat'],
  pig: ['carrot', 'potato', 'beetroot'],
  chicken: ['wheat_seeds', 'melon_seeds', 'pumpkin_seeds', 'beetroot_seeds', 'torchflower_seeds']
}

const SHELTER_BLOCKS = [
  'cobblestone', 'cobbled_deepslate', 'dirt', 'oak_planks', 'spruce_planks',
  'birch_planks', 'stone', 'andesite', 'diorite', 'granite', 'netherrack', 'end_stone', 'sandstone'
]

const HAZARD_LIQUIDS = new Set(['lava', 'flowing_lava', 'water', 'flowing_water'])

function createGatheringHelpers(ctx) {
  const {
    getBot, getSafeMovements, getDigMovements, stopCurrentTasks,
    getCancelToken, setMode, setLooting, equipBestWeapon,
    equipFromList, PICKAXE_PRIORITY, DIRECTIONS, sleep, formatCoords
  } = ctx

  function isHazardousAdjacent(pos) {
    const bot = getBot()
    const checks = [
      pos,
      pos.offset(0, 1, 0),
      pos.offset(0, -1, 0),
      pos.offset(1, 0, 0),
      pos.offset(-1, 0, 0),
      pos.offset(0, 0, 1),
      pos.offset(0, 0, -1)
    ]
    for (const p of checks) {
      const b = bot.blockAt(p)
      if (b && HAZARD_LIQUIDS.has(b.name)) return true
    }
    return false
  }

  async function startTunnelMine(dirName, length = 16, mode = 'flat') {
    const bot = getBot()
    const dirVec = DIRECTIONS[dirName]
    if (!dirVec) {
      bot.chat('Dime dirección para el túnel: "tunel norte", "tunel sur", "tunel este" o "tunel oeste".')
      return
    }

    stopCurrentTasks('mine')
    const myToken = getCancelToken()
    bot.chat(`¡A picar pue! Haciendo ${mode === 'stairs' ? 'escalera hacia abajo' : 'túnel 1x2'} al ${dirName} (${length} bloques). Di "para" para detenerme.`)

    let steps = 0
    try {
      while (myToken === getCancelToken() && steps < length) {
        await equipFromList(PICKAXE_PRIORITY)
        const feet = bot.entity.position.floored()
        const dyStep = mode === 'stairs' ? -1 : 0
        const nextFeet = feet.offset(dirVec.x, dyStep, dirVec.z)
        const blocksToDig = [
          nextFeet.offset(0, 1, 0),
          nextFeet
        ]
        if (mode === 'stairs') {
          blocksToDig.unshift(nextFeet.offset(0, 2, 0))
        }

        // Seguridad contra lava/agua
        if (blocksToDig.some((p) => isHazardousAdjacent(p))) {
          bot.chat('¡Aguas vos! Detecté lava o agua adelante, detengo el túnel por seguridad.')
          break
        }

        for (const p of blocksToDig) {
          if (myToken !== getCancelToken()) return
          const b = bot.blockAt(p)
          if (b && b.boundingBox === 'block' && bot.canDigBlock(b)) {
            await bot.dig(b)
          }
        }

        // Verifica suelo bajo el siguiente paso
        const underNext = bot.blockAt(nextFeet.offset(0, -1, 0))
        if (!underNext || underNext.boundingBox !== 'block') {
          const fillItem = bot.inventory.items().find((i) => SHELTER_BLOCKS.includes(i.name))
          const refBlock = bot.blockAt(feet.offset(0, -1, 0))
          if (fillItem && refBlock && refBlock.boundingBox === 'block') {
            try {
              await bot.equip(fillItem, 'hand')
              await bot.placeBlock(refBlock, dirVec)
            } catch (_) {}
          } else {
            bot.chat('Hay un vacío adelante y no traigo bloques para taparlo, me detengo.')
            break
          }
        }

        bot.pathfinder.setMovements(getSafeMovements())
        try {
          await bot.pathfinder.goto(new GoalBlock(nextFeet.x, nextFeet.y, nextFeet.z))
        } catch (_) {
          break
        }

        steps++

        // Pone antorcha cada 6 bloques si tiene
        if (steps % 6 === 0) {
          const torch = bot.inventory.items().find((i) => i.name === 'torch')
          const floor = bot.blockAt(nextFeet.offset(0, -1, 0))
          if (torch && floor && floor.boundingBox === 'block') {
            try {
              await bot.equip(torch, 'hand')
              await bot.placeBlock(floor, new Vec3(0, 1, 0))
            } catch (_) {}
          }
        }

        await sleep(150)
      }
    } finally {
      if (myToken === getCancelToken()) {
        setMode('guard')
        setLooting(true)
        bot.chat(`Túnel terminado (${steps} bloques). Recojo el loot y vuelvo con ustedes.`)
      }
    }
  }

  async function buildQuickShelter() {
    const bot = getBot()
    const totalBlocks = bot.inventory.items()
      .filter((i) => SHELTER_BLOCKS.includes(i.name))
      .reduce((acc, i) => acc + i.count, 0)

    if (totalBlocks < 24) {
      bot.chat(`Necesito al menos 24 bloques sólidos (piedra, tierra o tablones) para hacer un refugio y solo traigo ${totalBlocks}.`)
      return
    }

    stopCurrentTasks('bridge')
    const myToken = getCancelToken()
    const center = bot.entity.position.floored()
    bot.chat(`¡Construyendo refugio rápido alrededor de ${formatCoords(center)}! Di "para" para cancelar.`)

    // Paredes 5x5 de altura 2 (dejando entrada en +Z) + techo parcial
    const plan = []
    for (let y = 0; y <= 1; y++) {
      for (let x = -2; x <= 2; x++) {
        for (let z = -2; z <= 2; z++) {
          const isWall = Math.abs(x) === 2 || Math.abs(z) === 2
          if (!isWall) continue
          if (x === 0 && z === 2) continue // Puerta de entrada
          plan.push(center.offset(x, y, z))
        }
      }
    }
    // Techo
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        plan.push(center.offset(x, 2, z))
      }
    }

    let placed = 0
    try {
      for (const pos of plan) {
        if (myToken !== getCancelToken()) return
        const existing = bot.blockAt(pos)
        if (!existing || existing.boundingBox === 'block') continue

        const blockItem = bot.inventory.items().find((i) => SHELTER_BLOCKS.includes(i.name))
        if (!blockItem) break

        // Busca una cara adyacente sólida donde apoyar el bloque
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
          const neighbor = bot.blockAt(pos.plus(f))
          if (neighbor && neighbor.boundingBox === 'block') {
            ref = neighbor
            faceVec = f.scaled(-1)
            break
          }
        }
        if (!ref) continue

        try {
          if (bot.entity.position.distanceTo(pos) > 4) {
            bot.pathfinder.setMovements(getSafeMovements())
            await bot.pathfinder.goto(new GoalNear(pos.x, pos.y, pos.z, 3))
          }
          await bot.equip(blockItem, 'hand')
          await bot.placeBlock(ref, faceVec)
          placed++
          await sleep(100)
        } catch (_) {}
      }

      // Antorcha dentro del refugio
      const torch = bot.inventory.items().find((i) => i.name === 'torch')
      const floor = bot.blockAt(center.offset(0, -1, 0))
      if (torch && floor && floor.boundingBox === 'block') {
        try {
          await bot.equip(torch, 'hand')
          await bot.placeBlock(floor, new Vec3(0, 1, 0))
        } catch (_) {}
      }
    } finally {
      if (myToken === getCancelToken()) {
        setMode('guard')
        bot.chat(`¡Refugio listo vos! Puse ${placed} bloques.`)
      }
    }
  }

  async function startHuntFoodTask(maxKills = 5) {
    const bot = getBot()
    stopCurrentTasks('idle')
    const myToken = getCancelToken()
    bot.chat(`¡Voy a cazar comida vos (hasta ${maxKills} animales)! Di "para" para detenerme.`)

    let kills = 0
    try {
      while (myToken === getCancelToken() && kills < maxKills) {
        const botPos = bot.entity.position
        let target = null
        let bestDist = Infinity

        for (const entity of Object.values(bot.entities)) {
          if (!entity || !entity.position) continue
          const name = (entity.name || '').toLowerCase()
          if (!FOOD_ANIMALS.has(name)) continue
          const d = botPos.distanceTo(entity.position)
          if (d <= 36 && d < bestDist) {
            bestDist = d
            target = entity
          }
        }

        if (!target) {
          bot.chat(`Ya no veo más animales de comida cerca (cacé ${kills}).`)
          break
        }

        await equipBestWeapon()
        const deadline = Date.now() + 14000
        while (myToken === getCancelToken() && target.isValid !== false && Date.now() < deadline) {
          const dist = bot.entity.position.distanceTo(target.position)
          if (dist <= 3.2) {
            bot.pathfinder.setGoal(null)
            try {
              await bot.lookAt(target.position.offset(0, 0.7, 0), true)
              bot.attack(target)
            } catch (_) {}
            await sleep(580)
          } else {
            bot.pathfinder.setMovements(getSafeMovements())
            bot.pathfinder.setGoal(new GoalFollow(target, 2), true)
            await sleep(300)
          }
        }

        if (target.isValid === false) kills++
        bot.pathfinder.setGoal(null)
        await sleep(400)
      }
    } finally {
      if (myToken === getCancelToken()) {
        setMode('guard')
        setLooting(true)
        bot.chat(`Terminé la cacería (${kills} animales). Recojo la carne y regreso con ustedes.`)
      }
    }
  }

  async function breedNearbyAnimals() {
    const bot = getBot()
    stopCurrentTasks('idle')
    const myToken = getCancelToken()
    let fed = 0

    try {
      const botPos = bot.entity.position
      const animals = Object.values(bot.entities)
        .filter((e) => e && e.position && BREED_FOOD[(e.name || '').toLowerCase()] && botPos.distanceTo(e.position) <= 20)

      if (!animals.length) {
        bot.chat('No veo vacas, ovejas, cerdos o pollos en 20 bloques.')
        return
      }

      for (const animal of animals) {
        if (myToken !== getCancelToken()) return
        const validFoods = BREED_FOOD[(animal.name || '').toLowerCase()] || []
        const foodItem = bot.inventory.items().find((i) => validFoods.includes(i.name))
        if (!foodItem) continue

        try {
          bot.pathfinder.setMovements(getSafeMovements())
          await bot.pathfinder.goto(new GoalNear(animal.position.x, animal.position.y, animal.position.z, 2))
          if (myToken !== getCancelToken()) return
          await bot.equip(foodItem, 'hand')
          await bot.lookAt(animal.position.offset(0, 0.7, 0), true)
          await bot.activateEntity(animal)
          fed++
          await sleep(300)
        } catch (_) {}
      }

      if (myToken === getCancelToken()) {
        bot.chat(fed > 0
          ? `¡Listo vos! Alimenté a ${fed} animal(es) para que se reproduzcan.`
          : 'No traigo comida adecuada (trigo, zanahorias o semillas) para los animales cercanos.')
      }
    } finally {
      if (myToken === getCancelToken()) setMode('guard')
    }
  }

  return {
    startTunnelMine,
    buildQuickShelter,
    startHuntFoodTask,
    breedNearbyAnimals
  }
}

module.exports = { createGatheringHelpers }
