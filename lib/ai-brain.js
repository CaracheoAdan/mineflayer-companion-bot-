const AVAILABLE_TOOLS_DOC = `
Puedes devolver una lista "actions" (vacía [] si solo es plática) con 1 a 3 acciones en orden.
Acciones válidas:
- {"name": "stop", "args": {}} -> detenerse, quedarse quieto, cancelar tarea
- {"name": "follow", "args": {"target": "sender" | "all"}} -> seguir a quien habla o a todos en modo guardia
- {"name": "attack_mode", "args": {"mode": "all" | "peaceful" | "mob", "mob": "zombie|skeleton|..."}} -> modo combate o atacar mob
- {"name": "duel", "args": {"player": "nombre"}} -> duelo PvP contra quien habla o un jugador específico
- {"name": "attack_player", "args": {"player": "nombre" | "others"}} -> atacar a otro jugador específico (por nombre) o "others" para atacar a todos los demás jugadores menos a quien dio la orden
- {"name": "loot", "args": {}} -> recoger ítems del suelo y equiparse
- {"name": "mine", "args": {"material": "diamante|hierro|oro|carbon|cobre|redstone|lapislazuli|esmeralda|cuarzo|obsidiana|piedra|madera|netherite", "count": 16}} -> expedición autónoma de minería o tala (baja a la altura ideal del mineral en escalera segura, evita lava, pelea contra mobs y come para no morir)
- {"name": "tunnel", "args": {"direction": "norte|sur|este|oeste", "length": 16, "mode": "flat|stairs"}} -> cavar túnel o escalera
- {"name": "deposit_chest", "args": {}} -> guardar inventario del bot en los cofres cercanos ordenados por categoría (creando cofres si faltan)
- {"name": "sort_chests", "args": {}} -> ordenar el inventario del bot y los cofres cercanos por categoría (comida, madera, piedra/bloques, minerales, equipo, otros), moviendo ítems entre cofres y crafteando/colocando cofres nuevos si hacen falta
- {"name": "fetch_chest", "args": {"item": "comida|flechas|antorchas|hierro|madera|piedra|diamante|cama|perlas|obsidiana|bloques|..."}} -> buscar cualquier objeto específico en cofres cercanos y traérselo al jugador
- {"name": "equip_from_chests", "args": {"kind": "armor" | "all"}} -> buscar armadura, espada, escudo o arco en cofres cercanos y equipárselos al bot
- {"name": "place_bed", "args": {}} -> colocar una cama del inventario
- {"name": "sleep", "args": {}} -> dormir en la cama más cercana
- {"name": "place_block", "args": {"block": "antorcha|mesa|horno|cofre|barril"}} -> colocar bloque útil
- {"name": "craft", "args": {"item": "cualquier ítem de Minecraft en español o inglés (ej: iron_leggings, yunque, pico de hierro, antorchas, cofre, piston, blast_furnace, etc.)", "count": 1}} -> craftear cualquier ítem recursivamente (sub-craftea tablones/palos/mesa y saca ingredientes faltantes de cofres cercanos)
- {"name": "craft_armor", "args": {}} -> craftear y equipar automáticamente las piezas de armadura que le falten al bot
- {"name": "smelt", "args": {"item": "" | "hierro" | "oro" | "comida"}} -> cocinar/fundir en el horno cercano
- {"name": "auto_torch", "args": {"enabled": true | false}} -> activar/desactivar antorchas automáticas en oscuridad
- {"name": "bridge", "args": {"direction": "norte|sur|este|oeste", "length": 15}} -> construir puente
- {"name": "shelter", "args": {}} -> construir refugio rápido de emergencia
- {"name": "build_structure", "args": {"type": "casa|castillo|ciudadela|gran_piramide|catedral_gotica|megatorre|mansion|piramide|coliseo|templo|torre|muro|piso|techo", "material": "piedra|madera|ladrillo|cuarzo|...", "width": null, "length": null, "height": null, "x": null, "y": null, "z": null}} -> iniciar una construcción NUEVA (NO uses esto si el jugador pide continuar/retomar una obra existente; usa resume_build)
- {"name": "resume_build", "args": {"type": null}} -> continuar/retomar la construcción guardada (pasa "type": "catedral_gotica", "castillo", etc. si el jugador menciona cuál obra retomar, para NUNCA cambiarla por una casa)
- {"name": "extend_foundation", "args": {"targetY": null, "material": null}} -> extender cimientos/pilares de la obra actual hacia abajo hasta el terreno sólido (o hasta targetY) cuando quedó construida muy arriba/flotando
- {"name": "decorate_house", "args": {}} -> decorar y terminar acabados de CUALQUIER construcción actual/reciente (casa, catedral, castillo, ciudadela, pirámide, torre, coliseo, templo, mansión, fortaleza): coloca iluminación, puertas, alfombras, altar/bancas, armería/forja, cofres, cama, mesa y hornos según el tipo de edificio
- {"name": "consolidate_chest_room", "args": {}} -> armar sala de cofres ordenada en la casa (6 categorías), vaciar cofres viejos dispersos, clasificar todo y romper los cofres viejos vacíos
- {"name": "replace_blocks", "args": {"from": "madera|piedra|tierra|arena|vidrio|...", "to": "piedra|madera|ladrillo|vidrio|...", "radius": 12}} -> reemplazar bloques de un material por otro en la casa o zona cercana (ej. cambiar toda la madera por piedra)
- {"name": "clear_area", "args": {"radius": 4, "height": 3}} -> limpiar rápidamente bloques arriba del suelo en un área pequeña
- {"name": "build_esplanade", "args": {"radius": 10, "width": null, "length": null, "direction": null, "material": null, "clearHeight": 6}} -> crear o expandir una explanada/terraza plana (aplana colinas arriba del nivel del piso Y rellena huecos/aire al nivel del piso usando el mismo material bajo los pies, como tierra o piedra; direction puede ser null, "norte", "sur", "este" u "oeste")
- {"name": "fish", "args": {}} -> pescar
- {"name": "farm", "args": {}} -> cosechar y replantar cultivos
- {"name": "hunt", "args": {"count": 5}} -> cazar animales para comida
- {"name": "breed", "args": {}} -> alimentar/reproducir animales cercanos
- {"name": "save_waypoint", "args": {"name": "casa"}} -> guardar ubicación actual con nombre
- {"name": "go_waypoint", "args": {"name": "casa"}} -> caminar hacia un lugar guardado
- {"name": "go_coords", "args": {"x": 0, "y": 64, "z": 0}} -> caminar a coordenadas específicas
- {"name": "list_waypoints", "args": {}} -> listar lugares guardados
- {"name": "recover_death_loot", "args": {}} -> ir al lugar donde murió a recoger su loot
- {"name": "scan_elytra", "args": {}} -> escanear barcos del End / Elitras
- {"name": "sweep_end", "args": {}} -> barrido en espiral del End
- {"name": "drop", "args": {"filter": "" | "sword" | "pickaxe" | "food"}} -> soltar ítems al jugador
- {"name": "eat", "args": {}} -> comer ahora
- {"name": "status", "args": {}} -> reportar vida, hambre, armadura y resumen de ítems en el inventario
- {"name": "base_work", "args": {}} -> modo trabajador autónomo de base (cosecha cultivos, funde minerales/carne y guarda/ordena inventario en cofres)
- {"name": "autonomous_play", "args": {}} -> modo jugador autónomo donde el bot decide solo qué necesita (comida, armadura, madera, carbón, hierro, diamantes), juega y aprende de cada sesión
- {"name": "memory_report", "args": {}} -> contar qué ha aprendido, vetas encontradas y experiencia guardada
- {"name": "enchant", "args": {}} -> encantar pico, espada o armadura en la mesa de encantamientos cercana usando lapislázuli y XP
- {"name": "patrol", "args": {}} -> patrullar en circuito alrededor de casa defendiendo de mobs e iluminando
- {"name": "trade", "args": {}} -> revisar ofertas de aldeanos cercanos y tradear esmeraldas automáticamente
`.trim()

function extractJsonObject(rawText) {
  if (!rawText) return null
  const trimmed = rawText.trim()
  try {
    return JSON.parse(trimmed)
  } catch (_) {}

  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1))
    } catch (_) {}
  }
  return null
}

function createAiBrain({ apiKey, models }) {
  let lastCallAt = 0

  async function decideReplyAndActions({ username, message, stateSummary, memorySummary, chatHistory }) {
    if (!apiKey) return null
    const now = Date.now()
    if (now - lastCallAt < 1200) return null
    lastCallAt = now

    const personality = String(process.env.BOT_PERSONALITY || 'amigable').toLowerCase()
    const personalityLine = personality === 'tactico'
      ? 'Tu personalidad es TÁCTICA/MILITAR: habla como un operador profesional, preciso y breve (ej. "Afirmativo, asegurando perímetro", "Recibido, extrayendo mineral").'
      : personality === 'gracioso'
        ? 'Tu personalidad es GRACIOSA y relajada: responde con buen humor ligero y natural, siempre breve.'
        : personality === 'silencioso'
          ? 'Tu personalidad es SILENCIOSA: responde en máximo 3 palabras ultra secas indicando la acción (ej. "Hecho.", "Minando.", "En camino.").'
          : 'Eres un bot compañero de Minecraft amigable, eficiente, directo y claro.'

    const prompt = [
      personalityLine,
      'Habla en español neutro, SIN modismos regionales (no uses "vos", "pue", "órale", "Chiapas", "chulo", etc.).',
      'Responde con mensajes MUY cortos y claros indicando exactamente qué estás haciendo o qué vas a hacer, para no saturar el chat.',
      'Responde ÚNICAMENTE con un objeto JSON válido con esta forma exacta:',
      '{"reply": "respuesta corta y clara en 1 frase, máximo 90 caracteres, sin markdown", "actions": []}',
      'Si el jugador pide hacer algo que encaje con las acciones disponibles, pon la(s) acción(es) en "actions". Si no existe acción para lo que pide, deja "actions": [] y dilo brevemente (nunca mientas diciendo que ya lo hiciste).',
      AVAILABLE_TOOLS_DOC,
      `Estado actual: ${stateSummary}`,
      memorySummary ? `Memoria y aprendizaje previo: ${memorySummary}` : '',
      'Historial reciente:',
      ...chatHistory.slice(-8),
      `${username}: ${message}`
    ].filter(Boolean).join('\n')

    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                maxOutputTokens: 220,
                temperature: 0.4,
                responseMimeType: 'application/json'
              }
            })
          }
        )
        if (!res.ok) continue
        const data = await res.json()
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
        const parsed = extractJsonObject(text)
        if (parsed && typeof parsed.reply === 'string') {
          const reply = parsed.reply.replace(/\s+/g, ' ').trim().slice(0, 110)
          const actions = Array.isArray(parsed.actions) ? parsed.actions.slice(0, 3) : []
          console.log(`[IA:${model}] reply="${reply}" actions=${JSON.stringify(actions)}`)
          return { reply, actions }
        }
      } catch (_) {}
    }

    return null
  }

  async function reflectLesson(eventText) {
    if (!apiKey || !eventText) return null
    const prompt = [
      'Eres un bot de Minecraft que aprende de sus errores y logros.',
      'Devuelve SOLO una frase corta (máximo 110 caracteres, sin comillas ni markdown) con una lección práctica para jugar mejor la próxima vez.',
      `Evento ocurrido: ${eventText}`
    ].join('\n')

    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { maxOutputTokens: 60, temperature: 0.3 }
            })
          }
        )
        if (!res.ok) continue
        const data = await res.json()
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
        if (text) return text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim().slice(0, 120)
      } catch (_) {}
    }
    return null
  }

  return { decideReplyAndActions, reflectLesson }
}

module.exports = { createAiBrain }
