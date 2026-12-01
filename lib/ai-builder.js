const fs = require('fs')
const path = require('path')
const { Vec3 } = require('vec3')

const SCHEMATICS_DIR = path.join(__dirname, '..', 'schematics')

function createAiBuilder({ apiKey, models = ['gemini-2.5-flash'] }) {
  async function generate3DBlueprint(description, defaultMaterial = 'cobblestone') {
    if (!apiKey) {
      throw new Error('Falta GEMINI_API_KEY en .env para diseñar planos con IA.')
    }

    const prompt =
      `Eres un arquitecto maestro de Minecraft Survival. Diseña una estructura IMPRESIONANTE, GRANDE y DETALLADA para: "${description}".\n` +
      `Reglas estrictas:\n` +
      `- Responde SOLO JSON válido (sin markdown ni comentarios).\n` +
      `- Coordenadas enteras locales: x en [-22..22], y en [0..26], z en [-22..22].\n` +
      `- Usa una paleta limpia de máximo 3-4 materiales fáciles de conseguir en Survival (ej: cobblestone, oak_planks, spruce_planks, oak_log, glass, white_wool, torch). Material principal sugerido: "${defaultMaterial}".\n` +
      `- Combina estas primitivas arquitectónicas para lograr una obra espectacular (400 a 3500 bloques):\n` +
      `  1) "boxes": [{"x1":int,"y1":int,"z1":int,"x2":int,"y2":int,"z2":int,"hollow":bool,"block":"id"}]\n` +
      `  2) "cylinders": [{"cx":int,"cz":int,"y1":int,"y2":int,"radius":int,"hollow":bool,"block":"id"}]\n` +
      `  3) "domes": [{"cx":int,"cy":int,"cz":int,"radius":int,"hollow":bool,"block":"id"}]\n` +
      `  4) "pyramids": [{"cx":int,"cz":int,"y1":int,"baseRadius":int,"hollow":bool,"block":"id"}]\n` +
      `  5) "roofs": [{"x1":int,"x2":int,"z1":int,"z2":int,"y":int,"axis":"x"|"z","block":"id"}]\n` +
      `  6) "blocks": [{"x":int,"y":int,"z":int,"block":"id"}]\n` +
      `- Formato exacto:\n` +
      `{"name":"nombre_corto","boxes":[...],"cylinders":[...],"domes":[...],"pyramids":[...],"roofs":[...],"blocks":[...]}`

    let lastErr = null
    for (const model of models) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.5,
              maxOutputTokens: 6144,
              responseMimeType: 'application/json'
            }
          })
        })
        if (!res.ok) {
          lastErr = new Error(`HTTP ${res.status}`)
          continue
        }
        const data = await res.json()
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()
        const parsed = JSON.parse(cleaned)
        const result = expandBlueprint(parsed, defaultMaterial)
        saveBlueprintToSchematics(result)
        return result
      } catch (err) {
        lastErr = err
      }
    }
    throw lastErr || new Error('No se pudo generar el plano con Gemini.')
  }

  function saveBlueprintToSchematics(bp) {
    try {
      if (!fs.existsSync(SCHEMATICS_DIR)) fs.mkdirSync(SCHEMATICS_DIR, { recursive: true })
      const safeName = String(bp.name || 'diseno').toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 32)
      const filePath = path.join(SCHEMATICS_DIR, `ai_${safeName}.json`)
      const payload = {
        name: bp.name,
        blocks: bp.entries.map((e) => ({ x: e.offset.x, y: e.offset.y, z: e.offset.z, block: e.block }))
      }
      fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8')
      console.log(`[ArquitectoIA] Plano guardado en schematics/ai_${safeName}.json (${bp.entries.length} bloques).`)
    } catch (_) {}
  }

  function expandBlueprint(parsed, fallbackBlock = 'cobblestone') {
    const map = new Map()
    const MAX_BLOCKS = 5000
    const clamp = (v, min, max) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)))
    const cleanBlock = (b) => String(b || fallbackBlock).toLowerCase().replace(/^minecraft:/, '').trim() || fallbackBlock

    const put = (x, y, z, block) => {
      if (map.size >= MAX_BLOCKS) return
      if (block === 'air' || block === 'cave_air' || block === 'void_air') return
      const key = `${x},${y},${z}`
      map.set(key, { offset: new Vec3(x, y, z), block })
    }

    // 1. Boxes
    for (const box of (Array.isArray(parsed?.boxes) ? parsed.boxes : [])) {
      const x1 = clamp(Math.min(box.x1, box.x2), -22, 22)
      const x2 = clamp(Math.max(box.x1, box.x2), -22, 22)
      const y1 = clamp(Math.min(box.y1, box.y2), 0, 28)
      const y2 = clamp(Math.max(box.y1, box.y2), 0, 28)
      const z1 = clamp(Math.min(box.z1, box.z2), -22, 22)
      const z2 = clamp(Math.max(box.z1, box.z2), -22, 22)
      const hollow = Boolean(box.hollow)
      const blk = cleanBlock(box.block)
      for (let x = x1; x <= x2; x++) {
        for (let y = y1; y <= y2; y++) {
          for (let z = z1; z <= z2; z++) {
            if (hollow && x > x1 && x < x2 && y > y1 && y < y2 && z > z1 && z < z2) continue
            put(x, y, z, blk)
          }
        }
      }
    }

    // 2. Cylinders (torres redondas, mástiles, columnas)
    for (const cyl of (Array.isArray(parsed?.cylinders) ? parsed.cylinders : [])) {
      const cx = clamp(cyl.cx, -20, 20)
      const cz = clamp(cyl.cz, -20, 20)
      const y1 = clamp(Math.min(cyl.y1, cyl.y2), 0, 28)
      const y2 = clamp(Math.max(cyl.y1, cyl.y2), 0, 28)
      const r = clamp(cyl.radius, 1, 12)
      const hollow = Boolean(cyl.hollow)
      const blk = cleanBlock(cyl.block)
      for (let y = y1; y <= y2; y++) {
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            const d = Math.hypot(dx, dz)
            if (d <= r + 0.35 && (!hollow || d >= r - 0.85)) {
              put(cx + dx, y, cz + dz, blk)
            }
          }
        }
      }
    }

    // 3. Domes (cúpulas y techos curvos)
    for (const dome of (Array.isArray(parsed?.domes) ? parsed.domes : [])) {
      const cx = clamp(dome.cx, -18, 18)
      const cy = clamp(dome.cy, 0, 22)
      const cz = clamp(dome.cz, -18, 18)
      const r = clamp(dome.radius, 2, 12)
      const hollow = dome.hollow !== false
      const blk = cleanBlock(dome.block)
      for (let dy = 0; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            const d = Math.hypot(dx, dy, dz)
            if (d <= r + 0.35 && (!hollow || d >= r - 0.9)) {
              put(cx + dx, cy + dy, cz + dz, blk)
            }
          }
        }
      }
    }

    // 4. Pyramids (techos piramidales, obeliscos)
    for (const pyr of (Array.isArray(parsed?.pyramids) ? parsed.pyramids : [])) {
      const cx = clamp(pyr.cx, -18, 18)
      const cz = clamp(pyr.cz, -18, 18)
      const y1 = clamp(pyr.y1, 0, 20)
      const br = clamp(pyr.baseRadius, 1, 14)
      const hollow = Boolean(pyr.hollow)
      const blk = cleanBlock(pyr.block)
      for (let step = 0; step <= br; step++) {
        const curR = br - step
        for (let dx = -curR; dx <= curR; dx++) {
          for (let dz = -curR; dz <= curR; dz++) {
            if (hollow && Math.abs(dx) < curR && Math.abs(dz) < curR) continue
            put(cx + dx, y1 + step, cz + dz, blk)
          }
        }
      }
    }

    // 5. Roofs (techos a dos aguas)
    for (const rf of (Array.isArray(parsed?.roofs) ? parsed.roofs : [])) {
      const x1 = clamp(Math.min(rf.x1, rf.x2), -22, 22)
      const x2 = clamp(Math.max(rf.x1, rf.x2), -22, 22)
      const z1 = clamp(Math.min(rf.z1, rf.z2), -22, 22)
      const z2 = clamp(Math.max(rf.z1, rf.z2), -22, 22)
      const baseY = clamp(rf.y, 0, 22)
      const axis = rf.axis === 'z' ? 'z' : 'x'
      const blk = cleanBlock(rf.block)
      if (axis === 'x') {
        const half = Math.floor((z2 - z1) / 2)
        for (let s = 0; s <= half; s++) {
          for (let x = x1; x <= x2; x++) {
            put(x, baseY + s, z1 + s, blk)
            put(x, baseY + s, z2 - s, blk)
          }
        }
      } else {
        const half = Math.floor((x2 - x1) / 2)
        for (let s = 0; s <= half; s++) {
          for (let z = z1; z <= z2; z++) {
            put(x1 + s, baseY + s, z, blk)
            put(x2 - s, baseY + s, z, blk)
          }
        }
      }
    }

    // 6. Individual detail blocks
    for (const b of (Array.isArray(parsed?.blocks) ? parsed.blocks : [])) {
      put(clamp(b.x, -22, 22), clamp(b.y, 0, 28), clamp(b.z, -22, 22), cleanBlock(b.block))
    }

    const entries = [...map.values()]
    // Normaliza minY = 0 para que siempre arranque justo desde las patas del bot
    if (entries.length > 0) {
      let minY = Infinity
      for (const e of entries) if (e.offset.y < minY) minY = e.offset.y
      if (minY !== 0 && Number.isFinite(minY)) {
        for (const e of entries) e.offset = e.offset.offset(0, -minY, 0)
      }
    }

    return {
      name: String(parsed?.name || 'diseño_ia').slice(0, 40),
      entries
    }
  }

  return { generate3DBlueprint }
}

module.exports = { createAiBuilder }
