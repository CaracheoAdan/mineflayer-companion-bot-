function createLearner(deps) {
  const {
    memory,
    getBot,
    askGeminiReflection
  } = deps

  let lastAiReflectionAt = 0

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
        return `Evitar zona de lava cerca de ${ctx.pos || 'la cueva'} y llevar cubo de agua siempre en hotbar.`
      }
      if (ctx.mob) {
        return `Contra ${ctx.mob} mantener distancia, usar escudo o arco y comer antes de bajar de 14 HP.`
      }
      return `En ${ctx.pos || 'cuevas profundas'} asegurar comida >= 12 y armadura antes de bajar.`
    }
    if (eventType === 'bunker') {
      return `Al bajar a ${ctx.pos || 'cuevas'} llevar más comida y antorchas para evitar encerrarme de emergencia.`
    }
    if (eventType === 'mine_blocked') {
      return `Cambiar de dirección o capa (Y=-52) cuando la ruta de minería en ${ctx.pos || 'esta zona'} esté bloqueada.`
    }
    if (eventType === 'milestone') {
      return `Meta "${ctx.goal || 'progreso'}" completada con éxito; continuar con el siguiente nivel del currículo.`
    }
    return `Ajustar estrategia tras ${eventType} (${ctx.cause || 'experiencia en partida'}).`
  }

  async function reflectOnEvent(eventType, ctx = {}) {
    const cause = ctx.cause || ctx.detail || eventType
    let rule = null

    const now = Date.now()
    if (typeof askGeminiReflection === 'function' && now - lastAiReflectionAt > 30000) {
      lastAiReflectionAt = now
      try {
        const prompt =
          `Eres el módulo de aprendizaje de un bot autónomo de Minecraft.\n` +
          `Evento ocurrido: ${eventType}\n` +
          `Contexto: ${JSON.stringify(ctx)}\n` +
          `Memoria actual: ${memory.buildMemorySummaryForAI()}\n` +
          `Responde SOLO con UNA regla corta y accionable en español (máximo 130 caracteres) que el bot debe recordar para jugar mejor la próxima vez. Sin comillas ni explicaciones extra.`
        const aiText = await askGeminiReflection(prompt)
        if (aiText && aiText.trim().length >= 10) {
          rule = aiText.trim().replace(/^["'•\-\s]+|["'\s]+$/g, '').slice(0, 150)
        }
      } catch (err) {
        console.log(`[Aprendizaje] Reflexión IA omitida (${err.message}), usando heurística local.`)
      }
    }

    if (!rule) {
      rule = heuristicRuleForEvent(eventType, ctx)
    }

    memory.addReflection(eventType, cause, rule)
    return rule
  }

  function getLearnedMiningY(label, defaultY) {
    if (defaultY === null || defaultY === undefined) return defaultY
    const minSafe = (label === 'diamante' || label === 'redstone') ? -52 : -52
    return memory.getOptimalY(label, defaultY, minSafe)
  }

  function getCombatAdvice(mobName) {
    const tactic = memory.getCombatTactic(mobName)
    return { tactic }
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
    reflectOnEvent,
    getLearnedMiningY,
    getCombatAdvice,
    getDashboardLearningData
  }
}

module.exports = { createLearner }
