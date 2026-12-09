function createLearner(deps) {
  const {
    memory,
    getBot,
    askGeminiReflection
  } = deps

  let lastAiReflectionAt = 0
  let lastPeriodicReviewAt = 0
  let lastReviewedEventCount = 0

  function getAllBotItems(bot) {
    if (!bot || !bot.inventory) return []
    const items = [...bot.inventory.items()]
    for (const slotIdx of [5, 6, 7, 8, 45]) {
      const s = bot.inventory.slots[slotIdx]
      if (s) items.push(s)
    }
    return items
  }

  function countItemsByNames(bot, names) {
    const set = new Set(names)
    return getAllBotItems(bot).reduce((sum, i) => sum + (set.has(i.name) ? i.count : 0), 0)
  }

  function hasAnyItem(bot, names) {
    return countItemsByNames(bot, names) > 0
  }

  function countArmorPieces(bot, tierPrefix) {
    let count = 0
    for (const slotIdx of [5, 6, 7, 8]) {
      const s = bot.inventory.slots[slotIdx]
      if (s && s.name && (s.name.startsWith(tierPrefix) || (tierPrefix === 'iron_' && (s.name.startsWith('diamond_') || s.name.startsWith('netherite_'))) || (tierPrefix === 'diamond_' && s.name.startsWith('netherite_')))) {
        count++
      }
    }
    return count
  }

  function countGoodFood(bot) {
    if (!bot || !bot.inventory || !bot.registry) return 0
    return bot.inventory.items()
      .filter((i) => Boolean(bot.registry.foodsByName?.[i.name]) && !['rotten_flesh', 'spider_eye', 'pufferfish', 'poisonous_potato'].includes(i.name))
      .reduce((sum, i) => sum + i.count, 0)
  }

  function hasEnchantedGear(bot) {
    return getAllBotItems(bot).some((item) => {
      try {
        if (Array.isArray(item.enchants) && item.enchants.length > 0) return true
        const comp = item.components?.find?.((c) => c.type === 'enchantments' || c.type === 'stored_enchantments')
        if (comp && comp.data && Object.keys(comp.data).length > 0) return true
      } catch (_) {}
      return false
    })
  }

  const CURRICULUM_TIERS = [
    {
      id: 'wood_tools',
      tier: 1,
      title: 'Madera y Herramientas',
      desc: 'Tener madera/tablones y al menos un pico básico',
      check: (bot) => hasAnyItem(bot, ['wooden_pickaxe', 'stone_pickaxe', 'iron_pickaxe', 'diamond_pickaxe', 'netherite_pickaxe']),
      action: { kind: 'wood_and_pick', label: 'madera', count: 16 }
    },
    {
      id: 'food_supply',
      tier: 2,
      title: 'Reserva de Comida',
      desc: 'Llevar al menos 12 de comida buena para explorar seguro',
      check: (bot) => countGoodFood(bot) >= 12,
      action: { kind: 'food', label: 'comida', count: 16 }
    },
    {
      id: 'iron_gear',
      tier: 3,
      title: 'Equipo de Hierro y Escudo',
      desc: 'Pico de hierro, escudo y al menos 3 piezas de armadura',
      check: (bot) =>
        hasAnyItem(bot, ['iron_pickaxe', 'diamond_pickaxe', 'netherite_pickaxe']) &&
        hasAnyItem(bot, ['shield']) &&
        countArmorPieces(bot, 'iron_') >= 3,
      action: { kind: 'iron_gear', label: 'hierro', count: 24 }
    },
    {
      id: 'diamond_pick',
      tier: 4,
      title: 'Pico de Diamante',
      desc: 'Conseguir diamantes y fabricar pico de diamante',
      check: (bot) =>
        hasAnyItem(bot, ['diamond_pickaxe', 'netherite_pickaxe']) ||
        countItemsByNames(bot, ['diamond']) >= 3,
      action: { kind: 'mine', label: 'diamante', count: 8 }
    },
    {
      id: 'diamond_armor',
      tier: 5,
      title: 'Armadura de Diamante',
      desc: 'Forjar y equipar las 4 piezas de armadura de diamante',
      check: (bot) => countArmorPieces(bot, 'diamond_') >= 4,
      action: { kind: 'diamond_armor', label: 'diamante', count: 24 }
    },
    {
      id: 'enchanting_setup',
      tier: 6,
      title: 'Obsidiana y Encantamientos',
      desc: 'Conseguir obsidiana o mesa de encantamientos',
      check: (bot) =>
        hasAnyItem(bot, ['enchanting_table']) ||
        countItemsByNames(bot, ['obsidian']) >= 4 ||
        Boolean(bot.findBlock({ matching: (b) => b.name === 'enchanting_table', maxDistance: 32 })),
      action: { kind: 'mine', label: 'obsidiana', count: 4 }
    },
    {
      id: 'enchanted_gear',
      tier: 7,
      title: 'Equipo Encantado',
      desc: 'Encantar pico, espada o armadura en mesa de encantamientos',
      check: (bot) => hasEnchantedGear(bot),
      action: { kind: 'enchant', label: 'encantar', count: 1 }
    },
    {
      id: 'nether_ready',
      tier: 8,
      title: 'Reserva Pro (Nether Ready)',
      desc: 'Acumular 32+ diamantes, cubo de agua y comida de sobra',
      check: (bot) =>
        countItemsByNames(bot, ['diamond']) >= 32 &&
        hasAnyItem(bot, ['water_bucket']) &&
        countGoodFood(bot) >= 16,
      action: { kind: 'mine', label: 'diamante', count: 32 }
    }
  ]

  function evaluateCurriculum(botArg = null) {
    const bot = botArg || getBot()
    const tiers = CURRICULUM_TIERS.map((t) => {
      let done = false
      try {
        done = Boolean(bot && bot.entity && t.check(bot))
      } catch (_) {}
      return {
        id: t.id,
        tier: t.tier,
        title: t.title,
        desc: t.desc,
        done,
        action: t.action
      }
    })
    const completedIds = tiers.filter((t) => t.done).map((t) => t.id)
    const nextGoal = tiers.find((t) => !t.done) || tiers[tiers.length - 1]
    const progressPct = Math.round((completedIds.length / tiers.length) * 100)
    if (memory && bot && bot.entity) {
      memory.updateCurriculumState(completedIds, nextGoal ? nextGoal.title : null)
    }
    return { completedIds, tiers, nextGoal, progressPct }
  }

  function heuristicRuleForEvent(eventType, ctx = {}) {
    if (eventType === 'death') {
      if (ctx.cause && /lava|fire|fuego/i.test(ctx.cause)) {
        return { category: 'mineria', rule: `Evitar lava cerca de ${ctx.pos || 'la cueva'} y llevar cubo de agua siempre en hotbar.` }
      }
      if (ctx.cause && /fall|caida|caída/i.test(ctx.cause)) {
        return { category: 'construccion', rule: `Usar andamios seguros y no caminar al borde al construir en altura (${ctx.pos || 'obra'}).` }
      }
      if (ctx.mob) {
        const m = String(ctx.mob).toLowerCase()
        if (m === 'skeleton') return { category: 'combate', rule: 'Contra skeleton bloquear flechas con escudo, acercarse en zigzag y comer antes de 15 HP.' }
        if (m === 'creeper') return { category: 'combate', rule: 'Contra creeper retroceder en sprint tras cada golpe y levantar escudo si se infla.' }
        return { category: 'combate', rule: `Contra ${m} usar escudo/armadura completa, comer antes de 15 HP y retirarse si baja de 9 HP.` }
      }
      return { category: 'supervivencia', rule: `En ${ctx.pos || 'zona peligrosa'} llevar comida >= 12, antorchas y armadura antes de entrar.` }
    }
    if (eventType === 'combat_win') {
      return { category: 'combate', rule: `Táctica "${ctx.tactic || 'melee'}" efectiva contra ${ctx.mob || 'mobs'} (vida restante: ${Math.round(ctx.hpAfter || 20)} HP).` }
    }
    if (eventType === 'mining_session') {
      return { category: 'mineria', rule: `Minería de ${ctx.label || 'mineral'} rindió ${ctx.mined || 0} bloques en Y=${ctx.y ?? 0}; priorizar esa altura.` }
    }
    if (eventType === 'build_milestone') {
      return { category: 'construccion', rule: `Construcción de ${ctx.type || 'obra'} avanzó a ${ctx.bpm || 0} blq/min; mantener picos de repuesto y bloques suficientes.` }
    }
    if (eventType === 'food_shortage') {
      return { category: 'supervivencia', rule: 'Mantener reserva mínima de 12 comidas cocinadas o pan antes de minar o construir.' }
    }
    if (eventType === 'bunker') {
      return { category: 'supervivencia', rule: `Al bajar a ${ctx.pos || 'cuevas'} llevar más comida y antorchas para evitar encerrarme de emergencia.` }
    }
    if (eventType === 'mine_blocked') {
      return { category: 'mineria', rule: `Cambiar de dirección o capa (Y=-52) cuando la ruta de minería en ${ctx.pos || 'esta zona'} esté bloqueada.` }
    }
    if (eventType === 'milestone') {
      return { category: 'exploracion', rule: `Meta "${ctx.goal || 'progreso'}" completada; avanzar al siguiente nivel de equipamiento.` }
    }
    return { category: 'supervivencia', rule: `Ajustar estrategia tras ${eventType} (${ctx.cause || 'experiencia en partida'}).` }
  }

  function learnFromExperience(eventType, ctx = {}) {
    if (!memory) return null
    if (typeof memory.adaptPolicyFromEvent === 'function') {
      memory.adaptPolicyFromEvent(eventType, ctx)
    }
    if (ctx.skill) {
      memory.recordSkillOutcome(ctx.skill, ctx.success !== false, ctx.durationMs || 0)
    }
    // B. Recompensas RL por estrategia
    if (typeof memory.recordStrategyReward === 'function') {
      if (eventType === 'combat_win' && ctx.mob) {
        const reward = Math.max(1, Math.min(10, Math.round((ctx.hpAfter || 15) / 2)))
        memory.recordStrategyReward(`combat_${String(ctx.mob).toLowerCase()}`, ctx.tactic || 'melee', reward)
      } else if (eventType === 'death' && ctx.mob) {
        memory.recordStrategyReward(`combat_${String(ctx.mob).toLowerCase()}`, ctx.tactic || 'melee', -10)
      } else if (eventType === 'mining_session' && ctx.label) {
        memory.recordStrategyReward(`mine_${String(ctx.label).toLowerCase()}`, ctx.strategy || 'branch_tunnel', Math.min(10, Number(ctx.mined) || 1))
      } else if (eventType === 'build_milestone') {
        memory.recordStrategyReward('build_nav', ctx.strategy || 'direct_layer', Math.min(10, Math.round((ctx.bpm || 20) / 10)))
      }
    }
    // C. Mapa de calor espacial (peligros y recursos)
    if (typeof memory.recordHeatmapCell === 'function' && ctx.posObj) {
      const dim = ctx.dim || 'overworld'
      if (eventType === 'death' || eventType === 'bunker') {
        memory.recordHeatmapCell('danger', ctx.posObj, dim, eventType === 'death' ? 10 : 4)
      } else if (eventType === 'mining_session' && (ctx.mined || 0) > 0) {
        memory.recordHeatmapCell(ctx.label || 'ores', ctx.posObj, dim, Math.min(10, ctx.mined))
      }
    }
    // D. Biblioteca de planes reutilizables (estilo Voyager)
    if (typeof memory.recordPlanExecution === 'function' && ctx.planId) {
      memory.recordPlanExecution(ctx.planId, ctx.steps || [], ctx.success !== false, ctx.durationMs || 0)
    }

    const h = heuristicRuleForEvent(eventType, ctx)
    if (h && h.rule) {
      memory.addReflection(eventType, ctx.cause || ctx.detail || eventType, h.rule, h.category)
    }
    return h ? h.rule : null
  }

  function parseAiTuningJson(rawText) {
    if (!rawText) return null
    const trimmed = String(rawText).trim()
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(trimmed.slice(start, end + 1))
        if (parsed && typeof parsed === 'object') return parsed
      } catch (_) {}
    }
    return null
  }

  async function reflectOnEvent(eventType, ctx = {}) {
    const cause = ctx.cause || ctx.detail || eventType
    if (memory && typeof memory.adaptPolicyFromEvent === 'function') {
      memory.adaptPolicyFromEvent(eventType, ctx)
    }
    if (memory && typeof memory.recordHeatmapCell === 'function' && ctx.posObj && (eventType === 'death' || eventType === 'bunker')) {
      memory.recordHeatmapCell('danger', ctx.posObj, ctx.dim || 'overworld', eventType === 'death' ? 10 : 4)
    }
    if (memory && typeof memory.recordStrategyReward === 'function' && eventType === 'death' && ctx.mob) {
      memory.recordStrategyReward(`combat_${String(ctx.mob).toLowerCase()}`, ctx.tactic || 'melee', -10)
    }

    const fallback = heuristicRuleForEvent(eventType, ctx)
    let rule = null
    let category = fallback.category

    const now = Date.now()
    if (typeof askGeminiReflection === 'function' && now - lastAiReflectionAt > 15000) {
      lastAiReflectionAt = now
      try {
        const snap = memory.getLearningSnapshot()
        const existingRules = (snap.lessons || []).slice(-8).map((l) => `- ${l.text}`).join('\n')
        const prompt =
          `Eres el motor de auto-mejora de un bot autónomo de Minecraft.\n` +
          `Evento: ${eventType}\n` +
          `Contexto y métricas: ${JSON.stringify(ctx)}\n` +
          `Política actual: ${JSON.stringify(snap.policy || {})}\n` +
          `Estrategias RL actuales: ${JSON.stringify(snap.rlStrategies || {})}\n` +
          `Lecciones ya conocidas (NO repitas ninguna):\n${existingRules || '(ninguna)'}\n` +
          `Devuelve SOLO un JSON válido con esta forma exacta:\n` +
          `{"rule":"regla nueva, técnica y accionable en español (máx 120 chars)","category":"combate|mineria|construccion|supervivencia|crafteo|exploracion","policyPatch":{"eatAtHealth":16,"retreatAtHealth":8,"minTorches":12,"minFoodReserve":12}}`
        const aiText = await askGeminiReflection(prompt)
        const parsed = parseAiTuningJson(aiText)
        if (parsed && typeof parsed.rule === 'string' && parsed.rule.trim().length >= 10) {
          rule = parsed.rule.trim().slice(0, 150)
          if (parsed.category) category = parsed.category
          if (parsed.policyPatch && typeof parsed.policyPatch === 'object' && typeof memory.updateAdaptivePolicy === 'function') {
            const safePatch = {}
            for (const k of ['eatAtHealth', 'eatAtFood', 'retreatAtHealth', 'minTorches', 'minFoodReserve', 'crouchOnEdges', 'preferShieldMobs']) {
              if (parsed.policyPatch[k] !== undefined) safePatch[k] = parsed.policyPatch[k]
            }
            if (Object.keys(safePatch).length > 0) {
              memory.updateAdaptivePolicy(safePatch)
              console.log(`[Aprendizaje:AutoTune] Política actualizada por IA: ${JSON.stringify(safePatch)}`)
            }
          }
        } else if (aiText && aiText.trim().length >= 10 && !aiText.trim().startsWith('{')) {
          rule = aiText.trim().replace(/^["'•\-\s]+|["'\s]+$/g, '').slice(0, 150)
        }
      } catch (err) {
        console.log(`[Aprendizaje] Reflexión IA omitida (${err.message}), usando heurística local.`)
      }
    }

    if (!rule) {
      rule = fallback.rule
    }

    memory.addReflection(eventType, cause, rule, category)
    return rule
  }

  async function runPeriodicReview(botArg = null) {
    const bot = botArg || getBot()
    if (!bot || !bot.entity || !memory) return null
    const now = Date.now()
    if (now - lastPeriodicReviewAt < 120000) return null
    lastPeriodicReviewAt = now

    const curr = evaluateCurriculum(bot)
    const inv = bot.inventory.items()
    const goodFood = countGoodFood(bot)
    const torches = countItemsByNames(bot, ['torch', 'lantern'])
    const hasPick = hasAnyItem(bot, ['wooden_pickaxe', 'stone_pickaxe', 'iron_pickaxe', 'diamond_pickaxe', 'netherite_pickaxe'])
    const hasShield = hasAnyItem(bot, ['shield', 'totem_of_undying'])
    const armorCount = countArmorPieces(bot, 'iron_') + countArmorPieces(bot, 'leather_') + countArmorPieces(bot, 'chainmail_') + countArmorPieces(bot, 'golden_')
    const rawMeat = inv.filter((i) => ['beef', 'porkchop', 'mutton', 'chicken', 'rabbit', 'cod', 'salmon'].includes(i.name)).reduce((s, i) => s + i.count, 0)

    const insights = []
    const policy = memory.getAdaptivePolicy ? memory.getAdaptivePolicy() : { minFoodReserve: 10, minTorches: 10 }
    if (goodFood < policy.minFoodReserve) {
      insights.push({ category: 'supervivencia', rule: `Reserva de comida baja (${goodFood}/${policy.minFoodReserve}): cazar, cosechar trigo o cocinar carne.` })
    }
    if (rawMeat >= 4) {
      insights.push({ category: 'crafteo', rule: `Cocinar carne cruda (${rawMeat}) en horno para recuperar el doble de hambre y saturación.` })
    }
    if (!hasPick) {
      insights.push({ category: 'crafteo', rule: 'Llevar siempre al menos 1 pico de piedra/hierro y madera de respaldo para no quedar bloqueado.' })
    }
    if (!hasShield && armorCount < 3) {
      insights.push({ category: 'combate', rule: 'Fabricar escudo con 1 lingote de hierro + 6 tablones antes de pelear contra esqueletos o creepers.' })
    }
    if (torches < policy.minTorches) {
      insights.push({ category: 'mineria', rule: `Mantener al menos ${policy.minTorches} antorchas en inventario para iluminar cuevas y evitar spawns.` })
    }

    for (const ins of insights.slice(0, 2)) {
      memory.addLesson(ins.rule, ins.category)
    }

    const snap = memory.getLearningSnapshot()
    const totalEvents = (snap.stats?.tasksCompleted || 0) + (snap.stats?.tasksFailed || 0) + (snap.stats?.deaths || 0)
    if (totalEvents > lastReviewedEventCount && typeof askGeminiReflection === 'function') {
      lastReviewedEventCount = totalEvents
      await reflectOnEvent('periodic_review', {
        hp: Math.round(bot.health || 0),
        food: Math.round(bot.food || 0),
        goodFood,
        torches,
        hasPick,
        hasShield,
        curriculumPct: curr.progressPct,
        nextGoal: curr.nextGoal?.title
      }).catch(() => {})
    }
    return { curr, insights }
  }

  function getLearnedMiningY(label, defaultY) {
    if (defaultY === null || defaultY === undefined) return defaultY
    const minSafe = (label === 'diamante' || label === 'redstone') ? -52 : -52
    return memory.getOptimalY(label, defaultY, minSafe)
  }

  function getCombatAdvice(mobName) {
    const mob = String(mobName || '').toLowerCase().trim()
    const baseTactic = memory.getCombatTactic(mob)
    if (memory && typeof memory.selectBestStrategy === 'function' && mob) {
      const rlTactic = memory.selectBestStrategy(`combat_${mob}`, ['melee', 'shield_kite', 'ranged'], 0.08)
      const rlStats = memory.getLearningSnapshot()?.rlStrategies?.[`combat_${mob}`]
      if (rlStats && Object.keys(rlStats).length > 0 && rlTactic) {
        return { tactic: rlTactic }
      }
    }
    return { tactic: baseTactic }
  }

  function getDangerHeat(pos, dim = 'overworld') {
    if (!memory || typeof memory.getDangerHeatAt !== 'function') return 0
    return memory.getDangerHeatAt(pos, dim)
  }

  function getDashboardLearningData(botArg = null) {
    const snap = memory.getLearningSnapshot()
    const curr = evaluateCurriculum(botArg)
    return {
      ...snap,
      curriculumLive: curr
    }
  }

  return {
    evaluateCurriculum,
    learnFromExperience,
    reflectOnEvent,
    runPeriodicReview,
    getLearnedMiningY,
    getCombatAdvice,
    getDangerHeat,
    getDashboardLearningData
  }
}

module.exports = { createLearner }
