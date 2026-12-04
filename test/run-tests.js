const assert = require('assert')
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')
const { Vec3 } = require('vec3')

const ROOT = path.join(__dirname, '..')
let passed = 0
let failed = 0

async function runTest(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  [PASS] ${name}`)
  } catch (err) {
    failed++
    console.error(`  [FAIL] ${name}: ${err.message}`)
  }
}

async function main() {
  console.log('=== Minecraft Companion Bot · Automated Test Suite ===\n')

  await runTest('Syntax check on bot.js and all lib/*.js files', () => {
    const libFiles = fs.readdirSync(path.join(ROOT, 'lib'))
      .filter((f) => f.endsWith('.js'))
      .map((f) => path.join(ROOT, 'lib', f))
    for (const file of [path.join(ROOT, 'bot.js'), ...libFiles]) {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' })
    }
  })

  await runTest('All 7 mega-blueprints generate valid deduplicated 3D structures', () => {
    const { getMegaBlueprintSpec, generateMegaBlueprint } = require('../lib/blueprints')
    const ids = ['castillo', 'mansion', 'piramide', 'coliseo', 'templo', 'rascacielos', 'fortaleza']
    const origin = new Vec3(0, 64, 0)
    for (const id of ids) {
      const spec = getMegaBlueprintSpec(id)
      assert(spec && spec.id === id, `Missing spec for ${id}`)
      const plan = generateMegaBlueprint(spec.id, origin, spec.w, spec.l, spec.h, true)
      assert(plan.length >= 400, `${id} should have >= 400 blocks, got ${plan.length}`)
      const uniq = new Set(plan.map((s) => `${s.pos.x},${s.pos.y},${s.pos.z}`))
      assert.strictEqual(uniq.size, plan.length, `${id} has duplicate coordinates`)
    }
  })

  await runTest('Schematic importer lists and loads ejemplo_pedestal.json', async () => {
    const schematics = require('../lib/schematics')
    const list = schematics.listSchematics()
    assert(list.includes('ejemplo_pedestal.json'), 'Expected ejemplo_pedestal.json in schematics/')
    const loaded = await schematics.loadSchematicFile('ejemplo_pedestal')
    assert(loaded.entries.length === 13, `Expected 13 blocks, got ${loaded.entries.length}`)
  })

  await runTest('Memory module exposes tuning, Y-layers, combat tactics & snapshot', () => {
    const memory = require('../lib/memory')
    const tun = memory.getTuning()
    assert(typeof tun.placeDelayMs === 'number' && tun.placeDelayMs >= 10, 'Invalid placeDelayMs')
    const snap = memory.getLearningSnapshot()
    assert(snap && typeof snap === 'object' && snap.stats && snap.tuning, 'Invalid learning snapshot')
    assert.strictEqual(memory.getCombatTactic('creeper'), 'shield_kite')
  })

  await runTest('Learner curriculum evaluates 8 progressive tiers cleanly', () => {
    const memory = require('../lib/memory')
    const { createLearner } = require('../lib/learner')
    const mockBot = {
      entity: { position: new Vec3(0, 64, 0) },
      registry: { foodsByName: { cooked_beef: {} } },
      inventory: {
        items: () => [
          { name: 'iron_pickaxe', count: 1 },
          { name: 'cooked_beef', count: 16 }
        ],
        slots: { 5: null, 6: null, 7: null, 8: null, 45: null }
      },
      findBlock: () => null
    }
    const learner = createLearner({
      memory: { ...memory, updateCurriculumState: () => {} },
      getBot: () => mockBot,
      askGeminiReflection: null
    })
    const res = learner.evaluateCurriculum(mockBot)
    assert.strictEqual(res.tiers.length, 8, 'Expected 8 curriculum tiers')
    assert(res.completedIds.includes('wood_tools'), 'wood_tools should be completed')
    assert(res.completedIds.includes('food_supply'), 'food_supply should be completed')
    assert.strictEqual(res.nextGoal.id, 'iron_gear', 'Next goal should be iron_gear')
  })

  await runTest('3D Voxel Reconciliation detects missing, wrong-material, and extra blocks while preserving utilities', () => {
    const { computeBuildVolumeDiff } = require('../lib/builder')
    const plan = []
    for (let x = 0; x < 3; x++) {
      for (let z = 0; z < 3; z++) {
        plan.push({ pos: new Vec3(x, 63, z), kind: 'main' }) // floor
        plan.push({ pos: new Vec3(x, 66, z), kind: 'main' }) // ceiling
      }
    }
    for (let y = 64; y <= 65; y++) {
      for (let x = 0; x < 3; x++) {
        for (let z = 0; z < 3; z++) {
          const isWall = x === 0 || x === 2 || z === 0 || z === 2
          if (!isWall) continue
          if (x === 1 && z === 0) continue // doorway
          plan.push({ pos: new Vec3(x, y, z), kind: 'main' })
        }
      }
    }

    const world = new Map()
    const key = (p) => `${p.x},${p.y},${p.z}`
    for (const step of plan) {
      world.set(key(step.pos), { name: 'cobblestone', boundingBox: 'block', diggable: true })
    }
    // 1 hole + 1 wrong material in blueprint
    world.set('0,64,0', { name: 'air', boundingBox: 'empty', diggable: false })
    world.set('2,64,0', { name: 'dirt', boundingBox: 'block', diggable: true })
    // 1 unwanted extra block in hollow interior
    world.set('1,64,1', { name: 'dirt', boundingBox: 'block', diggable: true })
    // Protected/preserved interior utilities must NOT be flagged as extra
    world.set('1,64,0', { name: 'chest', boundingBox: 'block', diggable: true })
    world.set('1,65,1', { name: 'torch', boundingBox: 'block', diggable: true })

    const diff = computeBuildVolumeDiff({
      plan,
      getBlockAt: (p) => world.get(key(p)) || { name: 'air', boundingBox: 'empty', diggable: false },
      resolveExpectedNames: () => ['cobblestone'],
      clearMinY: 64
    })

    assert.strictEqual(diff.extras.length, 1, `Expected 1 extra block, got ${diff.extras.length}`)
    assert.strictEqual(diff.extras[0].pos.x, 1)
    assert.strictEqual(diff.extras[0].pos.y, 64)
    assert.strictEqual(diff.extras[0].pos.z, 1)
    assert.strictEqual(diff.missing.length, 2, `Expected 2 missing blocks, got ${diff.missing.length}`)
    assert.strictEqual(diff.holes, 1, `Expected 1 hole, got ${diff.holes}`)
    assert.strictEqual(diff.wrongMaterial, 1, `Expected 1 wrongMaterial, got ${diff.wrongMaterial}`)
    assert.strictEqual(diff.correct, plan.length - 2, 'Expected correct count to match plan minus 2')
  })

  await runTest('Tool protection never marks multiple pickaxes, weapons, or armor as depositable/tossable', () => {
    const { createChestHelpers } = require('../lib/chests')
    const fakeItems = [
      { slot: 9, name: 'iron_pickaxe', count: 1 },
      { slot: 10, name: 'iron_pickaxe', count: 1 },
      { slot: 11, name: 'diamond_pickaxe', count: 1 },
      { slot: 12, name: 'stone_pickaxe', count: 1 },
      { slot: 13, name: 'iron_sword', count: 1 },
      { slot: 14, name: 'iron_axe', count: 1 },
      { slot: 15, name: 'shield', count: 1 },
      { slot: 16, name: 'dirt', count: 64 },
      { slot: 17, name: 'cobblestone', count: 64 }
    ]
    const fakeBot = {
      inventory: { items: () => fakeItems },
      registry: { foodsByName: {} }
    }
    const chestHelpers = createChestHelpers({
      getBot: () => fakeBot,
      PICKAXE_PRIORITY: ['diamond_pickaxe', 'iron_pickaxe', 'stone_pickaxe'],
      AXE_PRIORITY: ['diamond_axe', 'iron_axe'],
      WEAPON_PRIORITY: ['diamond_sword', 'iron_sword']
    })
    const depositable = chestHelpers.getDepositableInventoryItems().map((i) => i.name)
    assert.deepStrictEqual(depositable, ['dirt', 'cobblestone'], `Tools leaked into depositable: ${depositable.join(', ')}`)
  })

  console.log(`\nResults: ${passed} passed, ${failed} failed.`)
  if (failed > 0) process.exit(1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
