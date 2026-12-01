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

  console.log(`\nResults: ${passed} passed, ${failed} failed.`)
  if (failed > 0) process.exit(1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
