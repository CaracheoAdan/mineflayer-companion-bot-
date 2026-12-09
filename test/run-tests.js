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
    world.set('0,64,0', { name: 'air', boundingBox: 'empty', diggable: false })
    world.set('2,64,0', { name: 'dirt', boundingBox: 'block', diggable: true })
    world.set('1,64,1', { name: 'dirt', boundingBox: 'block', diggable: true })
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

  await runTest('Cathedral pitched roof layers (phase 4) have continuous solid face connectivity via gables', () => {
    const { generateMegaBlueprint } = require('../lib/blueprints')
    const origin = new Vec3(0, 100, 0)
    const plan = generateMegaBlueprint('catedral_gotica', origin, 43, 31, 30, false)
    const byKey = new Set(plan.map((s) => `${s.pos.x},${s.pos.y},${s.pos.z}`))
    // Every pitched roof layer y = 119..125 (step 1..7) must have gable anchor at x=0, z=step resting on y-1
    for (let step = 1; step <= 7; step++) {
      const y = 100 + 18 + step
      assert.strictEqual(byKey.has(`0,${y},${step}`), true, `Missing roof block at (0,${y},${step})`)
      assert.strictEqual(byKey.has(`0,${y - 1},${step}`), true, `Roof block at (0,${y},${step}) has no solid block underneath!`)
    }
  })

  await runTest('generateFoundationPlan extends elevated build perimeter & pillars down to solid terrain', () => {
    const { generateFoundationPlan } = require('../lib/builder')
    const origin = new Vec3(10, 127, 20)
    // Terrain is solid at y <= 122, air at y >= 123
    const getBlockAt = (p) => (p.y <= 122
      ? { name: 'stone', boundingBox: 'block' }
      : { name: 'air', boundingBox: 'empty' })
    const steps = generateFoundationPlan({ origin, w: 13, l: 13, getBlockAt, maxDepth: 20 })
    assert(steps.length > 0, 'Expected foundation blocks for elevated structure')
    // Floor is at 126, so foundation should fill y = 123, 124, 125 (3 layers)
    const ys = new Set(steps.map((s) => s.pos.y))
    assert.deepStrictEqual([...ys].sort((a, b) => a - b), [123, 124, 125], `Unexpected foundation Y layers: ${[...ys]}`)
    // Must be sorted bottom-up
    assert.strictEqual(steps[0].pos.y, 123, 'Foundation must start at lowest Y first')
  })

  await runTest('survival.craftItem with preserveTask=true does not cancel active build/mining task', async () => {
    const { createSurvivalHelpers } = require('../lib/survival')
    let stopCalled = 0
    let setModeCalled = 0
    const fakeBot = {
      registry: { itemsByName: { stone_pickaxe: { id: 1, name: 'stone_pickaxe' } }, blocksByName: {}, items: { 1: { id: 1, name: 'stone_pickaxe' } } },
      inventory: { items: () => [{ type: 1, name: 'stone_pickaxe', count: 1 }] },
      entity: { position: new Vec3(0, 64, 0) },
      findBlocks: () => [],
      recipesAll: () => [],
      chat: () => {}
    }
    const survival = createSurvivalHelpers({
      getBot: () => fakeBot,
      getCancelToken: () => 42,
      stopCurrentTasks: () => { stopCalled++ },
      setMode: () => { setModeCalled++ },
      sleep: async () => {},
      formatCoords: () => '0,0,0',
      getSafeMovements: () => ({})
    })
    await survival.craftItem('stone_pickaxe', 1, null, { preserveTask: true })
    assert.strictEqual(stopCalled, 0, 'craftItem(preserveTask:true) must NOT call stopCurrentTasks!')
    assert.strictEqual(setModeCalled, 0, 'craftItem(preserveTask:true) must NOT reset mode!')
  })

  await runTest('generateDecorationPlan generates tailored decorations for every structure type', () => {
    const { generateDecorationPlan } = require('../lib/builder')
    const origin = new Vec3(0, 100, 0)
    const cases = [
      { type: 'catedral_gotica', w: 43, l: 31, h: 30, expectCarpets: true, expectCleanPillars: false },
      { type: 'templo', w: 19, l: 13, h: 12, expectCarpets: true, expectCleanPillars: false },
      { type: 'castillo', w: 29, l: 29, h: 18, expectCarpets: true, expectCleanPillars: false },
      { type: 'ciudadela', w: 45, l: 45, h: 26, expectCarpets: true, expectCleanPillars: false },
      { type: 'fortaleza', w: 21, l: 21, h: 8, expectCarpets: true, expectCleanPillars: false },
      { type: 'piramide', w: 21, l: 21, h: 11, expectCarpets: true, expectCleanPillars: false },
      { type: 'gran_piramide', w: 55, l: 55, h: 28, expectCarpets: true, expectCleanPillars: false },
      { type: 'megatorre', w: 31, l: 31, h: 42, expectCarpets: false, expectCleanPillars: false },
      { type: 'rascacielos', w: 9, l: 9, h: 20, expectCarpets: false, expectCleanPillars: false },
      { type: 'torre', w: 6, l: 6, h: 10, expectCarpets: false, expectCleanPillars: false },
      { type: 'coliseo', w: 21, l: 21, h: 9, expectCarpets: false, expectCleanPillars: false },
      { type: 'mansion', w: 15, l: 15, h: 12, expectCarpets: true, expectCleanPillars: false },
      { type: 'casa', w: 11, l: 11, h: 8, expectCarpets: true, expectCleanPillars: true },
      { type: 'plataforma', w: 11, l: 11, h: 4, expectCarpets: false, expectCleanPillars: false }
    ]
    for (const c of cases) {
      const plan = generateDecorationPlan({ type: c.type, origin, w: c.w, l: c.l, h: c.h })
      assert(plan.lights.length > 0, `${c.type}: expected lights`)
      assert(plan.furniture.length > 0, `${c.type}: expected furniture`)
      assert.strictEqual(plan.cleanInteriorPillars, c.expectCleanPillars, `${c.type}: unexpected cleanInteriorPillars`)
      if (c.expectCarpets) assert(plan.carpets.length > 0, `${c.type}: expected carpets`)
    }
  })

  await runTest('Memory deduplicates paraphrased lessons and adapts real gameplay policy', () => {
    const memory = require('../lib/memory')
    const sim = memory.lessonSimilarity(
      'Equipa armadura completa y mantén la comida al máximo antes de activar el modo guardia.',
      'Equipa armadura completa y comida al máximo antes de activar el modo guardia para no morir.'
    )
    assert(sim >= 0.55, `Expected high similarity for duplicate paraphrases, got ${sim}`)

    const before = memory.getAdaptivePolicy()
    const after = memory.adaptPolicyFromEvent('death', { mob: 'warden', isNight: true, lowFood: true })
    assert(after.preferShieldMobs.includes('warden'), 'Expected mob added to preferShieldMobs')
    assert(after.eatAtHealth >= before.eatAtHealth, 'Expected eatAtHealth to stay >= before')
    assert(after.minTorches >= before.minTorches, 'Expected minTorches to stay >= before')
    // Restore original policy so test doesn't pollute user memory.json
    memory.updateAdaptivePolicy(before)
  })

  await runTest('Learner runPeriodicReview and learnFromExperience produce actionable multi-domain insights', async () => {
    const memory = require('../lib/memory')
    const { createLearner } = require('../lib/learner')
    const fakeBot = {
      entity: { position: new Vec3(0, 64, 0) },
      health: 18,
      food: 18,
      registry: { foodsByName: { cooked_beef: { foodPoints: 8 } } },
      inventory: {
        items: () => [{ name: 'beef', count: 6 }],
        slots: {}
      },
      findBlock: () => null
    }
    const learner = createLearner({ memory, getBot: () => fakeBot, askGeminiReflection: null })
    const rev = await learner.runPeriodicReview(fakeBot)
    assert(rev && Array.isArray(rev.insights) && rev.insights.length >= 2, 'Expected periodic review to identify missing basics')
    assert(rev.insights.some((i) => i.category === 'crafteo'), 'Expected crafting insight for raw meat / missing pickaxe')
    assert(rev.insights.some((i) => i.category === 'combate'), 'Expected combat insight for missing shield/armor')
  })

  await runTest('isValuableToolNearBreak protects enchanted diamond/netherite tools from shattering', () => {
    const { isValuableToolNearBreak } = require('../lib/builder')
    const almostBrokenDiamond = { name: 'diamond_pickaxe', maxDurability: 1561, durabilityUsed: 1535, enchants: [{ name: 'efficiency', lvl: 5 }] }
    const healthyDiamond = { name: 'diamond_pickaxe', maxDurability: 1561, durabilityUsed: 200, enchants: [{ name: 'efficiency', lvl: 5 }] }
    const almostBrokenStone = { name: 'stone_pickaxe', maxDurability: 131, durabilityUsed: 120 }
    const almostBrokenEnchantedIron = { name: 'iron_pickaxe', maxDurability: 250, components: [{ type: 'damage', data: 230 }, { type: 'enchantments', data: { unbreaking: 3 } }] }

    assert.strictEqual(isValuableToolNearBreak(almostBrokenDiamond), true, 'Must protect diamond pickaxe at 26 durability left')
    assert.strictEqual(isValuableToolNearBreak(healthyDiamond), false, 'Healthy diamond pickaxe should be usable')
    assert.strictEqual(isValuableToolNearBreak(almostBrokenStone), false, 'Unenchanted stone pickaxe can be used to completion')
    assert.strictEqual(isValuableToolNearBreak(almostBrokenEnchantedIron), true, 'Must protect enchanted iron pickaxe at 20 durability left')
  })

  await runTest('survival.craftMissingArmor with preserveTask=true does not cancel active tasks', async () => {
    const { createSurvivalHelpers } = require('../lib/survival')
    let stopCalled = 0
    const fakeBot = {
      registry: { itemsByName: {}, blocksByName: {}, items: {} },
      inventory: { items: () => [], slots: { 5: null, 6: null, 7: null, 8: null } },
      entity: { position: new Vec3(0, 64, 0) },
      findBlocks: () => [],
      chat: () => {}
    }
    const survival = createSurvivalHelpers({
      getBot: () => fakeBot,
      getCancelToken: () => 99,
      stopCurrentTasks: () => { stopCalled++ },
      setMode: () => {},
      sleep: async () => {},
      formatCoords: () => '0,0,0',
      getSafeMovements: () => ({})
    })
    await survival.craftMissingArmor(null, { preserveTask: true })
    assert.strictEqual(stopCalled, 0, 'craftMissingArmor(preserveTask:true) must NOT call stopCurrentTasks!')
  })

  await runTest('Advanced ML: RL strategy bandit, spatial heatmap, Voyager plan library, and Gemini JSON policy auto-tuning', async () => {
    const memory = require('../lib/memory')
    const { createLearner } = require('../lib/learner')

    // B. RL strategy bandit
    memory.recordStrategyReward('combat_testmob', 'melee', -8)
    memory.recordStrategyReward('combat_testmob', 'shield_kite', 9)
    const best = memory.selectBestStrategy('combat_testmob', ['melee', 'shield_kite'], 0)
    assert.strictEqual(best, 'shield_kite', `Expected RL bandit to pick shield_kite, got ${best}`)

    // C. Spatial danger & resource heatmap
    memory.recordHeatmapCell('danger', { x: 4000, y: 64, z: 4000 }, 'overworld', 12)
    const heat = memory.getDangerHeatAt({ x: 4002, y: 64, z: 4001 }, 'overworld')
    assert(heat >= 12, `Expected danger heat >= 12, got ${heat}`)

    // D. Voyager plan library
    const plan = memory.recordPlanExecution('test_goal_plan', ['mine_iron', 'smelt', 'craft_armor'], true, 15000)
    assert(plan && plan.successRate >= 1 && memory.getBestPlanForGoal('test_goal_plan'), 'Expected saved plan in planLibrary')

    // A. Gemini JSON policy auto-tuning
    const prevPolicy = memory.getAdaptivePolicy()
    const learner = createLearner({
      memory,
      getBot: () => null,
      askGeminiReflection: async () => JSON.stringify({
        rule: 'En zonas de alto calor usar escudo y comer antes de 18 HP.',
        category: 'combate',
        policyPatch: { eatAtHealth: 18, minTorches: 18 }
      })
    })
    await learner.reflectOnEvent('test_autotune', { mob: 'skeleton' })
    const tuned = memory.getAdaptivePolicy()
    assert.strictEqual(tuned.eatAtHealth, 18, 'Expected Gemini JSON patch to update eatAtHealth to 18')
    assert.strictEqual(tuned.minTorches, 18, 'Expected Gemini JSON patch to update minTorches to 18')
    memory.updateAdaptivePolicy(prevPolicy)
  })

  await runTest('generateEsplanadePlan generates cut-and-fill terracing while protecting chests/utilities', () => {
    const { generateEsplanadePlan } = require('../lib/builder')
    // Simulated terrain: flat at y=100 for x<=0, drop-off (air) for x>0, dirt hill at (x=-1, y=101..102), chest at (0, 101, 0)
    const getBlockAt = (p) => {
      if (p.x === 0 && p.y === 101 && p.z === 0) return { name: 'chest', boundingBox: 'block', diggable: true }
      if (p.x === -1 && p.z === 0 && (p.y === 101 || p.y === 102)) return { name: 'dirt', boundingBox: 'block', diggable: true }
      if (p.x <= 0 && p.y <= 100) return { name: 'dirt', boundingBox: 'block', diggable: true }
      return { name: 'air', boundingBox: 'empty', diggable: false }
    }
    const plan = generateEsplanadePlan({
      center: new Vec3(0, 101, 0),
      floorY: 100,
      radius: 3,
      clearHeight: 4,
      getBlockAt
    })
    assert.strictEqual(plan.bounds.width, 7, 'Expected 7x7 bounds for radius 3')
    assert.strictEqual(plan.clearTargets.length, 2, `Expected exactly 2 hill dirt blocks cleared (not chest), got ${plan.clearTargets.length}`)
    assert.strictEqual(plan.clearTargets[0].pos.y, 102, 'Clear targets must be sorted top-down')
    assert(plan.fillTargets.length === 3 * 7, `Expected 21 air floor blocks to fill for x=1..3, got ${plan.fillTargets.length}`)

    const dirPlan = generateEsplanadePlan({
      center: new Vec3(0, 101, 0),
      floorY: 100,
      radius: 4,
      direction: 'norte',
      getBlockAt
    })
    assert.strictEqual(dirPlan.bounds.maxZ, 0, 'North expansion should end at center Z')
    assert.strictEqual(dirPlan.bounds.minZ, -4, 'North expansion should extend toward -Z')

    // Auto-detection of existing 5x7 dirt platform via 2D BFS + expanding north by 4
    const { detectExistingEsplanadeBounds } = require('../lib/builder')
    const getPlatformBlock = (p) => {
      if (p.y === 100 && p.x >= -2 && p.x <= 2 && p.z >= -3 && p.z <= 3) {
        return { name: 'dirt', boundingBox: 'block', diggable: true }
      }
      return { name: 'air', boundingBox: 'empty', diggable: false }
    }
    const detected = detectExistingEsplanadeBounds({ startPos: new Vec3(0, 101, 0), floorY: 100, getBlockAt: getPlatformBlock })
    assert.strictEqual(detected.width, 5, `Expected detected width 5, got ${detected.width}`)
    assert.strictEqual(detected.length, 7, `Expected detected length 7, got ${detected.length}`)
    const expanded = generateEsplanadePlan({
      center: new Vec3(0, 101, 0),
      floorY: 100,
      direction: 'norte',
      existingBounds: detected,
      expandBy: 4,
      getBlockAt: getPlatformBlock
    })
    assert.strictEqual(expanded.bounds.width, 5, 'Directional expansion must preserve exact detected esplanade width')
    assert.strictEqual(expanded.bounds.minZ, -7, 'North expansion must extend 4 blocks beyond detected minZ=-3')
  })

  console.log(`\nResults: ${passed} passed, ${failed} failed.`)
  if (failed > 0) process.exit(1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
